import { describe, expect, it } from "vitest";

import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import {
  DeterministicContentProvider,
  type GenerateDeckInput,
} from "@/lib/sonder/providers";
import {
  createSonderService,
  type RetryOptions,
} from "@/lib/sonder/service";
import {
  FORMATS,
  MAX_DECK_CARDS,
  PLATFORM_FORMATS,
  type ContentDirectionDraft,
  type Deck,
  type GeneratedIdeaCard,
  type IdeaCard,
  type Platform,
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
  {
    name: "Audience Questions",
    description: "Direct answers to the questions the audience is already asking.",
  },
];

function createTestService(
  options: {
    provider?: FakeContentProvider;
    retry?: RetryOptions;
    now?: Date;
  } = {},
) {
  const repo = new MemoryRepository();
  let idCounter = 0;
  const provider = options.provider ?? new FakeContentProvider();
  let currentNow = options.now ?? NOW;
  const service = createSonderService({
    repo,
    provider,
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
    retry: options.retry,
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

async function seedOnboardingAnswers(
  service: ReturnType<typeof createTestService>["service"],
  overrides: {
    creator?: typeof ALICE | typeof BOB;
    answers?: Partial<{
      q1: string;
      q2: string;
      q3: string;
      q4: string;
      platforms: Platform[];
      otherPlatform: string;
      goal: "audience" | "authority" | "educate" | "entertain" | "community" | "customers" | "";
      notes: string;
    }>;
    language?: "match_answers" | "English" | "Spanish" | "French" | "German" | "Portuguese" | "Italian" | "Japanese" | "Hindi" | "Arabic" | "Chinese (Simplified)";
    directions?: ContentDirectionDraft[];
    timezone?: string;
  } = {},
) {
  const creator = overrides.creator ?? ALICE;
  await service.ensureProfile(creator);
  await service.updateAnswers(creator.id, {
    language: overrides.language ?? "match_answers",
    answers: {
      q1: "I help solo creators publish consistently without burning out.",
      q2: "Independent creators who want a calmer publishing routine.",
      q3: "Practical ideas and repeatable weekly systems they can use right away.",
      q4: "I have built content routines for my own studio for six years.",
      platforms: ["Instagram", "Newsletter"],
      otherPlatform: " Substack ",
      goal: "educate",
      notes: "Prefer practical, specific ideas.",
      ...overrides.answers,
    },
  });
  const directions = await service.approveDirections(
    creator.id,
    overrides.directions ?? PROPOSED.slice(0, 3),
  );
  await service.completeOnboarding(creator.id, {
    quota: 4,
    timezone: overrides.timezone ?? "UTC",
  });
  return directions;
}

function assertValidDeckCards(
  cards: IdeaCard[],
  deck: Deck,
  directions: Array<{ id: string; name: string }>,
  selectedPlatforms: string[],
) {
  expect(cards).toHaveLength(MAX_DECK_CARDS);
  expect(cards.map((card) => card.position)).toEqual(
    Array.from({ length: MAX_DECK_CARDS }, (_, index) => index),
  );
  const activeIds = new Set(directions.map((direction) => direction.id));
  const directionNames = new Map(
    directions.map((direction) => [direction.id, direction.name]),
  );
  for (const card of cards) {
    expect(card.deckId).toBe(deck.id);
    expect(card.creatorId).toBe(deck.creatorId);
    expect(card.state).toBe("available");
    expect(card.isFresh).toBe(false);
    expect(card.embedding).toHaveLength(768);
    expect(card.embedding?.every((value) => Number.isFinite(value))).toBe(
      true,
    );
    expect(activeIds.has(card.directionId)).toBe(true);
    expect(card.directionName).toBe(directionNames.get(card.directionId));
    expect(card.hook.trim().length).toBeGreaterThan(0);
    expect(card.angle.trim().length).toBeGreaterThan(0);
    expect(selectedPlatforms).toContain(card.platform);
    expect(PLATFORM_FORMATS[card.platform as Platform] ?? FORMATS).toContain(
      card.format,
    );
    expect(FORMATS).toContain(card.format);
    expect(card).not.toHaveProperty("script");
  }
}

function platformCounts(cards: IdeaCard[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const card of cards) {
    counts.set(card.platform, (counts.get(card.platform) ?? 0) + 1);
  }
  return counts;
}

describe("Start today's Deck on demand", () => {
  it("generates a cached Deck of 20 balanced, round-robin Content Ideas for the Local Day", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({ provider });
    const directions = await seedOnboardingAnswers(service);

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(1);
    expect(provider.deckCalls[0]).toMatchObject({
      language: "English",
      platforms: ["Instagram", "Newsletter", "Substack"],
      goal: "educate",
      targetCount: MAX_DECK_CARDS,
    });
    expect(
      provider.deckCalls[0].directions.map((direction) => ({
        id: direction.id,
        name: direction.name,
      })),
    ).toEqual(
      directions.map((direction) => ({
        id: direction.id,
        name: direction.name,
      })),
    );
    expect(provider.deckCalls[0].answers.q1).toContain(
      "I help solo creators publish consistently",
    );

    expect(state.localDay).toBe("2026-01-15");
    expect(state.timezone).toBe("UTC");
    expect(state.now).toBe(NOW.toISOString());
    expect(state.deck).toMatchObject({
      creatorId: ALICE.id,
      localDay: "2026-01-15",
      timezone: "UTC",
      lastViewedIndex: 0,
      generatedAt: NOW.toISOString(),
      expiresAt: "2026-01-16T00:00:00.000Z",
    });
    expect(state.cards).toHaveLength(20);
    expect(state.commitment).toBeNull();
    expect(state.dayOutcome).toBeNull();
    expect(state.profile.id).toBe(ALICE.id);
    expect(state.directions).toEqual(directions);

    assertValidDeckCards(
      state.cards,
      state.deck as Deck,
      directions,
      ["Instagram", "Newsletter", "Substack"],
    );

    // 20 cards split evenly across 3 Content Directions: 7, 7, 6.
    const directionCounts = new Map<string, number>();
    for (const card of state.cards) {
      directionCounts.set(
        card.directionId,
        (directionCounts.get(card.directionId) ?? 0) + 1,
      );
    }
    expect(
      directions.map((direction) => directionCounts.get(direction.id)),
    ).toEqual([7, 7, 6]);

    // Interleaved round-robin by Content Direction.
    const order = directions.map((direction) => direction.id);
    const expectedOrder = Array.from(
      { length: MAX_DECK_CARDS },
      (_, index) => order[index % order.length],
    );
    expect(state.cards.map((card) => card.directionId)).toEqual(expectedOrder);

    // Platforms spread evenly across the selected list (7, 7, 6 for 20/3).
    const counts = platformCounts(state.cards);
    expect(counts.get("Instagram")).toBe(7);
    expect(counts.get("Newsletter")).toBe(7);
    expect(counts.get("Substack")).toBe(6);
  });

  it("reuses today's cached Deck on repeated Start without calling the provider again", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);

    const first = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const second = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(1);
    expect(second.deck).toEqual(first.deck);
    expect(second.cards).toEqual(first.cards);
    expect(today.deck).toEqual(first.deck);
    expect(today.cards).toEqual(first.cards);
    expect(today.commitment).toBeNull();
    expect(today.dayOutcome).toBeNull();
  });

  it("isolates Decks between Creators and lets both generate for the same Local Day", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({ provider });
    const aliceDirections = await seedOnboardingAnswers(service);
    const bobDirections = await seedOnboardingAnswers(service, {
      creator: BOB,
      answers: {
        q1: "I teach ceramicists how to price their work.",
        q2: "Independent studio potters.",
        q3: "Pricing scripts they can reuse.",
        q4: "Ten years running a profitable studio.",
        platforms: ["Instagram", "YouTube"],
        otherPlatform: "Substack",
        goal: "customers",
      },
    });

    const alice = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const bob = await service.startDeck(BOB.id, { timezone: "UTC" });
    const aliceAgain = await service.startDeck(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(2);
    expect(bob.deck?.id).not.toBe(alice.deck?.id);
    expect(alice.deck?.creatorId).toBe(ALICE.id);
    expect(bob.deck?.creatorId).toBe(BOB.id);
    expect(aliceAgain.deck?.id).toBe(alice.deck?.id);
    expect(alice.cards.every((card) => card.creatorId === ALICE.id)).toBe(true);
    expect(bob.cards.every((card) => card.creatorId === BOB.id)).toBe(true);
    assertValidDeckCards(
      alice.cards,
      alice.deck as Deck,
      aliceDirections,
      ["Instagram", "Newsletter", "Substack"],
    );
    assertValidDeckCards(
      bob.cards,
      bob.deck as Deck,
      bobDirections,
      ["Instagram", "YouTube", "Substack"],
    );
  });

  it("scopes the Local Day and expiry to the device-reported timezone", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({
      provider,
      now: new Date("2026-01-15T03:00:00.000Z"),
    });
    await seedOnboardingAnswers(service, { timezone: "UTC" });

    const state = await service.startDeck(ALICE.id, {
      timezone: "America/Los_Angeles",
    });

    expect(state.localDay).toBe("2026-01-14");
    expect(state.timezone).toBe("America/Los_Angeles");
    expect(state.deck?.localDay).toBe("2026-01-14");
    expect(state.deck?.timezone).toBe("America/Los_Angeles");
    expect(state.deck?.expiresAt).toBe("2026-01-15T08:00:00.000Z");
  });

  it("does not reuse an expired cached Deck and generates a fresh one on the next Local Day", async () => {
    const provider = new FakeContentProvider();
    const { service, setNow } = createTestService({
      provider,
      now: new Date("2026-01-15T23:59:00.000Z"),
    });
    await seedOnboardingAnswers(service);

    const first = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(first.deck?.expiresAt).toBe("2026-01-16T00:00:00.000Z");

    setNow(new Date("2026-01-16T00:00:01.000Z"));
    const expiredState = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(expiredState.localDay).toBe("2026-01-16");
    expect(expiredState.deck).toBeNull();
    expect(expiredState.cards).toEqual([]);

    const next = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls).toHaveLength(2);
    expect(next.localDay).toBe("2026-01-16");
    expect(next.deck?.id).not.toBe(first.deck?.id);
    expect(next.deck?.expiresAt).toBe("2026-01-17T00:00:00.000Z");
    expect(next.cards).toHaveLength(20);
  });

  it("does not reuse a Deck whose expiresAt has passed even within the same localDay string", async () => {
    const provider = new FakeContentProvider();
    const { service, repo, setNow } = createTestService({ provider });
    const directions = await seedOnboardingAnswers(service);

    const expiredDeck: Deck = {
      id: "expired-deck",
      creatorId: ALICE.id,
      localDay: "2026-01-15",
      timezone: "UTC",
      lastViewedIndex: 0,
      generatedAt: "2026-01-14T10:00:00.000Z",
      expiresAt: "2026-01-15T09:00:00.000Z",
    };
    const expiredCard: IdeaCard = {
      id: "expired-card",
      deckId: expiredDeck.id,
      creatorId: ALICE.id,
      directionId: directions[0].id,
      directionName: directions[0].name,
      hook: "Old hook",
      angle: "Old angle",
      format: "Carousel",
      platform: "Instagram",
      position: 0,
      embedding: null,
      state: "available",
      isFresh: false,
      createdAt: "2026-01-14T10:00:00.000Z",
      updatedAt: "2026-01-14T10:00:00.000Z",
    };
    await repo.insertDeckWithCards(expiredDeck, [expiredCard]);

    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.deck).toBeNull();
    expect(today.cards).toEqual([]);

    setNow(new Date("2026-01-15T10:00:00.000Z"));
    const fresh = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls).toHaveLength(1);
    expect(fresh.deck?.id).not.toBe(expiredDeck.id);
    expect(fresh.cards).toHaveLength(20);
  });

  it("returns an empty Today state before Start without calling the provider", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({ provider });
    const directions = await seedOnboardingAnswers(service);

    const state = await service.getTodayState(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(0);
    expect(state.deck).toBeNull();
    expect(state.cards).toEqual([]);
    expect(state.localDay).toBe("2026-01-15");
    expect(state.timezone).toBe("UTC");
    expect(state.directions).toEqual(directions);
    expect(state.commitment).toBeNull();
    expect(state.dayOutcome).toBeNull();

    await expect(
      service.getDeckState(ALICE.id, { timezone: "UTC" }),
    ).resolves.toEqual(state);
  });
});

