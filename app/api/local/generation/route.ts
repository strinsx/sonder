import { NextResponse } from "next/server";

import { setLocalGenerationSeam } from "@/lib/sonder/local-runtime";
import { isLocalMode } from "@/lib/supabase/config";

/**
 * Local/e2e-only seam to force one near-duplicate generation for verification
 * of embedding regeneration. Disabled outside local mode + SONDER_E2E_RESET=1.
 */
export async function POST(request: Request) {
  if (!isLocalMode() || process.env.SONDER_E2E_RESET !== "1") {
    return new NextResponse("Not Found", { status: 404 });
  }

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const seam = setLocalGenerationSeam(body);
  return NextResponse.json({ ok: true, seam });
}
