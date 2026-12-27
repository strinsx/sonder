import { NextResponse } from "next/server";

import { getLocalNow, setLocalNow } from "@/lib/sonder/local-runtime";
import { isLocalMode } from "@/lib/supabase/config";

/**
 * Local/e2e-only clock control seam used to verify future-Local-Day behavior
 * without waiting for midnight. Disabled outside local mode + e2e resets.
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
  const input =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

  try {
    if (input.now === null) {
      setLocalNow(null);
    } else if (typeof input.now === "string") {
      setLocalNow(input.now);
    } else if (
      typeof input.advanceDays === "number" &&
      Number.isFinite(input.advanceDays)
    ) {
      const next = new Date(
        getLocalNow().getTime() + input.advanceDays * 24 * 60 * 60 * 1000,
      );
      setLocalNow(next.toISOString());
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid clock timestamp." },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true, now: getLocalNow().toISOString() });
}
