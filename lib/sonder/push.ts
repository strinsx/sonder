import * as webPush from "web-push";

import { FakePushProvider } from "./fake-push";
import type {
  PushNotificationPayload,
  PushReminderKind,
  PushSubscription,
} from "./types";

export type PushSendResult =
  | { ok: true }
  | {
      ok: false;
      expired?: boolean;
      transient?: boolean;
      statusCode?: number;
      error?: string;
    };

export type PushCancellation = {
  creatorId: string;
  commitmentId: string;
  kind: PushReminderKind;
  cancelledAt?: string;
};

/**
 * Delivery boundary for Web Push. The production adapter speaks the Web Push
 * protocol with VAPID; local and test runtimes inject a deterministic fake.
 */
export interface PushProvider {
  send(
    subscription: PushSubscription,
    payload: PushNotificationPayload,
  ): Promise<PushSendResult | void> | PushSendResult | void;
  cancelReminder?(cancellation: PushCancellation): Promise<void> | void;
}

export type WebPushConfig = {
  subject: string;
  publicKey: string;
  privateKey: string;
};

export type WebPushSender = (
  subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  },
  payload: string,
  options: {
    vapidDetails: {
      subject: string;
      publicKey: string;
      privateKey: string;
    };
    TTL?: number;
    timeout?: number;
  },
) => Promise<{ statusCode: number }>;

export type WebPushProviderOptions = {
  env?: Record<string, string | undefined>;
  sendNotification?: WebPushSender;
  sleep?: (delayMs: number) => Promise<void>;
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
};

function isValidVapidSubject(subject: string): boolean {
  if (/^mailto:\S+$/i.test(subject)) return true;
  if (!/^https:\/\//i.test(subject)) return false;
  try {
    const parsed = new URL(subject);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Reads VAPID configuration. Returns null when any required value is missing
 * or invalid so callers fail safely without exposing key material.
 */
export function readWebPushConfig(
  env: Record<string, string | undefined> = process.env,
): WebPushConfig | null {
  const publicKey =
    env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
    env.VAPID_PUBLIC_KEY?.trim() ||
    "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = env.VAPID_SUBJECT?.trim() ?? "";
  if (!publicKey || !privateKey || !subject) return null;
  if (!isValidVapidSubject(subject)) return null;
  return { subject, publicKey, privateKey };
}

function statusCodeFromError(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const maybe = error as {
    statusCode?: unknown;
    status?: unknown;
    name?: unknown;
  };
  if (typeof maybe.statusCode === "number") return maybe.statusCode;
  if (typeof maybe.status === "number") return maybe.status;
  return undefined;
}

function defaultSleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

export class WebPushProvider implements PushProvider {
  private readonly env: Record<string, string | undefined>;
  private readonly sendNotification: WebPushSender;
  private readonly sleep: (delayMs: number) => Promise<void>;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly timeoutMs: number;

  constructor(options: WebPushProviderOptions = {}) {
    this.env = options.env ?? process.env;
    this.sendNotification =
      options.sendNotification ??
      ((subscription, payload, options) =>
        webPush.sendNotification(subscription, payload, options));
    this.sleep = options.sleep ?? defaultSleep;
    this.maxAttempts = Math.max(
      1,
      Math.floor(options.maxAttempts ?? 3),
    );
    this.baseDelayMs = Math.max(0, options.baseDelayMs ?? 150);
    this.timeoutMs = Math.max(1000, options.timeoutMs ?? 10_000);
  }

  async send(
    subscription: PushSubscription,
    payload: PushNotificationPayload,
  ): Promise<PushSendResult> {
    const config = readWebPushConfig(this.env);
    if (!config) {
      return {
        ok: false,
        transient: false,
        error: "Push notifications are not configured.",
      };
    }

    const body = JSON.stringify(payload);
    const ttl = payload.kind === "three_hour" ? 3 * 60 * 60 : 24 * 60 * 60;
    let lastStatus: number | undefined;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        await this.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.keys.p256dh,
              auth: subscription.keys.auth,
            },
          },
          body,
          {
            vapidDetails: {
              subject: config.subject,
              publicKey: config.publicKey,
              privateKey: config.privateKey,
            },
            TTL: ttl,
            timeout: this.timeoutMs,
          },
        );
        return { ok: true };
      } catch (error) {
        const statusCode = statusCodeFromError(error);
        lastStatus = statusCode;
        if (statusCode === 404 || statusCode === 410) {
          return {
            ok: false,
            expired: true,
            statusCode,
            error: "Push subscription has expired.",
          };
        }
        const transient =
          statusCode === undefined ||
          statusCode === 408 ||
          statusCode === 429 ||
          statusCode >= 500;
        if (!transient) {
          return {
            ok: false,
            expired: false,
            transient: false,
            statusCode,
            error: "Push service rejected the notification.",
          };
        }
        if (attempt >= this.maxAttempts) {
          return {
            ok: false,
            transient: true,
            statusCode,
            error: "Push service is unavailable.",
          };
        }
        await this.sleep(this.baseDelayMs * 2 ** (attempt - 1));
      }
    }

    return {
      ok: false,
      transient: true,
      statusCode: lastStatus,
      error: "Push service is unavailable.",
    };
  }
}

export type CreatePushProviderOptions = {
  localMode?: boolean;
  env?: Record<string, string | undefined>;
  sendNotification?: WebPushSender;
  sleep?: (delayMs: number) => Promise<void>;
};

export function createPushProvider(
  options: CreatePushProviderOptions = {},
): PushProvider {
  if (options.localMode) {
    return new FakePushProvider();
  }
  return new WebPushProvider({
    env: options.env,
    sendNotification: options.sendNotification,
    sleep: options.sleep,
  });
}
