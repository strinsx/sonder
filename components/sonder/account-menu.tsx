"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";

import { GoogleIcon } from "@/components/sonder/google-icon";
import { LogoutConfirmDialog } from "@/components/sonder/logout-confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function AccountMenu({
  name,
  email,
}: {
  name: string | null;
  email: string;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const displayName = name?.trim() || email;
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Account menu for ${displayName}`}
            className="rounded-full"
          >
            <span className="grid size-8 place-items-center rounded-full bg-primary/12 text-sm font-semibold text-primary ring-1 ring-primary/20">
              {initial}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate text-sm font-semibold text-foreground">
              {displayName}
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
              {email}
              <GoogleIcon className="size-3" />
              <span className="sr-only">Google</span>
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="account-menu-logout"
            onSelect={() => setConfirmOpen(true)}
            className="flex w-full items-center gap-2"
          >
            <LogOut aria-hidden="true" className="size-4" />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LogoutConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => setConfirmOpen(open)}
      />
    </>
  );
}
