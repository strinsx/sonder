import { describe, expect, it } from "vitest";

import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { FakePushProvider } from "@/lib/sonder/fake-push";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type { ContentDirectionDraft } from "@/lib/sonder/types";

const ALICE = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
};

const DEVICE_A = {
  endpoint: "https://fcm.googleapis.com/fcm/send/device-a",
  keys: { p256dh: "BBITFBUWFxgZGhscHR4fICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj9AQUJDREVGR0hJSktMTU5PUFE", auth: "ERITFBUWFxgZGhscHR4fIA" },
};

const DEVICE_B = {
  endpoint: "https://updates.push.services.mozilla.com/wpush/v2/device-b",
  keys: { p256dh: "BCAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4_QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl8", auth: "HyAhIiMkJSYnKCkqKywtLg" },
};

const PROPOSED: ContentDirectionDraft[] = [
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

function createTestService(
  options: { now?: Date; push?: FakePushProvider } = {},
) {
  const repo = new MemoryRepository();
  const push = options.push ?? new FakePushProvider();
  let idCounter = 0;
  let currentNow = options.now ?? new Date("2026-01-15T10:00:00.000Z");
  const service = createSonderService({
    repo,
    provider: new FakeContentProvider(),
    push,
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
    retry: { sleep: async () => {} },
  });
  return {
    repo,
    push,
    service,
    setNow: (next: Date) => {
      currentNow = next;
    },
  };
}

type TestService = ReturnType<typeof createTestService>["service"];

async function seedOnboarding(
  service: TestService,
  creator: typeof ALICE = ALICE,
  timezone = "UTC",
) {
  await service.ensureProfile(creator);
  await service.updateAnswers(creator.id, {
    language: "match_answers",
    answers: {
      q1: "I help solo creators publish consistently without burning out.",
      q2: "Independent creators who want a calmer publishing routine.",
      q3: "Practical ideas and repeatable weekly systems they can use right away.",
      q4: "I have built content routines for my own studio for six years.",
      platforms: ["Instagram", "Newsletter"],
      otherPlatform: "Substack",
      goal: "educate",
      notes: "",
    },
  });
  await service.approveDirections(creator.id, PROPOSED);
  await service.completeOnboarding(creator.id, { quota: 4, timezone });
}

async function subscribe(
  service: TestService,
  device: typeof DEVICE_A = DEVICE_A,
  creator: typeof ALICE = ALICE,
) {
  return service.savePushSubscription(creator.id, device);
}

async function startDeckAndLock(
  service: TestService,
  options: {
    creator?: typeof ALICE;
    timezone?: string;
  } = {},
) {
  const creator = options.creator ?? ALICE;
  const timezone = options.timezone ?? "UTC";
  const started = await service.startDeck(creator.id, { timezone });
  const card = started.cards[0];
  const locked = await service.lockIdea(creator.id, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone,
  });
  return { started, card, locked, timezone };
}

