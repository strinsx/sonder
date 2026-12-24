"use client";

import { useEffect, useState } from "react";
import { Check, Download, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { InstallGuidance } from "@/components/sonder/install-guidance";
import { useInstallApp } from "@/components/sonder/pwa-provider";
import { useHydrated } from "@/components/sonder/use-hydrated";
import { Button } from "@/components/ui/button";
import {
  dismissInstallPrompt,
  INSTALL_WELCOME_QUERY_PARAM,
  INSTALL_WELCOME_QUERY_VALUE,
  isInstallPromptDismissed,
} from "@/lib/sonder/install";

export function SoftInstallPrompt() {
  const hydrated = useHydrated();
  const {
    canPrompt,
    isInstalled,
    isStandalone,
    platform,
    promptInstall,
  } = useInstallApp();
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get(INSTALL_WELCOME_QUERY_PARAM) !== INSTALL_WELCOME_QUERY_VALUE) {
      return;
    }

    // Wait one frame so client navigations finish updating window.location
    // and strict-mode effect replays keep the one-shot marker intact.
    const frame = window.requestAnimationFrame(() => {
      if (!isInstallPromptDismissed()) {
        setVisible(true);
      }

      // The post-onboarding welcome marker is one-shot; remove it after
      // reading so a reload does not re-show the prompt.
      params.delete(INSTALL_WELCOME_QUERY_PARAM);
      const query = params.toString();
      const cleanUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", cleanUrl);
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function handleInstall() {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await promptInstall();
      if (outcome === "accepted") {
        toast.success("Sonder installed", {
          description:
            "Open Sonder from your home screen — you are still signed in.",
        });
        setVisible(false);
      }
    } finally {
      setInstalling(false);
    }
  }

  function handleDismiss() {
    dismissInstallPrompt();
    setVisible(false);
  }

  if (!hydrated || !visible || isInstalled || isStandalone) {
    return null;
  }

  return (
    <section
      data-testid="soft-install-prompt"
      aria-label="Install Sonder"
      className="mb-6 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-[0_18px_40px_-34px_rgba(43,36,55,0.55)] sm:flex-row sm:items-start sm:gap-4 sm:p-5"
    >
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"
      >
        <Smartphone className="size-5" />
      </span>

      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
          Optional · Install
        </p>
        <h2 className="mt-1 font-serif text-lg font-semibold tracking-tight text-foreground">
          Add Sonder to your home screen
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          Keep Today one tap away. Installing is optional and never blocks
          today&apos;s Deck — you can keep using Sonder in the browser.
        </p>

        {!canPrompt ? (
          <InstallGuidance
            platform={platform}
            showSteps
            className="mt-2.5 rounded-xl border border-border bg-background/70 px-3 py-2.5"
          />
        ) : null}

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {canPrompt ? (
            <Button
              type="button"
              data-testid="install-prompt-install"
              onClick={() => void handleInstall()}
              disabled={installing}
              aria-busy={installing}
              className="h-9 rounded-lg px-3.5 text-xs font-semibold"
            >
              {installing ? (
                <Check aria-hidden="true" className="size-3.5" />
              ) : (
                <Download aria-hidden="true" className="size-3.5" />
              )}
              {installing ? "Installing…" : "Install app"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            data-testid="install-prompt-dismiss"
            onClick={handleDismiss}
            className="h-9 rounded-lg px-3 text-xs font-medium text-muted-foreground"
          >
            Not now
          </Button>
        </div>
      </div>
    </section>
  );
}
