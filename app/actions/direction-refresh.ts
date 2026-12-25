"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { SonderError } from "@/lib/sonder/errors";
import { getSonderService } from "@/lib/sonder/runtime";
import type {
  ApplyDirectionRefreshInput,
  DirectionRefreshProposal,
  DirectionRefreshResult,
} from "@/lib/sonder/service";
import type { ActionResult } from "@/lib/sonder/types";

export async function proposeDirectionRefreshAction(
  answers: unknown,
): Promise<ActionResult<DirectionRefreshProposal>> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const proposal = await service.proposeDirectionRefresh(user.id, answers);
    return { ok: true, data: proposal };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("proposeDirectionRefreshAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not draft refreshed Content Directions. Check your connection and try again.",
    };
  }
}

export async function applyDirectionRefreshAction(
  input: unknown,
): Promise<ActionResult<DirectionRefreshResult>> {
  const user = await requireUser();

  try {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Refresh choices must be submitted together.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const result = await service.applyDirectionRefresh(
      user.id,
      input as ApplyDirectionRefreshInput,
    );

    revalidatePath("/settings");
    revalidatePath("/today");
    revalidatePath("/onboarding");
    revalidatePath("/journal");
    revalidatePath("/analytics");
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("applyDirectionRefreshAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not save your refreshed Content Directions. Nothing was changed — please try again.",
    };
  }
}
