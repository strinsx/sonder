"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { LoaderCircle, ShieldCheck } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type OAuthStatus = "idle" | "connecting" | "stubbed"

/**
 * Stand-in for the real Supabase Auth -> Google OAuth redirect.
 * The prototype only needs to show what the click feels like.
 */
export function useGoogleOAuthStub() {
  const [status, setStatus] = useState<OAuthStatus>("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function start() {
    if (status === "connecting") return
    if (timer.current) clearTimeout(timer.current)
    setStatus("connecting")
    timer.current = setTimeout(() => setStatus("stubbed"), 900)
  }

  return { status, start }
}

export function SonderMark({
  className,
  imageClassName,
}: {
  className?: string
  imageClassName?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-10 shrink-0 items-center justify-center overflow-hidden",
        className
      )}
    >
      <Image
        src="/sonder.png"
        alt=""
        width={56}
        height={56}
        className={cn("size-14 max-w-none", imageClassName)}
      />
    </span>
  )
}

export function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.07H2.18A10.96 10.96 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.83Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
        fill="#EA4335"
      />
    </svg>
  )
}

export function GoogleOAuthButton({
  status,
  onClick,
  className,
  children = "Continue with Google",
}: {
  status: OAuthStatus
  onClick: () => void
  className?: string
  children?: React.ReactNode
}) {
  const connecting = status === "connecting"

  return (
    <Button
      type="button"
      size="lg"
      onClick={onClick}
      disabled={connecting}
      aria-busy={connecting}
      className={cn(
        "h-11 w-full rounded-xl px-4 text-sm font-semibold shadow-none",
        className
      )}
    >
      {connecting ? (
        <LoaderCircle className="size-4 animate-spin" />
      ) : (
        <GoogleIcon className="size-[18px]" />
      )}
      {connecting ? "Connecting to Google..." : children}
    </Button>
  )
}

export function OAuthStubNotice({
  status,
  className,
}: {
  status: OAuthStatus
  className?: string
}) {
  if (status !== "stubbed") return null

  return (
    <Alert
      role="status"
      aria-live="polite"
      className={cn(
        "border-[#2b24371f] bg-white/75 px-3 py-2.5 text-left text-[#2b2437] backdrop-blur",
        className
      )}
    >
      <ShieldCheck />
      <AlertTitle className="text-[13px] font-semibold">
        OAuth stops here in the prototype
      </AlertTitle>
      <AlertDescription className="text-xs leading-relaxed text-[#6f6578]">
        In production this hands off to Google through Supabase Auth. No
        backend is connected to this screen.
      </AlertDescription>
    </Alert>
  )
}
