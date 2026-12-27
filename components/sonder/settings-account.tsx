"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";

import { GoogleIcon } from "@/components/sonder/google-icon";
import { LogoutConfirmDialog } from "@/components/sonder/logout-confirm-dialog";
import { Button } from "@/components/ui/button";

export function SettingsAccount({
  displayName,
  email,
  initial,
}: {
  displayName: string;
  email: string;
  initial: string;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <>
      <div
        data-testid="settings-account"
        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-sm font-semibold text-primary ring-1 ring-primary/20"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              {displayName}
            </p>
            <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
              {email}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center">
                <GoogleIcon className="size-3.5" />
                <span className="sr-only">Google</span>
              </span>
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          data-testid="settings-logout"
          onClick={() => setConfirmOpen(true)}
          className="h-9 rounded-lg border-primary/30 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/15"
        >
          <LogOut aria-hidden="true" className="size-3.5" />
          Log out
        </Button>
      </div>

      <LogoutConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => setConfirmOpen(open)}
      />
    </>
  );
}
