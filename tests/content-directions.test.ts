import { describe, expect, it, vi } from "vitest";

import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import {
  createSonderService,
  type RetryOptions,
} from "@/lib/sonder/service";
import type { ContentDirection, ContentDirectionDraft } from "@/lib/sonder/types";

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

function createTestService(options: {
  provider?: FakeContentProvider;
  retry?: RetryOptions;
} = {}) {
  const repo = new MemoryRepository();
  let idCounter = 0;
  const provider = options.provider ?? new FakeContentProvider();
  const service = createSonderService({
    repo,
    provider,
    clock: () => NOW,
    ids: () => `fixed-id-${++idCounter}`,
    retry: options.retry,
  });
  return { repo, service, provider };
}

async function seedOnboardingAnswers(
  service: ReturnType<typeof createTestService>["service"],
) {
  await service.ensureProfile(ALICE);
  await service.updateAnswers(ALICE.id, {
    language: "match_answers",
    answers: {
      q1: "Ayudo a creadores a publicar contenido con una rutina para la semana",
      q2: "Personas que quiero que publiquen con constancia",
      q3: "Una guía para que publiquen",
      q4: "Soy creador y quiero compartir lo que sé",
      platforms: ["Instagram", "Newsletter"],
      otherPlatform: " Substack ",
      goal: "educate",
      notes: "Prefiero ideas prácticas.",
    },
  });
}

