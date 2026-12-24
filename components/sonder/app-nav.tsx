"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Settings,
  Sun,
  type LucideIcon,
} from "lucide-react";

import {
  PRIMARY_NAV_ITEMS,
  SETTINGS_NAV_ITEM,
  isActivePath,
  type NavigationItem,
} from "@/lib/sonder/navigation";
import { cn } from "@/lib/utils";

const NAV_ICONS: Record<NavigationItem["href"], LucideIcon> = {
  "/today": Sun,
  "/journal": BookOpen,
  "/analytics": BarChart3,
  "/settings": Settings,
};

export function DesktopNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex items-center gap-1">
      {PRIMARY_NAV_ITEMS.map((item) => {
        const active = isActivePath(pathname, item.href);
        const Icon = NAV_ICONS[item.href];
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              active
                ? "bg-primary/12 text-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon
              aria-hidden="true"
              className={cn("size-4", active && "text-primary")}
            />
            {item.label}
          </Link>
        );
      })}
      <span aria-hidden="true" className="mx-2 h-5 w-px bg-border" />
      <SettingsNavLink variant="desktop" />
    </nav>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const items: readonly NavigationItem[] = [
    ...PRIMARY_NAV_ITEMS,
    SETTINGS_NAV_ITEM,
  ];

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {items.map((item) => {
          const active = isActivePath(pathname, item.href);
          const Icon = NAV_ICONS[item.href];
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 px-2 text-[11px] font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-primary"
                  />
                ) : null}
                <span
                  className={cn(
                    "grid size-8 place-items-center rounded-full transition-colors",
                    active && "bg-primary/12 text-primary",
                  )}
                >
                  <Icon aria-hidden="true" className="size-[18px]" />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SettingsNavLink({ variant }: { variant: "desktop" }) {
  const pathname = usePathname();
  const active = isActivePath(pathname, SETTINGS_NAV_ITEM.href);
  const Icon = NAV_ICONS[SETTINGS_NAV_ITEM.href];

  return (
    <Link
      href={SETTINGS_NAV_ITEM.href}
      aria-current={active ? "page" : undefined}
      data-variant={variant}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        active
          ? "bg-primary/12 text-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn("size-4", active && "text-primary")}
      />
      {SETTINGS_NAV_ITEM.label}
    </Link>
  );
}
