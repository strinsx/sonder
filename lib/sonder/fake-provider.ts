import type {
  ContentProvider,
  DirectionProposalInput,
} from "./providers";
import type { ContentDirectionDraft } from "./types";

export type FakeProviderResponse =
  | ContentDirectionDraft[]
  | Error
  | ((
      input: DirectionProposalInput,
    ) => ContentDirectionDraft[] | Promise<ContentDirectionDraft[]>);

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
  private readonly responses: FakeProviderResponse[];

  constructor(options: { responses?: FakeProviderResponse[] } = {}) {
    this.responses = [...(options.responses ?? [])];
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
}
