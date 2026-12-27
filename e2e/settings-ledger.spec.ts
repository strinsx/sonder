import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "UTC" });

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

test.afterEach(async ({ request }) => {
  const reset = await request.post("/api/local/reset");
  expect(reset.ok()).toBe(true);
});

const ANSWERS: Array<[string, string, string]> = [
  [
    "q1",
    "What do you do, and what do you want to be known for?",
    "I help solo creators publish consistently without burning out.",
  ],
  [
    "q2",
    "Who is the audience you want to reach?",
    "Independent creators who want a calmer publishing routine.",
  ],
  [
    "q3",
    "What value can you bring to this audience?",
    "Practical ideas and repeatable weekly systems they can use right away.",
  ],
  [
    "q4",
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

  for (const [, question, answer] of ANSWERS) {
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

async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(page.getByTestId("settings-ledger")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your Sonder setup." }),
  ).toBeVisible();
}

async function installMockPushApis(
  page: Page,
  options: {
    permission?: NotificationPermission;
    unsupported?: boolean;
  } = {},
) {
  const permission = options.permission ?? "default";
  const unsupported = options.unsupported ?? false;
  await page.addInitScript(
    ({ endpoint, keys, initialPermission, isUnsupported }) => {
      const storageKey = "sonder:e2e-settings-push-subscription";
      const win = window as typeof window & {
        __notificationRequestCount?: number;
        __pushSubscribeOptions?: {
          userVisibleOnly?: boolean;
          applicationServerKeyLength?: number;
        };
      };
      win.__notificationRequestCount = 0;

      if (isUnsupported) {
        Object.defineProperty(window, "PushManager", {
          configurable: true,
          value: undefined,
        });
        Object.defineProperty(window, "Notification", {
          configurable: true,
          value: undefined,
        });
        return;
      }

      const permissionStorageKey = "sonder:e2e-settings-notification-permission";
      let currentPermission = initialPermission;
      try {
        const savedPermission = window.localStorage.getItem(
          permissionStorageKey,
        );
        if (savedPermission === "granted" || savedPermission === "denied") {
          currentPermission = savedPermission;
        }
      } catch {
        // Ignore storage failures in the test shim.
      }
      class MockNotification {
        static get permission() {
          return currentPermission;
        }
        static requestPermission = async () => {
          win.__notificationRequestCount =
            (win.__notificationRequestCount ?? 0) + 1;
          currentPermission = "granted";
          try {
            window.localStorage.setItem(
              permissionStorageKey,
              currentPermission,
            );
          } catch {
            // Ignore storage failures in the test shim.
          }
          return currentPermission;
        };
      }
      Object.defineProperty(window, "Notification", {
        configurable: true,
        value: MockNotification,
      });

      let stored: {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      } | null = null;
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) stored = JSON.parse(raw);
      } catch {
        stored = null;
      }

      function wrapSubscription(json: {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      }) {
        return {
          endpoint: json.endpoint,
          toJSON: () => ({
            endpoint: json.endpoint,
            keys: { ...json.keys },
          }),
          unsubscribe: async () => {
            stored = null;
            try {
              window.localStorage.removeItem(storageKey);
            } catch {
              // Ignore storage cleanup failures in the test shim.
            }
            return true;
          },
        };
      }

      const pushManager = {
        async getSubscription() {
          return stored ? wrapSubscription(stored) : null;
        },
        async subscribe(subscriptionOptions: {
          userVisibleOnly?: boolean;
          applicationServerKey?: BufferSource | null;
        }) {
          win.__pushSubscribeOptions = {
            userVisibleOnly: subscriptionOptions.userVisibleOnly,
            applicationServerKeyLength:
              subscriptionOptions.applicationServerKey &&
              "byteLength" in subscriptionOptions.applicationServerKey
                ? subscriptionOptions.applicationServerKey.byteLength
                : subscriptionOptions.applicationServerKey
                  ? Array.from(
                      subscriptionOptions.applicationServerKey as Uint8Array,
                    ).length
                  : 0,
          };
          stored = {
            endpoint,
            keys: { p256dh: keys.p256dh, auth: keys.auth },
          };
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(stored));
          } catch {
            // Ignore storage failures in the test shim.
          }
          return wrapSubscription(stored);
        },
      };

      Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", {
        configurable: true,
        get: () => pushManager,
      });
    },
    {
      endpoint: "https://fcm.googleapis.com/fcm/send/settings-ledger-device",
      keys: { p256dh: "BFhZWltcXV5fYGFiY2RlZmdoaWprbG1ub3BxcnN0dXZ3eHl6e3x9fn-AgYKDhIWGh4iJiouMjY6PkJGSk5SVlpc", auth: "V1hZWltcXV5fYGFiY2RlZg" },
      initialPermission: permission,
      isUnsupported: unsupported,
    },
  );
}

