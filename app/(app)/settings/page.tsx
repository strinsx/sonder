import type { Metadata } from "next";
import { Settings } from "lucide-react";

import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";

export const metadata: Metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return (
    <>
      <PageIntro
        kicker="Settings"
        title="Your Sonder setup."
        description="Shape the Content Directions, writing language, Weekly Quota, reminders, and account that sit behind every Deck."
      />
      <PlaceholderPanel
        icon={Settings}
        title="Settings"
        description="Content Directions, language, Weekly Quota, reminders and app install, and your Google account will be managed here."
      />
    </>
  );
}
