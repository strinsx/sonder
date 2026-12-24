import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Compass } from "lucide-react";
import type { ReactNode } from "react";

import { BrandLink } from "@/components/sonder/brand";
import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";
import { getCurrentProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Onboarding",
};

export const instant = false;

export default async function OnboardingPage(): Promise<ReactNode> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.onboardedAt) redirect("/today");

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-background/95 px-4 py-4 backdrop-blur sm:px-6">
        <div className="mx-auto max-w-3xl">
          <BrandLink />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <PageIntro
          kicker="Onboarding"
          title="Shape the Content Directions behind your Deck."
          description="Answer the five Onboarding Questions, approve three to five Content Directions, and choose your Weekly Quota. Your setup is tied to your Google account."
        />
        <PlaceholderPanel
          icon={Compass}
          title="Onboarding is next"
          description="The language selector, five Onboarding Questions, Content Direction proposal, and Weekly Quota step will live here."
        />
      </main>
    </div>
  );
}
