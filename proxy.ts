import { NextResponse, type NextRequest } from "next/server";

import { resolveRouteDecision } from "@/lib/auth-routing";
import { getLocalService } from "@/lib/sonder/local-runtime";
import {
  LOCAL_CREATOR_USER,
  LOCAL_SESSION_COOKIE,
  isLocalMode,
} from "@/lib/supabase/config";
import {
  createSupabaseRequestClient,
  redirectWithResponseCookies,
} from "@/lib/supabase/http";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isLocalMode()) {
    const cookieValue = request.cookies.get(LOCAL_SESSION_COOKIE)?.value;
    const signedIn = cookieValue === LOCAL_CREATOR_USER.id;
    let onboarded = false;
    if (signedIn) {
      const profile = await getLocalService().ensureProfile(LOCAL_CREATOR_USER);
      onboarded = Boolean(profile.onboardedAt);
    }

    const decision = resolveRouteDecision({ pathname, signedIn, onboarded });
    if (decision.type === "redirect") {
      return NextResponse.redirect(new URL(decision.to, request.url));
    }
    return NextResponse.next();
  }

  const { supabase, getResponse } = createSupabaseRequestClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const signedIn = Boolean(user);

  let onboarded = false;
  if (user) {
    const { data } = await supabase
      .from("profiles")
      .select("onboarded_at")
      .eq("id", user.id)
      .maybeSingle<{ onboarded_at: string | null }>();
    onboarded = Boolean(data?.onboarded_at);
  }

  const decision = resolveRouteDecision({ pathname, signedIn, onboarded });
  const response = getResponse();

  if (decision.type === "redirect") {
    return redirectWithResponseCookies(
      new URL(decision.to, request.url),
      response,
    );
  }

  return response;
}

export const config = {
  matcher: ["/((?!api|auth|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
