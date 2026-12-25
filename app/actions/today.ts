"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { SonderError } from "@/lib/sonder/errors";
import { getSonderService } from "@/lib/sonder/runtime";
import type { TodayState } from "@/lib/sonder/service";
import type { ActionResult, Deck } from "@/lib/sonder/types";

function timezoneOption(timezone: unknown): { timezone?: string } | undefined {
  if (timezone === undefined) return undefined;
  return { timezone: timezone as string };
}

export async function getTodayStateAction(
  timezone?: unknown,
): Promise<ActionResult<TodayState>> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const state = await service.getTodayState(
      user.id,
      timezone === undefined ? undefined : timezoneOption(timezone),
    );
    return { ok: true, data: state };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("getTodayStateAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not load today's Deck. Please try again.",
    };
  }
}

export async function reportTimezoneAction(
  timezone: unknown,
): Promise<ActionResult<{ timezone: string }>> {
  const user = await requireUser();

  try {
    if (typeof timezone !== "string" || timezone.trim().length === 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Timezone must be an IANA timezone identifier.",
      };
    }
    const service = await getSonderService();
    await service.ensureProfile(user);
    const profile = await service.reportTimezone(user.id, timezone);
    revalidatePath("/today");
    revalidatePath("/journal");
    revalidatePath("/analytics");
    return {
      ok: true,
      data: { timezone: profile.timezone ?? "UTC" },
    };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("reportTimezoneAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not update your timezone. Please try again.",
    };
  }
}

export async function updateLastViewedIndexAction(
  deckId: unknown,
  index: unknown,
): Promise<ActionResult<Deck>> {
  const user = await requireUser();

  try {
    if (typeof deckId !== "string" || deckId.trim().length === 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A Deck id is required.",
      };
    }
    const service = await getSonderService();
    await service.ensureProfile(user);
    const deck = await service.updateLastViewedIndex(
      user.id,
      deckId,
      index as number,
    );
    revalidatePath("/today");
    return { ok: true, data: deck };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("updateLastViewedIndexAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not save your place in today's Deck. Please try again.",
    };
  }
}

export async function startDeckAction(
  timezone?: unknown,
): Promise<ActionResult<TodayState>> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const state = await service.startDeck(
      user.id,
      timezone === undefined ? undefined : timezoneOption(timezone),
    );
    revalidatePath("/today");
    return { ok: true, data: state };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("startDeckAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not start today's Deck right now. Please try again.",
    };
  }
}

export async function lockIdeaAction(
  deckId: unknown,
  cardId: unknown,
  timezone?: unknown,
): Promise<ActionResult<TodayState>> {
  const user = await requireUser();

  try {
    if (typeof deckId !== "string" || deckId.trim().length === 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A Deck id is required to Lock a Content Idea.",
      };
    }
    if (typeof cardId !== "string" || cardId.trim().length === 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A Content Idea id is required to Lock a Content Idea.",
      };
    }
    if (timezone !== undefined && typeof timezone !== "string") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Timezone must be an IANA timezone identifier.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const state = await service.lockIdea(user.id, {
      deckId,
      cardId,
      timezone: timezone === undefined ? undefined : timezone.trim(),
    });
    revalidatePath("/today");
    revalidatePath("/journal");
    revalidatePath("/analytics");
    return { ok: true, data: state };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("lockIdeaAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not Lock this Content Idea right now. Nothing was changed — please try again.",
    };
  }
}

export async function rejectIdeaAction(
  commitmentId: unknown,
): Promise<ActionResult<TodayState>> {
  const user = await requireUser();

  try {
    if (
      typeof commitmentId !== "string" ||
      commitmentId.trim().length === 0
    ) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A Commitment id is required to reject this Content Idea.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const state = await service.rejectIdea(user.id, {
      commitmentId: commitmentId.trim(),
    });
    revalidatePath("/today");
    revalidatePath("/journal");
    revalidatePath("/analytics");
    return { ok: true, data: state };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("rejectIdeaAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not replace this Content Idea right now. Your current Content Idea is still locked — please try again.",
    };
  }
}

export async function publishCommitmentAction(
  commitmentId: unknown,
  noteOrLink?: unknown,
): Promise<ActionResult<TodayState>> {
  const user = await requireUser();

  try {
    if (
      typeof commitmentId !== "string" ||
      commitmentId.trim().length === 0
    ) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A Commitment id is required to mark it Published.",
      };
    }
    if (
      noteOrLink !== undefined &&
      noteOrLink !== null &&
      typeof noteOrLink !== "string"
    ) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A link or note must be text.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const state = await service.publishCommitment(user.id, {
      commitmentId,
      noteOrLink:
        typeof noteOrLink === "string" ? noteOrLink : undefined,
    });
    revalidatePath("/today");
    revalidatePath("/journal");
    revalidatePath("/analytics");
    return { ok: true, data: state };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("publishCommitmentAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not mark this Commitment Published right now. Nothing was changed — please try again.",
    };
  }
}

export async function skipDayAction(
  timezone?: unknown,
  commitmentId?: unknown,
): Promise<ActionResult<TodayState>> {
  const user = await requireUser();

  try {
    if (timezone !== undefined && typeof timezone !== "string") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Timezone must be an IANA timezone identifier.",
      };
    }
    if (
      commitmentId !== undefined &&
      commitmentId !== null &&
      typeof commitmentId !== "string"
    ) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A Commitment id must be text when provided.",
      };
    }

    const service = await getSonderService();
    await service.ensureProfile(user);
    const state = await service.skipDay(user.id, {
      timezone: timezone === undefined ? undefined : timezone.trim(),
      commitmentId:
        typeof commitmentId === "string" ? commitmentId : undefined,
    });
    revalidatePath("/today");
    revalidatePath("/journal");
    revalidatePath("/analytics");
    return { ok: true, data: state };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("skipDayAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        "We could not Skip today right now. Nothing was changed — please try again.",
    };
  }
}
