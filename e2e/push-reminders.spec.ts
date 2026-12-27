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

const PUSH_ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-device";
const PUSH_ENDPOINT_TWO = "https://fcm.googleapis.com/fcm/send/e2e-device-two";
const PUSH_KEYS = {
  p256dh: "BFFSU1RVVldYWVpbXF1eX2BhYmNkZWZnaGlqa2xtbm9wcXJzdHV2d3h5ent8fX5_gIGCg4SFhoeIiYqLjI2Oj5A",
  auth: "UFFSU1RVVldYWVpbXF1eXw",
};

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

async function lockFirstCard(page: Page) {
  await expect(page.getByTestId("today-workspace")).toBeVisible();
  const start = page.getByTestId("today-start");
  if (await start.isVisible().catch(() => false)) {
    await start.click();
  }
  await expect(page.getByTestId("today-deck")).toBeVisible({
    timeout: 20_000,
  });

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

async function installMockPushApis(
  page: Page,
  options: {
    permission?: NotificationPermission;
    grantedOnRequest?: boolean;
    unsupported?: boolean;
    endpoint?: string;
  } = {},
) {
  const permission = options.permission ?? "default";
  const grantedOnRequest = options.grantedOnRequest ?? true;
  const endpoint = options.endpoint ?? PUSH_ENDPOINT;
  await page.addInitScript(
    ({ endpoint, keys, initialPermission, grantOnRequest, unsupported }) => {
      const storageKey = "sonder:e2e-push-subscription";
      const win = window as typeof window & {
        __notificationRequestCount?: number;
        __pushSubscribeOptions?: {
          userVisibleOnly?: boolean;
          applicationServerKeyLength?: number;
        };
      };
      win.__notificationRequestCount = 0;

      if (unsupported) {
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

      const permissionStorageKey = "sonder:e2e-notification-permission";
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
          currentPermission = grantOnRequest ? "granted" : "denied";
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
      endpoint,
      keys: PUSH_KEYS,
      initialPermission: permission,
      grantOnRequest: grantedOnRequest,
      unsupported: options.unsupported ?? false,
    },
  );
}

test("Settings explains unsupported browsers without blocking Sonder", async ({
  page,
}) => {
  await installMockPushApis(page, { unsupported: true });
  await completeOnboarding(page);

  await page.goto("/settings");
  const section = page.getByTestId("settings-push-reminders");
  await expect(section).toHaveAttribute("data-push-state", "unsupported");
  await expect(section).toContainText("Push reminders aren't supported here");
  await expect(section).toContainText(
    "Sonder still works without reminders",
  );
  await expect(page.getByTestId("push-enable")).toBeDisabled();

  // Settings still renders and the rest of the app stays usable.
  await page.goto("/today");
  await expect(page.getByTestId("today-workspace")).toBeVisible();
  await expect(page.getByTestId("today-start")).toBeEnabled();
});

test("Settings explains denied notification permission without blocking", async ({
  page,
}) => {
  await installMockPushApis(page, { permission: "denied" });
  await completeOnboarding(page);

  await page.goto("/settings");
  const section = page.getByTestId("settings-push-reminders");
  await expect(section).toHaveAttribute("data-push-state", "denied");
  await expect(section).toContainText("Notifications are blocked");
  await expect(page.getByTestId("push-enable")).toBeDisabled();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __notificationRequestCount?: number })
          .__notificationRequestCount ?? 0,
    ),
  ).toBe(0);

  await page.goto("/today");
  await expect(page.getByTestId("today-workspace")).toBeVisible();
});

test("Settings asks iPhone and iPad creators to install before enabling push", async ({
  browser,
  request,
}) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    hasTouch: true,
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await installMockPushApis(page, { permission: "default" });
  try {
    await completeOnboarding(page);
    await page.goto("/settings");
    const section = page.getByTestId("settings-push-reminders");
    await expect(section).toHaveAttribute(
      "data-push-state",
      "install-required",
    );
    await expect(section).toContainText(
      "Install Sonder to turn on reminders",
    );
    await expect(section).toContainText("Add to Home Screen");
    await expect(page.getByTestId("push-enable")).toBeDisabled();
    expect(
      await page.evaluate(
        () =>
          (window as typeof window & { __notificationRequestCount?: number })
            .__notificationRequestCount ?? 0,
      ),
    ).toBe(0);

    // Reminders stay unavailable in Safari, but Today keeps working.
    await page.goto("/today");
    await expect(page.getByTestId("today-workspace")).toBeVisible();
  } finally {
    await context.close();
  }
  expect((await request.get("/api/local/push")).ok()).toBe(true);
});

