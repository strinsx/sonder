import type { SessionUser } from "@/lib/sonder/types";

export const LOCAL_SESSION_COOKIE = "sonder_local_user";

export const LOCAL_CREATOR_USER: SessionUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "creator@sonder.local",
  name: "Local Creator",
};

export function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  );
}

export function isLocalMode(): boolean {
  return process.env.SONDER_LOCAL_MODE === "1" || !hasSupabaseConfig();
}

export function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, or run in local mode with SONDER_LOCAL_MODE=1.",
    );
  }
  return { url, anonKey };
}

export function getSupabaseAdminEnv(): {
  url: string;
  serviceRoleKey: string;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error(
      "Supabase admin access is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  return { url, serviceRoleKey };
}
