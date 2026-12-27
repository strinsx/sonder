import { describe, expect, it } from "vitest";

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
    now: () => currentNow,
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
  const approved = await service.approveDirections(creator.id, directions);
  await service.completeOnboarding(creator.id, { quota: 4, timezone });
  return approved;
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
  return { started, card, locked, commitment: locked.commitment as Commitment };
}

describe("Content Journal read model", () => {
  it("lists one eligible Local Day per day since onboarding with Published, Skipped, Missed, and pending Today", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");

    // Jan 16: lock and publish with an optional note.
    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const { commitment } = await startDeckAndLock(service);
    setNow(new Date("2026-01-16T11:30:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
      noteOrLink: "https://example.com/post",
    });

    // Jan 17: skip without locking an idea.
    setNow(new Date("2026-01-17T09:00:00.000Z"));
    await service.skipDay(ALICE.id, { timezone: "UTC" });

    // Jan 18: still open, so Today is pending rather than Missed.
    setNow(new Date("2026-01-18T09:00:00.000Z"));
    const journal = await service.getJournal(ALICE.id, { timezone: "UTC" });

    expect(journal.timezone).toBe("UTC");
    expect(journal.today).toBe("2026-01-18");
    expect(journal.rows.map((row) => row.localDay)).toEqual([
      "2026-01-18",
      "2026-01-17",
      "2026-01-16",
      "2026-01-15",
    ]);
    // Days before onboarding completed never appear.
    expect(
      journal.rows.some((row) => row.localDay < "2026-01-15"),
    ).toBe(false);

    expect(journal.rows.map((row) => row.outcome)).toEqual([
      null,
      "skipped",
      "published",
      "missed",
    ]);

    const today = journal.rows[0];
    expect(today.commitment).toBeNull();
    expect(today.outcomeAt).toBeNull();
    expect(today.rejections).toEqual([]);

    const skipped = journal.rows[1];
    expect(skipped.commitment).toBeNull();
    expect(skipped.outcomeAt).toBe("2026-01-17T09:00:00.000Z");
    expect(skipped.resolvedAt).toBe("2026-01-17T09:00:00.000Z");

    const published = journal.rows[2];
    expect(published.outcomeAt).toBe("2026-01-16T11:30:00.000Z");
    expect(published.resolvedAt).toBe("2026-01-16T11:30:00.000Z");
    expect(published.commitment).toMatchObject({
      id: commitment.id,
      status: "published",
      localDay: "2026-01-16",
      lockedAt: "2026-01-16T10:00:00.000Z",
      deadlineAt: "2026-01-17T00:00:00.000Z",
      resolvedAt: "2026-01-16T11:30:00.000Z",
      publishNoteOrLink: "https://example.com/post",
      ideaSnapshot: commitment.ideaSnapshot,
      directionSnapshot: commitment.directionSnapshot,
    });

    const missed = journal.rows[3];
    expect(missed.commitment).toBeNull();
    expect(missed.outcomeAt).toBeTruthy();
    expect(missed.rejections).toEqual([]);
  });

  it("keeps an active Today pending until midnight, then finalizes its locked snapshot as Missed", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");

    const beforeLock = await service.getJournal(ALICE.id, {
      timezone: "UTC",
    });
    expect(beforeLock.rows).toHaveLength(1);
    expect(beforeLock.rows[0]).toMatchObject({
      localDay: "2026-01-15",
      outcome: null,
      outcomeAt: null,
      resolvedAt: null,
      commitment: null,
      rejections: [],
    });

    setNow(new Date("2026-01-15T10:05:00.000Z"));
    const { commitment } = await startDeckAndLock(service);

    setNow(new Date("2026-01-15T23:59:59.000Z"));
    const beforeMidnight = await service.getJournal(ALICE.id, {
      timezone: "UTC",
    });
    expect(beforeMidnight.today).toBe("2026-01-15");
    expect(beforeMidnight.rows).toMatchObject([
      {
        localDay: "2026-01-15",
        outcome: null,
        outcomeAt: null,
        commitment: {
          id: commitment.id,
          status: "active",
          lockedAt: "2026-01-15T10:05:00.000Z",
          deadlineAt: "2026-01-16T00:00:00.000Z",
          ideaSnapshot: commitment.ideaSnapshot,
          directionSnapshot: commitment.directionSnapshot,
        },
      },
    ]);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toBeNull();

    setNow(new Date("2026-01-16T00:00:00.000Z"));
    const afterMidnight = await service.getJournal(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterMidnight.rows).toMatchObject([
      {
        localDay: "2026-01-16",
        outcome: null,
        commitment: null,
      },
      {
        localDay: "2026-01-15",
        outcome: "missed",
        outcomeAt: "2026-01-16T00:00:00.000Z",
        resolvedAt: "2026-01-16T00:00:00.000Z",
        commitment: {
          id: commitment.id,
          status: "missed",
          resolvedAt: "2026-01-16T00:00:00.000Z",
          ideaSnapshot: commitment.ideaSnapshot,
          directionSnapshot: commitment.directionSnapshot,
        },
      },
    ]);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toMatchObject({
      outcome: "missed",
      outcomeAt: "2026-01-16T00:00:00.000Z",
      commitmentId: commitment.id,
    });
  });

  it("attaches ordered Rejections to the day as events distinct from the day outcome and reflects them immediately", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    const { card, commitment } = await startDeckAndLock(service);

    setNow(new Date("2026-01-15T10:30:00.000Z"));
    const firstReject = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    const firstReplacement = firstReject.commitment!.ideaSnapshot;

    setNow(new Date("2026-01-15T10:45:00.000Z"));
    const secondReject = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    const secondReplacement = secondReject.commitment!.ideaSnapshot;

    setNow(new Date("2026-01-15T10:50:00.000Z"));
    const whileActive = await service.getJournal(ALICE.id, {
      timezone: "UTC",
    });
    expect(whileActive.rows[0]).toMatchObject({
      localDay: "2026-01-15",
      outcome: null,
      outcomeAt: null,
      commitment: {
        id: commitment.id,
        status: "active",
        ideaSnapshot: secondReplacement,
      },
    });
    expect(whileActive.rows[0].rejections).toHaveLength(2);
    expect(whileActive.rows[0].rejections.map((item) => item.createdAt)).toEqual([
      "2026-01-15T10:30:00.000Z",
      "2026-01-15T10:45:00.000Z",
    ]);

    setNow(new Date("2026-01-15T11:00:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
      noteOrLink: "Shipped and shared.",
    });
    setNow(new Date("2026-01-15T11:05:00.000Z"));
    const journal = await service.getJournal(ALICE.id, { timezone: "UTC" });
    const row = journal.rows[0];
    expect(row.outcome).toBe("published");
    expect(row.outcomeAt).toBe("2026-01-15T11:00:00.000Z");
    expect(row.commitment).toMatchObject({
      status: "published",
      ideaSnapshot: secondReplacement,
      publishNoteOrLink: "Shipped and shared.",
    });
    // Rejections never replace the day outcome.
    expect(row.rejections).toHaveLength(2);
    expect(row.rejections[0]).toMatchObject({
      commitmentId: commitment.id,
      rejectedCardId: card.id,
      rejectedIdeaSnapshot: {
        directionName: card.directionName,
        hook: card.hook,
        angle: card.angle,
        format: card.format,
        platform: card.platform,
      },
      rejectedDirection: commitment.directionSnapshot,
      replacementIdeaSnapshot: firstReplacement,
      replacementDirection: commitment.directionSnapshot,
      createdAt: "2026-01-15T10:30:00.000Z",
    });
    expect(row.rejections[1]).toMatchObject({
      commitmentId: commitment.id,
      rejectedIdeaSnapshot: firstReplacement,
      rejectedDirection: commitment.directionSnapshot,
      replacementIdeaSnapshot: secondReplacement,
      replacementDirection: commitment.directionSnapshot,
      createdAt: "2026-01-15T10:45:00.000Z",
    });
  });

  it("retains historical Content Direction names from snapshots after rename, retirement, and refresh", async () => {
    const { repo, service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    const directions = await seedOnboarding(service, ALICE, "UTC");
    const { commitment } = await startDeckAndLock(service);
    setNow(new Date("2026-01-15T10:30:00.000Z"));
    await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });
    setNow(new Date("2026-01-15T11:00:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });

    const originalDirectionName = commitment.directionSnapshot.name;
    const originalIdeaDirectionName = commitment.ideaSnapshot.directionName;
    const direction = directions.find(
      (item) => item.id === commitment.directionId,
    )!;
    await repo.updateContentDirection({
      ...direction,
      name: "Renamed After Publishing",
      updatedAt: "2026-01-15T12:00:00.000Z",
    });
    await service.approveDirections(ALICE.id, [
      {
        name: "Fresh Lane One",
        description: "A new lane for future Decks.",
      },
      {
        name: "Fresh Lane Two",
        description: "Another new lane for future Decks.",
      },
      {
        name: "Fresh Lane Three",
        description: "A third new lane for future Decks.",
      },
    ]);

    const journal = await service.getJournal(ALICE.id, { timezone: "UTC" });
    const row = journal.rows[0];
    expect(row.commitment).toMatchObject({
      directionSnapshot: {
        id: commitment.directionId,
        name: originalDirectionName,
      },
      ideaSnapshot: {
        directionName: originalIdeaDirectionName,
      },
    });
    expect(row.rejections[0].rejectedDirection).toEqual({
      id: commitment.directionId,
      name: originalDirectionName,
    });
    expect(row.rejections[0].replacementDirection).toEqual({
      id: commitment.directionId,
      name: originalDirectionName,
    });
    expect(row.rejections[0].replacementIdeaSnapshot.directionName).toBe(
      originalDirectionName,
    );
    expect(
      await service.getActiveDirections(ALICE.id),
    ).toMatchObject([
      { name: "Fresh Lane One" },
      { name: "Fresh Lane Two" },
      { name: "Fresh Lane Three" },
    ]);
  });

  it("respects Local Day boundaries in the Creator's timezone", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T20:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "America/Los_Angeles");

    setNow(new Date("2026-01-16T07:59:59.000Z"));
    const beforeMidnight = await service.getJournal(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(beforeMidnight.today).toBe("2026-01-15");
    expect(beforeMidnight.rows).toMatchObject([
      { localDay: "2026-01-15", outcome: null },
    ]);

    setNow(new Date("2026-01-16T08:00:00.000Z"));
    const atMidnight = await service.getJournal(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(atMidnight.today).toBe("2026-01-16");
    expect(atMidnight.rows).toMatchObject([
      { localDay: "2026-01-16", outcome: null },
      { localDay: "2026-01-15", outcome: "missed" },
    ]);
  });

  it("uses a device-reported timezone override for Journal day boundaries", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T20:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "America/Los_Angeles");

    // 05:00Z Jan 16 is still Jan 15 in Los Angeles, but already Jan 16 in Tokyo.
    setNow(new Date("2026-01-16T05:00:00.000Z"));
    const losAngeles = await service.getJournal(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(losAngeles.today).toBe("2026-01-15");
    expect(losAngeles.rows).toMatchObject([
      { localDay: "2026-01-15", outcome: null },
    ]);

    const tokyo = await service.getJournal(ALICE.id, {
      timezone: "Asia/Tokyo",
    });
    expect(tokyo.timezone).toBe("Asia/Tokyo");
    expect(tokyo.today).toBe("2026-01-16");
    expect(tokyo.rows).toMatchObject([
      { localDay: "2026-01-16", outcome: null },
      { localDay: "2026-01-15", outcome: "missed" },
    ]);
  });

  it("scopes Journal rows, Commitments, and Rejections to the owning Creator and finalizes only that Creator", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    await seedOnboarding(service, BOB, "UTC");

    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const { commitment } = await startDeckAndLock(service, {
      creator: ALICE,
    });
    setNow(new Date("2026-01-16T10:30:00.000Z"));
    await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });
    setNow(new Date("2026-01-16T11:00:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });

    setNow(new Date("2026-01-17T09:00:00.000Z"));
    const aliceJournal = await service.getJournal(ALICE.id, {
      timezone: "UTC",
    });
    expect(aliceJournal.rows.map((row) => [row.localDay, row.outcome])).toEqual([
      ["2026-01-17", null],
      ["2026-01-16", "published"],
      ["2026-01-15", "missed"],
    ]);
    expect(
      aliceJournal.rows.find((row) => row.localDay === "2026-01-16")
        ?.rejections,
    ).toHaveLength(1);
    expect(aliceJournal.rows.every((row) => row.commitment?.creatorId !== BOB.id)).toBe(
      true,
    );

    // Reading Alice's Journal must not finalize Bob's past days.
    await expect(repo.listDayOutcomes(BOB.id)).resolves.toEqual([]);

    const bobJournal = await service.getJournal(BOB.id, { timezone: "UTC" });
    expect(bobJournal.rows.map((row) => [row.localDay, row.outcome])).toEqual([
      ["2026-01-17", null],
      ["2026-01-16", "missed"],
      ["2026-01-15", "missed"],
    ]);
    expect(
      bobJournal.rows.every(
        (row) => row.commitment === null && row.rejections.length === 0,
      ),
    ).toBe(true);
  });

  it("returns an empty Journal for a Creator who has not completed onboarding", async () => {
    const { service } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await service.ensureProfile(BOB);
    const journal = await service.getJournal(BOB.id, { timezone: "UTC" });
    expect(journal).toMatchObject({
      timezone: "UTC",
      today: "2026-01-15",
      onboardedLocalDay: null,
      rows: [],
    });
  });

  it("filters Commitments, Day Outcomes, and Rejection Events by Creator and Local Day range", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");
    await seedOnboarding(service, BOB, "UTC");

    setNow(new Date("2026-01-15T10:10:00.000Z"));
    const first = await startDeckAndLock(service);
    setNow(new Date("2026-01-15T10:20:00.000Z"));
    await service.rejectIdea(ALICE.id, { commitmentId: first.commitment.id });

    setNow(new Date("2026-01-16T10:10:00.000Z"));
    const second = await startDeckAndLock(service);

    await expect(
      repo.listCommitments(ALICE.id, {
        fromLocalDay: "2026-01-16",
        toLocalDay: "2026-01-16",
      }),
    ).resolves.toMatchObject([{ id: second.commitment.id, localDay: "2026-01-16" }]);
    await expect(
      repo.listCommitments(BOB.id, {
        fromLocalDay: "2026-01-15",
        toLocalDay: "2026-01-16",
      }),
    ).resolves.toEqual([]);

    await expect(
      repo.listRejectionEvents(ALICE.id, {
        fromLocalDay: "2026-01-15",
        toLocalDay: "2026-01-15",
      }),
    ).resolves.toMatchObject([
      { commitmentId: first.commitment.id, createdAt: "2026-01-15T10:20:00.000Z" },
    ]);
    await expect(
      repo.listRejectionEvents(ALICE.id, {
        fromLocalDay: "2026-01-16",
        toLocalDay: "2026-01-16",
      }),
    ).resolves.toEqual([]);
    await expect(repo.listRejectionEvents(BOB.id)).resolves.toEqual([]);

    setNow(new Date("2026-01-16T11:00:00.000Z"));
    const skipped = await service.skipDay(ALICE.id, {
      timezone: "UTC",
      commitmentId: second.commitment.id,
    });
    await expect(
      repo.listDayOutcomes(ALICE.id, {
        fromLocalDay: "2026-01-16",
        toLocalDay: "2026-01-16",
      }),
    ).resolves.toMatchObject([
      { id: skipped.dayOutcome?.id, localDay: "2026-01-16" },
    ]);
    await expect(repo.listDayOutcomes(BOB.id)).resolves.toEqual([]);
  });
});
