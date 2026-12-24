import {
  ConflictError,
  GenerationError,
  NotFoundError,
  QuotaExhaustedError,
  TransientGenerationError,
  ValidationError,
} from "./errors";
import { effectiveLanguage } from "./language";
import {
  DeterministicContentProvider,
  suggestDeterministicWeeklyQuota,
  type ContentProvider,
  type DirectionProposalInput,
  type WeeklyQuotaSuggestionInput,
} from "./providers";
import type { SonderRepository } from "./repository";
import { isoWeekRange, localDayString } from "./time";
import {
  MAX_CONTENT_DIRECTIONS,
  MIN_CONTENT_DIRECTIONS,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  type ContentDirection,
  type ContentDirectionDraft,
  type CreatorProfile,
  type LanguagePreference,
  type OnboardingAnswers,
  type SessionUser,
  type WeeklyQuotaSuggestion,
} from "./types";
import {
  createEmptyAnswers,
  normalizeAnswers,
  selectedPlatforms,
  validateContentDirectionDrafts,
  validateLanguage,
  validateSessionUser,
  validateTimezone,
  validateWeeklyQuota,
} from "./validation";

export type SonderClock = () => Date;
export type IdGenerator = () => string;

export type RetryOptions = {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (delayMs: number) => Promise<void>;
};

export type SonderServiceDeps = {
  repo: SonderRepository;
  provider?: ContentProvider;
  clock?: SonderClock;
  ids?: IdGenerator;
  retry?: RetryOptions;
};

export type UpdateAnswersInput = {
  language?: LanguagePreference;
  answers?: Partial<OnboardingAnswers>;
};

export type ProposeDirectionsOverrides = {
  language?: LanguagePreference;
  answers?: Partial<OnboardingAnswers>;
};

const DEFAULT_RETRY_ATTEMPTS = 3;
const DEFAULT_RETRY_BASE_DELAY_MS = 250;

