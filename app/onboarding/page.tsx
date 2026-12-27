import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { BrandLink } from "@/components/sonder/brand";
import { GoogleIcon } from "@/components/sonder/google-icon";
import { OnboardingFlow } from "@/components/sonder/onboarding-flow";
import { getCurrentProfile } from "@/lib/auth";
import { getSonderService } from "@/lib/sonder/runtime";

export const metadata: Metadata = {
  title: "Onboarding",
};

export const instant = false;

export default async function OnboardingPage(): Promise<ReactNode> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/sign-in");
  if (profile.onboardedAt) redirect("/today");

  const service = await getSonderService();
  const activeDirections = await service.getActiveDirections(profile.id);

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-background/95 px-4 py-4 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <BrandLink />
          <span className="inline-flex min-w-0 items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
            <GoogleIcon className="size-3.5" />
            <span className="truncate">{profile.email}</span>
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            Setting up Sonder
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Shape the Content Directions behind your Deck.
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Choose your writing language and answer the five Onboarding
            Questions. We&apos;ll save them as you go, then propose 3–5 Content
            Directions and a Weekly Quota before your first Deck.
          </p>
        </div>

        <OnboardingFlow
          initialLanguage={profile.language}
          initialAnswers={profile.answers}
          initialDirections={activeDirections}
          initialQuota={profile.weeklyQuota}
        />
      </main>
    </div>
  );
}
