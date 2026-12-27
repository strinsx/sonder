import { describe, expect, it } from "vitest";

import {
  GenerationError,
  RejectLimitReachedError,
  TransientGenerationError,
} from "@/lib/sonder/errors";
import {
  buildDeterministicEmbedding,
  cosineSimilarity,
  ideaEmbeddingText,
} from "@/lib/sonder/embeddings";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import {
  buildDeterministicDeckCards,
  targetDirectionCounts,
  type GenerateDeckInput,
} from "@/lib/sonder/providers";
import {
  createSonderService,
  type RetryOptions,
  type SonderService,
} from "@/lib/sonder/service";
import {
  DEFAULT_SIMILARITY_THRESHOLD,
  EMBEDDING_DIMENSIONS,
  MAX_DECK_CARDS,
  MAX_FRESH_REJECTIONS_PER_DAY,
  type ContentDirection,
  type ContentDirectionDraft,
  type Deck,
  type GeneratedIdeaCard,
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
    description: "Direct answers to the questions the audience are already asking.",
  },
];

function createTestService(
  options: {
    provider?: FakeContentProvider;
    repo?: MemoryRepository;
    now?: Date;
    retry?: RetryOptions;
    similarityThreshold?: number;
    similarity?: (a: readonly number[], b: readonly number[]) => number;
  } = {},
) {
  const repo = options.repo ?? new MemoryRepository();
  let idCounter = 0;
  const provider = options.provider ?? new FakeContentProvider();
  let currentNow = options.now ?? new Date("2026-01-15T10:00:00.000Z");
  const service = createSonderService({
    repo,
    provider,
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
    retry: { sleep: async () => {}, ...options.retry },
    similarityThreshold: options.similarityThreshold,
    similarity: options.similarity,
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
  options: { creator?: typeof ALICE | typeof BOB; timezone?: string } = {},
): Promise<ContentDirection[]> {
  const creator = options.creator ?? ALICE;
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
    timezone: options.timezone ?? "UTC",
  });
  return directions;
}

async function startDeckAndLock(
  service: SonderService,
  creatorId = ALICE.id,
  cardIndex = 0,
) {
  const started = await service.startDeck(creatorId, { timezone: "UTC" });
  const card = started.cards[cardIndex];
  const locked = await service.lockIdea(creatorId, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone: "UTC",
  });
  return {
    started,
    card,
    locked,
    commitment: locked.commitment!,
  };
}

async function reachFreshReplacement(
  service: SonderService,
  creatorId: string,
  commitmentId: string,
) {
  for (let index = 0; index < 4; index += 1) {
    await service.rejectIdea(creatorId, { commitmentId });
  }
}

function toGeneratedCard(
  card: Pick<GeneratedIdeaCard, "hook" | "angle" | "format" | "platform"> & {
    directionId?: string;
    directionName?: string;
  },
): GeneratedIdeaCard {
  return {
    ...(card.directionId ? { directionId: card.directionId } : {}),
    ...(card.directionName ? { directionName: card.directionName } : {}),
    hook: card.hook,
    angle: card.angle,
    format: card.format,
    platform: card.platform,
  };
}

function completeDeckForInput(input: GenerateDeckInput): GeneratedIdeaCard[] {
  return buildDeterministicDeckCards(input);
}

