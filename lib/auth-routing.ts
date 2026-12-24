export const PROTECTED_PATH_PREFIXES = [
  "/onboarding",
  "/today",
  "/journal",
  "/analytics",
  "/settings",
] as const;

export type ProtectedPathPrefix = (typeof PROTECTED_PATH_PREFIXES)[number];

export type RouteDecision =
  | { type: "next" }
  | { type: "redirect"; to: "/sign-in" | "/onboarding" | "/today" };

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function postAuthPath(
  profile: { onboardedAt: string | null } | null | undefined,
): "/onboarding" | "/today" {
  return profile?.onboardedAt ? "/today" : "/onboarding";
}

export function resolveRouteDecision({
  pathname,
  signedIn,
  onboarded,
}: {
  pathname: string;
  signedIn: boolean;
  onboarded: boolean;
}): RouteDecision {
  if (!signedIn) {
    if (pathname === "/" || isProtectedPath(pathname)) {
      return { type: "redirect", to: "/sign-in" };
    }
    return { type: "next" };
  }

  if (pathname === "/" || pathname === "/sign-in") {
    return { type: "redirect", to: onboarded ? "/today" : "/onboarding" };
  }

  if (pathname === "/onboarding") {
    return onboarded
      ? { type: "redirect", to: "/today" }
      : { type: "next" };
  }

  if (isProtectedPath(pathname) && !onboarded) {
    return { type: "redirect", to: "/onboarding" };
  }

  return { type: "next" };
}