describe("Content Direction proposals and approval", () => {
  it("proposes 3-5 directions using answers, matched language, platforms, and goal without persisting them", async () => {
    const provider = new FakeContentProvider({ responses: [PROPOSED] });
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);

    const drafts = await service.proposeDirections(ALICE.id);

    expect(drafts).toEqual(PROPOSED);
    expect(provider.calls).toHaveLength(1);
    const call = provider.calls[0];
    expect(call.language).toBe("Spanish");
    expect(call.platforms).toEqual(["Instagram", "Newsletter", "Substack"]);
    expect(call.goal).toBe("educate");
    expect(call.answers.q1).toContain("Ayudo a creadores");
    expect(call.answers.q2).toContain("Personas que quiero");
    expect(call.answers.q3).toContain("Una guía");
    expect(call.answers.q4).toContain("Soy creador");
    expect(call.answers.otherPlatform).toBe("Substack");
    expect(call.answers.notes).toBe("Prefiero ideas prácticas.");
    expect(call.answers.platforms).toEqual(["Instagram", "Newsletter"]);

    expect(await service.getActiveDirections(ALICE.id)).toEqual([]);
    expect(await service.getProfile(ALICE.id)).toMatchObject({
      onboardedAt: null,
      language: "match_answers",
    });
  });

  it("uses an explicit language override instead of matching answers", async () => {
    const provider = new FakeContentProvider({ responses: [PROPOSED] });
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);
    await service.setLanguage(ALICE.id, "French");

    await service.proposeDirections(ALICE.id);

    expect(provider.calls[0].language).toBe("French");
  });

  it("validates 3-5 non-empty trimmed directions before approving", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);

    await expect(
      service.approveDirections(ALICE.id, PROPOSED.slice(0, 2)),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.approveDirections(ALICE.id, [
        ...PROPOSED,
        {
          name: "A fifth lane",
          description: "Extra lane.",
        },
        {
          name: "A sixth lane",
          description: "Too many lanes.",
        },
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.approveDirections(ALICE.id, [
        { name: "   ", description: "No name." },
        ...PROPOSED.slice(1, 4),
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.approveDirections(ALICE.id, [
        { name: "No description", description: "   " },
        ...PROPOSED.slice(1, 4),
      ]),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await service.getActiveDirections(ALICE.id)).toEqual([]);
  });

  it("approves trimmed active Content Directions and keeps onboarding incomplete", async () => {
    const { service, repo } = createTestService();
    await seedOnboardingAnswers(service);

    const approved = await service.approveDirections(ALICE.id, [
      { name: "  Behind the Work  ", description: "  Process notes.  " },
      PROPOSED[1],
      PROPOSED[2],
    ]);

    expect(approved).toHaveLength(3);
    expect(approved.map(({ name, description }) => ({ name, description }))).toEqual([
      { name: "Behind the Work", description: "Process notes." },
      PROPOSED[1],
      PROPOSED[2],
    ]);
    for (const direction of approved) {
      expect(direction).toMatchObject({
        creatorId: ALICE.id,
        status: "active",
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        retiredAt: null,
      });
    }
    expect(new Set(approved.map((direction) => direction.id)).size).toBe(3);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(approved);
    expect(await repo.listContentDirections(ALICE.id)).toEqual(approved);
    expect(await service.getProfile(ALICE.id)).toMatchObject({
      onboardedAt: null,
      onboardedLocalDay: null,
      weeklyQuota: null,
    });
    expect(await service.isOnboardingComplete(ALICE.id)).toBe(false);
  });

  it("retires previously active directions when a new set is approved", async () => {
    const { service, repo } = createTestService();
    await seedOnboardingAnswers(service);

    const first = await service.approveDirections(ALICE.id, PROPOSED);

    const replacement: ContentDirectionDraft[] = [
      { name: "Edited Lane One", description: "Updated description one." },
      { name: "Edited Lane Two", description: "Updated description two." },
      { name: "Edited Lane Three", description: "Updated description three." },
    ];
    const second = await service.approveDirections(ALICE.id, replacement);

    expect(second).toHaveLength(3);
    expect(second.map((direction) => direction.name)).toEqual([
      "Edited Lane One",
      "Edited Lane Two",
      "Edited Lane Three",
    ]);
    expect(second.map((direction) => direction.description)).toEqual([
      "Updated description one.",
      "Updated description two.",
      "Updated description three.",
    ]);
    const activeIds = new Set(second.map((direction) => direction.id));
    for (const oldDirection of first) {
      expect(activeIds.has(oldDirection.id)).toBe(false);
    }

    const retired = await repo.listContentDirections(ALICE.id, {
      status: "retired",
    });
    expect(retired).toHaveLength(4);
    expect(retired.map((direction) => direction.id).sort()).toEqual(
      first.map((direction) => direction.id).sort(),
    );
    for (const direction of retired) {
      expect(direction.status).toBe("retired");
      expect(direction.retiredAt).toBe(NOW.toISOString());
    }
    expect(await service.getActiveDirections(ALICE.id)).toEqual(second);
  });

  it("rolls back inserted and retired directions when approval fails mid-write", async () => {
    const { service, repo } = createTestService();
    await seedOnboardingAnswers(service);
    const first = await service.approveDirections(ALICE.id, PROPOSED);

    const originalInsert = MemoryRepository.prototype.insertContentDirection;
    let insertCalls = 0;
    const insertSpy = vi
      .spyOn(repo, "insertContentDirection")
      .mockImplementation(async (direction) => {
        insertCalls += 1;
        if (insertCalls === 2) {
          throw new Error("simulated partial insert failure");
        }
        return originalInsert.call(repo, direction);
      });
    await expect(
      service.approveDirections(ALICE.id, PROPOSED.slice(0, 3)),
    ).rejects.toThrow("simulated partial insert failure");
    insertSpy.mockRestore();
    expect(await service.getActiveDirections(ALICE.id)).toEqual(first);
    expect(
      await repo.listContentDirections(ALICE.id, { status: "retired" }),
    ).toEqual([]);

    const originalRetire = MemoryRepository.prototype.retireContentDirection;
    let retireCalls = 0;
    const retireSpy = vi
      .spyOn(repo, "retireContentDirection")
      .mockImplementation(async (creatorId, directionId, retiredAt) => {
        retireCalls += 1;
        if (retireCalls === 2) {
          throw new Error("simulated retire failure");
        }
        return originalRetire.call(
          repo,
          creatorId,
          directionId,
          retiredAt,
        );
      });
    await expect(
      service.approveDirections(ALICE.id, PROPOSED.slice(0, 3)),
    ).rejects.toThrow("simulated retire failure");
    retireSpy.mockRestore();
    expect(await service.getActiveDirections(ALICE.id)).toEqual(first);
    expect(
      await repo.listContentDirections(ALICE.id, { status: "retired" }),
    ).toEqual([]);
  });

  it("isolates Content Directions per Creator", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);
    await service.ensureProfile(BOB);

    const aliceDirections = await service.approveDirections(
      ALICE.id,
      PROPOSED.slice(0, 3),
    );

    expect(aliceDirections).toHaveLength(3);
    expect(await service.getActiveDirections(BOB.id)).toEqual([]);
  });
});

