import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { buildDeterministicEmbedding, ideaEmbeddingText } from "../lib/sonder/embeddings";

type LocalIdeaCard = {
  id: string;
  deckId: string;
  hook: string;
  angle: string;
  state: string;
  isFresh: boolean;
  embedding: number[] | null;
  position: number;
};

type LocalState = {
  cards: LocalIdeaCard[];
};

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

async function getLocalState(request: APIRequestContext): Promise<LocalState> {
  const response = await request.get("/api/local/state");
  expect(response.ok()).toBe(true);
  return (await response.json()) as LocalState;
}

function expectPersistedEmbedding(card: LocalIdeaCard) {
  expect(Array.isArray(card.embedding)).toBe(true);
  expect(card.embedding).toHaveLength(768);
  expect(card.embedding!.every((value) => Number.isFinite(value))).toBe(true);
  expect(card.embedding).toEqual(
    buildDeterministicEmbedding(ideaEmbeddingText(card)),
  );
}

test("a near-duplicate fresh Reject replacement regenerates and every persisted idea stores a deterministic local embedding", async ({
  page,
  request,
}) => {
  await startDeck(page);
  await lockFirstCard(page);
  await rejectCachedDirectionCards(page);

  const stateBefore = await getLocalState(request);
  const rejected = stateBefore.cards.find((card) => card.state === "rejected");
  expect(rejected).toBeTruthy();
  if (!rejected) return;

  const seam = await request.post("/api/local/generation", {
    data: {
      duplicateNextReplacement: {
        hook: rejected.hook,
        angle: rejected.angle,
      },
    },
  });
  expect(seam.ok()).toBe(true);

  const currentHook = await page.getByTestId("commitment-hook").innerText();
  await rejectAndWaitForResponse(page);
  const workspace = page.getByTestId("today-workspace");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "1");
  await expect(page.getByTestId("commitment-hook")).not.toHaveText(currentHook);
  await expect(page.getByTestId("commitment-hook")).not.toHaveText(
    rejected.hook,
  );

  const stateAfter = await getLocalState(request);
  const freshReplacement = stateAfter.cards.find(
    (card) => card.isFresh && card.state === "locked",
  );
  expect(freshReplacement).toBeTruthy();
  expect(freshReplacement!.hook).not.toBe(rejected.hook);
  expect(freshReplacement!.hook).not.toBe(currentHook);
  for (const card of stateAfter.cards) {
    expectPersistedEmbedding(card);
  }
});

test("Rejected and Published ideas never resurface in future Decks while a passed-only idea stays eligible", async ({
  page,
  request,
}) => {
  await startDeck(page);

  // View the second Content Idea with Swipe Navigation so it is passed-only:
  // never locked, published, or rejected.
  const position = page.getByTestId("deck-position");
  const nextResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("deck-next").click();
  await nextResponse;
  await expect(position).toHaveText("2 of 20");
  const passedHook = await page.getByTestId("idea-card-hook").innerText();
  const passedAngle = await page.getByTestId("idea-card-angle").innerText();

  const prevResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/today",
  );
  await page.getByTestId("deck-prev").click();
  await prevResponse;
  await expect(position).toHaveText("1 of 20");

  const workspace = page.getByTestId("today-workspace");
  await lockFirstCard(page);
  await rejectAndWaitForResponse(page);
  await expect(workspace).toHaveAttribute("data-rejection-count", "1");
  await expect(workspace).toHaveAttribute("data-fresh-rejections-used", "0");

  const dayOneState = await getLocalState(request);
  const dayOneDeckId = dayOneState.cards[0]?.deckId;
  expect(dayOneDeckId).toBeTruthy();
  const rejected = dayOneState.cards.find((card) => card.state === "rejected");
  const published = dayOneState.cards.find((card) => card.state === "locked");
  const passed = dayOneState.cards.find(
    (card) =>
      card.state === "available" &&
      card.hook === passedHook.trim() &&
      card.angle === passedAngle.trim(),
  );
  expect(rejected).toBeTruthy();
  expect(published).toBeTruthy();
  expect(passed).toBeTruthy();

  // Publish the cached replacement to close day one with both Published and
  // Rejected history.
  await page.getByTestId("publish-commitment-button").click();
  await expect(page.getByTestId("commitment-dialog")).toBeHidden();
  await expect(workspace).toHaveAttribute("data-day-outcome", "published");

  const clock = await request.post("/api/local/clock", {
    data: { advanceDays: 1 },
  });
  expect(clock.ok()).toBe(true);

  // Force tomorrow's first generated Deck candidate to be a near-duplicate of
  // the Rejected idea. The embedding guard must regenerate and never persist it.
  const seam = await request.post("/api/local/generation", {
    data: {
      duplicateNextDeckCard: {
        hook: rejected!.hook,
        angle: rejected!.angle,
      },
    },
  });
  expect(seam.ok()).toBe(true);

  await page.goto("/today");
  const start = page.getByTestId("today-start");
  await expect(start).toBeVisible({ timeout: 20_000 });
  await start.click();
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 20_000,
  });
  await expect(position).toHaveText("1 of 20");
  await expect(page.getByTestId("idea-card-hook")).not.toHaveText(
    rejected!.hook,
  );

  const dayTwoState = await getLocalState(request);
  const dayTwoCards = dayTwoState.cards
    .filter((card) => card.deckId !== dayOneDeckId)
    .sort((a, b) => a.position - b.position);
  expect(dayTwoCards).toHaveLength(20);
  for (const card of dayTwoCards) {
    expectPersistedEmbedding(card);
    expect(card.hook).not.toBe(rejected!.hook);
    expect(card.hook).not.toBe(published!.hook);
  }
  expect(
    dayTwoCards.some(
      (card) =>
        card.hook === passed!.hook && card.angle === passed!.angle,
    ),
  ).toBe(true);
});
