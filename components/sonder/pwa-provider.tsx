"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { useHydrated } from "@/components/sonder/use-hydrated";
import {
  detectInstallPlatform,
  type InstallPlatform,
} from "@/lib/sonder/install";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
};

type InstallChoice = "accepted" | "dismissed" | "unavailable";

type InstallAppContextValue = {
  /** True after the client has checked standalone/platform state. */
  hydrated: boolean;
  /** True when the browser has offered a deferred native install prompt. */
  canPrompt: boolean;
  /** True when standalone display mode or a successful install is detected. */
  isInstalled: boolean;
  /** True when Sonder is currently running as an installed/standalone app. */
  isStandalone: boolean;
  platform: InstallPlatform;
  /** Trigger the browser's install prompt; falls back to "unavailable". */
  promptInstall: () => Promise<InstallChoice>;
};

const InstallAppContext = createContext<InstallAppContextValue | null>(null);

function isStandaloneNow(): boolean {
  if (typeof window === "undefined") return false;
  const media = window.matchMedia("(display-mode: standalone)");
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true;
  return media.matches || iosStandalone;
}

function subscribeStandalone(onChange: () => void): () => void {
  const media = window.matchMedia("(display-mode: standalone)");
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }
  media.addListener(onChange);
  return () => media.removeListener(onChange);
}

const noopSubscribe = () => () => {};

function getPlatformSnapshot(): InstallPlatform {
  return detectInstallPlatform(
    window.navigator.userAgent,
    window.navigator.maxTouchPoints ?? 0,
  );
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    isStandaloneNow,
    () => false,
  );
  const platform = useSyncExternalStore(
    noopSubscribe,
    getPlatformSnapshot,
    () => "desktop" as const,
  );

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setPromptEvent(null);
      setInstalled(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    if (!window.isSecureContext) return;

    let cancelled = false;
    void navigator.serviceWorker
      .register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      })
      .then((registration) => {
        if (cancelled) return;
        // Let an updated worker take over on the next safe activation.
        if (registration.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
      })
      .catch((error) => {
        console.warn("Sonder service worker registration failed", error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<InstallChoice> => {
    if (!promptEvent) return "unavailable";
    const event = promptEvent;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setPromptEvent(null);
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      return choice.outcome;
    } catch {
      setPromptEvent(null);
      return "unavailable";
    }
  }, [promptEvent]);

  const value = useMemo<InstallAppContextValue>(
    () => ({
      hydrated,
      canPrompt: promptEvent !== null,
      isInstalled: installed || isStandalone,
      isStandalone,
      platform,
      promptInstall,
    }),
    [hydrated, installed, isStandalone, platform, promptEvent, promptInstall],
  );

  return (
    <InstallAppContext.Provider value={value}>
      {children}
    </InstallAppContext.Provider>
  );
}

export function useInstallApp(): InstallAppContextValue {
  const context = useContext(InstallAppContext);
  if (!context) {
    throw new Error("useInstallApp must be used inside PwaProvider");
  }
  return context;
}
