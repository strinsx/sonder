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

async function openJournalTab(page: Page) {
  await page
    .locator('nav[aria-label="Primary"] a[href="/journal"]:visible')
    .click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByTestId("journal-ledger")).toBeVisible();
}

test("Journal shows the day's Published outcome, locked snapshots, timestamps, publish note, and Rejections as distinct attached events", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  const direction = page.getByTestId("commitment-direction");
  const hook = page.getByTestId("commitment-hook");

  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  const originalDirection = (await direction.innerText()).trim();
  const originalHook = (await hook.innerText()).trim();

  const rejectResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("reject-idea-button").click();
  expect((await rejectResponse).ok()).toBe(true);
  await expect(workspace).toHaveAttribute("data-rejection-count", "1");
  await expect(hook).not.toHaveText(originalHook);
  const replacementHook = (await hook.innerText()).trim();
  expect(replacementHook).not.toBe(originalHook);

  const note = "https://example.com/journal-published-post";
  await page.getByTestId("publish-note-input").fill(note);
  await page.getByTestId("publish-commitment-button").click();
  await expect(dialog).toBeHidden();
  await expect(workspace).toHaveAttribute("data-commitment-status", "published");
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");

  await openJournalTab(page);

  const firstRow = page.getByTestId("journal-row").first();
  await expect(firstRow).toHaveAttribute("data-today", "true");
  await expect(firstRow).toHaveAttribute("data-outcome", "published");

  await expect(firstRow.getByTestId("journal-outcome")).toContainText(
    "Published",
  );
  await expect(firstRow.getByTestId("journal-row-date")).toContainText(/\d{4}/);

  // Locked Content Idea and Content Direction name snapshots.
  await expect(firstRow.getByTestId("journal-idea-snapshot")).toBeVisible();
  await expect(firstRow.getByTestId("journal-direction")).toContainText(
    originalDirection,
  );
  const directionId = await firstRow
    .getByTestId("journal-idea-snapshot")
    .getAttribute("data-direction-id");
  expect(directionId).toBeTruthy();
  await expect(firstRow.getByTestId("journal-hook")).toContainText(
    replacementHook,
  );
  await expect(firstRow.getByTestId("journal-angle")).not.toBeEmpty();
  await expect(firstRow.getByTestId("journal-format")).not.toBeEmpty();
  await expect(firstRow.getByTestId("journal-platform")).not.toBeEmpty();

  // Timestamps and optional publish note/link.
  await expect(firstRow.getByTestId("journal-locked-at")).toBeVisible();
  await expect(firstRow.getByTestId("journal-deadline-at")).toBeVisible();
  await expect(firstRow.getByTestId("journal-resolved-at")).toBeVisible();
  await expect(firstRow.getByTestId("journal-publish-note")).toContainText(
    note,
  );

  // The Rejected decision is attached as an event distinct from the outcome.
  const rejections = firstRow.getByTestId("journal-rejections");
  await expect(rejections).toBeVisible();
  await expect(firstRow.getByTestId("journal-rejection-count")).toContainText(
    "1 rejection",
  );
  const rejection = firstRow.getByTestId("journal-rejection");
  await expect(rejection).toHaveCount(1);
  await expect(rejection.getByTestId("journal-rejection-created-at")).toBeVisible();
  await expect(rejection.getByTestId("journal-rejected-direction")).toContainText(
    originalDirection,
  );
  await expect(rejection.getByTestId("journal-rejected-idea")).toHaveAttribute(
    "data-direction-id",
    directionId!,
  );
  await expect(rejection.getByTestId("journal-rejected-hook")).toContainText(
    originalHook,
  );
  await expect(rejection.getByTestId("journal-replacement-direction")).toContainText(
    originalDirection,
  );
  await expect(
    rejection.getByTestId("journal-replacement-idea"),
  ).toHaveAttribute("data-direction-id", directionId!);
  await expect(rejection.getByTestId("journal-replacement-hook")).toContainText(
    replacementHook,
  );
  await expect(firstRow.getByTestId("journal-outcome")).toContainText(
    "Published",
  );

  // The Journal persists across reload and navigation remains intact.
  await page.reload();
  await expect(page.getByTestId("journal-ledger")).toBeVisible();
  const reloadedRow = page.getByTestId("journal-row").first();
  await expect(reloadedRow).toHaveAttribute("data-outcome", "published");
  await expect(reloadedRow.getByTestId("journal-hook")).toContainText(
    replacementHook,
  );
  await expect(reloadedRow.getByTestId("journal-rejection")).toHaveCount(1);

  await expect(
    page.locator('nav[aria-label="Primary"] a[href="/journal"]:visible'),
  ).toHaveAttribute("aria-current", "page");
  await page
    .locator('nav[aria-label="Primary"] a[href="/today"]:visible')
    .click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "published",
  );
});

test("Journal shows today as neutral Pending before resolution and Skipped without an idea snapshot", async ({
  page,
}) => {
  await startDeck(page);

  await openJournalTab(page);
  const pendingRow = page.getByTestId("journal-row").first();
  await expect(pendingRow).toHaveAttribute("data-outcome", "pending");
  await expect(pendingRow.getByTestId("journal-outcome")).toContainText(
    "Pending",
  );
  await expect(pendingRow.getByTestId("journal-outcome")).not.toContainText(
    "Missed",
  );
  await expect(
    pendingRow.getByTestId("journal-no-idea-snapshot"),
  ).toBeVisible();

  // Skip directly from the Deck without locking an idea.
  await page
    .locator('nav[aria-label="Primary"] a[href="/today"]:visible')
    .click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByTestId("today-deck")).toBeVisible();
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

  await openJournalTab(page);
  const skippedRow = page.getByTestId("journal-row").first();
  await expect(skippedRow).toHaveAttribute("data-outcome", "skipped");
  await expect(skippedRow.getByTestId("journal-outcome")).toContainText(
    "Skipped",
  );
  await expect(skippedRow.getByTestId("journal-no-idea-snapshot")).toContainText(
    "No Content Idea was locked",
  );
  await expect(skippedRow.getByTestId("journal-resolved-at")).toBeVisible();
  await expect(skippedRow.getByTestId("journal-rejections")).toHaveCount(0);
});
