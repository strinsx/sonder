export const PUSH_OFFLINE_MESSAGE =
  "You appear to be offline. Reconnect to update push reminders.";

export const PUSH_UNSUPPORTED_MESSAGE =
  "This browser does not support Web Push reminders.";

export const PUSH_INSTALL_REQUIRED_MESSAGE =
  "On iPhone and iPad, add Sonder to your Home Screen in Safari before enabling push reminders.";

export const PUSH_UNCONFIGURED_MESSAGE =
  "Push reminders are not configured on this server yet.";

export const PUSH_ENABLE_ERROR_MESSAGE =
  "We could not enable push reminders. Check your connection and browser settings, then try again.";

export const PUSH_DISABLE_ERROR_MESSAGE =
  "We could not turn off push reminders. Check your connection and try again.";

export type BrowserPushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export function isWebPushSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (!window.isSecureContext) return false;
  return (
    "serviceWorker" in navigator &&
    typeof window.PushManager === "function" &&
    typeof window.Notification === "function"
  );
}

export function urlBase64ToUint8Array(value: string): Uint8Array {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error("A VAPID public key is required.");
  }
  const padding = "=".repeat((4 - (normalized.length % 4)) % 4);
  const base64 = (normalized + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

export function normalizeBrowserPushSubscription(
  subscription: PushSubscription | null | undefined,
): BrowserPushSubscriptionInput | null {
  if (!subscription) return null;
  let endpoint =
    typeof subscription.endpoint === "string"
      ? subscription.endpoint.trim()
      : "";
  let p256dh = "";
  let auth = "";
  try {
    const json =
      typeof subscription.toJSON === "function"
        ? subscription.toJSON()
        : null;
    if (json) {
      if (typeof json.endpoint === "string" && json.endpoint.trim()) {
        endpoint = json.endpoint.trim();
      }
      if (json.keys) {
        p256dh =
          typeof json.keys.p256dh === "string"
            ? json.keys.p256dh.trim()
            : "";
        auth =
          typeof json.keys.auth === "string" ? json.keys.auth.trim() : "";
      }
    }
  } catch {
    // Fall through with the subscription fields we could read.
  }
  if (!endpoint || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
}

export async function getPushRegistration(
  timeoutMs = 6000,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
