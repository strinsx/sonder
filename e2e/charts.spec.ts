import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test.afterEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

async function completeOnboarding(page: Page) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  await expect(
    page.getByRole("heading", {
      name: "What language should Sonder write in?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  const answers: Array<[string, string]> = [
    [
      "What do you do, and what do you want to be known for?",
      "I help solo creators publish consistently without burning out.",
    ],
    [
      "Who is the audience you want to reach?",
      "Independent creators who want a calmer publishing routine.",
    ],
    [
      "What value can you bring to this audience?",
      "Practical ideas and repeatable weekly systems they can use right away.",
    ],
    [
      "What makes you qualified or uniquely positioned to create this content?",
      "I have built content routines for my own studio for six years.",
    ],
  ];

  for (const [question, answer] of answers) {
    await expect(
      page.getByRole("heading", { name: question }),
    ).toBeVisible();
    await page.getByLabel(question).fill(answer);
    await page.getByRole("button", { name: "Continue" }).click();
  }

  await expect(
    page.getByRole("heading", {
      name: "Where do you plan to publish your content, and what do you want to achieve?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Instagram", exact: true }).click();
  await page.getByRole("button", { name: "Newsletter", exact: true }).click();
  await page.getByRole("button", { name: /Educating/ }).click();
  await page.getByRole("button", { name: "Save & continue" }).click();

  await expect(
    page.getByRole("heading", { name: "Review your Content Directions." }),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: /Approve \d+ Content Directions/ })
    .click();

  await expect(
    page.getByRole("heading", {
      name: "How many pieces will you publish each week?",
    }),
  ).toBeVisible();
  const confirmQuota = page.getByRole("button", {
    name: "Confirm Weekly Quota",
  });
  await expect(confirmQuota).toBeEnabled({ timeout: 20_000 });
  await confirmQuota.click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByTestId("today-workspace")).toBeVisible();
}

async function startDeck(page: Page) {
  const start = page.getByTestId("today-start");
  if (await start.isVisible().catch(() => false)) {
    await start.click();
  }
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 20_000,
  });
}

async function lockFirstCard(page: Page) {
  const card = page.getByTestId("idea-card");
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const dialog = page.getByTestId("commitment-dialog");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await page.mouse.up();
  await expect(dialog).toBeVisible();
}

async function openNavDestination(
  page: Page,
  href: "/today" | "/journal" | "/analytics" | "/settings",
) {
  await page
    .locator(`nav[aria-label="Primary"] a[href="${href}"]:visible`)
    .click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
}

test("Today overview charts show real Published and Rejected outcomes and update after actions", async ({
  page,
}) => {
  await completeOnboarding(page);
  await expect(page.getByTestId("today-overview")).toBeVisible();

  const weeklyChart = page.getByTestId("today-weekly-quota-chart");
  await expect(weeklyChart).toBeVisible();
  await expect(weeklyChart).toHaveAttribute("data-chart-state", "loaded");
  await expect(weeklyChart).toHaveAttribute("data-chart-aspect-ratio", "5 / 2");
  await expect(weeklyChart).toHaveAttribute("data-published-count", "0");
  await expect(weeklyChart).toHaveAttribute("data-weekly-quota", "4");
  await expect(
    weeklyChart.locator("svg").first(),
  ).toBeVisible();
  await expect(page.getByTestId("today-weekly-quota-context")).toContainText(
    "0 Published this week",
  );
  await expect(page.getByTestId("today-weekly-quota-context")).toContainText(
    "4 Weekly Quota",
  );

  const directionChart = page.getByTestId("today-direction-chart");
  await expect(directionChart).toBeVisible();
  await expect(directionChart).toHaveAttribute("data-chart-state", "loaded");
  await expect(directionChart).toHaveAttribute(
    "data-chart-aspect-ratio",
    "5 / 2",
  );
  await expect(directionChart).toHaveAttribute("data-published-total", "0");
  const directionCount = Number(
    await directionChart.getAttribute("data-direction-count"),
  );
  expect(directionCount).toBeGreaterThanOrEqual(3);
  await expect(directionChart.locator("svg").first()).toBeVisible();

  await startDeck(page);
  await lockFirstCard(page);
  const direction = (
    await page.getByTestId("commitment-direction").innerText()
  ).trim();
  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");

  // Rejecting replaces the Content Idea but never counts as Published.
  const rejectResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("reject-idea-button").click();
  expect((await rejectResponse).ok()).toBe(true);
  await expect(workspace).toHaveAttribute("data-rejection-count", "1");
  await expect(weeklyChart).toHaveAttribute("data-published-count", "0");
  await expect(directionChart).toHaveAttribute("data-published-total", "0");

  // Publishing updates both charts in place without a reload.
  await page.getByTestId("publish-commitment-button").click();
  await expect(dialog).toBeHidden();
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");

  await expect(weeklyChart).toHaveAttribute("data-published-count", "1");
  await expect(page.getByTestId("today-weekly-quota-context")).toContainText(
    "1 Published this week",
  );
  await expect(
    page.getByTestId("today-weekly-quota-chart-legend-published"),
  ).toContainText("1");
  await expect(directionChart).toHaveAttribute("data-published-total", "1");
  await expect(directionChart).toHaveAttribute(
    "data-series-summary",
    new RegExp(`${direction.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:1`),
  );
  await expect(
    page.getByTestId("today-direction-chart-legend-0"),
  ).toContainText(direction);
  await expect(
    page.getByTestId("today-direction-chart-legend-0"),
  ).toContainText("1 Published");

  // The Deck remains browsable with the overview charts present.
  const position = page.getByTestId("deck-position");
  const before = await position.innerText();
  const nextResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("deck-next").click();
  await nextResponse;
  await expect(position).not.toHaveText(before);
});