describe("Deck generation gate for active Content Directions", () => {
  async function insertActive(
    repo: MemoryRepository,
    creatorId: string,
    index: number,
  ): Promise<ContentDirection> {
    return repo.insertContentDirection({
      id: `manual-${index}`,
      creatorId,
      name: `Manual ${index}`,
      description: `Manual lane ${index}.`,
      status: "active",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      retiredAt: null,
    });
  }

  it("blocks Deck generation unless there are 3-5 active Content Directions", async () => {
    const { service, repo } = createTestService();
    await seedOnboardingAnswers(service);

    await expect(service.assertCanGenerateDeck(ALICE.id)).rejects.toBeInstanceOf(
      ValidationError,
    );

    await insertActive(repo, ALICE.id, 1);
    await insertActive(repo, ALICE.id, 2);
    await expect(service.assertCanGenerateDeck(ALICE.id)).rejects.toBeInstanceOf(
      ValidationError,
    );

    const three = await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));
    await service.completeOnboarding(ALICE.id, {
      quota: 3,
      timezone: "UTC",
    });
    expect(await service.assertCanGenerateDeck(ALICE.id)).toEqual(three);

    const five = await service.approveDirections(ALICE.id, [
      ...PROPOSED,
      { name: "Fifth Lane", description: "A fifth active direction." },
    ]);
    expect(await service.assertCanGenerateDeck(ALICE.id)).toEqual(five);

    await insertActive(repo, ALICE.id, 6);
    await expect(service.assertCanGenerateDeck(ALICE.id)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("does not count retired Content Directions toward the gate", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);

    await service.approveDirections(ALICE.id, PROPOSED);
    const three = await service.approveDirections(
      ALICE.id,
      PROPOSED.slice(0, 3),
    );
    await service.completeOnboarding(ALICE.id, {
      quota: 3,
      timezone: "UTC",
    });

    expect(await service.assertCanGenerateDeck(ALICE.id)).toEqual(three);
  });
});

describe("Generation failure handling and retries", () => {
  it("retries transient provider failures with exponential backoff", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
        PROPOSED,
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

    const drafts = await service.proposeDirections(ALICE.id);

    expect(drafts).toEqual(PROPOSED);
    expect(provider.calls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
  });

  it("accepts injected retry attempts and base delay", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
        PROPOSED,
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

    await expect(service.proposeDirections(ALICE.id)).rejects.toBeInstanceOf(
      GenerationError,
    );
    expect(provider.calls).toHaveLength(2);
    expect(delays).toEqual([100]);
  });

  it("retries invalid provider output as a generation failure", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [
        PROPOSED.slice(0, 2),
        [
          { name: " ", description: "No name." },
          ...PROPOSED.slice(1, 4),
        ],
        PROPOSED,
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

    const drafts = await service.proposeDirections(ALICE.id);

    expect(drafts).toEqual(PROPOSED);
    expect(provider.calls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
  });

  it("surfaces a clear persistent failure after retries are exhausted while preserving answers", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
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
    const before = await service.getProfile(ALICE.id);

    const failure = service.proposeDirections(ALICE.id);

    await expect(failure).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message: "Sonder couldn't draft Content Directions right now. Please try again.",
    });
    await expect(failure).rejects.not.toBeInstanceOf(
      TransientGenerationError,
    );
    expect(provider.calls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
    expect(await service.getProfile(ALICE.id)).toEqual(before);
    expect(await service.getActiveDirections(ALICE.id)).toEqual([]);
  });

  it("does not retry when the generation quota is exhausted", async () => {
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
    await seedOnboardingAnswers(service);

    await expect(service.proposeDirections(ALICE.id)).rejects.toBeInstanceOf(
      QuotaExhaustedError,
    );
    expect(provider.calls).toHaveLength(1);
    expect(delays).toEqual([]);
  });

  it("does not retry a persistent provider configuration error", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      responses: [new GenerationError("Gemini is not configured.")],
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

    await expect(service.proposeDirections(ALICE.id)).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message: "Gemini is not configured.",
    });
    expect(provider.calls).toHaveLength(1);
    expect(delays).toEqual([]);
  });

  it("applies proposal overrides without persisting them", async () => {
    const provider = new FakeContentProvider({ responses: [PROPOSED] });
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);
    const before = await service.getProfile(ALICE.id);

    await service.proposeDirections(ALICE.id, {
      language: "German",
      answers: {
        q1: "Override work answer",
        platforms: ["TikTok"],
        otherPlatform: "",
        goal: "authority",
      },
    });

    expect(provider.calls[0]).toMatchObject({
      language: "German",
      platforms: ["TikTok"],
      goal: "authority",
    });
    expect(provider.calls[0].answers.q1).toBe("Override work answer");
    expect(await service.getProfile(ALICE.id)).toEqual(before);
  });
});
