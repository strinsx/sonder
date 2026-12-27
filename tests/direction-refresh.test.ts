import { describe, expect, it } from "vitest";

import {
  NotFoundError,
  QuotaExhaustedError,
  TransientGenerationError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { DeterministicContentProvider } from "@/lib/sonder/providers";
import {
  createSonderService,
  type ApplyDirectionRefreshInput,
  type RetryOptions,
} from "@/lib/sonder/service";
import type {
  ContentDirection,
  ContentDirectionDraft,
} from "@/lib/sonder/types";

const NOW = new Date("2026-01-15T10:00:00.000Z");

const ALICE = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
};

const BOB = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "bob@example.com",
  name: "Bob",
};

const INITIAL: ContentDirectionDraft[] = [
  {
    name: "Behind the Work",
    description: "Process notes and decisions from day-to-day studio work.",
  },
  {
    name: "Practical Playbooks",
    description: "Step-by-step lessons the audience can apply right away.",
  },
  {
    name: "Field Notes",
    description: "Small experiments and observations that build a point of view.",
  },
  {
    name: "Audience Questions",
    description: "Answers to the questions the audience is already asking.",
  },
];

const REFRESHED: ContentDirectionDraft[] = [
  {
    name: "Studio Notes",
    description: "Short reflections and decisions from ongoing projects.",
  },
  {
    name: "How-To Sessions",
    description: "Practical walkthroughs the audience can try today.",
  },
  {
    name: "Lessons Learned",
    description: "Honest takeaways from mistakes, experiments, and iterations.",
  },
  {
    name: "Behind the Scenes",
    description: "The routines, tools, and choices behind the work.",
  },
];

const ENGLISH_ANSWERS = {
  q1: "I help solo creators publish consistently without burning out.",
  q2: "Independent creators who want a calmer publishing routine.",
  q3: "Practical ideas and repeatable weekly systems they can use right away.",
  q4: "I have built content routines for my own studio for six years.",
  platforms: ["Instagram", "Newsletter"] as (
    | "Instagram"
    | "Newsletter"
  )[],
  otherPlatform: " Substack ",
  goal: "educate" as const,
  notes: "Prefer practical, specific ideas.",
};

const SPANISH_ANSWERS = {
  q1: "Ayudo a creadores a publicar contenido con una rutina para la semana",
  q2: "Personas que quiero que publiquen con constancia",
  q3: "Una guía para que publiquen",
  q4: "Soy creador y quiero compartir lo que sé",
  platforms: ["Instagram", "Newsletter"] as (
    | "Instagram"
    | "Newsletter"
  )[],
  otherPlatform: "Substack",
  goal: "educate" as const,
  notes: "Prefiero ideas prácticas.",
};

function createTestService(
  options: {
    provider?: FakeContentProvider;
    retry?: RetryOptions;
    repo?: MemoryRepository;
    now?: Date;
  } = {},
) {
  const repo = options.repo ?? new MemoryRepository();
  let idCounter = 0;
  const provider = options.provider ?? new FakeContentProvider();
  let currentNow = options.now ?? NOW;
  const service = createSonderService({
    repo,
    provider,
    clock: () => currentNow,
    ids: () => `refresh-id-${++idCounter}`,
    retry: { sleep: async () => {}, ...options.retry },
  });
  return {
    repo,
    service,
    provider,
    setNow: (next: Date) => {
      currentNow = next;
    },
  };
}

type TestService = ReturnType<typeof createTestService>["service"];

async function seedOnboarding(
  service: TestService,
  options: {
    creator?: typeof ALICE | typeof BOB;
    answers?: typeof ENGLISH_ANSWERS | typeof SPANISH_ANSWERS;
    language?:
      | "match_answers"
      | "English"
      | "Spanish"
      | "French"
      | "German";
    directions?: ContentDirectionDraft[];
    timezone?: string;
    quota?: number;
  } = {},
) {
  const creator = options.creator ?? ALICE;
  await service.ensureProfile(creator);
  await service.updateAnswers(creator.id, {
    language: options.language ?? "match_answers",
    answers: options.answers ?? ENGLISH_ANSWERS,
  });
  const approved = await service.approveDirections(
    creator.id,
    options.directions ?? INITIAL,
  );
  await service.completeOnboarding(creator.id, {
    quota: options.quota ?? 4,
    timezone: options.timezone ?? "UTC",
  });
  return approved;
}

function decisionsFor(
  active: ContentDirection[],
  input: {
    keepActive: string[];
    keepProposed: number[];
    proposedCount: number;
  },
): Pick<
  ApplyDirectionRefreshInput,
  "activeDecisions" | "proposedDecisions"
