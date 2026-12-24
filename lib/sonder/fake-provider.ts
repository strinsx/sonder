import {
  suggestDeterministicWeeklyQuota,
  type ContentProvider,
  type DirectionProposalInput,
  type WeeklyQuotaSuggestionInput,
} from "./providers";
import type {
  ContentDirectionDraft,
  WeeklyQuotaSuggestion,
} from "./types";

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
 * Test seam for ContentProvider. Script one response per call (drafts, an
 * error to throw, or a function); once the script is exhausted it returns a
 * valid default set of four Content Directions.
 */
export class FakeContentProvider implements ContentProvider {
  readonly calls: DirectionProposalInput[] = [];
  readonly quotaCalls: WeeklyQuotaSuggestionInput[] = [];
  private readonly responses: FakeProviderResponse[];
  private readonly quotaResponses: FakeQuotaProviderResponse[];

  constructor(
    options: {
      responses?: FakeProviderResponse[];
      quotaResponses?: FakeQuotaProviderResponse[];
    } = {},
  ) {
    this.responses = [...(options.responses ?? [])];
    this.quotaResponses = [...(options.quotaResponses ?? [])];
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
}
