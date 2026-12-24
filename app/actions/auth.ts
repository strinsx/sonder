"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { LOCAL_SESSION_COOKIE, isLocalMode } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signOutAction(): Promise<void> {
  if (isLocalMode()) {
    const cookieStore = await cookies();
    cookieStore.set(LOCAL_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  } else {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  redirect("/sign-in");
}