> {
  const keepActive = new Set(input.keepActive);
  const keepProposed = new Set(input.keepProposed);
  return {
    activeDecisions: active.map((direction) => ({
      id: direction.id,
      action: keepActive.has(direction.id) ? "keep" : "replace",
    })),
    proposedDecisions: Array.from(
      { length: input.proposedCount },
      (_, index) => ({
        index,
        action: keepProposed.has(index) ? "keep" : "skip",
      }),
    ),
  };
}

describe("Content Direction Refresh state and proposals", () => {
  it("exposes the five pre-filled Onboarding Questions, language, and active/retired history", async () => {
    const { service } = createTestService();
    const first = await seedOnboarding(service, {
      answers: SPANISH_ANSWERS,
    });
    // Retire the first set into history, then seed a fresh active set.
    await service.approveDirections(ALICE.id, INITIAL.slice(0, 3));
    const activeBefore = await service.getActiveDirections(ALICE.id);

    const state = await service.getDirectionRefreshState(ALICE.id);

    expect(state.answers).toEqual({
      ...SPANISH_ANSWERS,
      otherPlatform: "Substack",
    });
    expect(state.profile.answers).toEqual(state.answers);
    expect(state.language).toBe("match_answers");
    expect(state.matchedLanguage).toBe("Spanish");
    expect(state.writingLanguage).toBe("Spanish");
    expect(state.activeDirections).toEqual(activeBefore);
    expect(state.retiredDirections.map((direction) => direction.id).sort()).toEqual(
      first.map((direction) => direction.id).sort(),
    );
    expect(state.retiredDirections.every((direction) => direction.status === "retired")).toBe(true);
    expect(state.retiredDirections.every((direction) => direction.retiredAt === NOW.toISOString())).toBe(true);
  });

  it("uses an explicit language override while still reporting the matched language", async () => {
    const { service } = createTestService();
    await seedOnboarding(service, {
      answers: SPANISH_ANSWERS,
      language: "French",
    });

    const state = await service.getDirectionRefreshState(ALICE.id);

    expect(state.language).toBe("French");
    expect(state.matchedLanguage).toBe("Spanish");
    expect(state.writingLanguage).toBe("French");
  });

  it("requires an existing Creator profile", async () => {
    const { service } = createTestService();

    await expect(
      service.getDirectionRefreshState(ALICE.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.proposeDirectionRefresh(ALICE.id, ENGLISH_ANSWERS),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        answers: ENGLISH_ANSWERS,
        proposedDirections: REFRESHED,
        ...decisionsFor([], {
          keepActive: [],
          keepProposed: [],
          proposedCount: 0,
        }),
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("proposes a refreshed set with full answers, current answers, and active/retired context without persisting anything", async () => {
    const provider = new FakeContentProvider({ responses: [REFRESHED] });
    const { service, repo } = createTestService({ provider });
    const initial = await seedOnboarding(service, {
      answers: ENGLISH_ANSWERS,
    });
    await service.approveDirections(ALICE.id, INITIAL.slice(0, 3));
    const activeBefore = await service.getActiveDirections(ALICE.id);
    const profileBefore = await service.getProfile(ALICE.id);

    const refreshedAnswers = {
      ...ENGLISH_ANSWERS,
      q1: "  I help solo creators publish consistently without burning out.  ",
      q2: "Independent creators who want a calmer publishing routine.",
      q3: "Practical ideas and repeatable weekly systems they can use right away.",
      q4: "I have built content routines for my own studio for six years.",
      otherPlatform: " Substack ",
      notes: " Prefer practical, specific ideas. ",
    };

    const proposal = await service.proposeDirectionRefresh(
      ALICE.id,
      refreshedAnswers,
    );

    expect(proposal.proposedDirections).toEqual(REFRESHED);
    expect(proposal.answers).toEqual({
      ...ENGLISH_ANSWERS,
      otherPlatform: "Substack",
    });
    expect(proposal.language).toBe("match_answers");
    expect(proposal.matchedLanguage).toBe("English");
    expect(proposal.writingLanguage).toBe("English");
    expect(proposal.activeDirections).toEqual(activeBefore);

    expect(provider.calls).toHaveLength(1);
    const call = provider.calls[0];
    expect(call).toMatchObject({
      mode: "refresh",
      language: "English",
      platforms: ["Instagram", "Newsletter", "Substack"],
      goal: "educate",
    });
    expect(call.answers.q1).toBe(
      "I help solo creators publish consistently without burning out.",
    );
    expect(call.answers.notes).toBe("Prefer practical, specific ideas.");
    expect(call.currentAnswers).toEqual(profileBefore?.answers);
    expect(call.activeDirections?.map((direction) => direction.name)).toEqual(
      activeBefore.map((direction) => direction.name),
    );
    expect(
      call.retiredDirections?.map((direction) => direction.name).sort(),
    ).toEqual(initial.map((direction) => direction.name).sort());

    // Proposal and refreshed answers are not persisted until apply.
    expect(await service.getProfile(ALICE.id)).toEqual(profileBefore);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(activeBefore);
    expect(
      await repo.listContentDirections(ALICE.id, { status: "retired" }),
    ).toHaveLength(initial.length);
  });

  it("recomputes matched language from refreshed answers and validates all five questions", async () => {
    const provider = new FakeContentProvider({ responses: [REFRESHED] });
    const { service } = createTestService({ provider });
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });

    const proposal = await service.proposeDirectionRefresh(
      ALICE.id,
      SPANISH_ANSWERS,
    );

    expect(proposal.language).toBe("match_answers");
    expect(proposal.matchedLanguage).toBe("Spanish");
    expect(proposal.writingLanguage).toBe("Spanish");
    expect(provider.calls[0].language).toBe("Spanish");
    expect(provider.calls[0].platforms).toEqual([
      "Instagram",
      "Newsletter",
      "Substack",
    ]);

    await expect(
      service.proposeDirectionRefresh(ALICE.id, {
        ...ENGLISH_ANSWERS,
        q1: "   ",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.proposeDirectionRefresh(ALICE.id, {
        ...ENGLISH_ANSWERS,
        platforms: ["Myspace"],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.proposeDirectionRefresh(ALICE.id, {
        ...ENGLISH_ANSWERS,
        goal: "",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.proposeDirectionRefresh(ALICE.id, {
        ...ENGLISH_ANSWERS,
        q2: 42,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(provider.calls).toHaveLength(1);
  });

  it("retries transient and invalid provider responses, then surfaces a structured persistent failure without changing directions or answers", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [
        new TransientGenerationError("Gemini is busy."),
        REFRESHED.slice(0, 2),
        REFRESHED,
      ],
    });
    const { service } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboarding(service);
    const before = await service.getProfile(ALICE.id);
    const activeBefore = await service.getActiveDirections(ALICE.id);

    const proposal = await service.proposeDirectionRefresh(
      ALICE.id,
      ENGLISH_ANSWERS,
    );

    expect(proposal.proposedDirections).toEqual(REFRESHED);
    expect(provider.calls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
    expect(await service.getProfile(ALICE.id)).toEqual(before);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(activeBefore);

    const failingDelays: number[] = [];
    const failingProvider = new FakeContentProvider({
      responses: [
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
      ],
    });
    const failing = createTestService({
      provider: failingProvider,
      retry: {
        sleep: async (delayMs) => {
          failingDelays.push(delayMs);
        },
      },
    });
    await seedOnboarding(failing.service);
    const failure = failing.service.proposeDirectionRefresh(
      ALICE.id,
      ENGLISH_ANSWERS,
    );

    await expect(failure).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message:
        "Sonder couldn't draft Content Directions right now. Please try again.",
    });
    await expect(failure).rejects.not.toBeInstanceOf(
      TransientGenerationError,
    );
    expect(failingProvider.calls).toHaveLength(3);
    expect(failingDelays).toEqual([250, 500]);
    expect(await failing.service.getActiveDirections(ALICE.id)).toEqual(
      activeBefore,
    );
    expect(await failing.service.getProfile(ALICE.id)).toEqual(before);
  });

  it("surfaces quota exhaustion once and leaves the existing directions and answers untouched", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [
        new QuotaExhaustedError(
          "Sonder's content generation quota is exhausted. Try again later.",
        ),
      ],
    });
    const { service } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboarding(service);
    const before = await service.getProfile(ALICE.id);
    const activeBefore = await service.getActiveDirections(ALICE.id);

    await expect(
      service.proposeDirectionRefresh(ALICE.id, SPANISH_ANSWERS),
    ).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(provider.calls).toHaveLength(1);
    expect(delays).toEqual([]);
    expect(await service.getProfile(ALICE.id)).toEqual(before);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(activeBefore);
  });

  it("keeps the refreshed proposal in the deterministic language and distinct from the onboarding set", async () => {
    const deterministic = createSonderService({
      repo: new MemoryRepository(),
      provider: new DeterministicContentProvider(),
      clock: () => NOW,
      ids: () => `deterministic-${Math.random()}`,
    });
    await deterministic.ensureProfile(ALICE);
    await deterministic.updateAnswers(ALICE.id, {
      language: "match_answers",
      answers: SPANISH_ANSWERS,
    });
    const initial = await deterministic.approveDirections(
      ALICE.id,
      await deterministic.proposeDirections(ALICE.id),
    );
    expect(initial.length).toBeGreaterThanOrEqual(3);

    const proposal = await deterministic.proposeDirectionRefresh(
      ALICE.id,
      SPANISH_ANSWERS,
    );

    expect(proposal.proposedDirections.length).toBeGreaterThanOrEqual(3);
    expect(proposal.proposedDirections.length).toBeLessThanOrEqual(5);
    expect(proposal.writingLanguage).toBe("Spanish");
    expect(
      proposal.proposedDirections.map((direction) => direction.name),
    ).not.toEqual(initial.map((direction) => direction.name));
  });
});

describe("Applying a Content Direction Refresh", () => {
  it("keeps or replaces each direction individually and retires replaced directions without deleting history", async () => {
    const { service, repo } = createTestService();
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS, quota: 5 });
    const active = await service.getActiveDirections(ALICE.id);
    const [a, b, c, d] = active;
    const profileBefore = await service.getProfile(ALICE.id);

    const refreshedAnswers = {
      ...SPANISH_ANSWERS,
    };
    const result = await service.applyDirectionRefresh(ALICE.id, {
      answers: refreshedAnswers,
      proposedDirections: [
        { ...REFRESHED[0], name: "  Studio Notes  " },
        REFRESHED[1],
        REFRESHED[2],
        REFRESHED[3],
      ],
      ...decisionsFor([a, b, c, d], {
        keepActive: [a.id, b.id],
        keepProposed: [0, 1],
        proposedCount: 4,
      }),
    });

    expect(result.activeDirections).toHaveLength(4);
    expect(result.activeDirections.slice(0, 2)).toEqual([a, b]);
    const newDirections = result.activeDirections.slice(2);
    expect(
      newDirections.map(({ name, description }) => ({ name, description })),
    ).toEqual([REFRESHED[0], REFRESHED[1]]);
    for (const direction of newDirections) {
      expect(direction).toMatchObject({
        creatorId: ALICE.id,
        status: "active",
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        retiredAt: null,
      });
    }
    expect(new Set(newDirections.map((direction) => direction.id)).size).toBe(2);

    const retired = await repo.listContentDirections(ALICE.id, {
      status: "retired",
    });
    expect(retired.map((direction) => direction.id).sort()).toEqual(
      [c.id, d.id].sort(),
    );
    for (const direction of retired) {
      expect(direction).toMatchObject({
        status: "retired",
        retiredAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
    }
    // Skipped proposals are not persisted anywhere.
    const all = await repo.listContentDirections(ALICE.id);
    expect(all.some((direction) => direction.name === REFRESHED[2].name)).toBe(
      false,
    );
    expect(all.some((direction) => direction.name === REFRESHED[3].name)).toBe(
      false,
    );

    expect(result.retiredDirections).toEqual(retired);
    expect(result.profile.answers).toEqual(SPANISH_ANSWERS);
    expect(result.profile.language).toBe("match_answers");
    expect(result.profile.weeklyQuota).toBe(5);
    expect(result.profile.onboardedAt).toBe(profileBefore?.onboardedAt);
    expect(result.profile.timezone).toBe(profileBefore?.timezone);
    expect(result.matchedLanguage).toBe("Spanish");
    expect(result.writingLanguage).toBe("Spanish");
    expect(await service.getProfile(ALICE.id)).toEqual(result.profile);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(
      result.activeDirections,
    );
  });

  it("accepts exactly 3 and 5 active directions and rejects 2 or 6 without mutating anything", async () => {
    const { service, repo } = createTestService();
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });
    const active = await service.getActiveDirections(ALICE.id);

    // 3 active: keep all 3 existing, skip every proposal.
    const three = await service.applyDirectionRefresh(ALICE.id, {
      answers: ENGLISH_ANSWERS,
      proposedDirections: REFRESHED.slice(0, 3),
      ...decisionsFor(active, {
        keepActive: active.slice(0, 3).map((direction) => direction.id),
        keepProposed: [],
        proposedCount: 3,
      }),
    });
    expect(three.activeDirections).toHaveLength(3);
    expect(three.activeDirections).toEqual(active.slice(0, 3));
    const afterThreeProfile = await service.getProfile(ALICE.id);
    const afterThreeAll = await repo.listContentDirections(ALICE.id);

    // Start again from three active with a fresh service to test 5 exactly.
    const fiveService = createTestService();
    await seedOnboarding(fiveService.service, {
      answers: ENGLISH_ANSWERS,
    });
    const activeFive = await fiveService.service.getActiveDirections(ALICE.id);
    const five = await fiveService.service.applyDirectionRefresh(ALICE.id, {
      answers: ENGLISH_ANSWERS,
      proposedDirections: REFRESHED.slice(0, 3),
      ...decisionsFor(activeFive, {
        keepActive: activeFive.slice(0, 2).map((direction) => direction.id),
        keepProposed: [0, 1, 2],
        proposedCount: 3,
      }),
    });
    expect(five.activeDirections).toHaveLength(5);
    expect(five.activeDirections.slice(0, 2)).toEqual(activeFive.slice(0, 2));
    expect(five.activeDirections.slice(2).map((direction) => direction.name)).toEqual(
      REFRESHED.slice(0, 3).map((direction) => direction.name),
    );

    // 2 active rejected.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        answers: SPANISH_ANSWERS,
        proposedDirections: REFRESHED.slice(0, 3),
        ...decisionsFor(active.slice(0, 3), {
          keepActive: active.slice(0, 1).map((direction) => direction.id),
          keepProposed: [0],
          proposedCount: 3,
        }),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // 6 active rejected.
    await expect(
      fiveService.service.applyDirectionRefresh(ALICE.id, {
        answers: SPANISH_ANSWERS,
        proposedDirections: REFRESHED.slice(0, 3),
        ...decisionsFor(activeFive, {
          keepActive: activeFive
            .slice(0, 3)
            .map((direction) => direction.id),
          keepProposed: [0, 1, 2],
          proposedCount: 3,
        }),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await service.getProfile(ALICE.id)).toEqual(afterThreeProfile);
    expect(await repo.listContentDirections(ALICE.id)).toEqual(afterThreeAll);
    expect(await fiveService.service.getActiveDirections(ALICE.id)).toEqual(
      five.activeDirections,
    );
  });

  it("rejects malformed decisions, unknown or cross-Creator direction ids, and invalid proposed payloads", async () => {
    const { service, repo } = createTestService();
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });
    await seedOnboarding(service, { creator: BOB, answers: ENGLISH_ANSWERS });
    const active = await service.getActiveDirections(ALICE.id);
    const bobActive = await service.getActiveDirections(BOB.id);
    const beforeProfile = await service.getProfile(ALICE.id);
    const beforeAll = await repo.listContentDirections(ALICE.id);

    const baseInput: ApplyDirectionRefreshInput = {
      answers: ENGLISH_ANSWERS,
      proposedDirections: REFRESHED,
      ...decisionsFor(active, {
        keepActive: active.slice(0, 3).map((direction) => direction.id),
        keepProposed: [],
        proposedCount: 4,
      }),
    };

    // Unknown active id.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        activeDecisions: baseInput.activeDecisions.map((decision, index) =>
          index === 0 ? { ...decision, id: "unknown-id" } : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Another Creator's active id.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        activeDecisions: baseInput.activeDecisions.map((decision, index) =>
          index === 0 ? { ...decision, id: bobActive[0].id } : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Duplicate active decision.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        activeDecisions: baseInput.activeDecisions.map((decision, index) =>
          index === 1 ? { ...decision, id: active[0].id } : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Missing active decision.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        activeDecisions: baseInput.activeDecisions.slice(0, 3),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Invalid action.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        activeDecisions: baseInput.activeDecisions.map((decision, index) =>
          index === 0
            ? { ...decision, action: "delete" as never }
            : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Out-of-range / duplicate / missing proposed decisions.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDecisions: baseInput.proposedDecisions.map((decision, index) =>
          index === 0 ? { ...decision, index: 99 } : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDecisions: baseInput.proposedDecisions.map((decision, index) =>
          index === 1 ? { ...decision, index: 0 } : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDecisions: baseInput.proposedDecisions.slice(0, 3),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDecisions: baseInput.proposedDecisions.map((decision, index) =>
          index === 0
            ? { ...decision, action: "maybe" as never }
            : decision,
        ),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Invalid proposed draft payloads.
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDirections: [
          { name: "   ", description: "No name." },
          ...REFRESHED.slice(1),
        ],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDirections: [
          { name: "No description", description: " " },
          ...REFRESHED.slice(1),
        ],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDirections: "not a list" as never,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        proposedDirections: [
          ...REFRESHED,
          { name: "Fifth", description: "One more." },
          { name: "Sixth", description: "Too many." },
        ],
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        ...baseInput,
        answers: { ...ENGLISH_ANSWERS, platforms: [], otherPlatform: "" },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await service.getProfile(ALICE.id)).toEqual(beforeProfile);
    expect(await repo.listContentDirections(ALICE.id)).toEqual(beforeAll);
    expect(await service.getActiveDirections(BOB.id)).toEqual(bobActive);
  });

  it("isolates refresh state and application per Creator", async () => {
    const { service } = createTestService();
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });
    const bobActive = await seedOnboarding(service, {
      creator: BOB,
      answers: ENGLISH_ANSWERS,
    });
    const aliceActive = await service.getActiveDirections(ALICE.id);

    const result = await service.applyDirectionRefresh(BOB.id, {
      answers: SPANISH_ANSWERS,
      proposedDirections: REFRESHED.slice(0, 3),
      ...decisionsFor(bobActive, {
        keepActive: bobActive.slice(0, 1).map((direction) => direction.id),
        keepProposed: [0, 1],
        proposedCount: 3,
      }),
    });

    expect(result.activeDirections).toHaveLength(3);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(aliceActive);
    expect((await service.getProfile(ALICE.id))?.answers).toEqual({
      ...ENGLISH_ANSWERS,
      otherPlatform: "Substack",
    });
    expect((await service.getProfile(BOB.id))?.answers).toEqual(
      SPANISH_ANSWERS,
    );
  });

  it("rolls back inserted directions, retirements, and refreshed answers when persistence fails", async () => {
    class FailOnProfileUpdateRepository extends MemoryRepository {
      failNextProfileUpdate = false;
      override async updateProfile(
        profile: Parameters<MemoryRepository["updateProfile"]>[0],
      ) {
        if (this.failNextProfileUpdate) {
          this.failNextProfileUpdate = false;
          throw new Error("profile write failed");
        }
        return super.updateProfile(profile);
      }
    }

    const repo = new FailOnProfileUpdateRepository();
    const { service } = createTestService({ repo });
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });
    const active = await service.getActiveDirections(ALICE.id);
    const profileBefore = await service.getProfile(ALICE.id);
    const allBefore = await repo.listContentDirections(ALICE.id);

    repo.failNextProfileUpdate = true;
    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        answers: SPANISH_ANSWERS,
        proposedDirections: REFRESHED.slice(0, 3),
        ...decisionsFor(active, {
          keepActive: active.slice(0, 1).map((direction) => direction.id),
          keepProposed: [0, 1],
          proposedCount: 3,
        }),
      }),
    ).rejects.toThrow("profile write failed");

    expect(await service.getProfile(ALICE.id)).toEqual(profileBefore);
    expect(await repo.listContentDirections(ALICE.id)).toEqual(allBefore);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(active);
  });

  it("rolls back earlier inserts when a later insert fails", async () => {
    class FailOnSecondInsertRepository extends MemoryRepository {
      insertCount = 0;
      failInsertNumber: number | null = null;
      override async insertContentDirection(
        direction: Parameters<MemoryRepository["insertContentDirection"]>[0],
      ) {
        this.insertCount += 1;
        if (this.insertCount === this.failInsertNumber) {
          throw new Error("second insert failed");
        }
        return super.insertContentDirection(direction);
      }
    }

    const repo = new FailOnSecondInsertRepository();
    const { service } = createTestService({ repo });
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });
    const active = await service.getActiveDirections(ALICE.id);
    const profileBefore = await service.getProfile(ALICE.id);
    const allBefore = await repo.listContentDirections(ALICE.id);
    repo.insertCount = 0;
    repo.failInsertNumber = 2;

    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        answers: SPANISH_ANSWERS,
        proposedDirections: REFRESHED.slice(0, 3),
        ...decisionsFor(active, {
          keepActive: active.slice(0, 1).map((direction) => direction.id),
          keepProposed: [0, 1],
          proposedCount: 3,
        }),
      }),
    ).rejects.toThrow("second insert failed");

    expect(await repo.listContentDirections(ALICE.id)).toEqual(allBefore);
    expect(await service.getProfile(ALICE.id)).toEqual(profileBefore);
  });

  it("rolls back earlier retirements when a later retirement fails", async () => {
    class FailOnSecondRetireRepository extends MemoryRepository {
      private retireCount = 0;
      override async retireContentDirection(
        creatorId: string,
        directionId: string,
        retiredAt: string,
      ) {
        this.retireCount += 1;
        if (this.retireCount === 2) {
          throw new Error("second retire failed");
        }
        return super.retireContentDirection(
          creatorId,
          directionId,
          retiredAt,
        );
      }
    }

    const repo = new FailOnSecondRetireRepository();
    const { service } = createTestService({ repo });
    await seedOnboarding(service, { answers: ENGLISH_ANSWERS });
    const active = await service.getActiveDirections(ALICE.id);
    const profileBefore = await service.getProfile(ALICE.id);
    const allBefore = await repo.listContentDirections(ALICE.id);

    await expect(
      service.applyDirectionRefresh(ALICE.id, {
        answers: SPANISH_ANSWERS,
        proposedDirections: REFRESHED.slice(0, 3),
        ...decisionsFor(active, {
          keepActive: active.slice(0, 1).map((direction) => direction.id),
          keepProposed: [0, 1],
          proposedCount: 3,
        }),
      }),
    ).rejects.toThrow("second retire failed");

    expect(await repo.listContentDirections(ALICE.id)).toEqual(allBefore);
    expect(await service.getProfile(ALICE.id)).toEqual(profileBefore);
  });
});

