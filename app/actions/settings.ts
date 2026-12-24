"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { SonderError } from "@/lib/sonder/errors";
import { getSonderService } from "@/lib/sonder/runtime";
import type {
  ActionResult,
  LanguagePreference,
} from "@/lib/sonder/types";

export async function updateLanguageAction(
  language: unknown,
): Promise<ActionResult<{ language: LanguagePreference }>> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const profile = await service.setLanguage(
      user.id,
      language as LanguagePreference,
    );

    revalidatePath("/settings");
    revalidatePath("/onboarding");
    return { ok: true, data: { language: profile.language } };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("updateLanguageAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not save your language. Please try again.",
    };
  }
}