test("renders the numbered Settings ledger with real values and confirms every language and quota change", async ({
  page,
}) => {
  await completeOnboarding(page);
  await openSettings(page);

  // The five numbered sections appear in the exact ledger order with real
  // headings, descriptions, and live values.
  const sections = page.getByTestId("settings-section");
  await expect(sections).toHaveCount(5);
  expect(
    await sections.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-section-number")),
    ),
  ).toEqual(["01", "02", "03", "04", "05"]);
  expect(
    await sections.evaluateAll((nodes) =>
      nodes.map((node) => node.querySelector("h2")?.textContent?.trim()),
    ),
  ).toEqual([
    "The lanes every Deck is built from.",
    "Which language should Sonder write in?",
    "How many pieces will you publish each week?",
    "Stay gentle, not naggy.",
    "Signed in and portable.",
  ]);

  const directionsSection = page.locator(
    '[data-testid="settings-section"][data-section-number="01"]',
  );
  const activeDirections = directionsSection.getByTestId(
    "settings-active-direction",
  );
  const activeCount = await activeDirections.count();
  expect(activeCount).toBeGreaterThanOrEqual(3);
  expect(activeCount).toBeLessThanOrEqual(5);
  await expect(directionsSection.getByTestId("settings-section-value")).toHaveText(
    `${activeCount} active`,
  );
  for (let index = 0; index < activeCount; index += 1) {
    const item = activeDirections.nth(index);
    await expect(item.locator("p").nth(0)).not.toBeEmpty();
    await expect(item.locator("p").nth(1)).not.toBeEmpty();
  }
  const directionsBefore = await activeDirections.allInnerTexts();

  // Refresh asks for confirmation before reopening the pre-filled questions.
  await page.getByTestId("refresh-directions-trigger").click();
  let dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Refresh Content Directions?" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(activeDirections).toHaveCount(activeCount);
  expect(await activeDirections.allInnerTexts()).toEqual(directionsBefore);

  await page.getByTestId("refresh-directions-trigger").click();
  dialog = page.getByRole("dialog");
  await dialog.getByTestId("refresh-confirm").click();
  await expect(dialog.getByTestId("refresh-questions")).toBeVisible();
  for (const [id, question, answer] of ANSWERS) {
    await expect(dialog.locator(`#refresh-${id}`)).toHaveValue(answer);
    await expect(dialog.getByLabel(question)).toHaveValue(answer);
  }
  await expect(
    dialog.getByRole("button", { name: "Instagram", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // Reloading confirms neither cancelled refresh changed persisted state.
  await page.reload();
  await expect(page.getByTestId("settings-ledger")).toBeVisible();
  expect(
    await page.getByTestId("settings-active-direction").allInnerTexts(),
  ).toEqual(directionsBefore);

  // Language: persisted preference, effective writing language card, and a
  // confirmation for every change.
  const languageSection = page.locator(
    '[data-testid="settings-section"][data-section-number="02"]',
  );
  await expect(
    languageSection.getByTestId("settings-section-value"),
  ).toHaveText("Match my answers · English");
  await expect(
    languageSection.getByTestId("settings-effective-language"),
  ).toHaveText("English");
  const languageSelect = languageSection.locator("#settings-language");
  await expect(languageSelect).toHaveValue("match_answers");
  await expect(
    languageSelect.locator("option", { hasText: "Match my answers" }),
  ).toHaveCount(1);

  await languageSelect.selectOption("Spanish");
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: "Change writing language to Spanish?",
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(languageSelect).toHaveValue("match_answers");
  await expect(
    languageSection.getByTestId("settings-effective-language"),
  ).toHaveText("English");

  await page.reload();
  await expect(page.locator("#settings-language")).toHaveValue(
    "match_answers",
  );
  await expect(
    page.getByTestId("settings-effective-language"),
  ).toHaveText("English");

  await page.locator("#settings-language").selectOption("Spanish");
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Use Spanish" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "All changes saved" })
      .last(),
  ).toBeVisible();
  await expect(
    page.getByTestId("settings-effective-language"),
  ).toHaveText("Spanish");
  await page.reload();
  await expect(
    page
      .locator(
        '[data-testid="settings-section"][data-section-number="02"] [data-testid="settings-section-value"]',
      ),
  ).toHaveText("Spanish");
  await expect(
    page.getByTestId("settings-effective-language"),
  ).toHaveText("Spanish");

  // Weekly Quota: 1-7 selector, live Published count context, cancel leaves
  // both UI and server untouched, confirm persists.
  const quotaSection = page.locator(
    '[data-testid="settings-section"][data-section-number="03"]',
  );
  const quotaButtons = quotaSection.locator(
    '[role="group"] button[aria-pressed]',
  );
  await expect(quotaButtons).toHaveCount(7);
  await expect(
    quotaSection.getByText("This week · Mon–Sun"),
  ).toBeVisible();
  await expect(
    quotaSection.getByTestId("weekly-quota-published-count"),
  ).toHaveText("0");
  await expect(
    quotaSection.getByTestId("weekly-quota-week-range"),
  ).toContainText("Mon");

  const initialQuota = Number(
    await quotaSection
      .locator('[role="group"] button[aria-pressed="true"]')
      .innerText(),
  );
  expect(initialQuota).toBeGreaterThanOrEqual(1);
  expect(initialQuota).toBeLessThanOrEqual(7);
  const targetQuota = initialQuota === 5 ? 2 : 5;
  const targetLabel = `${targetQuota} pieces per week`;

  await quotaSection.getByRole("button", { name: targetLabel }).click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: `Change Weekly Quota to ${targetLabel}?`,
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(
    await quotaSection
      .locator('[role="group"] button[aria-pressed="true"]')
      .innerText(),
  ).toBe(String(initialQuota));

  await page.reload();
  expect(
    await page
      .locator(
        '[data-testid="settings-section"][data-section-number="03"] [role="group"] button[aria-pressed="true"]',
      )
      .innerText(),
  ).toBe(String(initialQuota));

  const reloadedQuotaSection = page.locator(
    '[data-testid="settings-section"][data-section-number="03"]',
  );
  await reloadedQuotaSection
    .getByRole("button", { name: targetLabel })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: `Set quota to ${targetQuota}` }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Weekly Quota is now" })
      .last(),
  ).toBeVisible();
  await expect(
    reloadedQuotaSection.getByTestId("settings-section-value"),
  ).toHaveText(`${targetQuota} / week`);

  await page.reload();
  await expect(
    page
      .locator(
        '[data-testid="settings-section"][data-section-number="03"] [data-testid="settings-section-value"]',
      ),
  ).toHaveText(`${targetQuota} / week`);
  expect(
    await page
      .locator(
        '[data-testid="settings-section"][data-section-number="03"] [role="group"] button[aria-pressed="true"]',
      )
      .innerText(),
  ).toBe(String(targetQuota));
  await expect(
    page.getByTestId("weekly-quota-published-count"),
  ).toHaveText("0");
});

