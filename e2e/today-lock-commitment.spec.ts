import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test.afterEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

async function completeOnboardingIfNeeded(page: Page) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/(onboarding|today)$/);

  if (/\/onboarding$/.test(page.url())) {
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
}

async function ensureDeck(page: Page) {
  await completeOnboardingIfNeeded(page);
  await expect(page.getByTestId("today-workspace")).toBeVisible();

  const start = page.getByTestId("today-start");
  if (await start.isVisible().catch(() => false)) {
    await start.click();
  }
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 20_000,
  });
}

test("long-press Locks a Content Idea with a persistent Deadline timer and disables further Locks", async ({
  page,
}) => {
  await ensureDeck(page);

  const workspace = page.getByTestId("today-workspace");
  const card = page.getByTestId("idea-card");
  const position = page.getByTestId("deck-position");
  await expect(workspace).toHaveAttribute("data-commitment-id", "");
  await expect(workspace).toHaveAttribute("data-can-lock", "true");
  await expect(card).toHaveAttribute("data-card-state", "available");

  const firstHook = await page.getByTestId("idea-card-hook").innerText();
  const firstDirection = await page
    .getByTestId("idea-card-direction")
    .innerText();

  // Early release cancels the hold: the ring resets and nothing is persisted.
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  let postRequests = 0;
  const trackPosts = (request: { method: () => string }) => {
    if (request.method() === "POST") postRequests += 1;
  };
  page.on("request", trackPosts);

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await expect(page.getByTestId("lock-progress-ring")).toBeVisible();
  await expect(card).toHaveAttribute("data-holding", "true");
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(page.getByTestId("lock-progress-ring")).toBeHidden();
  await expect(card).toHaveAttribute("data-holding", "false");
  await page.waitForTimeout(1_150);
  expect(postRequests).toBe(0);
  await expect(workspace).toHaveAttribute("data-commitment-id", "");
  await expect(page.getByTestId("commitment-dialog")).toBeHidden();

  // Keyboard hold is supported and cancels on key release before 1 second.
  const holdButton = page.getByTestId("lock-hold-button");
  await holdButton.focus();
  await page.keyboard.down("Space");
  await expect(page.getByTestId("lock-progress-ring")).toBeVisible();
  await page.waitForTimeout(200);
  await page.keyboard.up("Space");
  await expect(page.getByTestId("lock-progress-ring")).toBeHidden();
  await page.waitForTimeout(1_150);
  expect(postRequests).toBe(0);
  await expect(workspace).toHaveAttribute("data-commitment-id", "");
  page.off("request", trackPosts);

  // A full ~1 second hold calls the server, Locking the Content Idea.
  // Recompute the card box because focusing the button may scroll the card.
  await page.getByTestId("idea-card").scrollIntoViewIfNeeded();
  const fullBox = await page.getByTestId("idea-card").boundingBox();
  expect(fullBox).not.toBeNull();
  if (!fullBox) return;
  await page.mouse.move(
    fullBox.x + fullBox.width / 2,
    fullBox.y + fullBox.height / 2,
  );
  await page.mouse.down();
  await expect(page.getByTestId("lock-progress-ring")).toBeVisible();
  await page.waitForTimeout(350);
  await expect(page.getByTestId("lock-progress-ring")).toBeVisible();
  await expect(card).toHaveAttribute("data-holding", "true");
  await page.waitForTimeout(800);

  const dialog = page.getByTestId("commitment-dialog");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await page.mouse.up();

  const commitmentId = await workspace.getAttribute("data-commitment-id");
  expect(commitmentId).toBeTruthy();
  await expect(workspace).toHaveAttribute("data-commitment-status", "active");
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(page.getByTestId("commitment-direction")).toContainText(
    firstDirection,
  );
  await expect(page.getByTestId("commitment-hook")).toHaveText(firstHook);
  await expect(page.getByTestId("commitment-format")).toBeVisible();
  await expect(page.getByTestId("commitment-platform")).toBeVisible();
  const dialogTimer = page.getByTestId("commitment-dialog-countdown");
  await expect(dialogTimer).toHaveText(/\d{2}:\d{2}:\d{2}/);

  // Arrow keys never navigate the Deck behind the open Commitment dialog.
  const positionDuringDialog = await position.innerText();
  const dialogNavigationPosts: string[] = [];
  const trackDialogNavigation = (request: {
    method: () => string;
    url: () => string;
  }) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/today"
    ) {
      dialogNavigationPosts.push(request.url());
    }
  };
  page.on("request", trackDialogNavigation);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  expect(dialogNavigationPosts).toEqual([]);
  await expect(position).toHaveText(positionDuringDialog);
  page.off("request", trackDialogNavigation);

  // The Commitment dialog is dismissible and leaves a persistent timer.
  await page.getByTestId("commitment-dialog-dismiss").click();
  await expect(dialog).toBeHidden();

  const indicator = page.getByTestId("commitment-timer-indicator");
  await expect(indicator).toBeVisible();
  await expect(page.getByTestId("app-shell-commitment-timer")).toBeVisible();
  const countdown = page.getByTestId("today-commitment-countdown");
  await expect(countdown).toHaveText(/\d{2}:\d{2}:\d{2}/);
  const firstCountdown = await countdown.innerText();
  await expect
    .poll(() => countdown.innerText(), { timeout: 5_000 })
    .not.toBe(firstCountdown);

  // The Locked card reflects its state; locking another idea is disabled while
  // browsing and Swipe Navigation still work.
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "locked",
  );
  await expect(page.getByTestId("lock-hold-button")).toBeDisabled();
  await expect(page.getByTestId("lock-disabled-state")).toBeVisible();
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();

  const positionBefore = await position.innerText();
  const nextResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("deck-next").click();
  await nextResponse;
  await expect(position).not.toHaveText(positionBefore);
  const positionAfterNext = await position.innerText();
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );
  await expect(page.getByTestId("lock-hold-button")).toBeDisabled();

  // Holding another available idea does not Lock it for the rest of the day.
  const nextBox = await page.getByTestId("idea-card").boundingBox();
  expect(nextBox).not.toBeNull();
  if (nextBox) {
    await page.mouse.move(
      nextBox.x + nextBox.width / 2,
      nextBox.y + nextBox.height / 2,
    );
    await page.mouse.down();
    await page.waitForTimeout(1_150);
    await page.mouse.up();
  }
  await expect(dialog).toBeHidden();
  await expect(workspace).toHaveAttribute("data-commitment-id", commitmentId!);
  await expect(workspace).toHaveAttribute("data-can-lock", "false");
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );

  // Reloading keeps the concrete Commitment and both persistent timers.
  await page.reload();
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-id",
    commitmentId!,
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-can-lock",
    "false",
  );
  await expect(page.getByTestId("commitment-timer-indicator")).toBeVisible();
  await expect(page.getByTestId("app-shell-commitment-timer")).toBeVisible();
  await expect(page.getByTestId("lock-disabled-banner")).toBeVisible();
  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(page.getByTestId("deck-position")).toHaveText(
    positionAfterNext,
  );
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );
});
