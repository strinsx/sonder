import type { Metadata } from "next";
import { Sun } from "lucide-react";

import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";
import { requireOnboardedProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Today",
};

export const instant = false;

export default async function TodayPage() {
  await requireOnboardedProfile();
  return (
    <>
      <PageIntro
        kicker="Today"
        title="One idea, ready for today."
        description="Browse today's Deck of Content Ideas, lock a Commitment, and publish before your Deadline at local midnight."
      />
      <PlaceholderPanel
        icon={Sun}
        title="Today's Deck"
        description="Start generation, Swipe Navigation, and the Commitment timer will land here. Your Content Ideas will be shaped by the Content Directions you approve during onboarding."
      />
    </>
  );
}
