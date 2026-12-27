export const PLATFORMS = [
  "Instagram",
  "TikTok",
  "YouTube",
  "LinkedIn",
  "X",
  "Facebook",
  "Threads",
  "Pinterest",
  "Newsletter",
  "Blog",
] as const;

export type Platform = (typeof PLATFORMS)[number];

export const MATCH_ANSWERS_LANGUAGE = "match_answers" as const;

export const SUPPORTED_LANGUAGES = [
  "English",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Italian",
  "Japanese",
  "Hindi",
  "Arabic",
  "Chinese (Simplified)",
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export type LanguagePreference =
  | typeof MATCH_ANSWERS_LANGUAGE
  | SupportedLanguage;

export const LANGUAGE_OPTIONS = [
  { value: MATCH_ANSWERS_LANGUAGE, label: "Match my answers" },
  ...SUPPORTED_LANGUAGES.map((language) => ({
    value: language,
    label: language,
  })),
] as const satisfies readonly { value: LanguagePreference; label: string }[];

export const GOALS = [
  {
    id: "audience",
    label: "Building an audience",
    description: "Grow reach and a following around your work.",
  },
  {
    id: "authority",
    label: "Establishing authority",
    description: "Be seen as a trusted voice in your space.",
  },
  {
    id: "educate",
    label: "Educating",
    description: "Teach your audience something useful.",
  },
  {
    id: "entertain",
    label: "Entertaining",
    description: "Delight your audience and hold their attention.",
  },
  {
    id: "community",
    label: "Building a community",
    description: "Create belonging and conversation.",
  },
  {
    id: "customers",
    label: "Attracting customers",
    description: "Turn attention into interest in what you offer.",
  },
] as const;

export type GoalId = (typeof GOALS)[number]["id"];

export const GOAL_LABELS: Record<GoalId, string> = {
  audience: "building an audience",
  authority: "establishing authority",
  educate: "educating",
  entertain: "entertaining",
  community: "building a community",
  customers: "attracting customers",
};

export const ONBOARDING_QUESTIONS = [
  {
    id: "q1",
    short: "Your work",
    prompt: "What do you do, and what do you want to be known for?",
    helper:
      "A sentence or two is plenty. Think about the work you want to be known for, not just your job title.",
  },
  {
    id: "q2",
    short: "Your audience",
    prompt: "Who is the audience you want to reach?",
    helper:
      "Who are you speaking to? Think about where they are, what they worry about, and what they are trying to do.",
  },
  {
    id: "q3",
    short: "Your value",
    prompt: "What value can you bring to this audience?",
    helper:
      "What will they walk away with after reading, watching, or listening to your content?",
  },
  {
    id: "q4",
    short: "Your edge",
    prompt:
      "What makes you qualified or uniquely positioned to create this content?",
    helper:
      "Experience, a point of view, a story, proof — whatever makes your take unmistakably yours.",
  },
] as const;

export type QuestionId = (typeof ONBOARDING_QUESTIONS)[number]["id"];
export const QUESTION_IDS = ONBOARDING_QUESTIONS.map(
  (question) => question.id,
) as QuestionId[];

export const Q5_PROMPT =
  "Where do you plan to publish your content, and what do you want to achieve?";

export const FORMATS = [
  "Short video",
  "Carousel",
  "Single image",
  "Thread",
  "Long-form post",
  "Story",
  "Article",
] as const;

export type ContentFormat = (typeof FORMATS)[number];

export const PLATFORM_FORMATS: Record<Platform, readonly ContentFormat[]> = {
  Instagram: ["Short video", "Carousel", "Single image", "Story"],
  TikTok: ["Short video", "Story"],
  YouTube: ["Short video", "Long-form post", "Story"],
  LinkedIn: ["Long-form post", "Carousel", "Thread", "Single image"],
  X: ["Thread", "Single image", "Short video"],
  Facebook: ["Short video", "Carousel", "Long-form post", "Story", "Single image"],
  Threads: ["Thread", "Single image", "Short video"],
  Pinterest: ["Single image", "Carousel", "Story"],
  Newsletter: ["Article", "Long-form post"],
  Blog: ["Article", "Long-form post"],
};

export function formatsForPlatform(platform: string): readonly ContentFormat[] {
  return PLATFORM_FORMATS[platform as Platform] ?? FORMATS;
}

export const WEEKLY_QUOTA_MIN = 1;
export const WEEKLY_QUOTA_MAX = 7;
export const MIN_CONTENT_DIRECTIONS = 3;
export const MAX_CONTENT_DIRECTIONS = 5;
export const MAX_DECK_CARDS = 20;
export const MAX_FRESH_REJECTIONS_PER_DAY = 5;
export const EMBEDDING_DIMENSIONS = 768;
export const DEFAULT_SIMILARITY_THRESHOLD = 0.9;
export const THREE_HOUR_REMINDER_LEAD_MS = 3 * 60 * 60 * 1000;

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
};

