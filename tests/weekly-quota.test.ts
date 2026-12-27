import { describe, expect, it } from "vitest";

import {
  ConflictError,
  QuotaExhaustedError,
  TransientGenerationError,
  ValidationError,
} from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { DeterministicContentProvider } from "@/lib/sonder/providers";
import {
  createSonderService,
  type RetryOptions,
} from "@/lib/sonder/service";
import type { ContentDirectionDraft } from "@/lib/sonder/types";

const NOW = new Date("2026-01-15T10:00:00.000Z");

const ALICE = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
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
    platforms?: ("Instagram" | "TikTok" | "YouTube" | "LinkedIn" | "X" | "Facebook" | "Threads" | "Pinterest" | "Newsletter" | "Blog")[];
    otherPlatform?: string;
    goal?: "audience" | "authority" | "educate" | "entertain" | "community" | "customers" | "";
  } = {},
) {
  await service.ensureProfile(ALICE);
  await service.updateAnswers(ALICE.id, {
    language: "match_answers",
    answers: {
      q1: "I help solo creators publish consistently without burning out.",
      q2: "Independent creators who want a calmer publishing routine.",
      q3: "Practical ideas and repeatable weekly systems they can use right away.",
      q4: "I have built content routines for my own studio for six years.",
      platforms: overrides.platforms ?? ["Instagram", "Newsletter"],
      otherPlatform: overrides.otherPlatform ?? " Substack ",
      goal: overrides.goal ?? "educate",
      notes: "Prefer practical, specific ideas.",
    },
  });
}

