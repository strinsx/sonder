import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
} from "./errors";
import type {
  ContentProvider,
  DirectionProposalInput,
  GenerateDeckInput,
  GenerateReplacementInput,
  WeeklyQuotaSuggestionInput,
} from "./providers";
import { assertValidEmbedding } from "./embeddings";
import {
  EMBEDDING_DIMENSIONS,
  FORMATS,
  GOAL_LABELS,
  MAX_CONTENT_DIRECTIONS,
  MAX_DECK_CARDS,
  MIN_CONTENT_DIRECTIONS,
  ONBOARDING_QUESTIONS,
  Q5_PROMPT,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  formatsForPlatform,
  type ContentDirectionDraft,
  type GeneratedIdeaCard,
  type WeeklyQuotaSuggestion,
} from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta";

const DEFAULT_TIMEOUT_MS = 30_000;

export type GeminiContentProviderOptions = {
  apiKey?: string;
  model?: string;
  embeddingModel?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  baseUrl?: string;
};

const DIRECTION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    directions: {
      type: "ARRAY",
      minItems: MIN_CONTENT_DIRECTIONS,
      maxItems: MAX_CONTENT_DIRECTIONS,
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          description: { type: "STRING" },
        },
        required: ["name", "description"],
        propertyOrdering: ["name", "description"],
      },
    },
  },
  required: ["directions"],
  propertyOrdering: ["directions"],
} as const;

const QUOTA_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    suggested: {
      type: "INTEGER",
      minimum: WEEKLY_QUOTA_MIN,
      maximum: WEEKLY_QUOTA_MAX,
    },
    reason: { type: "STRING" },
  },
  required: ["suggested", "reason"],
  propertyOrdering: ["suggested", "reason"],
} as const;

export function buildWeeklyQuotaPrompt(
  input: WeeklyQuotaSuggestionInput,
): string {
  const platformList = input.platforms.length
    ? input.platforms.join(", ")
    : "(not specified)";
  const goalLabel = input.goal
    ? `${GOAL_LABELS[input.goal]} (${input.goal})`
    : "(not specified)";

  return [
    "You are Sonder's content strategist. Suggest a Weekly Quota for one Creator.",
    `Weekly Quota is the number of Published pieces, from ${WEEKLY_QUOTA_MIN} to ${WEEKLY_QUOTA_MAX}, the Creator commits to per local Monday-Sunday week.`,
    "Pick a realistic, sustainable number based on the Creator's publishing platforms and primary goal.",
    "More platforms and reach-oriented goals can justify a higher quota; customer conversion or a single platform usually calls for a lower one.",
    "",
    `Selected platforms: ${platformList}`,
    `Primary goal: ${goalLabel}`,
    "",
    'Respond with JSON only in the shape {"suggested":3,"reason":"One short sentence explaining the suggestion."}',
    `suggested must be a whole number from ${WEEKLY_QUOTA_MIN} to ${WEEKLY_QUOTA_MAX} and reason must be one short sentence.`,
  ].join("\n");
}

function buildDeckResponseSchema() {
  return {
    type: "OBJECT",
    properties: {
      cards: {
        type: "ARRAY",
        minItems: 1,
        maxItems: MAX_DECK_CARDS,
        items: {
          type: "OBJECT",
          properties: {
            directionName: { type: "STRING" },
            hook: { type: "STRING" },
            angle: { type: "STRING" },
            format: { type: "STRING", enum: [...FORMATS] },
            platform: { type: "STRING" },
          },
          required: ["directionName", "hook", "angle", "format", "platform"],
          propertyOrdering: [
            "directionName",
            "hook",
            "angle",
            "format",
            "platform",
          ],
        },
      },
    },
    required: ["cards"],
    propertyOrdering: ["cards"],
  } as const;
}

const REPLACEMENT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    card: {
      type: "OBJECT",
      properties: {
        directionId: { type: "STRING" },
        directionName: { type: "STRING" },
        hook: { type: "STRING" },
        angle: { type: "STRING" },
        format: { type: "STRING", enum: [...FORMATS] },
        platform: { type: "STRING" },
      },
      required: ["directionName", "hook", "angle", "format", "platform"],
      propertyOrdering: [
        "directionId",
        "directionName",
        "hook",
        "angle",
        "format",
        "platform",
      ],
    },
  },
  required: ["card"],
  propertyOrdering: ["card"],
} as const;

