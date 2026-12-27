import { describe, expect, it } from "vitest";

import {
  DayFinalizedError,
  NotFoundError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type {
  Commitment,
  ContentDirectionDraft,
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
];

function createTestService(now = new Date("2026-01-15T10:00:00.000Z")) {
  const repo = new MemoryRepository();
  let idCounter = 0;
  let currentNow = now;
  const provider = new FakeContentProvider();
  const service = createSonderService({
    repo,
    provider,
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
    retry: { sleep: async () => {} },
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
  creator: typeof ALICE | typeof BOB = ALICE,
  timezone = "UTC",
  directions: ContentDirectionDraft[] = PROPOSED,
) {
  await service.ensureProfile(creator);
  await service.updateAnswers(creator.id, {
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
  await service.approveDirections(creator.id, directions);
  await service.completeOnboarding(creator.id, { quota: 4, timezone });
}

async function startDeckAndLock(
  service: TestService,
  options: {
    creator?: typeof ALICE | typeof BOB;
    timezone?: string;
    cardIndex?: number;
  } = {},
) {
  const creator = options.creator ?? ALICE;
  const timezone = options.timezone ?? "UTC";
  const started = await service.startDeck(creator.id, { timezone });
  const card = started.cards[options.cardIndex ?? 0];
  const locked = await service.lockIdea(creator.id, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone,
  });
  return { started, card, locked, timezone };
}

describe("Resolve a Commitment as Published or Skipped", () => {
  it("publishes with one tap and no optional note, stops the timer, marks the card, and records a published Day Outcome", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const { started, card, locked } = await startDeckAndLock(service);
    const commitment = locked.commitment as Commitment;

    setNow(new Date("2026-01-15T11:30:00.000Z"));
    const state = await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });

    expect(state.commitment).toMatchObject({
      id: commitment.id,
      status: "published",
      resolvedAt: "2026-01-15T11:30:00.000Z",
      publishNoteOrLink: null,
      updatedAt: "2026-01-15T11:30:00.000Z",
    });
    expect(state.dayOutcome).toMatchObject({
      creatorId: ALICE.id,
      localDay: "2026-01-15",
      outcome: "published",
      outcomeAt: "2026-01-15T11:30:00.000Z",
      commitmentId: commitment.id,
    });
    expect(state.cards.find((item) => item.id === card.id)?.state).toBe(
      "published",
    );
    expect(state.cards).toHaveLength(20);
    expect(state.deck?.id).toBe(started.deck?.id);
    expect(state.canLock).toBe(false);
    expect(state.lockDisabledReason).toBeTruthy();
    expect(state.canSkip).toBe(false);
    expect(state.skipDisabledReason).toBeTruthy();

    await expect(service.getActiveCommitment(ALICE.id)).resolves.toBeNull();
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toMatchObject({
      status: "published",
      resolvedAt: "2026-01-15T11:30:00.000Z",
      publishNoteOrLink: null,
    });
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(state.dayOutcome);
    await expect(
      repo.listIdeaCards(ALICE.id, started.deck!.id),
    ).resolves.toEqual(state.cards);

    // The persisted state is returned by Today on reload, with Locking off
    // while the Deck stays browsable.
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.commitment?.status).toBe("published");
    expect(today.dayOutcome?.outcome).toBe("published");
    expect(today.canLock).toBe(false);
    expect(today.cards).toHaveLength(20);
  });


  it("skips an active Commitment, stops the timer, marks the card, and records a skipped Day Outcome", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const { started, card, locked } = await startDeckAndLock(service);
    const commitment = locked.commitment as Commitment;

    setNow(new Date("2026-01-15T13:15:00.000Z"));
    const state = await service.skipDay(ALICE.id, {
      timezone: "UTC",
      commitmentId: commitment.id,
    });

    expect(state.commitment).toMatchObject({
      id: commitment.id,
      status: "skipped",
      resolvedAt: "2026-01-15T13:15:00.000Z",
      publishNoteOrLink: null,
      updatedAt: "2026-01-15T13:15:00.000Z",
    });
    expect(state.dayOutcome).toMatchObject({
      creatorId: ALICE.id,
      localDay: "2026-01-15",
      outcome: "skipped",
      outcomeAt: "2026-01-15T13:15:00.000Z",
      commitmentId: commitment.id,
    });
    expect(state.cards.find((item) => item.id === card.id)?.state).toBe(
      "skipped",
    );
    expect(state.cards).toHaveLength(20);
    expect(state.canLock).toBe(false);
    expect(state.canSkip).toBe(false);
    await expect(service.getActiveCommitment(ALICE.id)).resolves.toBeNull();
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toMatchObject({ status: "skipped" });
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(state.dayOutcome);
    await expect(
      repo.listIdeaCards(ALICE.id, started.deck!.id),
    ).resolves.toEqual(state.cards);
  });

  it("skips the current day from the Deck with no active Commitment and disables Locking while keeping the Deck browsable", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(started.commitment).toBeNull();

    setNow(new Date("2026-01-15T14:00:00.000Z"));
    const state = await service.skipDay(ALICE.id, { timezone: "UTC" });

    expect(state.commitment).toBeNull();
    expect(state.dayOutcome).toMatchObject({
      creatorId: ALICE.id,
      localDay: "2026-01-15",
      outcome: "skipped",
      outcomeAt: "2026-01-15T14:00:00.000Z",
      commitmentId: null,
    });
    expect(state.deck?.id).toBe(started.deck!.id);
    expect(state.cards).toHaveLength(20);
    expect(state.cards.every((item) => item.state === "available")).toBe(true);
    expect(state.canLock).toBe(false);
    expect(state.lockDisabledReason).toBeTruthy();
    expect(state.canSkip).toBe(false);
    await expect(service.getActiveCommitment(ALICE.id)).resolves.toBeNull();
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(state.dayOutcome);

    // Locking is refused after either resolution even with no Commitment.
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: started.cards[0].id,
        timezone: "UTC",
      }),
    ).rejects.toThrow();
    expect(await repo.listCommitments(ALICE.id)).toEqual([]);
    expect(
      await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).toEqual(state.dayOutcome);

    // Today still returns the cached Deck for browsing.
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.deck?.id).toBe(started.deck!.id);
    expect(today.cards).toHaveLength(20);
    expect(today.dayOutcome?.outcome).toBe("skipped");
    expect(today.canLock).toBe(false);

    // The next Local Day can be Locked again.
    setNow(new Date("2026-01-16T09:00:00.000Z"));
    const nextDay = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(nextDay.localDay).toBe("2026-01-16");
    expect(nextDay.dayOutcome).toBeNull();
    expect(nextDay.canLock).toBe(true);
    expect(nextDay.canSkip).toBe(true);
  });

  it("does not let a daily outcome count as skipped twice", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    await service.startDeck(ALICE.id, { timezone: "UTC" });
    setNow(new Date("2026-01-15T11:00:00.000Z"));
    const first = await service.skipDay(ALICE.id, { timezone: "UTC" });

    setNow(new Date("2026-01-15T12:00:00.000Z"));
    await expect(
      service.skipDay(ALICE.id, { timezone: "UTC" }),
    ).rejects.toBeInstanceOf(DayFinalizedError);

    expect(
      await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).toEqual(first.dayOutcome);
  });


  it("trims an optional published link or note and accepts an empty optional value", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const first = await startDeckAndLock(service);
    setNow(new Date("2026-01-15T11:00:00.000Z"));
    const withNote = await service.publishCommitment(ALICE.id, {
      commitmentId: (first.locked.commitment as Commitment).id,
      noteOrLink: "  https://example.com/published-post  ",
    });
    expect(withNote.commitment?.publishNoteOrLink).toBe(
      "https://example.com/published-post",
    );

    const secondNow = new Date("2026-01-16T10:00:00.000Z");
    setNow(secondNow);
    const second = await startDeckAndLock(service);
    setNow(new Date("2026-01-16T11:00:00.000Z"));
    const whitespace = await service.publishCommitment(ALICE.id, {
      commitmentId: (second.locked.commitment as Commitment).id,
      noteOrLink: "   ",
    });
    expect(whitespace.commitment?.publishNoteOrLink).toBeNull();
  });

  it("rejects publishing or skipping after the stored Deadline and leaves the Commitment unchanged", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const { started, card, locked } = await startDeckAndLock(service);
    const commitment = locked.commitment as Commitment;

    // At exactly local midnight the Deadline has passed; no resolution applies.
    setNow(new Date("2026-01-16T00:00:00.000Z"));
    await expect(
      service.publishCommitment(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    await expect(
      service.skipDay(ALICE.id, {
        timezone: "UTC",
        commitmentId: commitment.id,
      }),
    ).rejects.toBeInstanceOf(DayFinalizedError);

    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      commitment,
    );
    expect(await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    expect(
      (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("locked");
    await expect(service.getActiveCommitment(ALICE.id)).resolves.toEqual(
      commitment,
    );
  });

  it("rejects no-op changes after Publish or Skip without mutating persisted state", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const { card, locked } = await startDeckAndLock(service);
    const commitment = locked.commitment as Commitment;

    setNow(new Date("2026-01-15T11:00:00.000Z"));
    const published = await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
      noteOrLink: "https://example.com/post",
    });
    const outcomeBefore = await repo.getDayOutcomeForLocalDay(
      ALICE.id,
      "2026-01-15",
    );

    setNow(new Date("2026-01-15T12:00:00.000Z"));
    await expect(
      service.publishCommitment(ALICE.id, {
        commitmentId: commitment.id,
        noteOrLink: "changed",
      }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    await expect(
      service.skipDay(ALICE.id, {
        timezone: "UTC",
        commitmentId: commitment.id,
      }),
    ).rejects.toBeInstanceOf(DayFinalizedError);

    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      published.commitment,
    );
    expect(
      await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).toEqual(outcomeBefore);
    expect(
      (await repo.listIdeaCards(ALICE.id, locked.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("published");
  });

  it("validates ownership, ids, note types, and timezones without changing state", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE);
    await seedOnboarding(service, BOB);
    const aliceLocked = await startDeckAndLock(service, { creator: ALICE });
    const commitment = aliceLocked.locked.commitment as Commitment;
    setNow(new Date("2026-01-15T11:00:00.000Z"));

    await expect(
      service.publishCommitment(ALICE.id, { commitmentId: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.publishCommitment(ALICE.id, {
        commitmentId: commitment.id,
        noteOrLink: 42 as never,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.publishCommitment(ALICE.id, { commitmentId: "missing" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.publishCommitment(BOB.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.skipDay(ALICE.id, {
        timezone: "Mars/Olympus_Mons",
        commitmentId: commitment.id,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.skipDay(ALICE.id, {
        timezone: "UTC",
        commitmentId: "missing",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.skipDay(BOB.id, {
        timezone: "UTC",
        commitmentId: commitment.id,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.skipDay(ALICE.id, { timezone: "UTC", commitmentId: "  " }),
    ).rejects.toBeInstanceOf(ValidationError);

    const unchanged = await repo.getCommitment(ALICE.id, commitment.id);
    expect(unchanged).toEqual(commitment);
    expect(unchanged?.status).toBe("active");
    expect(await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
  });

  it("serializes racing Publish and Skip requests so the winner is never rolled back", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const { started, card, locked } = await startDeckAndLock(service);
    const commitment = locked.commitment as Commitment;
    setNow(new Date("2026-01-15T11:00:00.000Z"));

    const originalOutcome = repo.getDayOutcomeForLocalDay.bind(repo);
    let arrivals = 0;
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    repo.getDayOutcomeForLocalDay = async (...args) => {
      const result = await originalOutcome(...args);
      arrivals += 1;
      if (arrivals === 2) {
        release();
      } else if (arrivals === 1) {
        await barrier;
      }
      return result;
    };

    const results = await Promise.allSettled([
      service.publishCommitment(ALICE.id, { commitmentId: commitment.id }),
      service.skipDay(ALICE.id, {
        timezone: "UTC",
        commitmentId: commitment.id,
      }),
    ]);
    repo.getDayOutcomeForLocalDay = originalOutcome;

    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof service.publishCommitment>>> =>
        result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(DayFinalizedError);

    const finalCommitment = await repo.getCommitment(ALICE.id, commitment.id);
    const finalOutcome = await repo.getDayOutcomeForLocalDay(
      ALICE.id,
      "2026-01-15",
    );
    expect(finalOutcome).not.toBeNull();
    expect(finalCommitment?.status).toBe(finalOutcome!.outcome);
    expect(finalOutcome!.commitmentId).toBe(commitment.id);
    const finalCard = (
      await repo.listIdeaCards(ALICE.id, started.deck!.id)
    ).find((item) => item.id === card.id);
    expect(finalCard?.state).toBe(finalOutcome!.outcome);
  });

  it("leaves persisted state unchanged when a repository write fails during resolution", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const { started, card, locked } = await startDeckAndLock(service);
    const commitment = locked.commitment as Commitment;
    setNow(new Date("2026-01-15T11:00:00.000Z"));

    const originalInsert = repo.insertDayOutcome.bind(repo);
    repo.insertDayOutcome = async () => {
      throw new Error("Simulated database failure");
    };
    await expect(
      service.publishCommitment(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toThrow("Simulated database failure");
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      commitment,
    );
    expect(await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    expect(
      (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("locked");
    repo.insertDayOutcome = originalInsert;

    const originalUpdateCard = repo.updateIdeaCardConditional.bind(repo);
    repo.updateIdeaCardConditional = async () => {
      throw new Error("Simulated card write failure");
    };
    await expect(
      service.skipDay(ALICE.id, {
        timezone: "UTC",
        commitmentId: commitment.id,
      }),
    ).rejects.toThrow("Simulated card write failure");
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      commitment,
    );
    expect(await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    repo.updateIdeaCardConditional = originalUpdateCard;
  });

  it("leaves no Day Outcome behind when persisting a no-Commitment Skip fails", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    await service.startDeck(ALICE.id, { timezone: "UTC" });
    setNow(new Date("2026-01-15T11:00:00.000Z"));
    repo.insertDayOutcome = async () => {
      throw new Error("Simulated outcome write failure");
    };

    await expect(
      service.skipDay(ALICE.id, { timezone: "UTC" }),
    ).rejects.toThrow("Simulated outcome write failure");
    expect(await repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.canLock).toBe(true);
    expect(today.canSkip).toBe(true);
    expect(today.commitment).toBeNull();
  });
});