describe("Weekly Quota suggestion", () => {
  it("suggests a Weekly Quota from the Creator's selected platforms and goal without persisting it", async () => {
    const provider = new FakeContentProvider({
      quotaResponses: [
        {
          suggested: 5,
          reason: "Four platforms and an education goal support a steady five pieces a week.",
        },
      ],
    });
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service);

    const suggestion = await service.suggestWeeklyQuota(ALICE.id);

    expect(suggestion).toEqual({
      suggested: 5,
      reason:
        "Four platforms and an education goal support a steady five pieces a week.",
    });
    expect(provider.quotaCalls).toEqual([
      {
        platforms: ["Instagram", "Newsletter", "Substack"],
        goal: "educate",
      },
    ]);
    expect(await service.getProfile(ALICE.id)).toMatchObject({
      weeklyQuota: null,
      onboardedAt: null,
      onboardedLocalDay: null,
    });
    expect(await service.getActiveDirections(ALICE.id)).toEqual([]);
  });

  it("implements the deterministic platform and goal suggestion", async () => {
    const provider = new DeterministicContentProvider();

    expect(
      await provider.suggestWeeklyQuota({
        platforms: ["Instagram", "Newsletter", "Substack"],
        goal: "educate",
      }),
    ).toEqual({
      suggested: 4,
      reason: "Suggested for educating across 3 platforms.",
    });

    expect(
      await provider.suggestWeeklyQuota({
        platforms: ["LinkedIn"],
        goal: "customers",
      }),
    ).toEqual({
      suggested: 1,
      reason: "Suggested for attracting customers across 1 platform.",
    });

    expect(
      await provider.suggestWeeklyQuota({
        platforms: ["Instagram", "TikTok", "YouTube", "X"],
        goal: "audience",
      }),
    ).toEqual({
      suggested: 5,
      reason: "Suggested for building an audience across 4 platforms.",
    });

    expect(await provider.suggestWeeklyQuota({ platforms: [], goal: "" })).toEqual({
      suggested: 3,
      reason: "Suggested for your goal across 0 platforms.",
    });
  });

  it("clamps provider suggestions to 1-7 and falls back when provider output is invalid", async () => {
    const provider = new FakeContentProvider({
      quotaResponses: [
        { suggested: 9, reason: "Ambitious week." },
        { suggested: 0, reason: "Very light week." },
        { suggested: "five" as never, reason: "" },
      ],
    });
    const { service } = createTestService({ provider });
    await seedOnboardingAnswers(service, {
      platforms: ["Instagram", "YouTube", "TikTok", "X"],
      otherPlatform: "",
      goal: "audience",
    });

    expect(await service.suggestWeeklyQuota(ALICE.id)).toEqual({
      suggested: 7,
      reason: "Ambitious week.",
    });
    expect(await service.suggestWeeklyQuota(ALICE.id)).toEqual({
      suggested: 1,
      reason: "Very light week.",
    });
    // Invalid provider output falls back to the deterministic suggestion.
    expect(await service.suggestWeeklyQuota(ALICE.id)).toEqual({
      suggested: 5,
      reason: "Suggested for building an audience across 4 platforms.",
    });
  });

  it("retries transient provider failures with backoff and surfaces a clear persistent failure", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      quotaResponses: [
        new TransientGenerationError("Gemini is busy."),
        new TransientGenerationError("Gemini is busy."),
        { suggested: 4, reason: "A realistic four pieces a week." },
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

    await expect(service.suggestWeeklyQuota(ALICE.id)).resolves.toEqual({
      suggested: 4,
      reason: "A realistic four pieces a week.",
    });
    expect(provider.quotaCalls).toHaveLength(3);
    expect(delays).toEqual([250, 500]);

    const failingProvider = new FakeContentProvider({
      quotaResponses: [
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
        new TransientGenerationError("Busy."),
      ],
    });
    const failing = createTestService({
      provider: failingProvider,
      retry: {
        sleep: async () => undefined,
      },
    });
    await seedOnboardingAnswers(failing.service);

    await expect(
      failing.service.suggestWeeklyQuota(ALICE.id),
    ).rejects.toMatchObject({
      code: "GENERATION_ERROR",
      message:
        "Sonder couldn't suggest a Weekly Quota right now. Pick a number from 1 to 7 or try again.",
    });
    expect(failingProvider.quotaCalls).toHaveLength(3);
    expect(await failing.service.getProfile(ALICE.id)).toMatchObject({
      weeklyQuota: null,
      onboardedAt: null,
    });
  });

  it("does not retry when the content generation quota is exhausted", async () => {
    const delays: number[] = [];
    const provider = new FakeContentProvider({
      quotaResponses: [
        new QuotaExhaustedError("Content generation quota is exhausted."),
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

    await expect(service.suggestWeeklyQuota(ALICE.id)).rejects.toBeInstanceOf(
      QuotaExhaustedError,
    );
    expect(provider.quotaCalls).toHaveLength(1);
    expect(delays).toEqual([]);
  });
});

async function insertActiveDirection(
  repo: MemoryRepository,
  creatorId: string,
  index: number,
) {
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

describe("Completing onboarding and Weekly Quota persistence", () => {
  it("completes onboarding, sets the quota, timezone, completion timestamp, and local day", async () => {
    const completionNow = new Date("2026-01-15T23:30:00.000Z");
    const { service } = createTestService({ now: completionNow });
    await seedOnboardingAnswers(service);
    const active = await service.approveDirections(
      ALICE.id,
      PROPOSED.slice(0, 3),
    );
    const before = await service.getProfile(ALICE.id);

    const completed = await service.completeOnboarding(ALICE.id, {
      quota: 5,
      timezone: "Asia/Tokyo",
    });

    expect(completed).toMatchObject({
      weeklyQuota: 5,
      onboardedAt: completionNow.toISOString(),
      onboardedLocalDay: "2026-01-16",
      timezone: "Asia/Tokyo",
      updatedAt: completionNow.toISOString(),
    });
    expect(completed.answers).toEqual(before?.answers);
    expect(completed.language).toBe(before?.language);
    expect(await service.getProfile(ALICE.id)).toEqual(completed);
    expect(await service.isOnboardingComplete(ALICE.id)).toBe(true);
    expect(await service.assertCanGenerateDeck(ALICE.id)).toEqual(active);
  });

  it("rejects completing onboarding again and preserves original completion metadata", async () => {
    const { service, setNow } = createTestService({
      now: new Date("2026-01-15T23:30:00.000Z"),
    });
    await seedOnboardingAnswers(service);
    await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));
    const completed = await service.completeOnboarding(ALICE.id, {
      quota: 5,
      timezone: "Asia/Tokyo",
    });

    setNow(new Date("2026-02-01T12:00:00.000Z"));
    await expect(
      service.completeOnboarding(ALICE.id, { quota: 2, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(await service.getProfile(ALICE.id)).toEqual(completed);
  });

  it("rejects completion when active Content Directions are not 3-5", async () => {
    const { service, repo } = createTestService();
    await seedOnboardingAnswers(service);

    await expect(
      service.completeOnboarding(ALICE.id, { quota: 3, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);

    await insertActiveDirection(repo, ALICE.id, 1);
    await insertActiveDirection(repo, ALICE.id, 2);
    await expect(
      service.completeOnboarding(ALICE.id, { quota: 3, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);

    await repo.insertContentDirection({
      id: "manual-third",
      creatorId: ALICE.id,
      name: "Manual 3",
      description: "Manual lane 3.",
      status: "active",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      retiredAt: null,
    });
    await repo.insertContentDirection({
      id: "manual-fourth",
      creatorId: ALICE.id,
      name: "Manual 4",
      description: "Manual lane 4.",
      status: "active",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      retiredAt: null,
    });
    await repo.insertContentDirection({
      id: "manual-fifth",
      creatorId: ALICE.id,
      name: "Manual 5",
      description: "Manual lane 5.",
      status: "active",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      retiredAt: null,
    });
    await repo.insertContentDirection({
      id: "manual-sixth",
      creatorId: ALICE.id,
      name: "Manual 6",
      description: "Manual lane 6.",
      status: "active",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      retiredAt: null,
    });

    await expect(
      service.completeOnboarding(ALICE.id, { quota: 3, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await service.getProfile(ALICE.id)).toMatchObject({
      weeklyQuota: null,
      onboardedAt: null,
      onboardedLocalDay: null,
      timezone: null,
    });
  });

  it("rejects completion until all Onboarding Questions, platforms, and goal are complete", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);
    await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));

    await service.updateAnswers(ALICE.id, { answers: { q4: "" } });
    await expect(
      service.completeOnboarding(ALICE.id, { quota: 3, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);

    await service.updateAnswers(ALICE.id, {
      answers: {
        q4: "I have built content routines for six years.",
        platforms: [],
        otherPlatform: "",
      },
    });
    await expect(
      service.completeOnboarding(ALICE.id, { quota: 3, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);

    await service.updateAnswers(ALICE.id, {
      answers: { platforms: ["Instagram"], goal: "" },
    });
    await expect(
      service.completeOnboarding(ALICE.id, { quota: 3, timezone: "UTC" }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await service.getProfile(ALICE.id)).toMatchObject({
      weeklyQuota: null,
      onboardedAt: null,
      onboardedLocalDay: null,
      timezone: null,
    });
  });

  it("validates quota 1-7 and timezone server-side before completing", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);
    await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));
    const before = await service.getProfile(ALICE.id);

    for (const quota of [0, 8, 2.5, "3", null]) {
      await expect(
        service.completeOnboarding(ALICE.id, {
          quota: quota as never,
          timezone: "UTC",
        }),
      ).rejects.toBeInstanceOf(ValidationError);
    }
    for (const timezone of ["Mars/Olympus_Mons", "", "  "]) {
      await expect(
        service.completeOnboarding(ALICE.id, { quota: 3, timezone }),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    expect(await service.getProfile(ALICE.id)).toEqual(before);
  });

  it("gates deck generation until onboarding is complete", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);
    await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));

    await expect(service.assertCanGenerateDeck(ALICE.id)).rejects.toBeInstanceOf(
      ValidationError,
    );

    await service.completeOnboarding(ALICE.id, {
      quota: 3,
      timezone: "America/New_York",
    });

    expect(await service.assertCanGenerateDeck(ALICE.id)).toHaveLength(3);
  });

  it("persists Settings Weekly Quota edits immediately for the current local week", async () => {
    const { service, setNow } = createTestService({
      now: new Date("2026-01-15T10:00:00.000Z"),
    });
    await seedOnboardingAnswers(service);
    await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));
    const completed = await service.completeOnboarding(ALICE.id, {
      quota: 3,
      timezone: "America/New_York",
    });

    expect(await service.getCurrentWeekQuota(ALICE.id)).toEqual({
      weeklyQuota: 3,
      weekStart: "2026-01-12",
      weekEnd: "2026-01-18",
    });

    const later = new Date("2026-01-16T15:00:00.000Z");
    setNow(later);
    const updated = await service.setWeeklyQuota(ALICE.id, 6);

    expect(updated).toMatchObject({
      weeklyQuota: 6,
      onboardedAt: completed.onboardedAt,
      onboardedLocalDay: completed.onboardedLocalDay,
      timezone: "America/New_York",
      updatedAt: later.toISOString(),
    });
    expect(await service.getCurrentWeekQuota(ALICE.id)).toEqual({
      weeklyQuota: 6,
      weekStart: "2026-01-12",
      weekEnd: "2026-01-18",
    });

    // Sunday 23:30 in New York is still the same local Monday-Sunday week
    // even though it is already Monday in UTC.
    setNow(new Date("2026-01-19T04:30:00.000Z"));
    expect(await service.getCurrentWeekQuota(ALICE.id)).toEqual({
      weeklyQuota: 6,
      weekStart: "2026-01-12",
      weekEnd: "2026-01-18",
    });

    setNow(new Date("2026-01-19T05:30:00.000Z"));
    expect(await service.getCurrentWeekQuota(ALICE.id)).toEqual({
      weeklyQuota: 6,
      weekStart: "2026-01-19",
      weekEnd: "2026-01-25",
    });
  });

  it("rejects out-of-range Settings quota edits and leaves the profile unchanged", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);
    await service.approveDirections(ALICE.id, PROPOSED.slice(0, 3));
    await service.completeOnboarding(ALICE.id, {
      quota: 4,
      timezone: "Europe/London",
    });
    const before = await service.getProfile(ALICE.id);

    for (const quota of [0, 8, -1, 2.5, "5", null, undefined]) {
      await expect(
        service.setWeeklyQuota(ALICE.id, quota),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    expect(await service.getProfile(ALICE.id)).toEqual(before);
    expect((await service.getCurrentWeekQuota(ALICE.id)).weeklyQuota).toBe(4);
  });

  it("does not set onboardedAt when a quota is saved before completion", async () => {
    const { service } = createTestService();
    await seedOnboardingAnswers(service);

    const updated = await service.setWeeklyQuota(ALICE.id, 2);

    expect(updated.weeklyQuota).toBe(2);
    expect(updated.onboardedAt).toBeNull();
    expect(updated.onboardedLocalDay).toBeNull();
    expect(await service.isOnboardingComplete(ALICE.id)).toBe(false);
  });
});