export function buildReplacementPrompt(input: GenerateReplacementInput): string {
  const questionLines = ONBOARDING_QUESTIONS.map((question, index) => {
    const answerKey = `q${index + 1}` as "q1" | "q2" | "q3" | "q4";
    return `${index + 1}. ${question.prompt}\n${input.answers[answerKey] || "(not answered)"}`;
  }).join("\n\n");

  const platforms = input.platforms.length > 0 ? input.platforms : ["Other"];
  const platformFormatLines = platforms
    .map(
      (platform) =>
        `- ${platform}: ${formatsForPlatform(platform).join(", ")}`,
    )
    .join("\n");
  const goalLabel = input.goal
    ? `${GOAL_LABELS[input.goal]} (${input.goal})`
    : "(not specified)";
  const recentHistory = input.recentHistory ?? [];
  const excluded = input.excludedHooks ?? [];
  const historyLines =
    recentHistory.length > 0
      ? recentHistory
          .slice(-10)
          .map((item) => `- [${item.directionName}] ${item.hook}`)
          .join("\n")
      : "(none yet)";
  const excludedLines =
    excluded.length > 0
      ? excluded.slice(-10).map((hook) => `- ${hook}`).join("\n")
      : "(none)";
  const directionLines = input.directions
    .map(
      (direction, index) =>
        `${index + 1}. ${direction.name} — ${direction.description}`,
    )
    .join("\n");

  return [
    "You are Sonder's content strategist. Generate ONE fresh replacement Content Idea for one Creator's active Commitment.",
    `Write the hook and angle in ${input.language}. Do not use another language.`,
    `The replacement must stay inside the Creator's locked Content Direction "${input.direction.name}" (directionId ${input.direction.id}).`,
    `Locked Content Direction description: ${input.direction.description || "(no description available)"}`,
    "Do not switch to a different Content Direction. The Content Direction tag, hook, angle, format, and platform are the only fields; never write a full script, outline, caption, or body copy.",
    "The idea must be new compared with the recent ideas below and must not repeat them.",
    "Each card names exactly one best-fit platform from the Creator's selected platforms. Spread replacements across the selected platforms while honoring the platform that best fits the idea.",
    "Each card has one suggested format from the fixed vocabulary supported by its platform:",
    platformFormatLines,
    "",
    "Onboarding Questions:",
    questionLines,
    "",
    `Question 5: ${Q5_PROMPT}`,
    `Selected platforms: ${input.platforms.length > 0 ? input.platforms.join(", ") : "(not specified)"}`,
    `Primary goal: ${goalLabel}`,
    `Additional notes: ${input.answers.notes || "(none)"}`,
    "",
    "Active Content Directions snapshot (for context; the card must stay in the locked direction):",
    directionLines || "(none)",
    "",
    "Recent Published, Rejected, or current ideas (avoid repeating these):",
    historyLines,
    "",
    "Recently excluded hooks:",
    excludedLines,
    "",
    'Respond with JSON only in the shape {"card":{"directionId":"...","directionName":"...","hook":"...","angle":"...","format":"Short video","platform":"Instagram"}}.',
    `directionName must equal "${input.direction.name}". format must be one of: ${FORMATS.join(", ")}. platform must be one of: ${platforms.join(", ")}.`,
  ].join("\n");
}