describe("Deck generation validation, retry, and failure handling", () => {
  it("normalizes provider output into balanced directions, spread platforms, and allowed formats", async () => {
    const provider = new FakeContentProvider({
      deckResponses: [(input) => buildScrambledCards(input.directions)],
    });
    const { service } = createTestService({ provider });
    const directions = await seedOnboardingAnswers(service);
    // The provider returns 20 cards scrambled, with id-only directions,
    // unknown platforms, and formats unsupported by their platform.

    const state = await service.startDeck(ALICE.id, {
      timezone: "UTC",
    });

    assertValidDeckCards(
      state.cards,
      state.deck as Deck,
      directions,
      ["Instagram", "Newsletter", "Substack"],
    );
    const directionCounts = new Map<string, number>();
    for (const card of state.cards) {
      directionCounts.set(
        card.directionId,
        (directionCounts.get(card.directionId) ?? 0) + 1,
      );
    }
    expect(
      directions.map((direction) => directionCounts.get(direction.id)),
    ).toEqual([7, 7, 6]);
    const counts = platformCounts(state.cards);
    expect([...counts.keys()].sort()).toEqual(
      ["Instagram", "Newsletter", "Substack"].sort(),
    );
    expect(new Set(counts.values())).toEqual(new Set([7, 6]));
  });

  it("retries malformed provider output with backoff until a valid Deck is returned", async () => {
    const delays: number[] = [];
    const probe = createTestService();
    const directions = await seedOnboardingAnswers(probe.service);
    const complete = buildRoundRobinCards(directions, 20);
    const wrongDirection: GeneratedIdeaCard[] = complete.map((card, index) =>
      index === 0
        ? { ...card, directionName: "Not an active direction" }
        : card,
    );
    const provider = new FakeContentProvider({
      deckResponses: [wrongDirection, complete],
    });
    const { service } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboardingAnswers(service);

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(2);
    expect(delays).toEqual([250]);
    expect(state.cards).toHaveLength(20);
  });

  it("accepts and persists a valid short Deck within the 1 to 20 card schema", async () => {
    const probe = createTestService();
    const directions = await seedOnboardingAnswers(probe.service);
    const shortDeck = buildRoundRobinCards(directions, 5);
    const provider = new FakeContentProvider({
      deckResponses: [shortDeck],
    });
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(1);
    expect(state.cards).toHaveLength(5);
    expect(state.cards.map((card) => card.position)).toEqual([0, 1, 2, 3, 4]);
    const directionCounts = new Map<string, number>();
    for (const card of state.cards) {
      directionCounts.set(
        card.directionId,
        (directionCounts.get(card.directionId) ?? 0) + 1,
      );
    }
    expect(
      directions.map((direction) => directionCounts.get(direction.id)),
    ).toEqual([2, 2, 1]);
  });

  it("treats an empty provider Deck as transient and retries before failing", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      deckResponses: [[], []],
    });
    const { service } = createTestService({
      provider,
      retry: {
        maxAttempts: 2,
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboardingAnswers(service);

    await expect(
      service.startDeck(ALICE.id, { timezone: "UTC" }),
    ).rejects.toBeInstanceOf(GenerationError);
    expect(provider.deckCalls).toHaveLength(2);
    expect(delays).toEqual([250]);
  });

  it("retries transient provider errors with exponential backoff", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      deckResponses: [
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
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
    await seedOnboardingAnswers(service);

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
    expect(state.cards).toHaveLength(20);
  });

  it("persists no partial Deck when Start generation fails persistently", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      deckResponses: [
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
      ],
    });
    const { service, repo } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboardingAnswers(service);

    const failure = service.startDeck(ALICE.id, { timezone: "UTC" });

    await expect(failure).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message:
        "Sonder couldn't generate today's Deck right now. Please try again.",
    });
    await expect(failure).rejects.not.toBeInstanceOf(
      TransientGenerationError,
    );
    expect(provider.deckCalls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
    expect(await repo.getDeckForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    const today = await service.getTodayState(ALICE.id, { timezone: "UTC" });
    expect(today.deck).toBeNull();
    expect(today.cards).toEqual([]);
  });

  it("surfaces quota exhaustion once with a clear unavailable error and no persisted Deck", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      deckResponses: [
        new QuotaExhaustedError(
          "Sonder's content generation quota is exhausted. Try again after the quota resets or configure a different Gemini key.",
        ),
      ],
    });
    const { service, repo } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboardingAnswers(service);

    const failure = service.startDeck(ALICE.id, { timezone: "UTC" });
    await expect(failure).rejects.toBeInstanceOf(QuotaExhaustedError);
    await expect(failure).rejects.toMatchObject({
      code: "QUOTA_EXHAUSTED",
      message:
        "Sonder's content generation quota is exhausted. Try again after the quota resets or configure a different Gemini key.",
    });
    expect(provider.deckCalls).toHaveLength(1);
    expect(delays).toEqual([]);
    expect(await repo.getDeckForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    expect(
      (await service.getTodayState(ALICE.id, { timezone: "UTC" })).cards,
    ).toEqual([]);
  });

  it("accepts injected retry attempts and base delay", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      deckResponses: [
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
      ],
    });
    const { service } = createTestService({
      provider,
      retry: {
        maxAttempts: 2,
        baseDelayMs: 100,
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboardingAnswers(service);

    await expect(
      service.startDeck(ALICE.id, { timezone: "UTC" }),
    ).rejects.toBeInstanceOf(GenerationError);
    expect(provider.deckCalls).toHaveLength(2);
    expect(delays).toEqual([100]);
  });
});

