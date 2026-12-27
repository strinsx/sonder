import { describe, expect, it, vi } from "vitest";

import { FakePushProvider } from "@/lib/sonder/fake-push";
import {
  WebPushProvider,
  readWebPushConfig,
} from "@/lib/sonder/push";
import type { PushNotificationPayload, PushSubscription } from "@/lib/sonder/types";

const SUBSCRIPTION: PushSubscription = {
  id: "sub-1",
  creatorId: "creator-1",
  endpoint: "https://fcm.googleapis.com/fcm/send/device-a",
  keys: { p256dh: "BEpLTE1OT1BRUlNUVVZXWFlaW1xdXl9gYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXp7fH1-f4CBgoOEhYaHiIk", auth: "SUpLTE1OT1BRUlNUVVZXWA" },
  createdAt: "2026-01-15T10:00:00.000Z",
};

const PAYLOAD: PushNotificationPayload = {
  kind: "start",
  commitmentId: "commitment-1",
  title: "Your Commitment has started",
  body: "Publish or skip it before midnight.",
  url: "/today",
  tag: "sonder-start-commitment-1",
};

const ENV = {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "public-key",
  VAPID_PRIVATE_KEY: "private-key",
  VAPID_SUBJECT: "mailto:reminders@sonder.test",
};

function webPushError(statusCode: number) {
  const error = new Error(`Push failed with ${statusCode}`) as Error & {
    statusCode: number;
  };
  error.name = "WebPushError";
  error.statusCode = statusCode;
  return error;
}

describe("Production Web Push provider", () => {
  it("validates VAPID configuration without logging private keys", () => {
    expect(readWebPushConfig(ENV)).toEqual({
      publicKey: "public-key",
      privateKey: "private-key",
      subject: "mailto:reminders@sonder.test",
    });
    expect(
      readWebPushConfig({
        VAPID_PUBLIC_KEY: "fallback-public",
        VAPID_PRIVATE_KEY: "private-key",
        VAPID_SUBJECT: "https://sonder.test",
      }),
    ).toMatchObject({ publicKey: "fallback-public" });

    expect(readWebPushConfig({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: " public-key " })).toBeNull();
    expect(
      readWebPushConfig({ ...ENV, VAPID_SUBJECT: "not-a-subject" }),
    ).toBeNull();
    expect(
      readWebPushConfig({ ...ENV, VAPID_PRIVATE_KEY: "   " }),
    ).toBeNull();
  });

  it("sends the JSON payload with VAPID details and maps 404/410 to expired", async () => {
    const sendNotification = vi.fn().mockResolvedValue({ statusCode: 201 });
    const provider = new WebPushProvider({
      env: ENV,
      sendNotification,
      sleep: async () => {},
    });

    await expect(provider.send(SUBSCRIPTION, PAYLOAD)).resolves.toMatchObject({
      ok: true,
    });
    expect(sendNotification).toHaveBeenCalledTimes(1);
    const [subscriptionArg, payloadArg, optionsArg] =
      sendNotification.mock.calls[0];
    expect(subscriptionArg).toEqual({
      endpoint: SUBSCRIPTION.endpoint,
      keys: SUBSCRIPTION.keys,
    });
    expect(JSON.parse(payloadArg)).toEqual(PAYLOAD);
    expect(optionsArg.vapidDetails).toEqual({
      subject: ENV.VAPID_SUBJECT,
      publicKey: ENV.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
      privateKey: ENV.VAPID_PRIVATE_KEY,
    });

    for (const statusCode of [404, 410]) {
      const expiredProvider = new WebPushProvider({
        env: ENV,
        sendNotification: vi
          .fn()
          .mockRejectedValue(webPushError(statusCode)),
        sleep: async () => {},
      });
      await expect(
        expiredProvider.send(SUBSCRIPTION, PAYLOAD),
      ).resolves.toMatchObject({
        ok: false,
        expired: true,
        statusCode,
      });
    }
  });

  it("retries transient failures and fails safely when configuration is missing", async () => {
    const sendNotification = vi
      .fn()
      .mockRejectedValueOnce(webPushError(503))
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce({ statusCode: 201 });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const provider = new WebPushProvider({
      env: ENV,
      sendNotification,
      sleep,
      maxAttempts: 3,
    });

    await expect(provider.send(SUBSCRIPTION, PAYLOAD)).resolves.toMatchObject({
      ok: true,
    });
    expect(sendNotification).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);

    const missingConfig = new WebPushProvider({
      env: {},
      sendNotification,
      sleep,
    });
    await expect(
      missingConfig.send(SUBSCRIPTION, PAYLOAD),
    ).resolves.toMatchObject({
      ok: false,
      transient: false,
    });
  });
});

describe("FakePushProvider", () => {
  it("records successful sends and cancellations and supports scripted failures", async () => {
    const push = new FakePushProvider({
      clock: () => new Date("2026-01-15T10:00:00.000Z"),
    });
    await expect(push.send(SUBSCRIPTION, PAYLOAD)).resolves.toMatchObject({
      ok: true,
    });
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0]).toMatchObject({
      creatorId: SUBSCRIPTION.creatorId,
      endpoint: SUBSCRIPTION.endpoint,
      kind: "start",
      commitmentId: PAYLOAD.commitmentId,
      title: PAYLOAD.title,
      body: PAYLOAD.body,
      url: "/today",
      payload: PAYLOAD,
      sentAt: "2026-01-15T10:00:00.000Z",
    });

    push.queue(new Error("offline"));
    await expect(push.send(SUBSCRIPTION, PAYLOAD)).resolves.toMatchObject({
      ok: false,
      transient: true,
    });
    expect(push.sent).toHaveLength(1);

    await push.cancelReminder?.({
      creatorId: SUBSCRIPTION.creatorId,
      commitmentId: PAYLOAD.commitmentId,
      kind: "three_hour",
      cancelledAt: "2026-01-15T11:00:00.000Z",
    });
    expect(push.cancelled).toEqual([
      {
        creatorId: SUBSCRIPTION.creatorId,
        commitmentId: PAYLOAD.commitmentId,
        kind: "three_hour",
        cancelledAt: "2026-01-15T11:00:00.000Z",
        at: "2026-01-15T11:00:00.000Z",
      },
    ]);
  });
});