test("enables push reminders, records start and three-hour reminders, and cancels after resolution", async ({
  page,
  request,
}) => {
  const clock = await request.post("/api/local/clock", {
    data: { now: "2026-01-15T10:00:00.000Z" },
  });
  expect(clock.ok()).toBe(true);

  await installMockPushApis(page, {
    permission: "default",
    grantedOnRequest: true,
  });
  await completeOnboarding(page);
  await page.goto("/settings");

  const section = page.getByTestId("settings-push-reminders");
  await expect(section).toHaveAttribute("data-push-state", "disabled");
  await expect(section).toContainText("Get reminded when a Commitment starts");

  await page.getByTestId("push-enable").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Turn Commitment reminders on?",
  );
  await page.getByTestId("push-confirm-enable").click();
  await expect(section).toHaveAttribute("data-push-state", "enabled");
  await expect(section).toContainText("Push reminders are on for this device");
  await expect(page.getByTestId("push-account-summary")).toHaveText(
    "Reminders enabled on 1 device",
  );
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: "All changes saved" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & {
          __notificationRequestCount?: number;
          __pushSubscribeOptions?: {
            userVisibleOnly?: boolean;
            applicationServerKeyLength?: number;
          };
        }).__notificationRequestCount,
    ),
  ).toBe(1);
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & {
          __pushSubscribeOptions?: {
            userVisibleOnly?: boolean;
            applicationServerKeyLength?: number;
          };
        }).__pushSubscribeOptions,
    ),
  ).toMatchObject({
    userVisibleOnly: true,
    applicationServerKeyLength: 65,
  });

  const afterSubscribe = (await (await request.get("/api/local/push")).json()) as {
    subscriptions: Array<{
      endpoint: string;
      keys: { p256dh: string; auth: string };
    }>;
  };
  expect(afterSubscribe.subscriptions).toEqual([
    expect.objectContaining({
      endpoint: PUSH_ENDPOINT,
      keys: PUSH_KEYS,
    }),
  ]);

  // Reloading keeps the device subscribed server-side and in the UI.
  await page.reload();
  await expect(section).toHaveAttribute("data-push-state", "enabled");
  await expect(page.getByTestId("push-saved-count")).toContainText(
    "1 saved device",
  );

  // Locking a Commitment records the start reminder immediately.
  await page.goto("/today");
  await lockFirstCard(page);
  const commitmentId = await page
    .getByTestId("today-workspace")
    .getAttribute("data-commitment-id");
  expect(commitmentId).toBeTruthy();

  const afterLock = (await (await request.get("/api/local/push")).json()) as {
    sent: Array<{
      kind: string;
      commitmentId: string;
      endpoint: string;
      title: string;
      body: string;
      url: string;
    }>;
    reminders: Array<{
      commitmentId: string;
      kind: string;
      dueAt: string;
      status: string;
    }>;
  };
  const startReminders = afterLock.sent.filter(
    (item) => item.kind === "start",
  );
  expect(startReminders).toHaveLength(1);
  expect(startReminders[0]).toMatchObject({
    commitmentId,
    endpoint: PUSH_ENDPOINT,
    url: "/today",
  });
  expect(startReminders[0].title).toBeTruthy();
  expect(startReminders[0].body).toBeTruthy();

  const threeHour = afterLock.reminders.find(
    (item) =>
      item.commitmentId === commitmentId && item.kind === "three_hour",
  );
  expect(threeHour?.status).toBe("pending");
  expect(threeHour?.dueAt).toBe("2026-01-15T21:00:00.000Z");

  // The scheduled job sends the three-hour reminder once at its due time.
  const dueClock = await request.post("/api/local/clock", {
    data: { now: threeHour!.dueAt },
  });
  expect(dueClock.ok()).toBe(true);
  const firstRun = await request.post("/api/local/scheduled-jobs");
  expect(firstRun.ok()).toBe(true);
  const firstRunBody = (await firstRun.json()) as {
    reminders: { remindersSent: number };
  };
  expect(firstRunBody.reminders.remindersSent).toBeGreaterThanOrEqual(1);

  const afterDue = (await (await request.get("/api/local/push")).json()) as {
    sent: Array<{ kind: string; commitmentId: string }>;
  };
  expect(
    afterDue.sent.filter(
      (item) =>
        item.commitmentId === commitmentId && item.kind === "three_hour",
    ),
  ).toHaveLength(1);

  await request.post("/api/local/clock", {
    data: { now: "2026-01-15T21:05:00.000Z" },
  });
  await request.post("/api/local/scheduled-jobs");
  const afterRepeat = (await (await request.get("/api/local/push")).json()) as {
    sent: Array<{ kind: string; commitmentId: string }>;
  };
  expect(
    afterRepeat.sent.filter(
      (item) =>
        item.commitmentId === commitmentId && item.kind === "three_hour",
    ),
  ).toHaveLength(1);

  // Resolving cancels the pending reminder so no further notification is sent.
  await page.getByTestId("publish-commitment-button").click();
  await expect(page.getByTestId("today-workspace")).toHaveAttribute(
    "data-commitment-status",
    "published",
  );
  const afterPublish = (await (await request.get("/api/local/push")).json()) as {
    cancelled: Array<{ commitmentId: string; kind: string }>;
    reminders: Array<{
      commitmentId: string;
      kind: string;
      status: string;
    }>;
  };
  expect(
    afterPublish.cancelled.some(
      (item) =>
        item.commitmentId === commitmentId && item.kind === "three_hour",
    ),
  ).toBe(true);
  expect(
    afterPublish.reminders.find(
      (item) =>
        item.commitmentId === commitmentId && item.kind === "three_hour",
    )?.status,
  ).toBe("sent");

  await request.post("/api/local/clock", {
    data: { now: "2026-01-15T22:00:00.000Z" },
  });
  await request.post("/api/local/scheduled-jobs");
  const afterLateRun = (await (await request.get("/api/local/push")).json()) as {
    sent: Array<{ commitmentId: string }>;
  };
  expect(
    afterLateRun.sent.filter((item) => item.commitmentId === commitmentId),
  ).toHaveLength(2);
});

