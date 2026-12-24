import type { Metadata } from "next";
import { BookOpen } from "lucide-react";

import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";
import { requireOnboardedProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Journal",
};

export const instant = false;

export default async function JournalPage() {
  await requireOnboardedProfile();
  return (
    <>
      <PageIntro
        kicker="Content Journal"
        title="Every Local Day, remembered."
        description="A day-by-day record of Published, Skipped, and Missed outcomes, the Content Idea and Content Direction you locked, and each Rejected idea along the way."
      />
      <PlaceholderPanel
        icon={BookOpen}
        title="Your Content Journal"
        description="Your daily outcomes and timestamps will appear here once the Journal read model is connected. Historical entries snapshot the Content Direction name at the time you locked them."
      />
    </>
  );
}
