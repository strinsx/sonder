"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle, LogOut } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function LogoutConfirmButton() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      variant="destructive"
      data-testid="settings-logout-confirm"
      disabled={pending}
      aria-busy={pending}
      className="h-9 rounded-lg bg-[#a65030] px-3.5 text-xs font-semibold text-white hover:bg-[#8d4529] focus-visible:ring-[#a65030]/35"
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
      ) : (
        <LogOut aria-hidden="true" className="size-3.5" />
      )}
      {pending ? "Logging out…" : "Log out"}
    </Button>
  );
}

export function LogoutConfirmDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-lg font-semibold">
            Log out of Sonder?
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            You&apos;ll return to the sign-in screen. Your Content Directions,
            Weekly Quota, and Content Journal stay attached to this Google
            account.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            data-testid="settings-logout-cancel"
          >
            Cancel
          </Button>
          <form action={signOutAction}>
            <LogoutConfirmButton />
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
