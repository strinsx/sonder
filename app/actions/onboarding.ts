"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { SonderError } from "@/lib/sonder/errors";
import { getSonderService } from "@/lib/sonder/runtime";
import type {
  ActionResult,
  ContentDirection,
  ContentDirectionDraft,
  CreatorProfile,
  LanguagePreference,
  OnboardingAnswers,
  WeeklyQuotaSuggestion,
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
    const existing = await service.ensureProfile(user);
    if (existing.onboardedAt) {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Onboarding is already complete. Your original setup and history have been kept.",
      };
    }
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

export type SaveOnboardingDraftInput = {
  language?: unknown;
  answers?: unknown;
};

/**
 * Persist partial onboarding progress as the Creator moves through the steps.
 * This never completes onboarding or changes its timestamps; completion still
 * requires all answers, approved Content Directions, and a Weekly Quota.
 */
export async function saveOnboardingDraftAction(
  input: SaveOnboardingDraftInput,
): Promise<ActionResult<CreatorProfile>> {
  const user = await requireUser();

  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Onboarding draft must be submitted as an object.",
      };
    }
    if (input.language === undefined && input.answers === undefined) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Onboarding draft must include a language or answers.",
      };
    }

    const service = await getSonderService();
    const existing = await service.ensureProfile(user);
    if (existing.onboardedAt) {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Onboarding is already complete. Your original setup and history have been kept.",
      };
    }
    const profile = await service.updateAnswers(user.id, {
      language: input.language as LanguagePreference | undefined,
      answers: input.answers as Partial<OnboardingAnswers> | undefined,
    });

    revalidatePath("/onboarding");
    return { ok: true, data: profile };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("saveOnboardingDraftAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not save your onboarding progress. Please try again.",
    };
  }
}

export async function proposeDirectionsAction(): Promise<
  ActionResult<ContentDirectionDraft[]>
> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const directions = await service.proposeDirections(user.id);
    return { ok: true, data: directions };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("proposeDirectionsAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not draft your Content Directions. Please try again.",
    };
  }
}

export async function approveDirectionsAction(
  drafts: unknown,
): Promise<ActionResult<ContentDirection[]>> {
  const user = await requireUser();

  try {
    if (!Array.isArray(drafts)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Content Directions must be submitted as a list.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const active = await service.approveDirections(user.id, drafts);

    revalidatePath("/onboarding");
    revalidatePath("/settings");
    revalidatePath("/analytics");
    return { ok: true, data: active };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("approveDirectionsAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not save your Content Directions. Please try again.",
    };
  }
}

export async function suggestWeeklyQuotaAction(): Promise<
  ActionResult<WeeklyQuotaSuggestion>
> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const suggestion = await service.suggestWeeklyQuota(user.id);
    return { ok: true, data: suggestion };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("suggestWeeklyQuotaAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not suggest a Weekly Quota. Pick a number from 1 to 7 or try again.",
    };
  }
}

export type CompleteOnboardingInput = {
  quota: unknown;
  timezone: unknown;
};

export async function completeOnboardingAction(
  input: CompleteOnboardingInput,
): Promise<ActionResult<CreatorProfile>> {
  const user = await requireUser();

  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Weekly Quota and timezone must be submitted together.",
      };
    }

    const service = await getSonderService();
    const existing = await service.ensureProfile(user);
    if (existing.onboardedAt) {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Onboarding is already complete. Your original setup and history have been kept.",
      };
    }
    const profile = await service.completeOnboarding(user.id, {
      quota: input.quota,
      timezone: input.timezone,
    });

    revalidatePath("/onboarding");
    revalidatePath("/today");
    revalidatePath("/settings");
    revalidatePath("/analytics");
    return { ok: true, data: profile };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("completeOnboardingAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not complete onboarding. Your answers are still saved — please try again.",
    };
  }
}
