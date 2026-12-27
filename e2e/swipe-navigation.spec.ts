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

  // Language step.
  await expect(
    page.getByRole("heading", {
      name: "What language should Sonder write in?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // Five Onboarding Questions.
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
    await expect(page.getByRole("heading", { name: question })).toBeVisible();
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

  // Review and approve the proposed Content Directions.
  await expect(
    page.getByRole("heading", { name: "Review your Content Directions." }),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: /Approve \d+ Content Directions/ })
    .click();

  // Weekly Quota step, wait for the suggestion to prefill before confirming.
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

async function swipeCard(page: Page, direction: "left" | "right") {
  const card = page.getByTestId("idea-card");
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  const delta = direction === "left" ? -180 : 180;

  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + delta, startY, { steps: 12 });
  await page.mouse.up();

  const response = await responsePromise;
  expect(response.ok()).toBe(true);
}

test("swipe navigation moves between cards, records no judgment, and resumes at the last-viewed card", async ({
  page,
}) => {
  await completeOnboarding(page);

  await expect(page.getByTestId("today-start-state")).toBeVisible();
  await expect(page.getByTestId("today-start-state")).toContainText(
    "up to 20 Content Ideas",
  );
  await page.getByTestId("today-start").click();
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 20_000,
  });

  const position = page.getByTestId("deck-position");
  const hook = page.getByTestId("idea-card-hook");
  await expect(position).toHaveText("1 of 20");
  await expect(page.getByTestId("idea-card-direction")).toBeVisible();
  await expect(page.getByTestId("idea-card-angle")).toBeVisible();
  await expect(page.getByTestId("idea-card-format")).toBeVisible();
  await expect(page.getByTestId("idea-card-platform")).toBeVisible();
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );

  const firstHook = await hook.innerText();

  // Left swipe advances to the next Content Idea.
  await swipeCard(page, "left");
  await expect(position).toHaveText("2 of 20");
  await expect(hook).not.toHaveText(firstHook);
  const secondHook = await hook.innerText();

  // Another left swipe advances again.
  await swipeCard(page, "left");
  await expect(position).toHaveText("3 of 20");
  await expect(hook).not.toHaveText(secondHook);

  // Right swipe returns to the previous Content Idea.
  await swipeCard(page, "right");
  await expect(position).toHaveText("2 of 20");
  await expect(hook).toHaveText(secondHook);

  // Swipe Navigation is not a judgment: no Commitment, day outcome, or card
  // state change is recorded.
  const workspace = page.getByTestId("today-workspace");
  await expect(workspace).toHaveAttribute("data-commitment-id", "");
  await expect(workspace).toHaveAttribute("data-day-outcome", "");
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );

  // Reopening the app resumes today's Deck at the last-viewed card.
  await page.reload();
  await expect(page.getByTestId("today-deck")).toBeVisible();
  await expect(page.getByTestId("deck-position")).toHaveText("2 of 20");
  await expect(page.getByTestId("idea-card-hook")).toHaveText(secondHook);
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-id",
    "",
  );
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-day-outcome",
    "",
  );

  // The full cached Deck is still present and the browsed cards remain
  // available rather than being rejected or removed.
  await expect(page.getByText("20 ideas")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next Content Idea (swipe left)" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Previous Content Idea (swipe right)" }),
  ).toBeEnabled();

  // Keyboard ArrowLeft advances and ArrowRight returns, matching swipes.
  const arrowLeftResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.keyboard.press("ArrowLeft");
  await arrowLeftResponse;
  await expect(page.getByTestId("deck-position")).toHaveText("3 of 20");

  const arrowRightResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.keyboard.press("ArrowRight");
  await arrowRightResponse;
  await expect(page.getByTestId("deck-position")).toHaveText("2 of 20");

  // Accessible Next button advances with the same persistence guarantees.
  const nextButtonResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("deck-next").click();
  await nextButtonResponse;
  await expect(page.getByTestId("deck-position")).toHaveText("3 of 20");
  await expect(page.getByTestId("idea-card")).toHaveAttribute(
    "data-card-state",
    "available",
  );
});