test("confirms reminders and install flows and protects logout with a destructive dialog", async ({
  page,
}) => {
  await installMockPushApis(page, { permission: "default" });
  await completeOnboarding(page);
  await openSettings(page);

  // Install shows real guidance when the browser has not offered a prompt.
  const installSection = page.getByTestId("settings-install-app");
  await expect(installSection).toHaveAttribute(
    "data-install-state",
    "guidance",
  );
  await expect(page.getByTestId("settings-install-guidance")).toBeVisible();
  await expect(page.getByTestId("settings-install-guidance")).toContainText(
    "browser menu",
  );

  await page.evaluate(() => {
    const win = window as typeof window & { __installPromptCalls?: number };
    win.__installPromptCalls = 0;
    const event = new Event("beforeinstallprompt", {
      cancelable: true,
    }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted"; platform: string }>;
    };
    event.prompt = async () => {
      win.__installPromptCalls = (win.__installPromptCalls ?? 0) + 1;
    };
    event.userChoice = Promise.resolve({
      outcome: "accepted",
      platform: "web",
    });
    window.dispatchEvent(event);
  });
  await expect(installSection).toHaveAttribute(
    "data-install-state",
    "available",
  );
  await page.getByTestId("settings-install-app-button").click();
  let dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: "Install Sonder on this device?",
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __installPromptCalls?: number })
          .__installPromptCalls,
    ),
  ).toBe(0);

  await page.getByTestId("settings-install-app-button").click();
  dialog = page.getByRole("dialog");
  await dialog.getByTestId("settings-install-confirm").click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "All changes saved" })
      .last(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __installPromptCalls?: number })
          .__installPromptCalls,
    ),
  ).toBe(1);
  await expect(page.getByTestId("settings-installed-badge")).toBeVisible();
  await expect(installSection).toHaveAttribute(
    "data-install-state",
    "installed",
  );

  // Reminders switch: cancel does not request permission; confirm persists.
  const pushSection = page.getByTestId("settings-push-reminders");
  await expect(pushSection).toHaveAttribute("data-push-state", "disabled");
  await page.getByTestId("push-enable").click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: "Turn Commitment reminders on?",
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(pushSection).toHaveAttribute("data-push-state", "disabled");
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __notificationRequestCount?: number })
          .__notificationRequestCount,
    ),
  ).toBe(0);

  await page.getByTestId("push-enable").click();
  dialog = page.getByRole("dialog");
  await dialog.getByTestId("push-confirm-enable").click();
  await expect(dialog).toBeHidden();
  await expect(pushSection).toHaveAttribute("data-push-state", "enabled");
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "All changes saved" })
      .last(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __notificationRequestCount?: number })
          .__notificationRequestCount,
    ),
  ).toBe(1);

  await page.reload();
  await expect(
    page.getByTestId("settings-push-reminders"),
  ).toHaveAttribute("data-push-state", "enabled");
  await page.getByTestId("push-disable").click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: "Turn off Push Reminders on this device?",
    }),
  ).toBeVisible();
  await dialog.getByTestId("push-confirm-disable").click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByTestId("settings-push-reminders"),
  ).toHaveAttribute("data-push-state", "disabled");
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "All changes saved" })
      .last(),
  ).toBeVisible();

  // Account: Google logo mark with accessible label, signed-in Creator, and
  // destructive logout confirmation.
  const accountSection = page.locator(
    '[data-testid="settings-section"][data-section-number="05"]',
  );
  await expect(accountSection).toContainText(
    "Your brief, Weekly Quota, and Content Journal belong to this Google account.",
  );
  const accountValue = accountSection.getByTestId("settings-section-value");
  await expect(accountValue.locator("svg")).toHaveCount(1);
  await expect(accountValue.locator(".sr-only")).toHaveText("Google");
  await expect(page.getByTestId("settings-account")).toContainText(
    "Local Creator",
  );
  await expect(page.getByTestId("settings-account")).toContainText(
    "creator@sonder.local",
  );

  // The account menu shares the same destructive logout confirmation.
  await page
    .getByRole("button", { name: "Account menu for Local Creator" })
    .click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Log out of Sonder?" }),
  ).toBeVisible();
  await expect(dialog.getByTestId("settings-logout-confirm")).toHaveAttribute(
    "data-variant",
    "destructive",
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/settings$/);

  await page.getByTestId("settings-logout").click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Log out of Sonder?" }),
  ).toBeVisible();
  await expect(dialog.getByTestId("settings-logout-confirm")).toHaveAttribute(
    "data-variant",
    "destructive",
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/settings$/);

  await page.getByTestId("settings-logout").click();
  dialog = page.getByRole("dialog");
  await dialog.getByTestId("settings-logout-confirm").click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("shows denied and unsupported push permission states without blocking Sonder", async ({
  page,
  browser,
  request,
}) => {
  await installMockPushApis(page, { permission: "denied" });
  await completeOnboarding(page);
  await openSettings(page);

  const deniedSection = page.getByTestId("settings-push-reminders");
  await expect(deniedSection).toHaveAttribute("data-push-state", "denied");
  await expect(deniedSection).toContainText("Notifications are blocked");
  await expect(page.getByTestId("push-enable")).toBeDisabled();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __notificationRequestCount?: number })
          .__notificationRequestCount,
    ),
  ).toBe(0);
  await page.goto("/today");
  await expect(page.getByTestId("today-workspace")).toBeVisible();

  expect((await request.post("/api/local/reset")).ok()).toBe(true);
  const context = await browser.newContext();
  const unsupportedPage = await context.newPage();
  try {
    await installMockPushApis(unsupportedPage, { unsupported: true });
    await completeOnboarding(unsupportedPage);
    await openSettings(unsupportedPage);
    const unsupportedSection = unsupportedPage.getByTestId(
      "settings-push-reminders",
    );
    await expect(unsupportedSection).toHaveAttribute(
      "data-push-state",
      "unsupported",
    );
    await expect(unsupportedSection).toContainText(
      "Push reminders aren't supported here",
    );
    await expect(unsupportedPage.getByTestId("push-enable")).toBeDisabled();
    await unsupportedPage.goto("/today");
    await expect(
      unsupportedPage.getByTestId("today-workspace"),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