export type OnboardingAnswers = {
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  platforms: Platform[];
  otherPlatform: string;
  goal: GoalId | "";
  notes: string;
};

export type CreatorProfile = {
  id: string;
  email: string;
  name: string | null;
  language: LanguagePreference;
  answers: OnboardingAnswers;
  weeklyQuota: number | null;
  onboardedAt: string | null;
  onboardedLocalDay: string | null;
  timezone: string | null;
  remindersEnabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ContentDirectionStatus = "active" | "retired";

export type ContentDirectionDraft = {
  name: string;
  description: string;
};

export type ContentDirection = ContentDirectionDraft & {
  id: string;
  creatorId: string;
  status: ContentDirectionStatus;
  createdAt: string;
  updatedAt: string;
  retiredAt: string | null;
};

export type Deck = {
  id: string;
  creatorId: string;
  localDay: string;
  timezone: string;
  lastViewedIndex: number;
  generatedAt: string;
  expiresAt: string;
};

export type IdeaCardState =
  | "available"
  | "locked"
  | "published"
  | "skipped"
  | "missed"
  | "rejected";

export type IdeaCard = {
  id: string;
  deckId: string;
  creatorId: string;
  directionId: string;
  directionName: string;
  hook: string;
  angle: string;
  format: ContentFormat;
  platform: string;
  position: number;
  embedding: number[] | null;
  state: IdeaCardState;
  isFresh: boolean;
  createdAt: string;
  updatedAt: string;
};

export type IdeaSnapshot = {
  directionName: string;
  hook: string;
  angle: string;
  format: ContentFormat;
  platform: string;
};

export type DirectionSnapshot = {
  id: string;
  name: string;
};

export type CommitmentStatus = "active" | "published" | "skipped" | "missed";

export type Commitment = {
  id: string;
  creatorId: string;
  deckId: string;
  localDay: string;
  ideaCardId: string;
  directionId: string;
  ideaSnapshot: IdeaSnapshot;
  directionSnapshot: DirectionSnapshot;
  lockedAt: string;
  deadlineAt: string;
  status: CommitmentStatus;
  resolvedAt: string | null;
  publishNoteOrLink: string | null;
  threeHourReminderSentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DayOutcomeValue = "published" | "skipped" | "missed";

export type DayOutcome = {
  id: string;
  creatorId: string;
  localDay: string;
  outcome: DayOutcomeValue;
  outcomeAt: string;
  commitmentId: string | null;
  createdAt: string;
};

export type RejectionEvent = {
  id: string;
  creatorId: string;
  commitmentId: string;
  rejectedCardId: string;
  replacementCardId: string;
  rejectedIdeaSnapshot: IdeaSnapshot;
  createdAt: string;
};

export type PushSubscriptionKeys = {
  p256dh: string;
  auth: string;
};

export type PushSubscription = {
  id: string;
  creatorId: string;
  endpoint: string;
  keys: PushSubscriptionKeys;
  createdAt: string;
};

export type PushReminderKind = "start" | "three_hour";

export type CommitmentReminderStatus =
  | "pending"
  | "processing"
  | "sent"
  | "cancelled"
  | "failed";

export type CommitmentReminder = {
  id: string;
  creatorId: string;
  commitmentId: string;
  kind: PushReminderKind;
  dueAt: string;
  status: CommitmentReminderStatus;
  sentAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PushNotificationPayload = {
  kind: PushReminderKind;
  commitmentId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
};

export type WeeklyQuotaSuggestion = {
  suggested: number;
  reason: string;
};

/**
 * Provider-level Content Idea draft returned by Deck generation. The server
 * normalizes, assigns positions, and validates every field before persisting.
 */
export type GeneratedIdeaCard = {
  directionId?: string;
  directionName?: string;
  hook: string;
  angle: string;
  format?: string;
  platform?: string;
};

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };
