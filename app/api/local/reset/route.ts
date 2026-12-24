import { NextResponse } from "next/server";

import { resetLocalRuntime } from "@/lib/sonder/local-runtime";
import { isLocalMode } from "@/lib/supabase/config";

export async function POST() {
  if (!isLocalMode() || process.env.SONDER_E2E_RESET !== "1") {
    return new NextResponse("Not Found", { status: 404 });
  }

  resetLocalRuntime();
  return NextResponse.json({ ok: true });
}
