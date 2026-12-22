"use client"

import { useCallback, useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight } from "lucide-react"

import { AUTH_VARIANTS, type AuthVariantKey } from "./auth-variants"

export function AuthPrototypeSwitcher({
  current,
}: {
  current: AuthVariantKey
}) {
  // Never ship the prototype bar, its keyboard shortcuts, or variant
  // navigation into a production build.
  if (process.env.NODE_ENV === "production") return null

  return <DevAuthPrototypeSwitcher current={current} />
}

function DevAuthPrototypeSwitcher({ current }: { current: AuthVariantKey }) {
  const router = useRouter()
  const pathname = usePathname()
  const currentIndex = AUTH_VARIANTS.findIndex(
    (variant) => variant.key === current
  )
  const currentVariant = AUTH_VARIANTS[currentIndex] ?? AUTH_VARIANTS[0]

  const cycle = useCallback(
    (direction: 1 | -1) => {
      const nextIndex =
        (currentIndex + direction + AUTH_VARIANTS.length) %
        AUTH_VARIANTS.length
      const next = AUTH_VARIANTS[nextIndex]
      router.replace(`${pathname}?variant=${next.key}`, { scroll: false })
    },
    [currentIndex, pathname, router]
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
      if (event.altKey || event.ctrlKey || event.metaKey) return

      const target = event.target as HTMLElement | null
      if (
        target?.closest(
          "input, textarea, select, [contenteditable='true'], [role='textbox']"
        )
      ) {
        return
      }

      event.preventDefault()
      cycle(event.key === "ArrowRight" ? 1 : -1)
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [cycle])

  return (
    <nav
      aria-label="Prototype variant switcher"
      className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-[#1d1826]/95 p-1.5 text-white shadow-[0_18px_50px_-12px_rgba(29,24,38,0.65)] backdrop-blur"
    >
      <span className="ml-2 hidden items-center gap-1.5 text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase sm:inline-flex">
        <span className="size-1.5 rounded-full bg-[#f5a25d]" />
        Prototype
      </span>
      <button
        type="button"
        onClick={() => cycle(-1)}
        aria-label="Previous auth variant"
        className="ml-1 inline-flex size-8 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5a25d]"
      >
        <ArrowLeft className="size-4" />
      </button>
      <span
        aria-live="polite"
        className="min-w-38 px-1 text-center text-xs font-medium whitespace-nowrap sm:min-w-44 sm:text-[13px]"
      >
        <span className="font-semibold text-white">{currentVariant.key}</span>
        <span className="text-white/60"> ({currentVariant.name})</span>
      </span>
      <button
        type="button"
        onClick={() => cycle(1)}
        aria-label="Next auth variant"
        className="inline-flex size-8 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5a25d]"
      >
        <ArrowRight className="size-4" />
      </button>
      <span className="mr-2 hidden text-[11px] text-white/35 md:inline">
        use ← →
      </span>
    </nav>
  )
}
