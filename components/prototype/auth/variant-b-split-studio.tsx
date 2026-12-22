"use client"

import GradientWaves from "@/components/GradientWaves"
import { Field, FieldGroup } from "@/components/ui/field"

import {
  GoogleOAuthButton,
  OAuthStubNotice,
  SonderMark,
  useGoogleOAuthStub,
} from "./google-oauth"

/**
 * Variant B - "Split studio".
 * A dark brand stage with a sample idea card on the left, and a calm,
 * task-focused signup stage on the right.
 */
export function SplitStudioVariant() {
  const { status, start } = useGoogleOAuthStub()

  return (
    <main className="min-h-svh bg-background text-[#2b2437] lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <section className="relative isolate flex flex-col overflow-hidden bg-[#2a2336] px-6 py-7 text-[#fffaf2] sm:px-10 lg:min-h-svh lg:px-14 lg:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <GradientWaves
            horizonColor="#5b2947"
            waveColor="#f07a3c"
            crestColor="#ffe3c2"
            backgroundColor="transparent"
            speed={0.32}
            amplitude={2.4}
            waveScale={0.6}
            waveRatio={0.9}
            swell={34}
            turbulence={20}
            tilt={64}
            zoom={1.25}
            height={6.2}
            fogDepth={15}
            relief={0.9}
            lightAngle={118}
            sheen={0.3}
            brightness={1.25}
            opacity={1}
            grain={0.2}
            quality="medium"
            dpr={1.75}
            parallaxStrength={0.45}
            mouseStrength={0.5}
            style={{ position: "absolute", inset: 0 }}
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(42,35,54,0.46)_0%,rgba(42,35,54,0.06)_28%,rgba(42,35,54,0.08)_58%,rgba(42,35,54,0.52)_100%)]" />
        </div>

        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#fffaf2]">
            <SonderMark className="size-9" />
          </span>
          <span className="font-heading text-lg font-semibold tracking-[-0.02em]">
            Sonder
          </span>
        </div>

        <div className="flex flex-1 flex-col justify-center py-9 sm:py-12 lg:py-8">
          <p className="text-[11px] font-semibold tracking-[0.22em] text-[#f5b37c] uppercase">
            For solo creators
          </p>
          <h1 className="mt-4 max-w-xl font-heading text-4xl leading-[1.02] font-semibold tracking-[-0.045em] sm:text-5xl xl:text-[4.15rem]">
            You already know things{" "}
            <span className="font-serif font-normal tracking-[-0.02em] text-[#f5b37c] italic">
              worth sharing.
            </span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#fffaf2]/65">
            Sonder turns what you know into a daily deck of content ideas, then
            helps you publish one before the day slips away.
          </p>

          <div className="relative mt-9 hidden h-56 max-w-md sm:block">
            <div
              aria-hidden="true"
              className="absolute inset-x-8 top-1 h-44 rotate-[3deg] rounded-2xl border border-white/10 bg-[#3b304d]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-4 top-1 h-44 -rotate-[2deg] rounded-2xl border border-white/10 bg-[#483b5d]"
            />
            <article className="absolute inset-x-0 top-2 rounded-2xl bg-[#fffaf2] p-5 text-[#2b2437] shadow-[0_26px_60px_-24px_rgba(0,0,0,0.75)]">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-[#9a6175] uppercase">
                  Content direction
                </p>
                <span className="rounded-full bg-[#f8dfcd] px-2.5 py-1 text-[10px] font-semibold text-[#8b4d2e]">
                  Sample idea
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold">
                Calm systems for busy brains
              </p>
              <p className="mt-2 font-serif text-[1.35rem] leading-snug tracking-[-0.01em] text-[#2b2437]">
                The 20-minute weekly reset that replaced my to-do list.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#6f6578]">
                <span className="rounded-full border border-[#e5d9cb] px-2.5 py-1">
                  Short video
                </span>
                <span className="rounded-full border border-[#e5d9cb] px-2.5 py-1">
                  Instagram
                </span>
              </div>
            </article>
          </div>
        </div>

      </section>

      <section className="relative flex flex-col bg-background px-6 pt-7 pb-24 text-[#2b2437] sm:px-10 lg:min-h-svh lg:px-14 lg:pt-10 lg:pb-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,#f8dcc5_0%,transparent_38%)] opacity-80"
        />

        <div className="relative flex flex-1 items-center justify-center py-10 lg:py-12">
          <div className="w-full max-w-md">
            <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-[#a44f32] uppercase">
              <span className="size-1.5 rounded-full bg-[#e56b34]" />
              Start your daily deck
            </p>
            <h2 className="mt-3 font-heading text-[2.15rem] leading-[1.05] font-bold tracking-[-0.04em] sm:text-[2.6rem]">
              Create your account
            </h2>
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-[#6f6578]">
              Continue with Google. We use it to save your Deck, Content
              Journal, and Weekly Quota.
            </p>

            <form
              className="mt-8"
              onSubmit={(event) => {
                event.preventDefault()
                start()
              }}
            >
              <FieldGroup className="gap-3">
                <Field>
                  <GoogleOAuthButton
                    status={status}
                    onClick={start}
                    className="h-12 rounded-xl bg-[#2b2437] text-[#fffaf2] shadow-[0_18px_34px_-18px_rgba(43,36,55,0.8)] hover:bg-[#3a3049]"
                  />
                  <OAuthStubNotice status={status} />
                </Field>
              </FieldGroup>
            </form>

          </div>
        </div>

        <p className="relative text-center text-xs leading-relaxed text-[#8a7f93] lg:text-left">
          By continuing, you agree to Sonder&apos;s{" "}
          <a
            href="#"
            onClick={(event) => event.preventDefault()}
            className="font-medium text-[#5e536a] underline underline-offset-3 hover:text-[#2b2437]"
          >
            Terms of Service
          </a>{" "}
          and{" "}
          <a
            href="#"
            onClick={(event) => event.preventDefault()}
            className="font-medium text-[#5e536a] underline underline-offset-3 hover:text-[#2b2437]"
          >
            Privacy Policy
          </a>
          .
        </p>
      </section>
    </main>
  )
}
