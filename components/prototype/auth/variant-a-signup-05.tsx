"use client"

import { Check, Sparkles } from "lucide-react"

import {
  Field,
  FieldDescription,
  FieldGroup,
} from "@/components/ui/field"

import {
  GoogleOAuthButton,
  OAuthStubNotice,
  SonderMark,
  useGoogleOAuthStub,
} from "./google-oauth"

/**
 * Variant A - "Signup 05".
 * The shadcn signup-05 block (centered logo, heading, single field stack,
 * social CTA, terms under the form), reduced to Sonder's Google-only flow.
 */
export function Signup05Variant() {
  const { status, start } = useGoogleOAuthStub()

  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-background px-6 pt-10 pb-28 text-[#2b2437] md:px-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute top-[-19rem] left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,#f7b27c_0%,#fbe1c9_42%,transparent_70%)] opacity-70 blur-2xl" />
        <div className="absolute inset-0 bg-[radial-gradient(#2b243714_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_12%,transparent_70%)]" />
      </div>

      <div className="relative w-full max-w-sm">
        <div className="flex flex-col gap-7">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              start()
            }}
          >
            <FieldGroup className="gap-6">
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-white shadow-[0_14px_35px_-18px_rgba(43,36,55,0.5)] ring-1 ring-[#2b243710]">
                  <SonderMark className="size-10" />
                </div>
                <div className="space-y-2">
                  <h1 className="font-heading text-[2rem] leading-tight font-bold tracking-[-0.04em] text-[#2b2437]">
                    Welcome to Sonder
                  </h1>
                  <FieldDescription className="mx-auto max-w-[19rem] text-balance text-[15px] leading-relaxed text-[#6f6578]">
                    Create your account and get a fresh deck of content ideas
                    every day.
                  </FieldDescription>
                </div>
              </div>

              <Field className="gap-3">
                <GoogleOAuthButton
                  status={status}
                  onClick={start}
                  className="h-11 rounded-xl bg-[#2b2437] text-[#fffaf2] shadow-[0_14px_28px_-16px_rgba(43,36,55,0.8)] hover:bg-[#3a3049]"
                />
                <FieldDescription className="text-center text-[13px] text-[#7a7084]">
                  Already have a Sonder account?{" "}
                  <button
                    type="button"
                    onClick={start}
                    className="font-semibold text-[#2b2437] underline decoration-[#e56b34]/50 decoration-2 underline-offset-4 transition-colors hover:decoration-[#e56b34] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e56b34]"
                  >
                    Sign in
                  </button>
                </FieldDescription>
                <OAuthStubNotice status={status} />
              </Field>
            </FieldGroup>
          </form>

          <div className="flex items-center justify-center gap-4 text-xs text-[#7a7084]">
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-[#c65d3b]" />
              No passwords
            </span>
            <span aria-hidden="true" className="size-1 rounded-full bg-[#cdbfd3]" />
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-[#c65d3b]" />
              Takes under a minute
            </span>
          </div>

          <FieldDescription className="px-2 text-center text-xs leading-relaxed text-[#8a7f93]">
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
          </FieldDescription>
        </div>
      </div>
    </main>
  )
}