test("Journal activity chart reports real Published, Skipped, and Missed Local Days", async ({
  page,
  request,
}) => {
  await completeOnboarding(page);
  await startDeck(page);
  await lockFirstCard(page);
  await page.getByTestId("publish-commitment-button").click();
  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "published",
  );

  // Next Local Day: Skipped without publishing.
  expect(
    (await request.post("/api/local/clock", { data: { advanceDays: 1 } })).ok(),
  ).toBe(true);
  await page.goto("/today");
  await expect(page.getByTestId("today-workspace")).toBeVisible();
  const skipResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("today-skip").click();
  expect((await skipResponse).ok()).toBe(true);
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "skipped",
  );

  // One day left Pending, then advance past midnight so it closes as Missed.
  expect(
    (await request.post("/api/local/clock", { data: { advanceDays: 1 } })).ok(),
  ).toBe(true);
  await page.goto("/today");
  await expect(page.getByTestId("today-workspace")).toBeVisible();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "",
  );
  expect(
    (await request.post("/api/local/clock", { data: { advanceDays: 1 } })).ok(),
  ).toBe(true);
  await page.goto("/journal");
  await expect(page.getByTestId("journal-ledger")).toBeVisible();

  const activityChart = page.getByTestId("journal-activity-chart");
  await expect(activityChart).toBeVisible();
  await expect(activityChart).toHaveAttribute("data-chart-state", "loaded");
  await expect(activityChart).toHaveAttribute(
    "data-chart-aspect-ratio",
    "5 / 2",
  );
  await expect(activityChart).toHaveAttribute("data-activity-days", "4");
  await expect(activityChart).toHaveAttribute("data-total-published", "1");
  await expect(activityChart).toHaveAttribute("data-total-skipped", "1");
  await expect(activityChart).toHaveAttribute("data-total-missed", "1");
  await expect(activityChart).toHaveAttribute("data-total-pending", "1");
  await expect(activityChart.locator("svg").first()).toBeVisible();
  await expect(
    page.getByTestId("journal-activity-chart-legend-published"),
  ).toContainText("1");
  await expect(
    page.getByTestId("journal-activity-chart-legend-skipped"),
  ).toContainText("1");
  await expect(
    page.getByTestId("journal-activity-chart-legend-missed"),
  ).toContainText("1");

  // Ledger rows and their outcomes remain present alongside the chart.
  const rows = page.getByTestId("journal-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toHaveAttribute("data-outcome", "pending");
  await expect(rows.nth(1)).toHaveAttribute("data-outcome", "missed");
  await expect(rows.nth(2)).toHaveAttribute("data-outcome", "skipped");
  await expect(rows.nth(3)).toHaveAttribute("data-outcome", "published");
});

