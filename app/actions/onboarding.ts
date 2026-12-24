"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { SonderError } from "@/lib/sonder/errors";
import { getSonderService } from "@/lib/sonder/runtime";
import type {
  ActionResult,
  CreatorProfile,
  LanguagePreference,
  OnboardingAnswers,
} from "@/lib/sonder/types";

export type SaveOnboardingAnswersInput = {
  language: LanguagePreference;
  answers: OnboardingAnswers;
};

export async function saveOnboardingAnswersAction(
  input: SaveOnboardingAnswersInput,
): Promise<ActionResult<CreatorProfile>> {
  const user = await requireUser();

  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Onboarding answers must be submitted together.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const profile = await service.updateAnswers(user.id, {
      language: input.language,
      answers: input.answers,
    });

    revalidatePath("/onboarding");
    return { ok: true, data: profile };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("saveOnboardingAnswersAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not save your answers. Please try again.",
    };
  }
}
