import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test.afterEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test("onboarding saves language and answers as drafts and resumes after reload before Q5", async ({
  page,
}) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  await expect(
    page.getByRole("heading", {
      name: "What language should Sonder write in?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Spanish", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  const q1Prompt = "What do you do, and what do you want to be known for?";
  const q1Answer =
    "I help solo creators publish consistently without burning out.";
  await expect(
    page.getByRole("heading", { name: q1Prompt }),
  ).toBeVisible();
  await page.getByLabel(q1Prompt).fill(q1Answer);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("heading", {
      name: "Who is the audience you want to reach?",
    }),
  ).toBeVisible();

  // Reloading before Q5 resumes at the next unanswered question with earlier
  // draft answers and language restored from persisted profile data.
  await page.reload();
  await expect(
    page.getByRole("heading", {
      name: "Who is the audience you want to reach?",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(
    page.getByRole("heading", { name: q1Prompt }),
  ).toBeVisible();
  await expect(page.getByLabel(q1Prompt)).toHaveValue(q1Answer);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(
    page.getByRole("heading", {
      name: "What language should Sonder write in?",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Spanish", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
