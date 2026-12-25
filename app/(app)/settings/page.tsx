import type { Metadata } from "next";
import { LogOut } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { GoogleIcon } from "@/components/sonder/google-icon";
import { PageIntro } from "@/components/sonder/page-intro";
import { SettingsDirectionRefresh } from "@/components/sonder/settings-direction-refresh";
import { SettingsLanguage } from "@/components/sonder/settings-language";
import { SettingsWeeklyQuota } from "@/components/sonder/settings-weekly-quota";
import { SettingsSection } from "@/components/sonder/settings-section";
import { Button } from "@/components/ui/button";
import { requireOnboardedProfile } from "@/lib/auth";
import { detectDominantLanguage } from "@/lib/sonder/language";
import { getSonderService } from "@/lib/sonder/runtime";

export const metadata: Metadata = {
  title: "Settings",
};

export const instant = false;

export default async function SettingsPage() {
  const { user, profile } = await requireOnboardedProfile();
  const displayName = profile.name ?? user.name ?? profile.email;
  const initial = displayName.charAt(0).toUpperCase();
  const matchedLanguage = detectDominantLanguage(profile.answers);
  const service = await getSonderService();
  const refreshState = await service.getDirectionRefreshState(profile.id);
  const activeDirections = refreshState.activeDirections;
  const currentWeek = await service.getCurrentWeekQuota(profile.id);

  return (
    <>
      <PageIntro
        kicker="Settings"
        title="Your Sonder setup."
        description="Control the Content Directions, writing language, Weekly Quota, reminders, and account that sit behind every Deck. Each change asks for confirmation, then applies immediately."
      />

      <SettingsSection
        number="01"
        kicker="Content Directions"
        title="The lanes every Deck is built from."
        description="Keep three to five active Content Directions. They stay stable and shape every future Deck."
        value={`${activeDirections.length} active`}
      >
        {activeDirections.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <ol className="divide-y divide-border">
              {activeDirections.map((direction, index) => (
                <li key={direction.id} className="flex gap-3 px-4 py-3.5">
                  <span className="pt-0.5 font-mono text-[10px] text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold tracking-tight text-foreground">
                      {direction.name}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {direction.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-background/60 px-4 py-3.5 text-sm leading-relaxed text-muted-foreground">
            No active Content Directions yet. Approve three to five during
            onboarding to shape your Deck.
          </div>
        )}

        <div className="mt-4">
          <SettingsDirectionRefresh
            initialAnswers={refreshState.answers}
            initialLanguage={refreshState.language}
            initialActiveDirections={refreshState.activeDirections}
            initialRetiredDirections={refreshState.retiredDirections}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        number="02"
        kicker="Language"
        title="Which language should Sonder write in?"
        description="Applies to Content Directions, Content Ideas, replacements, and future Decks. Defaults to the dominant language of your Onboarding Answers, or pick an explicit language."
        value={
          profile.language === "match_answers"
            ? `Match my answers · ${matchedLanguage}`
            : profile.language
        }
      >
        <SettingsLanguage
          initialLanguage={profile.language}
          matchedLanguage={matchedLanguage}
        />
      </SettingsSection>

      <SettingsSection
        number="03"
        kicker="Weekly Quota"
        title="How many pieces will you publish each week?"
        description="Pick from 1 to 7. Only Published entries count, and edits apply immediately to the current Monday–Sunday week."
        value={
          currentWeek.weeklyQuota === null
            ? "Not set"
            : `${currentWeek.weeklyQuota} / week`
        }
      >
        <SettingsWeeklyQuota
          initialQuota={currentWeek.weeklyQuota}
          weekStart={currentWeek.weekStart}
          weekEnd={currentWeek.weekEnd}
        />
      </SettingsSection>

      <SettingsSection
        number="05"
        kicker="Account"
        title="Signed in with Google."
        description="Your Content Directions, Weekly Quota, and Content Journal belong to this Google account."
        value="Google"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-sm font-semibold text-primary ring-1 ring-primary/20">
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {displayName}
              </p>
              <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                {profile.email}
                <span aria-hidden="true">·</span>
                <GoogleIcon className="size-3.5" />
                <span className="sr-only">Signed in with Google</span>
              </p>
            </div>
          </div>
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="outline"
              className="h-9 rounded-lg border-primary/30 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/15"
            >
              <LogOut aria-hidden="true" className="size-3.5" />
              Log out
            </Button>
          </form>
        </div>
      </SettingsSection>

      <p className="mt-8 border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
        Reminders &amp; app controls will join this Settings ledger in upcoming
        updates.
      </p>
    </>
  );
}
