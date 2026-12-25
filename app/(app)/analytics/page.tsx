import type { Metadata } from "next";

import { AnalyticsOverview } from "@/components/sonder/analytics-overview";
import { PageIntro } from "@/components/sonder/page-intro";
import { requireOnboardedProfile } from "@/lib/auth";
import { getSonderService } from "@/lib/sonder/runtime";

export const metadata: Metadata = {
  title: "Analytics",
};

export const instant = false;

export default async function AnalyticsPage() {
  const { user, profile } = await requireOnboardedProfile();
  const service = await getSonderService();
  const analytics = await service.getAnalytics(user.id, {
    timezone: profile.timezone ?? "UTC",
  });

  return (
    <>
      <PageIntro
        kicker="Analytics"
        title="Published against your Weekly Quota."
        description="See how this Monday–Sunday week is tracking, revisit past weeks, and spot which Content Directions are turning into Published work."
      />
      <AnalyticsOverview analytics={analytics} />
    </>
  );
}
