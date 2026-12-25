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

const BOB = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "bob@example.com",
  name: "Bob",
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
  creator: typeof ALICE | typeof BOB = ALICE,
  timezone = "UTC",
  directions: ContentDirectionDraft[] = PROPOSED,
  quota = 4,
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
  const approved = await service.approveDirections(creator.id, directions);
  await service.completeOnboarding(creator.id, { quota, timezone });
  return approved;
}

async function startDeckAndLock(
  service: TestService,
  options: {
    creator?: typeof ALICE | typeof BOB;
    timezone?: string;
    cardIndex?: number;
    directionName?: string;
  } = {},
) {
  const creator = options.creator ?? ALICE;
  const timezone = options.timezone ?? "UTC";
  const started = await service.startDeck(creator.id, { timezone });
  const card = options.directionName
    ? started.cards.find(
        (candidate) =>
          candidate.directionName === options.directionName &&
          candidate.state === "available",
      )
    : started.cards[options.cardIndex ?? 0];
  if (!card) {
    throw new Error(
      `No available card for direction ${options.directionName ?? options.cardIndex}`,
    );
  }
  const locked = await service.lockIdea(creator.id, {
    deckId: started.deck!.id,
    cardId: card.id,
    timezone,
  });
  return { started, card, locked, commitment: locked.commitment! };
}

async function publishOnDay(
  service: TestService,
  setNow: (next: Date) => void,
  iso: string,
  options: {
    creator?: typeof ALICE | typeof BOB;
    timezone?: string;
    directionName?: string;
  } = {},
) {
  const at = new Date(iso);
  setNow(at);
  const { commitment, card } = await startDeckAndLock(service, options);
  setNow(new Date(at.getTime() + 30 * 60 * 1000));
  await service.publishCommitment((options.creator ?? ALICE).id, {
    commitmentId: commitment.id,
  });
  return { commitment, card };
}

