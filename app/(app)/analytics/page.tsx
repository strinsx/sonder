import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";

import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";
import { requireOnboardedProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Analytics",
};

export const instant = false;

export default async function AnalyticsPage() {
  await requireOnboardedProfile();
  return (
    <>
      <PageIntro
        kicker="Analytics"
        title="Published against your Weekly Quota."
        description="See how this Monday–Sunday week is tracking, revisit past weeks, and spot which Content Directions are turning into Published work."
      />
      <PlaceholderPanel
        icon={BarChart3}
        title="Weekly progress"
        description="Current-week Published counts, your Weekly Quota, past-week history, and per-Content-Direction totals will appear here."
      />
    </>
  );
}
