import { describe, expect, it } from "vitest";

import { ConflictError, DayFinalizedError } from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type { Commitment, ContentDirectionDraft } from "@/lib/sonder/types";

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

async function prepareOnboarding(
  service: TestService,
  creator: typeof ALICE | typeof BOB = ALICE,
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
  await service.approveDirections(creator.id, PROPOSED);
}

async function seedOnboarding(
  service: TestService,
  creator: typeof ALICE | typeof BOB = ALICE,
  timezone = "UTC",
) {
  await prepareOnboarding(service, creator);
  await service.completeOnboarding(creator.id, { quota: 4, timezone });
}

async function startDeckAndLock(
  service: TestService,
  options: {
    creator?: typeof ALICE | typeof BOB;
    timezone?: string;
  } = {},
) {
  const creator = options.creator ?? ALICE;
  const timezone = options.timezone ?? "UTC";
  const started = await service.startDeck(creator.id, { timezone });
  const card = started.cards[0];
  const locked = await service.lockIdea(creator.id, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone,
  });
  return { started, card, locked, timezone };
}

describe("Missed day finalization", () => {
  it("marks every finished Local Day since onboarding as Missed and is idempotent", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");

    setNow(new Date("2026-01-18T09:00:00.000Z"));
    const first = await service.finalizeMissedDays();

    expect(first).toMatchObject({
      creatorsProcessed: 1,
      missedDaysCreated: 3,
      commitmentsMissed: 0,
    });
    const outcomes = await repo.listDayOutcomes(ALICE.id);
    expect(outcomes.map((outcome) => [outcome.localDay, outcome.outcome])).toEqual([
      ["2026-01-15", "missed"],
      ["2026-01-16", "missed"],
      ["2026-01-17", "missed"],
    ]);
    expect(outcomes.every((outcome) => outcome.commitmentId === null)).toBe(
      true,
    );

    const second = await service.finalizeMissedDays();
    expect(second).toMatchObject({
      creatorsProcessed: 1,
      missedDaysCreated: 0,
      commitmentsMissed: 0,
    });
    await expect(repo.listDayOutcomes(ALICE.id)).resolves.toEqual(outcomes);

    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.localDay).toBe("2026-01-18");
    expect(today.dayOutcome).toBeNull();
  });

  it("skips Creators who have not completed onboarding", async () => {
    const { service } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await service.ensureProfile(BOB);
    await seedOnboarding(service, ALICE, "UTC");

    const result = await service.finalizeMissedDays(
      new Date("2026-01-17T09:00:00.000Z"),
    );
    expect(result).toMatchObject({
      creatorsProcessed: 1,
      missedDaysCreated: 2,
      commitmentsMissed: 0,
    });
  });

  it("never marks Local Days before onboarding completion as Missed", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await prepareOnboarding(service, ALICE);

    setNow(new Date("2026-01-17T10:00:00.000Z"));
    const profile = await service.completeOnboarding(ALICE.id, {
      quota: 4,
      timezone: "UTC",
    });
    expect(profile.onboardedLocalDay).toBe("2026-01-17");

    setNow(new Date("2026-01-19T09:00:00.000Z"));
    const result = await service.finalizeMissedDays();
    expect(result).toMatchObject({
      creatorsProcessed: 1,
      missedDaysCreated: 2,
      commitmentsMissed: 0,
    });
    const outcomes = await repo.listDayOutcomes(ALICE.id);
    expect(outcomes.map((outcome) => outcome.localDay)).toEqual([
      "2026-01-17",
      "2026-01-18",
    ]);
    expect(outcomes.every((outcome) => outcome.outcome === "missed")).toBe(
      true,
    );
  });

  it.each([
    {
      name: "UTC",
      timezone: "UTC",
      onboardAt: "2026-01-15T10:00:00.000Z",
      beforeMidnight: "2026-01-15T23:59:59.000Z",
      atMidnight: "2026-01-16T00:00:00.000Z",
      localDay: "2026-01-15",
    },
    {
      name: "America/Los_Angeles",
      timezone: "America/Los_Angeles",
      onboardAt: "2026-01-15T20:00:00.000Z",
      beforeMidnight: "2026-01-16T07:59:59.000Z",
      atMidnight: "2026-01-16T08:00:00.000Z",
      localDay: "2026-01-15",
    },
    {
      name: "Europe/Berlin",
      timezone: "Europe/Berlin",
      onboardAt: "2026-01-15T12:00:00.000Z",
      beforeMidnight: "2026-01-15T22:59:59.000Z",
      atMidnight: "2026-01-15T23:00:00.000Z",
      localDay: "2026-01-15",
    },
    {
      name: "Asia/Tokyo",
      timezone: "Asia/Tokyo",
      onboardAt: "2026-01-15T05:00:00.000Z",
      beforeMidnight: "2026-01-15T14:59:59.000Z",
      atMidnight: "2026-01-15T15:00:00.000Z",
      localDay: "2026-01-15",
    },
  ])(
    "finalizes the onboarding Local Day exactly at local midnight in $name",
    async ({ timezone, onboardAt, beforeMidnight, atMidnight, localDay }) => {
      const { service, repo, setNow } = createTestService(
        new Date(onboardAt),
      );
      await seedOnboarding(service, ALICE, timezone);

      setNow(new Date(beforeMidnight));
      const before = await service.finalizeMissedDays();
      expect(before.missedDaysCreated).toBe(0);
      await expect(repo.listDayOutcomes(ALICE.id)).resolves.toEqual([]);

      setNow(new Date(atMidnight));
      const atMidnightResult = await service.finalizeMissedDays();
      expect(atMidnightResult.missedDaysCreated).toBe(1);
      await expect(
        repo.getDayOutcomeForLocalDay(ALICE.id, localDay),
      ).resolves.toMatchObject({
        localDay,
        outcome: "missed",
        commitmentId: null,
      });
    },
  );

  it("preserves Published and Skipped outcomes while creating Missed days", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");

    setNow(new Date("2026-01-15T11:00:00.000Z"));
    const skipped = await service.skipDay(ALICE.id, { timezone: "UTC" });
    const skippedOutcome = skipped.dayOutcome!;

    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const { locked } = await startDeckAndLock(service, { timezone: "UTC" });
    const commitment = locked.commitment as Commitment;
    setNow(new Date("2026-01-16T11:00:00.000Z"));
    const published = await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });
    const publishedOutcome = published.dayOutcome!;

    setNow(new Date("2026-01-18T09:00:00.000Z"));
    const result = await service.finalizeMissedDays();
    expect(result.missedDaysCreated).toBe(1);

    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(skippedOutcome);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-16"),
    ).resolves.toEqual(publishedOutcome);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-17"),
    ).resolves.toMatchObject({ outcome: "missed" });
  });

  it("marks an active Commitment Missed at its stored Deadline and keeps it idempotent", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    const { started, card, locked } = await startDeckAndLock(service, {
      timezone: "UTC",
    });
    const commitment = locked.commitment as Commitment;
    expect(commitment.deadlineAt).toBe("2026-01-16T00:00:00.000Z");

    setNow(new Date("2026-01-15T23:59:59.000Z"));
    const beforeDeadline = await service.finalizeMissedDays();
    expect(beforeDeadline).toMatchObject({
      missedDaysCreated: 0,
      commitmentsMissed: 0,
    });
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toEqual(commitment);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toBeNull();

    setNow(new Date("2026-01-16T00:00:00.000Z"));
    const atDeadline = await service.finalizeMissedDays();
    expect(atDeadline).toMatchObject({
      missedDaysCreated: 1,
      commitmentsMissed: 1,
    });
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toMatchObject({
      status: "missed",
      resolvedAt: commitment.deadlineAt,
    });
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toMatchObject({
      localDay: "2026-01-15",
      outcome: "missed",
      outcomeAt: commitment.deadlineAt,
      commitmentId: commitment.id,
    });
    expect(
      (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("missed");
    await expect(service.getActiveCommitment(ALICE.id)).resolves.toBeNull();

    const missedCommitment = await repo.getCommitment(
      ALICE.id,
      commitment.id,
    );
    const missedOutcome = await repo.getDayOutcomeForLocalDay(
      ALICE.id,
      "2026-01-15",
    );
    const repeated = await service.finalizeMissedDays();
    expect(repeated).toMatchObject({
      missedDaysCreated: 0,
      commitmentsMissed: 0,
    });
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toEqual(missedCommitment);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(missedOutcome);
  });

  it("keeps an active Commitment active across travel until its fixed Deadline, then finalizes future days in the new timezone", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T20:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "America/Los_Angeles");
    const { card, locked } = await startDeckAndLock(service, {
      timezone: "America/Los_Angeles",
    });
    const commitment = locked.commitment as Commitment;
    expect(commitment).toMatchObject({
      localDay: "2026-01-15",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    });

    // Travel to Tokyo, where it is already the next Local Day, while the
    // stored Deadline is still in the future.
    setNow(new Date("2026-01-16T05:00:00.000Z"));
    await service.reportTimezone(ALICE.id, "Asia/Tokyo");
    const duringTravel = await service.finalizeMissedDays();
    expect(duringTravel).toMatchObject({
      missedDaysCreated: 0,
      commitmentsMissed: 0,
    });
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toEqual(commitment);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toBeNull();

    // At the stored absolute Deadline the Commitment becomes Missed even
    // though the Local Day comparison has changed.
    setNow(new Date("2026-01-16T08:00:00.000Z"));
    const atDeadline = await service.finalizeMissedDays();
    expect(atDeadline).toMatchObject({
      missedDaysCreated: 1,
      commitmentsMissed: 1,
    });
    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toMatchObject({
      status: "missed",
      resolvedAt: "2026-01-16T08:00:00.000Z",
    });
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toMatchObject({
      outcome: "missed",
      commitmentId: commitment.id,
    });
    expect(
      (await repo.listIdeaCards(ALICE.id, locked.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("missed");

    // The next Local Day boundary follows the device-reported Tokyo timezone.
    setNow(new Date("2026-01-16T15:00:00.000Z"));
    const nextTokyoDay = await service.finalizeMissedDays();
    expect(nextTokyoDay).toMatchObject({
      missedDaysCreated: 1,
      commitmentsMissed: 0,
    });
    await expect(
      repo.listDayOutcomes(ALICE.id, {
        fromLocalDay: "2026-01-15",
        toLocalDay: "2026-01-16",
      }),
    ).resolves.toMatchObject([
      { localDay: "2026-01-15", outcome: "missed" },
      { localDay: "2026-01-16", outcome: "missed" },
    ]);
  });

  it("finalizes each Creator independently in their own stored timezone", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T05:00:00.000Z"),
    );
    await seedOnboarding(service, BOB, "Asia/Tokyo");
    setNow(new Date("2026-01-15T20:00:00.000Z"));
    await seedOnboarding(service, ALICE, "America/Los_Angeles");

    // 00:00Z Jan 16 is 09:00 Jan 16 in Tokyo but 16:00 Jan 15 in Los Angeles.
    setNow(new Date("2026-01-16T00:00:00.000Z"));
    const first = await service.finalizeMissedDays();
    expect(first.missedDaysCreated).toBe(1);
    await expect(repo.listDayOutcomes(ALICE.id)).resolves.toEqual([]);
    const bobOutcome = await repo.getDayOutcomeForLocalDay(
      BOB.id,
      "2026-01-15",
    );
    expect(bobOutcome).toMatchObject({ outcome: "missed" });

    // 08:00Z Jan 16 is local midnight in Los Angeles.
    setNow(new Date("2026-01-16T08:00:00.000Z"));
    const second = await service.finalizeMissedDays();
    expect(second.missedDaysCreated).toBe(1);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toMatchObject({ outcome: "missed" });
    await expect(
      repo.getDayOutcomeForLocalDay(BOB.id, "2026-01-15"),
    ).resolves.toEqual(bobOutcome);
    await expect(repo.listDayOutcomes(BOB.id)).resolves.toHaveLength(1);
  });

  it("makes Missed days and expired Commitments final with no retroactive actions", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    const { started, card, locked } = await startDeckAndLock(service, {
      timezone: "UTC",
    });
    const commitment = locked.commitment as Commitment;

    setNow(new Date("2026-01-16T00:00:00.000Z"));
    await service.finalizeMissedDays();
    const missedCommitment = await repo.getCommitment(
      ALICE.id,
      commitment.id,
    );
    const missedOutcome = await repo.getDayOutcomeForLocalDay(
      ALICE.id,
      "2026-01-15",
    );

    await expect(
      service.publishCommitment(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    await expect(
      service.skipDay(ALICE.id, {
        timezone: "UTC",
        commitmentId: commitment.id,
      }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: started.cards[1].id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      repo.getCommitment(ALICE.id, commitment.id),
    ).resolves.toEqual(missedCommitment);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(missedOutcome);
    expect(
      (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
        (item) => item.id === card.id,
      )?.state,
    ).toBe("missed");
    expect(await repo.listCommitments(ALICE.id)).toHaveLength(1);
  });

  it("rejects retroactive Skipping, Locking, or Publishing attempts on a Missed day without a Commitment", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });

    setNow(new Date("2026-01-16T00:00:00.000Z"));
    const result = await service.finalizeMissedDays();
    expect(result.missedDaysCreated).toBe(1);
    const missedOutcome = await repo.getDayOutcomeForLocalDay(
      ALICE.id,
      "2026-01-15",
    );
    expect(missedOutcome).toMatchObject({
      outcome: "missed",
      commitmentId: null,
    });

    // Even supplying a timezone where Jan 15 is still in progress cannot
    // retroactively Skip the already-finalized day.
    await expect(
      service.skipDay(ALICE.id, { timezone: "America/Los_Angeles" }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    // The expired Deck cannot be used to Lock Jan 15 anymore.
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: started.cards[0].id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(missedOutcome);
    expect(await repo.listCommitments(ALICE.id)).toEqual([]);

    // Re-running finalization never overwrites the finalized Missed outcome.
    const repeated = await service.finalizeMissedDays();
    expect(repeated.missedDaysCreated).toBe(0);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(missedOutcome);
  });

  it("rejects retroactive Skipping of a finished Local Day even before finalization runs", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    await service.startDeck(ALICE.id, { timezone: "UTC" });

    setNow(new Date("2026-01-16T00:00:00.000Z"));
    await expect(
      service.skipDay(ALICE.id, { timezone: "America/Los_Angeles" }),
    ).rejects.toBeInstanceOf(DayFinalizedError);
    await expect(repo.listDayOutcomes(ALICE.id)).resolves.toEqual([]);
  });

  it("runs scheduled jobs through the clock-driven entry point", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");

    setNow(new Date("2026-01-16T00:00:00.000Z"));
    const result = await service.runScheduledJobs();
    expect(result.finalization).toMatchObject({
      creatorsProcessed: 1,
      missedDaysCreated: 1,
      commitmentsMissed: 0,
    });
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toMatchObject({ outcome: "missed" });

    // An explicit Date overrides the injectable clock for the job run.
    const explicit = await service.runScheduledJobs(
      new Date("2026-01-17T00:00:00.000Z"),
    );
    expect(explicit.finalization.missedDaysCreated).toBe(1);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-16"),
    ).resolves.toMatchObject({ outcome: "missed" });
  });
});
