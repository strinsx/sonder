import type { Metadata } from "next";
import { Suspense } from "react";
import { BookOpen, Clock3, Sparkles } from "lucide-react";

import { SonderMark } from "@/components/sonder/brand";
import { GoogleSignInButton } from "@/components/sonder/google-sign-in-button";
import { SignInError } from "@/components/sonder/sign-in-error";

export const metadata: Metadata = {
  title: "Sign in",
};

const SIGN_IN_POINTS = [
  {
    icon: Sparkles,
    label: "A fresh Deck of Content Ideas every Local Day",
  },
  {
    icon: Clock3,
    label: "One Commitment with a Deadline at local midnight",
  },
  {
    icon: BookOpen,
    label: "Your Content Journal and Weekly Quota, synced across devices",
  },
] as const;

export default function SignInPage() {
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-6 py-12 text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-56 left-1/2 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,#f7b27c_0%,#fbe1c9_42%,transparent_70%)] opacity-65 blur-2xl" />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(43,36,55,0.09)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_68%)]" />
      </div>

      <div className="relative w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-card shadow-[0_14px_35px_-18px_rgba(43,36,55,0.5)] ring-1 ring-border">
            <SonderMark className="size-11" />
          </span>
          <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.18em] text-primary">
            Daily Content Ideas
          </p>
          <h1 className="mt-2 max-w-sm font-serif text-4xl font-semibold leading-tight tracking-tight text-foreground">
            One good idea, ready before the day starts.
          </h1>
          <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
            Sign in with Google to discover, lock, and publish one Content Idea
            each Local Day.
          </p>
        </div>

        <section
          aria-label="Sign in"
          className="mt-8 rounded-2xl border border-border bg-card/85 p-5 shadow-[0_28px_60px_-42px_rgba(43,36,55,0.5)] backdrop-blur"
        >
          <GoogleSignInButton />
          <Suspense fallback={null}>
            <SignInError />
          </Suspense>
          <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
            Google is the only sign-in option. No passwords to remember.
          </p>
        </section>

        <ul className="mt-7 space-y-3 px-1">
          {SIGN_IN_POINTS.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground"
            >
              <Icon
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              {label}
            </li>
          ))}
        </ul>

        <p className="mt-8 text-center text-xs leading-relaxed text-muted-foreground">
          Your Content Directions, Content Journal, and Weekly Quota stay
          attached to your Google account.
        </p>
      </div>
    </main>
  );
}
