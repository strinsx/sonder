import {
  ConflictError,
  DayFinalizedError,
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
  targetDirectionCounts,
  type ContentProvider,
  type DirectionProposalInput,
  type GenerateDeckInput,
  type WeeklyQuotaSuggestionInput,
} from "./providers";
import type { SonderRepository } from "./repository";
import {
  isoWeekRange,
  localDayString,
  nextLocalMidnight,
} from "./time";
import {
  MAX_CONTENT_DIRECTIONS,
  MAX_DECK_CARDS,
  MIN_CONTENT_DIRECTIONS,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  formatsForPlatform,
  type Commitment,
  type ContentDirection,
  type ContentDirectionDraft,
  type ContentFormat,
  type CreatorProfile,
  type DayOutcome,
  type Deck,
  type IdeaCard,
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

export type TodayTimezoneOptions = {
  timezone?: string;
};

export type TodayState = {
  localDay: string;
  timezone: string;
  now: string;
  deck: Deck | null;
  cards: IdeaCard[];
  commitment: Commitment | null;
  dayOutcome: DayOutcome | null;
  canLock: boolean;
  lockDisabledReason: string | null;
  canSkip: boolean;
  skipDisabledReason: string | null;
  directions: ContentDirection[];
  profile: CreatorProfile;
};

export type LockIdeaInput = {
  deckId: string;
  cardId: string;
  timezone?: string;
};

export type PublishCommitmentInput = {
  commitmentId: string;
  noteOrLink?: string | null;
};

export type SkipDayInput = {
  timezone?: string;
  commitmentId?: string | null;
};

type NormalizedDeckCard = {
  directionId: string;
  directionName: string;
  hook: string;
  angle: string;
  format: ContentFormat;
  platform: string;
};

const PERSISTENT_DECK_FAILURE_MESSAGE =
  "Sonder couldn't generate today's Deck right now. Please try again.";

const DEFAULT_RETRY_ATTEMPTS = 3;
const DEFAULT_RETRY_BASE_DELAY_MS = 250;

function sortCardsByPosition(cards: IdeaCard[]): IdeaCard[] {
  return [...cards].sort((a, b) => a.position - b.position);
}

function lockAvailability(
  commitment: Commitment | null,
  dayOutcome: DayOutcome | null,
): Pick<TodayState, "canLock" | "lockDisabledReason"> {
  if (commitment) {
    return {
      canLock: false,
      lockDisabledReason:
        commitment.status === "active"
          ? "You already Locked a Content Idea today. Keep browsing your Deck while the timer runs."
          : "Today's Commitment is closed. You can Lock another Content Idea tomorrow.",
    };
  }
  if (dayOutcome) {
    return {
      canLock: false,
      lockDisabledReason:
        "Today is already resolved. You can Lock another Content Idea tomorrow.",
    };
  }
  return { canLock: true, lockDisabledReason: null };
}

function skipAvailability(
  commitment: Commitment | null,
  dayOutcome: DayOutcome | null,
  now: Date,
): Pick<TodayState, "canSkip" | "skipDisabledReason"> {
  if (dayOutcome) {
    return {
      canSkip: false,
      skipDisabledReason:
        "Today is already resolved. Skipping is available again tomorrow.",
    };
  }
  if (commitment) {
    if (commitment.status !== "active") {
      return {
        canSkip: false,
        skipDisabledReason:
          "Today's Commitment is closed. Skipping is available again tomorrow.",
      };
    }
    const deadlineMs = Date.parse(commitment.deadlineAt);
    if (!Number.isFinite(deadlineMs) || now.getTime() >= deadlineMs) {
      return {
        canSkip: false,
        skipDisabledReason:
          "Today's Deadline has passed. Skipping is available again tomorrow.",
      };
    }
  }
  return { canSkip: true, skipDisabledReason: null };
}

function todayAvailability(
  commitment: Commitment | null,
  dayOutcome: DayOutcome | null,
  now: Date,
): Pick<
  TodayState,
  "canLock" | "lockDisabledReason" | "canSkip" | "skipDisabledReason"
> {
  return {
    ...lockAvailability(commitment, dayOutcome),
    ...skipAvailability(commitment, dayOutcome, now),
  };
}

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

  function normalizePublishNoteOrLink(value: unknown): string | null {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") {
      throw new ValidationError("A link or note must be text.");
    }
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.length > 4000) {
      throw new ValidationError("A link or note is too long.");
    }
    return trimmed;
  }

  async function applyResolutionWithRollback(params: {
    commitment: Commitment;
    updatedCommitment: Commitment;
    card: IdeaCard;
    updatedCard: IdeaCard;
    outcome: DayOutcome;
  }): Promise<void> {
    let commitmentUpdated = false;
    let cardUpdated = false;
    try {
      await repo.updateCommitment(params.updatedCommitment);
      commitmentUpdated = true;
      await repo.updateIdeaCard(params.updatedCard);
      cardUpdated = true;
      await repo.insertDayOutcome(params.outcome);
    } catch (error) {
      if (cardUpdated) {
        try {
          await repo.updateIdeaCard(params.card);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      if (commitmentUpdated) {
        try {
          await repo.updateCommitment(params.commitment);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      throw error;
    }
  }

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

  function resolveTimezone(
    profile: CreatorProfile,
    options?: TodayTimezoneOptions,
  ): string {
    if (options?.timezone !== undefined) {
      return validateTimezone(options.timezone);
    }
    return profile.timezone
      ? validateTimezone(profile.timezone)
      : "UTC";
  }

  function isDeckReusable(deck: Deck, localDay: string, now: Date): boolean {
    if (deck.localDay !== localDay) return false;
    const expiresMs = Date.parse(deck.expiresAt);
    return Number.isFinite(expiresMs) && now.getTime() < expiresMs;
  }

  function resolveGeneratedDirection(
    raw: { directionId?: unknown; directionName?: unknown },
    directions: ContentDirection[],
  ): ContentDirection {
    const rawId =
      typeof raw.directionId === "string" ? raw.directionId.trim() : "";
    const rawName =
      typeof raw.directionName === "string" ? raw.directionName.trim() : "";
    if (!rawId && !rawName) {
      throw new TransientGenerationError(
        "The model returned a Content Idea without a Content Direction.",
      );
    }
    const byId = rawId
      ? directions.find((direction) => direction.id === rawId)
      : undefined;
    const byName = rawName
      ? directions.find(
          (direction) =>
            direction.name.trim().toLowerCase() === rawName.toLowerCase(),
        )
      : undefined;
    if (rawId && !byId) {
      throw new TransientGenerationError(
        "The model returned a Content Idea for an unknown Content Direction.",
      );
    }
    if (rawName && !byName) {
      throw new TransientGenerationError(
        "The model returned a Content Idea for an unknown Content Direction.",
      );
    }
    if (byId && byName && byId.id !== byName.id) {
      throw new TransientGenerationError(
        "The model returned a Content Idea with conflicting Content Directions.",
      );
    }
    return (byId ?? byName) as ContentDirection;
  }

  function normalizeDeckCards(
    raw: unknown,
    directions: ContentDirection[],
    selected: string[],
    targetCount: number,
  ): NormalizedDeckCard[] {
    if (!Array.isArray(raw) || raw.length < targetCount) {
      throw new TransientGenerationError(
        "The model returned an incomplete Deck.",
      );
    }

    const parsed: Array<{
      direction: ContentDirection;
      hook: string;
      angle: string;
      providerFormat: string;
      providerPlatform: string;
    }> = [];

    for (const item of raw.slice(0, targetCount)) {
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new TransientGenerationError(
          "The model returned a malformed Content Idea.",
        );
      }
      const candidate = item as Record<string, unknown>;
      const direction = resolveGeneratedDirection(candidate, directions);
      if (
        typeof candidate.hook !== "string" ||
        candidate.hook.trim().length === 0 ||
        typeof candidate.angle !== "string" ||
        candidate.angle.trim().length === 0
      ) {
        throw new TransientGenerationError(
          "The model returned a Content Idea without a hook or angle.",
        );
      }
      parsed.push({
        direction,
        hook: candidate.hook.trim(),
        angle: candidate.angle.trim(),
        providerFormat:
          typeof candidate.format === "string" ? candidate.format.trim() : "",
        providerPlatform:
          typeof candidate.platform === "string"
            ? candidate.platform.trim()
            : "",
      });
    }

    // Balance across active Content Directions and interleave round-robin.
    const directionQuotas = targetDirectionCounts(
      directions.length,
      targetCount,
    );
    const buckets: typeof parsed[] = directions.map(() => []);
    const overflow: typeof parsed = [];
    directions.forEach((direction, directionIndex) => {
      const quota = directionQuotas[directionIndex];
      const matched = parsed.filter(
        (card) => card.direction.id === direction.id,
      );
      buckets[directionIndex] = matched.slice(0, quota);
      overflow.push(...matched.slice(quota));
    });
    for (let directionIndex = 0; directionIndex < directions.length; directionIndex += 1) {
      while (buckets[directionIndex].length < directionQuotas[directionIndex]) {
        const next = overflow.shift();
        if (!next) {
          throw new TransientGenerationError(
            "The model returned an incomplete Deck.",
          );
        }
        buckets[directionIndex].push(next);
      }
    }

    const ordered: Array<(typeof parsed)[number] & { direction: ContentDirection }> = [];
    const maxQuota = Math.max(0, ...directionQuotas);
    for (let round = 0; round < maxQuota; round += 1) {
      for (let directionIndex = 0; directionIndex < directions.length; directionIndex += 1) {
        const card = buckets[directionIndex][round];
        if (card) {
          ordered.push({ ...card, direction: directions[directionIndex] });
        }
      }
    }

    // Spread cards across the selected platforms, honoring the model's
    // best-fit platform when it is selected and still has capacity.
    const platforms = selected.length > 0 ? selected : ["Other"];
    const platformQuotas = targetDirectionCounts(platforms.length, targetCount);
    const remainingPlatformCapacity = [...platformQuotas];
    const formatUsage = new Map<string, number>();

    return ordered.map((card) => {
      const desiredIndex = card.providerPlatform
        ? platforms.findIndex(
            (platform) =>
              platform.toLowerCase() === card.providerPlatform.toLowerCase(),
          )
        : -1;
      let platformIndex = desiredIndex;
      if (
        platformIndex < 0 ||
        remainingPlatformCapacity[platformIndex] <= 0
      ) {
        let bestIndex = -1;
        for (let index = 0; index < platforms.length; index += 1) {
          if (
            remainingPlatformCapacity[index] > 0 &&
            (bestIndex === -1 ||
              remainingPlatformCapacity[index] >
                remainingPlatformCapacity[bestIndex])
          ) {
            bestIndex = index;
          }
        }
        platformIndex = bestIndex;
      }
      if (platformIndex < 0) {
        platformIndex = 0;
      }
      remainingPlatformCapacity[platformIndex] -= 1;
      const platform = platforms[platformIndex];
      const allowedFormats = formatsForPlatform(platform);
      const providerFormatAllowed = allowedFormats.includes(
        card.providerFormat as ContentFormat,
      );
      const usage = formatUsage.get(platform) ?? 0;
      formatUsage.set(platform, usage + 1);
      const format = providerFormatAllowed
        ? (card.providerFormat as ContentFormat)
        : allowedFormats[usage % allowedFormats.length];

      return {
        directionId: card.direction.id,
        directionName: card.direction.name,
        hook: card.hook,
        angle: card.angle,
        format,
        platform,
      };
    });
  }

  async function loadTodayState(
    profile: CreatorProfile,
    timezone: string,
    directions: ContentDirection[],
    now: Date,
  ): Promise<TodayState> {
    const localDay = localDayString(now, timezone);
    const cached = await repo.getDeckForLocalDay(profile.id, localDay);
    let deck: Deck | null = null;
    let cards: IdeaCard[] = [];
    if (cached && isDeckReusable(cached, localDay, now)) {
      deck = cached;
      cards = sortCardsByPosition(
        await repo.listIdeaCards(profile.id, cached.id),
      );
    }
    const [commitment, dayOutcome] = await Promise.all([
      repo.getCommitmentForLocalDay(profile.id, localDay),
      repo.getDayOutcomeForLocalDay(profile.id, localDay),
    ]);
    return {
      localDay,
      timezone,
      now: now.toISOString(),
      deck,
      cards,
      commitment,
      dayOutcome,
      ...todayAvailability(commitment, dayOutcome, now),
      directions,
      profile,
    };
  }

  async function getTodayState(
    creatorId: string,
    options?: TodayTimezoneOptions,
  ): Promise<TodayState> {
    const profile = await requireProfile(creatorId);
    const timezone = resolveTimezone(profile, options);
    const directions = await getActiveDirections(creatorId);
    return loadTodayState(profile, timezone, directions, clock());
  }

  async function updateLastViewedIndex(
    creatorId: string,
    deckId: string,
    index: number,
  ): Promise<Deck> {
    await requireProfile(creatorId);
    if (typeof deckId !== "string" || deckId.trim().length === 0) {
      throw new ValidationError("A Deck id is required.");
    }
    if (typeof index !== "number" || !Number.isFinite(index)) {
      throw new ValidationError("Last-viewed index must be a number.");
    }
    const deck = await repo.getDeck(creatorId, deckId);
    if (!deck) {
      throw new NotFoundError("Deck not found.");
    }
    const cards = await repo.listIdeaCards(creatorId, deckId);
    const maxIndex = Math.max(0, cards.length - 1);
    const clampedIndex = Math.min(maxIndex, Math.max(0, Math.trunc(index)));
    if (clampedIndex === deck.lastViewedIndex) {
      return deck;
    }
    return repo.updateDeckLastViewedIndex(creatorId, deckId, clampedIndex);
  }

  async function startDeck(
    creatorId: string,
    options?: TodayTimezoneOptions,
  ): Promise<TodayState> {
    const profile = await requireProfile(creatorId);
    if (!profile.onboardedAt) {
      throw new ValidationError(
        "Complete onboarding before generating a Deck.",
      );
    }
    const directions = await getActiveDirections(creatorId);
    if (
      directions.length < MIN_CONTENT_DIRECTIONS ||
      directions.length > MAX_CONTENT_DIRECTIONS
    ) {
      throw new ValidationError(
        `A Deck needs ${MIN_CONTENT_DIRECTIONS} to ${MAX_CONTENT_DIRECTIONS} active Content Directions; this Creator has ${directions.length}.`,
      );
    }

    const timezone = resolveTimezone(profile, options);
    const now = clock();
    const localDay = localDayString(now, timezone);
    const cached = await repo.getDeckForLocalDay(creatorId, localDay);
    if (cached && isDeckReusable(cached, localDay, now)) {
      const cards = sortCardsByPosition(
        await repo.listIdeaCards(creatorId, cached.id),
      );
      const [commitment, dayOutcome] = await Promise.all([
        repo.getCommitmentForLocalDay(creatorId, localDay),
        repo.getDayOutcomeForLocalDay(creatorId, localDay),
      ]);
      return {
        localDay,
        timezone,
        now: now.toISOString(),
        deck: cached,
        cards,
        commitment,
        dayOutcome,
        ...todayAvailability(commitment, dayOutcome, now),
        directions,
        profile,
      };
    }

    const input: GenerateDeckInput = {
      answers: profile.answers,
      language: effectiveLanguage(profile.language, profile.answers),
      directions: directions.map((direction) => ({
        id: direction.id,
        name: direction.name,
        description: direction.description,
      })),
      platforms: selectedPlatforms(profile.answers),
      goal: profile.answers.goal,
      targetCount: MAX_DECK_CARDS,
    };

    const normalized = await withGenerationRetry(async () => {
      const generated = await provider.generateDeck(input);
      return normalizeDeckCards(
        generated,
        directions,
        input.platforms,
        MAX_DECK_CARDS,
      );
    }, PERSISTENT_DECK_FAILURE_MESSAGE);

    const generatedAt = now.toISOString();
    const deck: Deck = {
      id: ids(),
      creatorId,
      localDay,
      timezone,
      lastViewedIndex: 0,
      generatedAt,
      expiresAt: nextLocalMidnight(now, timezone).toISOString(),
    };
    const cards: IdeaCard[] = normalized.map((card, position) => ({
      id: ids(),
      deckId: deck.id,
      creatorId,
      directionId: card.directionId,
      directionName: card.directionName,
      hook: card.hook,
      angle: card.angle,
      format: card.format,
      platform: card.platform,
      position,
      embedding: null,
      state: "available",
      isFresh: false,
      createdAt: generatedAt,
      updatedAt: generatedAt,
    }));

    try {
      if (cached) {
        // The cached Deck expired for this same Local Day; replace it with the
        // freshly generated Deck so the unique Creator + Local Day row holds.
        await repo.replaceDeckWithCards(cached.id, deck, cards);
      } else {
        await repo.insertDeckWithCards(deck, cards);
      }
    } catch (error) {
      if (error instanceof ConflictError) {
        const raced = await repo.getDeckForLocalDay(creatorId, localDay);
        if (raced && isDeckReusable(raced, localDay, now)) {
          const racedCards = sortCardsByPosition(
            await repo.listIdeaCards(creatorId, raced.id),
          );
          const [commitment, dayOutcome] = await Promise.all([
            repo.getCommitmentForLocalDay(creatorId, localDay),
            repo.getDayOutcomeForLocalDay(creatorId, localDay),
          ]);
          return {
            localDay,
            timezone,
            now: generatedAt,
            deck: raced,
            cards: racedCards,
            commitment,
            dayOutcome,
            ...todayAvailability(commitment, dayOutcome, now),
            directions,
            profile,
          };
        }
      }
      throw error;
    }

    const [commitment, dayOutcome] = await Promise.all([
      repo.getCommitmentForLocalDay(creatorId, localDay),
      repo.getDayOutcomeForLocalDay(creatorId, localDay),
    ]);
    return {
      localDay,
      timezone,
      now: generatedAt,
      deck,
      cards,
      commitment,
      dayOutcome,
      ...todayAvailability(commitment, dayOutcome, now),
      directions,
      profile,
    };
  }

  async function getActiveCommitment(
    creatorId: string,
  ): Promise<Commitment | null> {
    await requireProfile(creatorId);
    const active = await repo.listCommitments(creatorId, {
      status: "active",
    });
    if (active.length === 0) return null;
    return [...active].sort(
      (a, b) =>
        b.lockedAt.localeCompare(a.lockedAt) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id),
    )[0];
  }

  async function lockIdea(
    creatorId: string,
    input: LockIdeaInput,
  ): Promise<TodayState> {
    const profile = await requireProfile(creatorId);
    if (!profile.onboardedAt) {
      throw new ValidationError(
        "Complete onboarding before Locking a Content Idea.",
      );
    }

    const deckId =
      typeof input?.deckId === "string" ? input.deckId.trim() : "";
    if (!deckId) {
      throw new ValidationError("A Deck id is required to Lock a Content Idea.");
    }
    const cardId =
      typeof input?.cardId === "string" ? input.cardId.trim() : "";
    if (!cardId) {
      throw new ValidationError(
        "A Content Idea id is required to Lock a Content Idea.",
      );
    }
    const timezone =
      input?.timezone === undefined
        ? resolveTimezone(profile)
        : validateTimezone(input.timezone);
    const now = clock();
    const localDay = localDayString(now, timezone);

    const deck = await repo.getDeck(creatorId, deckId);
    if (!deck) {
      throw new NotFoundError("Deck not found.");
    }
    const expiresMs = Date.parse(deck.expiresAt);
    if (
      !Number.isFinite(expiresMs) ||
      now.getTime() >= expiresMs ||
      deck.localDay !== localDay
    ) {
      throw new ConflictError(
        "This Deck has expired. Start today's Deck to Lock a Content Idea.",
      );
    }

    const cards = await repo.listIdeaCards(creatorId, deckId);
    const card = cards.find((candidate) => candidate.id === cardId);
    if (!card) {
      throw new NotFoundError("Content Idea not found.");
    }
    if (card.state !== "available") {
      throw new ConflictError(
        "This Content Idea is no longer available to Lock.",
      );
    }

    const [existingCommitment, dayOutcome] = await Promise.all([
      repo.getCommitmentForLocalDay(creatorId, localDay),
      repo.getDayOutcomeForLocalDay(creatorId, localDay),
    ]);
    if (existingCommitment) {
      throw new ConflictError(
        "A Commitment already exists for this Local Day. You can Lock another Content Idea tomorrow.",
      );
    }
    if (dayOutcome) {
      throw new ConflictError(
        "This Local Day is already resolved. You can Lock another Content Idea tomorrow.",
      );
    }

    const lockedAt = now.toISOString();
    const deadlineAt = nextLocalMidnight(now, timezone).toISOString();
    const commitment: Commitment = {
      id: ids(),
      creatorId,
      deckId,
      localDay,
      ideaCardId: card.id,
      directionId: card.directionId,
      ideaSnapshot: {
        directionName: card.directionName,
        hook: card.hook,
        angle: card.angle,
        format: card.format,
        platform: card.platform,
      },
      directionSnapshot: {
        id: card.directionId,
        name: card.directionName,
      },
      lockedAt,
      deadlineAt,
      status: "active",
      resolvedAt: null,
      publishNoteOrLink: null,
      threeHourReminderSentAt: null,
      createdAt: lockedAt,
      updatedAt: lockedAt,
    };

    const lockedCard: IdeaCard = {
      ...card,
      state: "locked",
      updatedAt: lockedAt,
    };
    let cardUpdated = false;
    try {
      await repo.updateIdeaCard(lockedCard);
      cardUpdated = true;
      await repo.insertCommitment(commitment);
    } catch (error) {
      if (cardUpdated) {
        try {
          // If a concurrent Lock already won with this same Content Idea, keep
          // the card Locked; otherwise roll back the card state change.
          let keepLocked = false;
          if (error instanceof ConflictError) {
            const winner = await repo.getCommitmentForLocalDay(
              creatorId,
              localDay,
            );
            keepLocked = winner?.ideaCardId === card.id;
          }
          if (!keepLocked) {
            await repo.updateIdeaCard(card);
          }
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      throw error;
    }

    const directions = await getActiveDirections(creatorId);
    return loadTodayState(profile, timezone, directions, now);
  }

  async function publishCommitment(
    creatorId: string,
    input: PublishCommitmentInput,
  ): Promise<TodayState> {
    const profile = await requireProfile(creatorId);
    const commitmentId =
      typeof input?.commitmentId === "string"
        ? input.commitmentId.trim()
        : "";
    if (!commitmentId) {
      throw new ValidationError(
        "A Commitment id is required to mark it Published.",
      );
    }
    const noteOrLink = normalizePublishNoteOrLink(input?.noteOrLink);
    const commitment = await repo.getCommitment(creatorId, commitmentId);
    if (!commitment) {
      throw new NotFoundError("Commitment not found.");
    }
    if (commitment.status !== "active") {
      throw new DayFinalizedError(
        "This Commitment is already resolved and cannot be changed.",
      );
    }

    const now = clock();
    const deadlineMs = Date.parse(commitment.deadlineAt);
    if (!Number.isFinite(deadlineMs) || now.getTime() >= deadlineMs) {
      throw new DayFinalizedError(
        "This Local Day is already finalized. A Commitment cannot be marked Published after its Deadline.",
      );
    }

    const existingOutcome = await repo.getDayOutcomeForLocalDay(
      creatorId,
      commitment.localDay,
    );
    if (existingOutcome) {
      throw new DayFinalizedError(
        "This Local Day is already resolved and cannot be changed.",
      );
    }

    const cards = await repo.listIdeaCards(creatorId, commitment.deckId);
    const activeCard = cards.find(
      (card) => card.id === commitment.ideaCardId,
    );
    if (!activeCard) {
      throw new NotFoundError("Content Idea not found.");
    }

    const resolvedAt = now.toISOString();
    const updatedCommitment: Commitment = {
      ...commitment,
      status: "published",
      resolvedAt,
      publishNoteOrLink: noteOrLink,
      updatedAt: resolvedAt,
    };
    const updatedCard: IdeaCard = {
      ...activeCard,
      state: "published",
      updatedAt: resolvedAt,
    };
    const outcome: DayOutcome = {
      id: ids(),
      creatorId,
      localDay: commitment.localDay,
      outcome: "published",
      outcomeAt: resolvedAt,
      commitmentId: commitment.id,
      createdAt: resolvedAt,
    };

    await applyResolutionWithRollback({
      commitment,
      updatedCommitment,
      card: activeCard,
      updatedCard,
      outcome,
    });

    const timezone = resolveTimezone(profile);
    const directions = await getActiveDirections(creatorId);
    return loadTodayState(profile, timezone, directions, now);
  }

  async function skipDay(
    creatorId: string,
    input: SkipDayInput = {},
  ): Promise<TodayState> {
    const profile = await requireProfile(creatorId);
    const timezone =
      input?.timezone === undefined
        ? resolveTimezone(profile)
        : validateTimezone(input.timezone);
    const now = clock();
    const localDay = localDayString(now, timezone);

    let commitment: Commitment | null = null;
    if (input?.commitmentId !== undefined && input?.commitmentId !== null) {
      const commitmentId =
        typeof input.commitmentId === "string"
          ? input.commitmentId.trim()
          : "";
      if (!commitmentId) {
        throw new ValidationError(
          "A Commitment id must be text when provided.",
        );
      }
      commitment = await repo.getCommitment(creatorId, commitmentId);
      if (!commitment) {
        throw new NotFoundError("Commitment not found.");
      }
    } else {
      commitment = await repo.getCommitmentForLocalDay(creatorId, localDay);
    }

    if (commitment) {
      if (commitment.status !== "active") {
        throw new DayFinalizedError(
          "This Commitment is already resolved and cannot be changed.",
        );
      }
      const deadlineMs = Date.parse(commitment.deadlineAt);
      if (!Number.isFinite(deadlineMs) || now.getTime() >= deadlineMs) {
        throw new DayFinalizedError(
          "This Local Day is already finalized. A Commitment cannot be Skipped after its Deadline.",
        );
      }
      const existingOutcome = await repo.getDayOutcomeForLocalDay(
        creatorId,
        commitment.localDay,
      );
      if (existingOutcome) {
        throw new DayFinalizedError(
          "This Local Day is already resolved and cannot be changed.",
        );
      }

      const cards = await repo.listIdeaCards(creatorId, commitment.deckId);
      const activeCard = cards.find(
        (card) => card.id === commitment.ideaCardId,
      );
      if (!activeCard) {
        throw new NotFoundError("Content Idea not found.");
      }

      const resolvedAt = now.toISOString();
      const updatedCommitment: Commitment = {
        ...commitment,
        status: "skipped",
        resolvedAt,
        publishNoteOrLink: null,
        updatedAt: resolvedAt,
      };
      const updatedCard: IdeaCard = {
        ...activeCard,
        state: "skipped",
        updatedAt: resolvedAt,
      };
      const outcome: DayOutcome = {
        id: ids(),
        creatorId,
        localDay: commitment.localDay,
        outcome: "skipped",
        outcomeAt: resolvedAt,
        commitmentId: commitment.id,
        createdAt: resolvedAt,
      };

      await applyResolutionWithRollback({
        commitment,
        updatedCommitment,
        card: activeCard,
        updatedCard,
        outcome,
      });
    } else {
      const existingOutcome = await repo.getDayOutcomeForLocalDay(
        creatorId,
        localDay,
      );
      if (existingOutcome) {
        throw new DayFinalizedError(
          "This Local Day is already resolved and cannot be changed.",
        );
      }
      const resolvedAt = now.toISOString();
      await repo.insertDayOutcome({
        id: ids(),
        creatorId,
        localDay,
        outcome: "skipped",
        outcomeAt: resolvedAt,
        commitmentId: null,
        createdAt: resolvedAt,
      });
    }

    const directions = await getActiveDirections(creatorId);
    return loadTodayState(profile, timezone, directions, now);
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
    getTodayState,
    getDeckState: getTodayState,
    getActiveCommitment,
    startDeck,
    lockIdea,
    publishCommitment,
    skipDay,
    updateLastViewedIndex,
  };
}

export type SonderService = ReturnType<typeof createSonderService>;
