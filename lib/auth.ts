import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { postAuthPath } from "@/lib/auth-routing";
import { getSonderService } from "@/lib/sonder/runtime";
import type { CreatorProfile, SessionUser } from "@/lib/sonder/types";
import {
  LOCAL_CREATOR_USER,
  LOCAL_SESSION_COOKIE,
  isLocalMode,
} from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SupabaseAuthUserLike = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

export function toSessionUser(
  user: SupabaseAuthUserLike | null | undefined,
): SessionUser | null {
  if (!user?.id) return null;
  const email = typeof user.email === "string" ? user.email.trim() : "";
  if (!email) return null;
  const metadata = user.user_metadata ?? {};
  const rawName = metadata.full_name ?? metadata.name;
  const name =
    typeof rawName === "string" && rawName.trim().length > 0
      ? rawName.trim()
      : null;
  return { id: user.id, email, name };
}

export function resolveLocalSessionUser(
  cookieValue: string | null | undefined,
): SessionUser | null {
  if (!cookieValue) return null;
  return cookieValue === LOCAL_CREATOR_USER.id ? LOCAL_CREATOR_USER : null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (isLocalMode()) {
    const cookieStore = await cookies();
    return resolveLocalSessionUser(
      cookieStore.get(LOCAL_SESSION_COOKIE)?.value,
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return toSessionUser(data.user);
}

export async function getCurrentProfile(): Promise<CreatorProfile | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const service = await getSonderService();
  return service.ensureProfile(user);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  return user;
}

export async function requireProfile(): Promise<{
  user: SessionUser;
  profile: CreatorProfile;
}> {
  const user = await requireUser();
  const service = await getSonderService();
  const profile = await service.ensureProfile(user);
  return { user, profile };
}

export async function requireOnboardedProfile(): Promise<{
  user: SessionUser;
  profile: CreatorProfile;
}> {
  const result = await requireProfile();
  if (!result.profile.onboardedAt) {
    redirect("/onboarding");
  }
  return result;
}

export async function resolveEntryDestination(): Promise<
  "/sign-in" | "/onboarding" | "/today"
> {
  const profile = await getCurrentProfile();
  if (!profile) return "/sign-in";
  return postAuthPath(profile);
}
