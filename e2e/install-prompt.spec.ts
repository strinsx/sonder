import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test.afterEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test("soft install prompt appears after onboarding, can be dismissed, and never blocks Today", async ({
  page,
}) => {
  await page.goto("/sign-in");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /continue with google/i }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^continue$/i }).click();
  await expect(
    page.getByRole("heading", { name: /what do you do/i }),
  ).toBeVisible();

  const answers: Record<string, string> = {
    q1: "I help solo creators publish consistently without burning out.",
    q2: "Independent creators who want a calmer publishing routine.",
    q3: "Practical ideas and repeatable weekly systems they can use right away.",
    q4: "I have built content routines for my own studio for six years.",
  };
  for (const [id, value] of Object.entries(answers)) {
    await page.locator(`#onboarding-${id}`).fill(value);
    await page.getByRole("button", { name: /^continue$/i }).click();
  }

  await page.getByRole("button", { name: "Instagram", exact: true }).click();
  await page.getByRole("button", { name: /building an audience/i }).click();
  await page.getByRole("button", { name: /save & continue/i }).click();

  const approve = page.getByRole("button", {
    name: /approve \d+ content directions/i,
  });
  await expect(approve).toBeEnabled({ timeout: 30_000 });
  await approve.click();

  const confirmQuota = page.getByRole("button", {
    name: /confirm weekly quota/i,
  });
  await expect(confirmQuota).toBeEnabled({ timeout: 30_000 });
  await confirmQuota.click();

  await expect(page).toHaveURL(/\/today/);

  const prompt = page.getByTestId("soft-install-prompt");
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("heading")).toHaveText(
    /add sonder to your home screen/i,
  );
  await expect(page.getByTestId("install-prompt-dismiss")).toBeVisible();

  // Soft prompt does not block the workspace or request notification permission.
  const startButton = page.getByTestId("today-start");
  await expect(startButton).toBeEnabled();
  await startButton.click();
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 30_000,
  });
  await expect(prompt).toBeVisible();
  expect(
    await page.evaluate(() => {
      if (typeof Notification === "undefined") return "default";
      return Notification.permission;
    }),
  ).not.toBe("granted");

  await page.getByTestId("install-prompt-dismiss").click();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByTestId("today-deck")).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.localStorage.getItem("sonder:install-prompt-dismissed"),
    ),
  ).toBe("true");

  // Reloading does not auto-show the dismissed prompt again.
  await page.reload();
  await expect(page.getByTestId("today-workspace")).toBeVisible();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByTestId("today-deck")).toBeVisible();

  // Manifest, icons, and service worker are served and the worker registers.
  const manifestResponse = await page.request.get("/manifest.webmanifest");
  expect(manifestResponse.ok()).toBe(true);
  const manifest = (await manifestResponse.json()) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    icons: Array<{ src: string; sizes: string; purpose?: string }>;
  };
  expect(manifest.name).toBe("Sonder");
  expect(manifest.short_name).toBe("Sonder");
  expect(manifest.start_url).toBe("/today");
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192" }),
      expect.objectContaining({ sizes: "512x512" }),
    ]),
  );
  for (const icon of manifest.icons) {
    const iconResponse = await page.request.get(icon.src);
    expect(iconResponse.ok(), `${icon.src} should be served`).toBe(true);
    expect(iconResponse.headers()["content-type"]).toContain("image/png");
  }

  const linkHref = await page
    .locator('link[rel="manifest"]')
    .getAttribute("href");
  expect(linkHref).toBe("/manifest.webmanifest");

  const appleIconLink = page.locator('link[rel="apple-touch-icon"]');
  await expect(appleIconLink).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );
  const appleIconResponse = await page.request.get(
    "/icons/apple-touch-icon.png",
  );
  expect(appleIconResponse.ok()).toBe(true);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#c96b43",
  );
  await expect(
    page.locator('meta[name="mobile-web-app-capable"]'),
  ).toHaveAttribute("content", "yes");

  const swResponse = await page.request.get("/sw.js");
  expect(swResponse.ok()).toBe(true);
  expect(swResponse.headers()["content-type"]).toContain("javascript");
  const swSource = await swResponse.text();
  expect(swSource).toContain("install");
  expect(swSource).toContain("activate");
  expect(swSource).toContain("fetch");

  const registration = await page.evaluate(async () => {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("service worker timeout")), 15_000),
    );
    const ready = await Promise.race([navigator.serviceWorker.ready, timeout]);
    return {
      scope: ready.scope,
      active: Boolean(ready.active),
    };
  });
  expect(registration.scope).toContain("/");
  expect(registration.active).toBe(true);
});
