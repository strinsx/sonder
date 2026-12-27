"use client";

import { useState } from "react";
import { Check, LoaderCircle, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { InstallGuidance } from "@/components/sonder/install-guidance";
import { useInstallApp } from "@/components/sonder/pwa-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function SettingsInstallApp() {
  const {
    hydrated,
    canPrompt,
    isInstalled,
    isStandalone,
    platform,
    promptInstall,
  } = useInstallApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const installed = hydrated && (isInstalled || isStandalone);
  const installState = !hydrated
    ? "checking"
    : installed
      ? "installed"
      : canPrompt
        ? "available"
        : "guidance";

  async function confirmInstall() {
    if (installing) return;
    setInstalling(true);
    setError(null);
    try {
      const outcome = await promptInstall();
      if (outcome === "accepted") {
        setConfirmOpen(false);
        toast.success("All changes saved", {
          description: "Sonder is installed on this device.",
        });
        return;
      }
      setConfirmOpen(false);
      if (outcome === "dismissed") {
        toast("Install cancelled", {
          description:
            "Sonder was not installed on this device. You can install it anytime from Settings.",
        });
        return;
      }
      const message =
        "The browser's install prompt is no longer available. Use your browser menu to install Sonder.";
      setError(message);
      toast.error("Sonder wasn't installed", { description: message });
    } finally {
      setInstalling(false);
    }
  }

  function handleDialogOpenChange(open: boolean) {
    if (!open && installing) return;
    setConfirmOpen(open);
    if (!open) setError(null);
  }

  return (
    <>
      <div
        data-testid="settings-install-app"
        data-install-state={installState}
        className="p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-background text-primary ring-1 ring-border"
            >
              <Smartphone className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                Install Sonder
              </p>
              <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-muted-foreground">
                {installed
                  ? "Installed on this device — Today is one tap away."
                  : "Add it to your home screen for reminders and quicker access."}
              </p>
            </div>
          </div>

          {installed ? (
            <span
              data-testid="settings-installed-badge"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-medium text-foreground"
            >
              <Check aria-hidden="true" className="size-3 text-primary" />
              Installed
            </span>
          ) : hydrated && canPrompt ? (
            <Button
              type="button"
              variant="outline"
              data-testid="settings-install-app-button"
              onClick={() => {
                setError(null);
                setConfirmOpen(true);
              }}
              className="h-9 rounded-lg px-3.5 text-xs font-semibold"
            >
              <Smartphone aria-hidden="true" className="size-3.5" />
              Install app
            </Button>
          ) : null}
        </div>

        {hydrated && !installed && !canPrompt ? (
          <div
            data-testid="settings-install-guidance"
            className="mt-3 rounded-xl border border-border bg-background/70 px-3.5 py-3"
          >
            <InstallGuidance platform={platform} showSteps />
          </div>
        ) : null}

        {error ? (
          <Alert
            role="alert"
            data-testid="settings-install-error"
            className="mt-3 border-destructive/25 bg-destructive/5"
          >
            <AlertDescription className="text-xs leading-relaxed text-foreground">
              {error}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <Dialog open={confirmOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              Install Sonder on this device?
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              Sonder will be added to your home screen so Today is one tap
              away and reminders can reach you even when the browser is
              closed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={installing}
              data-testid="settings-install-cancel"
            >
              Cancel
            </Button>
            <Button
              type="button"
              data-testid="settings-install-confirm"
              onClick={() => void confirmInstall()}
              disabled={installing}
              aria-busy={installing}
            >
              {installing ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : (
                <Smartphone aria-hidden="true" className="size-4" />
              )}
              {installing ? "Installing…" : "Install app"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
