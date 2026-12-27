import {
  ConflictError,
  DayFinalizedError,
  GenerationError,
  NotFoundError,
  QuotaExhaustedError,
  RejectLimitReachedError,
  TransientGenerationError,
  ValidationError,
} from "./errors";
import {
  assertValidEmbedding,
  cosineSimilarity,
  ideaEmbeddingText,
  isValidEmbedding,
  type EmbeddingSimilarity,
} from "./embeddings";
import { detectDominantLanguage, effectiveLanguage } from "./language";
import {
  DeterministicContentProvider,
  suggestDeterministicWeeklyQuota,
  targetDirectionCounts,
  type ContentProvider,
  type DirectionProposalInput,
  type GenerateDeckInput,
  type GenerateReplacementInput,
  type RecentIdeaHistoryInput,
  type WeeklyQuotaSuggestionInput,
} from "./providers";
import type { PushProvider, PushSendResult } from "./push";
import type {
  CommitmentReminderPatch,
  SonderRepository,
} from "./repository";
import {
  addLocalDays,
  isoWeekRange,
  isValidTimeZone,
  localDayString,
  localDaysBetween,
  mondayOfWeek,
  nextLocalMidnight,
  weekDays,
} from "./time";
import {
  DEFAULT_SIMILARITY_THRESHOLD,
  MAX_CONTENT_DIRECTIONS,
  MAX_DECK_CARDS,
  MAX_FRESH_REJECTIONS_PER_DAY,
  MIN_CONTENT_DIRECTIONS,
  THREE_HOUR_REMINDER_LEAD_MS,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  formatsForPlatform,
  type Commitment,
  type CommitmentReminder,
  type ContentDirection,
  type ContentDirectionDraft,
  type ContentFormat,
  type CreatorProfile,
  type DayOutcome,
  type DayOutcomeValue,
  type Deck,
  type DirectionSnapshot,
  type IdeaCard,
  type IdeaSnapshot,
  type LanguagePreference,
  type OnboardingAnswers,
  type PushNotificationPayload,
  type PushReminderKind,
  type PushSubscription,
  type RejectionEvent,
  type SessionUser,
  type WeeklyQuotaSuggestion,
} from "./types";
import {
  createEmptyAnswers,
  normalizeAnswers,
  selectedPlatforms,
  validateContentDirectionDrafts,
  validateLanguage,
  validatePushEndpoint,
  validatePushSubscriptionInput,
  validateSessionUser,
  validateTimezone,
  validateWeeklyQuota,
} from "./validation";

export {
  cosineSimilarity,
  normalizedCosineSimilarity,
} from "./embeddings";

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
  push?: PushProvider;
  clock?: SonderClock;
  ids?: IdGenerator;
  retry?: RetryOptions;
  similarityThreshold?: number;
  similarity?: EmbeddingSimilarity;
};

export type UpdateAnswersInput = {
  language?: LanguagePreference;
  answers?: Partial<OnboardingAnswers>;
};

export type ProposeDirectionsOverrides = {
  language?: LanguagePreference;
  answers?: Partial<OnboardingAnswers>;
};

export type DirectionRefreshState = {
  profile: CreatorProfile;
  answers: OnboardingAnswers;
  language: LanguagePreference;
  matchedLanguage: ReturnType<typeof detectDominantLanguage>;
  writingLanguage: ReturnType<typeof effectiveLanguage>;
  activeDirections: ContentDirection[];
  retiredDirections: ContentDirection[];
};

export type DirectionRefreshProposal = {
  answers: OnboardingAnswers;
  language: LanguagePreference;
  matchedLanguage: ReturnType<typeof detectDominantLanguage>;
  writingLanguage: ReturnType<typeof effectiveLanguage>;
  proposedDirections: ContentDirectionDraft[];
  activeDirections: ContentDirection[];
  retiredDirections: ContentDirection[];
};

export type DirectionRefreshActiveDecision = {
  id: string;
  action: "keep" | "replace";
};

export type DirectionRefreshProposedDecision = {
  index: number;
  action: "keep" | "skip";
};

export type ApplyDirectionRefreshInput = {
  answers: OnboardingAnswers;
  proposedDirections: ContentDirectionDraft[];
  activeDecisions: DirectionRefreshActiveDecision[];
  proposedDecisions: DirectionRefreshProposedDecision[];
};

export type DirectionRefreshResult = {
  profile: CreatorProfile;
  answers: OnboardingAnswers;
  language: LanguagePreference;
  matchedLanguage: ReturnType<typeof detectDominantLanguage>;
  writingLanguage: ReturnType<typeof effectiveLanguage>;
  activeDirections: ContentDirection[];
  retiredDirections: ContentDirection[];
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
  canReject: boolean;
  rejectDisabledReason: string | null;
  freshRejectionsUsed: number;
  freshRejectionsRemaining: number;
  rejectionEvents: RejectionEvent[];
  directions: ContentDirection[];
  profile: CreatorProfile;
  weeklyProgress: WeeklyQuotaProgress;
  directionHistory: DirectionPublishedHistory;
};

export type RejectIdeaInput = {
  commitmentId: string;
};

