import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getSupabaseEnv } from "./config";

/**
 * Cookie-backed Supabase client for Server Components, Server Actions, and
 * Route Handlers. Created lazily per request so no env is needed at build or
 * module load time.
 */
export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies. Proxy keeps sessions
          // refreshed, and Server Actions/Route Handlers can write cookies.
        }
      },
    },
  });
}