export function createSonderService(deps: SonderServiceDeps) {
  const { repo } = deps;
  const provider = deps.provider ?? new DeterministicContentProvider();
  const clock: SonderClock = deps.clock ?? (() => new Date());
  const ids: IdGenerator =
    deps.ids ?? (() => globalThis.crypto.randomUUID());
  const retryMaxAttempts = Math.max(
    1,
    Math.floor(deps.retry?.maxAttempts ?? DEFAULT_RETRY_ATTEMPTS),
  );
  const retryBaseDelayMs = Math.max(
    0,
    deps.retry?.baseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
  );
  const sleep =
    deps.retry?.sleep ??
    ((delayMs: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, delayMs);
      }));

  const nowIso = () => clock().toISOString();

  async function withGenerationRetry<T>(
    operation: () => Promise<T>,
    persistentFailureMessage: string,
  ): Promise<T> {
    for (let attempt = 1; attempt <= retryMaxAttempts; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        if (error instanceof QuotaExhaustedError) {
          throw error;
        }
        if (error instanceof TransientGenerationError) {
          if (attempt >= retryMaxAttempts) {
            throw new GenerationError(persistentFailureMessage);
          }
          const delay = retryBaseDelayMs * 2 ** (attempt - 1);
          await sleep(delay);
          continue;
        }
        if (error instanceof GenerationError) {
          throw error;
        }
        throw new GenerationError(persistentFailureMessage);
      }
    }
    throw new GenerationError(persistentFailureMessage);
  }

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

  function assertOnboardingAnswersComplete(answers: OnboardingAnswers): void {
    if (
      !answers.q1.trim() ||
      !answers.q2.trim() ||
      !answers.q3.trim() ||
      !answers.q4.trim()
    ) {
      throw new ValidationError(
        "Answer all four Onboarding Questions before completing onboarding.",
      );
    }
    if (selectedPlatforms(answers).length === 0) {
      throw new ValidationError(
        "Select at least one publishing platform before completing onboarding.",
      );
    }
    if (!answers.goal) {
      throw new ValidationError(
        "Choose a primary goal before completing onboarding.",
      );
    }
  }

  async function completeOnboarding(
    creatorId: string,
    input: { quota: unknown; timezone: unknown },
  ): Promise<CreatorProfile> {
    const profile = await requireProfile(creatorId);
    const quota = validateWeeklyQuota(input?.quota);
    const timezone = validateTimezone(input?.timezone);
    assertOnboardingAnswersComplete(profile.answers);
    const active = await getActiveDirections(creatorId);
    if (
      active.length < MIN_CONTENT_DIRECTIONS ||
      active.length > MAX_CONTENT_DIRECTIONS
    ) {
      throw new ValidationError(
        `Approve ${MIN_CONTENT_DIRECTIONS} to ${MAX_CONTENT_DIRECTIONS} Content Directions before completing onboarding; this Creator has ${active.length} active.`,
      );
    }

    const now = clock();
    return repo.updateProfile({
      ...profile,
      weeklyQuota: quota,
      onboardedAt: now.toISOString(),
      onboardedLocalDay: localDayString(now, timezone),
      timezone,
      updatedAt: now.toISOString(),
    });
  }

  async function setWeeklyQuota(
    creatorId: string,
    quota: unknown,
  ): Promise<CreatorProfile> {
    const validated = validateWeeklyQuota(quota);
    const profile = await requireProfile(creatorId);
    return repo.updateProfile({
      ...profile,
      weeklyQuota: validated,
      updatedAt: nowIso(),
    });
  }

  async function getCurrentWeekQuota(creatorId: string): Promise<{
    weeklyQuota: number | null;
    weekStart: string;
    weekEnd: string;
  }> {
    const profile = await requireProfile(creatorId);
    const timezone = profile.timezone ?? "UTC";
    const day = localDayString(clock(), timezone);
    const week = isoWeekRange(day);
    return {
      weeklyQuota: profile.weeklyQuota,
      weekStart: week.start,
      weekEnd: week.end,
    };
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

  async function proposeDirections(
    creatorId: string,
    overrides: ProposeDirectionsOverrides = {},
  ): Promise<ContentDirectionDraft[]> {
    const profile = await requireProfile(creatorId);
    const languagePreference =
      overrides.language === undefined
        ? profile.language
        : validateLanguage(overrides.language);
    const answers = normalizeAnswers(overrides.answers, profile.answers);
    const input: DirectionProposalInput = {
      answers,
      language: effectiveLanguage(languagePreference, answers),
      platforms: selectedPlatforms(answers),
      goal: answers.goal,
    };

    return withGenerationRetry(async () => {
      const proposed = await provider.proposeDirections(input);
      try {
        return validateContentDirectionDrafts(proposed);
      } catch (error) {
        throw new TransientGenerationError(
          error instanceof Error
            ? error.message
            : "The model returned invalid Content Directions.",
        );
      }
    }, "Sonder couldn't draft Content Directions right now. Please try again.");
  }

  function normalizeQuotaSuggestion(
    raw: unknown,
    input: WeeklyQuotaSuggestionInput,
  ): WeeklyQuotaSuggestion {
    const fallback = suggestDeterministicWeeklyQuota(input);
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return fallback;
    }
    const candidate = raw as Record<string, unknown>;
    if (
      typeof candidate.suggested !== "number" ||
      !Number.isFinite(candidate.suggested) ||
      !Number.isInteger(candidate.suggested) ||
      typeof candidate.reason !== "string" ||
      candidate.reason.trim().length === 0
    ) {
      return fallback;
    }
    return {
      suggested: Math.min(
        WEEKLY_QUOTA_MAX,
        Math.max(WEEKLY_QUOTA_MIN, candidate.suggested),
      ),
      reason: candidate.reason.trim().slice(0, 280),
    };
  }

  async function suggestWeeklyQuota(
    creatorId: string,
  ): Promise<WeeklyQuotaSuggestion> {
    const profile = await requireProfile(creatorId);
    const input: WeeklyQuotaSuggestionInput = {
      platforms: selectedPlatforms(profile.answers),
      goal: profile.answers.goal,
    };
    const raw = await withGenerationRetry(
      () => provider.suggestWeeklyQuota(input),
      "Sonder couldn't suggest a Weekly Quota right now. Pick a number from 1 to 7 or try again.",
    );
    return normalizeQuotaSuggestion(raw, input);
  }

  async function approveDirections(
    creatorId: string,
    drafts: unknown,
  ): Promise<ContentDirection[]> {
    await requireProfile(creatorId);
    const validated = validateContentDirectionDrafts(drafts);
    const previouslyActive = await repo.listContentDirections(creatorId, {
      status: "active",
    });
    const now = nowIso();

    for (const draft of validated) {
      const direction: ContentDirection = {
        id: ids(),
        creatorId,
        name: draft.name,
        description: draft.description,
        status: "active",
        createdAt: now,
        updatedAt: now,
        retiredAt: null,
      };
      await repo.insertContentDirection(direction);
    }

    for (const direction of previouslyActive) {
      await repo.retireContentDirection(creatorId, direction.id, now);
    }

    return repo.listContentDirections(creatorId, { status: "active" });
  }

  async function getActiveDirections(
    creatorId: string,
  ): Promise<ContentDirection[]> {
    return repo.listContentDirections(creatorId, { status: "active" });
  }

  async function assertCanGenerateDeck(
    creatorId: string,
  ): Promise<ContentDirection[]> {
    const profile = await requireProfile(creatorId);
    if (!profile.onboardedAt) {
      throw new ValidationError(
        "Complete onboarding before generating a Deck.",
      );
    }
    const active = await getActiveDirections(creatorId);
    if (
      active.length < MIN_CONTENT_DIRECTIONS ||
      active.length > MAX_CONTENT_DIRECTIONS
    ) {
      throw new ValidationError(
        `A Deck needs ${MIN_CONTENT_DIRECTIONS} to ${MAX_CONTENT_DIRECTIONS} active Content Directions; this Creator has ${active.length}.`,
      );
    }
    return active;
  }

  return {
    ensureProfile,
    getProfile,
    getOnboardingState,
    updateAnswers,
    setLanguage,
    updateLanguage: setLanguage,
    reportTimezone,
    completeOnboarding,
    setWeeklyQuota,
    getCurrentWeekQuota,
    isOnboardingComplete,
    proposeDirections,
    suggestWeeklyQuota,
    approveDirections,
    getActiveDirections,
    assertCanGenerateDeck,
  };
}

export type SonderService = ReturnType<typeof createSonderService>;
