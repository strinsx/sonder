import { NextResponse } from "next/server";

import {
  getLocalNow,
  getLocalService,
} from "@/lib/sonder/local-runtime";
import { isLocalMode } from "@/lib/supabase/config";

/**
 * Local/e2e-only seam that runs the same scheduled job entry point as cron
 * using the controllable local clock. Disabled outside local mode + e2e.
 */
export async function POST() {
  if (!isLocalMode() || process.env.SONDER_E2E_RESET !== "1") {
    return new NextResponse("Not Found", { status: 404 });
  }

  const now = getLocalNow();
  try {
    const result = await getLocalService().runScheduledJobs(now);
    return NextResponse.json({
      ok: true,
      now: now.toISOString(),
      ...result,
    });
  } catch (error) {
    console.error("Local scheduled jobs failed", error);
    return NextResponse.json(
      { ok: false, error: "Scheduled jobs failed" },
      { status: 500 },
    );
  }
}