describe("Push reminders for Commitments", () => {
  it("sends a start reminder to every subscribed device when a Commitment starts", async () => {
    const { service, push } = createTestService();
    await seedOnboarding(service);
    await subscribe(service, DEVICE_A);
    await subscribe(service, DEVICE_B);

    const { locked, card } = await startDeckAndLock(service);
    const commitment = locked.commitment!;

    const starts = push.sent.filter((item) => item.kind === "start");
    expect(starts).toHaveLength(2);
    expect(starts.map((item) => item.endpoint).sort()).toEqual(
      [DEVICE_A.endpoint, DEVICE_B.endpoint].sort(),
    );
    expect(starts.map((item) => item.creatorId)).toEqual([ALICE.id, ALICE.id]);
    for (const sent of starts) {
      expect(sent.commitmentId).toBe(commitment.id);
      expect(sent.payload).toMatchObject({
        kind: "start",
        commitmentId: commitment.id,
        url: "/today",
        title: expect.any(String),
        body: expect.stringContaining(card.hook),
      });
      expect(sent.payload.body).not.toContain(ALICE.email);
      expect(JSON.stringify(sent.payload)).not.toContain(DEVICE_A.keys.auth);
    }

    // Re-running scheduled jobs does not duplicate the start reminder.
    await service.runScheduledJobs(new Date("2026-01-15T10:05:00.000Z"));
    expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(2);
  });

  it("does nothing when a Creator has no push subscriptions", async () => {
    const { service, push, repo } = createTestService();
    await seedOnboarding(service);

    const { locked } = await startDeckAndLock(service);
    expect(locked.commitment).not.toBeNull();
    expect(push.sent).toEqual([]);

    await service.runScheduledJobs(new Date("2026-01-15T21:00:00.000Z"));
    expect(push.sent).toEqual([]);

    const reminders = await repo.listCommitmentReminders(ALICE.id, {
      commitmentId: locked.commitment!.id,
    });
    expect(reminders.map((item) => item.kind).sort()).toEqual([
      "start",
      "three_hour",
    ]);
    expect(reminders.every((item) => item.status !== "cancelled")).toBe(true);
  });

  it("keeps the Lock successful when the push provider fails, then retries the start reminder", async () => {
    const push = new FakePushProvider();
    const { service, setNow } = createTestService({ push });
    await seedOnboarding(service);
    await subscribe(service);

    const originalError = console.error;
    console.error = () => {};
    try {
      push.queue(new Error("push service unavailable"));
      const { locked } = await startDeckAndLock(service);
      expect(locked.commitment?.status).toBe("active");
      expect(locked.cards.find((item) => item.id === locked.commitment?.ideaCardId)?.state).toBe(
        "locked",
      );
      expect(await service.getActiveCommitment(ALICE.id)).toMatchObject({
        id: locked.commitment?.id,
        status: "active",
      });
      expect(push.sent).toEqual([]);

      setNow(new Date("2026-01-15T10:05:00.000Z"));
      const retried = await service.runScheduledJobs();
      expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(1);
      expect(retried.reminders?.remindersSent).toBeGreaterThanOrEqual(1);

      await service.runScheduledJobs(new Date("2026-01-15T10:06:00.000Z"));
      expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(1);
    } finally {
      console.error = originalError;
    }
  });

  it("skips the three-hour reminder when Locking within the final three hours before the Deadline", async () => {
    const { service, push, repo } = createTestService({
      now: new Date("2026-01-15T22:00:00.000Z"),
    });
    await seedOnboarding(service);
    await subscribe(service);

    const { locked } = await startDeckAndLock(service);
    const commitmentId = locked.commitment!.id;
    expect(locked.commitment!.deadlineAt).toBe("2026-01-16T00:00:00.000Z");

    const reminders = await repo.listCommitmentReminders(ALICE.id, {
      commitmentId,
    });
    expect(reminders.map((item) => item.kind)).toEqual(["start"]);

    await service.runScheduledJobs(new Date("2026-01-15T23:00:00.000Z"));
    expect(push.sent.filter((item) => item.kind === "three_hour")).toHaveLength(
      0,
    );
  });

  it("sends the three-hour reminder only inside the window before the stored Deadline and exactly once", async () => {
    const { service, push, repo } = createTestService();
    await seedOnboarding(service);
    await subscribe(service);
    const { locked } = await startDeckAndLock(service);
    const commitmentId = locked.commitment!.id;
    const deadlineAt = locked.commitment!.deadlineAt;
    expect(deadlineAt).toBe("2026-01-16T00:00:00.000Z");

    // 3 hours before midnight is 21:00 UTC.
    const before = await service.runScheduledJobs(
      new Date("2026-01-15T20:59:59.000Z"),
    );
    expect(push.sent.filter((item) => item.kind === "three_hour")).toHaveLength(
      0,
    );
    expect(before.reminders?.remindersSent).toBe(0);

    const due = await service.runScheduledJobs(
      new Date("2026-01-15T21:00:00.000Z"),
    );
    const secondReminders = push.sent.filter(
      (item) => item.kind === "three_hour",
    );
    expect(secondReminders).toHaveLength(1);
    expect(secondReminders[0]).toMatchObject({
      creatorId: ALICE.id,
      commitmentId,
      endpoint: DEVICE_A.endpoint,
      payload: {
        kind: "three_hour",
        commitmentId,
        url: "/today",
        title: expect.any(String),
        body: expect.any(String),
      },
    });
    expect(due.reminders?.remindersSent).toBe(1);

    const commitment = await repo.getCommitment(ALICE.id, commitmentId);
    expect(commitment?.deadlineAt).toBe(deadlineAt);
    expect(commitment?.threeHourReminderSentAt).toBe(
      "2026-01-15T21:00:00.000Z",
    );

    await service.runScheduledJobs(new Date("2026-01-15T21:05:00.000Z"));
    await service.runScheduledJobs(new Date("2026-01-15T23:59:00.000Z"));
    expect(push.sent.filter((item) => item.kind === "three_hour")).toHaveLength(
      1,
    );
  });

  it.each(["published", "skipped"] as const)(
    "cancels the pending reminder when a Commitment resolves as %s",
    async (resolution) => {
      const { service, push, repo } = createTestService();
      await seedOnboarding(service);
      await subscribe(service);
      const { locked } = await startDeckAndLock(service);
      const commitmentId = locked.commitment!.id;
      expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(1);

      if (resolution === "published") {
        await service.publishCommitment(ALICE.id, {
          commitmentId,
          noteOrLink: "https://example.com/post",
        });
      } else {
        await service.skipDay(ALICE.id, { commitmentId });
      }

      expect(
        push.cancelled.some(
          (item) =>
            item.commitmentId === commitmentId &&
            item.kind === "three_hour",
        ),
      ).toBe(true);
      const reminders = await repo.listCommitmentReminders(ALICE.id, {
        commitmentId,
      });
      expect(
        reminders.find((item) => item.kind === "three_hour")?.status,
      ).toBe("cancelled");

      await service.runScheduledJobs(new Date("2026-01-15T21:00:00.000Z"));
      await service.runScheduledJobs(new Date("2026-01-16T00:05:00.000Z"));
      expect(push.sent.filter((item) => item.kind === "three_hour")).toHaveLength(
        0,
      );
      expect(push.sent.filter((item) => item.commitmentId === commitmentId)).toHaveLength(
        1,
      );
    },
  );

  it("cancels pending reminders and sends none once the day finalizes as Missed", async () => {
    const { service, push, repo } = createTestService();
    await seedOnboarding(service);
    await subscribe(service);
    const { locked } = await startDeckAndLock(service);
    const commitmentId = locked.commitment!.id;
    expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(1);

    // Cron skipped the 21:00 due time and runs at local midnight.
    const result = await service.runScheduledJobs(
      new Date("2026-01-16T00:00:00.000Z"),
    );
    expect(result.finalization.commitmentsMissed).toBe(1);
    expect(
      (await repo.getCommitment(ALICE.id, commitmentId))?.status,
    ).toBe("missed");
    expect(push.sent.filter((item) => item.kind === "three_hour")).toHaveLength(
      0,
    );
    expect(push.sent.filter((item) => item.commitmentId === commitmentId)).toHaveLength(
      1,
    );
    const reminders = await repo.listCommitmentReminders(ALICE.id, {
      commitmentId,
    });
    expect(
      reminders.find((item) => item.kind === "three_hour")?.status,
    ).toBe("cancelled");

    await service.runScheduledJobs(new Date("2026-01-16T00:10:00.000Z"));
    expect(push.sent.filter((item) => item.commitmentId === commitmentId)).toHaveLength(
      1,
    );
  });

  it("does not cancel or move reminders or the Deadline when a Content Idea is rejected", async () => {
    const { service, push, repo } = createTestService();
    await seedOnboarding(service);
    await subscribe(service);
    const { locked } = await startDeckAndLock(service);
    const commitmentId = locked.commitment!.id;
    const deadlineAt = locked.commitment!.deadlineAt;

    await service.rejectIdea(ALICE.id, { commitmentId });

    expect(push.cancelled).toEqual([]);
    const afterReject = await repo.getCommitment(ALICE.id, commitmentId);
    expect(afterReject?.deadlineAt).toBe(deadlineAt);
    expect(afterReject?.status).toBe("active");
    const reminders = await repo.listCommitmentReminders(ALICE.id, {
      commitmentId,
    });
    expect(
      reminders.find((item) => item.kind === "three_hour")?.status,
    ).toBe("pending");

    await service.runScheduledJobs(new Date("2026-01-15T21:00:00.000Z"));
    const second = push.sent.filter((item) => item.kind === "three_hour");
    expect(second).toHaveLength(1);
    expect(second[0].commitmentId).toBe(commitmentId);
    expect(second[0].payload.body).toContain(afterReject!.ideaSnapshot.hook);
  });

  it("marks reminders failed after permanent push failures and does not retry them", async () => {
    const push = new FakePushProvider();
    const { service, repo } = createTestService({ push });
    await seedOnboarding(service);
    await subscribe(service);
    push.queue({ ok: false, transient: false, statusCode: 400 });

    const { locked } = await startDeckAndLock(service);
    const commitmentId = locked.commitment!.id;
    const startReminder = (
      await repo.listCommitmentReminders(ALICE.id, {
        commitmentId,
        kind: "start",
      })
    )[0];
    expect(startReminder.status).toBe("failed");

    const later = await service.runScheduledJobs(
      new Date("2026-01-15T10:05:00.000Z"),
    );
    expect(later.reminders?.remindersSent).toBe(0);
    expect(
      (
        await repo.listCommitmentReminders(ALICE.id, {
          commitmentId,
          kind: "start",
        })
      )[0].status,
    ).toBe("failed");
    expect(push.attempts).toHaveLength(1);
  });

  it("claims each due reminder atomically so concurrent dispatches send only once", async () => {
    const push = new FakePushProvider();
    const { service, repo, setNow } = createTestService({ push });
    await seedOnboarding(service);
    await subscribe(service);
    await startDeckAndLock(service);

    const originalSend = push.send.bind(push);
    let signalEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      signalEntered = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let blocked = false;
    push.send = async (subscription, payload) => {
      if (!blocked) {
        blocked = true;
        signalEntered();
        await gate;
      }
      return originalSend(subscription, payload);
    };

    setNow(new Date("2026-01-15T21:00:00.000Z"));
    const dueAt = new Date("2026-01-15T21:00:00.000Z");
    const first = service.runScheduledJobs(dueAt);
    await entered;
    const second = await service.runScheduledJobs(
      new Date("2026-01-15T21:00:01.000Z"),
    );
    expect(second.reminders?.remindersSent).toBe(0);
    release();
    const firstResult = await first;
    expect(firstResult.reminders?.remindersSent).toBe(1);
    expect(
      push.sent.filter((item) => item.kind === "three_hour"),
    ).toHaveLength(1);
    const reminder = (
      await repo.listCommitmentReminders(ALICE.id, { kind: "three_hour" })
    )[0];
    expect(reminder.status).toBe("sent");
  });

  it("never overwrites a cancellation that resolves the Commitment while delivery is in flight", async () => {
    const push = new FakePushProvider();
    const { service, repo } = createTestService({ push });
    await seedOnboarding(service);
    await subscribe(service);

    const originalSend = push.send.bind(push);
    let signalEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      signalEntered = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let blocked = false;
    push.send = async (subscription, payload) => {
      if (!blocked) {
        blocked = true;
        signalEntered();
        await gate;
      }
      return originalSend(subscription, payload);
    };

    const locking = startDeckAndLock(service);
    await entered;
    const commitment = (await repo.listCommitments(ALICE.id, {
      status: "active",
    }))[0];
    expect(commitment).toBeDefined();
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });
    release();
    await locking;

    const reminders = await repo.listCommitmentReminders(ALICE.id, {
      commitmentId: commitment.id,
    });
    expect(reminders.find((item) => item.kind === "start")?.status).toBe(
      "cancelled",
    );
    expect((await repo.getCommitment(ALICE.id, commitment.id))?.status).toBe(
      "published",
    );
  });

  it("prunes expired subscriptions and retries transient failures", async () => {
    const push = new FakePushProvider();
    const { service, repo, setNow } = createTestService({ push });
    await seedOnboarding(service);
    await subscribe(service, DEVICE_A);
    await subscribe(service, DEVICE_B);

    push.queue({ ok: false, expired: true });
    push.queue({ ok: false, transient: true });

    await startDeckAndLock(service);
    expect(await service.listPushSubscriptions(ALICE.id)).toHaveLength(1);
    expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(0);

    setNow(new Date("2026-01-15T10:05:00.000Z"));
    await service.runScheduledJobs();
    expect(push.sent.filter((item) => item.kind === "start")).toHaveLength(1);
    expect(
      push.sent.find((item) => item.kind === "start")?.endpoint,
    ).toBe(DEVICE_B.endpoint);
    expect(await repo.listPushSubscriptions(ALICE.id)).toHaveLength(1);
  });
});