export function buildDeckPrompt(input: GenerateDeckInput): string {
  const questionLines = ONBOARDING_QUESTIONS.map((question, index) => {
    const answerKey = `q${index + 1}` as "q1" | "q2" | "q3" | "q4";
    return `${index + 1}. ${question.prompt}\n${input.answers[answerKey] || "(not answered)"}`;
  }).join("\n\n");

  const directionCount = input.directions.length;
  const baseCount =
    directionCount > 0 ? Math.floor(input.targetCount / directionCount) : 0;
  const remainder =
    directionCount > 0 ? input.targetCount % directionCount : 0;
  const distributionLines = input.directions
    .map((direction, index) => {
      const count = baseCount + (index < remainder ? 1 : 0);
      return `- ${direction.name}: ${count} Content Ideas`;
    })
    .join("\n");
  const directionLines = input.directions
    .map(
      (direction, index) =>
        `${index + 1}. ${direction.name} — ${direction.description}`,
    )
    .join("\n");

  const platforms = input.platforms.length > 0 ? input.platforms : ["Other"];
  const platformFormatLines = platforms
    .map(
      (platform) =>
        `- ${platform}: ${formatsForPlatform(platform).join(", ")}`,
    )
    .join("\n");
  const goalLabel = input.goal
    ? `${GOAL_LABELS[input.goal]} (${input.goal})`
    : "(not specified)";
  const recentHistory = input.recentHistory ?? [];
  const historyLines =
    recentHistory.length > 0
      ? recentHistory
          .slice(-10)
          .map((item) => `- [${item.directionName}] ${item.hook}`)
          .join("\n")
      : "(none yet)";

  return [
    "You are Sonder's content strategist. Generate one Creator's daily Deck of Content Ideas as structured JSON.",
    `Write every hook and angle in ${input.language}. Do not use another language.`,
    `Return up to ${input.targetCount} Content Ideas (at most ${MAX_DECK_CARDS}); prefer the full count when you can keep it balanced.`,
    "Each Content Idea must belong to one of the Creator's active Content Directions, and must be balanced across them:",
    distributionLines,
    "Return the cards interleaved round-robin by Content Direction: one idea from the first direction, one from the second, and so on, repeating until every direction reaches its count.",
    "Each card names exactly one best-fit platform from the Creator's selected platforms. Spread cards evenly across the selected platforms while honoring the platform that best fits each idea.",
    "Each card has one suggested format from the fixed vocabulary supported by its platform:",
    platformFormatLines,
    "Do not write a full script, outline, caption, or body copy. A hook is one short title-like sentence. An angle is one or two sentences describing the take.",
    "",
    "Onboarding Questions:",
    questionLines,
    "",
    `Question 5: ${Q5_PROMPT}`,
    `Selected platforms: ${input.platforms.length > 0 ? input.platforms.join(", ") : "(not specified)"}`,
    `Primary goal: ${goalLabel}`,
    `Additional notes: ${input.answers.notes || "(none)"}`,
    "",
    "Active Content Directions:",
    directionLines || "(none)",
    "",
    "Recent Published or Rejected ideas (avoid repeating these; lean toward what the Creator acts on):",
    historyLines,
    "",
    'Respond with JSON only in the shape {"cards":[{"directionName":"...","hook":"...","angle":"...","format":"Short video","platform":"Instagram"}]}.',
    `cards must contain 1 to ${Math.min(input.targetCount, MAX_DECK_CARDS)} items. format must be one of: ${FORMATS.join(", ")}.`,
  ].join("\n");
}

function formatAnswers(answers: DirectionProposalInput["answers"]): string {
  return [
    ...ONBOARDING_QUESTIONS.map((question, index) => {
      const key = `q${index + 1}` as "q1" | "q2" | "q3" | "q4";
      return `${index + 1}. ${question.prompt}\n${answers[key] || "(not answered)"}`;
    }),
    `Question 5: ${Q5_PROMPT}`,
    `Selected platforms: ${
      selectedPlatformLabel(answers)
    }`,
    `Primary goal: ${
      answers.goal ? `${GOAL_LABELS[answers.goal]} (${answers.goal})` : "(not specified)"
    }`,
    `Additional notes: ${answers.notes || "(none)"}`,
  ].join("\n\n");
}

function selectedPlatformLabel(
  answers: DirectionProposalInput["answers"],
): string {
  const platforms = [
    ...answers.platforms,
    ...(answers.otherPlatform.trim() ? [answers.otherPlatform.trim()] : []),
  ];
  return platforms.length > 0 ? [...new Set(platforms)].join(", ") : "(not specified)";
}

