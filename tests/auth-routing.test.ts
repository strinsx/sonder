import { describe, expect, it } from "vitest";

import {
  isProtectedPath,
  postAuthPath,
  resolveRouteDecision,
} from "@/lib/auth-routing";

describe("auth route gating", () => {
  it("treats onboarding and the app tabs as protected", () => {
    expect(isProtectedPath("/onboarding")).toBe(true);
    expect(isProtectedPath("/today")).toBe(true);
    expect(isProtectedPath("/journal/2026-01-01")).toBe(true);
    expect(isProtectedPath("/analytics")).toBe(true);
    expect(isProtectedPath("/settings/refresh")).toBe(true);
    expect(isProtectedPath("/sign-in")).toBe(false);
    expect(isProtectedPath("/")).toBe(false);
  });

  it("sends unauthenticated visitors on protected and root routes to sign-in", () => {
    for (const pathname of [
      "/",
      "/onboarding",
      "/today",
      "/journal",
      "/analytics",
      "/settings",
    ]) {
      expect(
        resolveRouteDecision({ pathname, signedIn: false, onboarded: false }),
      ).toEqual({ type: "redirect", to: "/sign-in" });
    }
  });

  it("lets unauthenticated visitors see the sign-in page", () => {
    expect(
      resolveRouteDecision({
        pathname: "/sign-in",
        signedIn: false,
        onboarded: false,
      }),
    ).toEqual({ type: "next" });
  });

  it("sends signed-in Creators who have not onboarded to onboarding", () => {
    for (const pathname of [
      "/",
      "/sign-in",
      "/today",
      "/journal",
      "/analytics",
      "/settings",
    ]) {
      expect(
        resolveRouteDecision({
          pathname,
          signedIn: true,
          onboarded: false,
        }),
      ).toEqual({ type: "redirect", to: "/onboarding" });
    }
    expect(
      resolveRouteDecision({
        pathname: "/onboarding",
        signedIn: true,
        onboarded: false,
      }),
    ).toEqual({ type: "next" });
  });

  it("sends onboarded Creators to Today and away from onboarding", () => {
    for (const pathname of ["/", "/sign-in", "/onboarding"]) {
      expect(
        resolveRouteDecision({
          pathname,
          signedIn: true,
          onboarded: true,
        }),
      ).toEqual({ type: "redirect", to: "/today" });
    }
    expect(
      resolveRouteDecision({
        pathname: "/today",
        signedIn: true,
        onboarded: true,
      }),
    ).toEqual({ type: "next" });
  });

  it("derives the post-auth destination from onboardedAt", () => {
    expect(postAuthPath(null)).toBe("/onboarding");
    expect(postAuthPath({ onboardedAt: null })).toBe("/onboarding");
    expect(postAuthPath({ onboardedAt: "2026-01-01T10:00:00.000Z" })).toBe(
      "/today",
    );
  });
});