describe("Refresh freezes today and affects only future Decks", () => {
  async function seedAndStartDeck(
    options: { answers?: typeof ENGLISH_ANSWERS | typeof SPANISH_ANSWERS } = {},
  ) {
    const { service, provider, repo, setNow } = createTestService();
    await seedOnboarding(service, {
      answers: options.answers ?? ENGLISH_ANSWERS,
    });
    const today = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const card = today.cards[0];
    const locked = await service.lockIdea(ALICE.id, {
      deckId: today.deck!.id,
      cardId: card.id,
      timezone: "UTC",
    });
    return {
      service,
      provider,
      repo,
      setNow,
      today,
      locked,
    };
  }

  it("keeps the active Commitment and current cached Deck frozen while the next Local Day's Deck uses the new directions", async () => {
    const { service, provider, setNow, today, locked } =
      await seedAndStartDeck();
    const active = await service.getActiveDirections(ALICE.id);
    const deckBefore = today.deck!;
    const cardsBefore = locked.cards;
    const commitmentBefore = locked.commitment!;

    expect(commitmentBefore.deadlineAt).toBe("2026-01-16T00:00:00.000Z");

    const result = await service.applyDirectionRefresh(ALICE.id, {
      answers: ENGLISH_ANSWERS,
      proposedDirections: REFRESHED,
      ...decisionsFor(active, {
        keepActive: [],
        keepProposed: [0, 1, 2],
        proposedCount: 4,
      }),
    });
    expect(result.activeDirections.map((direction) => direction.name)).toEqual(
      REFRESHED.slice(0, 3).map((direction) => direction.name),
    );
    const activeIdsAfter = new Set(
      result.activeDirections.map((direction) => direction.id),
    );
    expect(
      cardsBefore.every((card) => !activeIdsAfter.has(card.directionId)),
    ).toBe(true);

    // Today's cached Deck and commitment are unchanged.
    const todayAfter = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(todayAfter.deck).toEqual(deckBefore);
    expect(todayAfter.cards).toEqual(cardsBefore);
    expect(todayAfter.commitment).toEqual(commitmentBefore);
    expect(todayAfter.commitment?.directionSnapshot).toEqual(
      commitmentBefore.directionSnapshot,
    );
    expect(todayAfter.commitment?.ideaSnapshot).toEqual(
      commitmentBefore.ideaSnapshot,
    );
    expect(todayAfter.commitment?.deadlineAt).toBe(
      commitmentBefore.deadlineAt,
    );

    // Restarting today's Deck still reuses the frozen cached Deck.
    const restartSameDay = await service.startDeck(ALICE.id, {
      timezone: "UTC",
    });
    expect(restartSameDay.deck).toEqual(deckBefore);
    expect(restartSameDay.cards).toEqual(cardsBefore);
    expect(provider.deckCalls).toHaveLength(1);

    // Publishing the frozen Commitment keeps its snapshotted direction.
    setNow(new Date("2026-01-15T11:00:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitmentBefore.id,
    });
    const journal = await service.getJournal(ALICE.id, { timezone: "UTC" });
    const publishedRow = journal.rows.find(
      (row) => row.localDay === "2026-01-15",
    );
    expect(publishedRow?.outcome).toBe("published");
    expect(publishedRow?.commitment?.directionSnapshot).toEqual(
      commitmentBefore.directionSnapshot,
    );
    expect(publishedRow?.commitment?.ideaSnapshot).toEqual(
      commitmentBefore.ideaSnapshot,
    );

    // Next Local Day generates a Deck from the refreshed active directions.
    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const tomorrow = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls).toHaveLength(2);
    expect(
      provider.deckCalls[1].directions.map((direction) => direction.name),
    ).toEqual(result.activeDirections.map((direction) => direction.name));
    expect(tomorrow.localDay).toBe("2026-01-16");
    expect(tomorrow.deck?.id).not.toBe(deckBefore.id);
    expect(tomorrow.cards).toHaveLength(20);
    expect(
      tomorrow.cards.every(
        (card) =>
          activeIdsAfter.has(card.directionId) &&
          result.activeDirections.some(
            (direction) =>
              direction.id === card.directionId &&
              direction.name === card.directionName,
          ),
      ),
    ).toBe(true);
  });

  it("preserves historical Journal and Analytics direction names after retiring and replacing directions", async () => {
    const { service, setNow } = await seedAndStartDeck();
    const active = await service.getActiveDirections(ALICE.id);
    const oldName = active[0].name;
    setNow(new Date("2026-01-15T10:30:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: (await service.getTodayState(ALICE.id, { timezone: "UTC" }))
        .commitment!.id,
    });

    await service.applyDirectionRefresh(ALICE.id, {
      answers: ENGLISH_ANSWERS,
      proposedDirections: REFRESHED,
      ...decisionsFor(active, {
        keepActive: [],
        keepProposed: [0, 1, 2],
        proposedCount: 4,
      }),
    });

    // Past Journal row retains its original snapshotted direction name.
    const journal = await service.getJournal(ALICE.id, { timezone: "UTC" });
    const row = journal.rows.find((entry) => entry.localDay === "2026-01-15");
    expect(row?.outcome).toBe("published");
    expect(row?.commitment?.directionSnapshot.name).toBe(oldName);
    expect(row?.commitment?.ideaSnapshot.directionName).toBe(oldName);

    // Analytics keeps the old name's Published count and lists new active lanes.
    const analytics = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    const oldRow = analytics.byDirection.find(
      (direction) => direction.directionName === oldName,
    );
    expect(oldRow).toEqual({
      directionName: oldName,
      publishedCount: 1,
      active: false,
    });
    for (const name of REFRESHED.slice(0, 3).map(
      (direction) => direction.name,
    )) {
      expect(analytics.byDirection).toContainEqual({
        directionName: name,
        publishedCount: 0,
        active: true,
      });
    }
    expect(
      analytics.byDirection.some(
        (direction) =>
          direction.directionName === "Practical Playbooks" &&
          direction.active,
      ),
    ).toBe(false);
  });

  it("persists refreshed answers and recomputes Match my answers language for future Decks and proposals", async () => {
    const { service, provider, setNow } = await seedAndStartDeck();
    const active = await service.getActiveDirections(ALICE.id);

    const result = await service.applyDirectionRefresh(ALICE.id, {
      answers: SPANISH_ANSWERS,
      proposedDirections: REFRESHED,
      ...decisionsFor(active, {
        keepActive: [],
        keepProposed: [0, 1, 2],
        proposedCount: 4,
      }),
    });
    expect(result.matchedLanguage).toBe("Spanish");
    expect(result.writingLanguage).toBe("Spanish");
    expect(result.profile.answers).toEqual(SPANISH_ANSWERS);
    expect(result.profile.language).toBe("match_answers");
    expect(result.profile.weeklyQuota).toBe(4);

    const state = await service.getDirectionRefreshState(ALICE.id);
    expect(state.matchedLanguage).toBe("Spanish");
    expect(state.writingLanguage).toBe("Spanish");

    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const next = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls).toHaveLength(2);
    expect(provider.deckCalls[1].language).toBe("Spanish");
    expect(provider.deckCalls[1].answers).toEqual(SPANISH_ANSWERS);
    expect(next.cards[0].hook).toBeTruthy();
  });

  it("works with the deterministic local provider for refresh and future Decks", async () => {
    const repo = new MemoryRepository();
    let currentNow = NOW;
    let counter = 0;
    const service = createSonderService({
      repo,
      provider: new DeterministicContentProvider(),
      clock: () => currentNow,
      ids: () => `det-${++counter}`,
    });
    await seedOnboarding(service, { answers: SPANISH_ANSWERS });

    const proposal = await service.proposeDirectionRefresh(
      ALICE.id,
      SPANISH_ANSWERS,
    );
    expect(proposal.proposedDirections.length).toBeGreaterThanOrEqual(3);
    const active = proposal.activeDirections;
    const result = await service.applyDirectionRefresh(ALICE.id, {
      answers: SPANISH_ANSWERS,
      proposedDirections: proposal.proposedDirections,
      ...decisionsFor(active, {
        keepActive: [],
        keepProposed: [0, 1, 2],
        proposedCount: proposal.proposedDirections.length,
      }),
    });
    expect(result.activeDirections).toHaveLength(3);

    currentNow = new Date("2026-01-16T10:00:00.000Z");
    const deck = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const names = new Set(result.activeDirections.map((direction) => direction.name));
    expect(deck.cards.every((card) => names.has(card.directionName))).toBe(true);
  });
});
