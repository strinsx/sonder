import { describe, expect, it } from "vitest";

import {
  ConflictError,
  DayFinalizedError,
  GenerationError,
  NotFoundError,
  QuotaExhaustedError,
  RejectLimitReachedError,
  TransientGenerationError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import {
  createSonderService,
  type RetryOptions,
  type SonderService,
} from "@/lib/sonder/service";
import {
  MAX_FRESH_REJECTIONS_PER_DAY,
  formatsForPlatform,
  type ContentDirection,
  type ContentDirectionDraft,
  type IdeaCard,
} from "@/lib/sonder/types";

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

const PROPOSED: ContentDirectionDraft[] = [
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
    description: "Direct answers to the questions the audience is already asking.",
  },
];

function createTestService(
  options: {
    provider?: FakeContentProvider;
    now?: Date;
    retry?: RetryOptions;
  } = {},
) {
  const repo = new MemoryRepository();
  let idCounter = 0;
  const provider = options.provider ?? new FakeContentProvider();
  let currentNow = options.now ?? new Date("2026-01-15T10:00:00.000Z");
  const service = createSonderService({
    repo,
    provider,
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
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

async function seedOnboarding(
  service: SonderService,
  timezone = "UTC",
): Promise<ContentDirection[]> {
  await service.ensureProfile(ALICE);
  await service.updateAnswers(ALICE.id, {
    language: "match_answers",
    answers: {
      q1: "I help solo creators publish consistently without burning out.",
      q2: "Independent creators who want a calmer publishing routine.",
      q3: "Practical ideas and repeatable weekly systems they can use right away.",
      q4: "I have built content routines for my own studio for six years.",
      platforms: ["Instagram", "Newsletter"],
      otherPlatform: "Substack",
      goal: "educate",
      notes: "",
    },
  });
  const directions = await service.approveDirections(ALICE.id, PROPOSED);
  await service.completeOnboarding(ALICE.id, { quota: 4, timezone });
  return directions;
}

async function startDeckAndLock(
  service: SonderService,
  options: { cardIndex?: number; timezone?: string; creatorId?: string } = {},
) {
  const timezone = options.timezone ?? "UTC";
  const creatorId = options.creatorId ?? ALICE.id;
  const started = await service.startDeck(creatorId, { timezone });
  const card = started.cards[options.cardIndex ?? 0];
  const locked = await service.lockIdea(creatorId, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone,
  });
  return {
    started,
    card,
    commitment: locked.commitment!,
    locked,
    timezone,
  };
}

function directionForCard(
  directions: ContentDirection[],
  card: IdeaCard,
): ContentDirection {
  return directions.find((item) => item.id === card.directionId)!;
}

/** Rejects through cached cards in the locked direction until fresh ones start. */
async function rejectUntilFresh(
  service: SonderService,
  creatorId: string,
  commitmentId: string,
) {
  const states = [];
  for (let index = 0; index < 4; index += 1) {
    states.push(await service.rejectIdea(creatorId, { commitmentId }));
  }
  return states;
}

async function reachFreshCap(
  service: SonderService,
  creatorId: string,
  commitmentId: string,
) {
  await rejectUntilFresh(service, creatorId, commitmentId);
  for (let index = 0; index < MAX_FRESH_REJECTIONS_PER_DAY; index += 1) {
    await service.rejectIdea(creatorId, { commitmentId });
  }
}

describe("Reject the active Content Idea", () => {
  it("swaps to the next cached same-direction Content Idea by position without calling the provider and leaves the Commitment, Direction, and Deadline unchanged", async () => {
    const { repo, service, provider, setNow } = createTestService();
    const directions = await seedOnboarding(service);
    const { started, card, commitment, locked } = await startDeckAndLock(service);
    const deadlineAt = commitment.deadlineAt;
    const lockedAt = commitment.lockedAt;
    const direction = directionForCard(directions, card);

    // Same-direction cached cards are interleaved every four positions in the
    // deterministic Deck: the next cached card after position 0 is position 4.
    const expectedReplacement = started.cards.find(
      (item) =>
        item.directionId === card.directionId && item.position > card.position,
    )!;

    setNow(new Date("2026-01-15T12:30:00.000Z"));
    const state = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });

    expect(provider.replacementCalls).toHaveLength(0);
    expect(state.commitment).toMatchObject({
      id: commitment.id,
      status: "active",
      ideaCardId: expectedReplacement.id,
      directionId: direction.id,
      directionSnapshot: commitment.directionSnapshot,
      ideaSnapshot: {
        directionName: commitment.directionSnapshot.name,
        hook: expectedReplacement.hook,
        angle: expectedReplacement.angle,
        format: expectedReplacement.format,
        platform: expectedReplacement.platform,
      },
      localDay: commitment.localDay,
      lockedAt,
      deadlineAt,
      resolvedAt: null,
      publishNoteOrLink: null,
    });
    expect(state.cards.find((item) => item.id === card.id)?.state).toBe(
      "rejected",
    );
    expect(
      state.cards.find((item) => item.id === expectedReplacement.id)?.state,
    ).toBe("locked");
    expect(state.dayOutcome).toBeNull();
    expect(state.canReject).toBe(true);
    expect(state.freshRejectionsUsed).toBe(0);
    expect(state.freshRejectionsRemaining).toBe(5);

    const events = await repo.listRejectionEvents(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      creatorId: ALICE.id,
      commitmentId: commitment.id,
      rejectedCardId: card.id,
      replacementCardId: expectedReplacement.id,
      rejectedIdeaSnapshot: {
        directionName: card.directionName,
        hook: card.hook,
        angle: card.angle,
        format: card.format,
        platform: card.platform,
      },
      createdAt: "2026-01-15T12:30:00.000Z",
    });
    // A Rejection is an event only, never a Day Outcome.
    expect(await repo.listDayOutcomes(ALICE.id)).toEqual([]);
    expect(locked.commitment?.deadlineAt).toBe(deadlineAt);

    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.commitment?.ideaCardId).toBe(expectedReplacement.id);
    expect(today.commitment?.deadlineAt).toBe(deadlineAt);
    expect(today.rejectionEvents).toEqual(events);
  });

  it("walks cached same-direction cards cyclically and wraps to the first available card", async () => {
    const { service, provider } = createTestService();
    const directions = await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    // Position 16 is the last cached card for the first direction.
    const card = started.cards[16];
    const locked = await service.lockIdea(ALICE.id, {
      deckId: started.deck!.id,
      cardId: card.id,
      timezone: "UTC",
    });
    const commitment = locked.commitment!;
    const direction = directionForCard(directions, card);
    const sameDirection = started.cards
      .filter((item) => item.directionId === direction.id)
      .sort((a, b) => a.position - b.position);
    expect(sameDirection.map((item) => item.position)).toEqual([
      0, 4, 8, 12, 16,
    ]);

    const first = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(first.commitment?.ideaCardId).toBe(sameDirection[0].id);

    const second = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(second.commitment?.ideaCardId).toBe(sameDirection[1].id);

    const third = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(third.commitment?.ideaCardId).toBe(sameDirection[2].id);

    const fourth = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(fourth.commitment?.ideaCardId).toBe(sameDirection[3].id);
    expect(provider.replacementCalls).toHaveLength(0);
    expect(fourth.freshRejectionsUsed).toBe(0);
    expect(fourth.canReject).toBe(true);
  });

  it("generates a fresh same-direction replacement only after that direction's cached cards are exhausted", async () => {
    let capturedInput: Parameters<FakeContentProvider["generateReplacement"]>[0] | undefined;
    const provider = new FakeContentProvider({
      replacementResponses: [
        (input) => {
          capturedInput = input;
          return {
            directionId: input.direction.id,
            directionName: input.direction.name,
            hook: "  A brand new hook  ",
            angle: "  A distinct new angle  ",
            // Unsupported format for the selected platform and an unselected
            // platform are normalized on the server.
            format: "Article",
            platform: "Instagram",
          };
        },
      ],
    });
    const { repo, service, setNow } = createTestService({ provider });
    const directions = await seedOnboarding(service);
    await service.setLanguage(ALICE.id, "French");
    const { started, card, commitment } = await startDeckAndLock(service);
    const deadlineAt = commitment.deadlineAt;
    const direction = directionForCard(directions, card);

    setNow(new Date("2026-01-15T13:00:00.000Z"));
    await rejectUntilFresh(service, ALICE.id, commitment.id);
    expect(provider.replacementCalls).toHaveLength(0);
    const todayBeforeFresh = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(todayBeforeFresh.freshRejectionsUsed).toBe(0);
    expect(todayBeforeFresh.cards.filter((item) => item.isFresh)).toHaveLength(
      0,
    );

    const state = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });

    expect(provider.replacementCalls).toHaveLength(1);
    expect(capturedInput).toBeDefined();
    expect(capturedInput?.language).toBe("French");
    expect(capturedInput?.platforms).toEqual([
      "Instagram",
      "Newsletter",
      "Substack",
    ]);
    expect(capturedInput?.goal).toBe("educate");
    expect(capturedInput?.answers.q1).toContain("solo creators");
    expect(capturedInput?.direction).toMatchObject({
      id: direction.id,
      name: direction.name,
      description: direction.description,
    });
    expect(capturedInput?.directions.map((item) => item.id)).toContain(
      direction.id,
    );

    const replacement = state.cards.find(
      (item) => item.id === state.commitment?.ideaCardId,
    )!;
    expect(replacement).toMatchObject({
      id: expect.any(String),
      deckId: started.deck!.id,
      creatorId: ALICE.id,
      directionId: direction.id,
      directionName: direction.name,
      hook: "A brand new hook",
      angle: "A distinct new angle",
      platform: "Instagram",
      position: 20,
      state: "locked",
      isFresh: true,
    });
    expect(formatsForPlatform(replacement.platform)).toContain(
      replacement.format,
    );
    expect(state.cards).toHaveLength(21);
    expect(state.commitment).toMatchObject({
      id: commitment.id,
      status: "active",
      ideaCardId: replacement.id,
      directionId: commitment.directionId,
      directionSnapshot: commitment.directionSnapshot,
      localDay: commitment.localDay,
      deadlineAt,
      lockedAt: commitment.lockedAt,
    });
    expect(state.commitment?.ideaSnapshot).toEqual({
      directionName: direction.name,
      hook: replacement.hook,
      angle: replacement.angle,
      format: replacement.format,
      platform: replacement.platform,
    });
    expect(state.dayOutcome).toBeNull();
    expect(await repo.listDayOutcomes(ALICE.id)).toEqual([]);
    expect(state.freshRejectionsUsed).toBe(1);
    expect(state.freshRejectionsRemaining).toBe(4);
    expect(state.canReject).toBe(true);
    const events = await repo.listRejectionEvents(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(events).toHaveLength(5);
    expect(events[4]).toMatchObject({
      rejectedCardId: state.cards.find((item) => item.state === "rejected" && item.position === 16)?.id,
      replacementCardId: replacement.id,
      createdAt: "2026-01-15T13:00:00.000Z",
    });
  });

  it("normalizes a fresh replacement's platform and format into the Creator's selected platforms and fixed format vocabulary", async () => {
    const provider = new FakeContentProvider({
      replacementResponses: [
        (input) => {
          // First attempt breaks the locked direction, so it is retried.
          const locked = input.direction;
          return {
            directionId: locked.id,
            directionName: "Wrong Direction",
            hook: "Wrong direction hook",
            angle: "Wrong direction angle",
            format: "Short video",
            platform: "Instagram",
          };
        },
        (input) => ({
          directionId: input.direction.id,
          directionName: input.direction.name,
          hook: "A valid fresh hook",
          angle: "A valid fresh angle",
          format: "Story",
          platform: "Not a selected platform",
        }),
      ],
    });
    const delays: number[] = [];
    const { service } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    const directions = await seedOnboarding(service);
    const { card, commitment } = await startDeckAndLock(service);
    const direction = directionForCard(directions, card);
    await rejectUntilFresh(service, ALICE.id, commitment.id);

    const state = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(provider.replacementCalls).toHaveLength(2);
    expect(delays).toEqual([250]);
    const replacement = state.cards.find(
      (item) => item.id === state.commitment?.ideaCardId,
    )!;
    expect(replacement.directionId).toBe(direction.id);
    expect(replacement.directionName).toBe(direction.name);
    expect(["Instagram", "Newsletter", "Substack"]).toContain(
      replacement.platform,
    );
    expect(formatsForPlatform(replacement.platform)).toContain(
      replacement.format,
    );
    expect(replacement.hook).toBe("A valid fresh hook");
    expect(replacement.angle).toBe("A valid fresh angle");
    expect(replacement.state).toBe("locked");
    expect(replacement.isFresh).toBe(true);
  });

  it("caps fresh replacement generations at five per Local Day and leaves current idea locked when Reject is unavailable", async () => {
    const provider = new FakeContentProvider();
    const { repo, service } = createTestService({ provider });
    await seedOnboarding(service);
    const { commitment } = await startDeckAndLock(service);

    await rejectUntilFresh(service, ALICE.id, commitment.id);
    for (let index = 0; index < MAX_FRESH_REJECTIONS_PER_DAY; index += 1) {
      const state = await service.rejectIdea(ALICE.id, {
        commitmentId: commitment.id,
      });
      expect(state.freshRejectionsUsed).toBe(index + 1);
      expect(state.freshRejectionsRemaining).toBe(
        MAX_FRESH_REJECTIONS_PER_DAY - (index + 1),
      );
      expect(state.canReject).toBe(
        state.freshRejectionsRemaining > 0 ||
          state.cards.some(
            (card) =>
              card.id !== state.commitment?.ideaCardId &&
              card.state === "available" &&
              card.directionId === state.commitment?.directionId,
          ),
      );
      expect(state.canSkip).toBe(true);
      expect(state.dayOutcome).toBeNull();
    }

    expect(provider.replacementCalls).toHaveLength(
      MAX_FRESH_REJECTIONS_PER_DAY,
    );
    const beforeFailure = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    const commitmentBefore = beforeFailure.commitment!;
    const eventsBefore = await repo.listRejectionEvents(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(eventsBefore).toHaveLength(4 + MAX_FRESH_REJECTIONS_PER_DAY);
    expect(beforeFailure.freshRejectionsUsed).toBe(5);
    expect(beforeFailure.freshRejectionsRemaining).toBe(0);
    expect(beforeFailure.canReject).toBe(false);
    expect(beforeFailure.rejectDisabledReason).toBeTruthy();
    expect(beforeFailure.canSkip).toBe(true);
    expect(beforeFailure.dayOutcome).toBeNull();

    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(RejectLimitReachedError);
    expect(provider.replacementCalls).toHaveLength(5);
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      commitmentBefore,
    );
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toEqual(eventsBefore);
    const afterFailure = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterFailure.cards.find((item) => item.id === commitmentBefore.ideaCardId)?.state).toBe(
      "locked",
    );
    expect(afterFailure.dayOutcome).toBeNull();

    // Published and Skip remain available at the cap.
    const published = await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(published.commitment?.status).toBe("published");
    expect(published.dayOutcome?.outcome).toBe("published");
    expect(published.canReject).toBe(false);
    expect(published.canSkip).toBe(false);
  });

  it("keeps Skip available after the fresh Reject cap is reached", async () => {
    const { service } = createTestService();
    await seedOnboarding(service);
    const { commitment } = await startDeckAndLock(service);
    await reachFreshCap(service, ALICE.id, commitment.id);
    const atCap = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(atCap.canReject).toBe(false);
    expect(atCap.canSkip).toBe(true);

    const skipped = await service.skipDay(ALICE.id, {
      timezone: "UTC",
      commitmentId: commitment.id,
    });
    expect(skipped.commitment?.status).toBe("skipped");
    expect(skipped.dayOutcome?.outcome).toBe("skipped");
  });

  it("resets the fresh Reject cap on the next Local Day", async () => {
    const { service, setNow } = createTestService();
    await seedOnboarding(service);
    const dayOne = await startDeckAndLock(service);
    await reachFreshCap(service, ALICE.id, dayOne.commitment.id);
    expect(
      (await service.getTodayState(ALICE.id, { timezone: "UTC" })).canReject,
    ).toBe(false);

    setNow(new Date("2026-01-16T09:00:00.000Z"));
    const dayTwo = await startDeckAndLock(service);
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.localDay).toBe("2026-01-16");
    expect(today.freshRejectionsUsed).toBe(0);
    expect(today.freshRejectionsRemaining).toBe(5);
    expect(today.canReject).toBe(true);

    const rejected = await service.rejectIdea(ALICE.id, {
      commitmentId: dayTwo.commitment.id,
    });
    expect(rejected.freshRejectionsUsed).toBe(0);
    expect(rejected.canReject).toBe(true);
    expect(rejected.localDay).toBe("2026-01-16");
  });

  it("keeps the current Content Idea locked, the Deadline untouched, and logs no event when fresh replacement generation fails persistently", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      replacementResponses: [
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
      ],
    });
    const { repo, service, setNow } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    await rejectUntilFresh(service, ALICE.id, commitment.id);
    const before = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    const beforeCards = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    const eventsBefore = await repo.listRejectionEvents(ALICE.id, {
      commitmentId: commitment.id,
    });
    setNow(new Date("2026-01-15T15:00:00.000Z"));

    const failure = service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    await expect(failure).rejects.toBeInstanceOf(GenerationError);
    await expect(failure).rejects.not.toBeInstanceOf(
      TransientGenerationError,
    );
    await expect(failure).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message:
        "Sonder couldn't generate a replacement Content Idea right now. Your current Content Idea is still locked — please try again.",
    });
    expect(provider.replacementCalls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      before.commitment,
    );
    expect(before.commitment?.deadlineAt).toBe(commitment.deadlineAt);
    expect(await repo.listIdeaCards(ALICE.id, started.deck!.id)).toEqual(
      beforeCards,
    );
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toEqual(eventsBefore);
    expect(await repo.listDayOutcomes(ALICE.id)).toEqual([]);
    const after = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(after.commitment).toEqual(before.commitment);
    expect(after.cards).toEqual(before.cards);
    expect(after.canReject).toBe(true);
    expect(
      after.cards.find((item) => item.id === after.commitment?.ideaCardId)
        ?.state,
    ).toBe("locked");
  });

  it("surfaces quota exhaustion immediately without mutating the current Content Idea or Deadline", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      replacementResponses: [
        new QuotaExhaustedError(
          "Sonder's content generation quota is exhausted. Try again after the quota resets or configure a different Gemini key.",
        ),
      ],
    });
    const { repo, service, setNow } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    await rejectUntilFresh(service, ALICE.id, commitment.id);
    const before = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    const beforeCards = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    setNow(new Date("2026-01-15T16:00:00.000Z"));

    const failure = service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    await expect(failure).rejects.toBeInstanceOf(QuotaExhaustedError);
    await expect(failure).rejects.toMatchObject({
      code: "QUOTA_EXHAUSTED",
    });
    expect(provider.replacementCalls).toHaveLength(1);
    expect(delays).toEqual([]);
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      before.commitment,
    );
    expect(await repo.listIdeaCards(ALICE.id, started.deck!.id)).toEqual(
      beforeCards,
    );
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toHaveLength(4);
    expect(await repo.listDayOutcomes(ALICE.id)).toEqual([]);
  });

  it("validates commitment id, ownership, and past Deadline without mutating state", async () => {
    const { repo, service, setNow } = createTestService();
    await seedOnboarding(service);
    const { started, card, commitment } = await startDeckAndLock(service);
    const before = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    setNow(new Date("2026-01-15T11:00:00.000Z"));

    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: "  " }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: "missing" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.rejectIdea(BOB.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      before.commitment,
    );

    // At exactly local midnight the Deadline has passed; no Rejection applies.
    setNow(new Date("2026-01-16T00:00:00.000Z"));
    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      before.commitment,
    );
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toEqual([]);
    expect(
      (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("locked");
    expect(await repo.listDayOutcomes(ALICE.id)).toEqual([]);
  });

  it("rejects a resolved Commitment without mutating cards or events", async () => {
    const { repo, service, setNow } = createTestService();
    await seedOnboarding(service);
    const { commitment } = await startDeckAndLock(service);
    setNow(new Date("2026-01-15T11:30:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });
    const published = await repo.getCommitment(ALICE.id, commitment.id);
    setNow(new Date("2026-01-15T12:00:00.000Z"));

    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      published,
    );
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toEqual([]);
  });

  it("does not overwrite a Publish that wins during slow replacement generation", async () => {
    const { repo, service, provider } = createTestService();
    await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    // Exhaust cached same-direction ideas so rejection must call the provider.
    const allCards = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    for (const card of allCards) {
      if (
        card.id !== commitment.ideaCardId &&
        card.directionId === commitment.directionId
      ) {
        await repo.deleteIdeaCard(ALICE.id, card.id);
      }
    }

    const originalGenerateReplacement =
      provider.generateReplacement.bind(provider);
    let signalEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      signalEntered = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    provider.generateReplacement = async (input) => {
      signalEntered();
      await gate;
      return originalGenerateReplacement(input);
    };

    const rejection = service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    await entered;
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
      noteOrLink: "Published during rejection generation.",
    });
    release();
    await expect(rejection).rejects.toBeInstanceOf(DayFinalizedError);

    const published = await repo.getCommitment(ALICE.id, commitment.id);
    expect(published).toMatchObject({
      status: "published",
      publishNoteOrLink: "Published during rejection generation.",
    });
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toEqual([]);
    const cards = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    expect(cards.find((item) => item.id === commitment.ideaCardId)?.state).toBe(
      "published",
    );
    expect(cards.some((item) => item.isFresh)).toBe(false);
  });

  it("rolls back card and Commitment updates when logging the Rejection event fails", async () => {
    const { repo, service } = createTestService();
    await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    const before = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    const beforeCards = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    repo.insertRejectionEvent = async () => {
      throw new Error("Simulated event write failure");
    };

    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toThrow("Simulated event write failure");
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      before.commitment,
    );
    expect(await repo.listIdeaCards(ALICE.id, started.deck!.id)).toEqual(
      beforeCards,
    );
    expect(await repo.listDayOutcomes(ALICE.id)).toEqual([]);
  });
});
