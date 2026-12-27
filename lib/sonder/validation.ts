import { ValidationError } from "./errors";
import { isValidTimeZone } from "./time";
import {
  GOALS,
  MATCH_ANSWERS_LANGUAGE,
  MAX_CONTENT_DIRECTIONS,
  MIN_CONTENT_DIRECTIONS,
  PLATFORMS,
  SUPPORTED_LANGUAGES,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  type ContentDirectionDraft,
  type CreatorProfile,
  type GoalId,
  type LanguagePreference,
  type OnboardingAnswers,
  type Platform,
  type PushSubscriptionKeys,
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

const ALLOWED_PUSH_ENDPOINT_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
  "android.googleapis.com",
] as const;

function isAllowedPushEndpointHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    (ALLOWED_PUSH_ENDPOINT_HOSTS as readonly string[]).includes(host) ||
    host.endsWith(".notify.windows.com")
  );
}

export function validatePushEndpoint(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError("A push subscription endpoint is required.");
  }
  const endpoint = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new ValidationError(
      "Push subscription endpoint must be a valid HTTPS URL.",
    );
  }
  if (parsed.protocol !== "https:") {
    throw new ValidationError(
      "Push subscription endpoint must be a valid HTTPS URL.",
    );
  }
  if (parsed.username || parsed.password) {
    throw new ValidationError(
      "Push subscription endpoint must not include credentials.",
    );
  }
  if (!isAllowedPushEndpointHost(parsed.hostname)) {
    throw new ValidationError(
      "Push subscription endpoint must belong to a supported push service.",
    );
  }
  return endpoint;
}

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function decodeBase64Url(value: string, field: string): Buffer {
  if (!BASE64URL_PATTERN.test(value)) {
    throw new ValidationError(
      `Push subscription ${field} must be valid base64url.`,
    );
  }
  const decoded = Buffer.from(value, "base64url");
  if (decoded.toString("base64url") !== value) {
    throw new ValidationError(
      `Push subscription ${field} must be valid base64url.`,
    );
  }
  return decoded;
}

function validatePushKeys(rawKeys: unknown): PushSubscriptionKeys {
  if (
    rawKeys === null ||
    typeof rawKeys !== "object" ||
    Array.isArray(rawKeys)
  ) {
    throw new ValidationError(
      "Push subscription keys must include p256dh and auth.",
    );
  }
  const keysRecord = rawKeys as Record<string, unknown>;
  if (
    typeof keysRecord.p256dh !== "string" ||
    keysRecord.p256dh.trim().length === 0 ||
    typeof keysRecord.auth !== "string" ||
    keysRecord.auth.trim().length === 0
  ) {
    throw new ValidationError(
      "Push subscription keys must include p256dh and auth.",
    );
  }
  const p256dh = keysRecord.p256dh.trim();
  const auth = keysRecord.auth.trim();
  const p256dhBytes = decodeBase64Url(p256dh, "p256dh");
  if (p256dhBytes.length !== 65 || p256dhBytes[0] !== 0x04) {
    throw new ValidationError(
      "Push subscription p256dh must be an uncompressed P-256 public key.",
    );
  }
  const authBytes = decodeBase64Url(auth, "auth");
  if (authBytes.length !== 16) {
    throw new ValidationError(
      "Push subscription auth must be a 16-byte secret.",
    );
  }
  return { p256dh, auth };
}

export function validatePushSubscriptionInput(value: unknown): {
  endpoint: string;
  keys: PushSubscriptionKeys;
} {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError("Push subscription must be an object.");
  }
  const record = value as Record<string, unknown>;
  const endpoint = validatePushEndpoint(record.endpoint);

  return {
    endpoint,
    keys: validatePushKeys(record.keys),
  };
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

/**
 * Platforms selected for generation: the structured multi-select plus the
 * trimmed Other platform, deduplicated while preserving selection order.
 */
export function selectedPlatforms(
  answers: Pick<OnboardingAnswers, "platforms" | "otherPlatform">,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const candidate of [...answers.platforms, answers.otherPlatform]) {
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function validateContentDirectionDrafts(
  input: unknown,
): ContentDirectionDraft[] {
  if (!Array.isArray(input)) {
    throw new ValidationError("Content Directions must be submitted as a list.");
  }
  if (
    input.length < MIN_CONTENT_DIRECTIONS ||
    input.length > MAX_CONTENT_DIRECTIONS
  ) {
    throw new ValidationError(
      `Approve between ${MIN_CONTENT_DIRECTIONS} and ${MAX_CONTENT_DIRECTIONS} Content Directions.`,
    );
  }

  return input.map((item, index) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new ValidationError(
        `Content Direction ${index + 1} must include a name and description.`,
      );
    }
    const draft = item as Record<string, unknown>;
    if (typeof draft.name !== "string" || draft.name.trim().length === 0) {
      throw new ValidationError(
        `Content Direction ${index + 1} needs a name.`,
      );
    }
    if (
      typeof draft.description !== "string" ||
      draft.description.trim().length === 0
    ) {
      throw new ValidationError(
        `Content Direction ${index + 1} needs a description.`,
      );
    }
    return {
      name: draft.name.trim(),
      description: draft.description.trim(),
    };
  });
}
