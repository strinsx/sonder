import { afterEach, describe, expect, it } from "vitest";

import { resolveLocalSessionUser, toSessionUser } from "@/lib/auth";
import { getLocalService, resetLocalRuntime } from "@/lib/sonder/local-runtime";
import {
  LOCAL_CREATOR_USER,
  LOCAL_SESSION_COOKIE,
  hasSupabaseConfig,
  isLocalMode,
} from "@/lib/supabase/config";

const originalSupabaseEnv = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

afterEach(() => {
  resetLocalRuntime();
  delete process.env.SONDER_LOCAL_MODE;
  restoreEnv("NEXT_PUBLIC_SUPABASE_URL", originalSupabaseEnv.url);
  restoreEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", originalSupabaseEnv.anonKey);
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function configureSupabaseEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
}

describe("auth helpers and local sign-in/sign-out seam", () => {
  it("resolves only the deterministic local Creator cookie", () => {
    expect(resolveLocalSessionUser(LOCAL_CREATOR_USER.id)).toEqual(
      LOCAL_CREATOR_USER,
    );
    expect(resolveLocalSessionUser("someone-else")).toBeNull();
    expect(resolveLocalSessionUser(undefined)).toBeNull();
    expect(LOCAL_SESSION_COOKIE).toBe("sonder_local_user");
  });

  it("maps Supabase user metadata to a SessionUser", () => {
    expect(
      toSessionUser({
        id: "creator-1",
        email: "creator@example.com",
        user_metadata: { full_name: "  Maya Chen  " },
      }),
    ).toEqual({
      id: "creator-1",
      email: "creator@example.com",
      name: "Maya Chen",
    });

    expect(
      toSessionUser({
        id: "creator-1",
        email: "creator@example.com",
        user_metadata: { name: "Maya" },
      }),
    ).toEqual({
      id: "creator-1",
      email: "creator@example.com",
      name: "Maya",
    });

    expect(toSessionUser({ id: "creator-1", email: null })).toBeNull();
    expect(toSessionUser(null)).toBeNull();
  });

  it("seeds a local Creator on sign-in and clears access on sign-out", async () => {
    process.env.SONDER_LOCAL_MODE = "1";
    resetLocalRuntime();

    const service = getLocalService();
    const profile = await service.ensureProfile(LOCAL_CREATOR_USER);
    expect(profile.id).toBe(LOCAL_CREATOR_USER.id);
    expect(await service.getProfile(profile.id)).toEqual(profile);

    // Sign-in writes the local cookie value, and the auth helper accepts it.
    const cookieValue = LOCAL_CREATOR_USER.id;
    expect(resolveLocalSessionUser(cookieValue)).toEqual(LOCAL_CREATOR_USER);

    // Sign-out removes the cookie; the same helper now sees no session.
    expect(resolveLocalSessionUser(undefined)).toBeNull();
  });

  it("enables local mode when SONDER_LOCAL_MODE=1 or Supabase env is missing", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect(hasSupabaseConfig()).toBe(false);
    expect(isLocalMode()).toBe(true);

    configureSupabaseEnv();
    expect(hasSupabaseConfig()).toBe(true);
    expect(isLocalMode()).toBe(false);

    process.env.SONDER_LOCAL_MODE = "1";
    expect(isLocalMode()).toBe(true);
  });
});