describe("Analytics read model", () => {
  it("shows the current Monday-Sunday Published count against the live Weekly Quota and reflects quota edits immediately", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC");

    // Onboarded Thursday Jan 15. Publish Thursday and Friday.
    await publishOnDay(service, setNow, "2026-01-15T10:00:00.000Z");
    await publishOnDay(service, setNow, "2026-01-16T10:00:00.000Z");

    // Skip Saturday and leave Sunday open. Skipped and Missed never count.
    setNow(new Date("2026-01-17T09:00:00.000Z"));
    await service.skipDay(ALICE.id, { timezone: "UTC" });
    setNow(new Date("2026-01-18T12:00:00.000Z"));

    const analytics = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(analytics).toMatchObject({
      timezone: "UTC",
      today: "2026-01-18",
      onboardedLocalDay: "2026-01-15",
      currentWeek: {
        weekStart: "2026-01-12",
        weekEnd: "2026-01-18",
        publishedCount: 2,
        weeklyQuota: 4,
        remaining: 2,
        overTarget: 0,
        comparison: "below",
      },
    });
    expect(JSON.parse(JSON.stringify(analytics))).toEqual(analytics);

    // A Weekly Quota edit applies immediately to the current week comparison.
    await service.setWeeklyQuota(ALICE.id, 2);
    expect(await service.getAnalytics(ALICE.id, { timezone: "UTC" })).toMatchObject({
      currentWeek: {
        publishedCount: 2,
        weeklyQuota: 2,
        remaining: 0,
        overTarget: 0,
        comparison: "at",
      },
    });
    await service.setWeeklyQuota(ALICE.id, 1);
    expect(await service.getAnalytics(ALICE.id, { timezone: "UTC" })).toMatchObject({
      currentWeek: {
        publishedCount: 2,
        weeklyQuota: 1,
        remaining: 0,
        overTarget: 1,
        comparison: "above",
      },
    });

    // Today's Published outcome is included immediately, before midnight.
    setNow(new Date("2026-01-18T13:00:00.000Z"));
    const started = await service.startDeck(ALICE.id, { timezone: "UTC" });
    await service.lockIdea(ALICE.id, {
      deckId: started.deck!.id,
      cardId: started.cards[0].id,
      timezone: "UTC",
    });
    await service.publishCommitment(ALICE.id, {
      commitmentId: (await service.getTodayState(ALICE.id, { timezone: "UTC" }))
        .commitment!.id,
    });
    const withToday = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(withToday.currentWeek.publishedCount).toBe(3);
    expect(withToday.currentWeek.overTarget).toBe(2);
  });

  it("uses Monday-Sunday local week boundaries in the Creator's timezone, including DST transitions and device timezone overrides", async () => {
    const la = createTestService(
      new Date("2026-01-15T20:00:00.000Z"),
    );
    await seedOnboarding(la.service, ALICE, "America/Los_Angeles");
    await publishOnDay(
      la.service,
      la.setNow,
      "2026-01-16T20:00:00.000Z",
      { timezone: "America/Los_Angeles" },
    );

    // Sunday Jan 18, 23:59 PST is still the Jan 12-18 local week.
    la.setNow(new Date("2026-01-19T07:59:00.000Z"));
    const sunday = await la.service.getAnalytics(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(sunday.today).toBe("2026-01-18");
    expect(sunday.currentWeek).toMatchObject({
      weekStart: "2026-01-12",
      weekEnd: "2026-01-18",
      publishedCount: 1,
    });

    // The same instant is already Monday in Tokyo, which starts a new week.
    const tokyo = await la.service.getAnalytics(ALICE.id, {
      timezone: "Asia/Tokyo",
    });
    expect(tokyo.today).toBe("2026-01-19");
    expect(tokyo.currentWeek).toMatchObject({
      weekStart: "2026-01-19",
      weekEnd: "2026-01-25",
      publishedCount: 0,
    });

    // Monday Jan 19, 00:00 PST begins the Jan 19-25 local week.
    la.setNow(new Date("2026-01-19T08:00:00.000Z"));
    const monday = await la.service.getAnalytics(ALICE.id, {
      timezone: "America/Los_Angeles",
    });
    expect(monday.today).toBe("2026-01-19");
    expect(monday.currentWeek).toMatchObject({
      weekStart: "2026-01-19",
      weekEnd: "2026-01-25",
      publishedCount: 0,
    });

    // New York springs forward on Sunday Mar 8, 2026. The week still ends at
    // local midnight on Sunday and rolls over on Monday Mar 9.
    const dst = createTestService(
      new Date("2026-03-02T15:00:00.000Z"),
    );
    await seedOnboarding(dst.service, ALICE, "America/New_York");
    await publishOnDay(
      dst.service,
      dst.setNow,
      "2026-03-08T12:00:00.000Z",
      { timezone: "America/New_York" },
    );

    dst.setNow(new Date("2026-03-09T03:59:00.000Z")); // Sun Mar 8 23:59 EDT
    const dstSunday = await dst.service.getAnalytics(ALICE.id, {
      timezone: "America/New_York",
    });
    expect(dstSunday.today).toBe("2026-03-08");
    expect(dstSunday.currentWeek).toMatchObject({
      weekStart: "2026-03-02",
      weekEnd: "2026-03-08",
      publishedCount: 1,
    });

    dst.setNow(new Date("2026-03-09T04:00:00.000Z")); // Mon Mar 9 00:00 EDT
    const dstMonday = await dst.service.getAnalytics(ALICE.id, {
      timezone: "America/New_York",
    });
    expect(dstMonday.today).toBe("2026-03-09");
    expect(dstMonday.currentWeek).toMatchObject({
      weekStart: "2026-03-09",
      weekEnd: "2026-03-15",
      publishedCount: 0,
    });
  });

  it("lists completed past weeks since onboarding newest first, including zero-published weeks, with onboarding week counted only from onboarding onward", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-14T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC", PROPOSED, 3);

    // A stray outcome before onboarding must never be counted.
    await repo.insertDayOutcome({
      id: "pre-onboarding-outcome",
      creatorId: ALICE.id,
      localDay: "2026-01-13",
      outcome: "published",
      outcomeAt: "2026-01-13T10:00:00.000Z",
      commitmentId: null,
      createdAt: "2026-01-13T10:00:00.000Z",
    });

    // Wednesday Jan 14: publish. Thursday Jan 15: skip. Friday Jan 16: publish.
    await publishOnDay(service, setNow, "2026-01-14T10:00:00.000Z");
    setNow(new Date("2026-01-15T09:00:00.000Z"));
    await service.skipDay(ALICE.id, { timezone: "UTC" });
    await publishOnDay(service, setNow, "2026-01-16T10:00:00.000Z");

    // Monday Jan 26: Jan 12-18 and Jan 19-25 are completed weeks.
    setNow(new Date("2026-01-26T10:00:00.000Z"));
    const analytics = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });

    expect(analytics.today).toBe("2026-01-26");
    expect(analytics.currentWeek).toMatchObject({
      weekStart: "2026-01-26",
      weekEnd: "2026-02-01",
      publishedCount: 0,
    });
    expect(analytics.pastWeeks).toEqual([
      {
        weekStart: "2026-01-19",
        weekEnd: "2026-01-25",
        publishedCount: 0,
        includesOnboarding: false,
      },
      {
        weekStart: "2026-01-12",
        weekEnd: "2026-01-18",
        publishedCount: 2,
        includesOnboarding: true,
      },
    ]);
    // The current week is not listed as history, and no future weeks appear.
    expect(
      analytics.pastWeeks.every(
        (week) => week.weekEnd < analytics.currentWeek.weekStart,
      ),
    ).toBe(true);
  });

  it("counts Published per Content Direction from snapshotted names, preserving historical names after rename and refresh while showing active lanes at zero", async () => {
    const { service, repo, setNow } = createTestService(
      new Date("2026-01-14T10:00:00.000Z"),
    );
    const directions = await seedOnboarding(
      service,
      ALICE,
      "UTC",
      PROPOSED,
      5,
    );
    await publishOnDay(service, setNow, "2026-01-14T10:00:00.000Z", {
      directionName: "Behind the Work",
    });
    await publishOnDay(service, setNow, "2026-01-15T10:00:00.000Z", {
      directionName: "Behind the Work",
    });
    await publishOnDay(service, setNow, "2026-01-16T10:00:00.000Z", {
      directionName: "Practical Playbooks",
    });

    setNow(new Date("2026-01-16T12:00:00.000Z"));
    const beforeRefresh = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(beforeRefresh.byDirection).toEqual([
      {
        directionName: "Behind the Work",
        publishedCount: 2,
        active: true,
      },
      {
        directionName: "Practical Playbooks",
        publishedCount: 1,
        active: true,
      },
      {
        directionName: "Field Notes",
        publishedCount: 0,
        active: true,
      },
    ]);

    // Rename the stored direction, then refresh all Content Directions. The
    // already-published days keep their snapshotted names.
    const behind = directions.find(
      (direction) => direction.name === "Behind the Work",
    )!;
    await repo.updateContentDirection({
      ...behind,
      name: "Behind the Work Renamed",
      updatedAt: "2026-01-16T13:00:00.000Z",
    });

    // A rename does not rewrite the snapshotted direction name. The active
    // renamed direction has no Published outcomes under its new name yet, so
    // its historical row remains under the old snapshot name.
    const afterRename = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterRename.byDirection).toEqual([
      {
        directionName: "Behind the Work",
        publishedCount: 2,
        active: false,
      },
      {
        directionName: "Practical Playbooks",
        publishedCount: 1,
        active: true,
      },
      { directionName: "Field Notes", publishedCount: 0, active: true },
    ]);

    // Refreshing Content Directions replaces the active lanes. Existing
    // Published days keep their snapshotted names, while new active lanes
    // appear at zero until they are published.
    await service.approveDirections(ALICE.id, [
      {
        name: "Fresh Lane One",
        description: "A new lane for future Decks.",
      },
      {
        name: "Fresh Lane Two",
        description: "Another new lane for future Decks.",
      },
      {
        name: "Fresh Lane Three",
        description: "A third lane for future Decks.",
      },
    ]);

    // Publishing after the refresh uses the new active lane's name.
    await publishOnDay(service, setNow, "2026-01-17T10:00:00.000Z", {
      directionName: "Fresh Lane One",
    });

    const afterRefresh = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(afterRefresh.currentWeek.publishedCount).toBe(4);
    expect(afterRefresh.byDirection).toHaveLength(5);
    expect(afterRefresh.byDirection).toEqual(
      expect.arrayContaining([
        {
          directionName: "Behind the Work",
          publishedCount: 2,
          active: false,
        },
        {
          directionName: "Practical Playbooks",
          publishedCount: 1,
          active: false,
        },
        {
          directionName: "Fresh Lane One",
          publishedCount: 1,
          active: true,
        },
        {
          directionName: "Fresh Lane Two",
          publishedCount: 0,
          active: true,
        },
        {
          directionName: "Fresh Lane Three",
          publishedCount: 0,
          active: true,
        },
      ]),
    );
    expect(
      afterRefresh.byDirection.some(
        (direction) => direction.directionName === "Behind the Work Renamed",
      ),
    ).toBe(false);
    expect(afterRefresh.byDirection[0]).toMatchObject({
      directionName: "Behind the Work",
      publishedCount: 2,
    });
  });

  it("keeps Analytics scoped to the owning Creator", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC", PROPOSED, 4);
    await seedOnboarding(service, BOB, "UTC", PROPOSED, 2);

    await publishOnDay(service, setNow, "2026-01-15T10:00:00.000Z", {
      creator: ALICE,
      directionName: "Behind the Work",
    });
    await publishOnDay(service, setNow, "2026-01-16T10:00:00.000Z", {
      creator: ALICE,
      directionName: "Practical Playbooks",
    });

    setNow(new Date("2026-01-16T09:00:00.000Z"));
    await service.skipDay(BOB.id, { timezone: "UTC" });
    await publishOnDay(service, setNow, "2026-01-17T10:00:00.000Z", {
      creator: BOB,
      directionName: "Field Notes",
    });

    setNow(new Date("2026-01-17T12:00:00.000Z"));
    const aliceAnalytics = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    const bobAnalytics = await service.getAnalytics(BOB.id, {
      timezone: "UTC",
    });

    expect(aliceAnalytics.currentWeek.publishedCount).toBe(2);
    expect(aliceAnalytics.currentWeek.weeklyQuota).toBe(4);
    expect(
      aliceAnalytics.byDirection.reduce(
        (sum, direction) => sum + direction.publishedCount,
        0,
      ),
    ).toBe(2);
    expect(aliceAnalytics.byDirection).toEqual(
      expect.arrayContaining([
        {
          directionName: "Behind the Work",
          publishedCount: 1,
          active: true,
        },
        {
          directionName: "Practical Playbooks",
          publishedCount: 1,
          active: true,
        },
        { directionName: "Field Notes", publishedCount: 0, active: true },
      ]),
    );

    expect(bobAnalytics.currentWeek.publishedCount).toBe(1);
    expect(bobAnalytics.currentWeek.weeklyQuota).toBe(2);
    expect(
      bobAnalytics.byDirection.reduce(
        (sum, direction) => sum + direction.publishedCount,
        0,
      ),
    ).toBe(1);
    expect(bobAnalytics.byDirection[0]).toEqual({
      directionName: "Field Notes",
      publishedCount: 1,
      active: true,
    });
  });

  it("does not finalize an active current-day Commitment into Missed while reading Analytics", async () => {
    const { service, setNow } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await seedOnboarding(service, ALICE, "UTC", PROPOSED, 4);

    setNow(new Date("2026-01-17T10:00:00.000Z"));
    const { commitment } = await startDeckAndLock(service);

    setNow(new Date("2026-01-17T12:00:00.000Z"));
    const whileActive = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(whileActive.currentWeek.publishedCount).toBe(0);
    expect((await service.getActiveCommitment(ALICE.id))?.id).toBe(
      commitment.id,
    );

    setNow(new Date("2026-01-19T10:00:00.000Z"));
    const afterWeek = await service.getAnalytics(ALICE.id, {
      timezone: "UTC",
    });
    expect(await service.getActiveCommitment(ALICE.id)).toBeNull();
    expect(afterWeek.currentWeek).toMatchObject({
      weekStart: "2026-01-19",
      weekEnd: "2026-01-25",
      publishedCount: 0,
    });
    expect(afterWeek.pastWeeks).toEqual([
      {
        weekStart: "2026-01-12",
        weekEnd: "2026-01-18",
        publishedCount: 0,
        includesOnboarding: true,
      },
    ]);
  });

  it("returns an empty Analytics view before onboarding", async () => {
    const { service } = createTestService(
      new Date("2026-01-15T10:00:00.000Z"),
    );
    await service.ensureProfile(ALICE);

    const analytics = await service.getAnalytics(ALICE.id, {
      timezone: "America/New_York",
    });
    expect(analytics).toMatchObject({
      timezone: "America/New_York",
      today: "2026-01-15",
      onboardedLocalDay: null,
      currentWeek: {
        weekStart: "2026-01-12",
        weekEnd: "2026-01-18",
        publishedCount: 0,
        weeklyQuota: null,
        remaining: null,
        overTarget: 0,
        comparison: "not_set",
      },
      pastWeeks: [],
      byDirection: [],
    });
  });
});
