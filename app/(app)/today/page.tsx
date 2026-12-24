import type { Metadata } from "next";
import { Sun } from "lucide-react";

import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";

export const metadata: Metadata = {
  title: "Today",
};

export default function TodayPage() {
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
