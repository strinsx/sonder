import { NextResponse } from "next/server";

import {
  getLocalPushProvider,
  getLocalRepository,
} from "@/lib/sonder/local-runtime";
import { LOCAL_CREATOR_USER, isLocalMode } from "@/lib/supabase/config";

function isEnabled(): boolean {
  return isLocalMode() && process.env.SONDER_E2E_RESET === "1";
}

/**
 * Local/e2e-only seam exposing recorded fake push deliveries, cancellations,
 * subscriptions, and reminder schedule state. Disabled outside local mode.
 */
export async function GET() {
  if (!isEnabled()) {
    return new NextResponse("Not Found", { status: 404 });
  }
  const push = getLocalPushProvider();
  const repo = getLocalRepository();
  const [subscriptions, reminders] = await Promise.all([
    repo.listPushSubscriptions(LOCAL_CREATOR_USER.id),
    repo.listCommitmentReminders(LOCAL_CREATOR_USER.id),
  ]);
  return NextResponse.json({
    ok: true,
    sent: push.sent,
    cancelled: push.cancelled,
    subscriptions,
    reminders,
  });
}

export async function DELETE() {
  if (!isEnabled()) {
    return new NextResponse("Not Found", { status: 404 });
  }
  getLocalPushProvider().reset();
  return NextResponse.json({ ok: true });
}