export type RejectIdeaResult = TodayState & {
  rejectionEvent: RejectionEvent;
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

export type FinalizationResult = {
  creatorsProcessed: number;
  missedDaysCreated: number;
  commitmentsMissed: number;
};

export type ReminderRunResult = {
  creatorsProcessed: number;
  remindersProcessed: number;
  remindersSent: number;
  remindersCancelled: number;
  remindersFailed: number;
  notificationsDelivered: number;
  subscriptionsPruned: number;
};

export type ScheduledJobsResult = {
  finalization: FinalizationResult;
  reminders?: ReminderRunResult;
};

export type PushSubscriptionRemovalResult = {
  removed: boolean;
  subscriptionsRemaining: number;
  remindersEnabled: boolean;
};

export type JournalOptions = {
  timezone?: string;
  now?: Date;
};

export type JournalRejection = {
  id: string;
  commitmentId: string;
  rejectedCardId: string;
  replacementCardId: string;
  rejectedIdeaSnapshot: IdeaSnapshot;
  rejectedDirection: DirectionSnapshot;
  replacementIdeaSnapshot: IdeaSnapshot;
  replacementDirection: DirectionSnapshot;
  createdAt: string;
};

export type JournalRow = {
  localDay: string;
  outcome: DayOutcomeValue | null;
  outcomeAt: string | null;
  resolvedAt: string | null;
  commitment: Commitment | null;
  rejections: JournalRejection[];
};

export type WeeklyQuotaDay = {
  localDay: string;
  publishedCount: number;
  cumulativePublished: number;
};

/**
 * Current Monday-Sunday local week Published progression. `weeklyQuota` is the
 * Creator's live Weekly Quota for context and is never backfilled for past
 * days or weeks. Days with no Published outcome, including future days, have
 * zero counts.
 */
export type WeeklyQuotaProgress = {
  weekStart: string;
  weekEnd: string;
  weeklyQuota: number | null;
  publishedCount: number;
  days: WeeklyQuotaDay[];
};

/**
 * One Content Direction's cumulative Published counts aligned with
 * `DirectionPublishedHistory.dates`. Only persisted Published outcomes count;
 * Rejected, Skipped, and Missed days do not add to these series.
 */
export type DirectionPublishedSeries = {
  directionName: string;
  active: boolean;
  total: number;
  counts: number[];
};

export type DirectionPublishedHistory = {
  dates: string[];
  series: DirectionPublishedSeries[];
};

/**
 * One Local Day's Published, Skipped, and Missed activity counts derived from
 * Journal rows. Pending days have zero in all three counts.
 */
export type JournalActivityDay = {
  localDay: string;
  published: number;
  skipped: number;
  missed: number;
};

export type AnalyticsOptions = {
  timezone?: string;
  now?: Date;
};

export type AnalyticsComparison = "not_set" | "below" | "at" | "above";

/**
 * Current Monday-Sunday local week, with Published outcomes compared against
 * the Creator's live Weekly Quota. `weeklyQuota` is read from the profile on
 * every call, so Settings edits apply immediately.
 */
export type AnalyticsCurrentWeek = {
  weekStart: string;
  weekEnd: string;
  publishedCount: number;
  weeklyQuota: number | null;
  remaining: number | null;
  overTarget: number;
  comparison: AnalyticsComparison;
  days: WeeklyQuotaDay[];
};

/**
 * A completed Monday-Sunday local week since onboarding, newest first.
 * Weeks with zero Published outcomes are included. The week containing
 * onboarding only counts days from onboarding onward.
 */
export type AnalyticsPastWeek = {
  weekStart: string;
  weekEnd: string;
  publishedCount: number;
  includesOnboarding: boolean;
};

/**
 * All-time Published count grouped by the Content Direction name snapshotted
 * on the locked Commitment. Historical names are preserved after renames or
 * Content Direction Refresh; active directions not yet published appear with
 * zero. Ordered by Published count descending, then active, then name.
 */
export type AnalyticsDirectionCount = {
  directionName: string;
  publishedCount: number;
  active: boolean;
};

export type AnalyticsData = {
  timezone: string;
  today: string;
  now: string;
  onboardedLocalDay: string | null;
  currentWeek: AnalyticsCurrentWeek;
  pastWeeks: AnalyticsPastWeek[];
  byDirection: AnalyticsDirectionCount[];
  directionHistory: DirectionPublishedHistory;
};

export type Journal = {
  timezone: string;
  today: string;
  now: string;
  onboardedLocalDay: string | null;
  rows: JournalRow[];
  activity: JournalActivityDay[];
};

type NormalizedDeckCard = {
  directionId: string;
  directionName: string;
  hook: string;
  angle: string;
  format: ContentFormat;
  platform: string;
};

type EmbeddedDeckCard = NormalizedDeckCard & { embedding: number[] };

export const MAX_DEDUPE_REGENERATION_ATTEMPTS = 3;

const PERSISTENT_DECK_FAILURE_MESSAGE =
  "Sonder couldn't generate today's Deck right now. Please try again.";

const PERSISTENT_REJECTION_FAILURE_MESSAGE =
  "Sonder couldn't generate a replacement Content Idea right now. Your current Content Idea is still locked — please try again.";

const REJECT_LIMIT_REASON =
  "You've reached today's limit of 5 fresh replacement ideas. You can still mark Published or Skip today.";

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

function ideaSnapshotFromCard(card: IdeaCard): IdeaSnapshot {
  return {
    directionName: card.directionName,
    hook: card.hook,
    angle: card.angle,
    format: card.format,
    platform: card.platform,
  };
}

function lockedDirectionName(commitment: Commitment): string {
  return (
    commitment.directionSnapshot.name ||
    commitment.ideaSnapshot.directionName ||
    ""
  );
}

function cachedRejectionCandidates(
  cards: IdeaCard[],
  commitment: Commitment,
): IdeaCard[] {
  const directionName = lockedDirectionName(commitment);
  return sortCardsByPosition(cards).filter(
    (card) =>
      card.id !== commitment.ideaCardId &&
      card.deckId === commitment.deckId &&
      card.state === "available" &&
      card.directionId === commitment.directionId &&
      (directionName.length === 0 || card.directionName === directionName),
  );
}

/**
 * Deterministic "next" cached card: the closest same-direction available card
 * by position after the current idea, wrapping around to the first available.
 */
function nextCachedRejectionCard(
  cards: IdeaCard[],
  commitment: Commitment,
): IdeaCard | null {
  const candidates = cachedRejectionCandidates(cards, commitment);
  if (candidates.length === 0) return null;
  const current = cards.find((card) => card.id === commitment.ideaCardId);
  if (current) {
    const after = candidates.find((card) => card.position > current.position);
    if (after) return after;
  }
  return candidates[0];
}

function freshRejectionsUsed(cards: IdeaCard[]): number {
  return cards.filter((card) => card.isFresh).length;
}

function rejectAvailability(
  commitment: Commitment | null,
  dayOutcome: DayOutcome | null,
  now: Date,
  cards: IdeaCard[],
): Pick<
  TodayState,
  | "canReject"
  | "rejectDisabledReason"
  | "freshRejectionsUsed"
  | "freshRejectionsRemaining"
> {
  const freshUsed = freshRejectionsUsed(cards);
  const freshRemaining = Math.max(
    0,
    MAX_FRESH_REJECTIONS_PER_DAY - freshUsed,
  );
  if (!commitment) {
    return {
      canReject: false,
      rejectDisabledReason: "Lock a Content Idea before rejecting it.",
      freshRejectionsUsed: freshUsed,
      freshRejectionsRemaining: freshRemaining,
    };
  }
  if (dayOutcome) {
    return {
      canReject: false,
      rejectDisabledReason:
        "Today is already resolved. Rejecting is available again tomorrow.",
      freshRejectionsUsed: freshUsed,
      freshRejectionsRemaining: freshRemaining,
    };
  }
  if (commitment.status !== "active") {
    return {
      canReject: false,
      rejectDisabledReason:
        "Today's Commitment is closed. Rejecting is available again tomorrow.",
      freshRejectionsUsed: freshUsed,
      freshRejectionsRemaining: freshRemaining,
    };
  }
  const deadlineMs = Date.parse(commitment.deadlineAt);
  if (!Number.isFinite(deadlineMs) || now.getTime() >= deadlineMs) {
    return {
      canReject: false,
      rejectDisabledReason:
        "Today's Deadline has passed. Rejecting is available again tomorrow.",
      freshRejectionsUsed: freshUsed,
      freshRejectionsRemaining: freshRemaining,
    };
  }
  if (
    nextCachedRejectionCard(cards, commitment) !== null ||
    freshRemaining > 0
  ) {
    return {
      canReject: true,
      rejectDisabledReason: null,
      freshRejectionsUsed: freshUsed,
      freshRejectionsRemaining: freshRemaining,
    };
  }
  return {
    canReject: false,
    rejectDisabledReason: REJECT_LIMIT_REASON,
    freshRejectionsUsed: freshUsed,
    freshRejectionsRemaining: 0,
  };
}

function todayAvailability(
  commitment: Commitment | null,
  dayOutcome: DayOutcome | null,
  now: Date,
  cards: IdeaCard[],
): Pick<
  TodayState,
  | "canLock"
  | "lockDisabledReason"
  | "canSkip"
  | "skipDisabledReason"
  | "canReject"
  | "rejectDisabledReason"
  | "freshRejectionsUsed"
  | "freshRejectionsRemaining"
> {
  return {
    ...lockAvailability(commitment, dayOutcome),
    ...skipAvailability(commitment, dayOutcome, now),
    ...rejectAvailability(commitment, dayOutcome, now, cards),
  };
}

function onboardingStartDay(profile: CreatorProfile): string | null {
  const storedTimezone =
    profile.timezone && isValidTimeZone(profile.timezone)
      ? profile.timezone
      : "UTC";
  const onboardedAtMs =
    profile.onboardedAt !== null ? Date.parse(profile.onboardedAt) : NaN;
  return (
    profile.onboardedLocalDay ??
    (Number.isFinite(onboardedAtMs)
      ? localDayString(new Date(onboardedAtMs), storedTimezone)
      : null)
  );
}

function buildWeeklyQuotaProgress(
  today: string,
  weeklyQuota: number | null,
  publishedDays: Set<string>,
): WeeklyQuotaProgress {
  const week = isoWeekRange(today);
  const days: WeeklyQuotaDay[] = [];
  let cumulative = 0;
  for (const localDay of weekDays(today)) {
    const publishedCount = publishedDays.has(localDay) ? 1 : 0;
    cumulative += publishedCount;
    days.push({
      localDay,
      publishedCount,
      cumulativePublished: cumulative,
    });
  }
  return {
    weekStart: week.start,
    weekEnd: week.end,
    weeklyQuota,
    publishedCount: cumulative,
    days,
  };
}

function buildDirectionPublishedHistory(params: {
  startDay: string | null;
  today: string;
  publishedOutcomes: DayOutcome[];
  commitments: Commitment[];
  activeDirections: ContentDirection[];
}): DirectionPublishedHistory {
  const {
    startDay,
    today,
    publishedOutcomes,
    commitments,
    activeDirections,
  } = params;

  const commitmentById = new Map(
    commitments.map((commitment) => [commitment.id, commitment]),
  );
  const commitmentByDay = new Map(
    commitments.map((commitment) => [commitment.localDay, commitment]),
  );
  const countsByDay = new Map<string, Map<string, number>>();
  const totalsByName = new Map<string, number>();
  const publishedDirectionIds = new Set<string>();

  for (const outcome of publishedOutcomes) {
    const commitment =
      (outcome.commitmentId
        ? commitmentById.get(outcome.commitmentId)
        : undefined) ?? commitmentByDay.get(outcome.localDay);
    if (!commitment) continue;
    const directionName = (
      commitment.directionSnapshot.name ||
      commitment.ideaSnapshot.directionName ||
      ""
    ).trim();
    if (!directionName) continue;
    totalsByName.set(directionName, (totalsByName.get(directionName) ?? 0) + 1);
    const directionId =
      commitment.directionSnapshot.id || commitment.directionId;
    if (directionId) publishedDirectionIds.add(directionId);
    const dayCounts = countsByDay.get(outcome.localDay) ?? new Map();
    dayCounts.set(directionName, (dayCounts.get(directionName) ?? 0) + 1);
    countsByDay.set(outcome.localDay, dayCounts);
  }

  // Start one Local Day before onboarding so a Creator onboarded today still
  // gets a readable two-point trend starting from zero Published outcomes.
  const firstDate = startDay
    ? addLocalDays(startDay, -1)
    : addLocalDays(today, -1);
  const rawDates = localDaysBetween(firstDate, today);
  const dates =
    rawDates.length >= 2 ? rawDates : [addLocalDays(today, -1), today];

  const activeNames = new Set(
    activeDirections.map((direction) => direction.name),
  );
  const seriesMap = new Map<
    string,
    {
      directionName: string;
      active: boolean;
      counts: number[];
    }
  >();
  for (const direction of activeDirections) {
    if (
      !totalsByName.has(direction.name) &&
      publishedDirectionIds.has(direction.id)
    ) {
      // The active Content Direction was renamed after Published outcomes
      // were already recorded under its historical snapshot name; keep the
      // historical series without adding a duplicate zero active series.
      continue;
    }
    seriesMap.set(direction.name, {
      directionName: direction.name,
      active: true,
      counts: new Array(dates.length).fill(0),
    });
  }
  for (const directionName of totalsByName.keys()) {
    if (seriesMap.has(directionName)) continue;
    seriesMap.set(directionName, {
      directionName,
      active: activeNames.has(directionName),
      counts: new Array(dates.length).fill(0),
    });
  }

  const runningByName = new Map<string, number>();
  for (let index = 0; index < dates.length; index += 1) {
    const dayCounts = countsByDay.get(dates[index]);
    if (dayCounts) {
      for (const [directionName, count] of dayCounts) {
        runningByName.set(
          directionName,
          (runningByName.get(directionName) ?? 0) + count,
        );
      }
    }
    for (const series of seriesMap.values()) {
      series.counts[index] = runningByName.get(series.directionName) ?? 0;
    }
  }

  const series: DirectionPublishedSeries[] = [...seriesMap.values()]
    .map((series) => ({
      directionName: series.directionName,
      active: series.active,
      total: series.counts[series.counts.length - 1] ?? 0,
      counts: series.counts,
    }))
    .sort(
      (a, b) =>
        b.total - a.total ||
        Number(b.active) - Number(a.active) ||
        a.directionName.localeCompare(b.directionName),
    );
  return { dates, series };
}

function analyticsCurrentWeek(
  weekStart: string,
  weekEnd: string,
  publishedCount: number,
  weeklyQuota: number | null,
  days: WeeklyQuotaDay[],
): AnalyticsCurrentWeek {
  if (weeklyQuota === null) {
    return {
      weekStart,
      weekEnd,
      publishedCount,
      weeklyQuota: null,
      remaining: null,
      overTarget: 0,
      comparison: "not_set",
      days,
    };
  }
  return {
    weekStart,
    weekEnd,
    publishedCount,
    weeklyQuota,
    remaining: Math.max(weeklyQuota - publishedCount, 0),
    overTarget: Math.max(publishedCount - weeklyQuota, 0),
    comparison:
      publishedCount < weeklyQuota
        ? "below"
        : publishedCount === weeklyQuota
          ? "at"
          : "above",
    days,
  };
}

function sortAnalyticsDirections(
  rows: AnalyticsDirectionCount[],
): AnalyticsDirectionCount[] {
  return [...rows].sort(
    (a, b) =>
      b.publishedCount - a.publishedCount ||
      Number(b.active) - Number(a.active) ||
      a.directionName.localeCompare(b.directionName),
  );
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
  const push: PushProvider = deps.push ?? {
    send: () => ({ ok: true }),
  };
  const similarityThreshold =
    typeof deps.similarityThreshold === "number" &&
    Number.isFinite(deps.similarityThreshold)
      ? deps.similarityThreshold
      : DEFAULT_SIMILARITY_THRESHOLD;
  const similarity: EmbeddingSimilarity =
    deps.similarity ?? cosineSimilarity;

  const nowIso = () => clock().toISOString();

  type HistoricalIdeaRecord = {
    cardId: string;
    state: "published" | "rejected";
    hook: string;
    angle: string;
    directionName: string;
    embedding: number[] | null;
    at: string;
    card: IdeaCard | null;
  };

  type HistoricalContext = {
    ideas: HistoricalIdeaRecord[];
    embeddings: number[][];
    recentHistory: RecentIdeaHistoryInput[];
  };

  function uniqueHooks(hooks: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const hook of hooks) {
      const trimmed = hook.trim();
      const key = trimmed.toLowerCase();
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      result.push(trimmed);
    }
    return result;
  }

  function appendRecentHistory(
    history: RecentIdeaHistoryInput[],
    additions: RecentIdeaHistoryInput[],
  ): RecentIdeaHistoryInput[] {
    return [...history, ...additions].slice(-10);
  }

  function recentHistoryFromIdeas(
    ideas: HistoricalIdeaRecord[],
  ): RecentIdeaHistoryInput[] {
    return ideas.slice(-10).map((idea) => ({
      hook: idea.hook,
      directionName: idea.directionName,
    }));
  }

  async function loadHistoricalIdeas(
    creatorId: string,
  ): Promise<HistoricalIdeaRecord[]> {
    const [cards, rejectionEvents, publishedCommitments] = await Promise.all([
      repo.listIdeaCardsForCreator(creatorId, {
        states: ["published", "rejected"],
      }),
      repo.listRejectionEvents(creatorId),
      repo.listCommitments(creatorId, { status: "published" }),
    ]);
    const byKey = new Map<string, HistoricalIdeaRecord>();
    const cardById = new Map(cards.map((card) => [card.id, card]));

    for (const card of cards) {
      const state = card.state === "published" ? "published" : "rejected";
      byKey.set(`${state}:${card.id}`, {
        cardId: card.id,
        state,
        hook: card.hook,
        angle: card.angle,
        directionName: card.directionName,
        embedding: card.embedding,
        at: card.updatedAt,
        card,
      });
    }

    for (const event of rejectionEvents) {
      const key = `rejected:${event.rejectedCardId}`;
      const existing = byKey.get(key);
      if (existing) {
        existing.at = event.createdAt;
        continue;
      }
      const card = cardById.get(event.rejectedCardId);
      byKey.set(key, {
        cardId: event.rejectedCardId,
        state: "rejected",
        hook: card?.hook ?? event.rejectedIdeaSnapshot.hook,
        angle: card?.angle ?? event.rejectedIdeaSnapshot.angle,
        directionName:
          card?.directionName ?? event.rejectedIdeaSnapshot.directionName,
        embedding: card?.embedding ?? null,
        at: event.createdAt,
        card: card ?? null,
      });
    }

    for (const commitment of publishedCommitments) {
      const key = `published:${commitment.ideaCardId}`;
      const at = commitment.resolvedAt ?? commitment.updatedAt;
      const existing = byKey.get(key);
      if (existing) {
        existing.at = at;
        continue;
      }
      const card = cardById.get(commitment.ideaCardId);
      byKey.set(key, {
        cardId: commitment.ideaCardId,
        state: "published",
        hook: card?.hook ?? commitment.ideaSnapshot.hook,
        angle: card?.angle ?? commitment.ideaSnapshot.angle,
        directionName:
          card?.directionName ?? commitment.ideaSnapshot.directionName,
        embedding: card?.embedding ?? null,
        at,
        card: card ?? null,
      });
    }

    return [...byKey.values()].sort(
      (a, b) =>
        a.at.localeCompare(b.at) || a.cardId.localeCompare(b.cardId),
    );
  }

  async function resolveHistoricalEmbedding(
    idea: HistoricalIdeaRecord,
  ): Promise<number[] | null> {
    if (isValidEmbedding(idea.embedding)) {
      return idea.embedding;
    }
    try {
      const embedding = await embedTextWithRetry(
        ideaEmbeddingText(idea),
        PERSISTENT_DECK_FAILURE_MESSAGE,
      );
      idea.embedding = embedding;
      if (idea.card) {
        const updatedCard = { ...idea.card, embedding };
        idea.card = updatedCard;
        try {
          await repo.updateIdeaCard(updatedCard);
        } catch {
          // Best-effort persistence; the embedding still guards this generation.
        }
      }
      return embedding;
    } catch (error) {
      if (error instanceof QuotaExhaustedError) throw error;
      return null;
    }
  }

  async function loadHistoricalContext(
    creatorId: string,
  ): Promise<HistoricalContext> {
    const ideas = await loadHistoricalIdeas(creatorId);
    const embeddings: number[][] = [];
    for (const idea of ideas) {
      const embedding = await resolveHistoricalEmbedding(idea);
      if (embedding) embeddings.push(embedding);
    }
    return {
      ideas,
      embeddings,
      recentHistory: recentHistoryFromIdeas(ideas),
    };
  }

  function isDuplicateEmbedding(
    embedding: number[],
    targets: readonly number[][],
  ): boolean {
    return targets.some(
      (target) => similarity(embedding, target) >= similarityThreshold,
    );
  }

  async function embedTextWithRetry(
    text: string,
    persistentFailureMessage: string,
  ): Promise<number[]> {
    return withGenerationRetry(
      async () =>
        assertValidEmbedding(await provider.embedText(text)),
      persistentFailureMessage,
    );
  }

  async function bestEffortCardEmbedding(
    card: IdeaCard,
    persistentFailureMessage: string,
  ): Promise<number[] | null> {
    if (isValidEmbedding(card.embedding)) return card.embedding;
    try {
      return await embedTextWithRetry(
        ideaEmbeddingText(card),
        persistentFailureMessage,
      );
    } catch (error) {
      if (error instanceof QuotaExhaustedError) throw error;
      return null;
    }
  }

  async function generateDedupedDeck(params: {
    input: GenerateDeckInput;
    directions: ContentDirection[];
    historicalEmbeddings: number[][];
  }): Promise<EmbeddedDeckCard[]> {
    let attemptInput = params.input;
    let bestAccepted: EmbeddedDeckCard[] = [];

    for (
      let attempt = 0;
      attempt < MAX_DEDUPE_REGENERATION_ATTEMPTS;
      attempt += 1
    ) {
      const generated = await provider.generateDeck(attemptInput);
      const normalized = normalizeDeckCards(
        generated,
        params.directions,
        attemptInput.platforms,
        MAX_DECK_CARDS,
      );
      const embedded: EmbeddedDeckCard[] = [];
      for (const card of normalized) {
        const embedding = assertValidEmbedding(
          await provider.embedText(ideaEmbeddingText(card)),
        );
        embedded.push({ ...card, embedding });
      }

      const seen = [...params.historicalEmbeddings];
      const accepted: EmbeddedDeckCard[] = [];
      const duplicates: EmbeddedDeckCard[] = [];
      for (const card of embedded) {
        if (isDuplicateEmbedding(card.embedding, seen)) {
          duplicates.push(card);
        } else {
          accepted.push(card);
          seen.push(card.embedding);
        }
      }

      if (accepted.length > bestAccepted.length) {
        bestAccepted = accepted;
      }
      if (duplicates.length === 0) {
        return accepted;
      }
      if (attempt === MAX_DEDUPE_REGENERATION_ATTEMPTS - 1) {
        break;
      }
      attemptInput = {
        ...attemptInput,
        recentHistory: appendRecentHistory(
          attemptInput.recentHistory ?? [],
          duplicates.map((card) => ({
            hook: card.hook,
            directionName: card.directionName,
          })),
        ),
      };
    }

    if (bestAccepted.length === 0) {
      throw new GenerationError(PERSISTENT_DECK_FAILURE_MESSAGE);
    }
    return bestAccepted;
  }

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
    const { commitment, updatedCommitment, card, updatedCard, outcome } = params;
    // Claim the active Commitment and its exact card first. A concurrent
    // Publish, Skip, Reject, or finalization that already transitioned the
    // Commitment causes this condition to fail instead of overwriting it.
    const claimed = await repo.updateCommitmentConditional(
      commitment.creatorId,
      commitment.id,
      { status: "active", ideaCardId: card.id },
      {
        status: updatedCommitment.status,
        resolvedAt: updatedCommitment.resolvedAt,
        publishNoteOrLink: updatedCommitment.publishNoteOrLink,
        updatedAt: updatedCommitment.updatedAt,
      },
    );
    if (!claimed) {
      const current = await repo.getCommitment(commitment.creatorId, commitment.id);
      if (!current || current.status !== "active") {
        throw new DayFinalizedError(
          "This Local Day is already resolved and cannot be changed.",
        );
      }
      throw new ConflictError(
        "This Commitment changed while it was being updated. Refresh and try again.",
      );
    }

    let cardUpdated = false;
    try {
      const updatedCardClaim = await repo.updateIdeaCardConditional(
        updatedCard,
        { state: card.state, updatedAt: card.updatedAt },
      );
      if (!updatedCardClaim) {
        throw new ConflictError(
          "This Content Idea changed while the Local Day was being resolved. Refresh and try again.",
        );
      }
      cardUpdated = true;
      await repo.insertDayOutcome(outcome);
    } catch (error) {
      if (cardUpdated) {
        try {
          await repo.updateIdeaCardConditional(card, {
            state: updatedCard.state,
            updatedAt: updatedCard.updatedAt,
          });
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      try {
        await repo.updateCommitmentConditional(
          commitment.creatorId,
          commitment.id,
          {
            status: updatedCommitment.status,
            resolvedAt: updatedCommitment.resolvedAt,
            ideaCardId: card.id,
          },
          {
            status: commitment.status,
            resolvedAt: commitment.resolvedAt,
            publishNoteOrLink: commitment.publishNoteOrLink,
            updatedAt: commitment.updatedAt,
          },
        );
      } catch {
        // Best-effort rollback; the original error is authoritative.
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

  type ReminderDispatchOutcome = {
    status: "sent" | "cancelled" | "pending" | "failed" | "skipped";
    delivered: number;
    pruned: number;
  };

  function buildReminderPayload(
    kind: PushReminderKind,
    commitment: Commitment,
  ): PushNotificationPayload {
    const hook = commitment.ideaSnapshot.hook.trim();
    const title =
      kind === "start"
        ? "Your Commitment has started"
        : "3 hours left on today's Commitment";
    const body =
      kind === "start"
        ? `You locked "${hook}". Publish it or skip today before your Deadline.`
        : `"${hook}" is still unresolved. Publish it or skip the day before midnight.`;
    return {
      kind,
      commitmentId: commitment.id,
      title,
      body,
      url: "/today",
      tag: `sonder-${kind === "start" ? "start" : "three-hour"}-${commitment.id}`,
    };
  }

  async function ensureCommitmentReminders(
    profile: CreatorProfile,
    commitment: Commitment,
    at: string,
  ): Promise<CommitmentReminder[]> {
    const existing = await repo.listCommitmentReminders(profile.id, {
      commitmentId: commitment.id,
    });
    const byKind = new Map(
      existing.map((reminder) => [reminder.kind, reminder]),
    );
    const deadlineMs = Date.parse(commitment.deadlineAt);
    const lockedAtMs = Date.parse(commitment.lockedAt);
    const specs: Array<{ kind: PushReminderKind; dueAt: string }> = [
      { kind: "start", dueAt: commitment.lockedAt },
    ];
    if (Number.isFinite(deadlineMs) && Number.isFinite(lockedAtMs)) {
      const threeHourDueMs = deadlineMs - THREE_HOUR_REMINDER_LEAD_MS;
      if (threeHourDueMs > lockedAtMs) {
        specs.push({
          kind: "three_hour",
          dueAt: new Date(threeHourDueMs).toISOString(),
        });
      }
    }
    const reminders: CommitmentReminder[] = [];
    for (const spec of specs) {
      const existingReminder = byKind.get(spec.kind);
      if (existingReminder) {
        reminders.push(existingReminder);
        continue;
      }
      const created = await repo.upsertCommitmentReminder({
        id: ids(),
        creatorId: profile.id,
        commitmentId: commitment.id,
        kind: spec.kind,
        dueAt: spec.dueAt,
        status: "pending",
        sentAt: null,
        cancelledAt: null,
        createdAt: at,
        updatedAt: at,
      });
      reminders.push(created);
    }
    return reminders;
  }

  async function recordReminderCancellation(
    creatorId: string,
    commitmentId: string,
    kind: PushReminderKind,
    cancelledAt: string,
  ): Promise<void> {
    try {
      await push.cancelReminder?.({
        creatorId,
        commitmentId,
        kind,
        cancelledAt,
      });
    } catch (error) {
      console.error("Push reminder cancellation notification failed", error);
    }
  }

  async function cancelCommitmentReminders(
    creatorId: string,
    commitmentId: string,
    cancelledAt: string,
  ): Promise<number> {
    const reminders = await repo.listCommitmentReminders(creatorId, {
      commitmentId,
    });
    let cancelled = 0;
    const notifiedKinds = new Set<PushReminderKind>();
    for (const reminder of reminders) {
      if (reminder.status === "cancelled") continue;
      if (reminder.status === "pending" || reminder.status === "processing") {
        const updated = await repo.updateCommitmentReminderConditional(
          creatorId,
          reminder.id,
          ["pending", "processing"],
          {
            status: "cancelled",
            cancelledAt,
            updatedAt: cancelledAt,
          },
        );
        if (updated) cancelled += 1;
      }
      if (!notifiedKinds.has(reminder.kind)) {
        notifiedKinds.add(reminder.kind);
        await recordReminderCancellation(
          creatorId,
          commitmentId,
          reminder.kind,
          cancelledAt,
        );
      }
    }
    return cancelled;
  }

  async function safeCancelCommitmentReminders(
    creatorId: string,
    commitmentId: string,
    cancelledAt: string,
  ): Promise<number> {
    try {
      return await cancelCommitmentReminders(
        creatorId,
        commitmentId,
        cancelledAt,
      );
    } catch (error) {
      console.error("Failed to cancel Commitment push reminders", error);
      return 0;
    }
  }

  async function markCommitmentThreeHourReminderSent(
    commitment: Commitment,
    sentAt: string,
  ): Promise<void> {
    if (commitment.threeHourReminderSentAt) return;
    try {
      await repo.updateCommitmentConditional(
        commitment.creatorId,
        commitment.id,
        { status: "active", threeHourReminderSentAtIsNull: true },
        { threeHourReminderSentAt: sentAt, updatedAt: sentAt },
      );
    } catch (error) {
      console.error("Failed to record three-hour reminder delivery", error);
    }
  }

  async function dispatchReminder(
    profile: CreatorProfile,
    commitment: Commitment,
    reminder: CommitmentReminder,
    now: Date,
  ): Promise<ReminderDispatchOutcome> {
    const outcome: ReminderDispatchOutcome = {
      status: "skipped",
      delivered: 0,
      pruned: 0,
    };
    if (reminder.status !== "pending") return outcome;
    const nowIso = now.toISOString();
    const dueMs = Date.parse(reminder.dueAt);
    if (!Number.isFinite(dueMs) || dueMs > now.getTime()) return outcome;

    // Atomically claim the reminder so concurrent cron workers cannot both
    // deliver it. All final writes below require this worker's `processing`
    // ownership.
    const claimed = await repo.updateCommitmentReminderConditional(
      profile.id,
      reminder.id,
      ["pending"],
      { status: "processing", updatedAt: nowIso },
    );
    if (!claimed) return outcome;

    const transition = async (
      patch: CommitmentReminderPatch,
    ): Promise<boolean> => {
      const updated = await repo.updateCommitmentReminderConditional(
        profile.id,
        reminder.id,
        ["processing"],
        patch,
      );
      return Boolean(updated);
    };

    const cancel = async () => {
      const cancelled = await transition({
        status: "cancelled",
        cancelledAt: nowIso,
        updatedAt: nowIso,
      });
      if (cancelled) {
        await recordReminderCancellation(
          profile.id,
          commitment.id,
          reminder.kind,
          nowIso,
        );
      }
      outcome.status = "cancelled";
      return outcome;
    };

    const current = await repo.getCommitment(profile.id, commitment.id);
    const deadlineMs = Date.parse(current?.deadlineAt ?? "");
    if (
      !current ||
      current.status !== "active" ||
      !Number.isFinite(deadlineMs) ||
      now.getTime() >= deadlineMs
    ) {
      return cancel();
    }
    const dayOutcome = await repo.getDayOutcomeForLocalDay(
      profile.id,
      current.localDay,
    );
    if (dayOutcome) {
      return cancel();
    }
    if (
      reminder.kind === "three_hour" &&
      current.threeHourReminderSentAt
    ) {
      const applied = await transition({
        status: "sent",
        sentAt: current.threeHourReminderSentAt,
        updatedAt: nowIso,
      });
      outcome.status = applied ? "sent" : "skipped";
      return outcome;
    }

    const subscriptions = await repo.listPushSubscriptions(profile.id);
    if (subscriptions.length === 0) {
      const applied = await transition({
        status: "sent",
        sentAt: nowIso,
        updatedAt: nowIso,
      });
      if (applied) {
        if (reminder.kind === "three_hour") {
          await markCommitmentThreeHourReminderSent(current, nowIso);
        }
        outcome.status = "sent";
      }
      return outcome;
    }

    const payload = buildReminderPayload(reminder.kind, current);
    let delivered = 0;
    let transientFailed = 0;
    let permanentFailed = 0;
    let pruned = 0;
    for (const subscription of subscriptions) {
      let result: PushSendResult | void;
      try {
        result = await push.send(subscription, payload);
      } catch {
        result = { ok: false, transient: true };
      }
      if (result === undefined || result.ok) {
        delivered += 1;
        continue;
      }
      if (result.expired) {
        try {
          const removed = await repo.deletePushSubscription(
            profile.id,
            subscription.endpoint,
          );
          if (removed) pruned += 1;
        } catch (error) {
          console.error("Failed to prune expired push subscription", error);
        }
        continue;
      }
      if (result.transient === false) {
        permanentFailed += 1;
      } else {
        transientFailed += 1;
      }
    }
    outcome.delivered = delivered;
    outcome.pruned = pruned;

    if (delivered > 0) {
      const applied = await transition({
        status: "sent",
        sentAt: nowIso,
        updatedAt: nowIso,
      });
      if (applied) {
        if (reminder.kind === "three_hour") {
          await markCommitmentThreeHourReminderSent(current, nowIso);
        }
        outcome.status = "sent";
      }
      return outcome;
    }
    if (transientFailed > 0) {
      const applied = await transition({
        status: "pending",
        updatedAt: nowIso,
      });
      if (applied) outcome.status = "pending";
      return outcome;
    }
    if (permanentFailed > 0) {
      const applied = await transition({
        status: "failed",
        updatedAt: nowIso,
      });
      if (applied) outcome.status = "failed";
      return outcome;
    }
    // All subscriptions were expired and pruned; there is nothing left to
    // retry, so the reminder is complete.
    const applied = await transition({
      status: "sent",
      sentAt: nowIso,
      updatedAt: nowIso,
    });
    if (applied) {
      if (reminder.kind === "three_hour") {
        await markCommitmentThreeHourReminderSent(current, nowIso);
      }
      outcome.status = "sent";
    }
    return outcome;
  }

  async function processDueReminders(
    now: Date,
  ): Promise<ReminderRunResult> {
    const result: ReminderRunResult = {
      creatorsProcessed: 0,
      remindersProcessed: 0,
      remindersSent: 0,
      remindersCancelled: 0,
      remindersFailed: 0,
      notificationsDelivered: 0,
      subscriptionsPruned: 0,
    };
    const profiles = await repo.listProfiles();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();

    for (const profile of profiles) {
      const pending = await repo.listCommitmentReminders(profile.id, {
        status: "pending",
      });
      if (pending.length === 0) continue;
      result.creatorsProcessed += 1;

      for (const reminder of pending) {
        const dueMs = Date.parse(reminder.dueAt);
        if (!Number.isFinite(dueMs) || dueMs > nowMs) continue;
        result.remindersProcessed += 1;
        try {
          const commitment = await repo.getCommitment(
            profile.id,
            reminder.commitmentId,
          );
          if (!commitment) {
            const cancelled = await repo.updateCommitmentReminderConditional(
              profile.id,
              reminder.id,
              ["pending"],
              {
                status: "cancelled",
                cancelledAt: nowIso,
                updatedAt: nowIso,
              },
            );
            if (cancelled) {
              result.remindersCancelled += 1;
              await recordReminderCancellation(
                profile.id,
                reminder.commitmentId,
                reminder.kind,
                nowIso,
              );
            }
            continue;
          }
          const dispatch = await dispatchReminder(
            profile,
            commitment,
            reminder,
            now,
          );
          result.notificationsDelivered += dispatch.delivered;
          result.subscriptionsPruned += dispatch.pruned;
          if (dispatch.status === "sent") result.remindersSent += 1;
          else if (dispatch.status === "cancelled") {
            result.remindersCancelled += 1;
          } else if (
            dispatch.status === "pending" ||
            dispatch.status === "failed"
          ) {
            result.remindersFailed += 1;
          }
        } catch (error) {
          result.remindersFailed += 1;
          console.error("Failed to process Commitment push reminder", error);
        }
      }
    }
    return result;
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
    if (profile.onboardedAt) {
      throw new ConflictError(
        "Onboarding is already complete. Your original setup and history have been kept.",
      );
    }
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

  async function requestDirectionProposal(
    input: DirectionProposalInput,
  ): Promise<ContentDirectionDraft[]> {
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
      mode: "onboarding",
    };

    return requestDirectionProposal(input);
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
    const proposed: ContentDirection[] = validated.map((draft) => ({
      id: ids(),
      creatorId,
      name: draft.name,
      description: draft.description,
      status: "active",
      createdAt: now,
      updatedAt: now,
      retiredAt: null,
    }));

    const inserted: ContentDirection[] = [];
    const retiredOriginals: ContentDirection[] = [];
    try {
      for (const direction of proposed) {
        inserted.push(await repo.insertContentDirection(direction));
      }
      for (const direction of previouslyActive) {
        await repo.retireContentDirection(creatorId, direction.id, now);
        retiredOriginals.push(direction);
      }
    } catch (error) {
      for (const original of [...retiredOriginals].reverse()) {
        try {
          await repo.updateContentDirection(original);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      for (const direction of [...inserted].reverse()) {
        try {
          await repo.deleteContentDirection(creatorId, direction.id);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      throw error;
    }

    return repo.listContentDirections(creatorId, { status: "active" });
  }

  async function getActiveDirections(
    creatorId: string,
  ): Promise<ContentDirection[]> {
    return repo.listContentDirections(creatorId, { status: "active" });
  }

  function assertRefreshAnswersComplete(answers: OnboardingAnswers): void {
    if (
      !answers.q1.trim() ||
      !answers.q2.trim() ||
      !answers.q3.trim() ||
      !answers.q4.trim()
    ) {
      throw new ValidationError(
        "Answer all five Onboarding Questions before refreshing Content Directions.",
      );
    }
    if (selectedPlatforms(answers).length === 0) {
      throw new ValidationError(
        "Select at least one publishing platform before refreshing Content Directions.",
      );
    }
    if (!answers.goal) {
      throw new ValidationError(
        "Choose a primary goal before refreshing Content Directions.",
      );
    }
  }

  async function getDirectionRefreshState(
    creatorId: string,
  ): Promise<DirectionRefreshState> {
    const profile = await requireProfile(creatorId);
    const [activeDirections, retiredDirections] = await Promise.all([
      repo.listContentDirections(creatorId, { status: "active" }),
      repo.listContentDirections(creatorId, { status: "retired" }),
    ]);
    const matchedLanguage = detectDominantLanguage(profile.answers);
    return {
      profile,
      answers: profile.answers,
      language: profile.language,
      matchedLanguage,
      writingLanguage: effectiveLanguage(profile.language, profile.answers),
      activeDirections,
      retiredDirections,
    };
  }

  async function proposeDirectionRefresh(
    creatorId: string,
    rawAnswers: unknown,
  ): Promise<DirectionRefreshProposal> {
    const profile = await requireProfile(creatorId);
    const answers = normalizeAnswers(rawAnswers, profile.answers);
    assertRefreshAnswersComplete(answers);
    const [activeDirections, retiredDirections] = await Promise.all([
      repo.listContentDirections(creatorId, { status: "active" }),
      repo.listContentDirections(creatorId, { status: "retired" }),
    ]);
    const matchedLanguage = detectDominantLanguage(answers);
    const writingLanguage = effectiveLanguage(profile.language, answers);
    const input: DirectionProposalInput = {
      answers,
      language: writingLanguage,
      platforms: selectedPlatforms(answers),
      goal: answers.goal,
      mode: "refresh",
      currentAnswers: profile.answers,
      activeDirections: activeDirections.map((direction) => ({
        name: direction.name,
        description: direction.description,
      })),
      retiredDirections: retiredDirections.map((direction) => ({
        name: direction.name,
        description: direction.description,
      })),
    };
    const proposedDirections = await requestDirectionProposal(input);
    return {
      answers,
      language: profile.language,
      matchedLanguage,
      writingLanguage,
      proposedDirections,
      activeDirections,
      retiredDirections,
    };
  }

  function parseActiveDecisions(
    input: unknown,
    activeDirections: ContentDirection[],
  ): Map<string, "keep" | "replace"> {
    if (!Array.isArray(input)) {
      throw new ValidationError(
        "Choose whether to keep or replace each active Content Direction.",
      );
    }
    const decisions = new Map<string, "keep" | "replace">();
    for (const item of input) {
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new ValidationError(
          "Each active Content Direction decision must be an object.",
        );
      }
      const candidate = item as Record<string, unknown>;
      if (
        typeof candidate.id !== "string" ||
        candidate.id.trim().length === 0
      ) {
        throw new ValidationError(
          "Each active Content Direction decision needs a direction id.",
        );
      }
      if (candidate.action !== "keep" && candidate.action !== "replace") {
        throw new ValidationError(
          'Active Content Direction decisions must be "keep" or "replace".',
        );
      }
      const id = candidate.id.trim();
      if (decisions.has(id)) {
        throw new ValidationError(
          "Each active Content Direction can only have one decision.",
        );
      }
      decisions.set(id, candidate.action);
    }
    const activeIds = new Set(activeDirections.map((direction) => direction.id));
    if (decisions.size !== activeDirections.length) {
      throw new ValidationError(
        "Include one keep or replace decision for every active Content Direction.",
      );
    }
    for (const id of decisions.keys()) {
      if (!activeIds.has(id)) {
        throw new ValidationError(
          "A Content Direction decision refers to an unknown or inactive Content Direction.",
        );
      }
    }
    return decisions;
  }

  function parseProposedDecisions(
    input: unknown,
    proposedCount: number,
  ): Map<number, "keep" | "skip"> {
    if (!Array.isArray(input)) {
      throw new ValidationError(
        "Choose whether to keep or skip each proposed Content Direction.",
      );
    }
    const decisions = new Map<number, "keep" | "skip">();
    for (const item of input) {
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new ValidationError(
          "Each proposed Content Direction decision must be an object.",
        );
      }
      const candidate = item as Record<string, unknown>;
      if (
        typeof candidate.index !== "number" ||
        !Number.isInteger(candidate.index) ||
        candidate.index < 0 ||
        candidate.index >= proposedCount
      ) {
        throw new ValidationError(
          "A proposed Content Direction decision has an invalid index.",
        );
      }
      if (candidate.action !== "keep" && candidate.action !== "skip") {
        throw new ValidationError(
          'Proposed Content Direction decisions must be "keep" or "skip".',
        );
      }
      if (decisions.has(candidate.index)) {
        throw new ValidationError(
          "Each proposed Content Direction can only have one decision.",
        );
      }
      decisions.set(candidate.index, candidate.action);
    }
    if (decisions.size !== proposedCount) {
      throw new ValidationError(
        "Include one keep or skip decision for every proposed Content Direction.",
      );
    }
    return decisions;
  }

  async function applyDirectionRefresh(
    creatorId: string,
    input: ApplyDirectionRefreshInput,
  ): Promise<DirectionRefreshResult> {
    const profile = await requireProfile(creatorId);
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Content Direction Refresh input is invalid.");
    }
    const answers = normalizeAnswers(input.answers, profile.answers);
    assertRefreshAnswersComplete(answers);
    const proposedDirections = validateContentDirectionDrafts(
      input.proposedDirections,
    );
    const activeDirections = await repo.listContentDirections(creatorId, {
      status: "active",
    });
    const activeDecisions = parseActiveDecisions(
      input.activeDecisions,
      activeDirections,
    );
    const proposedDecisions = parseProposedDecisions(
      input.proposedDecisions,
      proposedDirections.length,
    );

    const keptActive = activeDirections.filter(
      (direction) => activeDecisions.get(direction.id) === "keep",
    );
    const replacedActive = activeDirections.filter(
      (direction) => activeDecisions.get(direction.id) === "replace",
    );
    const keptProposed = proposedDirections.filter(
      (_direction, index) => proposedDecisions.get(index) === "keep",
    );
    const activeCount = keptActive.length + keptProposed.length;
    if (
      activeCount < MIN_CONTENT_DIRECTIONS ||
      activeCount > MAX_CONTENT_DIRECTIONS
    ) {
      throw new ValidationError(
        `Keep between ${MIN_CONTENT_DIRECTIONS} and ${MAX_CONTENT_DIRECTIONS} active Content Directions.`,
      );
    }

    const now = nowIso();
    const newDirections: ContentDirection[] = keptProposed.map((draft) => ({
      id: ids(),
      creatorId,
      name: draft.name,
      description: draft.description,
      status: "active",
      createdAt: now,
      updatedAt: now,
      retiredAt: null,
    }));
    const updatedProfile: CreatorProfile = {
      ...profile,
      answers,
      updatedAt: now,
    };

    const inserted: ContentDirection[] = [];
    const retiredOriginals: ContentDirection[] = [];
    try {
      for (const direction of newDirections) {
        inserted.push(await repo.insertContentDirection(direction));
      }
      for (const direction of replacedActive) {
        await repo.retireContentDirection(creatorId, direction.id, now);
        retiredOriginals.push(direction);
      }
      await repo.updateProfile(updatedProfile);
    } catch (error) {
      for (const original of [...retiredOriginals].reverse()) {
        try {
          await repo.updateContentDirection(original);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      for (const direction of [...inserted].reverse()) {
        try {
          await repo.deleteContentDirection(creatorId, direction.id);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      throw error;
    }

    const [activeAfter, retiredAfter] = await Promise.all([
      repo.listContentDirections(creatorId, { status: "active" }),
      repo.listContentDirections(creatorId, { status: "retired" }),
    ]);
    return {
      profile: updatedProfile,
      answers,
      language: updatedProfile.language,
      matchedLanguage: detectDominantLanguage(answers),
      writingLanguage: effectiveLanguage(
        updatedProfile.language,
        answers,
      ),
      activeDirections: activeAfter,
      retiredDirections: retiredAfter,
    };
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
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new TransientGenerationError(
        "The model returned an empty Deck.",
      );
    }
    const effectiveCount = Math.min(raw.length, targetCount);
    if (effectiveCount < 1) {
      throw new TransientGenerationError(
        "The model returned an empty Deck.",
      );
    }

    const parsed: Array<{
      direction: ContentDirection;
      hook: string;
      angle: string;
      providerFormat: string;
      providerPlatform: string;
    }> = [];

    for (const item of raw.slice(0, effectiveCount)) {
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
      effectiveCount,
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
    const platformQuotas = targetDirectionCounts(
      platforms.length,
      effectiveCount,
    );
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

  function normalizeReplacementCard(
    raw: unknown,
    params: {
      commitment: Commitment;
      lockedDirection: { id: string; name: string; description: string };
      selected: string[];
      existingCards: IdeaCard[];
    },
  ): NormalizedDeckCard {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      throw new TransientGenerationError(
        "The model returned a malformed replacement Content Idea.",
      );
    }
    const candidate = raw as Record<string, unknown>;
    const rawDirectionId =
      typeof candidate.directionId === "string"
        ? candidate.directionId.trim()
        : "";
    const rawDirectionName =
      typeof candidate.directionName === "string"
        ? candidate.directionName.trim()
        : "";
    if (!rawDirectionId && !rawDirectionName) {
      throw new TransientGenerationError(
        "The model returned a replacement Content Idea without the locked Content Direction.",
      );
    }
    if (rawDirectionId && rawDirectionId !== params.lockedDirection.id) {
      throw new TransientGenerationError(
        "The model returned a replacement Content Idea for a different Content Direction.",
      );
    }
    if (
      rawDirectionName &&
      rawDirectionName.toLowerCase() !==
        params.lockedDirection.name.trim().toLowerCase()
    ) {
      throw new TransientGenerationError(
        "The model returned a replacement Content Idea for a different Content Direction.",
      );
    }
    if (
      typeof candidate.hook !== "string" ||
      candidate.hook.trim().length === 0 ||
      typeof candidate.angle !== "string" ||
      candidate.angle.trim().length === 0
    ) {
      throw new TransientGenerationError(
        "The model returned a replacement Content Idea without a hook or angle.",
      );
    }

    const platforms = params.selected.length > 0 ? params.selected : ["Other"];
    const providerPlatform =
      typeof candidate.platform === "string"
        ? candidate.platform.trim()
        : "";
    let platform = platforms.find(
      (item) => item.toLowerCase() === providerPlatform.toLowerCase(),
    );
    if (!platform) {
      const platformUsage = new Map<string, number>();
      for (const card of params.existingCards) {
        platformUsage.set(
          card.platform,
          (platformUsage.get(card.platform) ?? 0) + 1,
        );
      }
      platform = [...platforms].sort(
        (a, b) =>
          (platformUsage.get(a) ?? 0) - (platformUsage.get(b) ?? 0) ||
          platforms.indexOf(a) - platforms.indexOf(b),
      )[0];
    }

    const allowedFormats = formatsForPlatform(platform);
    const providerFormat =
      typeof candidate.format === "string" ? candidate.format.trim() : "";
    let format: ContentFormat;
    if (allowedFormats.includes(providerFormat as ContentFormat)) {
      format = providerFormat as ContentFormat;
    } else {
      const platformFormatUsage = params.existingCards.filter(
        (card) => card.platform === platform,
      ).length;
      format = allowedFormats[platformFormatUsage % allowedFormats.length];
    }

    return {
      directionId: params.commitment.directionId,
      directionName: params.lockedDirection.name,
      hook: candidate.hook.trim(),
      angle: candidate.angle.trim(),
      format,
      platform,
    };
  }

  async function composeTodayState(params: {
    profile: CreatorProfile;
    timezone: string;
    directions: ContentDirection[];
    now: Date;
    localDay: string;
    deck: Deck | null;
    cards: IdeaCard[];
    commitment: Commitment | null;
    dayOutcome: DayOutcome | null;
  }): Promise<TodayState> {
    const {
      profile,
      timezone,
      directions,
      now,
      localDay,
      deck,
      cards,
      commitment,
      dayOutcome,
    } = params;
    const startDay = onboardingStartDay(profile);
    const rejectionEvents = await repo.listRejectionEvents(profile.id, {
      localDay,
    });
    const rejectionCards =
      commitment && deck?.id !== commitment.deckId
        ? sortCardsByPosition(
            await repo.listIdeaCards(profile.id, commitment.deckId),
          )
        : cards;

    let publishedDays = new Set<string>();
    let directionHistory = buildDirectionPublishedHistory({
      startDay,
      today: localDay,
      publishedOutcomes: [],
      commitments: [],
      activeDirections: directions,
    });
    if (startDay) {
      const [outcomes, commitments] = await Promise.all([
        repo.listDayOutcomes(profile.id, {
          fromLocalDay: startDay,
          toLocalDay: localDay,
        }),
        repo.listCommitments(profile.id, {
          fromLocalDay: startDay,
          toLocalDay: localDay,
        }),
      ]);
      const publishedOutcomes = outcomes.filter(
        (outcome) =>
          outcome.outcome === "published" &&
          outcome.localDay >= startDay &&
          outcome.localDay <= localDay,
      );
      publishedDays = new Set(
        publishedOutcomes.map((outcome) => outcome.localDay),
      );
      directionHistory = buildDirectionPublishedHistory({
        startDay,
        today: localDay,
        publishedOutcomes,
        commitments,
        activeDirections: directions,
      });
    }

    return {
      localDay,
      timezone,
      now: now.toISOString(),
      deck,
      cards,
      commitment,
      dayOutcome,
      ...todayAvailability(commitment, dayOutcome, now, rejectionCards),
      rejectionEvents,
      directions,
      profile,
      weeklyProgress: buildWeeklyQuotaProgress(
        localDay,
        profile.weeklyQuota,
        publishedDays,
      ),
      directionHistory,
    };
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
    return composeTodayState({
      profile,
      timezone,
      directions,
      now,
      localDay,
      deck,
      cards,
      commitment,
      dayOutcome,
    });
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
      return composeTodayState({
        profile,
        timezone,
        directions,
        now,
        localDay,
        deck: cached,
        cards,
        commitment,
        dayOutcome,
      });
    }

    if (cached) {
      const activeCommitments = await repo.listCommitments(creatorId, {
        status: "active",
      });
      const activeCommitment = activeCommitments.find(
        (commitment) =>
          commitment.deckId === cached.id &&
          Date.parse(commitment.deadlineAt) > now.getTime(),
      );
      if (activeCommitment) {
        // Never replace a Deck that still owns an active Commitment with a
        // future absolute Deadline; preserve the Commitment and its card.
        const cachedCards = sortCardsByPosition(
          await repo.listIdeaCards(creatorId, cached.id),
        );
        const dayOutcome = await repo.getDayOutcomeForLocalDay(
          creatorId,
          localDay,
        );
        return composeTodayState({
          profile,
          timezone,
          directions,
          now,
          localDay,
          deck: cached,
          cards: cachedCards,
          commitment: activeCommitment,
          dayOutcome,
        });
      }
    }

    const history = await loadHistoricalContext(creatorId);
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
      recentHistory: history.recentHistory,
      historicalIdeas: history.ideas.map((idea) => ({
        hook: idea.hook,
        angle: idea.angle,
        directionName: idea.directionName,
      })),
    };

    const normalized = await withGenerationRetry(
      () =>
        generateDedupedDeck({
          input,
          directions,
          historicalEmbeddings: history.embeddings,
        }),
      PERSISTENT_DECK_FAILURE_MESSAGE,
    );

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
      embedding: card.embedding,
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
          return composeTodayState({
            profile,
            timezone,
            directions,
            now: new Date(generatedAt),
            localDay,
            deck: raced,
            cards: racedCards,
            commitment,
            dayOutcome,
          });
        }
      }
      throw error;
    }

    const [commitment, dayOutcome] = await Promise.all([
      repo.getCommitmentForLocalDay(creatorId, localDay),
      repo.getDayOutcomeForLocalDay(creatorId, localDay),
    ]);
    return composeTodayState({
      profile,
      timezone,
      directions,
      now,
      localDay,
      deck,
      cards,
      commitment,
      dayOutcome,
    });
  }

  async function listPushSubscriptions(
    creatorId: string,
  ): Promise<PushSubscription[]> {
    await requireProfile(creatorId);
    return repo.listPushSubscriptions(creatorId);
  }

  async function savePushSubscription(
    creatorId: string,
    input: unknown,
  ): Promise<PushSubscription> {
    const profile = await requireProfile(creatorId);
    const { endpoint, keys } = validatePushSubscriptionInput(input);
    const existing = await repo.listPushSubscriptions(creatorId);
    const match = existing.find(
      (candidate) => candidate.endpoint === endpoint,
    );
    const now = nowIso();
    const saved = await repo.upsertPushSubscription({
      id: match?.id ?? ids(),
      creatorId,
      endpoint,
      keys,
      createdAt: match?.createdAt ?? now,
    });
    if (!profile.remindersEnabled) {
      await repo.updateProfile({
        ...profile,
        remindersEnabled: true,
        updatedAt: now,
      });
    }
    return saved;
  }

  async function removePushSubscription(
    creatorId: string,
    inputEndpoint: unknown,
  ): Promise<PushSubscriptionRemovalResult> {
    const profile = await requireProfile(creatorId);
    const endpoint = validatePushEndpoint(inputEndpoint);
    const removed = await repo.deletePushSubscription(creatorId, endpoint);
    const remaining = await repo.listPushSubscriptions(creatorId);
    const remindersEnabled = remaining.length > 0;
    if (profile.remindersEnabled !== remindersEnabled) {
      await repo.updateProfile({
        ...profile,
        remindersEnabled,
        updatedAt: nowIso(),
      });
    }
    return {
      removed,
      subscriptionsRemaining: remaining.length,
      remindersEnabled,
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

    try {
      const reminders = await ensureCommitmentReminders(
        profile,
        commitment,
        lockedAt,
      );
      const startReminder = reminders.find(
        (reminder) => reminder.kind === "start",
      );
      if (startReminder) {
        await dispatchReminder(profile, commitment, startReminder, now);
      }
    } catch (error) {
      // Push reminder failures must never break Locking a Content Idea.
      console.error("Failed to schedule Commitment reminders", error);
    }

    const directions = await getActiveDirections(creatorId);
    return loadTodayState(profile, timezone, directions, now);
  }

  async function rejectIdea(
    creatorId: string,
    input: RejectIdeaInput,
  ): Promise<RejectIdeaResult> {
    const profile = await requireProfile(creatorId);
    if (!profile.onboardedAt) {
      throw new ValidationError(
        "Complete onboarding before rejecting a Content Idea.",
      );
    }
    const commitmentId =
      typeof input?.commitmentId === "string"
        ? input.commitmentId.trim()
        : "";
    if (!commitmentId) {
      throw new ValidationError(
        "A Commitment id is required to reject a Content Idea.",
      );
    }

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
        "This Local Day is already finalized. A Content Idea cannot be rejected after its Deadline.",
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
    const currentCard = cards.find(
      (card) => card.id === commitment.ideaCardId,
    );
    if (!currentCard) {
      throw new NotFoundError("Content Idea not found.");
    }

    const nowIso = now.toISOString();
    const cachedReplacement = nextCachedRejectionCard(cards, commitment);
    if (!cachedReplacement) {
      const freshUsed = freshRejectionsUsed(cards);
      if (freshUsed >= MAX_FRESH_REJECTIONS_PER_DAY) {
        throw new RejectLimitReachedError(REJECT_LIMIT_REASON);
      }
    }
    const currentEmbedding = await bestEffortCardEmbedding(
      currentCard,
      PERSISTENT_REJECTION_FAILURE_MESSAGE,
    );
    const currentCardWithEmbedding: IdeaCard = {
      ...currentCard,
      embedding: currentEmbedding,
    };
    let replacementCard: IdeaCard;
    let isFreshReplacement = false;

    if (cachedReplacement) {
      const cachedEmbedding = await bestEffortCardEmbedding(
        cachedReplacement,
        PERSISTENT_REJECTION_FAILURE_MESSAGE,
      );
      replacementCard = {
        ...cachedReplacement,
        embedding: cachedEmbedding ?? cachedReplacement.embedding,
        state: "locked",
        updatedAt: nowIso,
      };
    } else {
      const activeDirections = await getActiveDirections(creatorId);
      const lockedName = lockedDirectionName(commitment);
      const lockedDirection =
        activeDirections.find(
          (direction) => direction.id === commitment.directionId,
        ) ??
        ({
          id: commitment.directionId,
          name: lockedName,
          description: "",
        } as ContentDirection);
      const directionsSnapshot = activeDirections.some(
        (direction) => direction.id === lockedDirection.id,
      )
        ? activeDirections.map((direction) => ({
            id: direction.id,
            name: direction.name,
            description: direction.description,
          }))
        : [
            {
              id: lockedDirection.id,
              name: lockedDirection.name,
              description: lockedDirection.description,
            },
            ...activeDirections.map((direction) => ({
              id: direction.id,
              name: direction.name,
              description: direction.description,
            })),
          ];

      const history = await loadHistoricalContext(creatorId);
      const historicalEmbeddings = [
        ...history.embeddings,
        ...(isValidEmbedding(currentCardWithEmbedding.embedding)
          ? [currentCardWithEmbedding.embedding]
          : []),
      ];
      let attemptHistory = appendRecentHistory(history.recentHistory, [
        {
          hook: currentCardWithEmbedding.hook,
          directionName: currentCardWithEmbedding.directionName,
        },
      ]);
      let attemptExcludedHooks = uniqueHooks([
        ...history.ideas.map((idea) => idea.hook),
        currentCardWithEmbedding.hook,
      ]);
      let attemptHistoricalIdeas = [
        ...history.ideas.map((idea) => ({
          hook: idea.hook,
          angle: idea.angle,
          directionName: idea.directionName,
        })),
        {
          hook: currentCardWithEmbedding.hook,
          angle: currentCardWithEmbedding.angle,
          directionName: currentCardWithEmbedding.directionName,
        },
      ];
      const baseReplacementInput: GenerateReplacementInput = {
        answers: profile.answers,
        language: effectiveLanguage(profile.language, profile.answers),
        directions: directionsSnapshot,
        direction: {
          id: lockedDirection.id,
          name: lockedDirection.name,
          description: lockedDirection.description,
        },
        platforms: selectedPlatforms(profile.answers),
        goal: profile.answers.goal,
        recentHistory: attemptHistory,
        excludedHooks: attemptExcludedHooks,
        historicalIdeas: attemptHistoricalIdeas,
      };

      const generatedReplacement = await withGenerationRetry(async () => {
        const generated = await provider.generateReplacement({
          ...baseReplacementInput,
          recentHistory: attemptHistory,
          excludedHooks: attemptExcludedHooks,
          historicalIdeas: attemptHistoricalIdeas,
        });
        const candidate = normalizeReplacementCard(generated, {
          commitment,
          lockedDirection: {
            id: lockedDirection.id,
            name: lockedDirection.name,
            description: lockedDirection.description,
          },
          selected: baseReplacementInput.platforms,
          existingCards: cards,
        });
        const embedding = assertValidEmbedding(
          await provider.embedText(ideaEmbeddingText(candidate)),
        );
        if (isDuplicateEmbedding(embedding, historicalEmbeddings)) {
          attemptHistory = appendRecentHistory(attemptHistory, [
            {
              hook: candidate.hook,
              directionName: candidate.directionName,
            },
          ]);
          attemptExcludedHooks = uniqueHooks([
            ...attemptExcludedHooks,
            candidate.hook,
          ]);
          attemptHistoricalIdeas = [
            ...attemptHistoricalIdeas,
            {
              hook: candidate.hook,
              angle: candidate.angle,
              directionName: candidate.directionName,
            },
          ];
          throw new TransientGenerationError(
            "The generated replacement Content Idea was too similar to a past Content Idea.",
          );
        }
        return { normalized: candidate, embedding };
      }, PERSISTENT_REJECTION_FAILURE_MESSAGE);

      const maxPosition = cards.reduce(
        (max, card) => Math.max(max, card.position),
        -1,
      );
      replacementCard = {
        id: ids(),
        deckId: commitment.deckId,
        creatorId,
        directionId: commitment.directionId,
        directionName: lockedDirection.name,
        hook: generatedReplacement.normalized.hook,
        angle: generatedReplacement.normalized.angle,
        format: generatedReplacement.normalized.format,
        platform: generatedReplacement.normalized.platform,
        position: maxPosition + 1,
        embedding: generatedReplacement.embedding,
        state: "locked",
        isFresh: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      isFreshReplacement = true;
    }

    // Generation can be slow. Re-check that this Commitment is still active
    // and still points at the same Content Idea before mutating anything.
    const latestCommitment = await repo.getCommitment(creatorId, commitmentId);
    if (!latestCommitment || latestCommitment.status !== "active") {
      throw new DayFinalizedError(
        "This Commitment is already resolved and cannot be changed.",
      );
    }
    if (latestCommitment.ideaCardId !== commitment.ideaCardId) {
      throw new ConflictError(
        "This Commitment changed while rejecting a Content Idea. Refresh and try again.",
      );
    }

    const rejectedCard: IdeaCard = {
      ...currentCardWithEmbedding,
      state: "rejected",
      updatedAt: nowIso,
    };
    const updatedCommitment: Commitment = {
      ...commitment,
      ideaCardId: replacementCard.id,
      ideaSnapshot: ideaSnapshotFromCard(replacementCard),
      updatedAt: nowIso,
    };
    const event: RejectionEvent = {
      id: ids(),
      creatorId,
      commitmentId: commitment.id,
      rejectedCardId: currentCard.id,
      replacementCardId: replacementCard.id,
      rejectedIdeaSnapshot: ideaSnapshotFromCard(currentCard),
      createdAt: nowIso,
    };

    let freshInserted = false;
    let rejectedUpdated = false;
    let replacementUpdated = false;
    let commitmentUpdated = false;
    try {
      if (isFreshReplacement) {
        await repo.insertIdeaCard(replacementCard);
        freshInserted = true;
      }
      const rejectedClaim = await repo.updateIdeaCardConditional(
        rejectedCard,
        { state: currentCard.state, updatedAt: currentCard.updatedAt },
      );
      if (!rejectedClaim) {
        throw new ConflictError(
          "This Content Idea changed while it was being rejected. Refresh and try again.",
        );
      }
      rejectedUpdated = true;
      if (!isFreshReplacement && cachedReplacement) {
        const replacementClaim = await repo.updateIdeaCardConditional(
          replacementCard,
          {
            state: cachedReplacement.state,
            updatedAt: cachedReplacement.updatedAt,
          },
        );
        if (!replacementClaim) {
          throw new ConflictError(
            "The replacement Content Idea changed while it was being selected. Refresh and try again.",
          );
        }
        replacementUpdated = true;
      }
      const swapped = await repo.updateCommitmentConditional(
        creatorId,
        commitment.id,
        { status: "active", ideaCardId: commitment.ideaCardId },
        {
          ideaCardId: replacementCard.id,
          ideaSnapshot: updatedCommitment.ideaSnapshot,
          updatedAt: nowIso,
        },
      );
      if (!swapped) {
        const current = await repo.getCommitment(creatorId, commitment.id);
        if (!current || current.status !== "active") {
          throw new DayFinalizedError(
            "This Commitment is already resolved and cannot be changed.",
          );
        }
        throw new ConflictError(
          "This Commitment changed while rejecting a Content Idea. Refresh and try again.",
        );
      }
      commitmentUpdated = true;
      await repo.insertRejectionEvent(event);
    } catch (error) {
      let rollbackOwned = true;
      if (commitmentUpdated) {
        rollbackOwned = false;
        try {
          const restored = await repo.updateCommitmentConditional(
            creatorId,
            commitment.id,
            { status: "active", ideaCardId: replacementCard.id },
            {
              ideaCardId: commitment.ideaCardId,
              ideaSnapshot: commitment.ideaSnapshot,
              updatedAt: commitment.updatedAt,
            },
          );
          rollbackOwned = Boolean(restored);
        } catch {
          // Best-effort rollback; the original error is authoritative.
        }
      }
      if (rollbackOwned) {
        if (replacementUpdated && cachedReplacement) {
          try {
            const replacementForRollback: IdeaCard = {
              ...replacementCard,
              state: cachedReplacement.state,
              updatedAt: cachedReplacement.updatedAt,
            };
            await repo.updateIdeaCardConditional(replacementForRollback, {
              state: replacementCard.state,
              updatedAt: replacementCard.updatedAt,
            });
          } catch {
            // Best-effort rollback; the original error is authoritative.
          }
        }
        if (rejectedUpdated) {
          try {
            await repo.updateIdeaCardConditional(currentCard, {
              state: rejectedCard.state,
              updatedAt: rejectedCard.updatedAt,
            });
          } catch {
            // Best-effort rollback; the original error is authoritative.
          }
        }
        if (freshInserted) {
          try {
            await repo.deleteIdeaCard(creatorId, replacementCard.id);
          } catch {
            // Best-effort rollback; the original error is authoritative.
          }
        }
      }
      throw error;
    }

    const timezone = resolveTimezone(profile);
    const directions = await getActiveDirections(creatorId);
    const today = await loadTodayState(profile, timezone, directions, now);
    return { ...today, rejectionEvent: event };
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
    await safeCancelCommitmentReminders(creatorId, commitment.id, resolvedAt);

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
      await safeCancelCommitmentReminders(creatorId, commitment.id, resolvedAt);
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
      const targetDeck = await repo.getDeckForLocalDay(creatorId, localDay);
      if (targetDeck) {
        const expiresMs = Date.parse(targetDeck.expiresAt);
        if (!Number.isFinite(expiresMs) || now.getTime() >= expiresMs) {
          throw new DayFinalizedError(
            "This Local Day is already finalized and cannot be changed.",
          );
        }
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

  async function finalizeProfileMissedDays(
    profile: CreatorProfile,
    now: Date,
    timezoneOverride?: string,
  ): Promise<FinalizationResult> {
    const storedTimezone =
      profile.timezone && isValidTimeZone(profile.timezone)
        ? profile.timezone
        : "UTC";
    const timezone =
      timezoneOverride !== undefined && isValidTimeZone(timezoneOverride)
        ? timezoneOverride
        : storedTimezone;
    const onboardedAtMs =
      profile.onboardedAt !== null ? Date.parse(profile.onboardedAt) : NaN;
    const startDay =
      profile.onboardedLocalDay ??
      (Number.isFinite(onboardedAtMs)
        ? localDayString(new Date(onboardedAtMs), storedTimezone)
        : null);
    if (!startDay) {
      return {
        creatorsProcessed: 0,
        missedDaysCreated: 0,
        commitmentsMissed: 0,
      };
    }

    const finalizedAt = now.toISOString();
    let missedDaysCreated = 0;
    let commitmentsMissed = 0;
    const currentLocalDay = localDayString(now, timezone);
    const commitments = await repo.listCommitments(profile.id);
    const outcomes = await repo.listDayOutcomes(profile.id, {
      fromLocalDay: startDay,
    });
    const outcomeByDay = new Map(
      outcomes.map((outcome) => [outcome.localDay, outcome]),
    );
    const pendingActiveDays = new Set<string>();

    for (const commitment of commitments) {
      if (commitment.status !== "active") continue;
      const deadlineMs = Date.parse(commitment.deadlineAt);
      if (!Number.isFinite(deadlineMs)) continue;
      if (deadlineMs > now.getTime()) {
        // Travel can move the Local Day past an active Commitment's stored
        // Local Day before its absolute Deadline. The Deadline still wins.
        pendingActiveDays.add(commitment.localDay);
        continue;
      }

      const claimed = await repo.updateCommitmentConditional(
        profile.id,
        commitment.id,
        { status: "active" },
        {
          status: "missed",
          resolvedAt: commitment.deadlineAt,
          updatedAt: finalizedAt,
        },
      );
      if (!claimed) {
        // A concurrent Publish, Skip, Reject, or finalization already moved
        // this Commitment; never overwrite the winner's resolution.
        continue;
      }
      await safeCancelCommitmentReminders(
        profile.id,
        commitment.id,
        finalizedAt,
      );
      commitmentsMissed += 1;

      const cards = await repo.listIdeaCards(profile.id, commitment.deckId);
      const currentCard = cards.find(
        (card) => card.id === commitment.ideaCardId,
      );
      if (currentCard && currentCard.state !== "missed") {
        await repo.updateIdeaCardConditional(
          {
            ...currentCard,
            state: "missed",
            updatedAt: finalizedAt,
          },
          { state: currentCard.state, updatedAt: currentCard.updatedAt },
        );
      }

      if (
        !outcomeByDay.has(commitment.localDay) &&
        commitment.localDay >= startDay
      ) {
        const outcome: DayOutcome = {
          id: ids(),
          creatorId: profile.id,
          localDay: commitment.localDay,
          outcome: "missed",
          outcomeAt: commitment.deadlineAt,
          commitmentId: commitment.id,
          createdAt: finalizedAt,
        };
        try {
          const inserted = await repo.insertDayOutcome(outcome);
          outcomeByDay.set(inserted.localDay, inserted);
          missedDaysCreated += 1;
        } catch (error) {
          if (!(error instanceof ConflictError)) throw error;
          const raced = await repo.getDayOutcomeForLocalDay(
            profile.id,
            commitment.localDay,
          );
          if (raced) outcomeByDay.set(raced.localDay, raced);
        }
      }
    }

    const yesterday = addLocalDays(currentLocalDay, -1);
    if (startDay <= yesterday) {
      for (const localDay of localDaysBetween(startDay, yesterday)) {
        if (outcomeByDay.has(localDay)) continue;
        if (pendingActiveDays.has(localDay)) continue;
        const commitment = commitments.find(
          (item) => item.localDay === localDay,
        );
        const outcome: DayOutcome = {
          id: ids(),
          creatorId: profile.id,
          localDay,
          outcome: "missed",
          outcomeAt: finalizedAt,
          commitmentId: commitment?.id ?? null,
          createdAt: finalizedAt,
        };
        try {
          const inserted = await repo.insertDayOutcome(outcome);
          outcomeByDay.set(inserted.localDay, inserted);
          missedDaysCreated += 1;
        } catch (error) {
          if (!(error instanceof ConflictError)) throw error;
          const raced = await repo.getDayOutcomeForLocalDay(
            profile.id,
            localDay,
          );
          if (raced) outcomeByDay.set(raced.localDay, raced);
        }
      }
    }

    return {
      creatorsProcessed: 1,
      missedDaysCreated,
      commitmentsMissed,
    };
  }

  async function finalizeMissedDays(
    nowOverride?: Date,
  ): Promise<FinalizationResult> {
    const now = nowOverride ?? clock();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      throw new ValidationError("Finalization time must be a valid Date.");
    }
    const profiles = await repo.listProfiles();
    let creatorsProcessed = 0;
    let missedDaysCreated = 0;
    let commitmentsMissed = 0;

    for (const profile of profiles) {
      const result = await finalizeProfileMissedDays(profile, now);
      creatorsProcessed += result.creatorsProcessed;
      missedDaysCreated += result.missedDaysCreated;
      commitmentsMissed += result.commitmentsMissed;
    }

    return {
      creatorsProcessed,
      missedDaysCreated,
      commitmentsMissed,
    };
  }

  async function getJournal(
    creatorId: string,
    options: JournalOptions = {},
  ): Promise<Journal> {
    const profile = await requireProfile(creatorId);
    const timezone = resolveTimezone(profile, options);
    const now = options.now ?? clock();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      throw new ValidationError("Journal time must be a valid Date.");
    }

    const startDay = onboardingStartDay(profile);
    const currentLocalDay = localDayString(now, timezone);
    if (!startDay) {
      return {
        timezone,
        today: currentLocalDay,
        now: now.toISOString(),
        onboardedLocalDay: null,
        rows: [],
        activity: [],
      };
    }

    // Catch up finalized past days for this Creator before reading the Journal.
    await finalizeProfileMissedDays(profile, now, timezone);

    const [commitments, outcomes, rejectionEvents] = await Promise.all([
      repo.listCommitments(creatorId, {
        fromLocalDay: startDay,
        toLocalDay: currentLocalDay,
      }),
      repo.listDayOutcomes(creatorId, {
        fromLocalDay: startDay,
        toLocalDay: currentLocalDay,
      }),
      repo.listRejectionEvents(creatorId, {
        fromLocalDay: startDay,
        toLocalDay: currentLocalDay,
      }),
    ]);

    const commitmentByDay = new Map(
      commitments.map((commitment) => [commitment.localDay, commitment]),
    );
    const outcomeByDay = new Map(
      outcomes.map((outcome) => [outcome.localDay, outcome]),
    );

    const eventsByCommitment = new Map<string, RejectionEvent[]>();
    for (const event of rejectionEvents) {
      const list = eventsByCommitment.get(event.commitmentId) ?? [];
      list.push(event);
      eventsByCommitment.set(event.commitmentId, list);
    }
    for (const list of eventsByCommitment.values()) {
      list.sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
    }

    const cardsByDeck = new Map<string, Map<string, IdeaCard>>();
    const commitmentIdsWithRejections = new Set(
      rejectionEvents.map((event) => event.commitmentId),
    );
    await Promise.all(
      commitments
        .filter((commitment) => commitmentIdsWithRejections.has(commitment.id))
        .map(async (commitment) => {
          const cards = await repo.listIdeaCards(creatorId, commitment.deckId);
          cardsByDeck.set(
            commitment.deckId,
            new Map(cards.map((card) => [card.id, card])),
          );
        }),
    );

    const rows: JournalRow[] = localDaysBetween(
      startDay,
      currentLocalDay,
    ).map((localDay) => {
      const commitment = commitmentByDay.get(localDay) ?? null;
      const persistedOutcome = outcomeByDay.get(localDay) ?? null;
      let outcome: DayOutcomeValue | null = persistedOutcome?.outcome ?? null;
      let outcomeAt: string | null = persistedOutcome?.outcomeAt ?? null;
      let resolvedAt: string | null =
        persistedOutcome?.outcomeAt ?? commitment?.resolvedAt ?? null;

      if (!outcome && localDay < currentLocalDay) {
        const deadlineMs = commitment ? Date.parse(commitment.deadlineAt) : NaN;
        const pendingActive =
          commitment?.status === "active" &&
          Number.isFinite(deadlineMs) &&
          deadlineMs > now.getTime();
        if (!pendingActive) {
          outcome = "missed";
          outcomeAt = commitment?.deadlineAt ?? now.toISOString();
          resolvedAt = outcomeAt;
        }
      }

      const rejections: JournalRejection[] = [];
      if (commitment) {
        const events = eventsByCommitment.get(commitment.id) ?? [];
        const cards = cardsByDeck.get(commitment.deckId);
        for (const event of events) {
          const rejectedCard = cards?.get(event.rejectedCardId);
          const rejectedDirection: DirectionSnapshot = {
            id:
              rejectedCard?.directionId ||
              commitment.directionSnapshot.id ||
              commitment.directionId,
            name:
              event.rejectedIdeaSnapshot.directionName ||
              rejectedCard?.directionName ||
              commitment.directionSnapshot.name ||
              commitment.ideaSnapshot.directionName,
          };
          const replacementCard = cards?.get(event.replacementCardId);
          const replacementIdeaSnapshot = replacementCard
            ? ideaSnapshotFromCard(replacementCard)
            : commitment.ideaSnapshot;
          const replacementDirection: DirectionSnapshot = {
            id: commitment.directionSnapshot.id || commitment.directionId,
            name:
              commitment.directionSnapshot.name ||
              replacementCard?.directionName ||
              commitment.ideaSnapshot.directionName ||
              event.rejectedIdeaSnapshot.directionName,
          };
          rejections.push({
            id: event.id,
            commitmentId: event.commitmentId,
            rejectedCardId: event.rejectedCardId,
            replacementCardId: event.replacementCardId,
            rejectedIdeaSnapshot: event.rejectedIdeaSnapshot,
            rejectedDirection,
            replacementIdeaSnapshot,
            replacementDirection,
            createdAt: event.createdAt,
          });
        }
      }

      return {
        localDay,
        outcome,
        outcomeAt,
        resolvedAt,
        commitment,
        rejections,
      };
    });

    const activity: JournalActivityDay[] = rows.map((row) => ({
      localDay: row.localDay,
      published: row.outcome === "published" ? 1 : 0,
      skipped: row.outcome === "skipped" ? 1 : 0,
      missed: row.outcome === "missed" ? 1 : 0,
    }));

    // Newest Local Day first.
    rows.reverse();
    return {
      timezone,
      today: currentLocalDay,
      now: now.toISOString(),
      onboardedLocalDay: startDay,
      rows,
      activity,
    };
  }

  async function getAnalytics(
    creatorId: string,
    options: AnalyticsOptions = {},
  ): Promise<AnalyticsData> {
    const profile = await requireProfile(creatorId);
    const timezone = resolveTimezone(profile, options);
    const now = options.now ?? clock();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      throw new ValidationError("Analytics time must be a valid Date.");
    }

    const startDay = onboardingStartDay(profile);
    const today = localDayString(now, timezone);
    const week = isoWeekRange(today);
    const weeklyQuota = profile.weeklyQuota;
    const activeDirections = await repo.listContentDirections(creatorId, {
      status: "active",
    });

    if (!startDay) {
      const weeklyProgress = buildWeeklyQuotaProgress(
        today,
        weeklyQuota,
        new Set(),
      );
      return {
        timezone,
        today,
        now: now.toISOString(),
        onboardedLocalDay: null,
        currentWeek: analyticsCurrentWeek(
          week.start,
          week.end,
          0,
          weeklyQuota,
          weeklyProgress.days,
        ),
        pastWeeks: [],
        byDirection: sortAnalyticsDirections(
          activeDirections.map((direction) => ({
            directionName: direction.name,
            publishedCount: 0,
            active: true,
          })),
        ),
        directionHistory: buildDirectionPublishedHistory({
          startDay: null,
          today,
          publishedOutcomes: [],
          commitments: [],
          activeDirections,
        }),
      };
    }

    // Catch up finalized past days for this Creator before aggregating, just
    // like the Journal, without closing today's still-open Local Day.
    await finalizeProfileMissedDays(profile, now, timezone);

    const [outcomes, commitments] = await Promise.all([
      repo.listDayOutcomes(creatorId, {
        fromLocalDay: startDay,
        toLocalDay: today,
      }),
      repo.listCommitments(creatorId, {
        fromLocalDay: startDay,
        toLocalDay: today,
      }),
    ]);
    const publishedOutcomes = outcomes.filter(
      (outcome) =>
        outcome.outcome === "published" &&
        outcome.localDay >= startDay &&
        outcome.localDay <= today,
    );
    const publishedDays = new Set(
      publishedOutcomes.map((outcome) => outcome.localDay),
    );
    const countPublished = (fromDay: string, toDay: string) => {
      let count = 0;
      for (const day of publishedDays) {
        if (day >= fromDay && day <= toDay) count += 1;
      }
      return count;
    };

    const firstWeekStart = mondayOfWeek(startDay);
    const pastWeekStarts: string[] = [];
    for (
      let weekStart = firstWeekStart;
      weekStart < week.start;
      weekStart = addLocalDays(weekStart, 7)
    ) {
      pastWeekStarts.push(weekStart);
    }
    const pastWeeks: AnalyticsPastWeek[] = pastWeekStarts
      .reverse()
      .map((weekStart) => {
        const weekEnd = addLocalDays(weekStart, 6);
        return {
          weekStart,
          weekEnd,
          publishedCount: countPublished(weekStart, weekEnd),
          includesOnboarding: startDay >= weekStart && startDay <= weekEnd,
        };
      });

    const commitmentById = new Map(
      commitments.map((commitment) => [commitment.id, commitment]),
    );
    const commitmentByDay = new Map(
      commitments.map((commitment) => [commitment.localDay, commitment]),
    );
    const directionCounts = new Map<string, number>();
    const publishedDirectionIds = new Set<string>();
    for (const outcome of publishedOutcomes) {
      const commitment =
        (outcome.commitmentId
          ? commitmentById.get(outcome.commitmentId)
          : undefined) ?? commitmentByDay.get(outcome.localDay);
      if (!commitment) continue;
      const directionName = (
        commitment.directionSnapshot.name ||
        commitment.ideaSnapshot.directionName ||
        ""
      ).trim();
      if (!directionName) continue;
      directionCounts.set(
        directionName,
        (directionCounts.get(directionName) ?? 0) + 1,
      );
      const directionId =
        commitment.directionSnapshot.id || commitment.directionId;
      if (directionId) publishedDirectionIds.add(directionId);
    }

    const activeNames = new Set(
      activeDirections.map((direction) => direction.name),
    );
    const directionRows = new Map<string, AnalyticsDirectionCount>();
    for (const direction of activeDirections) {
      const publishedCount = directionCounts.get(direction.name);
      if (publishedCount !== undefined) {
        directionRows.set(direction.name, {
          directionName: direction.name,
          publishedCount,
          active: true,
        });
      } else if (!publishedDirectionIds.has(direction.id)) {
        directionRows.set(direction.name, {
          directionName: direction.name,
          publishedCount: 0,
          active: true,
        });
      }
    }
    for (const [directionName, publishedCount] of directionCounts) {
      if (directionRows.has(directionName)) continue;
      directionRows.set(directionName, {
        directionName,
        publishedCount,
        active: activeNames.has(directionName),
      });
    }

    const weeklyProgress = buildWeeklyQuotaProgress(
      today,
      weeklyQuota,
      publishedDays,
    );
    return {
      timezone,
      today,
      now: now.toISOString(),
      onboardedLocalDay: startDay,
      currentWeek: analyticsCurrentWeek(
        week.start,
        week.end,
        countPublished(week.start, week.end),
        weeklyQuota,
        weeklyProgress.days,
      ),
      pastWeeks,
      byDirection: sortAnalyticsDirections([...directionRows.values()]),
      directionHistory: buildDirectionPublishedHistory({
        startDay,
        today,
        publishedOutcomes,
        commitments,
        activeDirections,
      }),
    };
  }

  async function runScheduledJobs(
    nowOverride?: Date,
  ): Promise<ScheduledJobsResult> {
    const now = nowOverride ?? clock();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      throw new ValidationError("Scheduled job time must be a valid Date.");
    }
    const finalization = await finalizeMissedDays(now);
    const reminders = await processDueReminders(now);
    return { finalization, reminders };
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
    getDirectionRefreshState,
    proposeDirectionRefresh,
    applyDirectionRefresh,
    assertCanGenerateDeck,
    getTodayState,
    getDeckState: getTodayState,
    getActiveCommitment,
    startDeck,
    lockIdea,
    rejectIdea,
    publishCommitment,
    skipDay,
    updateLastViewedIndex,
    finalizeMissedDays,
    getJournal,
    getAnalytics,
    runScheduledJobs,
    listPushSubscriptions,
    savePushSubscription,
    removePushSubscription,
  };
}

export type SonderService = ReturnType<typeof createSonderService>;
