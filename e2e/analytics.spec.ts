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

async function startDeck(page: Page) {
  await completeOnboarding(page);
  await expect(page.getByTestId("today-workspace")).toBeVisible();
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

async function expectAnalyticsComparison(
  page: Page,
  expectedText: string | RegExp,
) {
  await expect(page.getByTestId("analytics-current-comparison")).toContainText(
    expectedText,
  );
}

test("Today → Journal → Analytics reflects a Published outcome, its Direction snapshot, and immediate Weekly Quota edits", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const direction = (
    await page.getByTestId("commitment-direction").innerText()
  ).trim();

  await page.getByTestId("publish-commitment-button").click();
  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(workspace).toHaveAttribute("data-commitment-status", "published");
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");

  await openNavDestination(page, "/journal");
  await expect(page.getByTestId("journal-ledger")).toBeVisible();
  const publishedRow = page.getByTestId("journal-row").first();
  await expect(publishedRow).toHaveAttribute("data-outcome", "published");
  await expect(publishedRow.getByTestId("journal-direction")).toContainText(
    direction,
  );

  await openNavDestination(page, "/analytics");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();

  // Current week from the same persisted Published outcome.
  await expect(page.getByTestId("analytics-published-count")).toHaveText("1");
  await expect(page.getByTestId("analytics-weekly-quota")).toHaveText("4");
  await expect(page.getByTestId("analytics-remaining")).toHaveText("3");
  await expect(page.getByTestId("analytics-progress")).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect(page.getByTestId("analytics-progress")).toHaveAttribute(
    "aria-valuemax",
    "4",
  );
  await expectAnalyticsComparison(page, "3 pieces to go");
  await expect(page.getByTestId("analytics-week-range")).toContainText(/2026/);
  await expect(page.getByTestId("analytics-timezone")).not.toBeEmpty();

  // Per-Content-Direction count comes from the snapshotted direction name.
  const directionRow = page
    .getByTestId("analytics-direction")
    .filter({ hasText: direction });
  await expect(directionRow).toHaveCount(1);
  await expect(directionRow.getByTestId("analytics-direction-count")).toHaveText(
    "1 Published",
  );
  await expect(directionRow).toHaveAttribute("data-active", "true");

  // New Creators see an explicit empty past-week history state.
  await expect(page.getByTestId("analytics-empty-past-weeks")).toBeVisible();

  // Editing the Weekly Quota in Settings immediately changes Analytics.
  await openNavDestination(page, "/settings");
  await expect(
    page.getByRole("heading", { name: "How many pieces will you publish each week?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "2 pieces per week" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("2 pieces per week");
  await page.getByRole("button", { name: "Set quota to 2" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "All changes saved" }),
  ).toBeVisible();

  await openNavDestination(page, "/analytics");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  await expect(page.getByTestId("analytics-published-count")).toHaveText("1");
  await expect(page.getByTestId("analytics-weekly-quota")).toHaveText("2");
  await expect(page.getByTestId("analytics-remaining")).toHaveText("1");
  await expect(page.getByTestId("analytics-progress")).toHaveAttribute(
    "aria-valuemax",
    "2",
  );
  await expectAnalyticsComparison(page, "1 piece to go");
  await expect(page.getByTestId("analytics-current-status")).toContainText(
    "Below Weekly Quota",
  );

  await page.reload();
  await expect(page.getByTestId("analytics-weekly-quota")).toHaveText("2");
  await expectAnalyticsComparison(page, "1 piece to go");
  await expect(
    page.getByTestId("analytics-direction").filter({ hasText: direction }),
  ).toContainText("1 Published");
});

test("Skipped day does not count toward Analytics Published progress or Direction counts", async ({
  page,
}) => {
  await startDeck(page);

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

  await openNavDestination(page, "/journal");
  const skippedRow = page.getByTestId("journal-row").first();
  await expect(skippedRow).toHaveAttribute("data-outcome", "skipped");

  await openNavDestination(page, "/analytics");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  await expect(page.getByTestId("analytics-published-count")).toHaveText("0");
  await expect(page.getByTestId("analytics-weekly-quota")).toHaveText("4");
  await expect(page.getByTestId("analytics-remaining")).toHaveText("4");
  await expect(page.getByTestId("analytics-progress")).toHaveAttribute(
    "aria-valuenow",
    "0",
  );
  await expectAnalyticsComparison(page, "4 pieces to go");
  await expect(page.getByTestId("analytics-empty-published")).toBeVisible();

  const directionRows = page.getByTestId("analytics-direction");
  await expect(directionRows.first()).toBeVisible();
  expect(await directionRows.count()).toBeGreaterThanOrEqual(3);
  for (const row of await directionRows.all()) {
    await expect(row.getByTestId("analytics-direction-count")).toHaveText(
      "0 Published",
    );
  }
});
