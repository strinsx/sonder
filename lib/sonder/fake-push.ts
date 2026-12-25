import type { PushCancellation, PushProvider, PushSendResult } from "./push";
import type {
  PushNotificationPayload,
  PushReminderKind,
  PushSubscription,
} from "./types";

export type FakePushResponse =
  | PushSendResult
  | Error
  | ((
      subscription: PushSubscription,
      payload: PushNotificationPayload,
    ) => PushSendResult | Promise<PushSendResult>);

export type RecordedPushReminder = {
  creatorId: string;
  endpoint: string;
  kind: PushReminderKind;
  commitmentId: string;
  title: string;
  body: string;
  url: string;
  payload: PushNotificationPayload;
  subscription: PushSubscription;
  sentAt: string;
  at: string;
};

export type RecordedPushCancellation = {
  creatorId: string;
  commitmentId: string;
  kind: PushReminderKind;
  cancelledAt: string;
  at: string;
};

export type FakePushProviderOptions = {
  responses?: FakePushResponse[];
  clock?: () => Date;
};

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Deterministic PushProvider test seam. Successful sends and cancellations are
 * recorded in memory; scripted failures let tests exercise retries and pruning
 * without external push traffic.
 */
export class FakePushProvider implements PushProvider {
  readonly sent: RecordedPushReminder[] = [];
  readonly cancelled: RecordedPushCancellation[] = [];
  readonly attempts: Array<{
    subscription: PushSubscription;
    payload: PushNotificationPayload;
  }> = [];
  private readonly responses: FakePushResponse[];
  private readonly clock: () => Date;

  constructor(options: FakePushProviderOptions = {}) {
    this.responses = [...(options.responses ?? [])];
    this.clock = options.clock ?? (() => new Date());
  }

  queue(response: FakePushResponse): void {
    this.responses.push(response);
  }

  failNext(
    response: FakePushResponse = new Error("Push delivery failed."),
    count = 1,
  ): void {
    for (let index = 0; index < Math.max(1, count); index += 1) {
      this.responses.push(response);
    }
  }

  async send(
    subscription: PushSubscription,
    payload: PushNotificationPayload,
  ): Promise<PushSendResult> {
    this.attempts.push({
      subscription: clone(subscription),
      payload: clone(payload),
    });
    const next = this.responses.shift();
    let outcome: PushSendResult;
    if (next instanceof Error) {
      outcome = { ok: false, transient: true, error: next.message };
    } else if (typeof next === "function") {
      try {
        outcome = await next(clone(subscription), clone(payload));
      } catch (error) {
        outcome = {
          ok: false,
          transient: true,
          error: error instanceof Error ? error.message : "Push failed.",
        };
      }
    } else if (next) {
      outcome = next;
    } else {
      outcome = { ok: true };
    }

    if (outcome.ok !== false) {
      const sentAt = this.clock().toISOString();
      this.sent.push({
        creatorId: subscription.creatorId,
        endpoint: subscription.endpoint,
        kind: payload.kind,
        commitmentId: payload.commitmentId,
        title: payload.title,
        body: payload.body,
        url: payload.url,
        payload: clone(payload),
        subscription: clone(subscription),
        sentAt,
        at: sentAt,
      });
      return { ok: true };
    }
    return outcome;
  }

  cancelReminder(cancellation: PushCancellation): void {
    const cancelledAt =
      cancellation.cancelledAt ?? this.clock().toISOString();
    this.cancelled.push({
      creatorId: cancellation.creatorId,
      commitmentId: cancellation.commitmentId,
      kind: cancellation.kind,
      cancelledAt,
      at: cancelledAt,
    });
  }

  reset(): void {
    this.sent.length = 0;
    this.cancelled.length = 0;
    this.attempts.length = 0;
    this.responses.length = 0;
  }
}
