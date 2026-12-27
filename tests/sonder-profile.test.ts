import { describe, expect, it } from "vitest";

import { NotFoundError, ValidationError } from "@/lib/sonder/errors";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import { LOCAL_CREATOR_USER } from "@/lib/supabase/config";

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

function createTestService(now = NOW) {
  const repo = new MemoryRepository();
  const service = createSonderService({
    repo,
    clock: () => now,
    ids: () => "fixed-id",
  });
  return { repo, service };
}

describe("Creator profile use cases", () => {
  it("creates a blank profile once for a signed-in Creator", async () => {
    const { service } = createTestService();

    const created = await service.ensureProfile(ALICE);
    expect(created).toEqual({
      id: ALICE.id,
      email: ALICE.email,
      name: ALICE.name,
      language: "match_answers",
      answers: {
        q1: "",
        q2: "",
        q3: "",
        q4: "",
        platforms: [],
        otherPlatform: "",
        goal: "",
        notes: "",
      },
      weeklyQuota: null,
      onboardedAt: null,
      onboardedLocalDay: null,
      timezone: null,
      remindersEnabled: false,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });

    const again = await service.ensureProfile(ALICE);
    expect(again).toEqual(created);
    expect(await service.getProfile(ALICE.id)).toEqual(created);
    expect(await service.getProfile(BOB.id)).toBeNull();
  });

  it("accepts the deterministic local Creator through the same seam", async () => {
    const { service } = createTestService();

    const profile = await service.ensureProfile(LOCAL_CREATOR_USER);
    expect(profile.id).toBe(LOCAL_CREATOR_USER.id);
    expect(profile.email).toBe(LOCAL_CREATOR_USER.email);
    expect(await service.isOnboardingComplete(profile.id)).toBe(false);
  });

  it("persists language and validated Onboarding Answers without completing onboarding", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    const updated = await service.updateAnswers(ALICE.id, {
      language: "Spanish",
      answers: {
        q1: "I help solo builders ship calmer software.",
        q2: "Indie founders who are overwhelmed by launch checklists.",
        q3: "A repeatable weekly cadence without burnout.",
        q4: "I have shipped six products alone.",
        platforms: ["Instagram", "Newsletter"],
        otherPlatform: " Substack ",
        goal: "authority",
        notes: "Prefer practical, specific ideas.",
      },
    });

    expect(updated.language).toBe("Spanish");
    expect(updated.answers).toEqual({
      q1: "I help solo builders ship calmer software.",
      q2: "Indie founders who are overwhelmed by launch checklists.",
      q3: "A repeatable weekly cadence without burnout.",
      q4: "I have shipped six products alone.",
      platforms: ["Instagram", "Newsletter"],
      otherPlatform: "Substack",
      goal: "authority",
      notes: "Prefer practical, specific ideas.",
    });
    expect(updated.onboardedAt).toBeNull();

    const persisted = await service.updateAnswers(ALICE.id, {
      answers: { notes: "Updated note." },
    });
    expect(persisted.answers.notes).toBe("Updated note.");
    expect(persisted.answers.q1).toBe(
      "I help solo builders ship calmer software.",
    );
    expect(persisted.language).toBe("Spanish");
  });

  it("changes language with setLanguage and updateLanguage", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    expect((await service.setLanguage(ALICE.id, "Japanese")).language).toBe(
      "Japanese",
    );
    expect(
      (await service.updateLanguage(ALICE.id, "match_answers")).language,
    ).toBe("match_answers");
    await expect(
      service.setLanguage(ALICE.id, "Klingon" as never),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("reports and validates an IANA timezone", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    const updated = await service.reportTimezone(ALICE.id, "America/New_York");
    expect(updated.timezone).toBe("America/New_York");

    await expect(
      service.reportTimezone(ALICE.id, "Mars/Olympus_Mons"),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("returns persisted onboarding answers and incomplete state before directions and quota", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    const initial = await service.getOnboardingState(ALICE.id);
    expect(initial.isComplete).toBe(false);
    expect(initial.profile.language).toBe("match_answers");
    expect(initial.profile.answers).toEqual({
      q1: "",
      q2: "",
      q3: "",
      q4: "",
      platforms: [],
      otherPlatform: "",
      goal: "",
      notes: "",
    });
    expect(initial.profile.onboardedAt).toBeNull();

    await service.updateAnswers(ALICE.id, {
      language: "French",
      answers: {
        q1: "I teach ceramicists how to price their work.",
        q2: "Independent studio potters.",
        q3: "Pricing scripts they can reuse.",
        q4: "Ten years running a profitable studio.",
        platforms: ["Instagram", "YouTube"],
        otherPlatform: "Substack",
        goal: "customers",
        notes: "Focus on seasonal drops.",
      },
    });

    const saved = await service.getOnboardingState(ALICE.id);
    expect(saved.isComplete).toBe(false);
    expect(saved.profile.onboardedAt).toBeNull();
    expect(saved.profile.language).toBe("French");
    expect(saved.profile.answers.q1).toBe(
      "I teach ceramicists how to price their work.",
    );
    expect(saved.profile.answers.platforms).toEqual(["Instagram", "YouTube"]);
    expect(saved.profile.answers.otherPlatform).toBe("Substack");
    expect(saved.profile.answers.goal).toBe("customers");
    expect(saved.profile.answers.notes).toBe("Focus on seasonal drops.");
  });

  it("rejects invalid Onboarding Answers shapes", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    await expect(
      service.updateAnswers(ALICE.id, {
        answers: { platforms: ["Myspace" as never] },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      service.updateAnswers(ALICE.id, {
        answers: { goal: "world_domination" as never },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      service.updateAnswers(ALICE.id, {
        answers: { platforms: "Instagram" as never },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("keeps persisted answers and language intact when a save is rejected", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    await service.updateAnswers(ALICE.id, {
      language: "German",
      answers: {
        q1: "Saved work",
        platforms: ["LinkedIn"],
        goal: "audience",
      },
    });

    await expect(
      service.updateAnswers(ALICE.id, {
        language: "Klingon" as never,
        answers: { q1: "Should not stick" },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.updateAnswers(ALICE.id, {
        answers: { q1: "Should not stick", platforms: ["Myspace" as never] },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.updateAnswers(ALICE.id, {
        answers: { q1: 42 as never },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.setLanguage(ALICE.id, "Elvish" as never),
    ).rejects.toBeInstanceOf(ValidationError);

    const state = await service.getOnboardingState(ALICE.id);
    expect(state.profile.language).toBe("German");
    expect(state.profile.answers.q1).toBe("Saved work");
    expect(state.profile.answers.platforms).toEqual(["LinkedIn"]);
    expect(state.profile.answers.goal).toBe("audience");
  });

  it("requires an existing profile before updates", async () => {
    const { service } = createTestService();

    await expect(service.setLanguage(ALICE.id, "English")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      service.reportTimezone(ALICE.id, "Europe/London"),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await service.isOnboardingComplete(ALICE.id)).toBe(false);
  });

  it("isolates one Creator's profile from another Creator's updates", async () => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);
    await service.ensureProfile(BOB);

    await service.updateAnswers(ALICE.id, {
      language: "French",
      answers: {
        q1: "Alice's work",
        platforms: ["LinkedIn"],
        goal: "audience",
      },
    });
    await service.reportTimezone(ALICE.id, "Europe/Paris");

    const alice = await service.getProfile(ALICE.id);
    const bob = await service.getProfile(BOB.id);

    expect(alice?.language).toBe("French");
    expect(alice?.answers.q1).toBe("Alice's work");
    expect(alice?.timezone).toBe("Europe/Paris");

    expect(bob?.language).toBe("match_answers");
    expect(bob?.answers.q1).toBe("");
    expect(bob?.answers.platforms).toEqual([]);
    expect(bob?.timezone).toBeNull();
  });
});