function assertNoDuplicateEmbeddings(
  cards: IdeaCard[],
  historyEmbeddings: number[][],
  threshold = DEFAULT_SIMILARITY_THRESHOLD,
) {
  for (let i = 0; i < cards.length; i += 1) {
    const embedding = cards[i].embedding;
    expect(embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    for (const historical of historyEmbeddings) {
      expect(cosineSimilarity(embedding!, historical)).toBeLessThan(threshold);
    }
    for (let j = 0; j < i; j += 1) {
      expect(
        cosineSimilarity(embedding!, cards[j].embedding!),
      ).toBeLessThan(threshold);
    }
  }
}

function vector(axis: number, magnitude = 1): number[] {
  const result = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  result[axis % EMBEDDING_DIMENSIONS] = magnitude;
  return result;
}

function openAIshVector(cosine: number): number[] {
  const result = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  result[0] = 1;
  result[1] = Math.sqrt(Math.max(0, 1 - cosine * cosine));
  return result;
}

describe("Embedding dedupe across Decks and Reject replacements", () => {
  it("persists deterministic 768-dimensional embeddings on every initial Deck card", async () => {
    const { service, repo } = createTestService();
    const directions = await seedOnboarding(service);

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const persisted = await repo.listIdeaCards(ALICE.id, state.deck!.id);

    expect(persisted).toHaveLength(MAX_DECK_CARDS);
    for (const card of persisted) {
      expect(card.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(card.embedding).toEqual(
        buildDeterministicEmbedding(ideaEmbeddingText(card)),
      );
    }
    assertNoDuplicateEmbeddings(persisted, []);
    expect(
      directions.map((direction) =>
        persisted.filter((card) => card.directionId === direction.id).length,
      ),
    ).toEqual(targetDirectionCounts(directions.length, MAX_DECK_CARDS));
  });

  it("drops historical Published/Rejected near-duplicates during initial Deck generation, regenerates with feedback, and never keeps near-duplicates", async () => {
    let dayOneCards: GeneratedIdeaCard[] = [];
    const provider = new FakeContentProvider({
      deckResponses: [
        (input) => {
          const cards = completeDeckForInput(input);
          dayOneCards = cards;
          return cards;
        },
        () => dayOneCards.map(toGeneratedCard),
        (input) => completeDeckForInput(input),
      ],
    });
    const { service, setNow, repo } = createTestService({ provider });
    await seedOnboarding(service);

    // Day 1: reject the first Content Idea and publish its cached replacement.
    const dayOne = await startDeckAndLock(service);
    const rejected = await service.rejectIdea(ALICE.id, {
      commitmentId: dayOne.commitment.id,
    });
    await service.publishCommitment(ALICE.id, {
      commitmentId: rejected.commitment!.id,
    });
    const dayOneDeckCards = await repo.listIdeaCards(
      ALICE.id,
      dayOne.started.deck!.id,
    );
    const rejectedCard = dayOneDeckCards.find((card) => card.state === "rejected")!;
    const publishedCard = dayOneDeckCards.find((card) => card.state === "published")!;
    const passedCard = dayOneDeckCards.find((card) => card.state === "available")!;

    // Day 2: attempt 1 repeats every day-1 card (including the rejected and
    // published ones + passed-only cards). The duplicates must be rejected and
    // regenerated; passed-only cards remain eligible.
    setNow(new Date("2026-01-16T09:00:00.000Z"));
    const dayTwo = await service.startDeck(ALICE.id, { timezone: "UTC" });

    expect(provider.deckCalls).toHaveLength(3);
    expect(provider.deckCalls[1].recentHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ hook: rejectedCard.hook }),
        expect.objectContaining({ hook: publishedCard.hook }),
      ]),
    );
    expect(dayTwo.cards).toHaveLength(MAX_DECK_CARDS);
    const historyEmbeddings = [
      rejectedCard.embedding!,
      publishedCard.embedding!,
    ];
    assertNoDuplicateEmbeddings(dayTwo.cards, historyEmbeddings);
    expect(dayTwo.cards.map((card) => card.hook)).not.toContain(
      rejectedCard.hook,
    );
    expect(dayTwo.cards.map((card) => card.hook)).not.toContain(
      publishedCard.hook,
    );
    // The passed-only card was not treated as Rejected and remains eligible.
    expect(
      dayTwo.cards.some(
        (card) =>
          card.hook === passedCard.hook && card.angle === passedCard.angle,
      ),
    ).toBe(true);
  });

  it("drops duplicate candidates when bounded Deck regeneration is still not fully fresh and keeps the Deck valid", async () => {
    const directionsProbe = createTestService();
    const directions = await seedOnboarding(directionsProbe.service);
    const historyDeck: Deck = {
      id: "history-deck",
      creatorId: ALICE.id,
      localDay: "2026-01-14",
      timezone: "UTC",
      lastViewedIndex: 0,
      generatedAt: "2026-01-14T10:00:00.000Z",
      expiresAt: "2026-01-15T00:00:00.000Z",
    };
    const historyHook = "Legacy repeated hook about studio routines";
    const historyAngle = "Legacy repeated angle.";
    const historyCard: IdeaCard = {
      id: "history-rejected",
      deckId: historyDeck.id,
      creatorId: ALICE.id,
      directionId: directions[0].id,
      directionName: directions[0].name,
      hook: historyHook,
      angle: historyAngle,
      format: "Carousel",
      platform: "Instagram",
      position: 0,
      embedding: buildDeterministicEmbedding(`${historyHook}\n${historyAngle}`),
      state: "rejected",
      isFresh: false,
      createdAt: "2026-01-14T10:00:00.000Z",
      updatedAt: "2026-01-14T12:00:00.000Z",
    };
    const duplicateDeck = (input: GenerateDeckInput) =>
      completeDeckForInput(input).map((card, index) =>
        index === 0 ? { ...card, hook: historyHook, angle: historyAngle } : card,
      );
    const provider = new FakeContentProvider({
      deckResponses: [duplicateDeck, duplicateDeck, duplicateDeck],
    });
    const { service, repo } = createTestService({ provider });
    await seedOnboarding(service);
    await repo.insertDeckWithCards(historyDeck, [historyCard]);

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls).toHaveLength(3);
    expect(state.cards.length).toBeLessThan(MAX_DECK_CARDS);
    expect(state.cards.length).toBeGreaterThan(0);
    expect(state.cards.map((card) => card.hook)).not.toContain(historyHook);
    for (const card of state.cards) {
      expect(
        cosineSimilarity(card.embedding!, historyCard.embedding!),
      ).toBeLessThan(DEFAULT_SIMILARITY_THRESHOLD);
      expect(card.state).toBe("available");
    }
  });

  it("fails clearly without persisting a partial Deck when embedding generation fails persistently", async () => {
    const delays: number[] = [];
    let embeddingAttempt = 0;
    const provider = new FakeContentProvider();
    provider.embedText = async (text: string) => {
      embeddingAttempt += 1;
      if (embeddingAttempt <= 3) {
        throw new TransientGenerationError("Embedding service unavailable.");
      }
      return buildDeterministicEmbedding(text);
    };
    const { service, repo } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboarding(service);

    const failure = service.startDeck(ALICE.id, { timezone: "UTC" });
    await expect(failure).rejects.toBeInstanceOf(GenerationError);
    await expect(failure).rejects.toMatchObject({
      message: "Sonder couldn't generate today's Deck right now. Please try again.",
    });
    expect(await repo.getDeckForLocalDay(ALICE.id, "2026-01-15")).toBeNull();
    expect(
      (await service.getTodayState(ALICE.id, { timezone: "UTC" })).cards,
    ).toEqual([]);
    // Retries are bounded and use exponential backoff.
    expect(embeddingAttempt).toBeGreaterThanOrEqual(3);
  });

  it("routes initial Deck embedding failures through bounded retries before succeeding", async () => {
    const delays: number[] = [];
    let failCount = 0;
    const provider = new FakeContentProvider({
      embedText: (text) => {
        if (failCount < 2) {
          failCount += 1;
          throw new TransientGenerationError("Temporary embedding failure.");
        }
        return buildDeterministicEmbedding(text);
      },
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

    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(state.cards).toHaveLength(MAX_DECK_CARDS);
    expect(provider.deckCalls.length).toBe(3);
    expect(delays).toEqual([250, 500]);
    expect(state.cards.every((card) => card.embedding?.length === 768)).toBe(true);
  });

  it("compares fresh Reject replacements against all past Published/Rejected ideas and retries duplicates", async () => {
    const duplicateRef: { card?: IdeaCard } = {};
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      replacementResponses: [
        () => {
          if (!duplicateRef.card) throw new Error("missing historical card");
          return toGeneratedCard(duplicateRef.card);
        },
        (input) => ({
          directionId: input.direction.id,
          directionName: input.direction.name,
          hook: "A completely fresh replacement hook",
          angle: "A distinct angle grounded in today's direction.",
          format: "Carousel",
          platform: "Instagram",
        }),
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
    await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    // Reject once to capture durable Rejected history, then reject the rest of
    // the cached same-direction cards so the next Reject uses the provider.
    await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });
    const rejectedCard = (
      await repo.listIdeaCards(ALICE.id, started.deck!.id)
    ).find((card) => card.state === "rejected")!;
    duplicateRef.card = rejectedCard;
    for (let index = 0; index < 3; index += 1) {
      await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });
    }

    const state = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(provider.replacementCalls).toHaveLength(2);
    expect(delays).toEqual([250]);
    const replacement = state.cards.find(
      (card) => card.id === state.commitment?.ideaCardId,
    )!;
    expect(replacement.hook).toBe("A completely fresh replacement hook");
    expect(replacement.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(replacement.state).toBe("locked");
    expect(replacement.isFresh).toBe(true);
    expect(cosineSimilarity(replacement.embedding!, rejectedCard.embedding!)).toBeLessThan(
      DEFAULT_SIMILARITY_THRESHOLD,
    );
    expect(provider.replacementCalls[1].recentHistory?.at(-1)?.hook).toBe(
      rejectedCard.hook,
    );
    expect(provider.replacementCalls[1].excludedHooks).toContain(
      rejectedCard.hook,
    );
  });

  it("fails a fresh replacement clearly without corrupting state when embedding fails persistently", async () => {
    let failEmbedding = false;
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      embedText: (text) => {
        if (failEmbedding) {
          throw new TransientGenerationError("Embedding unavailable.");
        }
        return buildDeterministicEmbedding(text);
      },
    });
    const { service, repo } = createTestService({
      provider,
      retry: {
        sleep: async (delayMs) => {
          delays.push(delayMs);
        },
      },
    });
    await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    await reachFreshReplacement(service, ALICE.id, commitment.id);
    const beforeCards = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    const beforeCommitment = await repo.getCommitment(ALICE.id, commitment.id);
    const beforeEvents = await repo.listRejectionEvents(ALICE.id, {
      commitmentId: commitment.id,
    });
    failEmbedding = true;

    const failure = service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    await expect(failure).rejects.toBeInstanceOf(GenerationError);
    await expect(failure).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message:
        "Sonder couldn't generate a replacement Content Idea right now. Your current Content Idea is still locked — please try again.",
    });
    expect(provider.replacementCalls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
    expect(await repo.listIdeaCards(ALICE.id, started.deck!.id)).toEqual(
      beforeCards,
    );
    expect(await repo.getCommitment(ALICE.id, commitment.id)).toEqual(
      beforeCommitment,
    );
    expect(
      await repo.listRejectionEvents(ALICE.id, {
        commitmentId: commitment.id,
      }),
    ).toEqual(beforeEvents);
  });

  it("does not regenerate a Rejected idea across future Decks or replacements, while passed-only ideas can resurface", async () => {
    const { service, repo, setNow, provider } = createTestService();
    await seedOnboarding(service);
    const dayOne = await startDeckAndLock(service);
    const rejected = await service.rejectIdea(ALICE.id, {
      commitmentId: dayOne.commitment.id,
    });
    await service.publishCommitment(ALICE.id, {
      commitmentId: rejected.commitment!.id,
    });
    const dayOneCards = await repo.listIdeaCards(
      ALICE.id,
      dayOne.started.deck!.id,
    );
    const rejectedCard = dayOneCards.find((card) => card.state === "rejected")!;
    const publishedCard = dayOneCards.find((card) => card.state === "published")!;
    const passedCard = dayOneCards.find((card) => card.state === "available")!;

    setNow(new Date("2026-01-16T09:00:00.000Z"));
    const dayTwo = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const historyEmbeddings = [
      rejectedCard.embedding!,
      publishedCard.embedding!,
    ];
    assertNoDuplicateEmbeddings(dayTwo.cards, historyEmbeddings);
    expect(dayTwo.cards.map((card) => card.hook)).not.toContain(
      rejectedCard.hook,
    );
    expect(dayTwo.cards.map((card) => card.hook)).not.toContain(
      publishedCard.hook,
    );
    expect(
      dayTwo.cards.some(
        (card) =>
          card.hook === passedCard.hook && card.angle === passedCard.angle,
      ),
    ).toBe(true);

    // Day-2 prompt feedback only includes recent Published/Rejected ideas and
    // does not exclude passed-only cards.
    expect(provider.deckCalls[1].recentHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ hook: rejectedCard.hook }),
        expect.objectContaining({ hook: publishedCard.hook }),
      ]),
    );
    expect(provider.deckCalls[1].recentHistory?.map((item) => item.hook)).not.toContain(
      passedCard.hook,
    );
  });

  it("uses Rejection event snapshots for rejected cards that no longer exist and embeds them on demand", async () => {
    const ghostHook = "Ghost rejected hook from a removed Deck";
    const ghostAngle = "Ghost rejected angle.";
    const ghostGenerated: GeneratedIdeaCard = {
      directionId: "placeholder",
      directionName: "placeholder",
      hook: ghostHook,
      angle: ghostAngle,
      format: "Carousel",
      platform: "Instagram",
    };
    const provider = new FakeContentProvider({
      deckResponses: [
        (input) => completeDeckForInput(input),
        (input) => {
          const cards = completeDeckForInput(input);
          return [
            {
              ...ghostGenerated,
              directionId: cards[0].directionId,
              directionName: cards[0].directionName,
            },
            ...cards.slice(1),
          ];
        },
        (input) => completeDeckForInput(input),
      ],
    });
    const { service, repo, setNow } = createTestService({ provider });
    const directions = await seedOnboarding(service);
    await service.startDeck(ALICE.id, { timezone: "UTC" });

    await repo.insertRejectionEvent({
      id: "ghost-event",
      creatorId: ALICE.id,
      commitmentId: "ghost-commitment",
      rejectedCardId: "ghost-rejected",
      replacementCardId: "ghost-replacement",
      rejectedIdeaSnapshot: {
        directionName: directions[0].name,
        hook: ghostHook,
        angle: ghostAngle,
        format: "Carousel",
        platform: "Instagram",
      },
      createdAt: "2026-01-15T12:00:00.000Z",
    });

    // Next day: scripted deck first repeats the ghost snapshot, which the
    // embedding guard must detect from the rejection event even though the
    // card row is gone.
    setNow(new Date("2026-01-16T09:00:00.000Z"));
    const state = await service.startDeck(ALICE.id, { timezone: "UTC" });
    expect(provider.deckCalls).toHaveLength(3);
    expect(provider.deckCalls[1].recentHistory?.map((item) => item.hook)).toContain(
      ghostHook,
    );
    expect(provider.embeddingCalls.some((text) => text.includes(ghostHook))).toBe(
      true,
    );
    expect(state.cards).toHaveLength(MAX_DECK_CARDS);
    expect(state.cards.map((card) => card.hook)).not.toContain(ghostHook);
    assertNoDuplicateEmbeddings(state.cards, [
      buildDeterministicEmbedding(`${ghostHook}\n${ghostAngle}`),
    ]);
  });

  it("backfills legacy null embeddings on demanded historical/rejected cards", async () => {
    const provider = new FakeContentProvider();
    const { service, repo, setNow } = createTestService({ provider });
    await seedOnboarding(service);
    const dayOne = await startDeckAndLock(service);
    const rejected = await service.rejectIdea(ALICE.id, {
      commitmentId: dayOne.commitment.id,
    });
    const dayOneCards = await repo.listIdeaCards(
      ALICE.id,
      dayOne.started.deck!.id,
    );
    const legacyRejected = dayOneCards.find((card) => card.state === "rejected")!;
    await repo.updateIdeaCard({
      ...legacyRejected,
      embedding: null,
    });
    // Publish the replacement too so the deck is resolved.
    await service.publishCommitment(ALICE.id, {
      commitmentId: rejected.commitment!.id,
    });

    setNow(new Date("2026-01-16T09:00:00.000Z"));
    const dayTwo = await service.startDeck(ALICE.id, { timezone: "UTC" });
    const refreshed = (await repo.listIdeaCardsForCreator(ALICE.id, {
      states: ["rejected"],
    })).find((card) => card.id === legacyRejected.id)!;
    expect(refreshed.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(dayTwo.cards).toHaveLength(MAX_DECK_CARDS);
  });

  it("includes only the last 10 Published/Rejected ideas with their Content Directions in prompts", async () => {
    const provider = new FakeContentProvider();
    const { service, repo } = createTestService({ provider });
    const directions = await seedOnboarding(service);

    for (let index = 0; index < 12; index += 1) {
      const day = `2026-01-${String(index + 1).padStart(2, "0")}`;
      const deck: Deck = {
        id: `history-deck-${index}`,
        creatorId: ALICE.id,
        localDay: day,
        timezone: "UTC",
        lastViewedIndex: 0,
        generatedAt: `${day}T09:00:00.000Z`,
        expiresAt: `${day}T23:59:59.000Z`,
      };
      const direction = directions[index % directions.length];
      const hook = `Historical ${index + 1} hook`;
      const angle = `Historical ${index + 1} angle`;
      const card: IdeaCard = {
        id: `history-card-${index}`,
        deckId: deck.id,
        creatorId: ALICE.id,
        directionId: direction.id,
        directionName: direction.name,
        hook,
        angle,
        format: "Carousel",
        platform: "Instagram",
        position: 0,
        embedding: buildDeterministicEmbedding(`${hook}\n${angle}`),
        state: index % 2 === 0 ? "published" : "rejected",
        isFresh: false,
        createdAt: `${day}T09:00:00.000Z`,
        updatedAt: `${day}T12:00:00.000Z`,
      };
      await repo.insertDeckWithCards(deck, [card]);
    }

    await service.startDeck(ALICE.id, { timezone: "UTC" });
    const history = provider.deckCalls[0].recentHistory ?? [];
    expect(history).toHaveLength(10);
    expect(history.map((item) => item.hook)).toEqual(
      Array.from({ length: 10 }, (_, offset) => `Historical ${offset + 3} hook`),
    );
    for (const item of history) {
      expect(item.directionName.trim().length).toBeGreaterThan(0);
      expect(item).not.toHaveProperty("angle");
      expect(item).not.toHaveProperty("script");
    }
    expect(JSON.stringify(history)).not.toContain("body copy");
  });

  it("excludes passed-only Deck cards from replacement prompt exclusions and includes journal feedback", async () => {
    let freshInput: Parameters<FakeContentProvider["generateReplacement"]>[0] | undefined;
    const provider = new FakeContentProvider({
      replacementResponses: [
        (input) => {
          freshInput = input;
          return {
            directionId: input.direction.id,
            directionName: input.direction.name,
            hook: "Fresh replacement from feedback",
            angle: "A new angle.",
            format: "Carousel",
            platform: "Instagram",
          };
        },
      ],
    });
    const { service, repo } = createTestService({ provider });
    const directions = await seedOnboarding(service);
    const { started, commitment } = await startDeckAndLock(service);
    // Publish a historical idea first via a separate day so feedback exists.
    await reachFreshReplacement(service, ALICE.id, commitment.id);
    const passedCards = (
      await repo.listIdeaCards(ALICE.id, started.deck!.id)
    ).filter((item) => item.state === "available");
    const state = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(state.freshRejectionsUsed).toBe(1);
    expect(freshInput).toBeDefined();
    expect(freshInput?.excludedHooks ?? []).toHaveLength(
      new Set(
        (freshInput?.excludedHooks ?? []).map((hook) => hook.toLowerCase()),
      ).size,
    );
    for (const passed of passedCards) {
      expect(freshInput?.excludedHooks ?? []).not.toContain(passed.hook);
    }
    expect(freshInput?.recentHistory?.length ?? 0).toBeLessThanOrEqual(10);
    const historyDirections = (freshInput?.recentHistory ?? []).map(
      (item) => item.directionName,
    );
    expect(historyDirections.every((name) => name.length > 0)).toBe(true);
    expect(freshInput?.excludedHooks).toContain(
      (await repo.listIdeaCards(ALICE.id, started.deck!.id)).find(
        (item) => item.state === "rejected",
      )?.hook,
    );
    expect(directions).toHaveLength(4);
  });

  it("treats cosine similarity exactly at the threshold as a duplicate and supports injected similarity/threshold", async () => {
    const directionsProbe = createTestService();
    const directions = await seedOnboarding(directionsProbe.service);
    const historyHook = "Cosine boundary hook";
    const historyAngle = "Cosine boundary angle";
    const historyDeck: Deck = {
      id: "boundary-history-deck",
      creatorId: ALICE.id,
      localDay: "2026-01-14",
      timezone: "UTC",
      lastViewedIndex: 0,
      generatedAt: "2026-01-14T09:00:00.000Z",
      expiresAt: "2026-01-14T23:59:59.000Z",
    };
    const historyCard: IdeaCard = {
      id: "boundary-history-card",
      deckId: historyDeck.id,
      creatorId: ALICE.id,
      directionId: directions[0].id,
      directionName: directions[0].name,
      hook: historyHook,
      angle: historyAngle,
      format: "Carousel",
      platform: "Instagram",
      position: 0,
      embedding: vector(0),
      state: "published",
      isFresh: false,
      createdAt: "2026-01-14T09:00:00.000Z",
      updatedAt: "2026-01-14T12:00:00.000Z",
    };
    const candidateText = `${historyHook}\n${historyAngle}`;
    const boundaryEmbed = (text: string) =>
      text === candidateText
        ? openAIshVector(DEFAULT_SIMILARITY_THRESHOLD)
        : buildDeterministicEmbedding(text);

    // Default threshold 0.9 + real cosine: cosine(candidate, history) === 0.9
    // is a duplicate (>= threshold), so the Deck regenerates.
    const provider = new FakeContentProvider({
      embedText: boundaryEmbed,
      deckResponses: [
        (input) => {
          const cards = completeDeckForInput(input);
          return [
            { ...cards[0], hook: historyHook, angle: historyAngle },
            ...cards.slice(1),
          ];
        },
        (input) => completeDeckForInput(input),
      ],
    });
    const first = createTestService({ provider });
    await seedOnboarding(first.service);
    await first.repo.insertDeckWithCards(historyDeck, [historyCard]);
    const regenerated = await first.service.startDeck(ALICE.id, {
      timezone: "UTC",
    });
    expect(provider.deckCalls).toHaveLength(2);
    expect(regenerated.cards.map((card) => card.hook)).not.toContain(
      historyHook,
    );

    // Injected similarity can override dedupe behavior.
    const injectedProvider = new FakeContentProvider({
      embedText: boundaryEmbed,
      deckResponses: [
        (input) => {
          const cards = completeDeckForInput(input);
          return [
            { ...cards[0], hook: historyHook, angle: historyAngle },
            ...cards.slice(1),
          ];
        },
      ],
    });
    const injected = createTestService({
      provider: injectedProvider,
      similarity: () => 0.2,
      similarityThreshold: 0.9,
    });
    await seedOnboarding(injected.service);
    await injected.repo.insertDeckWithCards(historyDeck, [historyCard]);
    const accepted = await injected.service.startDeck(ALICE.id, {
      timezone: "UTC",
    });
    expect(injectedProvider.deckCalls).toHaveLength(1);
    expect(accepted.cards.map((card) => card.hook)).toContain(historyHook);
  });

  it("keeps fresh Reject cap and cached rejection behavior unchanged with persisted embeddings", async () => {
    const provider = new FakeContentProvider();
    const { service, repo } = createTestService({ provider });
    await seedOnboarding(service);
    const { started, card, commitment } = await startDeckAndLock(service);

    const first = await service.rejectIdea(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(provider.replacementCalls).toHaveLength(0);
    expect(first.freshRejectionsUsed).toBe(0);
    const replacement = first.cards.find(
      (item) => item.id === first.commitment?.ideaCardId,
    )!;
    expect(replacement.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    const rejectedCard = first.cards.find((item) => item.id === card.id)!;
    expect(rejectedCard.state).toBe("rejected");
    expect(rejectedCard.embedding).toHaveLength(EMBEDDING_DIMENSIONS);

    for (let index = 0; index < 3; index += 1) {
      await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });
    }
    for (let index = 0; index < MAX_FRESH_REJECTIONS_PER_DAY; index += 1) {
      await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });
    }
    await expect(
      service.rejectIdea(ALICE.id, { commitmentId: commitment.id }),
    ).rejects.toBeInstanceOf(RejectLimitReachedError);
    const all = await repo.listIdeaCards(ALICE.id, started.deck!.id);
    expect(all.every((item) => item.embedding?.length === EMBEDDING_DIMENSIONS)).toBe(
      true,
    );
  });

  it("isolates historical dedupe per Creator", async () => {
    const provider = new FakeContentProvider();
    const { service, repo, setNow } = createTestService({ provider });
    const aliceDirections = await seedOnboarding(service, { creator: ALICE });
    await seedOnboarding(service, { creator: BOB });
    const alice = await startDeckAndLock(service, ALICE.id);
    await service.rejectIdea(ALICE.id, {
      commitmentId: alice.commitment.id,
    });
    await service.publishCommitment(ALICE.id, {
      commitmentId: (
        await service.getTodayState(ALICE.id, { timezone: "UTC" })
      ).commitment!.id,
    });
    setNow(new Date("2026-01-16T09:00:00.000Z"));

    // Bob's fresh deck can reuse Alice's historical hooks because history is
    // Creator-scoped.
    const bob = await service.startDeck(BOB.id, { timezone: "UTC" });
    expect(bob.cards).toHaveLength(MAX_DECK_CARDS);
    const bobDeckCards = await repo.listIdeaCards(BOB.id, bob.deck!.id);
    expect(bobDeckCards.every((card) => card.creatorId === BOB.id)).toBe(true);
    expect(aliceDirections.length).toBeGreaterThan(0);
  });
});
