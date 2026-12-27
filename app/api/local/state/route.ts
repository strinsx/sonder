import { connection, NextResponse } from "next/server";

import { getLocalRepository } from "@/lib/sonder/local-runtime";
import { LOCAL_CREATOR_USER, isLocalMode } from "@/lib/supabase/config";

/**
 * Local/e2e-only state inspection seam used to verify persisted embeddings,
 * Rejection history, and passed-card eligibility. Disabled outside local mode
 * and SONDER_E2E_RESET=1.
 */
export async function GET() {
  await connection();
  if (!isLocalMode() || process.env.SONDER_E2E_RESET !== "1") {
    return new NextResponse("Not Found", { status: 404 });
  }

  const repo = getLocalRepository();
  const creatorId = LOCAL_CREATOR_USER.id;
  const [cards, commitments, rejectionEvents, dayOutcomes] = await Promise.all(
    [
      repo.listIdeaCardsForCreator(creatorId),
      repo.listCommitments(creatorId),
      repo.listRejectionEvents(creatorId),
      repo.listDayOutcomes(creatorId),
    ],
  );
  return NextResponse.json({
    cards,
    commitments,
    rejectionEvents,
    dayOutcomes,
  });
}
