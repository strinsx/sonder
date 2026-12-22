"use client"

import { ArrowRight, Sparkles } from "lucide-react"

import { cn } from "@/lib/utils"

import {
  GoogleOAuthButton,
  OAuthStubNotice,
  SonderMark,
  useGoogleOAuthStub,
} from "./google-oauth"

const SAMPLE_IDEAS = [
  {
    direction: "Designing a slower studio",
    hook: "What I stopped measuring to make better work.",
    format: "Carousel",
    platform: "LinkedIn",
    accent: "#e6dcf5",
    className: "top-[2%] left-0 z-10 -rotate-[8deg]",
  },
  {
    direction: "Lessons from solo building",
    hook: "Three things I'd tell myself before launching.",
    format: "Essay",
    platform: "Substack",
    accent: "#f7e2a6",
    className: "top-[23%] right-0 z-10 rotate-[7deg]",
  },
  {
    direction: "Calm systems for busy brains",
    hook: "The 20-minute weekly reset that replaced my to-do list.",
    format: "Short video",
    platform: "Instagram",
    accent: "#f9d8be",
    className: "bottom-0 left-1/2 z-20 -translate-x-1/2 -rotate-[2deg]",
  },
]

/**
 * Variant C - "Deck sheet".
 * An editorial cover with a fan of sample idea cards and a wide, separate
 * signup rail along the bottom. No centered card, no split dark panel.
 */
export function DeckSheetVariant() {
  const { status, start } = useGoogleOAuthStub()

  function startFromHeader() {
    start()
    document
      .getElementById("auth-rail")
      ?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f5ecdf] text-[#2b2437]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-36 -right-44 size-[38rem] rounded-full bg-[#f5a25d]/40 blur-3xl" />
        <div className="absolute -bottom-56 -left-36 size-[34rem] rounded-full bg-[#d7c8ec]/45 blur-3xl" />
        <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,rgba(43,36,55,0.05)_1px,transparent_1px)] [background-size:72px_100%] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
      </div>

      <div className="relative mx-auto flex min-h-svh w-full max-w-[90rem] flex-col px-5 pb-24 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between py-6 lg:py-7">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#2b2437]">
              <SonderMark className="size-9" />
            </span>
            <span className="font-heading text-lg font-semibold tracking-[-0.02em]">
              Sonder
            </span>
            <span className="ml-2 hidden rounded-full border border-[#2b243722] px-2.5 py-1 text-[10px] font-semibold tracking-[0.18em] text-[#7a7084] uppercase sm:inline">
              Daily idea deck
            </span>
          </div>

          <button
            type="button"
            onClick={startFromHeader}
            className="group inline-flex items-center gap-1.5 rounded-full border border-[#2b243726] bg-[#fffaf2]/70 px-4 py-2 text-[13px] font-semibold text-[#2b2437] backdrop-blur transition-colors hover:border-[#2b2437] hover:bg-[#fffaf2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c65d3b]"
          >
            Sign in
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </button>
        </header>

        <section className="grid flex-1 items-center gap-8 py-6 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-6 lg:py-0">
          <div className="relative z-10">
            <p className="flex items-center gap-2.5 text-[11px] font-semibold tracking-[0.22em] text-[#a44f32] uppercase">
              <span className="h-px w-8 bg-[#c65d3b]" />
              One good idea. Every day.
            </p>
            <h1 className="mt-5 font-heading text-[3.35rem] leading-[0.92] font-semibold tracking-[-0.055em] sm:text-[4.5rem] xl:text-[5.5rem]">
              Stop staring at
              <br />
              a blank page.
              <br />
              <span className="font-serif font-normal tracking-[-0.035em] text-[#c65d3b] italic">
                Start publishing.
              </span>
            </h1>
            <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-[#655a70] sm:text-base">
              Sonder learns how you think, then serves up a fresh Deck of
              Content Ideas every day. Lock one, publish it, and log the win.
            </p>
          </div>

          <div className="relative mx-auto h-[25rem] w-full max-w-[31rem] sm:h-[28rem] lg:h-[27rem]">
            <div
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 size-[21rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f4b07d]/60"
            />

            <div className="absolute top-0 right-0 z-30 flex size-16 rotate-6 items-center justify-center rounded-full bg-[#2b2437] text-center text-[9px] leading-[1.25] font-bold tracking-[0.16em] text-[#fffaf2] uppercase shadow-[0_16px_28px_-16px_rgba(43,36,55,0.8)] sm:size-18">
              <span>
                <Sparkles className="mx-auto mb-1 size-3.5 text-[#f5a25d]" />
                Sample
                <br />
                deck
              </span>
            </div>

            {SAMPLE_IDEAS.map((idea, index) => (
              <article
                key={idea.direction}
                className={cn(
                  "absolute w-[15rem] rounded-[1.4rem] border border-[#2b24371a] bg-[#fffdf9] p-4 text-[#2b2437] shadow-[0_28px_55px_-30px_rgba(43,36,55,0.55)] sm:w-[17rem] sm:p-5 lg:w-[15rem] lg:p-4 xl:w-[17rem] xl:p-5",
                  idea.className
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[9px] font-bold tracking-[0.18em] text-[#8b7b95] uppercase">
                    <span
                      className="size-1.5 rounded-full"
                      style={{ backgroundColor: idea.accent }}
                    />
                    Content direction
                  </span>
                  <span className="font-serif text-xs text-[#b2a6bb] italic">
                    0{index + 1}
                  </span>
                </div>
                <p className="mt-2.5 text-sm leading-snug font-bold tracking-[-0.01em]">
                  {idea.direction}
                </p>
                <p className="mt-2 font-serif text-[1.15rem] leading-[1.25] tracking-[-0.01em] sm:text-[1.3rem] lg:text-[1.2rem] xl:text-[1.3rem]">
                  &ldquo;{idea.hook}&rdquo;
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[#655a70]">
                  <span
                    className="rounded-full px-2 py-1"
                    style={{ backgroundColor: idea.accent }}
                  >
                    {idea.format}
                  </span>
                  <span className="rounded-full border border-[#e5d9cb] px-2 py-1">
                    {idea.platform}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section
          id="auth-rail"
          className="relative z-20 mt-4 rounded-[1.75rem] border border-[#2b24371a] bg-[#fffaf2]/90 p-5 shadow-[0_30px_70px_-44px_rgba(43,36,55,0.55)] backdrop-blur sm:p-6 lg:mt-1 lg:p-7"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
            <div className="max-w-xl">
              <p className="text-[10px] font-semibold tracking-[0.2em] text-[#a44f32] uppercase">
                Your seat at the daily deck
              </p>
              <h2 className="mt-2 font-heading text-2xl leading-tight font-bold tracking-[-0.035em] sm:text-[1.75rem]">
                Start with Google. Get tomorrow&apos;s ideas.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#6f6578]">
                One click creates your account and takes you straight to the
                Onboarding Questions.
              </p>
            </div>

            <div className="w-full shrink-0 lg:w-[21rem]">
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  start()
                }}
              >
                <GoogleOAuthButton
                  status={status}
                  onClick={start}
                  className="h-12 rounded-full bg-[#2b2437] text-[#fffaf2] shadow-[0_16px_30px_-18px_rgba(43,36,55,0.85)] hover:bg-[#3a3049]"
                />
              </form>
              <OAuthStubNotice status={status} className="mt-3" />
            </div>
          </div>
        </section>

        <p className="relative z-10 mt-5 text-center text-xs leading-relaxed text-[#8a7f93]">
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
      </div>
    </main>
  )
}