test("Analytics charts show current-week Weekly Quota, past-week history, and Content Direction counts and react to quota edits", async ({
  page,
  request,
}) => {
  await completeOnboarding(page);
  await startDeck(page);
  await lockFirstCard(page);
  const direction = (
    await page.getByTestId("commitment-direction").innerText()
  ).trim();
  await page.getByTestId("publish-commitment-button").click();
  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "published",
  );

  await openNavDestination(page, "/analytics");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();

  const currentChart = page.getByTestId("analytics-current-week-chart");
  await expect(currentChart).toBeVisible();
  await expect(currentChart).toHaveAttribute("data-chart-state", "loaded");
  await expect(currentChart).toHaveAttribute(
    "data-chart-aspect-ratio",
    "3 / 1",
  );
  await expect(currentChart).toHaveAttribute("data-published-count", "1");
  await expect(currentChart).toHaveAttribute("data-weekly-quota", "4");
  const weekStart = await page
    .getByTestId("analytics-overview")
    .getAttribute("data-week-start");
  expect(weekStart).toBeTruthy();
  await expect(currentChart).toHaveAttribute("data-week-start", weekStart!);
  await expect(currentChart.locator("svg").first()).toBeVisible();
  await expect(
    page.getByTestId("analytics-current-week-chart-legend-published"),
  ).toContainText("1");
  await expect(
    page.getByTestId("analytics-current-week-chart-legend-quota"),
  ).toContainText("4");

  const directionChart = page.getByTestId("analytics-direction-chart");
  await expect(directionChart).toBeVisible();
  await expect(directionChart).toHaveAttribute("data-chart-state", "loaded");
  await expect(directionChart).toHaveAttribute(
    "data-chart-aspect-ratio",
    "5 / 2",
  );
  await expect(directionChart).toHaveAttribute("data-published-total", "1");
  await expect(directionChart).toHaveAttribute(
    "data-series-summary",
    new RegExp(`${direction.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:1`),
  );
  await expect(
    page.getByTestId("analytics-direction-chart-legend-0"),
  ).toContainText(direction);
  await expect(directionChart.locator("svg").first()).toBeVisible();

  // New Creators keep the explainable empty past-week state instead of a
  // fabricated history curve.
  await expect(page.getByTestId("analytics-empty-past-weeks")).toBeVisible();
  await expect(page.getByTestId("analytics-past-weeks-chart")).toHaveCount(0);

  // Editing Weekly Quota in Settings updates the live quota series on Analytics.
  await openNavDestination(page, "/settings");
  await expect(
    page.getByRole("heading", {
      name: "How many pieces will you publish each week?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "2 pieces per week" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Set quota to 2" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "All changes saved" }),
  ).toBeVisible();

  await openNavDestination(page, "/analytics");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  const editedChart = page.getByTestId("analytics-current-week-chart");
  await expect(editedChart).toHaveAttribute("data-weekly-quota", "2");
  await expect(editedChart).toHaveAttribute("data-published-count", "1");
  await expect(
    page.getByTestId("analytics-current-week-chart-legend-quota"),
  ).toContainText("2");

  // Crossing into a later week keeps the Published outcome in past-week
  // history and starts the current-week chart fresh.
  expect(
    (await request.post("/api/local/clock", { data: { advanceDays: 8 } })).ok(),
  ).toBe(true);
  await page.goto("/analytics");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  const pastWeeksChart = page.getByTestId("analytics-past-weeks-chart");
  await expect(pastWeeksChart).toBeVisible();
  await expect(pastWeeksChart).toHaveAttribute("data-chart-state", "loaded");
  await expect(pastWeeksChart).toHaveAttribute(
    "data-chart-aspect-ratio",
    "5 / 2",
  );
  await expect(pastWeeksChart).toHaveAttribute("data-published-total", "1");
  expect(
    Number(await pastWeeksChart.getAttribute("data-week-count")),
  ).toBeGreaterThanOrEqual(1);
  await expect(pastWeeksChart.locator("svg").first()).toBeVisible();
  await expect(page.getByTestId("analytics-past-weeks")).toBeVisible();
  await expect(page.getByTestId("analytics-current-week-chart")).toHaveAttribute(
    "data-published-count",
    "0",
  );
  await expect(page.getByTestId("analytics-direction-chart")).toHaveAttribute(
    "data-published-total",
    "1",
  );
});