export function buildDirectionPrompt(input: DirectionProposalInput): string {
  const questionLines = ONBOARDING_QUESTIONS.map((question, index) => {
    const answerKey = `q${index + 1}` as "q1" | "q2" | "q3" | "q4";
    return `${index + 1}. ${question.prompt}\n${input.answers[answerKey] || "(not answered)"}`;
  }).join("\n\n");

  const platformList = input.platforms.length
    ? input.platforms.join(", ")
    : "(not specified)";
  const goalLabel = input.goal
    ? `${GOAL_LABELS[input.goal]} (${input.goal})`
    : "(not specified)";

  const isRefresh = input.mode === "refresh";
  const directionLines = (directions: { name: string; description: string }[]) =>
    directions.length > 0
      ? directions
          .map((direction) => `- ${direction.name}: ${direction.description}`)
          .join("\n")
      : "(none)";

  const prompt = [
    isRefresh
      ? "You are Sonder's content strategist. Propose a fresh, refreshed set of Content Directions for one Creator."
      : "You are Sonder's content strategist. Propose a focused set of Content Directions for one Creator.",
    `Write every Content Direction name and description in ${input.language}. Do not use another language.`,
    `Return ${MIN_CONTENT_DIRECTIONS} to ${MAX_CONTENT_DIRECTIONS} Content Directions. Each must have a short, specific name and a one-sentence description of the themes, angle, and audience it covers.`,
    "The directions should be distinct thematic lanes that can each support many daily content ideas, not individual post ideas.",
    ...(isRefresh
      ? [
          "The Creator is refreshing their Content Directions. Propose a fresh set that reflects the updated answers while staying distinct from the current active directions and old retired directions. They will keep or replace each direction individually.",
        ]
      : []),
    "",
    "Onboarding Questions:",
    questionLines,
    "",
    `Question 5: ${Q5_PROMPT}`,
    `Selected platforms: ${platformList}`,
    `Primary goal: ${goalLabel}`,
    `Additional notes: ${input.answers.notes || "(none)"}`,
  ];

  if (isRefresh) {
    prompt.push(
      "",
      "Previous answers:",
      formatAnswers(input.currentAnswers ?? input.answers),
      "",
      "Current active Content Directions:",
      directionLines(input.activeDirections ?? []),
      "",
      "Retired Content Directions:",
      directionLines(input.retiredDirections ?? []),
    );
  }

  prompt.push(
    "",
    'Respond with JSON only in the shape {"directions":[{"name":"...","description":"..."}]}.',
  );
  return prompt.join("\n");
}

export class GeminiContentProvider implements ContentProvider {
  private readonly explicitApiKey: string | undefined;
  private readonly explicitModel: string | undefined;
  private readonly explicitEmbeddingModel: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly baseUrl: string;

  constructor(options: GeminiContentProviderOptions = {}) {
    this.explicitApiKey = options.apiKey?.trim();
    this.explicitModel = options.model?.trim();
    this.explicitEmbeddingModel = options.embeddingModel?.trim();
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.baseUrl = (options.baseUrl ?? GEMINI_API_BASE_URL).replace(/\/$/, "");
  }

  private get apiKey(): string {
    return this.explicitApiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
  }

  private get model(): string {
    return (
      this.explicitModel ??
      process.env.GEMINI_MODEL?.trim() ??
      DEFAULT_GEMINI_MODEL
    );
  }

  private get embeddingModel(): string {
    return (
      this.explicitEmbeddingModel ||
      process.env.GEMINI_EMBEDDING_MODEL?.trim() ||
      DEFAULT_GEMINI_EMBEDDING_MODEL
    );
  }

  async proposeDirections(
    input: DirectionProposalInput,
  ): Promise<ContentDirectionDraft[]> {
    const apiKey = this.apiKey;
    if (!apiKey) {
      throw new GenerationError(
        "Gemini is not configured. Set GEMINI_API_KEY to generate Content Directions.",
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildDirectionPrompt(input) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: DIRECTION_RESPONSE_SCHEMA,
        temperature: 0.7,
      },
    });

