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
  type ContentProvider,
  type DirectionProposalInput,
} from "./providers";
import type { SonderRepository } from "./repository";
import {
  MAX_CONTENT_DIRECTIONS,
  MIN_CONTENT_DIRECTIONS,
  type ContentDirection,
  type ContentDirectionDraft,
  type CreatorProfile,
  type LanguagePreference,
  type OnboardingAnswers,
  type SessionUser,
} from "./types";
import {
  createEmptyAnswers,
  normalizeAnswers,
  selectedPlatforms,
  validateContentDirectionDrafts,
  validateLanguage,
  validateSessionUser,
  validateTimezone,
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
    isOnboardingComplete,
    proposeDirections,
    approveDirections,
    getActiveDirections,
    assertCanGenerateDeck,
  };
}

export type SonderService = ReturnType<typeof createSonderService>;
