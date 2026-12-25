"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  LoaderCircle,
  RefreshCw,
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
  const [subscriptions, setSubscriptions] = useState<
    ServerPushSubscription[]
  >(initialSubscriptions);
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
  const [confirmingDisable, setConfirmingDisable] = useState(false);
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
  const installRequired =
    hydrated && platform === "ios" && !isInstalled;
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

  const refreshPermission = useCallback(() => {
    if (typeof Notification !== "undefined") {
      setPermission(Notification.permission);
    }
  }, []);

  async function handleEnable() {
    if (busy) return;
    if (!online || (typeof navigator !== "undefined" && navigator.onLine === false)) {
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
        toast.error("Notifications are blocked", {
          description:
            "Allow notifications for Sonder in your browser site settings, then try again.",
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
      let subscription =
        await registration.pushManager.getSubscription();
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
      toast.success("Push reminders enabled", {
        description:
          "Sonder will remind you when a Commitment starts and three hours before its Deadline.",
      });
      router.refresh();
    } catch (caught) {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline) setOnline(false);
      const message = offline ? PUSH_OFFLINE_MESSAGE : PUSH_ENABLE_ERROR_MESSAGE;
      setError(message);
      toast.error(
        offline ? "You appear to be offline" : "Could not enable push reminders",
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
    if (!online || (typeof navigator !== "undefined" && navigator.onLine === false)) {
      setOnline(false);
      setError(PUSH_OFFLINE_MESSAGE);
      setConfirmingDisable(false);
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
      const endpoints = new Set<string>();
      if (localSubscription?.endpoint) endpoints.add(localSubscription.endpoint);
      if (currentEndpoint) endpoints.add(currentEndpoint);
      if (endpoints.size === 0 && subscriptions.length === 1) {
        endpoints.add(subscriptions[0].endpoint);
      }
      if (endpoints.size === 0) {
        for (const subscription of subscriptions) {
          endpoints.add(subscription.endpoint);
        }
      }
      if (endpoints.size === 0) {
        setConfirmingDisable(false);
        return;
      }

      for (const endpoint of endpoints) {
        const result = await unsubscribePushAction(endpoint);
        if (!result.ok) {
          setError(result.error);
          toast.error("Could not turn off push reminders", {
            description: result.error,
          });
          return;
        }
      }

      if (localSubscription) {
        try {
          await localSubscription.unsubscribe();
        } catch {
          // The server subscription is already removed.
        }
      }
      setSubscriptions((current) =>
        current.filter((item) => !endpoints.has(item.endpoint)),
      );
      setCurrentEndpoint(null);
      setRemindersEnabled(
        subscriptions.some((item) => !endpoints.has(item.endpoint)),
      );
      setConfirmingDisable(false);
      setError(null);
      toast.success("Push reminders turned off", {
        description:
          "Sonder will stop sending Commitment reminders to this device.",
      });
      router.refresh();
    } catch {
      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline) setOnline(false);
      const message = offline ? PUSH_OFFLINE_MESSAGE : PUSH_DISABLE_ERROR_MESSAGE;
      setError(message);
      toast.error(
        offline ? "You appear to be offline" : "Could not turn off push reminders",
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

  return (
    <>
      <div
        data-testid="settings-push-reminders"
        data-push-state={uiState}
        className="rounded-xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-xl border",
                enabledHere
                  ? "border-primary/30 bg-primary/15 text-primary"
                  : "border-primary/20 bg-primary/10 text-primary",
              )}
            >
              {uiState === "enabled" ? (
                <BellRing className="size-5" />
              ) : uiState === "denied" || uiState === "unsupported" ? (
                <BellOff className="size-5" />
              ) : uiState === "install-required" ? (
                <Smartphone className="size-5" />
              ) : (
                <Bell className="size-5" />
              )}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
                Commitment reminders
              </p>
              <h3
                data-testid="push-status"
                className="mt-1 font-serif text-lg font-semibold tracking-tight text-foreground"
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
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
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
                  "Turn on Push Reminders on this device to get a nudge when a Commitment starts and another about three hours before its Deadline. They stop when the Commitment resolves or the day finalizes."}
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-border bg-background/70 px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
            {enabledHere ? (
              <Check aria-hidden="true" className="size-3 text-primary" />
            ) : (
              <Bell aria-hidden="true" className="size-3" />
            )}
            {enabledHere ? "On" : remindersEnabled ? "Saved" : "Off"}
          </span>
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
          {uiState === "enabled" ? (
            <Button
              type="button"
              variant="outline"
              data-testid="push-disable"
              onClick={() => setConfirmingDisable(true)}
              disabled={busy !== null || !online}
              aria-busy={busy === "disabling"}
              className="h-9 rounded-lg px-3.5 text-xs font-semibold"
            >
              {busy === "disabling" ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-3.5 animate-spin"
                />
              ) : (
                <BellOff aria-hidden="true" className="size-3.5" />
              )}
              {busy === "disabling" ? "Turning off…" : "Turn off on this device"}
            </Button>
          ) : (
            <Button
              type="button"
              data-testid="push-enable"
              onClick={() => void handleEnable()}
              disabled={
                busy !== null ||
                !online ||
                uiState === "checking" ||
                uiState === "install-required" ||
                uiState === "unsupported" ||
                uiState === "unconfigured" ||
                uiState === "denied"
              }
              aria-busy={busy === "enabling"}
              className="h-9 rounded-lg px-3.5 text-xs font-semibold"
            >
              {busy === "enabling" ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-3.5 animate-spin"
                />
              ) : (
                <Bell aria-hidden="true" className="size-3.5" />
              )}
              {busy === "enabling" ? "Enabling…" : "Enable Push Reminders"}
            </Button>
          )}

          {subscriptions.length > 0 &&
          !enabledHere &&
          uiState !== "checking" &&
          uiState !== "install-required" &&
          uiState !== "unsupported" ? (
            <Button
              type="button"
              variant="ghost"
              data-testid="push-disable"
              onClick={() => setConfirmingDisable(true)}
              disabled={busy !== null || !online}
              className="h-9 rounded-lg px-3 text-xs font-medium text-muted-foreground"
            >
              <BellOff aria-hidden="true" className="size-3.5" />
              Remove saved devices
            </Button>
          ) : (
            <span
              data-testid="push-saved-count"
              className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
            >
              <RefreshCw aria-hidden="true" className="size-3" />
              {configured
                ? `${savedDevicesLabel} · reminders stop automatically when a Commitment closes`
                : savedDevicesLabel}
            </span>
          )}
        </div>

        {uiState === "enabled" ? (
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Other devices stay independent — {savedDevicesLabel.toLowerCase()}.
          </p>
        ) : null}
      </div>

      <Dialog
        open={confirmingDisable}
        onOpenChange={(open) => {
          if (!open && busy === null) setConfirmingDisable(false);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              Turn off Push Reminders on this device?
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              Sonder will stop sending start and three-hour Deadline reminders
              to this browser. Your Commitment, Deadline, and Published or
              Skipped outcomes are unchanged.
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
              onClick={() => setConfirmingDisable(false)}
              disabled={busy !== null}
            >
              Keep reminders
            </Button>
            <Button
              type="button"
              data-testid="push-confirm-disable"
              onClick={() => void handleDisable()}
              disabled={busy !== null}
              aria-busy={busy === "disabling"}
            >
              {busy === "disabling" ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : (
                <BellOff aria-hidden="true" className="size-4" />
              )}
              {busy === "disabling" ? "Turning off…" : "Turn off reminders"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
