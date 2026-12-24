import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { postAuthPath } from "@/lib/auth-routing";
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

export async function GET(request: NextRequest) {
  if (isLocalMode()) {
    const service = getLocalService();
    const profile = await service.ensureProfile(LOCAL_CREATOR_USER);
    const response = NextResponse.redirect(
      new URL(postAuthPath(profile), request.url),
    );
    response.cookies.set({
      name: LOCAL_SESSION_COOKIE,
      value: LOCAL_CREATOR_USER.id,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return response;
  }

  const { supabase, getResponse } = createSupabaseRequestClient(request);
  const redirectTo = new URL("/auth/callback", request.nextUrl.origin).toString();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });

  if (error || !data.url) {
    return redirectWithResponseCookies(
      new URL("/sign-in?error=oauth_start", request.url),
      getResponse(),
    );
  }

  return redirectWithResponseCookies(data.url, getResponse());
}
