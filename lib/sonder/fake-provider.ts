import {
  buildDeterministicDeckCards,
  buildDeterministicReplacementCard,
  suggestDeterministicWeeklyQuota,
  type ContentProvider,
  type DirectionProposalInput,
  type GenerateDeckInput,
  type GenerateReplacementInput,
  type WeeklyQuotaSuggestionInput,
} from "./providers";
import type {
  ContentDirectionDraft,
  GeneratedIdeaCard,
  WeeklyQuotaSuggestion,
} from "./types";

export { FakePushProvider } from "./fake-push";

export type FakeProviderResponse =
  | ContentDirectionDraft[]
  | Error
  | ((
      input: DirectionProposalInput,
    ) => ContentDirectionDraft[] | Promise<ContentDirectionDraft[]>);

export type FakeQuotaProviderResponse =
  | WeeklyQuotaSuggestion
  | Error
  | ((
      input: WeeklyQuotaSuggestionInput,
    ) => WeeklyQuotaSuggestion | Promise<WeeklyQuotaSuggestion>);

export type FakeDeckProviderResponse =
  | GeneratedIdeaCard[]
  | Error
  | ((
      input: GenerateDeckInput,
    ) => GeneratedIdeaCard[] | Promise<GeneratedIdeaCard[]>);

export type FakeReplacementProviderResponse =
  | GeneratedIdeaCard
  | Error
  | ((
      input: GenerateReplacementInput,
    ) => GeneratedIdeaCard | Promise<GeneratedIdeaCard>);

const DEFAULT_DIRECTIONS: ContentDirectionDraft[] = [
  {
    name: "Behind the Work",
    description: "Process notes and decisions from day-to-day work.",
  },
  {
    name: "Practical Playbooks",
    description: "Step-by-step lessons the audience can apply right away.",
  },
  {
    name: "Field Notes",
    description: "Observations and small experiments that build a point of view.",
  },
  {
    name: "Audience Questions",
    description: "Direct answers to the questions the audience is already asking.",
  },
];

/**
 * Test seam for ContentProvider. Script one response per call (drafts/deck
 * cards, an error to throw, or a function); once the script is exhausted it
 * returns deterministic default output.
 */
export class FakeContentProvider implements ContentProvider {
  readonly calls: DirectionProposalInput[] = [];
  readonly quotaCalls: WeeklyQuotaSuggestionInput[] = [];
  readonly deckCalls: GenerateDeckInput[] = [];
  readonly replacementCalls: GenerateReplacementInput[] = [];
  private readonly responses: FakeProviderResponse[];
  private readonly quotaResponses: FakeQuotaProviderResponse[];
  private readonly deckResponses: FakeDeckProviderResponse[];
  private readonly replacementResponses: FakeReplacementProviderResponse[];

  constructor(
    options: {
      responses?: FakeProviderResponse[];
      quotaResponses?: FakeQuotaProviderResponse[];
      deckResponses?: FakeDeckProviderResponse[];
      replacementResponses?: FakeReplacementProviderResponse[];
    } = {},
  ) {
    this.responses = [...(options.responses ?? [])];
    this.quotaResponses = [...(options.quotaResponses ?? [])];
    this.deckResponses = [...(options.deckResponses ?? [])];
    this.replacementResponses = [...(options.replacementResponses ?? [])];
  }

  async proposeDirections(
    input: DirectionProposalInput,
  ): Promise<ContentDirectionDraft[]> {
    this.calls.push(structuredClone(input));
    const next = this.responses.shift();
    if (next instanceof Error) throw next;
    if (typeof next === "function") {
      return next(input);
    }
    return (next ?? DEFAULT_DIRECTIONS).map((direction) => ({ ...direction }));
  }

  async suggestWeeklyQuota(
    input: WeeklyQuotaSuggestionInput,
  ): Promise<WeeklyQuotaSuggestion> {
    this.quotaCalls.push(structuredClone(input));
    const next = this.quotaResponses.shift();
    if (next instanceof Error) throw next;
    if (typeof next === "function") {
      const resolved = await next(input);
      return { suggested: resolved.suggested, reason: resolved.reason };
    }
    return next
      ? { suggested: next.suggested, reason: next.reason }
      : suggestDeterministicWeeklyQuota(input);
  }

  async generateDeck(input: GenerateDeckInput): Promise<GeneratedIdeaCard[]> {
    this.deckCalls.push(structuredClone(input));
    const next = this.deckResponses.shift();
    if (next instanceof Error) throw next;
    if (typeof next === "function") {
      return structuredClone(await next(input));
    }
    if (next) {
      return structuredClone(next);
    }
    return structuredClone(buildDeterministicDeckCards(input));
  }

  async generateReplacement(
    input: GenerateReplacementInput,
  ): Promise<GeneratedIdeaCard> {
    this.replacementCalls.push(structuredClone(input));
    const next = this.replacementResponses.shift();
    if (next instanceof Error) throw next;
    if (typeof next === "function") {
      return structuredClone(await next(input));
    }
    if (next) {
      return structuredClone(next);
    }
    return structuredClone(buildDeterministicReplacementCard(input));
  }
}
