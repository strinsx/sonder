export type AppDestination = "/today" | "/journal" | "/analytics" | "/settings";

export type NavigationItem = {
  href: AppDestination;
  label: string;
  description: string;
};

export const PRIMARY_NAV_ITEMS = [
  {
    href: "/today",
    label: "Today",
    description: "Discover and lock today's Content Idea.",
  },
  {
    href: "/journal",
    label: "Journal",
    description: "Review Published, Skipped, and Missed days.",
  },
  {
    href: "/analytics",
    label: "Analytics",
    description: "Track your Weekly Quota and Content Directions.",
  },
] as const satisfies readonly NavigationItem[];

export const SETTINGS_NAV_ITEM = {
  href: "/settings",
  label: "Settings",
  description: "Manage your Content Directions, language, quota, and account.",
} as const satisfies NavigationItem;

export function isActivePath(pathname: string, href: AppDestination): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
