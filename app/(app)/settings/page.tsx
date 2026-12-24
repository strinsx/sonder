import type { Metadata } from "next";
import { LogOut, Settings } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { GoogleIcon } from "@/components/sonder/google-icon";
import { PageIntro } from "@/components/sonder/page-intro";
import { PlaceholderPanel } from "@/components/sonder/placeholder-panel";
import { Button } from "@/components/ui/button";
import { requireOnboardedProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Settings",
};

export const instant = false;

export default async function SettingsPage() {
  const { user, profile } = await requireOnboardedProfile();
  const displayName = profile.name ?? user.name ?? profile.email;
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <>
      <PageIntro
        kicker="Settings"
        title="Your Sonder setup."
        description="Shape the Content Directions, writing language, Weekly Quota, reminders, and account that sit behind every Deck."
      />

      <section className="mt-8 border-t border-border pt-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 font-mono text-[11px] text-primary">05</span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Account
              </p>
              <h2 className="mt-1 font-serif text-xl font-semibold tracking-tight text-foreground">
                Signed in with Google.
              </h2>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Your Content Directions, Weekly Quota, and Content Journal
                belong to this Google account.
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
            <GoogleIcon className="size-3.5" />
            Google
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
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
      </section>

      <PlaceholderPanel
        icon={Settings}
        title="Settings"
        description="Content Directions, language, Weekly Quota, and reminders and app settings will be managed here in upcoming slices."
      />
    </>
  );
}
