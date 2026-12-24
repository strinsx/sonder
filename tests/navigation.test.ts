import { describe, expect, it } from "vitest";

import {
  PRIMARY_NAV_ITEMS,
  SETTINGS_NAV_ITEM,
  isActivePath,
} from "@/lib/sonder/navigation";

describe("app shell navigation", () => {
  it("exposes Today, Journal, and Analytics as primary tabs", () => {
    expect(PRIMARY_NAV_ITEMS.map((item) => item.label)).toEqual([
      "Today",
      "Journal",
      "Analytics",
    ]);
    expect(PRIMARY_NAV_ITEMS.map((item) => item.href)).toEqual([
      "/today",
      "/journal",
      "/analytics",
    ]);
  });

  it("provides access to Settings separately from primary tabs", () => {
    expect(SETTINGS_NAV_ITEM.href).toBe("/settings");
    expect(SETTINGS_NAV_ITEM.label).toBe("Settings");
    expect(PRIMARY_NAV_ITEMS.map((item) => item.href as string)).not.toContain(
      SETTINGS_NAV_ITEM.href,
    );
  });

  it("marks a destination active for its own path and nested routes only", () => {
    expect(isActivePath("/today", "/today")).toBe(true);
    expect(isActivePath("/settings/refresh", "/settings")).toBe(true);
    expect(isActivePath("/journal", "/today")).toBe(false);
    expect(isActivePath("/todayish", "/today")).toBe(false);
  });
});
