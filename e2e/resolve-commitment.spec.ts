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

  for (const [question] of answers) {
    await expect(
      page.getByRole("heading", { name: question }),
    ).toBeVisible();
    await page.getByLabel(question).fill(
      answers.find(([prompt]) => prompt === question)?.[1] ?? "",
    );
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

async function swipeToNext(page: Page) {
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
}

test("Published is one tap with an optional link or note, stops the timer, closes the day, and keeps the Deck browsable", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(page.getByTestId("today-commitment-countdown")).toBeVisible();
  await expect(page.getByTestId("app-shell-commitment-timer")).toBeVisible();

  // Attaching a link or note is optional and saved when provided.
  await page
    .getByTestId("publish-note-input")
    .fill("https://example.com/published-post");
  await page.getByTestId("publish-commitment-button").click();

  await expect(dialog).toBeHidden();
  await expect(workspace).toHaveAttribute(
    "data-commitment-status",
    "published",
  );
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(page.getByTestId("today-day-outcome")).toHaveAttribute(
    "data-outcome",
    "published",
  );
  await expect(page.getByTestId("today-day-outcome")).toContainText(
    "Published",
  );
  await expect(page.getByTestId("today-commitment-countdown")).toHaveCount(0);
  await expect(page.getByTestId("app-shell-commitment-timer")).toHaveCount(0);
  await expect(page.getByTestId("commitment-timer-indicator")).toBeVisible();
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
  await expect(page.getByTestId("lock-hold-button")).toBeDisabled();
  await expect(page.getByTestId("lock-disabled-state")).toBeVisible();
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "Published" }),
  ).toBeVisible();
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "published",
  );

  // Browsing and Swipe Navigation still work after resolving.
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await swipeToNext(page);
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );

  // Reloading keeps the persisted outcome, closed timer, and disabled Locking.
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "published",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "published",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-can-lock",
    "false",
  );
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
  await expect(page.getByTestId("today-commitment-countdown")).toHaveCount(0);
  await expect(page.getByTestId("app-shell-commitment-timer")).toHaveCount(0);

  // Reopening the resolved dialog shows the persisted optional note.
  await page.getByTestId("commitment-view-button").click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("data-commitment-status", "published");
  await expect(page.getByTestId("commitment-publish-note")).toContainText(
    "https://example.com/published-post",
  );
  await expect(page.getByTestId("commitment-dialog-countdown")).toHaveCount(0);
  await expect(page.getByTestId("publish-commitment-button")).toHaveCount(0);
  await page.getByTestId("commitment-dialog-dismiss").click();
  await expect(dialog).toBeHidden();
});

test("Published works as a single tap without filling the optional link or note", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  await expect(page.getByTestId("publish-note-input")).toHaveValue("");
  await page.getByTestId("publish-commitment-button").click();

  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(workspace).toHaveAttribute(
    "data-commitment-status",
    "published",
  );
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await expect(page.getByTestId("today-commitment-countdown")).toHaveCount(0);
});

test("Skip from the Commitment dialog stops the timer, closes the day as Skipped, and preserves browsing", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(page.getByTestId("today-commitment-countdown")).toBeVisible();

  await page.getByTestId("commitment-skip-button").click();

  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(workspace).toHaveAttribute("data-commitment-status", "skipped");
  await expect(workspace).toHaveAttribute("data-day-outcome", "skipped");
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(page.getByTestId("today-day-outcome")).toContainText("Skipped");
  await expect(page.getByTestId("today-commitment-countdown")).toHaveCount(0);
  await expect(page.getByTestId("app-shell-commitment-timer")).toHaveCount(0);
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
  await expect(page.getByTestId("lock-hold-button")).toBeDisabled();
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "skipped",
  );

  await swipeToNext(page);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "skipped",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-can-lock",
    "false",
  );
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
});

test("Skip from the Deck works with no active Commitment and disables Locking until tomorrow", async ({
  page,
}) => {
  await startDeck(page);
  const workspace = page.getByTestId("today-workspace");
  await expect(workspace).toHaveAttribute("data-commitment-id", "");
  await expect(workspace).toHaveAttribute("data-can-lock", "true");

  await page.getByTestId("today-skip").click();

  await expect(workspace).toHaveAttribute("data-day-outcome", "skipped");
  await expect(workspace).toHaveAttribute("data-commitment-id", "");
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(page.getByTestId("today-day-outcome")).toContainText("Skipped");
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
  await expect(page.getByTestId("lock-hold-button")).toBeDisabled();
  await expect(page.getByTestId("today-skip")).toHaveCount(0);
  await expect(page.getByTestId("today-deck")).toBeVisible();

  await swipeToNext(page);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "skipped",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-can-lock",
    "false",
  );
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
});

test("Published and Skip attempted offline show an explicit offline state and change nothing", async ({
  page,
  context,
}) => {
  await startDeck(page);
  await lockFirstCard(page);
  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");

  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);

  await page.getByTestId("publish-commitment-button").click();
  const offline = page.getByTestId("resolution-offline-error");
  await expect(offline).toBeVisible();
  await expect(offline).toContainText(/offline/i);
  await expect(dialog).toBeVisible();
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");

  await page.getByTestId("commitment-skip-button").click();
  await expect(offline).toBeVisible();
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");
  await expect(page.getByTestId("today-commitment-countdown")).toBeVisible();

  await context.setOffline(false);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "active",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "",
  );
  await expect(page.getByTestId("today-deck")).toBeVisible();
});

test("Skip attempted offline from the Deck shows an explicit offline state and changes nothing", async ({
  page,
  context,
}) => {
  await startDeck(page);
  const workspace = page.getByTestId("today-workspace");
  await expect(workspace).toHaveAttribute("data-can-lock", "true");

  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  await page.getByTestId("today-skip").click();

  const offline = page.getByTestId("resolution-offline-error");
  await expect(offline).toBeVisible();
  await expect(offline).toContainText(/offline/i);
  await expect(workspace).toHaveAttribute("data-day-outcome", "");
  await expect(workspace).toHaveAttribute("data-can-lock", "true");
  await expect(page.getByTestId("today-deck")).toBeVisible();

  await context.setOffline(false);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-can-lock",
    "true",
  );
});

test("a network failure during Publish shows an explicit error state without pretending success", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);
  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");

  const abortTodayPost = async (route: import("@playwright/test").Route) => {
    if (
      route.request().method() === "POST" &&
      new URL(route.request().url()).pathname === "/today"
    ) {
      await route.abort();
    } else {
      await route.continue();
    }
  };
  await page.route(
    (url) => url.pathname === "/today",
    abortTodayPost,
  );

  await page.getByTestId("publish-commitment-button").click();
  const failure = page.getByTestId("resolution-offline-error");
  await expect(failure).toBeVisible();
  await expect(failure).toContainText(/offline/i);
  await expect(dialog).toBeVisible();
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");

  await page.unroute((url) => url.pathname === "/today", abortTodayPost);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "active",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "",
  );
});
