import { afterEach, describe, expect, it } from "vitest";

import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
} from "@/lib/sonder/errors";
import {
  DEFAULT_GEMINI_MODEL,
  GeminiContentProvider,
  buildDeckPrompt,
  buildDirectionPrompt,
  buildReplacementPrompt,
  buildWeeklyQuotaPrompt,
  geminiErrorFromHttpResponse,
} from "@/lib/sonder/gemini";
import {
  DeterministicContentProvider,
  createContentProvider,
  type DirectionProposalInput,
  type GenerateReplacementInput,
} from "@/lib/sonder/providers";
import {
  FORMATS,
  formatsForPlatform,
  type ContentDirectionDraft,
} from "@/lib/sonder/types";

const INPUT: DirectionProposalInput = {
  answers: {
    q1: "I teach ceramicists how to price their work.",
    q2: "Independent studio potters.",
    q3: "Pricing scripts they can reuse.",
    q4: "Ten years running a profitable studio.",
    platforms: ["Instagram", "YouTube"],
    otherPlatform: "Substack",
    goal: "customers",
    notes: "Focus on seasonal drops.",
  },
  language: "Spanish",
  platforms: ["Instagram", "YouTube", "Substack"],
  goal: "customers",
};

const DIRECTIONS: ContentDirectionDraft[] = [
  { name: "Precios con confianza", description: "Guías para cobrar mejor." },
  { name: "Detrás del taller", description: "Procesos y decisiones del estudio." },
  { name: "Temporadas rentables", description: "Ideas para lanzamientos estacionales." },
];

