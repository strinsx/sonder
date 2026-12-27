import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionUser } from "@/lib/sonder/types";
import type { SonderService } from "@/lib/sonder/service";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  cookies: vi.fn(),
  createSupabaseServerClient: vi.fn(),
}));

const state = vi.hoisted(() => ({
  user: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "alice@example.com",
    name: "Alice",
  } satisfies SessionUser,
  service: null as SonderService | null,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: async () => state.user,
}));

vi.mock("@/lib/sonder/runtime", () => ({
  getSonderService: async () => {
    if (!state.service) {
      throw new Error("Test service was not configured.");
    }
    return state.service;
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

import { signOutAction } from "@/app/actions/auth";
import {
  applyDirectionRefreshAction,
  proposeDirectionRefreshAction,
} from "@/app/actions/direction-refresh";
import {
  subscribePushAction,
  unsubscribePushAction,
} from "@/app/actions/reminders";
import {
  completeOnboardingAction,
  saveOnboardingAnswersAction,
  saveOnboardingDraftAction,
} from "@/app/actions/onboarding";
import {
  updateLanguageAction,
  updateWeeklyQuotaAction,
} from "@/app/actions/settings";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import { LOCAL_SESSION_COOKIE } from "@/lib/supabase/config";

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

const ANSWERS = {
  q1: "I help solo creators publish consistently without burning out.",
  q2: "Independent creators who want a calmer publishing routine.",
  q3: "Practical ideas and repeatable weekly systems they can use right away.",
  q4: "I have built content routines for my own studio for six years.",
  platforms: ["Instagram", "Newsletter"] as (
    | "Instagram"
    | "Newsletter"
  )[],
  otherPlatform: "Substack",
  goal: "educate" as const,
  notes: "Prefer practical, specific ideas.",
};

const INITIAL_DIRECTIONS = [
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
    description: "Answers to the questions the audience is already asking.",
  },
];

const REFRESHED_DIRECTIONS = [
  {
    name: "Studio Notes",
    description: "Short reflections and decisions from ongoing projects.",
  },
  {
    name: "How-To Sessions",
    description: "Practical walkthroughs the audience can try today.",
  },
  {
    name: "Lessons Learned",
    description: "Honest takeaways from mistakes, experiments, and iterations.",
  },
  {
    name: "Behind the Scenes",
    description: "The routines, tools, and choices behind the work.",
  },
];

const PUSH_ENDPOINT = "https://fcm.googleapis.com/fcm/send/settings-actions-device";
const PUSH_KEYS = { p256dh: "BAsMDQ4PEBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4_QEFCQ0RFRkdISUo", auth: "CgsMDQ4PEBESExQVFhcYGQ" };

const originalEnv = {
  localMode: process.env.SONDER_LOCAL_MODE,
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function createTestService(
  options: { responses?: unknown[] } = {},
): { service: SonderService; repo: MemoryRepository } {
  const repo = new MemoryRepository();
  let idCounter = 0;
  const service = createSonderService({
    repo,
    provider: new FakeContentProvider({
      responses: options.responses as never,
    }),
    clock: () => NOW,
    ids: () => `settings-id-${++idCounter}`,
  });
  return { service, repo };
}

async function seedOnboarded(service: SonderService) {
  await service.ensureProfile(ALICE);
  await service.updateAnswers(ALICE.id, { answers: ANSWERS });
  const active = await service.approveDirections(
    ALICE.id,
    INITIAL_DIRECTIONS.slice(0, 3),
  );
  await service.completeOnboarding(ALICE.id, {
    quota: 3,
    timezone: "UTC",
  });
  return active;
}

beforeEach(() => {
  process.env.SONDER_LOCAL_MODE = "1";
  state.user = ALICE;
  mocks.revalidatePath.mockReset();
  mocks.redirect.mockReset();
  mocks.cookies.mockReset();
  mocks.createSupabaseServerClient.mockReset();
});

afterEach(() => {
  state.service = null;
  restoreEnv("SONDER_LOCAL_MODE", originalEnv.localMode);
  restoreEnv("NEXT_PUBLIC_SUPABASE_URL", originalEnv.url);
  restoreEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", originalEnv.anonKey);
});

describe("Settings server actions at the server boundary", () => {
  it("persists valid language preferences and rejects unsupported values", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);
    state.service = service;

    for (const language of ["match_answers", "Spanish", "Japanese"]) {
      const result = await updateLanguageAction(language);
      expect(result).toEqual({ ok: true, data: { language } });
      expect((await service.getProfile(ALICE.id))?.language).toBe(language);
    }
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/onboarding");

    const before = await service.getProfile(ALICE.id);
    for (const invalid of ["Klingon", "", null, 42, undefined]) {
      const result = await updateLanguageAction(invalid);
      expect(result).toMatchObject({
        ok: false,
        code: "VALIDATION_ERROR",
      });
    }
    expect(await service.getProfile(ALICE.id)).toEqual(before);
  });

  it("persists partial onboarding drafts without completing onboarding", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);
    state.service = service;

    const first = await saveOnboardingDraftAction({
      language: "Spanish",
      answers: {
        q1: "I help solo creators publish consistently.",
        platforms: ["Instagram"],
      },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data).toMatchObject({
      language: "Spanish",
      answers: {
        q1: "I help solo creators publish consistently.",
        q2: "",
        platforms: ["Instagram"],
      },
      onboardedAt: null,
      onboardedLocalDay: null,
      weeklyQuota: null,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/onboarding");

    // A later partial draft keeps earlier answers and never sets completion
    // metadata.
    const second = await saveOnboardingDraftAction({
      answers: { q2: "Independent creators who want a calmer routine." },
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.data).toMatchObject({
      language: "Spanish",
      answers: {
        q1: "I help solo creators publish consistently.",
        q2: "Independent creators who want a calmer routine.",
        platforms: ["Instagram"],
      },
      onboardedAt: null,
      weeklyQuota: null,
    });

    const beforeInvalid = await service.getProfile(ALICE.id);
    const invalidInputs: unknown[] = [
      null,
      [],
      {},
      { language: "Klingon" },
      { answers: null },
      { answers: { q1: 42 } },
    ];
    for (const invalid of invalidInputs) {
      const result = await saveOnboardingDraftAction(invalid as never);
      expect(result).toMatchObject({
        ok: false,
        code: "VALIDATION_ERROR",
      });
    }
    expect(await service.getProfile(ALICE.id)).toEqual(beforeInvalid);
  });

  it("rejects onboarding completion and draft saves after onboarding is complete", async () => {
    const { service } = createTestService();
    await seedOnboarded(service);
    state.service = service;
    const before = await service.getProfile(ALICE.id);

    const complete = await completeOnboardingAction({
      quota: 6,
      timezone: "UTC",
    });
    expect(complete).toMatchObject({ ok: false, code: "CONFLICT" });

    const draft = await saveOnboardingAnswersAction({
      language: "French",
      answers: ANSWERS,
    });
    expect(draft).toMatchObject({ ok: false, code: "CONFLICT" });

    const partialDraft = await saveOnboardingDraftAction({
      language: "French",
      answers: { q1: "A late edit that must not overwrite setup." },
    });
    expect(partialDraft).toMatchObject({ ok: false, code: "CONFLICT" });

    expect(await service.getProfile(ALICE.id)).toEqual(before);
  });

  it("persists every Weekly Quota from 1 to 7 and rejects out-of-range edits", async () => {
    const { service } = createTestService();
    await seedOnboarded(service);
    state.service = service;

    for (const quota of [1, 2, 3, 4, 5, 6, 7]) {
      const result = await updateWeeklyQuotaAction(quota);
      expect(result).toEqual({ ok: true, data: { weeklyQuota: quota } });
      expect((await service.getProfile(ALICE.id))?.weeklyQuota).toBe(quota);
    }

    const before = await service.getProfile(ALICE.id);
    for (const invalid of [0, 8, -1, 2.5, "4", null, undefined]) {
      const result = await updateWeeklyQuotaAction(invalid);
      expect(result).toMatchObject({
        ok: false,
        code: "VALIDATION_ERROR",
      });
    }
    expect(await service.getProfile(ALICE.id)).toEqual(before);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/analytics");
  });

  it("proposes a Content Direction refresh without mutating until apply, then applies it", async () => {
    const { service } = createTestService({
      responses: [REFRESHED_DIRECTIONS],
    });
    const activeBefore = await seedOnboarded(service);
    const profileBefore = await service.getProfile(ALICE.id);
    state.service = service;

    const refreshedAnswers = {
      ...ANSWERS,
      q1: "I help solo creators publish consistently without burning out.",
      q4: "I have built content routines for my own studio for six years, calmly.",
    };
    const proposal = await proposeDirectionRefreshAction(refreshedAnswers);
    expect(proposal.ok).toBe(true);
    if (!proposal.ok) return;
    expect(proposal.data.proposedDirections).toEqual(REFRESHED_DIRECTIONS);
    expect(proposal.data.activeDirections).toEqual(activeBefore);

    // A proposal or a cancelled refresh leaves persisted state untouched.
    expect(await service.getProfile(ALICE.id)).toEqual(profileBefore);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(activeBefore);

    const invalid = await applyDirectionRefreshAction({
      answers: refreshedAnswers,
      proposedDirections: REFRESHED_DIRECTIONS,
      activeDecisions: activeBefore.map((direction, index) => ({
        id: direction.id,
        action: index === 0 ? "replace" : "keep",
      })),
      proposedDecisions: REFRESHED_DIRECTIONS.map((_, index) => ({
        index,
        action: "skip",
      })),
    });
    expect(invalid).toMatchObject({
      ok: false,
      code: "VALIDATION_ERROR",
    });
    expect(await service.getProfile(ALICE.id)).toEqual(profileBefore);
    expect(await service.getActiveDirections(ALICE.id)).toEqual(activeBefore);

    const applied = await applyDirectionRefreshAction({
      answers: refreshedAnswers,
      proposedDirections: REFRESHED_DIRECTIONS,
      activeDecisions: activeBefore.map((direction) => ({
        id: direction.id,
        action: "keep",
      })),
      proposedDecisions: REFRESHED_DIRECTIONS.map((_, index) => ({
        index,
        action: "skip",
      })),
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.data.activeDirections.map((item) => item.name)).toEqual(
      activeBefore.map((item) => item.name),
    );
    expect((await service.getProfile(ALICE.id))?.answers.q4).toBe(
      refreshedAnswers.q4,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/today");
  });

  it("enables and disables push reminders only for the owning Creator", async () => {
    const { service, repo } = createTestService();
    await service.ensureProfile(ALICE);
    await service.ensureProfile(BOB);
    const bobSubscription = await service.savePushSubscription(BOB.id, {
      endpoint: PUSH_ENDPOINT,
      keys: PUSH_KEYS,
    });
    state.service = service;

    // Alice cannot remove Bob's endpoint before she owns a matching row.
    const foreign = await unsubscribePushAction(PUSH_ENDPOINT);
    expect(foreign).toEqual({
      ok: true,
      data: {
        removed: false,
        subscriptionsRemaining: 0,
        remindersEnabled: false,
      },
    });
    expect(await repo.listPushSubscriptions(BOB.id)).toEqual([bobSubscription]);

    const invalid = await subscribePushAction({
      endpoint: "http://fcm.googleapis.com/fcm/send/insecure",
      keys: PUSH_KEYS,
    });
    expect(invalid).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(await service.listPushSubscriptions(ALICE.id)).toEqual([]);
    expect((await service.getProfile(ALICE.id))?.remindersEnabled).toBe(false);

    const subscribed = await subscribePushAction({
      endpoint: PUSH_ENDPOINT,
      keys: PUSH_KEYS,
    });
    expect(subscribed).toMatchObject({
      ok: true,
      data: {
        remindersEnabled: true,
        subscription: { endpoint: PUSH_ENDPOINT },
      },
    });
    expect(await service.listPushSubscriptions(ALICE.id)).toEqual([
      expect.objectContaining({ endpoint: PUSH_ENDPOINT }),
    ]);
    expect((await service.getProfile(ALICE.id))?.remindersEnabled).toBe(true);

    // Removing Alice's row never touches Bob's same-endpoint subscription.
    const removed = await unsubscribePushAction(PUSH_ENDPOINT);
    expect(removed).toEqual({
      ok: true,
      data: {
        removed: true,
        subscriptionsRemaining: 0,
        remindersEnabled: false,
      },
    });
    expect(await service.listPushSubscriptions(ALICE.id)).toEqual([]);
    expect(await repo.listPushSubscriptions(BOB.id)).toEqual([bobSubscription]);
    expect((await service.getProfile(ALICE.id))?.remindersEnabled).toBe(false);
  });

  it("logs out in local mode by clearing the session cookie and redirecting to sign-in", async () => {
    process.env.SONDER_LOCAL_MODE = "1";
    const set = vi.fn();
    mocks.cookies.mockResolvedValue({ set });

    await signOutAction();

    expect(set).toHaveBeenCalledWith(
      LOCAL_SESSION_COOKIE,
      "",
      expect.objectContaining({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      }),
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/sign-in");
  });

  it("logs out in Supabase mode through the server client and redirects", async () => {
    delete process.env.SONDER_LOCAL_MODE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    const signOut = vi.fn().mockResolvedValue({ error: null });
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: { signOut },
    });

    await signOutAction();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith("/sign-in");
  });
});
