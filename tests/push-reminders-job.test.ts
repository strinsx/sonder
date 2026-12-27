import { afterEach, describe, expect, it } from "vitest";

import { DELETE as clearLocalPush, GET as getLocalPush } from "@/app/api/local/push/route";
import { POST as runLocalScheduledJobs } from "@/app/api/local/scheduled-jobs/route";
import { POST as postCronReminders } from "@/app/api/cron/reminders/route";
import { handleCronFinalizeRequest } from "@/lib/sonder/cron";
import {
  getLocalPushProvider,
  getLocalRepository,
  getLocalService,
  resetLocalRuntime,
  setLocalNow,
} from "@/lib/sonder/local-runtime";
import { getScheduledSonderService } from "@/lib/sonder/runtime";
import { LOCAL_CREATOR_USER } from "@/lib/supabase/config";

const originalEnv = {
  localMode: process.env.SONDER_LOCAL_MODE,
  e2eReset: process.env.SONDER_E2E_RESET,
  cronSecret: process.env.CRON_SECRET,
};

const DIRECTIONS = [
  {
    name: "Behind the Work",
    description: "Process notes and decisions from day-to-day studio work.",
  },
  {
    name: "Practical Playbooks",
    description: "Step-by-step lessons the audience can apply right away.",
  },
  {
    name: "Field Notes",
    description: "Small experiments and observations that build a point of view.",
  },
];

