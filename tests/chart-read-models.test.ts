import { describe, expect, it } from "vitest";

import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type { ContentDirectionDraft } from "@/lib/sonder/types";

const ALICE = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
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

function createTestService(now = new Date("2026-01-15T10:00:00.000Z")) {
  const repo = new MemoryRepository();
  let idCounter = 0;
  let currentNow = now;
  const provider = new FakeContentProvider();
  const service = createSonderService({
    repo,
    provider,
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
    retry: { sleep: async () => {} },
  });
  return {
    repo,
    service,
    provider,
    setNow: (next: Date) => {
      currentNow = next;
    },
    now: () => currentNow,
  };
}

type TestService = ReturnType<typeof createTestService>["service"];

async function seedOnboarding(
  service: TestService,
  timezone = "UTC",
  quota = 4,
) {
  await service.ensureProfile(ALICE);
  await service.updateAnswers(ALICE.id, {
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
  const approved = await service.approveDirections(ALICE.id, PROPOSED);
  await service.completeOnboarding(ALICE.id, { quota, timezone });
  return approved;
}

async function lockFirstCard(
  service: TestService,
  timezone = "UTC",
) {
  const started = await service.startDeck(ALICE.id, { timezone });
  const card = started.cards[0];
  const locked = await service.lockIdea(ALICE.id, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone,
  });
  return { started, card, locked, commitment: locked.commitment! };
}

describe("Chart read models", () => {
  it("exposes Today's current-week Published progress and cumulative Published history by Content Direction from persisted outcomes", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    const directions = await seedOnboarding(service, "UTC", 4);

    const before = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(before.weeklyProgress).toEqual({
      weekStart: "2026-01-12",
      weekEnd: "2026-01-18",
      weeklyQuota: 4,
      publishedCount: 0,
      days: [
        { localDay: "2026-01-12", publishedCount: 0, cumulativePublished: 0 },
        { localDay: "2026-01-13", publishedCount: 0, cumulativePublished: 0 },
        { localDay: "2026-01-14", publishedCount: 0, cumulativePublished: 0 },
        { localDay: "2026-01-15", publishedCount: 0, cumulativePublished: 0 },
        { localDay: "2026-01-16", publishedCount: 0, cumulativePublished: 0 },
        { localDay: "2026-01-17", publishedCount: 0, cumulativePublished: 0 },
        { localDay: "2026-01-18", publishedCount: 0, cumulativePublished: 0 },
      ],
    });
    expect(before.directionHistory).toEqual({
      dates: ["2026-01-14", "2026-01-15"],
      series: [...directions]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((direction) => ({
          directionName: direction.name,
          active: true,
          total: 0,
          counts: [0, 0],
        })),
    });

    // Publish Thursday: Today's progress and direction history update from the
    // persisted Published outcome, not from the active Commitment alone.
    setNow(new Date("2026-01-15T10:05:00.000Z"));
    const { commitment, card } = await lockFirstCard(service);
    setNow(new Date("2026-01-15T10:35:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });

    const published = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(published.weeklyProgress.weeklyQuota).toBe(4);
    expect(published.weeklyProgress.publishedCount).toBe(1);
    expect(published.weeklyProgress.days).toEqual([
      { localDay: "2026-01-12", publishedCount: 0, cumulativePublished: 0 },
      { localDay: "2026-01-13", publishedCount: 0, cumulativePublished: 0 },
      { localDay: "2026-01-14", publishedCount: 0, cumulativePublished: 0 },
      { localDay: "2026-01-15", publishedCount: 1, cumulativePublished: 1 },
      { localDay: "2026-01-16", publishedCount: 0, cumulativePublished: 1 },
      { localDay: "2026-01-17", publishedCount: 0, cumulativePublished: 1 },
      { localDay: "2026-01-18", publishedCount: 0, cumulativePublished: 1 },
    ]);
    expect(published.directionHistory.dates).toEqual([
      "2026-01-14",
      "2026-01-15",
    ]);
    expect(
      published.directionHistory.series.map((series) => ({
        directionName: series.directionName,
        total: series.total,
        counts: series.counts,
      })),
    ).toEqual([
      {
        directionName: card.directionName,
        total: 1,
        counts: [0, 1],
      },
      ...directions
        .filter((direction) => direction.name !== card.directionName)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((direction) => ({
          directionName: direction.name,
          total: 0,
          counts: [0, 0],
        })),
    ]);

    // Weekly Quota edits apply live to today's context and never rewrite the
    // persisted daily counts or history.
    await service.setWeeklyQuota(ALICE.id, 2);
    const quotaEdited = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(quotaEdited.weeklyProgress.weeklyQuota).toBe(2);
    expect(quotaEdited.weeklyProgress.publishedCount).toBe(1);
    expect(quotaEdited.weeklyProgress.days).toEqual(
      published.weeklyProgress.days,
    );
    expect(quotaEdited.directionHistory).toEqual(published.directionHistory);

    // Skipped and pending days add zero Published counts, while the history
    // extends one cumulative point per Local Day.
    setNow(new Date("2026-01-16T09:00:00.000Z"));
    await service.skipDay(ALICE.id, { timezone: "UTC" });
    setNow(new Date("2026-01-17T09:00:00.000Z"));
    const nextDays = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(nextDays.weeklyProgress.publishedCount).toBe(1);
    expect(nextDays.weeklyProgress.weeklyQuota).toBe(2);
    expect(nextDays.directionHistory.dates).toEqual([
      "2026-01-14",
      "2026-01-15",
      "2026-01-16",
      "2026-01-17",
    ]);
    const publishedDirection = nextDays.directionHistory.series.find(
      (series) => series.total === 1,
    );
    expect(publishedDirection).toMatchObject({
      directionName: card.directionName,
      total: 1,
      counts: [0, 1, 1, 1],
    });
  });

  it("does not count Rejected ideas as Published on Today or in direction history", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, "UTC", 4);

    setNow(new Date("2026-01-15T10:05:00.000Z"));
    const { commitment, card } = await lockFirstCard(service);
    setNow(new Date("2026-01-15T10:06:00.000Z"));
    await service.rejectIdea(ALICE.id, { commitmentId: commitment.id });

    const afterReject = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterReject.weeklyProgress.publishedCount).toBe(0);
    expect(
      afterReject.directionHistory.series.every(
        (series) => series.total === 0,
      ),
    ).toBe(true);

    setNow(new Date("2026-01-15T10:07:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });
    const afterPublish = await service.getTodayState(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterPublish.weeklyProgress.publishedCount).toBe(1);
    expect(afterPublish.directionHistory.dates).toEqual([
      "2026-01-14",
      "2026-01-15",
    ]);
    expect(
      afterPublish.directionHistory.series
        .filter((series) => series.total > 0)
        .map((series) => [series.directionName, series.total, series.counts]),
    ).toEqual([[card.directionName, 1, [0, 1]]]);
  });

  it("exposes Journal activity counts oldest-first from real Journal rows, including missed rollover and pending today", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, "UTC", 4);

    // Jan 16 Published.
    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const { commitment } = await lockFirstCard(service);
    setNow(new Date("2026-01-16T10:30:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });

    // Jan 17 Skipped.
    setNow(new Date("2026-01-17T09:00:00.000Z"));
    await service.skipDay(ALICE.id, { timezone: "UTC" });

    // Jan 18 pending today.
    setNow(new Date("2026-01-18T09:00:00.000Z"));
    const journal = await service.getJournal(ALICE.id, { timezone: "UTC" });

    expect(journal.rows.map((row) => row.localDay)).toEqual([
      "2026-01-18",
      "2026-01-17",
      "2026-01-16",
      "2026-01-15",
    ]);
    expect(journal.activity).toEqual([
      { localDay: "2026-01-15", published: 0, skipped: 0, missed: 1 },
      { localDay: "2026-01-16", published: 1, skipped: 0, missed: 0 },
      { localDay: "2026-01-17", published: 0, skipped: 1, missed: 0 },
      { localDay: "2026-01-18", published: 0, skipped: 0, missed: 0 },
    ]);
  });

  it("exposes Analytics current-week daily progression and direction history without inventing historical Weekly Quota values", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    const directions = await seedOnboarding(service, "UTC", 4);

    // Publish Thu Jan 15 and Fri Jan 16.
    setNow(new Date("2026-01-15T10:00:00.000Z"));
    const first = await lockFirstCard(service);
    setNow(new Date("2026-01-15T10:30:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: first.commitment.id,
    });

    setNow(new Date("2026-01-16T10:00:00.000Z"));
    const second = await lockFirstCard(service);
    setNow(new Date("2026-01-16T10:30:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: second.commitment.id,
    });

    // Skip Sat Jan 17; Sun Jan 18 is today.
    setNow(new Date("2026-01-17T09:00:00.000Z"));
    await service.skipDay(ALICE.id, { timezone: "UTC" });
    setNow(new Date("2026-01-18T12:00:00.000Z"));

    const analytics = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(analytics.currentWeek.days).toEqual([
      { localDay: "2026-01-12", publishedCount: 0, cumulativePublished: 0 },
      { localDay: "2026-01-13", publishedCount: 0, cumulativePublished: 0 },
      { localDay: "2026-01-14", publishedCount: 0, cumulativePublished: 0 },
      { localDay: "2026-01-15", publishedCount: 1, cumulativePublished: 1 },
      { localDay: "2026-01-16", publishedCount: 1, cumulativePublished: 2 },
      { localDay: "2026-01-17", publishedCount: 0, cumulativePublished: 2 },
      { localDay: "2026-01-18", publishedCount: 0, cumulativePublished: 2 },
    ]);
    expect(analytics.directionHistory.dates).toEqual([
      "2026-01-14",
      "2026-01-15",
      "2026-01-16",
      "2026-01-17",
      "2026-01-18",
    ]);
    expect(
      analytics.directionHistory.series.map((series) => ({
        directionName: series.directionName,
        total: series.total,
        counts: series.counts,
      })),
    ).toEqual([
      {
        directionName: first.card.directionName,
        total: 2,
        counts: [0, 1, 2, 2, 2],
      },
      ...directions
        .filter((direction) => direction.name !== first.card.directionName)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((direction) => ({
          directionName: direction.name,
          total: 0,
          counts: [0, 0, 0, 0, 0],
        })),
    ]);
    expect(
      analytics.directionHistory.series.reduce(
        (total, series) => total + series.total,
        0,
      ),
    ).toBe(
      analytics.byDirection.reduce(
        (total, direction) => total + direction.publishedCount,
        0,
      ),
    );

    // Live Weekly Quota edits change currentWeek.weeklyQuota only; the daily
    // Published progression and all-time direction history stay persisted.
    await service.setWeeklyQuota(ALICE.id, 2);
    const quotaEdited = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(quotaEdited.currentWeek.weeklyQuota).toBe(2);
    expect(quotaEdited.currentWeek.publishedCount).toBe(2);
    expect(quotaEdited.currentWeek.days).toEqual(analytics.currentWeek.days);
    expect(quotaEdited.directionHistory).toEqual(analytics.directionHistory);

    // A new Monday starts a fresh current week with zero daily Published, while
    // direction history keeps accumulating without rewriting earlier days.
    setNow(new Date("2026-01-20T12:00:00.000Z"));
    const nextWeek = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(nextWeek.currentWeek).toMatchObject({
      weekStart: "2026-01-19",
      weekEnd: "2026-01-25",
      publishedCount: 0,
      weeklyQuota: 2,
    });
    expect(nextWeek.currentWeek.days.map((day) => day.localDay)).toEqual([
      "2026-01-19",
      "2026-01-20",
      "2026-01-21",
      "2026-01-22",
      "2026-01-23",
      "2026-01-24",
      "2026-01-25",
    ]);
    expect(
      nextWeek.currentWeek.days.every(
        (day) => day.publishedCount === 0 && day.cumulativePublished === 0,
      ),
    ).toBe(true);
    expect(nextWeek.directionHistory.dates).toEqual([
      "2026-01-14",
      "2026-01-15",
      "2026-01-16",
      "2026-01-17",
      "2026-01-18",
      "2026-01-19",
      "2026-01-20",
    ]);
    const historyDirection = nextWeek.directionHistory.series.find(
      (series) => series.total === 2,
    );
    expect(historyDirection).toMatchObject({
      directionName: first.card.directionName,
      total: 2,
      counts: [0, 1, 2, 2, 2, 2, 2],
    });
  });

  it("builds Weekly Quota progress and Analytics daily points on local Monday–Sunday boundaries", async () => {
    const timezone = "Pacific/Kiritimati";
    // Sunday 10:00 UTC is already Monday 00:00 in UTC+14.
    const { service, setNow } = createTestService(
      new Date("2026-01-18T10:00:00.000Z"),
    );
    await seedOnboarding(service, timezone, 3);

    setNow(new Date("2026-01-18T10:05:00.000Z"));
    const { commitment, card } = await lockFirstCard(service, timezone);
    setNow(new Date("2026-01-18T10:35:00.000Z"));
    await service.publishCommitment(ALICE.id, {
      commitmentId: commitment.id,
    });

    const today = await service.getTodayState(ALICE.id, { timezone });
    expect(today.localDay).toBe("2026-01-19");
    expect(today.weeklyProgress).toEqual({
      weekStart: "2026-01-19",
      weekEnd: "2026-01-25",
      weeklyQuota: 3,
      publishedCount: 1,
      days: [
        { localDay: "2026-01-19", publishedCount: 1, cumulativePublished: 1 },
        { localDay: "2026-01-20", publishedCount: 0, cumulativePublished: 1 },
        { localDay: "2026-01-21", publishedCount: 0, cumulativePublished: 1 },
        { localDay: "2026-01-22", publishedCount: 0, cumulativePublished: 1 },
        { localDay: "2026-01-23", publishedCount: 0, cumulativePublished: 1 },
        { localDay: "2026-01-24", publishedCount: 0, cumulativePublished: 1 },
        { localDay: "2026-01-25", publishedCount: 0, cumulativePublished: 1 },
      ],
    });
    expect(today.directionHistory.dates).toEqual([
      "2026-01-18",
      "2026-01-19",
    ]);
    expect(today.directionHistory.series[0]).toMatchObject({
      directionName: card.directionName,
      total: 1,
      counts: [0, 1],
    });

    const analytics = await service.getAnalytics(ALICE.id, { timezone });
    expect(analytics.today).toBe("2026-01-19");
    expect(analytics.currentWeek.weekStart).toBe("2026-01-19");
    expect(analytics.currentWeek.weekEnd).toBe("2026-01-25");
    expect(analytics.currentWeek.days).toEqual(today.weeklyProgress.days);

    // The same instant is still Sunday in Los Angeles, so local weeks differ.
    const laToday = await service.getTodayState(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(laToday.localDay).toBe("2026-01-18");
    expect(laToday.weeklyProgress.weekStart).toBe("2026-01-12");
    expect(laToday.weeklyProgress.weekEnd).toBe("2026-01-18");
    expect(laToday.weeklyProgress.publishedCount).toBe(0);
  });
});