describe("Deck language, platforms, and generation gates", () => {
  it("uses Match my answers dominant language and accepts an explicit language override", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service, {
      answers: {
        q1: "Ayudo a creadores a publicar contenido con una rutina para la semana",
        q2: "Personas que quiero que publiquen con constancia",
        q3: "Una guía para que publiquen",
        q4: "Soy creador y quiero compartir lo que sé",
      },
    });

    await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls[0].language).toBe("Spanish");

    const explicitProvider = new FakeContentProvider();
    const explicit = createTestService({ provider: explicitProvider });
    await seedOnboardingAnswers(explicit.service, { language: "French" });
    await explicit.service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(explicitProvider.deckCalls[0].language).toBe("French");
  });

  it("requires onboarding and 3-5 active Content Directions before starting", async () => {
    const provider = new FakeContentProvider();
    const { service, repo } = createTestService({ provider });
    const directions = await seedOnboardingAnswers(service);
    await repo.updateContentDirection({
      ...directions[0],
      status: "retired",
      retiredAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });

    await expect(
      service.startDeck(ALICE.id, { timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(provider.deckCalls).toHaveLength(0);
    expect(await repo.getDeckForLocalDay(ALICE.id, "2026-01-15")).toBeNull();

    const incomplete = createTestService({ provider });
    await incomplete.service.ensureProfile(ALICE);
    await expect(
      incomplete.service.startDeck(ALICE.id, { timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(provider.deckCalls).toHaveLength(0);
  });

  it("validates the timezone supplied for Start", async () => {
    const provider = new FakeContentProvider();
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);

    await expect(
      service.startDeck(ALICE.id, { timezone: "Mars/Olympus_Mons" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(provider.deckCalls).toHaveLength(0);
  });
});

describe("DeterministicContentProvider Deck generation", () => {
  it("produces a localized, balanced, round-robin Deck with allowed formats and platforms", async () => {
    const provider = new DeterministicContentProvider();
    const directions = [
      { id: "d1", name: "Behind the Work", description: "Process notes." },
      { id: "d2", name: "Practical Playbooks", description: "How-to guides." },
      { id: "d3", name: "Field Notes", description: "Observations." },
      {
        id: "d4",
        name: "Audience Questions",
        description: "Direct answers.",
      },
    ];
    const input: GenerateDeckInput = {
      answers: {
        q1: "I help creators publish consistently.",
        q2: "Independent creators.",
        q3: "Practical systems.",
        q4: "Six years building routines.",
        platforms: ["Instagram", "YouTube"],
        otherPlatform: "Newsletter",
        goal: "educate",
        notes: "",
      },
      language: "Spanish",
      directions,
      platforms: ["Instagram", "YouTube", "Newsletter"],
      goal: "educate",
      targetCount: MAX_DECK_CARDS,
    };

    const cards = await provider.generateDeck(input);
    expect(cards).toHaveLength(20);
    const english = await provider.generateDeck({
      ...input,
      language: "English",
    });
    expect(english).toHaveLength(20);
    expect(cards[0].hook).not.toBe(english[0].hook);

    const counts = new Map<string, number>();
    for (const card of cards) {
      const direction = directions.find(
        (item) =>
          item.id === card.directionId || item.name === card.directionName,
      );
      expect(direction).toBeDefined();
      counts.set(direction!.id, (counts.get(direction!.id) ?? 0) + 1);
      expect(input.platforms).toContain(card.platform);
      expect(card.hook.trim().length).toBeGreaterThan(0);
      expect(card.angle.trim().length).toBeGreaterThan(0);
      expect(
        (PLATFORM_FORMATS[card.platform as Platform] ?? FORMATS).includes(
          card.format as (typeof FORMATS)[number],
        ),
      ).toBe(true);
    }
    expect([...counts.values()]).toEqual([5, 5, 5, 5]);
  });
});

function buildRoundRobinCards(
  directions: Array<{ id: string; name: string }>,
  count: number,
): GeneratedIdeaCard[] {
  const platforms = ["Instagram", "Newsletter", "Substack"];
  const cards: GeneratedIdeaCard[] = [];
  for (let index = 0; index < count; index += 1) {
    const direction = directions[index % directions.length];
    const platform = platforms[index % platforms.length];
    cards.push({
      directionId: direction.id,
      directionName: direction.name,
      hook: `Hook ${index + 1}`,
      angle: `Angle ${index + 1}`,
      format: "Carousel",
      platform,
    });
  }
  return cards;
}

function buildScrambledCards(
  directions: Array<{ id: string; name: string }>,
): GeneratedIdeaCard[] {
  const platforms = ["Instagram", "YouTube", "Newsletter", "MySpace"];
  const formats = ["Carousel", "Reel", "Article", "Thread", "Short video"];
  const cards: GeneratedIdeaCard[] = [];
  let serial = 0;
  for (let round = 0; round < 7; round += 1) {
    for (let directionIndex = 0; directionIndex < 3; directionIndex += 1) {
      if (round === 6 && directionIndex === 2) continue;
      const direction = directions[directionIndex];
      serial += 1;
      cards.push({
        // Mix directionId-only, name, case, and whitespace variants.
        ...(directionIndex === 0
          ? { directionName: ` ${direction.name.toUpperCase()} ` }
          : directionIndex === 1
            ? { directionId: direction.id }
            : { directionName: ` ${direction.name} ` }),
        hook: `Scrambled hook ${serial}`,
        angle: `Scrambled angle ${serial}`,
        format: formats[serial % formats.length],
        platform: platforms[(serial + directionIndex) % platforms.length],
      });
    }
  }
  // Shuffle deterministically so provider order does not match final order.
  return cards.filter((_, index) => index % 2 === 0).concat(
    cards.filter((_, index) => index % 2 === 1),
  );
}
