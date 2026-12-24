import type { ReactNode } from "react";

import { AccountMenu } from "@/components/sonder/account-menu";
import { BrandLink } from "@/components/sonder/brand";
import { DesktopNav, MobileBottomNav } from "@/components/sonder/app-nav";
import type { SessionUser } from "@/lib/sonder/types";

export function AppShell({
  children,
  user,
}: {
  children: ReactNode;
  user?: SessionUser;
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