    const controller =
      this.timeoutMs > 0 ? new AbortController() : undefined;
    const timeout = controller
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : undefined;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: controller?.signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError")
      ) {
        throw new TransientGenerationError(
          "Gemini timed out while drafting Content Directions.",
        );
      }
      throw new TransientGenerationError(
        "Could not reach Gemini to draft Content Directions.",
      );
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!response.ok) {
      const rawBody = await response.text().catch(() => "");
      throw geminiErrorFromHttpResponse(response.status, rawBody);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new TransientGenerationError(
        "Gemini returned an unreadable response.",
      );
    }

    const text = extractGeminiText(payload);
    if (!text.trim()) {
      throw new TransientGenerationError(
        "Gemini returned an empty Content Directions response.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonCodeFence(text));
    } catch {
      throw new TransientGenerationError(
        "Gemini returned Content Directions that were not valid JSON.",
      );
    }

    const directions =
      parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>).directions
        : undefined;
    if (!Array.isArray(directions)) {
      throw new TransientGenerationError(
        "Gemini returned an unexpected Content Directions shape.",
      );
    }

    return directions.map((item) => {
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new TransientGenerationError(
          "Gemini returned an invalid Content Direction.",
        );
      }
      const draft = item as Record<string, unknown>;
      if (
        typeof draft.name !== "string" ||
        typeof draft.description !== "string"
      ) {
        throw new TransientGenerationError(
          "Gemini returned a Content Direction without a name or description.",
        );
      }
      return { name: draft.name, description: draft.description };
    });
  }

  async generateDeck(input: GenerateDeckInput): Promise<GeneratedIdeaCard[]> {
    const apiKey = this.apiKey;
    if (!apiKey) {
      throw new GenerationError(
        "Gemini is not configured. Set GEMINI_API_KEY to generate today's Deck.",
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildDeckPrompt(input) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: buildDeckResponseSchema(),
        temperature: 0.8,
      },
    });

    const controller =
      this.timeoutMs > 0 ? new AbortController() : undefined;
    const timeout = controller
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : undefined;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: controller?.signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError")
      ) {
        throw new TransientGenerationError(
          "Gemini timed out while generating today's Deck.",
        );
      }
      throw new TransientGenerationError(
        "Could not reach Gemini to generate today's Deck.",
      );
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!response.ok) {
      const rawBody = await response.text().catch(() => "");
      throw geminiErrorFromHttpResponse(response.status, rawBody);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new TransientGenerationError(
        "Gemini returned an unreadable Deck response.",
      );
    }

    const text = extractGeminiText(payload);
    if (!text.trim()) {
      throw new TransientGenerationError(
        "Gemini returned an empty Deck response.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonCodeFence(text));
    } catch {
      throw new TransientGenerationError(
        "Gemini returned Content Ideas that were not valid JSON.",
      );
    }

    const cards =
      parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>).cards
        : undefined;
    if (!Array.isArray(cards)) {
      throw new TransientGenerationError(
        "Gemini returned an unexpected Deck shape.",
      );
    }

    return cards.map((item) => {
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new TransientGenerationError(
          "Gemini returned an invalid Content Idea.",
        );
      }
      const card = item as Record<string, unknown>;
      if (
        typeof card.hook !== "string" ||
        typeof card.angle !== "string" ||
        (typeof card.directionName !== "string" &&
          typeof card.directionId !== "string")
      ) {
        throw new TransientGenerationError(
          "Gemini returned a Content Idea without a hook, angle, or Content Direction.",
        );
      }
      return {
        ...(typeof card.directionId === "string"
          ? { directionId: card.directionId }
          : {}),
        ...(typeof card.directionName === "string"
          ? { directionName: card.directionName }
          : {}),
        hook: card.hook,
        angle: card.angle,
        ...(typeof card.format === "string"
          ? { format: card.format }
          : {}),
        ...(typeof card.platform === "string"
          ? { platform: card.platform }
          : {}),
      };
    });
  }

  async generateReplacement(
    input: GenerateReplacementInput,
  ): Promise<GeneratedIdeaCard> {
    const apiKey = this.apiKey;
    if (!apiKey) {
      throw new GenerationError(
        "Gemini is not configured. Set GEMINI_API_KEY to generate a replacement Content Idea.",
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildReplacementPrompt(input) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: REPLACEMENT_RESPONSE_SCHEMA,
        temperature: 0.8,
      },
    });

    const controller =
      this.timeoutMs > 0 ? new AbortController() : undefined;
    const timeout = controller
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : undefined;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: controller?.signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError")
      ) {
        throw new TransientGenerationError(
          "Gemini timed out while generating a replacement Content Idea.",
        );
      }
      throw new TransientGenerationError(
        "Could not reach Gemini to generate a replacement Content Idea.",
      );
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!response.ok) {
      const rawBody = await response.text().catch(() => "");
      throw geminiErrorFromHttpResponse(response.status, rawBody);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new TransientGenerationError(
        "Gemini returned an unreadable replacement Content Idea response.",
      );
    }

    const text = extractGeminiText(payload);
    if (!text.trim()) {
      throw new TransientGenerationError(
        "Gemini returned an empty replacement Content Idea response.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonCodeFence(text));
    } catch {
      throw new TransientGenerationError(
        "Gemini returned a replacement Content Idea that was not valid JSON.",
      );
    }

    const card =
      parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>).card
        : undefined;
    if (
      card === null ||
      typeof card !== "object" ||
      Array.isArray(card)
    ) {
      throw new TransientGenerationError(
        "Gemini returned an unexpected replacement Content Idea shape.",
      );
    }
    const candidate = card as Record<string, unknown>;
    if (
      typeof candidate.hook !== "string" ||
      typeof candidate.angle !== "string" ||
      (typeof candidate.directionName !== "string" &&
        typeof candidate.directionId !== "string") ||
      typeof candidate.format !== "string" ||
      typeof candidate.platform !== "string"
    ) {
      throw new TransientGenerationError(
        "Gemini returned a replacement Content Idea without the required fields.",
      );
    }
    return {
      ...(typeof candidate.directionId === "string"
        ? { directionId: candidate.directionId }
        : {}),
      ...(typeof candidate.directionName === "string"
        ? { directionName: candidate.directionName }
        : {}),
      hook: candidate.hook,
      angle: candidate.angle,
      format: candidate.format,
      platform: candidate.platform,
    };
  }


  async embedText(text: string): Promise<number[]> {
    const apiKey = this.apiKey;
    if (!apiKey) {
      throw new GenerationError(
        "Gemini is not configured. Set GEMINI_API_KEY to embed Content Ideas.",
      );
    }

    const model = this.embeddingModel;
    const url = `${this.baseUrl}/models/${encodeURIComponent(model)}:embedContent`;
    const body = JSON.stringify({
      model: `models/${model}`,
      content: {
        parts: [{ text }],
      },
      outputDimensionality: EMBEDDING_DIMENSIONS,
    });

    const controller =
      this.timeoutMs > 0 ? new AbortController() : undefined;
    const timeout = controller
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : undefined;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: controller?.signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError")
      ) {
        throw new TransientGenerationError(
          "Gemini timed out while embedding Content Ideas.",
        );
      }
      throw new TransientGenerationError(
        "Could not reach Gemini to embed Content Ideas.",
      );
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!response.ok) {
      const rawBody = await response.text().catch(() => "");
      throw geminiErrorFromHttpResponse(
        response.status,
        rawBody,
        "GEMINI_EMBEDDING_MODEL",
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new TransientGenerationError(
        "Gemini returned an unreadable embedding response.",
      );
    }

    const embedding =
      payload !== null && typeof payload === "object" && !Array.isArray(payload)
        ? (payload as Record<string, unknown>).embedding
        : undefined;
    const values =
      embedding !== null &&
      typeof embedding === "object" &&
      !Array.isArray(embedding)
        ? (embedding as Record<string, unknown>).values
        : undefined;
    return assertValidEmbedding(
      values,
      "Gemini returned an invalid embedding vector.",
    );
  }

  async suggestWeeklyQuota(
    input: WeeklyQuotaSuggestionInput,
  ): Promise<WeeklyQuotaSuggestion> {
    const apiKey = this.apiKey;
    if (!apiKey) {
      throw new GenerationError(
        "Gemini is not configured. Set GEMINI_API_KEY to suggest a Weekly Quota.",
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildWeeklyQuotaPrompt(input) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: QUOTA_RESPONSE_SCHEMA,
        temperature: 0.3,
      },
    });

    const controller =
      this.timeoutMs > 0 ? new AbortController() : undefined;
    const timeout = controller
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : undefined;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: controller?.signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError")
      ) {
        throw new TransientGenerationError(
          "Gemini timed out while suggesting a Weekly Quota.",
        );
      }
      throw new TransientGenerationError(
        "Could not reach Gemini to suggest a Weekly Quota.",
      );
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!response.ok) {
      const rawBody = await response.text().catch(() => "");
      throw geminiErrorFromHttpResponse(response.status, rawBody);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new TransientGenerationError(
        "Gemini returned an unreadable Weekly Quota response.",
      );
    }

    const text = extractGeminiText(payload);
    if (!text.trim()) {
      throw new TransientGenerationError(
        "Gemini returned an empty Weekly Quota response.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonCodeFence(text));
    } catch {
      throw new TransientGenerationError(
        "Gemini returned a Weekly Quota suggestion that was not valid JSON.",
      );
    }

    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new TransientGenerationError(
        "Gemini returned an unexpected Weekly Quota suggestion shape.",
      );
    }
    const suggestion = parsed as Record<string, unknown>;
    if (
      typeof suggestion.suggested !== "number" ||
      !Number.isFinite(suggestion.suggested) ||
      typeof suggestion.reason !== "string"
    ) {
      throw new TransientGenerationError(
        "Gemini returned an unexpected Weekly Quota suggestion shape.",
      );
    }

    return { suggested: suggestion.suggested, reason: suggestion.reason };
  }
}

function stripJsonCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function extractGeminiText(payload: unknown): string {
  if (payload === null || typeof payload !== "object") return "";
  const candidates = (payload as Record<string, unknown>).candidates;
  if (!Array.isArray(candidates)) return "";
  const parts = candidates.flatMap((candidate) => {
    if (candidate === null || typeof candidate !== "object") return [];
    const content = (candidate as Record<string, unknown>).content;
    if (content === null || typeof content !== "object") return [];
    const candidateParts = (content as Record<string, unknown>).parts;
    return Array.isArray(candidateParts) ? candidateParts : [];
  });
  return parts
    .map((part) => {
      if (part === null || typeof part !== "object") return "";
      const text = (part as Record<string, unknown>).text;
      return typeof text === "string" ? text : "";
    })
    .join("");
}

export function geminiErrorFromHttpResponse(
  status: number,
  rawBody: string,
  modelEnvVar = "GEMINI_MODEL",
): GenerationError {
  let message = "";
  let statusName = "";
  let detailText = "";
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: {
        message?: unknown;
        status?: unknown;
        details?: unknown;
      };
    };
    if (parsed.error) {
      if (typeof parsed.error.message === "string") {
        message = parsed.error.message;
      }
      if (typeof parsed.error.status === "string") {
        statusName = parsed.error.status;
      }
      if (parsed.error.details !== undefined) {
        detailText = JSON.stringify(parsed.error.details);
      }
    }
  } catch {
    message = rawBody.trim().slice(0, 300);
  }

  if (status === 429) {
    const combined = `${statusName} ${message} ${detailText}`;
    const rateLimited = /per minute|per second|rate limit|too many requests/i.test(
      combined,
    );
    const quotaExhausted =
      /exceeded your current quota|quota exhausted|billing|current plan|free tier|requests per day|daily limit/i.test(
        combined,
      );
    if (quotaExhausted && !rateLimited) {
      return new QuotaExhaustedError(
        "Sonder's content generation quota is exhausted. Try again after the quota resets or configure a different Gemini key.",
      );
    }
    return new TransientGenerationError(
      "Gemini is rate limited right now. Please try again shortly.",
    );
  }

  if (status === 408 || status === 425 || status >= 500) {
    return new TransientGenerationError(
      `Gemini is temporarily unavailable (HTTP ${status}).`,
    );
  }

  if (status === 401 || status === 403) {
    return new GenerationError(
      "Gemini rejected the API key. Check GEMINI_API_KEY and its permissions.",
    );
  }

  if (status === 404) {
    return new GenerationError(
      `The configured Gemini model is unavailable. Check ${modelEnvVar}.`,
    );
  }

  return new GenerationError(
    `Gemini could not generate Content Directions (HTTP ${status}).`,
  );
}