afterEach(() => {
  resetLocalRuntime();
  restoreEnv("SONDER_LOCAL_MODE", originalEnv.localMode);
  restoreEnv("SONDER_E2E_RESET", originalEnv.e2eReset);
  restoreEnv("CRON_SECRET", originalEnv.cronSecret);
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

async function seedLocalOnboardedCreator() {
  const service = getLocalService();
  await service.ensureProfile(LOCAL_CREATOR_USER);
  await service.updateAnswers(LOCAL_CREATOR_USER.id, {
    language: "match_answers",
    answers: {
      q1: "I help solo creators publish consistently without burning out.",
      q2: "Independent creators who want a calmer publishing routine.",
      q3: "Practical ideas and repeatable weekly systems they can use right away.",
      q4: "I have built content routines for my own studio for six years.",
      platforms: ["Instagram", "Newsletter"],
      otherPlatform: "",
      goal: "educate",
      notes: "",
    },
  });
  await service.approveDirections(LOCAL_CREATOR_USER.id, DIRECTIONS);
  await service.completeOnboarding(LOCAL_CREATOR_USER.id, {
    quota: 4,
    timezone: "UTC",
  });
  return service;
}

async function subscribeLocalDevice(service: Awaited<ReturnType<typeof seedLocalOnboardedCreator>>) {
  return service.savePushSubscription(LOCAL_CREATOR_USER.id, {
    endpoint: "https://fcm.googleapis.com/fcm/send/local-device",
    keys: { p256dh: "BENERUZHSElKS0xNTk9QUVJTVFVWV1hZWltcXV5fYGFiY2RlZmdoaWprbG1ub3BxcnN0dXZ3eHl6e3x9fn-AgYI", auth: "QkNERUZHSElKS0xNTk9QUQ" },
  });
}

async function lockLocalDeck(service: Awaited<ReturnType<typeof seedLocalOnboardedCreator>>) {
  const started = await service.startDeck(LOCAL_CREATOR_USER.id, {
    timezone: "UTC",
  });
  const card = started.cards[0];
  return service.lockIdea(LOCAL_CREATOR_USER.id, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone: "UTC",
  });
}

describe("Local runtime push reminders and cron route", () => {
  it("gates local push seams behind local mode and SONDER_E2E_RESET", async () => {
    process.env.SONDER_LOCAL_MODE = "1";
    delete process.env.SONDER_E2E_RESET;
    resetLocalRuntime();

    expect((await getLocalPush()).status).toBe(404);
    expect((await clearLocalPush()).status).toBe(404);
    expect((await runLocalScheduledJobs()).status).toBe(404);
  });

  it("records real reminder state through the local fake provider and scheduled job seam", async () => {
    process.env.SONDER_LOCAL_MODE = "1";
    process.env.SONDER_E2E_RESET = "1";
    resetLocalRuntime();

    const service = await seedLocalOnboardedCreator();
    await subscribeLocalDevice(service);

    const locked = await lockLocalDeck(service);
    expect(locked.commitment).not.toBeNull();
    expect(getLocalPushProvider().sent).toEqual([
      expect.objectContaining({
        kind: "start",
        creatorId: LOCAL_CREATOR_USER.id,
        commitmentId: locked.commitment!.id,
        endpoint: "https://fcm.googleapis.com/fcm/send/local-device",
      }),
    ]);

    const reminder = (
      await getLocalRepository().listCommitmentReminders(
        LOCAL_CREATOR_USER.id,
        { commitmentId: locked.commitment!.id, kind: "three_hour" },
      )
    )[0];
    expect(reminder.status).toBe("pending");

    await service.publishCommitment(LOCAL_CREATOR_USER.id, {
      commitmentId: locked.commitment!.id,
    });
    expect(
      (await getLocalRepository().listCommitmentReminders(
        LOCAL_CREATOR_USER.id,
        { commitmentId: locked.commitment!.id, kind: "three_hour" },
      ))[0].status,
    ).toBe("cancelled");
    expect(getLocalPushProvider().cancelled).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          commitmentId: locked.commitment!.id,
          kind: "three_hour",
        }),
      ]),
    );

    const response = await getLocalPush();
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      sent: Array<{ kind: string }>;
      cancelled: Array<{ kind: string }>;
      subscriptions: unknown[];
      reminders: Array<{ status: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.sent.map((item) => item.kind)).toEqual(["start"]);
    expect(body.subscriptions).toHaveLength(1);
    expect(body.reminders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: "sent" }),
        expect.objectContaining({ status: "cancelled" }),
      ]),
    );

    expect((await clearLocalPush()).status).toBe(200);
    expect(getLocalPushProvider().sent).toEqual([]);
    expect(getLocalPushProvider().cancelled).toEqual([]);
  });

  it("protects the reminders cron route and runs scheduled reminder processing", async () => {
    process.env.SONDER_LOCAL_MODE = "1";
    process.env.CRON_SECRET = "reminder-cron-secret";
    resetLocalRuntime();

    const unauthorized = await postCronReminders(
      new Request("http://localhost/api/cron/reminders", { method: "POST" }),
    );
    expect(unauthorized.status).toBe(401);
    await expect(unauthorized.json()).resolves.toMatchObject({ ok: false });

    const service = await seedLocalOnboardedCreator();
    await subscribeLocalDevice(service);
    const locked = await lockLocalDeck(service);
    expect(locked.commitment).not.toBeNull();

    const response = await postCronReminders(
      new Request("http://localhost/api/cron/reminders", {
        method: "POST",
        headers: { authorization: "Bearer reminder-cron-secret" },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      reminders?: {
        remindersProcessed: number;
        remindersSent: number;
        notificationsDelivered: number;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.reminders).toBeDefined();

    const reminder = (
      await getLocalRepository().listCommitmentReminders(
        LOCAL_CREATOR_USER.id,
        { commitmentId: locked.commitment!.id },
      )
    ).find((item) => item.kind === "three_hour");
    expect(reminder).toBeDefined();

    // Move the local clock to the reminder's due time and run the protected
    // scheduled job with that clock instant. Repeated runs do not duplicate.
    setLocalNow(reminder!.dueAt);
    const due = await handleCronFinalizeRequest(
      new Request("http://localhost/api/cron/reminders", {
        method: "POST",
        headers: { "x-cron-secret": "reminder-cron-secret" },
      }),
      {
        getService: getScheduledSonderService,
        env: { CRON_SECRET: "reminder-cron-secret" },
        now: new Date(reminder!.dueAt),
      },
    );
    expect(due.status).toBe(200);
    const dueBody = (await due.json()) as {
      reminders: { remindersSent: number; notificationsDelivered: number };
    };
    expect(dueBody.reminders.remindersSent).toBe(1);
    expect(dueBody.reminders.notificationsDelivered).toBe(1);

    const repeated = await handleCronFinalizeRequest(
      new Request("http://localhost/api/cron/reminders", {
        method: "POST",
        headers: { "x-cron-secret": "reminder-cron-secret" },
      }),
      {
        getService: getScheduledSonderService,
        env: { CRON_SECRET: "reminder-cron-secret" },
        now: new Date(Date.parse(reminder!.dueAt) + 5 * 60 * 1000),
      },
    );
    expect(repeated.status).toBe(200);
    await expect(repeated.json()).resolves.toMatchObject({
      ok: true,
      reminders: { remindersSent: 0, notificationsDelivered: 0 },
    });
    expect(
      getLocalPushProvider().sent.filter(
        (item) =>
          item.commitmentId === locked.commitment!.id &&
          item.kind === "three_hour",
      ),
    ).toHaveLength(1);
  });
});
