"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { SonderError } from "@/lib/sonder/errors";
import { getSonderService } from "@/lib/sonder/runtime";
import type { ActionResult } from "@/lib/sonder/types";

export async function subscribePushAction(
  subscription: unknown,
): Promise<
  ActionResult<{
    subscription: { id: string; endpoint: string; createdAt: string };
    remindersEnabled: boolean;
    subscriptionsRemaining: number;
  }>
> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const saved = await service.savePushSubscription(user.id, subscription);
    const savedSubscriptions = await service.listPushSubscriptions(user.id);

    revalidatePath("/settings");
    return {
      ok: true,
      data: {
        subscription: {
          id: saved.id,
          endpoint: saved.endpoint,
          createdAt: saved.createdAt,
        },
        remindersEnabled: true,
        subscriptionsRemaining: savedSubscriptions.length,
      },
    };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("subscribePushAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not enable push reminders. Please try again.",
    };
  }
}

export async function unsubscribePushAction(
  endpoint: unknown,
): Promise<
  ActionResult<{
    removed: boolean;
    subscriptionsRemaining: number;
    remindersEnabled: boolean;
  }>
> {
  const user = await requireUser();

  try {
    const service = await getSonderService();
    await service.ensureProfile(user);
    const result = await service.removePushSubscription(user.id, endpoint);

    revalidatePath("/settings");
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof SonderError) {
      return { ok: false, code: error.code, error: error.message };
    }
    console.error("unsubscribePushAction failed", error);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "We could not turn off push reminders. Please try again.",
    };
  }
}
