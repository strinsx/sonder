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

async function rejectAndWaitForResponse(page: Page) {
  const workspace = page.getByTestId("today-workspace");
  const before = Number(
    (await workspace.getAttribute("data-rejection-count")) ?? "0",
  );
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("reject-idea-button").click();
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  await expect(workspace).toHaveAttribute(
    "data-rejection-count",
    String(before + 1),
  );
}

async function rejectCachedDirectionCards(page: Page) {
  for (let count = 1; count <= 4; count += 1) {
    await rejectAndWaitForResponse(page);
    const workspace = page.getByTestId("today-workspace");
    await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "0");
  }
}

test("Reject swaps to the next cached same-direction Content Idea, keeps the Commitment and timer, logs an event, and preserves Swipe Navigation", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  const direction = page.getByTestId("commitment-direction");
  const hook = page.getByTestId("commitment-hook");
  const originalDirection = await direction.innerText();
  const originalHook = await hook.innerText();
  const countdown = page.getByTestId("commitment-dialog-countdown");

  await expect(dialog).toBeVisible();
  await expect(countdown).toBeVisible();
  await expect(page.getByTestId("reject-idea-button")).toBeEnabled();

  await rejectAndWaitForResponse(page);

  // Cached-first: no fresh generation is consumed, and the dialog stays open
  // showing the replacement idea in the same Content Direction.
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("reject-idea-button")).toBeEnabled();
  await expect(direction).toHaveText(originalDirection);
  await expect(hook).not.toHaveText(originalHook);
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(workspace).toHaveAttribute("data-can-reject", "true");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "0");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-remaining", "5");
  await expect(workspace).toHaveAttribute("data-rejection-count", "1");
  await expect(countdown).toBeVisible();
  await expect(page.getByTestId("today-commitment-countdown")).toBeVisible();
  await expect(page.getByTestId("app-shell-commitment-timer")).toBeVisible();
  await expect(page.getByTestId("rejection-count")).toContainText(
    "1 idea rejected today",
  );
  await expect(page.getByTestId("reject-status")).toContainText(
    "Fresh replacements left today: 5 of 5",
  );
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "Content Idea replaced" }),
  ).toBeVisible();

  // Browsing and Swipe Navigation still work after rejecting.
  await page.getByTestId("commitment-dialog-dismiss").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("today-deck")).toBeVisible();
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

  // The Rejection event and replaced idea persist across reloads.
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-rejection-count",
    "1",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "active",
  );
  await page.getByTestId("commitment-view-button").click();
  await expect(page.getByTestId("commitment-dialog")).toBeVisible();
  await expect(page.getByTestId("commitment-hook")).not.toHaveText(originalHook);
  await expect(page.getByTestId("commitment-direction")).toHaveText(
    originalDirection,
  );
});

