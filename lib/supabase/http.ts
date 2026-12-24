import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseEnv } from "./config";

export type SupabaseRequestClient = {
  supabase: SupabaseClient;
  getResponse: () => NextResponse;
};

/**
 * Supabase client for Proxy and Route Handlers that need to read request
 * cookies and write refreshed/session cookies onto an outgoing response.
 */
export function createSupabaseRequestClient(
  request: NextRequest,
): SupabaseRequestClient {
  const { url, anonKey } = getSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([key, value]) => {
          response.headers.set(key, value);
        });
      },
    },
  });

  return {
    supabase,
    getResponse: () => response,
  };
}

export function redirectWithResponseCookies(
  location: URL | string,
  source: NextResponse,
): NextResponse {
  const redirectResponse = NextResponse.redirect(location);
  for (const cookie of source.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);
    if (value) redirectResponse.headers.set(header, value);
  }
  return redirectResponse;
}
