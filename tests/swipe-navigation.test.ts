import { describe, expect, it } from "vitest";

import { NotFoundError, ValidationError } from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type {
  ContentDirectionDraft,
  Deck,
  IdeaCard,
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

function createTestService() {
  const repo = new MemoryRepository();
  let idCounter = 0;
  const provider = new FakeContentProvider();
  const service = createSonderService({
    repo,
    provider,
    clock: () => NOW,
    ids: () => `fixed-id-${++idCounter}`,
    retry: { sleep: async () => {} },
  });
  return { repo, service, provider };
}

async function seedOnboarding(
  service: ReturnType<typeof createTestService>["service"],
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
  const directions = await service.approveDirections(creator.id, PROPOSED);
  await service.completeOnboarding(creator.id, {
    quota: 4,
    timezone: "UTC",
  });
  return directions;
}

describe("Swipe Navigation and Deck resume", () => {
  it("persists the last-viewed card position and resumes there on reload", async () => {
    const { service } = createTestService();
    await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const deck = started.deck as Deck;
    const cardsBefore = started.cards;

    const updated = await service.updateLastViewedIndex(ALICE.id, deck.id, 5);
    expect(updated).toMatchObject({
      id: deck.id,
      creatorId: ALICE.id,
      lastViewedIndex: 5,
    });

    const resumed = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(resumed.deck?.lastViewedIndex).toBe(5);
    expect(resumed.cards.map((card) => card.position)).toEqual(
      Array.from({ length: 20 }, (_, index) => index),
    );
    expect(resumed.cards).toEqual(cardsBefore);
  });

  it("returns cards ordered by position from getDeckState", async () => {
    const { repo, service } = createTestService();
    const directions = await seedOnboarding(service);
    const deck: Deck = {
      id: "ordered-deck",
      creatorId: ALICE.id,
      localDay: "2026-01-15",
      timezone: "UTC",
      lastViewedIndex: 1,
      generatedAt: NOW.toISOString(),
      expiresAt: "2026-01-16T00:00:00.000Z",
    };
    const makeCard = (position: number): IdeaCard => ({
      id: `card-${position}`,
      deckId: deck.id,
      creatorId: ALICE.id,
      directionId: directions[position % directions.length].id,
      directionName: directions[position % directions.length].name,
      hook: `Hook ${position}`,
      angle: `Angle ${position}`,
      format: "Carousel",
      platform: "Instagram",
      position,
      embedding: null,
      state: "available",
      isFresh: false,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    await repo.insertDeckWithCards(deck, [
      makeCard(2),
      makeCard(0),
      makeCard(1),
    ]);

    const state = await service.getDeckState(ALICE.id, { timezone: "UTC" });

    expect(state.deck?.lastViewedIndex).toBe(1);
    expect(state.cards.map((card) => card.position)).toEqual([0, 1, 2]);
    expect(state.cards.map((card) => card.hook)).toEqual([
      "Hook 0",
      "Hook 1",
      "Hook 2",
    ]);
  });

  it("clamps the last-viewed index to 0..cards.length-1", async () => {
    const { service } = createTestService();
    await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const deck = started.deck as Deck;

    const below = await service.updateLastViewedIndex(ALICE.id, deck.id, -4);
    expect(below.lastViewedIndex).toBe(0);

    const above = await service.updateLastViewedIndex(ALICE.id, deck.id, 999);
    expect(above.lastViewedIndex).toBe(19);

    await expect(
      service.updateLastViewedIndex(
        ALICE.id,
        deck.id,
        Number.NaN,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const stillAbove = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(stillAbove.deck?.lastViewedIndex).toBe(19);
  });

  it("rejects updates for unknown Decks or another Creator's Deck", async () => {
    const { service } = createTestService();
    await seedOnboarding(service, ALICE);
    await seedOnboarding(service, BOB);
    const aliceStarted = await service.startDeck(ALICE.id, {
      timezone: "UTC",
    });
    const aliceDeck = aliceStarted.deck as Deck;
    await service.updateLastViewedIndex(ALICE.id, aliceDeck.id, 3);

    await expect(
      service.updateLastViewedIndex(BOB.id, aliceDeck.id, 7),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.updateLastViewedIndex(ALICE.id, "missing-deck", 2),
    ).rejects.toBeInstanceOf(NotFoundError);

    const aliceState = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(aliceState.deck?.lastViewedIndex).toBe(3);
  });

  it("records no day outcome, Commitment, Rejection, or card judgment on Swipe Navigation", async () => {
    const { repo, service, provider } = createTestService();
    await seedOnboarding(service);
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const deck = started.deck as Deck;
    const cardsBefore = started.cards;

    await service.updateLastViewedIndex(ALICE.id, deck.id, 1);
    await service.updateLastViewedIndex(ALICE.id, deck.id, 2);
    await service.updateLastViewedIndex(ALICE.id, deck.id, 1);

    const state = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(state.deck?.lastViewedIndex).toBe(1);
    expect(state.commitment).toBeNull();
    expect(state.dayOutcome).toBeNull();
    expect(state.cards).toEqual(cardsBefore);
    for (const card of state.cards) {
      expect(card.state).toBe("available");
      expect(card.isFresh).toBe(false);
    }
    expect(provider.deckCalls).toHaveLength(1);

    // Every card remains in the Deck and reusable for the rest of the day.
    expect(await repo.listIdeaCards(ALICE.id, deck.id)).toEqual(cardsBefore);
    const again = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(again.cards).toEqual(cardsBefore);
    expect(again.cards.every((card) => card.state === "available")).toBe(true);
  });
});
