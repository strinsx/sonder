import type { ReactNode } from "react";

import { AccountMenu } from "@/components/sonder/account-menu";
import { AppShellCommitmentTimer } from "@/components/sonder/app-shell-commitment-timer";
import { BrandLink } from "@/components/sonder/brand";
import { DesktopNav, MobileBottomNav } from "@/components/sonder/app-nav";
import type { Commitment, SessionUser } from "@/lib/sonder/types";

export function AppShell({
  children,
  user,
  activeCommitment = null,
}: {
  children: ReactNode;
  user?: SessionUser;
  activeCommitment?: Commitment | null;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:outline-none"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 hidden border-b border-border bg-background/95 backdrop-blur md:block">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-6">
          <BrandLink />
          <div className="flex items-center gap-2">
            <DesktopNav />
            {user ? (
              <AccountMenu name={user.name} email={user.email} />
            ) : null}
          </div>
        </div>
      </header>

      <header className="flex h-14 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur md:hidden">
        <BrandLink />
        {user ? <AccountMenu name={user.name} email={user.email} /> : null}
      </header>

      {activeCommitment ? (
        <div className="border-b border-border bg-primary/5">
          <div className="mx-auto flex max-w-5xl items-center px-4 py-1.5 sm:px-6">
            <AppShellCommitmentTimer commitment={activeCommitment} />
          </div>
        </div>
      ) : null}

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-7 outline-none sm:px-6 md:pb-12 md:pt-10"
      >
        {children}
      </main>

      <MobileBottomNav />
    </div>
  );
}
