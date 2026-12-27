import { describe, expect, it } from "vitest";

import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type {
  Commitment,
  ContentDirection,
  ContentDirectionDraft,
  IdeaCard,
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
): Promise<ContentDirection[]> {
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
  await service.completeOnboarding(creator.id, {
    quota: 4,
    timezone,
  });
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
  return { started, card, locked, timezone };
}

describe("Lock a Content Idea and snapshot the Commitment", () => {
  it("computes the Deadline as next local midnight in UTC, snapshots the idea and direction, and locks the card", async () => {
    const now = new Date("2026-01-15T10:00:00.000Z");
    const { repo, service } = createTestService(now);
    await seedOnboarding(service);

    const before = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(before.commitment).toBeNull();
    expect(before.canLock).toBe(true);
    expect(before.lockDisabledReason).toBeNull();
    await expect(service.getActiveCommitment(ALICE.id)).resolves.toBeNull();

    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const deck = started.deck!;
    const card = started.cards[0];

    const state = await service.lockIdea(ALICE.id, {
      deckId: deck.id,
      cardId: card.id,
      timezone: "UTC",
    });

    expect(state.commitment).toMatchObject({
      creatorId: ALICE.id,
      deckId: deck.id,
      localDay: "2026-01-15",
      ideaCardId: card.id,
      directionId: card.directionId,
      ideaSnapshot: {
        directionName: card.directionName,
        hook: card.hook,
        angle: card.angle,
        format: card.format,
        platform: card.platform,
      },
      directionSnapshot: {
        id: card.directionId,
        name: card.directionName,
      },
      lockedAt: now.toISOString(),
      deadlineAt: "2026-01-16T00:00:00.000Z",
      status: "active",
      resolvedAt: null,
      publishNoteOrLink: null,
      threeHourReminderSentAt: null,
    });
    expect(state.commitment?.id).toBeTruthy();
    expect(state.commitment?.createdAt).toBe(now.toISOString());
    expect(state.commitment?.updatedAt).toBe(now.toISOString());

    // The locked card changes state; every other card stays available.
    expect(state.cards.find((item) => item.id === card.id)?.state).toBe(
      "locked",
    );
    expect(
      state.cards
        .filter((item) => item.id !== card.id)
        .every((item) => item.state === "available"),
    ).toBe(true);

    // The Commitment is persisted and returned with Today + Deck state.
    expect(state.deck?.id).toBe(deck.id);
    expect(state.cards).toHaveLength(20);
    expect(state.dayOutcome).toBeNull();
    expect(state.canLock).toBe(false);
    expect(state.lockDisabledReason).toBeTruthy();
    await expect(
      repo.getCommitmentForLocalDay(ALICE.id, "2026-01-15"),
    ).resolves.toEqual(state.commitment);
    await expect(repo.listIdeaCards(ALICE.id, deck.id)).resolves.toEqual(
      state.cards,
    );

    const active = await service.getActiveCommitment(ALICE.id);
    expect(active).toEqual(state.commitment);

    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.commitment).toEqual(state.commitment);
    expect(today.canLock).toBe(false);
    expect(today.lockDisabledReason).toBeTruthy();
  });

  it.each([
    {
      name: "America/Los_Angeles (standard time)",
      now: "2026-01-15T10:00:00.000Z",
      timezone: "America/Los_Angeles",
      localDay: "2026-01-15",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    },
    {
      name: "Asia/Kolkata (half-hour offset)",
      now: "2026-01-15T20:00:00.000Z",
      timezone: "Asia/Kolkata",
      localDay: "2026-01-16",
      deadlineAt: "2026-01-16T18:30:00.000Z",
    },
    {
      name: "America/New_York (after spring forward)",
      now: "2026-03-08T12:00:00.000Z",
      timezone: "America/New_York",
      localDay: "2026-03-08",
      deadlineAt: "2026-03-09T04:00:00.000Z",
    },
    {
      name: "Europe/London (spring forward before local midnight)",
      now: "2026-03-29T00:30:00.000Z",
      timezone: "Europe/London",
      localDay: "2026-03-29",
      deadlineAt: "2026-03-29T23:00:00.000Z",
    },
  ])(
    "sets the Deadline at next local midnight for $name",
    async ({ now, timezone, localDay, deadlineAt }) => {
      const { service, setNow } = createTestService(new Date(now));
      await seedOnboarding(service, ALICE, timezone);
      const started = await service.startDeck(ALICE.id, { timezone });
      const card = started.cards[0];

      const state = await service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: card.id,
        timezone,
      });

      expect(state.localDay).toBe(localDay);
      expect(state.commitment?.localDay).toBe(localDay);
      expect(state.commitment?.lockedAt).toBe(now);
      expect(state.commitment?.deadlineAt).toBe(deadlineAt);

      // A later clock read does not recompute the stored Deadline.
      setNow(new Date(new Date(now).getTime() + 60 * 60 * 1000));
      const active = await service.getActiveCommitment(ALICE.id);
      expect(active?.deadlineAt).toBe(deadlineAt);
      expect(active?.lockedAt).toBe(now);
    },
  );

  it("allows at most one Commitment per Creator per Local Day, even after it is closed", async () => {
    const { repo, service, setNow } = createTestService();
    await seedOnboarding(service);
    const { started, locked } = await startDeckAndLock(service);
    const firstCommitment = locked.commitment as Commitment;
    const otherCard = started.cards[1];

    // Locking another idea while active is a conflict and mutates nothing.
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: otherCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    const afterActiveConflict = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterActiveConflict.cards.find((c) => c.id === otherCard.id)?.state).toBe(
      "available",
    );
    expect(
      await repo.listCommitments(ALICE.id, { status: "active" }),
    ).toHaveLength(1);

    // Even once the Commitment is resolved/closed, the day stays at one total.
    setNow(new Date("2026-01-15T12:00:00.000Z"));
    const closed: Commitment = {
      ...firstCommitment,
      status: "published",
      resolvedAt: "2026-01-15T12:00:00.000Z",
      publishNoteOrLink: "https://example.com/post",
      updatedAt: "2026-01-15T12:00:00.000Z",
    };
    await repo.updateCommitment(closed);

    await expect(
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: otherCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.commitment).toMatchObject({
      id: firstCommitment.id,
      status: "published",
      resolvedAt: "2026-01-15T12:00:00.000Z",
    });
    expect(today.canLock).toBe(false);
    expect(today.lockDisabledReason).toBeTruthy();
    expect(today.cards.find((c) => c.id === otherCard.id)?.state).toBe(
      "available",
    );
    expect(await repo.listCommitments(ALICE.id)).toHaveLength(1);
    await expect(service.getActiveCommitment(ALICE.id)).resolves.toBeNull();
  });

  it("rejects locking when the Creator is not onboarded", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    await expect(
      service.lockIdea(ALICE.id, {
        deckId: "some-deck",
        cardId: "some-card",
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("validates ids, timezone, ownership, card membership, and expired Decks", async () => {
    const { repo, service, setNow } = createTestService();
    await seedOnboarding(service, ALICE);
    await seedOnboarding(service, BOB);
    const aliceStarted = await service.startDeck(ALICE.id, {
      timezone: "UTC",
    });
    const aliceDeck = aliceStarted.deck!;
    const aliceCard = aliceStarted.cards[0];
    const bobStarted = await service.startDeck(BOB.id, { timezone: "UTC" });
    const bobDeck = bobStarted.deck!;
    const bobCard = bobStarted.cards[0];

    await expect(
      service.lockIdea(ALICE.id, {
        deckId: "",
        cardId: aliceCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: aliceDeck.id,
        cardId: "",
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: aliceDeck.id,
        cardId: aliceCard.id,
        timezone: "Mars/Olympus_Mons",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Another Creator's Deck.
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: bobDeck.id,
        cardId: bobCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    // A card from a different Deck (even owned by the same Creator).
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: aliceDeck.id,
        cardId: bobCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: "missing-deck",
        cardId: aliceCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    // A card that is no longer available cannot be locked.
    const unavailable: IdeaCard = {
      ...aliceCard,
      state: "rejected",
      updatedAt: "2026-01-15T10:00:00.000Z",
    };
    await repo.updateIdeaCard(unavailable);
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: aliceDeck.id,
        cardId: aliceCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(
      (await repo.listIdeaCards(ALICE.id, aliceDeck.id)).find(
        (card) => card.id === aliceCard.id,
      )?.state,
    ).toBe("rejected");
    expect(await repo.listCommitments(ALICE.id)).toHaveLength(0);
    await repo.updateIdeaCard(aliceCard);

    // Once the Deck expires (after local midnight), Locking is rejected.
    setNow(new Date("2026-01-16T00:00:01.000Z"));
    await expect(
      service.lockIdea(ALICE.id, {
        deckId: aliceDeck.id,
        cardId: aliceCard.id,
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(await repo.listCommitments(ALICE.id)).toHaveLength(0);
    expect(
      (await repo.listIdeaCards(ALICE.id, aliceDeck.id)).find(
        (card) => card.id === aliceCard.id,
      )?.state,
    ).toBe("available");
  });

  it("keeps an active Deadline fixed across travel while future Locks use the device-reported timezone", async () => {
    // 20:00Z Jan 15 is 12:00 in Los Angeles and 05:00 Jan 16 in Tokyo.
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-15T20:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "America/Los_Angeles");

    const laStarted = await service.startDeck(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    const laCard = laStarted.cards[0];
    const laLocked = await service.lockIdea(ALICE.id, {
      deckId: laStarted.deck!.id,
      cardId: laCard.id,
      timezone: "America/Los_Angeles",
    });
    expect(laLocked.commitment).toMatchObject({
      localDay: "2026-01-15",
      lockedAt: "2026-01-15T20:00:00.000Z",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    });

    // Travel forward to Tokyo while the first Deadline is still in the future.
    setNow(new Date("2026-01-16T05:00:00.000Z"));
    await service.reportTimezone(ALICE.id, "Asia/Tokyo");

    const activeAfterTravel = await service.getActiveCommitment(ALICE.id);
    expect(activeAfterTravel?.deadlineAt).toBe("2026-01-16T08:00:00.000Z");
    expect(
      (await repo.getCommitmentForLocalDay(ALICE.id, "2026-01-15"))
        ?.deadlineAt,
    ).toBe("2026-01-16T08:00:00.000Z");

    // A future Deck + Lock uses the new device timezone (Tokyo local day
    // Jan 16, deadline Jan 17 00:00 JST).
    const tokyoStarted = await service.startDeck(ALICE.id, {
      timezone: "Asia/Tokyo",
    });
    expect(tokyoStarted.localDay).toBe("2026-01-16");
    const tokyoCard = tokyoStarted.cards[0];
    const tokyoLocked = await service.lockIdea(ALICE.id, {
      deckId: tokyoStarted.deck!.id,
      cardId: tokyoCard.id,
      timezone: "Asia/Tokyo",
    });
    expect(tokyoLocked.commitment).toMatchObject({
      localDay: "2026-01-16",
      lockedAt: "2026-01-16T05:00:00.000Z",
      deadlineAt: "2026-01-16T15:00:00.000Z",
    });

    // The earlier Commitment's absolute Deadline never moved.
    const original = await repo.getCommitmentForLocalDay(
      ALICE.id,
      "2026-01-15",
    );
    expect(original?.deadlineAt).toBe("2026-01-16T08:00:00.000Z");
    expect(original?.lockedAt).toBe("2026-01-15T20:00:00.000Z");
    const all = await repo.listCommitments(ALICE.id);
    expect(all).toHaveLength(2);
    expect(all.map((commitment) => commitment.deadlineAt).sort()).toEqual([
      "2026-01-16T08:00:00.000Z",
      "2026-01-16T15:00:00.000Z",
    ]);
  });

  it("allows westward travel Actions using the device Local Day before timezone sync", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-16T05:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "Asia/Tokyo");

    // Device reports Los Angeles while the stored profile timezone is still Tokyo.
    const started = await service.startDeck(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(started.localDay).toBe("2026-01-15");
    const card = started.cards[0];
    const locked = await service.lockIdea(ALICE.id, {
      deckId: started.deck!.id,
      cardId: card.id,
      timezone: "America/Los_Angeles",
    });
    expect(locked.commitment).toMatchObject({
      localDay: "2026-01-15",
      lockedAt: "2026-01-16T05:00:00.000Z",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    });
    expect((await service.getProfile(ALICE.id))?.timezone).toBe("Asia/Tokyo");

    setNow(new Date("2026-01-16T06:00:00.000Z"));
    const skipped = await service.skipDay(ALICE.id, {
      timezone: "America/Los_Angeles",
      commitmentId: locked.commitment!.id,
    });
    expect(skipped.dayOutcome).toMatchObject({
      localDay: "2026-01-15",
      outcome: "skipped",
      commitmentId: locked.commitment!.id,
    });
    expect(
      (await repo.getCommitment(ALICE.id, locked.commitment!.id))?.deadlineAt,
    ).toBe("2026-01-16T08:00:00.000Z");
  });

  it("preserves a Deck and active Commitment with a future Deadline when a same-day Deck expired", async () => {
    const { service, repo, provider, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "Asia/Tokyo");
    const started = await service.startDeck(ALICE.id, {
      timezone: "Asia/Tokyo",
    });
    expect(started.deck?.expiresAt).toBe("2026-01-15T15:00:00.000Z");
    const card = started.cards[0];
    // Locking with Los Angeles uses the same Local Day string but a later
    // absolute Deadline than the Deck expiry.
    const locked = await service.lockIdea(ALICE.id, {
      deckId: started.deck!.id,
      cardId: card.id,
      timezone: "America/Los_Angeles",
    });
    const commitment = locked.commitment!;
    expect(commitment).toMatchObject({
      localDay: "2026-01-15",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    });

    // The Deck has now expired, but the Commitment Deadline is still in the future.
    setNow(new Date("2026-01-15T16:00:00.000Z"));
    const after = await service.startDeck(ALICE.id, {
      timezone: "America/Los_Angeles",
    });

    expect(provider.deckCalls).toHaveLength(1);
    expect(after.deck?.id).toBe(started.deck!.id);
    expect(after.commitment).toMatchObject({
      id: commitment.id,
      status: "active",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    });
    expect(
      await repo.getCommitmentForLocalDay(ALICE.id, "2026-01-15"),
    ).toMatchObject({
      id: commitment.id,
      status: "active",
      deadlineAt: "2026-01-16T08:00:00.000Z",
    });
  });

  it("keeps Commitment and Day Outcome one-per-day under concurrent Lock and Skip", async () => {
    const { service, repo } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const card = started.cards[0];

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
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: card.id,
        timezone: "UTC",
      }),
      service.skipDay(ALICE.id, { timezone: "UTC" }),
    ]);
    repo.getDayOutcomeForLocalDay = originalOutcome;

    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const commitment = await repo.getCommitmentForLocalDay(
      ALICE.id,
      "2026-01-15",
    );
    const outcome = await repo.getDayOutcomeForLocalDay(
      ALICE.id,
      "2026-01-15",
    );
    const cardAfter = (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
      (item) => item.id === card.id,
    );
    expect(Boolean(commitment) !== Boolean(outcome)).toBe(true);
    if (outcome) {
      expect(outcome).toMatchObject({
        localDay: "2026-01-15",
        outcome: "skipped",
        commitmentId: null,
      });
      expect(commitment).toBeNull();
      expect(cardAfter?.state).toBe("available");
    } else {
      expect(commitment).toMatchObject({
        ideaCardId: card.id,
        status: "active",
      });
      expect(cardAfter?.state).toBe("locked");
    }
  });

  it("does not modify any persisted state when validation fails", async () => {
    const { repo, service } = createTestService();
    await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const cardsBefore = await repo.listIdeaCards(ALICE.id, started.deck!.id);

    await expect(
      service.lockIdea(ALICE.id, {
        deckId: started.deck!.id,
        cardId: "missing-card",
        timezone: "UTC",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(await repo.listCommitments(ALICE.id)).toEqual([]);
    expect(await repo.listIdeaCards(ALICE.id, started.deck!.id)).toEqual(
      cardsBefore,
    );
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.commitment).toBeNull();
    expect(today.canLock).toBe(true);
  });
});
