import { ConflictError, NotFoundError } from "./errors";
import type { SonderRepository } from "./repository";
import type {
  CreatorProfile,
  LanguagePreference,
  OnboardingAnswers,
  SessionUser,
} from "./types";
import {
  createEmptyAnswers,
  normalizeAnswers,
  validateLanguage,
  validateSessionUser,
  validateTimezone,
} from "./validation";

export type SonderClock = () => Date;
export type IdGenerator = () => string;

export type SonderServiceDeps = {
  repo: SonderRepository;
  clock?: SonderClock;
  ids?: IdGenerator;
};

export type UpdateAnswersInput = {
  language?: LanguagePreference;
  answers?: Partial<OnboardingAnswers>;
};

export function createSonderService(deps: SonderServiceDeps) {
  const { repo } = deps;
  const clock: SonderClock = deps.clock ?? (() => new Date());
  const ids: IdGenerator =
    deps.ids ?? (() => globalThis.crypto.randomUUID());

  const nowIso = () => clock().toISOString();

  async function requireProfile(creatorId: string): Promise<CreatorProfile> {
    const profile = await repo.getProfile(creatorId);
    if (!profile) {
      throw new NotFoundError("Creator profile not found.");
    }
    return profile;
  }

  async function ensureProfile(user: SessionUser): Promise<CreatorProfile> {
    const sessionUser = validateSessionUser(user);
    const existing = await repo.getProfile(sessionUser.id);

    if (existing) {
      if (
        existing.email !== sessionUser.email ||
        existing.name !== sessionUser.name
      ) {
        return repo.updateProfile({
          ...existing,
          email: sessionUser.email,
          name: sessionUser.name,
          updatedAt: nowIso(),
        });
      }
      return existing;
    }

    const now = nowIso();
    const blank: CreatorProfile = {
      id: sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.name,
      language: "match_answers",
      answers: createEmptyAnswers(),
      weeklyQuota: null,
      onboardedAt: null,
      onboardedLocalDay: null,
      timezone: null,
      remindersEnabled: false,
      createdAt: now,
      updatedAt: now,
    };

    try {
      return await repo.createProfile(blank);
    } catch (error) {
      if (error instanceof ConflictError) {
        const raced = await repo.getProfile(sessionUser.id);
        if (raced) return raced;
      }
      throw error;
    }
  }

  async function getProfile(
    creatorId: string,
  ): Promise<CreatorProfile | null> {
    return repo.getProfile(creatorId);
  }

  async function updateAnswers(
    creatorId: string,
    input: UpdateAnswersInput,
  ): Promise<CreatorProfile> {
    const profile = await requireProfile(creatorId);
    const language =
      input.language === undefined
        ? profile.language
        : validateLanguage(input.language);
    const answers = normalizeAnswers(input.answers, profile.answers);

    return repo.updateProfile({
      ...profile,
      language,
      answers,
      updatedAt: nowIso(),
    });
  }

  async function setLanguage(
    creatorId: string,
    language: LanguagePreference,
  ): Promise<CreatorProfile> {
    const profile = await requireProfile(creatorId);
    return repo.updateProfile({
      ...profile,
      language: validateLanguage(language),
      updatedAt: nowIso(),
    });
  }

  async function reportTimezone(
    creatorId: string,
    timezone: string,
  ): Promise<CreatorProfile> {
    const profile = await requireProfile(creatorId);
    return repo.updateProfile({
      ...profile,
      timezone: validateTimezone(timezone),
      updatedAt: nowIso(),
    });
  }

  async function isOnboardingComplete(creatorId: string): Promise<boolean> {
    const profile = await repo.getProfile(creatorId);
    return Boolean(profile?.onboardedAt);
  }

  async function getOnboardingState(creatorId: string): Promise<{
    profile: CreatorProfile;
    isComplete: boolean;
  }> {
    const profile = await requireProfile(creatorId);
    return { profile, isComplete: Boolean(profile.onboardedAt) };
  }

  // Keeps the injected id generator available for the remaining use cases
  // that later tickets add to this service.
  void ids;

  return {
    ensureProfile,
    getProfile,
    getOnboardingState,
    updateAnswers,
    setLanguage,
    updateLanguage: setLanguage,
    reportTimezone,
    isOnboardingComplete,
  };
}

export type SonderService = ReturnType<typeof createSonderService>;