const originalEnv = {
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL,
};

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", originalEnv.apiKey);
  restoreEnv("GEMINI_MODEL", originalEnv.model);
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function geminiResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("GeminiContentProvider", () => {
  it("calls generateContent with the configured model, API key header, JSON schema, and full prompt inputs", async () => {
    delete process.env.GEMINI_MODEL;
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const provider = new GeminiContentProvider({
      apiKey: "test-gemini-key",
      fetch: async (url, init) => {
        capturedUrl = String(url);
        capturedInit = init;
        return geminiResponse(JSON.stringify({ directions: DIRECTIONS }));
      },
    });

    const result = await provider.proposeDirections(INPUT);

    expect(result).toEqual(DIRECTIONS);
    expect(capturedUrl).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
    );
    expect(capturedInit?.method).toBe("POST");
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-gemini-key");
    expect(headers["content-type"]).toBe("application/json");

    const body = JSON.parse(String(capturedInit?.body)) as {
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      generationConfig: {
        responseMimeType: string;
        responseSchema: unknown;
        temperature: number;
      };
    };
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toMatchObject({
      type: "OBJECT",
      properties: {
        directions: {
          type: "ARRAY",
          minItems: 3,
          maxItems: 5,
          items: {
            type: "OBJECT",
            properties: {
              name: { type: "STRING" },
              description: { type: "STRING" },
            },
            required: ["name", "description"],
          },
        },
      },
      required: ["directions"],
    });

    const prompt = body.contents[0].parts[0].text;
    expect(prompt).toContain("Spanish");
    expect(prompt).toContain("I teach ceramicists how to price their work.");
    expect(prompt).toContain("Independent studio potters.");
    expect(prompt).toContain("Instagram, YouTube, Substack");
    expect(prompt).toContain("attracting customers");
    expect(prompt).toContain("Focus on seasonal drops.");
  });

  it("reads the model and API key from environment variables", async () => {
    process.env.GEMINI_API_KEY = "env-key";
    process.env.GEMINI_MODEL = "gemini-custom-model";
    let capturedUrl = "";
    let capturedKey = "";
    const provider = new GeminiContentProvider({
      fetch: async (url, init) => {
        capturedUrl = String(url);
        capturedKey = (init?.headers as Record<string, string>)[
          "x-goog-api-key"
        ];
        return geminiResponse(JSON.stringify({ directions: DIRECTIONS }));
      },
    });

    await provider.proposeDirections(INPUT);

    expect(capturedUrl).toContain("/models/gemini-custom-model:generateContent");
    expect(capturedKey).toBe("env-key");
  });

  it("requires a Gemini API key before attempting a request", async () => {
    delete process.env.GEMINI_API_KEY;
    const provider = new GeminiContentProvider({
      fetch: async () => {
        throw new Error("fetch should not be called");
      },
    });

    await expect(provider.proposeDirections(INPUT)).rejects.toBeInstanceOf(
      GenerationError,
    );
  });

  it("maps network failures and invalid responses to transient errors", async () => {
    const networkProvider = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => {
        throw new TypeError("network down");
      },
    });
    await expect(networkProvider.proposeDirections(INPUT)).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const badJsonProvider = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => geminiResponse("not valid json"),
    });
    await expect(badJsonProvider.proposeDirections(INPUT)).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const wrongShapeProvider = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => geminiResponse(JSON.stringify({ items: DIRECTIONS })),
    });
    await expect(
      wrongShapeProvider.proposeDirections(INPUT),
    ).rejects.toBeInstanceOf(TransientGenerationError);
  });

  it("classifies Gemini HTTP errors into quota, transient, and persistent failures", () => {
    const quota = geminiErrorFromHttpResponse(
      429,
      JSON.stringify({
        error: {
          status: "RESOURCE_EXHAUSTED",
          message:
            "You exceeded your current quota, please check your plan and billing details.",
        },
      }),
    );
    expect(quota).toBeInstanceOf(QuotaExhaustedError);

    const rateLimit = geminiErrorFromHttpResponse(
      429,
      JSON.stringify({
        error: {
          status: "RESOURCE_EXHAUSTED",
          message:
            "Quota exceeded for quota metric 'Generate Content API requests per minute'.",
        },
      }),
    );
    expect(rateLimit).toBeInstanceOf(TransientGenerationError);

    expect(geminiErrorFromHttpResponse(503, "{}")).toBeInstanceOf(
      TransientGenerationError,
    );
    expect(geminiErrorFromHttpResponse(400, "{}")).toBeInstanceOf(
      GenerationError,
    );
    expect(geminiErrorFromHttpResponse(401, "{}")).toBeInstanceOf(
      GenerationError,
    );
  });

  it("suggests a Weekly Quota through structured JSON using platforms and goal", async () => {
    const captured: {
      body?: {
        contents: Array<{ parts: Array<{ text: string }> }>;
        generationConfig: {
          responseMimeType: string;
          responseSchema: {
            type: string;
            properties: Record<string, Record<string, unknown>>;
            required: string[];
          };
        };
      };
    } = {};
    const provider = new GeminiContentProvider({
      apiKey: "test-gemini-key",
      fetch: async (_url, init) => {
        captured.body = JSON.parse(String(init?.body));
        return geminiResponse(
          JSON.stringify({
            suggested: 4,
            reason: "Four platforms and an education goal fit four pieces a week.",
          }),
        );
      },
    });

    const suggestion = await provider.suggestWeeklyQuota({
      platforms: ["Instagram", "YouTube", "LinkedIn", "Newsletter"],
      goal: "educate",
    });

    expect(suggestion).toEqual({
      suggested: 4,
      reason: "Four platforms and an education goal fit four pieces a week.",
    });
    expect(captured.body?.generationConfig.responseMimeType).toBe(
      "application/json",
    );
    expect(captured.body?.generationConfig.responseSchema).toMatchObject({
      type: "OBJECT",
      properties: {
        suggested: { type: "INTEGER", minimum: 1, maximum: 7 },
        reason: { type: "STRING" },
      },
      required: ["suggested", "reason"],
    });
    const prompt = buildWeeklyQuotaPrompt({
      platforms: ["Instagram", "YouTube", "LinkedIn", "Newsletter"],
      goal: "educate",
    });
    expect(prompt).toContain("Instagram, YouTube, LinkedIn, Newsletter");
    expect(prompt).toContain("educating");
    expect(prompt).toContain("1 to 7");
  });

  it("requires a Gemini API key and maps invalid Weekly Quota output to transient errors", async () => {
    delete process.env.GEMINI_API_KEY;
    const noKey = new GeminiContentProvider({
      fetch: async () => {
        throw new Error("fetch should not be called");
      },
    });
    await expect(
      noKey.suggestWeeklyQuota({ platforms: ["Blog"], goal: "authority" }),
    ).rejects.toBeInstanceOf(GenerationError);

    const invalidShape = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        geminiResponse(JSON.stringify({ suggested: "four", reason: "x" })),
    });
    await expect(
      invalidShape.suggestWeeklyQuota({ platforms: ["Blog"], goal: "authority" }),
    ).rejects.toBeInstanceOf(TransientGenerationError);

    const network = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => {
        throw new TypeError("network down");
      },
    });
    await expect(
      network.suggestWeeklyQuota({ platforms: ["Blog"], goal: "authority" }),
    ).rejects.toBeInstanceOf(TransientGenerationError);
  });

  it("generates Deck cards through structured JSON with balanced direction and platform guidance", async () => {
    const captured: {
      body?: {
        contents: Array<{ parts: Array<{ text: string }> }>;
        generationConfig: {
          responseMimeType: string;
          responseSchema: {
            type: string;
            properties: Record<string, Record<string, unknown>>;
          };
        };
      };
    } = {};
    const cards = [
      {
        directionName: "Detrás del taller",
        hook: "El hábito que ojalá hubiera empezado antes",
        angle: "Una mirada concreta al proceso diario.",
        format: "Carousel",
        platform: "Instagram",
      },
    ];
    const provider = new GeminiContentProvider({
      apiKey: "test-gemini-key",
      fetch: async (_url, init) => {
        captured.body = JSON.parse(String(init?.body));
        return geminiResponse(JSON.stringify({ cards }));
      },
    });

    const result = await provider.generateDeck({
      answers: INPUT.answers,
      language: "Spanish",
      directions: DIRECTIONS.map((direction, index) => ({
        id: `d${index + 1}`,
        name: direction.name,
        description: direction.description,
      })),
      platforms: ["Instagram", "YouTube", "Substack"],
      goal: "customers",
      targetCount: 20,
      recentHistory: [
        { directionName: "Detrás del taller", hook: "Una idea anterior" },
      ],
    });

    expect(result).toEqual(cards);
    expect(captured.body?.generationConfig.responseMimeType).toBe(
      "application/json",
    );
    const schema = captured.body?.generationConfig.responseSchema as {
      properties?: {
        cards?: {
          minItems?: number;
          maxItems?: number;
          items?: {
            properties?: Record<string, { enum?: string[] }>;
            required?: string[];
          };
        };
      };
    };
    expect(schema.properties?.cards?.maxItems).toBe(20);
    expect(schema.properties?.cards?.items?.required).toEqual([
      "directionName",
      "hook",
      "angle",
      "format",
      "platform",
    ]);
    expect(schema.properties?.cards?.items?.properties?.format?.enum).toEqual(
      expect.arrayContaining(["Short video", "Carousel", "Article"]),
    );

    const prompt = buildDeckPrompt({
      answers: INPUT.answers,
      language: "Spanish",
      directions: DIRECTIONS.map((direction, index) => ({
        id: `d${index + 1}`,
        name: direction.name,
        description: direction.description,
      })),
      platforms: ["Instagram", "YouTube", "Substack"],
      goal: "customers",
      targetCount: 20,
      recentHistory: [
        { directionName: "Detrás del taller", hook: "Una idea anterior" },
      ],
    });
    expect(captured.body?.contents[0].parts[0].text).toBe(prompt);
    expect(prompt).toContain("Spanish");
    expect(prompt).toContain("I teach ceramicists how to price their work.");
    expect(prompt).toContain("Detrás del taller");
    expect(prompt).toContain("Instagram, YouTube, Substack");
    expect(prompt).toContain("attracting customers");
    expect(prompt).toContain("Una idea anterior");
    expect(prompt).toContain("Do not write a full script");
  });

  it("requires a Gemini API key and maps invalid Deck output to transient errors", async () => {
    delete process.env.GEMINI_API_KEY;
    const noKey = new GeminiContentProvider({
      fetch: async () => {
        throw new Error("fetch should not be called");
      },
    });
    const deckInput = {
      answers: INPUT.answers,
      language: "Spanish" as const,
      directions: DIRECTIONS.map((direction, index) => ({
        id: `d${index + 1}`,
        name: direction.name,
        description: direction.description,
      })),
      platforms: ["Instagram"],
      goal: "customers" as const,
      targetCount: 20,
    };
    await expect(noKey.generateDeck(deckInput)).rejects.toBeInstanceOf(
      GenerationError,
    );

    const invalidShape = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => geminiResponse(JSON.stringify({ items: [] })),
    });
    await expect(invalidShape.generateDeck(deckInput)).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const missingFields = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        geminiResponse(JSON.stringify({ cards: [{ hook: "Hook" }] })),
    });
    await expect(missingFields.generateDeck(deckInput)).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const network = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => {
        throw new TypeError("network down");
      },
    });
    await expect(network.generateDeck(deckInput)).rejects.toBeInstanceOf(
      TransientGenerationError,
    );
  });

  it("generates a fresh same-direction replacement through structured JSON with locked-direction guidance", async () => {
    const captured: {
      body?: {
        contents: Array<{ parts: Array<{ text: string }> }>;
        generationConfig: {
          responseMimeType: string;
          responseSchema: {
            type: string;
            properties?: {
              card?: {
                properties?: Record<string, { enum?: string[] }>;
                required?: string[];
              };
            };
          };
        };
      };
    } = {};
    const replacement: GenerateReplacementInput = {
      answers: INPUT.answers,
      language: "Spanish",
      directions: DIRECTIONS.map((direction, index) => ({
        id: `d${index + 1}`,
        name: direction.name,
        description: direction.description,
      })),
      direction: {
        id: "d2",
        name: "Detrás del taller",
        description: DIRECTIONS[1].description,
      },
      platforms: ["Instagram", "YouTube", "Substack"],
      goal: "customers",
      recentHistory: [
        { directionName: "Detrás del taller", hook: "Una idea anterior" },
      ],
      excludedHooks: ["Una idea anterior", "Otra idea"],
    };
    const provider = new GeminiContentProvider({
      apiKey: "test-gemini-key",
      fetch: async (_url, init) => {
        captured.body = JSON.parse(String(init?.body));
        return geminiResponse(
          JSON.stringify({
            card: {
              directionId: "d2",
              directionName: "Detrás del taller",
              hook: "Una idea completamente nueva",
              angle: "Un ángulo fresco sobre el proceso.",
              format: "Carousel",
              platform: "Instagram",
            },
          }),
        );
      },
    });

    const result = await provider.generateReplacement(replacement);

    expect(result).toEqual({
      directionId: "d2",
      directionName: "Detrás del taller",
      hook: "Una idea completamente nueva",
      angle: "Un ángulo fresco sobre el proceso.",
      format: "Carousel",
      platform: "Instagram",
    });
    expect(captured.body?.generationConfig.responseMimeType).toBe(
      "application/json",
    );
    const schema = captured.body?.generationConfig.responseSchema;
    expect(schema?.properties?.card?.required).toEqual([
      "directionName",
      "hook",
      "angle",
      "format",
      "platform",
    ]);
    expect(schema?.properties?.card?.properties?.format?.enum).toEqual([
      ...FORMATS,
    ]);
    const prompt = captured.body?.contents[0].parts[0].text ?? "";
    expect(prompt).toBe(buildReplacementPrompt(replacement));
    expect(prompt).toContain("Spanish");
    expect(prompt).toContain("I teach ceramicists how to price their work.");
    expect(prompt).toContain("Detrás del taller");
    expect(prompt).toContain("Instagram, YouTube, Substack");
    expect(prompt).toContain("attracting customers");
    expect(prompt).toContain("Una idea anterior");
    expect(prompt).toContain("Otra idea");
    expect(prompt).toContain("Do not switch to a different Content Direction");
    expect(prompt).toContain("never write a full script");
  });

  it("requires a Gemini API key and maps invalid replacement output to transient errors", async () => {
    delete process.env.GEMINI_API_KEY;
    const replacement: GenerateReplacementInput = {
      answers: INPUT.answers,
      language: "Spanish",
      directions: DIRECTIONS.map((direction, index) => ({
        id: `d${index + 1}`,
        name: direction.name,
        description: direction.description,
      })),
      direction: {
        id: "d1",
        name: "Precios con confianza",
        description: DIRECTIONS[0].description,
      },
      platforms: ["Instagram"],
      goal: "customers",
    };
    const noKey = new GeminiContentProvider({
      fetch: async () => {
        throw new Error("fetch should not be called");
      },
    });
    await expect(
      noKey.generateReplacement(replacement),
    ).rejects.toBeInstanceOf(GenerationError);

    const invalidShape = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => geminiResponse(JSON.stringify({ cards: [] })),
    });
    await expect(
      invalidShape.generateReplacement(replacement),
    ).rejects.toBeInstanceOf(TransientGenerationError);

    const missingFields = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        geminiResponse(
          JSON.stringify({
            card: {
              directionName: "Precios con confianza",
              hook: "Hook",
            },
          }),
        ),
    });
    await expect(
      missingFields.generateReplacement(replacement),
    ).rejects.toBeInstanceOf(TransientGenerationError);

    const quota = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        new Response(
          JSON.stringify({
            error: {
              status: "RESOURCE_EXHAUSTED",
              message:
                "You exceeded your current quota, please check your plan and billing details.",
            },
          }),
          { status: 429, headers: { "content-type": "application/json" } },
        ),
    });
    await expect(
      quota.generateReplacement(replacement),
    ).rejects.toBeInstanceOf(QuotaExhaustedError);

    const network = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => {
        throw new TypeError("network down");
      },
    });
    await expect(
      network.generateReplacement(replacement),
    ).rejects.toBeInstanceOf(TransientGenerationError);
  });

  it("builds a localized prompt including every onboarding input", () => {
    const prompt = buildDirectionPrompt({
      ...INPUT,
      language: "French",
    });
    expect(prompt).toContain("French");
    expect(prompt).toContain("I teach ceramicists how to price their work.");
    expect(prompt).toContain("Independent studio potters.");
    expect(prompt).toContain("Pricing scripts they can reuse.");
    expect(prompt).toContain("Ten years running a profitable studio.");
    expect(prompt).toContain("Instagram, YouTube, Substack");
    expect(prompt).toContain("attracting customers");
  });

  it("builds a refresh prompt with current answers and active/retired direction context", () => {
    const prompt = buildDirectionPrompt({
      ...INPUT,
      mode: "refresh",
      answers: {
        ...INPUT.answers,
        q1: "I now teach a small cohort of ceramicists every month.",
      },
      currentAnswers: INPUT.answers,
      activeDirections: [
        { name: "Pricing confidence", description: "Pricing guides." },
      ],
      retiredDirections: [
        { name: "Studio diary", description: "Early studio notes." },
      ],
    });

    expect(prompt).toContain("refresh");
    expect(prompt).toMatch(/fresh/i);
    expect(prompt).toContain(
      "I now teach a small cohort of ceramicists every month.",
    );
    expect(prompt).toContain("Previous answers:");
    expect(prompt).toContain(
      "I teach ceramicists how to price their work.",
    );
    expect(prompt).toContain("Current active Content Directions");
    expect(prompt).toContain("Pricing confidence");
    expect(prompt).toContain("Retired Content Directions");
    expect(prompt).toContain("Studio diary");
    expect(prompt).toContain("distinct");
  });
});