test("turning off push reminders removes the device subscription", async ({
  page,
  request,
}) => {
  await installMockPushApis(page, {
    permission: "default",
    grantedOnRequest: true,
  });
  await completeOnboarding(page);
  await page.goto("/settings");
  const section = page.getByTestId("settings-push-reminders");
  await expect(section).toHaveAttribute("data-push-state", "disabled");
  await page.getByTestId("push-enable").click();
  await page.getByTestId("push-confirm-enable").click();
  await expect(section).toHaveAttribute("data-push-state", "enabled");

  await page.getByTestId("push-disable").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Turn off Push Reminders on this device?",
  );
  await page.getByTestId("push-confirm-disable").click();
  await expect(dialog).toBeHidden();
  await expect(section).toHaveAttribute("data-push-state", "disabled");
  await expect(page.getByTestId("push-account-summary")).toHaveText(
    "Reminders off",
  );
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "All changes saved" })
      .last(),
  ).toBeVisible();

  const afterDisable = (await (await request.get("/api/local/push")).json()) as {
    subscriptions: unknown[];
  };
  expect(afterDisable.subscriptions).toEqual([]);
});

test("multi-device management removes only this device by default and confirms explicit remove-all", async ({
  browser,
  page,
  request,
}) => {
  await installMockPushApis(page, {
    permission: "default",
    grantedOnRequest: true,
  });
  await completeOnboarding(page);
  await page.goto("/settings");
  const section = page.getByTestId("settings-push-reminders");
  await page.getByTestId("push-enable").click();
  await page.getByTestId("push-confirm-enable").click();
  await expect(section).toHaveAttribute("data-push-state", "enabled");
  await expect(page.getByTestId("push-account-summary")).toHaveText(
    "Reminders enabled on 1 device",
  );

  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();
  try {
    await installMockPushApis(secondPage, {
      permission: "default",
      grantedOnRequest: true,
      endpoint: PUSH_ENDPOINT_TWO,
    });
    await secondPage.goto("/sign-in");
    await secondPage
      .getByRole("button", { name: "Continue with Google" })
      .click();
    await expect(secondPage).toHaveURL(/\/today$/);
    await secondPage.goto("/settings");
    const secondSection = secondPage.getByTestId("settings-push-reminders");
    await secondPage.getByTestId("push-enable").click();
    await secondPage.getByTestId("push-confirm-enable").click();
    await expect(secondSection).toHaveAttribute("data-push-state", "enabled");
    await expect(
      secondPage.getByTestId("push-account-summary"),
    ).toHaveText("Reminders enabled on 2 devices");

    const both = (await (await request.get("/api/local/push")).json()) as {
      subscriptions: Array<{ endpoint: string }>;
    };
    expect(both.subscriptions.map((item) => item.endpoint).sort()).toEqual([
      PUSH_ENDPOINT,
      PUSH_ENDPOINT_TWO,
    ]);
  } finally {
    await secondContext.close();
  }

  // Refreshing the first browser shows the account-level device count while
  // turning the switch off only removes the first browser's subscription.
  await page.reload();
  await expect(section).toHaveAttribute("data-push-state", "enabled");
  await expect(page.getByTestId("push-account-summary")).toHaveText(
    "Reminders enabled on 2 devices",
  );
  await expect(page.getByTestId("push-saved-count")).toContainText(
    "2 saved devices",
  );
  await page.getByTestId("push-disable").click();
  const disableDialog = page.getByRole("dialog");
  await expect(disableDialog).toContainText(
    "Turn off Push Reminders on this device?",
  );
  await expect(disableDialog).toContainText("Any other devices you enabled stay subscribed");
  await page.getByTestId("push-confirm-disable").click();
  await expect(disableDialog).toBeHidden();
  await expect(section).toHaveAttribute("data-push-state", "disabled");
  await expect(page.getByTestId("push-account-summary")).toHaveText(
    "Reminders enabled on 1 device",
  );
  await expect(page.getByTestId("push-saved-count")).toContainText(
    "1 saved device",
  );

  const afterDeviceDisable = (await (
    await request.get("/api/local/push")
  ).json()) as { subscriptions: Array<{ endpoint: string }> };
  expect(afterDeviceDisable.subscriptions.map((item) => item.endpoint)).toEqual([
    PUSH_ENDPOINT_TWO,
  ]);

  // Removing every remaining device is a separate, explicit account action.
  const removeAll = page.getByTestId("push-remove-devices");
  await expect(removeAll).toContainText("Remove all saved devices (1)");
  await removeAll.click();
  const removeAllDialog = page.getByRole("dialog");
  await expect(
    removeAllDialog.getByRole("heading", {
      name: "Remove all saved devices?",
    }),
  ).toBeVisible();
  await expect(removeAllDialog).toContainText(
    "Sonder will stop sending reminders to all 1 saved device on this account",
  );
  await page.getByTestId("push-confirm-remove-all").click();
  await expect(removeAllDialog).toBeHidden();
  await expect(page.getByTestId("push-account-summary")).toHaveText(
    "Reminders off",
  );
  await expect(page.getByTestId("push-saved-count")).toContainText(
    "No saved devices",
  );

  const afterRemoveAll = (await (
    await request.get("/api/local/push")
  ).json()) as { subscriptions: unknown[] };
  expect(afterRemoveAll.subscriptions).toEqual([]);
});

test("offline reminder changes are explained clearly without losing settings", async ({
  page,
  context,
}) => {
  await installMockPushApis(page, { permission: "default" });
  await completeOnboarding(page);
  await page.goto("/settings");
  const section = page.getByTestId("settings-push-reminders");
  await expect(section).toHaveAttribute("data-push-state", "disabled");

  await context.setOffline(true);
  await expect(page.getByTestId("push-offline")).toBeVisible();
  await expect(page.getByTestId("push-offline")).toContainText(
    "You appear to be offline",
  );
  await expect(page.getByTestId("push-enable")).toBeDisabled();

  await context.setOffline(false);
  await expect(page.getByTestId("push-offline")).toHaveCount(0);
  await expect(page.getByTestId("push-enable")).toBeEnabled();
});