test("route loading files render sweep chart skeletons with matching aspect ratios during navigation", async ({
  page,
}) => {
  // Every overview route owns a loading file with matching chart aspects.
  const routes = [
    {
      path: "app/(app)/today/loading.tsx",
      aspects: ["weeklyQuotaCompact", "directionPublished"],
    },
    {
      path: "app/(app)/journal/loading.tsx",
      aspects: ["journalActivity"],
    },
    {
      path: "app/(app)/analytics/loading.tsx",
      aspects: ["weeklyQuotaOverview", "pastWeeks", "directionPublished"],
    },
  ];
  for (const route of routes) {
    const source = readFileSync(resolve(process.cwd(), route.path), "utf8");
    expect(source).toContain("RouteChartLoading");
    for (const aspect of route.aspects) {
      expect(source).toContain(aspect);
    }
  }

  // Next prefetches each visible link's App Shell (including its loading
  // fallback). Wait for those prefetches to land, then hold the actual
  // navigation request behind a gate so the sweep skeleton stays visible
  // deterministically until we release the response.
  const prefetched = new Map<string, Promise<void>>();
  const resolvePrefetch = new Map<string, () => void>();
  for (const pathname of ["/journal", "/analytics"]) {
    prefetched.set(
      pathname,
      new Promise<void>((resolve) => {
        resolvePrefetch.set(pathname, resolve);
      }),
    );
  }
  page.on("response", (response) => {
    const request = response.request();
    const url = new URL(request.url());
    const headers = request.headers();
    const isPrefetch = Boolean(
      headers["next-router-prefetch"] ||
        headers["next-router-segment-prefetch"],
    );
    if (
      isPrefetch &&
      response.ok() &&
      prefetched.has(url.pathname)
    ) {
      resolvePrefetch.get(url.pathname)?.();
    }
  });

  const gates = new Map<string, { promise: Promise<void>; release: () => void }>();
  const gateFor = (pathname: string) => {
    const existing = gates.get(pathname);
    if (existing) return existing;
    let release = () => {};
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    const gate = { promise, release };
    gates.set(pathname, gate);
    return gate;
  };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = request.headers();
    const isRsc = headers["rsc"] === "1" || url.searchParams.has("_rsc");
    const isPrefetch = Boolean(
      headers["next-router-prefetch"] ||
        headers["next-router-segment-prefetch"],
    );
    if (
      isRsc &&
      !isPrefetch &&
      (url.pathname === "/journal" || url.pathname === "/analytics")
    ) {
      await gateFor(url.pathname).promise;
    }
    await route.continue();
  });

  await completeOnboarding(page);
  for (const pathname of ["/journal", "/analytics"]) {
    await Promise.race([
      prefetched.get(pathname),
      new Promise<void>((_, reject) =>
        setTimeout(
          () => reject(new Error(`Timed out waiting for ${pathname} prefetch`)),
          10_000,
        ),
      ),
    ]);
  }

  await page
    .locator('nav[aria-label="Primary"] a[href="/journal"]:visible')
    .click();
  const journalLoading = page.getByTestId("route-loading-journal");
  await expect(journalLoading).toBeVisible();
  await expect(journalLoading).toHaveAttribute(
    "data-chart-loading-style",
    "sweep",
  );
  const journalSkeleton = page.getByTestId("route-loading-journal-activity");
  await expect(journalSkeleton).toBeVisible();
  await expect(journalSkeleton).toHaveAttribute(
    "data-chart-loading-style",
    "sweep",
  );
  await expect(journalSkeleton).toHaveAttribute(
    "data-chart-aspect-ratio",
    "5 / 2",
  );
  await expect(journalSkeleton.getByRole("status")).toContainText(
    "Loading Published, Skipped, and Missed activity",
  );
  await expect(journalSkeleton.locator("svg").first()).toBeVisible();
  gateFor("/journal").release();
  await expect(page.getByTestId("journal-ledger")).toBeVisible();
  await expect(journalLoading).toHaveCount(0);

  await page
    .locator('nav[aria-label="Primary"] a[href="/analytics"]:visible')
    .click();
  const analyticsLoading = page.getByTestId("route-loading-analytics");
  await expect(analyticsLoading).toBeVisible();
  await expect(analyticsLoading).toHaveAttribute(
    "data-chart-loading-style",
    "sweep",
  );
  await expect(
    page.getByTestId("route-loading-analytics-weekly-quota"),
  ).toHaveAttribute("data-chart-aspect-ratio", "3 / 1");
  await expect(
    page.getByTestId("route-loading-analytics-past-weeks"),
  ).toHaveAttribute("data-chart-aspect-ratio", "5 / 2");
  await expect(
    page.getByTestId("route-loading-analytics-directions"),
  ).toHaveAttribute("data-chart-aspect-ratio", "5 / 2");
  await expect(
    page
      .getByTestId("route-loading-analytics-weekly-quota")
      .getByRole("status"),
  ).toContainText("Loading current-week Weekly Quota progress");
  await expect(
    page
      .getByTestId("route-loading-analytics-past-weeks")
      .getByRole("status"),
  ).toContainText("Loading past-week Published history");
  await expect(
    page
      .getByTestId("route-loading-analytics-weekly-quota")
      .locator("svg")
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByTestId("route-loading-analytics-past-weeks")
      .locator("svg")
      .first(),
  ).toBeVisible();
  gateFor("/analytics").release();
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  await expect(analyticsLoading).toHaveCount(0);

  // Loaded chart frames reserve the same aspect ratios as the skeletons.
  await expect(
    page.getByTestId("analytics-current-week-chart"),
  ).toHaveAttribute("data-chart-aspect-ratio", "3 / 1");
  await expect(
    page.getByTestId("analytics-direction-chart"),
  ).toHaveAttribute("data-chart-aspect-ratio", "5 / 2");
});