describe("DeterministicContentProvider and runtime provider selection", () => {
  it("returns deterministic 3-5 plausible directions in the selected language", async () => {
    const provider = new DeterministicContentProvider();

    const first = await provider.proposeDirections(INPUT);
    const second = await provider.proposeDirections(INPUT);
    const english = await provider.proposeDirections({
      ...INPUT,
      language: "English",
    });

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThanOrEqual(3);
    expect(first.length).toBeLessThanOrEqual(5);
    for (const direction of first) {
      expect(direction.name.trim().length).toBeGreaterThan(0);
      expect(direction.description.trim().length).toBeGreaterThan(0);
    }
    expect(english).not.toEqual(first);
  });

  it("produces a deterministic localized fresh same-direction replacement from selected platforms and allowed formats", async () => {
    const provider = new DeterministicContentProvider();
    const input: GenerateReplacementInput = {
      answers: INPUT.answers,
      language: "Spanish",
      directions: DIRECTIONS.map((direction, index) => ({
        id: `d${index + 1}`,
        name: direction.name,
        description: direction.description,
      })),
      direction: {
        id: "d2",
        name: "Detrás del taller",
        description: DIRECTIONS[1].description,
      },
      platforms: ["Instagram", "YouTube", "Substack"],
      goal: "customers",
      recentHistory: [
        {
          directionName: "Detrás del taller",
          hook: "El hábito de Detrás del taller que ojalá hubiera empezado antes",
        },
      ],
    };

    const first = await provider.generateReplacement(input);
    const second = await provider.generateReplacement(input);

    expect(first).toEqual(second);
    expect(first.directionId).toBe("d2");
    expect(first.directionName).toBe("Detrás del taller");
    expect(first.hook.trim().length).toBeGreaterThan(0);
    expect(first.angle.trim().length).toBeGreaterThan(0);
    expect(first.hook).not.toBe(
      "El hábito de Detrás del taller que ojalá hubiera empezado antes",
    );
    expect(["Instagram", "YouTube", "Substack"]).toContain(first.platform);
    expect(formatsForPlatform(first.platform!)).toContain(first.format);
  });

  it("uses deterministic generation only in local mode and never silently falls back in production", async () => {
    delete process.env.GEMINI_API_KEY;
    const production = createContentProvider({
      localMode: false,
      deterministicDelayMs: 0,
    });
    expect(production).toBeInstanceOf(GeminiContentProvider);
    await expect(production.generateDeck({
      answers: {
        q1: "I write",
        q2: "Founders",
        q3: "Clarity",
        q4: "Experience",
        platforms: ["Instagram"],
        otherPlatform: "",
        goal: "audience",
        notes: "",
      },
      language: "English",
      directions: [{ id: "d1", name: "Practical Playbooks", description: "Steps." }],
      platforms: ["Instagram"],
      goal: "audience",
      targetCount: 1,
    })).rejects.toBeInstanceOf(GenerationError);
    expect(
      createContentProvider({ localMode: true, deterministicDelayMs: 0 }),
    ).toBeInstanceOf(DeterministicContentProvider);

    process.env.GEMINI_API_KEY = "key";
    expect(createContentProvider({ localMode: true })).toBeInstanceOf(
      DeterministicContentProvider,
    );
    expect(createContentProvider({ localMode: false })).toBeInstanceOf(
      GeminiContentProvider,
    );
  });
});
