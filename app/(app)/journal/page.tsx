import type { Metadata } from "next";

import { JournalLedger } from "@/components/sonder/journal-ledger";
import { PageIntro } from "@/components/sonder/page-intro";
import { requireOnboardedProfile } from "@/lib/auth";
import { getSonderService } from "@/lib/sonder/runtime";

export const metadata: Metadata = {
  title: "Journal",
};

export const instant = false;

export default async function JournalPage() {
  const { user, profile } = await requireOnboardedProfile();
  const service = await getSonderService();
  const journal = await service.getJournal(user.id, {
    timezone: profile.timezone ?? "UTC",
  });

  return (
    <>
      <PageIntro
        kicker="Content Journal"
        title="Every Local Day, remembered."
        description="A day-by-day record of Published, Skipped, and Missed outcomes, the Content Idea and Content Direction you locked, and each Rejected idea along the way."
      />
      <JournalLedger journal={journal} />
    </>
  );
}
