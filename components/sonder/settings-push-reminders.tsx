"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  LoaderCircle,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";

import {
  subscribePushAction,
  unsubscribePushAction,
} from "@/app/actions/reminders";
import { InstallGuidance } from "@/components/sonder/install-guidance";
import { useInstallApp } from "@/components/sonder/pwa-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getPushRegistration,
  isWebPushSupported,
  normalizeBrowserPushSubscription,
  PUSH_DISABLE_ERROR_MESSAGE,
  PUSH_ENABLE_ERROR_MESSAGE,
  PUSH_OFFLINE_MESSAGE,
  urlBase64ToUint8Array,
} from "@/lib/sonder/push-client";
import { cn } from "@/lib/utils";

type ServerPushSubscription = {
  id: string;
  endpoint: string;
  createdAt: string;
};

type PushUiState =
  | "checking"
  | "install-required"
  | "unsupported"
  | "unconfigured"
  | "denied"
  | "enabled"
  | "disabled";

type PendingToggle = "enable" | "disable" | "remove-all" | null;

export function SettingsPushReminders({
  initialSubscriptions,
  initialRemindersEnabled,
  vapidPublicKey,
}: {
  initialSubscriptions: ServerPushSubscription[];
  initialRemindersEnabled: boolean;
  vapidPublicKey: string;
}) {
  const router = useRouter();
  const { hydrated, isInstalled, platform } = useInstallApp();
  const [subscriptions, setSubscriptions] =
    useState<ServerPushSubscription[]>(initialSubscriptions);
  const [remindersEnabled, setRemindersEnabled] = useState(
    initialRemindersEnabled || initialSubscriptions.length > 0,
  );
  const [supported, setSupported] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | null>(
    null,
  );
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState<"enabling" | "disabling" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [pendingToggle, setPendingToggle] = useState<PendingToggle>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const updateOnline = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);

    const supportedNow = isWebPushSupported();

    async function checkBrowser() {
      // Yield once so initial browser capability checks happen after mount
      // instead of synchronously inside the effect body.
      await Promise.resolve();
      if (cancelled) return;
      updateOnline();
      setSupported(supportedNow);
      if (typeof Notification !== "undefined") {
        setPermission(Notification.permission);
      }
      if (!supportedNow) {
        setChecking(false);
        return;
      }
      try {
        const registration = await getPushRegistration();
        if (cancelled) return;
        const existing = registration
          ? await registration.pushManager.getSubscription()
          : null;
        if (cancelled) return;
        setCurrentEndpoint(existing?.endpoint ?? null);
        if (typeof Notification !== "undefined") {
          setPermission(Notification.permission);
        }
      } catch {
        if (!cancelled) setCurrentEndpoint(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    }

    void checkBrowser();
    return () => {
      cancelled = true;
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  const configured = vapidPublicKey.trim().length > 0;
  const installRequired = hydrated && platform === "ios" && !isInstalled;
  const subscribedHere = Boolean(
    currentEndpoint &&
      subscriptions.some(
        (subscription) => subscription.endpoint === currentEndpoint,
      ),
  );
  const enabledHere = permission === "granted" && subscribedHere;

  let uiState: PushUiState;
  if (!hydrated || checking || supported === null) {
    uiState = "checking";
  } else if (supported === false) {
    uiState = "unsupported";
  } else if (installRequired) {
    uiState = "install-required";
  } else if (!configured) {
    uiState = "unconfigured";
  } else if (permission === "denied") {
    uiState = "denied";
  } else if (enabledHere) {
    uiState = "enabled";
  } else {
    uiState = "disabled";
  }

  const remindersOn = uiState === "enabled";
  const switchDisabled =
    busy !== null ||
    !online ||
    uiState === "checking" ||
    uiState === "install-required" ||
    uiState === "unsupported" ||
    uiState === "unconfigured" ||
    uiState === "denied";

  const refreshPermission = useCallback(() => {
    if (typeof Notification !== "undefined") {
      setPermission(Notification.permission);
    }
  }, []);

  function requestToggle() {
    if (busy || switchDisabled) return;
    setError(null);
    setPendingToggle(remindersOn ? "disable" : "enable");
  }

  function handleDialogOpenChange(open: boolean) {
    if (!open) {
      if (busy !== null) return;
      setPendingToggle(null);
      setError(null);
    }
  }

  function confirmToggle() {
    const action = pendingToggle;
    if (!action || busy) return;
    setPendingToggle(null);
    if (action === "enable") {
      void handleEnable();
    } else if (action === "remove-all") {
      void handleRemoveAll();
    } else {
      void handleDisable();
    }
  }

  async function handleEnable() {
    if (busy) return;
    if (
      !online ||
      (typeof navigator !== "undefined" && navigator.onLine === false)
    ) {
      setOnline(false);
      setError(PUSH_OFFLINE_MESSAGE);
      toast.error("You appear to be offline", {
        description: "Reconnect to enable push reminders.",
      });
      return;
    }
    if (!supported || installRequired || !configured) return;

    setBusy("enabling");
    setError(null);
    setDismissed(false);
    let createdSubscription: PushSubscription | null = null;
    try {
      refreshPermission();
      let result: NotificationPermission = Notification.permission;
      if (result === "default") {
        result = await Notification.requestPermission();
        setPermission(result);
      }
      if (result === "denied") {
        const message =
          "Notifications are blocked. Allow notifications for Sonder in your browser site settings, then try again.";
        setError(message);
        toast.error("Notifications are blocked", {
          description: message,
        });
        return;
      }
      if (result !== "granted") {
        setDismissed(true);
        toast("Permission dismissed", {
          description:
            "You can enable push reminders anytime from Settings.",
        });
        return;
      }

      const registration = await getPushRegistration();
      if (!registration) {
        throw new Error("Service worker registration is not ready.");
      }
      let subscription = await registration.pushManager.getSubscription();
      let reusedExisting = subscription !== null;
      if (!subscription) {
        const keyBytes = urlBase64ToUint8Array(vapidPublicKey);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes as BufferSource,
        });
        createdSubscription = subscription;
        reusedExisting = false;
      }
      const payload = normalizeBrowserPushSubscription(subscription);
      if (!payload) {
        throw new Error("The browser push subscription was incomplete.");
      }

      const saved = await subscribePushAction(payload);
      if (!saved.ok) {
        setError(saved.error);
        toast.error("Could not enable push reminders", {
          description: saved.error,
        });
        if (!reusedExisting && createdSubscription) {
          try {
            await createdSubscription.unsubscribe();
          } catch {
            // Best-effort cleanup; the server was not updated.
          }
        }
        return;
      }

      setSubscriptions((current) => {
        const without = current.filter(
          (item) => item.endpoint !== saved.data.subscription.endpoint,
        );
        return [...without, saved.data.subscription];
      });
      setCurrentEndpoint(saved.data.subscription.endpoint);
      setRemindersEnabled(saved.data.remindersEnabled);
      setDismissed(false);
      setError(null);
      toast.success("All changes saved", {
        description: "Commitment reminders are on for this device.",
      });
      router.refresh();
    } catch (caught) {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline) setOnline(false);
      const message = offline
        ? PUSH_OFFLINE_MESSAGE
        : PUSH_ENABLE_ERROR_MESSAGE;
      setError(message);
      toast.error(
        offline
          ? "You appear to be offline"
          : "Could not enable push reminders",
        { description: message },
      );
      if (createdSubscription) {
        try {
          await createdSubscription.unsubscribe();
        } catch {
          // Best-effort cleanup.
        }
      }
      if (caught instanceof Error && typeof window !== "undefined") {
        console.warn("Push reminder enable failed", caught.message);
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleDisable() {
    if (busy) return;
    if (
      !online ||
      (typeof navigator !== "undefined" && navigator.onLine === false)
    ) {
      setOnline(false);
      setError(PUSH_OFFLINE_MESSAGE);
      toast.error("You appear to be offline", {
        description: "Reconnect to turn off push reminders.",
      });
      return;
    }

    setBusy("disabling");
    setError(null);
    try {
      const registration = await getPushRegistration();
      const localSubscription = registration
        ? await registration.pushManager.getSubscription()
        : null;
      const endpoint = localSubscription?.endpoint ?? currentEndpoint;
      if (!endpoint) {
        const message =
          "This browser does not have an enabled push subscription to remove.";
        setError(message);
        toast.error("Could not turn off push reminders", {
          description: message,
        });
        return;
      }

      // Turning the switch off only removes this browser's endpoint. Other
      // saved devices stay subscribed until explicitly removed.
      const result = await unsubscribePushAction(endpoint);
      if (!result.ok) {
        setError(result.error);
        toast.error("Could not turn off push reminders", {
          description: result.error,
        });
        return;
      }

      if (localSubscription) {
        try {
          await localSubscription.unsubscribe();
        } catch {
          // The server subscription is already removed.
        }
      }
      setSubscriptions((current) =>
        current.filter((item) => item.endpoint !== endpoint),
      );
      setCurrentEndpoint(null);
      setRemindersEnabled(result.data.remindersEnabled);
      setError(null);
      toast.success("All changes saved", {
        description:
          "Commitment reminders are off for this device. Other devices stay unchanged.",
      });
      router.refresh();
    } catch {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline) setOnline(false);
      const message = offline
        ? PUSH_OFFLINE_MESSAGE
        : PUSH_DISABLE_ERROR_MESSAGE;
      setError(message);
      toast.error(
        offline
          ? "You appear to be offline"
          : "Could not turn off push reminders",
        { description: message },
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleRemoveAll() {
    if (busy) return;
    if (
      !online ||
      (typeof navigator !== "undefined" && navigator.onLine === false)
    ) {
      setOnline(false);
      setError(PUSH_OFFLINE_MESSAGE);
      toast.error("You appear to be offline", {
        description: "Reconnect to remove saved devices.",
      });
      return;
    }

    const endpoints = subscriptions.map((subscription) => subscription.endpoint);
    if (endpoints.length === 0) return;

    setBusy("disabling");
    setError(null);
    try {
      const removed = new Set<string>();
      let firstError: string | null = null;
      for (const endpoint of endpoints) {
        const result = await unsubscribePushAction(endpoint);
        if (result.ok) {
          removed.add(endpoint);
        } else if (!firstError) {
          firstError = result.error;
        }
      }

      const remaining = subscriptions.filter(
        (item) => !removed.has(item.endpoint),
      );
      setSubscriptions(remaining);
      setRemindersEnabled(remaining.length > 0);

      let localSubscription: PushSubscription | null = null;
      try {
        const registration = await getPushRegistration();
        localSubscription = registration
          ? await registration.pushManager.getSubscription()
          : null;
      } catch {
        localSubscription = null;
      }
      if (localSubscription && removed.has(localSubscription.endpoint)) {
        try {
          await localSubscription.unsubscribe();
        } catch {
          // The server subscription is already removed.
        }
      }
      if (
        remaining.length === 0 ||
        (localSubscription && removed.has(localSubscription.endpoint))
      ) {
        setCurrentEndpoint(null);
      }

      if (firstError) {
        setError(firstError);
        toast.error("Could not remove every saved device", {
          description: firstError,
        });
        router.refresh();
        return;
      }
      setError(null);
      toast.success("All changes saved", {
        description: "Commitment reminders are off for every saved device.",
      });
      router.refresh();
    } catch {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline) setOnline(false);
      const message = offline
        ? PUSH_OFFLINE_MESSAGE
        : PUSH_DISABLE_ERROR_MESSAGE;
      setError(message);
      toast.error(
        offline ? "You appear to be offline" : "Could not remove saved devices",
        { description: message },
      );
    } finally {
      setBusy(null);
    }
  }

  const savedDevicesLabel =
    subscriptions.length === 0
      ? "No saved devices"
      : subscriptions.length === 1
        ? "1 saved device"
        : `${subscriptions.length} saved devices`;
  const accountSummary =
    subscriptions.length === 0
      ? "Reminders off"
      : remindersEnabled
        ? `Reminders enabled on ${subscriptions.length} ${
            subscriptions.length === 1 ? "device" : "devices"
          }`
        : `Reminders saved on ${subscriptions.length} ${
            subscriptions.length === 1 ? "device" : "devices"
          }`;

  return (
    <>
      <div
        data-testid="settings-push-reminders"
        data-push-state={uiState}
        className="p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-lg ring-1 ring-border",
                enabledHere
                  ? "bg-primary/15 text-primary"
                  : "bg-background text-primary",
              )}
            >
              {uiState === "enabled" ? (
                <BellRing className="size-4" />
              ) : uiState === "denied" || uiState === "unsupported" ? (
                <BellOff className="size-4" />
              ) : uiState === "install-required" ? (
                <Smartphone className="size-4" />
              ) : (
                <Bell className="size-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p
                  id="settings-reminders-label"
                  className="text-xs font-semibold text-foreground"
                >
                  Commitment reminders
                </p>
                <span
                  data-testid="push-account-summary"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-background/70 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                >
                  {subscriptions.length > 0 ? (
                    <Check aria-hidden="true" className="size-3 text-primary" />
                  ) : (
                    <Bell aria-hidden="true" className="size-3" />
                  )}
                  {accountSummary}
                </span>
              </div>
              <h3
                data-testid="push-status"
                className="mt-1 text-xs font-semibold text-foreground sm:text-sm"
              >
                {uiState === "checking" && "Checking this device…"}
                {uiState === "install-required" &&
                  "Install Sonder to turn on reminders"}
                {uiState === "unsupported" &&
                  "Push reminders aren't supported here"}
                {uiState === "unconfigured" &&
                  "Push reminders aren't configured yet"}
                {uiState === "denied" && "Notifications are blocked"}
                {uiState === "enabled" &&
                  "Push reminders are on for this device"}
                {uiState === "disabled" &&
                  "Get reminded when a Commitment starts"}
              </h3>
              <p
                id="settings-reminders-description"
                className="mt-1.5 max-w-xl text-[11px] leading-relaxed text-muted-foreground sm:text-xs"
              >
                {uiState === "checking" &&
                  "Checking browser support and notification permission."}
                {uiState === "install-required" &&
                  "On iPhone and iPad, Safari only supports Web Push for Sonder once it is added to your Home Screen. Nothing is blocked — Sonder keeps working in Safari."}
                {uiState === "unsupported" &&
                  "This browser does not support Web Push. Sonder still works without reminders — keep using Today in the browser."}
                {uiState === "unconfigured" &&
                  "This Sonder server is missing its public Web Push key, so reminders cannot be enabled yet. Everything else keeps working."}
                {uiState === "denied" &&
                  "Your browser is blocking notifications for Sonder. Allow notifications in your browser site settings, then return here to enable reminders. Sonder still works without them."}
                {uiState === "enabled" &&
                  "Sonder sends a reminder when a Commitment starts and another about three hours before its Deadline. Both stop once the Commitment resolves or the day finalizes."}
                {uiState === "disabled" &&
                  "Turn on Commitment reminders on this device to get a nudge when a Commitment starts and another about three hours before its Deadline. They stop when the Commitment resolves or the day finalizes."}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={remindersOn}
            aria-label="Commitment reminders"
            aria-describedby="settings-reminders-description"
            data-testid={remindersOn ? "push-disable" : "push-enable"}
            onClick={requestToggle}
            disabled={switchDisabled}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-45",
              remindersOn
                ? "border-primary bg-primary"
                : "border-border bg-muted",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-4 rounded-full bg-white shadow-sm transition-transform",
                remindersOn ? "translate-x-[22px]" : "translate-x-[3px]",
              )}
            />
          </button>
        </div>

        {uiState === "install-required" ? (
          <div className="mt-4 rounded-xl border border-border bg-background/70 px-3.5 py-3">
            <InstallGuidance platform="ios" showSteps />
          </div>
        ) : null}

        {uiState === "checking" ? (
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderCircle
              aria-hidden="true"
              className="size-3.5 animate-spin text-primary"
            />
            Checking service worker and notification support…
          </p>
        ) : null}

        {dismissed ? (
          <Alert className="mt-4 border-primary/20 bg-primary/5">
            <AlertDescription className="text-xs leading-relaxed text-foreground">
              The notification permission prompt was dismissed. Enable
              notifications when you are ready, or keep using Sonder without
              reminders.
            </AlertDescription>
          </Alert>
        ) : null}

        {!online &&
        uiState !== "checking" &&
        uiState !== "unsupported" &&
        uiState !== "install-required" ? (
          <Alert
            data-testid="push-offline"
            className="mt-4 border-primary/25 bg-primary/5"
          >
            <AlertTitle className="text-xs font-semibold">
              You appear to be offline
            </AlertTitle>
            <AlertDescription className="text-xs leading-relaxed text-muted-foreground">
              Push reminder changes need a connection. Your existing reminders
              will stay as they are.
            </AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert
            role="alert"
            data-testid="push-error"
            className="mt-4 border-destructive/25 bg-destructive/5"
          >
            <AlertDescription className="text-xs leading-relaxed text-foreground">
              {error}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {subscriptions.length > 0 &&
          !enabledHere &&
          uiState !== "checking" &&
          uiState !== "install-required" &&
          uiState !== "unsupported" ? (
            <Button
              type="button"
              variant="ghost"
              data-testid="push-remove-devices"
              onClick={() => {
                setError(null);
                setPendingToggle("remove-all");
              }}
              disabled={busy !== null || !online}
              className="h-9 rounded-lg px-3 text-xs font-medium text-muted-foreground"
            >
              <BellOff aria-hidden="true" className="size-3.5" />
              Remove all saved devices ({subscriptions.length})
            </Button>
          ) : null}
          <span
            data-testid="push-saved-count"
            className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
          >
            {configured
              ? `${savedDevicesLabel} · reminders stop automatically when a Commitment closes`
              : savedDevicesLabel}
          </span>
        </div>

        {uiState === "enabled" ? (
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Other devices stay independent — {savedDevicesLabel.toLowerCase()}.
          </p>
        ) : null}
      </div>

      <Dialog
        open={pendingToggle !== null}
        onOpenChange={handleDialogOpenChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              {pendingToggle === "enable"
                ? "Turn Commitment reminders on?"
                : pendingToggle === "remove-all"
                  ? "Remove all saved devices?"
                  : "Turn off Push Reminders on this device?"}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {pendingToggle === "enable"
                ? "Sonder will send one push reminder when a Commitment starts, and one about three hours before midnight if it is still unresolved."
                : pendingToggle === "remove-all"
                  ? `Sonder will stop sending reminders to all ${subscriptions.length} saved ${
                      subscriptions.length === 1 ? "device" : "devices"
                    } on this account, including devices you are not using right now. Your Commitment, Deadline, and Published or Skipped outcomes are unchanged.`
                  : "Sonder will stop sending start and three-hour Deadline reminders to this browser only. Any other devices you enabled stay subscribed. Your Commitment, Deadline, and Published or Skipped outcomes are unchanged."}
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <Alert
              role="alert"
              className="border-destructive/25 bg-destructive/5"
            >
              <AlertDescription className="text-sm text-foreground">
                {error}
              </AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={busy !== null}
            >
              {pendingToggle === "enable"
                ? "Cancel"
                : pendingToggle === "remove-all"
                  ? "Cancel"
                  : "Keep reminders"}
            </Button>
            <Button
              type="button"
              data-testid={
                pendingToggle === "enable"
                  ? "push-confirm-enable"
                  : pendingToggle === "remove-all"
                    ? "push-confirm-remove-all"
                    : "push-confirm-disable"
              }
              onClick={confirmToggle}
              disabled={busy !== null}
              aria-busy={busy !== null}
            >
              {busy === "enabling" || busy === "disabling" ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : pendingToggle === "enable" ? (
                <Bell aria-hidden="true" className="size-4" />
              ) : (
                <BellOff aria-hidden="true" className="size-4" />
              )}
              {pendingToggle === "enable"
                ? busy === "enabling"
                  ? "Turning on…"
                  : "Turn reminders on"
                : pendingToggle === "remove-all"
                  ? busy === "disabling"
                    ? "Removing…"
                    : "Remove all saved devices"
                  : busy === "disabling"
                    ? "Turning off…"
                    : "Turn reminders off"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
