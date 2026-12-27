import { NextResponse, type NextRequest } from "next/server";

import { postAuthPath } from "@/lib/auth-routing";
import { toSessionUser } from "@/lib/auth";
import { createSonderService } from "@/lib/sonder/service";
import { SupabaseRepository } from "@/lib/sonder/supabase-repository";
import { isLocalMode } from "@/lib/supabase/config";
import {
  createSupabaseRequestClient,
  redirectWithResponseCookies,
} from "@/lib/supabase/http";

function signInError(request: NextRequest, code: string) {
  const url = new URL("/sign-in", request.url);
  url.searchParams.set("error", code);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const providerError = url.searchParams.get("error");

  if (isLocalMode()) {
    return signInError(request, "local_mode");
  }
  if (providerError) {
    return signInError(request, "oauth_denied");
  }
  if (!code) {
    return signInError(request, "missing_code");
  }

  const { supabase, getResponse } = createSupabaseRequestClient(request);
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return redirectWithResponseCookies(
      new URL("/sign-in?error=callback_failed", request.url),
      getResponse(),
    );
  }

  const sessionUser = toSessionUser(data.user);
  if (!sessionUser) {
    return redirectWithResponseCookies(
      new URL("/sign-in?error=missing_email", request.url),
      getResponse(),
    );
  }

  try {
    const service = createSonderService({
      repo: new SupabaseRepository(supabase),
    });
    const profile = await service.ensureProfile(sessionUser);
    return redirectWithResponseCookies(
      new URL(postAuthPath(profile), request.url),
      getResponse(),
    );
  } catch {
    return redirectWithResponseCookies(
      new URL("/sign-in?error=profile_failed", request.url),
      getResponse(),
    );
  }
}
