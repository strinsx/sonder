import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test.afterEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

const ANSWERS: Array<[string, string]> = [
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

  for (const [question, answer] of ANSWERS) {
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

async function openNav(page: Page, href: "/today" | "/journal" | "/settings") {
  await page
    .locator(`nav[aria-label="Primary"] a[href="${href}"]:visible`)
    .click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
}

test("Settings Content Direction Refresh keeps today's Commitment and Deck frozen, preserves Journal history, and shapes future Decks", async ({
  page,
  request,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  const originalDirection = (
    await page.getByTestId("commitment-direction").innerText()
  ).trim();
  const originalDeckId = await workspace.getAttribute("data-deck-id");
  const originalCommitmentId =
    await workspace.getAttribute("data-commitment-id");
  const originalDeadline =
    await workspace.getAttribute("data-commitment-deadline-at");
  const originalLocalDay = await workspace.getAttribute("data-local-day");
  expect(originalDeckId).toBeTruthy();
  expect(originalCommitmentId).toBeTruthy();
  expect(originalDeadline).toBeTruthy();
  expect(originalLocalDay).toBeTruthy();

  await page.getByTestId("commitment-dialog-dismiss").click();
  await expect(dialog).toBeHidden();

  await openNav(page, "/settings");
  await expect(
    page.getByRole("heading", { name: "Your Sonder setup." }),
  ).toBeVisible();

  await page.getByTestId("refresh-directions-trigger").click();
  const refreshDialog = page.getByRole("dialog");
  await expect(refreshDialog).toBeVisible();
  await expect(
    refreshDialog.getByRole("heading", { name: "Refresh Content Directions" }),
  ).toBeVisible();
  await refreshDialog.getByTestId("refresh-confirm").click();

  // The five Onboarding Questions reopen pre-filled.
  for (const [question, answer] of ANSWERS) {
    await expect(refreshDialog.getByLabel(question)).toHaveValue(answer);
  }
  await expect(
    refreshDialog.getByRole("button", { name: "Instagram", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    refreshDialog.getByRole("button", { name: "Newsletter", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    refreshDialog.getByRole("button", { name: /Educating/ }),
  ).toHaveAttribute("aria-pressed", "true");

  const refreshedQ1 =
    "I help solo creators publish a calm weekly routine without burning out.";
  await refreshDialog.getByLabel(ANSWERS[0][0]).fill(refreshedQ1);
  await refreshDialog.getByTestId("refresh-propose").click();

  await expect(refreshDialog.getByTestId("refresh-review")).toBeVisible({
    timeout: 20_000,
  });

  const activeCards = refreshDialog.getByTestId("refresh-active-direction");
  await expect(activeCards).toHaveCount(4);
  const proposedCards = refreshDialog.getByTestId("refresh-proposed-direction");
  await expect(proposedCards).toHaveCount(4);
  await expect(proposedCards.nth(0)).toContainText("Studio Notes");
  await expect(proposedCards.nth(1)).toContainText("How-To Sessions");

  // Replace two existing directions and keep two proposed ones: 2 + 2 = 4.
  const replaceBehind = activeCards
    .filter({ hasText: "Behind the Work" })
    .getByTestId("refresh-active-replace");
  await replaceBehind.click();
  const replacePlaybooks = activeCards
    .filter({ hasText: "Practical Playbooks" })
    .getByTestId("refresh-active-replace");
  await replacePlaybooks.click();

  // With only two kept current directions and nothing proposed kept, the
  // 3-5 gate blocks applying.
  await expect(refreshDialog.getByTestId("refresh-active-count")).toContainText(
    "2 active after refresh",
  );
  await expect(
    refreshDialog.getByTestId("refresh-count-error"),
  ).toBeVisible();
  await expect(refreshDialog.getByTestId("refresh-apply")).toBeDisabled();

  await proposedCards
    .filter({ hasText: "Studio Notes" })
    .getByTestId("refresh-proposed-keep")
    .click();
  await proposedCards
    .filter({ hasText: "How-To Sessions" })
    .getByTestId("refresh-proposed-keep")
    .click();

  await expect(refreshDialog.getByTestId("refresh-active-count")).toContainText(
    "4 active after refresh",
  );
  await expect(refreshDialog.getByTestId("refresh-count-error")).toBeHidden();
  await expect(refreshDialog.getByTestId("refresh-apply")).toBeEnabled();

  await refreshDialog.getByTestId("refresh-apply").click();
  await expect(refreshDialog).toBeHidden({ timeout: 20_000 });
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "All changes saved" }),
  ).toBeVisible();

  // Settings reflects the new active set and retains replaced directions in
  // retired history.
  const settingsPage = page.locator("#main-content");
  await expect(settingsPage).toContainText("Field Notes");
  await expect(settingsPage).toContainText("Audience Questions");
  await expect(settingsPage).toContainText("Studio Notes");
  await expect(settingsPage).toContainText("How-To Sessions");
  const retired = page.getByTestId("retired-directions");
  await expect(retired).toContainText("Retired Content Directions (2)");
  await expect(retired).toContainText("Behind the Work");
  await expect(retired).toContainText("Practical Playbooks");

  // Today's cached Deck and active Commitment are unchanged, including the
  // locked Direction and Deadline.
  await openNav(page, "/today");
  await expect(workspace).toBeVisible();
  await expect(workspace).toHaveAttribute("data-deck-id", originalDeckId!);
  await expect(workspace).toHaveAttribute("data-local-day", originalLocalDay!);
  await expect(workspace).toHaveAttribute(
    "data-commitment-id",
    originalCommitmentId!,
  );
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute(
    "data-commitment-deadline-at",
    originalDeadline!,
  );
  await expect(page.getByTestId("idea-card-direction")).toHaveText(
    originalDirection,
  );
  await expect(page.getByTestId("commitment-timer-indicator")).toContainText(
    originalDirection,
  );

  // Publish the frozen Commitment; Journal keeps the snapshotted Direction
  // name even though that direction was retired by the refresh.
  await page.getByTestId("commitment-view-button").click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("commitment-direction")).toHaveText(
    originalDirection,
  );
  await page.getByTestId("publish-commitment-button").click();
  await expect(dialog).toBeHidden();
  await expect(workspace).toHaveAttribute("data-commitment-status", "published");

  await openNav(page, "/journal");
  const firstRow = page.getByTestId("journal-row").first();
  await expect(firstRow).toHaveAttribute("data-outcome", "published");
  await expect(firstRow.getByTestId("journal-direction")).toContainText(
    originalDirection,
  );

  // Moving to the next Local Day produces a fresh Deck from the refreshed
  // active directions.
  const clock = await request.post("/api/local/clock", {
    data: { advanceDays: 1 },
  });
  expect(clock.ok()).toBe(true);

  await page.goto("/today");
  await expect(workspace).toBeVisible();
  await expect(workspace).not.toHaveAttribute("data-local-day", originalLocalDay!);
  const nextStart = page.getByTestId("today-start");
  if (await nextStart.isVisible().catch(() => false)) {
    await nextStart.click();
  }
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId("today-workspace")).not.toHaveAttribute(
    "data-deck-id",
    originalDeckId!,
  );

  const nextDirectionNames = new Set<string>();
  for (let index = 0; index < 4; index += 1) {
    const label = (
      await page.getByTestId("idea-card-direction").innerText()
    ).trim();
    nextDirectionNames.add(label);
    if (index < 3) {
      await page.getByTestId("deck-next").click();
    }
  }
  expect(nextDirectionNames.has("Studio Notes")).toBe(true);
  expect(nextDirectionNames.has("How-To Sessions")).toBe(true);
  expect(nextDirectionNames.has("Behind the Work")).toBe(false);
  expect(nextDirectionNames.has("Practical Playbooks")).toBe(false);
  for (const name of nextDirectionNames) {
    expect([
      "Field Notes",
      "Audience Questions",
      "Studio Notes",
      "How-To Sessions",
    ]).toContain(name);
  }
});