test("Reject exhausts cached cards, generates fresh replacements, caps at five per day, and leaves Publish and Skip available", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  const hook = page.getByTestId("commitment-hook");
  const originalDirection = await page
    .getByTestId("commitment-direction")
    .innerText();

  await rejectCachedDirectionCards(page);
  await expect(workspace).toHaveAttribute("data-rejection-count", "4");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "0");
  await expect(page.getByTestId("reject-status")).toContainText(
    "Fresh replacements left today: 5 of 5",
  );

  for (let fresh = 1; fresh <= 5; fresh += 1) {
    const hookBefore = await hook.innerText();
    await rejectAndWaitForResponse(page);
    await expect(workspace).toHaveAttribute("data-rejection-count", String(4 + fresh));
    await expect(workspace).toHaveAttribute(
      "data-fresh-rejections-used",
      String(fresh),
    );
    await expect(workspace).toHaveAttribute(
      "data-fresh-rejections-remaining",
      String(5 - fresh),
    );
    await expect(page.getByTestId("commitment-direction")).toHaveText(
      originalDirection,
    );
    await expect(hook).not.toHaveText(hookBefore);
    await expect(dialog).toBeVisible();
  }

  // Five fresh generations are now used. Reject is clearly disabled at the
  // cap while Publish and Skip remain available.
  await expect(workspace).toHaveAttribute("data-can-reject", "false");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "5");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-remaining", "0");
  await expect(workspace).toHaveAttribute("data-rejection-count", "9");
  await expect(page.getByTestId("reject-idea-button")).toBeDisabled();
  await expect(page.getByTestId("reject-disabled-reason")).toBeVisible();
  await expect(page.getByTestId("reject-disabled-reason")).toContainText(
    /limit of 5 fresh replacement ideas/i,
  );
  await expect(page.getByTestId("publish-commitment-button")).toBeEnabled();
  await expect(page.getByTestId("commitment-skip-button")).toBeEnabled();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("commitment-dialog-countdown")).toBeVisible();
  await expect(workspace).toHaveAttribute("data-day-outcome", "");

  await page.getByTestId("publish-commitment-button").click();
  await expect(dialog).toBeHidden();
  await expect(workspace).toHaveAttribute("data-commitment-status", "published");
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");
  await expect(workspace).toHaveAttribute("data-can-reject", "false");
  await expect(workspace).toHaveAttribute("data-rejection-count", "9");
  await expect(page.getByTestId("today-day-outcome")).toContainText(
    "Published",
  );
});

test("a failed fresh replacement shows a toast and keeps the current idea locked with the Deadline untouched", async ({
  page,
}) => {
  await startDeck(page);
  await lockFirstCard(page);
  await rejectCachedDirectionCards(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  const hook = page.getByTestId("commitment-hook");
  const countdown = page.getByTestId("commitment-dialog-countdown");
  const currentHook = await hook.innerText();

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
  await page.route((url) => url.pathname === "/today", abortTodayPost);

  await page.getByTestId("reject-idea-button").click();

  const failure = page.getByTestId("resolution-offline-error");
  await expect(failure).toBeVisible();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Couldn't replace this Content Idea" }),
  ).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(hook).toHaveText(currentHook);
  await expect(countdown).toBeVisible();
  await expect(page.getByTestId("today-commitment-countdown")).toBeVisible();
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");
  await expect(workspace).toHaveAttribute("data-rejection-count", "4");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "0");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-remaining", "5");
  await expect(page.getByTestId("reject-idea-button")).toBeEnabled();

  await page.unroute((url) => url.pathname === "/today", abortTodayPost);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "active",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-rejection-count",
    "4",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-fresh-rejections-used",
    "0",
  );
  await page.getByTestId("commitment-view-button").click();
  await expect(page.getByTestId("commitment-hook")).toHaveText(currentHook);
  await expect(page.getByTestId("commitment-dialog-countdown")).toBeVisible();
});

test("Reject attempted offline shows an explicit offline state and changes nothing", async ({
  page,
  context,
}) => {
  await startDeck(page);
  await lockFirstCard(page);

  const workspace = page.getByTestId("today-workspace");
  const dialog = page.getByTestId("commitment-dialog");
  const hook = page.getByTestId("commitment-hook");
  const currentHook = await hook.innerText();

  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);

  await page.getByTestId("reject-idea-button").click();

  const offline = page.getByTestId("resolution-offline-error");
  await expect(offline).toBeVisible();
  await expect(offline).toContainText(/offline/i);
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "You're offline" }),
  ).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(hook).toHaveText(currentHook);
  await expect(page.getByTestId("commitment-dialog-countdown")).toBeVisible();
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");
  await expect(workspace).toHaveAttribute("data-rejection-count", "0");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "0");
  await expect(workspace).toHaveAttribute("data-can-reject", "true");

  await context.setOffline(false);
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "active",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-rejection-count",
    "0",
  );
  await page.getByTestId("commitment-view-button").click();
  await expect(page.getByTestId("commitment-hook")).toHaveText(currentHook);
});
