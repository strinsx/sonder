import type { Metadata } from "next";

import { GoogleIcon } from "@/components/sonder/google-icon";
import { PageIntro } from "@/components/sonder/page-intro";
import { SettingsAccount } from "@/components/sonder/settings-account";
import { SettingsDirectionRefresh } from "@/components/sonder/settings-direction-refresh";
import { SettingsInstallApp } from "@/components/sonder/settings-install-app";
import { SettingsLanguage } from "@/components/sonder/settings-language";
import { SettingsPushReminders } from "@/components/sonder/settings-push-reminders";
import { SettingsSection } from "@/components/sonder/settings-section";
import { SettingsWeeklyQuota } from "@/components/sonder/settings-weekly-quota";
import { requireOnboardedProfile } from "@/lib/auth";
import { effectiveLanguage } from "@/lib/sonder/language";
import { getSonderService } from "@/lib/sonder/runtime";

export const metadata: Metadata = {
  title: "Settings",
};

export const instant = false;

export default async function SettingsPage() {
  const { user, profile } = await requireOnboardedProfile();
  const displayName = profile.name ?? user.name ?? profile.email;
  const initial = displayName.charAt(0).toUpperCase();
  const matchedLanguage = effectiveLanguage(profile.language, profile.answers);
  const service = await getSonderService();
  const refreshState = await service.getDirectionRefreshState(profile.id);
  const activeDirections = refreshState.activeDirections;
  const analytics = await service.getAnalytics(user.id, {
    timezone: profile.timezone ?? "UTC",
  });
  const currentWeek = analytics.currentWeek;
  const pushSubscriptions = await service.listPushSubscriptions(profile.id);
  const remindersSummary =
    pushSubscriptions.length === 0
      ? "Reminders off"
      : `Reminders enabled on ${pushSubscriptions.length} ${
          pushSubscriptions.length === 1 ? "device" : "devices"
        }`;
  const publicVapidKey = (
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    ""
  ).trim();

  return (
    <div className="mx-auto max-w-3xl" data-testid="settings-ledger">
      <PageIntro
        kicker="Settings"
        title="Your Sonder setup."
        description="Five things shape every Deck and your Content Journal. Each change asks for confirmation, then applies immediately."
      />

      <SettingsSection
        number="01"
        kicker="Content Directions"
        title="The lanes every Deck is built from."
        description="Keep three to five. Refresh reopens your pre-filled questions and proposes a new set for you to keep or replace."
        value={`${activeDirections.length} active`}
      >
        <SettingsDirectionRefresh
          initialAnswers={refreshState.answers}
          initialLanguage={refreshState.language}
          initialActiveDirections={refreshState.activeDirections}
          initialRetiredDirections={refreshState.retiredDirections}
        />
      </SettingsSection>

      <SettingsSection
        number="02"
        kicker="Language"
        title="Which language should Sonder write in?"
        description="Applies to Content Directions, Content Ideas, replacements, and future Decks."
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
          initialPublishedCount={currentWeek.publishedCount}
          weekStart={currentWeek.weekStart}
          weekEnd={currentWeek.weekEnd}
        />
      </SettingsSection>

      <SettingsSection
        number="04"
        kicker="Reminders & app"
        title="Stay gentle, not naggy."
        description="Sonder sends two push reminders for an active Commitment: one when you lock a Content Idea, and one about three hours before midnight if it is still unresolved."
        value={remindersSummary}
      >
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          <SettingsPushReminders
            initialSubscriptions={pushSubscriptions.map((subscription) => ({
              id: subscription.id,
              endpoint: subscription.endpoint,
              createdAt: subscription.createdAt,
            }))}
            initialRemindersEnabled={profile.remindersEnabled}
            vapidPublicKey={publicVapidKey}
          />
          <SettingsInstallApp />
        </div>
      </SettingsSection>

      <SettingsSection
        number="05"
        kicker="Account"
        title="Signed in and portable."
        description="Your brief, Weekly Quota, and Content Journal belong to this Google account."
        value={
          <span className="inline-flex items-center">
            <GoogleIcon className="size-3.5" />
            <span className="sr-only">Google</span>
          </span>
        }
      >
        <SettingsAccount
          displayName={displayName}
          email={profile.email}
          initial={initial}
        />
      </SettingsSection>

      <p
        data-testid="settings-footer"
        className="mt-8 border-t border-border pt-4 text-[11px] leading-relaxed text-muted-foreground"
      >
        Push reminders stay on only for the devices you enable, and on iPhone
        and iPad they require installing Sonder to your Home Screen first.
      </p>
    </div>
  );
}
