import { ValidationError } from "./errors";
import { isValidTimeZone } from "./time";
import {
  GOALS,
  MATCH_ANSWERS_LANGUAGE,
  PLATFORMS,
  SUPPORTED_LANGUAGES,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  type CreatorProfile,
  type GoalId,
  type LanguagePreference,
  type OnboardingAnswers,
  type Platform,
  type SessionUser,
} from "./types";

const MAX_LONG_TEXT_LENGTH = 4000;

export function createEmptyAnswers(): OnboardingAnswers {
  return {
    q1: "",
    q2: "",
    q3: "",
    q4: "",
    platforms: [],
    otherPlatform: "",
    goal: "",
    notes: "",
  };
}

export function validateLanguage(value: unknown): LanguagePreference {
  if (typeof value !== "string") {
    throw new ValidationError("Language must be a supported language.");
  }
  if (value === MATCH_ANSWERS_LANGUAGE) return value;
  if ((SUPPORTED_LANGUAGES as readonly string[]).includes(value)) {
    return value as LanguagePreference;
  }
  throw new ValidationError(`Unsupported language: ${value}`);
}

export function validateTimezone(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError("Timezone must be an IANA timezone identifier.");
  }
  const timezone = value.trim();
  if (!isValidTimeZone(timezone)) {
    throw new ValidationError(`Invalid timezone: ${timezone}`);
  }
  return timezone;
}

export function validateWeeklyQuota(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < WEEKLY_QUOTA_MIN ||
    value > WEEKLY_QUOTA_MAX
  ) {
    throw new ValidationError(
      `Weekly Quota must be a whole number from ${WEEKLY_QUOTA_MIN} to ${WEEKLY_QUOTA_MAX}.`,
    );
  }
  return value;
}

export function validateSessionUser(
  user: Pick<SessionUser, "id" | "email" | "name"> | null | undefined,
): SessionUser {
  if (!user || typeof user.id !== "string" || user.id.trim().length === 0) {
    throw new ValidationError("A signed-in Creator id is required.");
  }
  if (typeof user.email !== "string" || user.email.trim().length === 0) {
    throw new ValidationError("A signed-in Creator email is required.");
  }
  const name =
    typeof user.name === "string" && user.name.trim().length > 0
      ? user.name.trim()
      : null;
  return {
    id: user.id.trim(),
    email: user.email.trim(),
    name,
  };
}

function validateAnswerText(
  value: unknown,
  field: string,
  fallback: string,
): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be text.`);
  }
  if (value.length > MAX_LONG_TEXT_LENGTH) {
    throw new ValidationError(`${field} is too long.`);
  }
  return value.trim();
}

function validatePlatforms(value: unknown, fallback: Platform[]): Platform[] {
  if (value === undefined) return [...fallback];
  if (!Array.isArray(value)) {
    throw new ValidationError("Platforms must be a list of supported platforms.");
  }
  const platforms: Platform[] = [];
  for (const item of value) {
    if (
      typeof item !== "string" ||
      !(PLATFORMS as readonly string[]).includes(item)
    ) {
      throw new ValidationError(`Unsupported platform: ${String(item)}`);
    }
    if (!platforms.includes(item as Platform)) {
      platforms.push(item as Platform);
    }
  }
  return platforms;
}

function validateGoal(value: unknown, fallback: GoalId | ""): GoalId | "" {
  if (value === undefined) return fallback;
  if (value === "") return "";
  if (
    typeof value !== "string" ||
    !GOALS.some((goal) => goal.id === value)
  ) {
    throw new ValidationError(`Unsupported goal: ${String(value)}`);
  }
  return value as GoalId;
}

export function normalizeAnswers(
  input: unknown,
  base: OnboardingAnswers = createEmptyAnswers(),
): OnboardingAnswers {
  if (input === undefined) {
    return {
      ...base,
      platforms: [...base.platforms],
    };
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Onboarding Answers must be an object.");
  }
  const patch = input as Partial<Record<keyof OnboardingAnswers, unknown>>;

  return {
    q1: validateAnswerText(patch.q1, "q1", base.q1),
    q2: validateAnswerText(patch.q2, "q2", base.q2),
    q3: validateAnswerText(patch.q3, "q3", base.q3),
    q4: validateAnswerText(patch.q4, "q4", base.q4),
    platforms: validatePlatforms(patch.platforms, base.platforms),
    otherPlatform: validateAnswerText(
      patch.otherPlatform,
      "otherPlatform",
      base.otherPlatform,
    ),
    goal: validateGoal(patch.goal, base.goal),
    notes: validateAnswerText(patch.notes, "notes", base.notes),
  };
}

export function isOnboardedProfile(
  profile: Pick<CreatorProfile, "onboardedAt"> | null | undefined,
): boolean {
  return Boolean(profile?.onboardedAt);
}
