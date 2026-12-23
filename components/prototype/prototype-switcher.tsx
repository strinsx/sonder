"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type PrototypeVariant = {
  key: string;
  name: string;
};

type PrototypeSwitcherProps = {
  variants: readonly PrototypeVariant[];
  current: string;
  onCycle: (direction: -1 | 1) => void;
  eyebrow?: string;
  /** Set false when arrow keys already drive something inside the prototype. */
  enableKeyboard?: boolean;
  /** Override the trailing instruction shown in the pill. */
  hint?: string;
};

/**
 * Floating variant switcher for UI prototypes.
 * Hidden in production builds, cycles with click or ← / → keys,
 * and never steals arrow keys from inputs.
 */
export function PrototypeSwitcher(props: PrototypeSwitcherProps) {
  if (process.env.NODE_ENV === "production") return null;
  return <SwitcherInner {...props} />;
}

function SwitcherInner({
  variants,
  current,
  onCycle,
  eyebrow = "Prototype",
  enableKeyboard = true,
  hint = "← → to flip",
}: PrototypeSwitcherProps) {
  useEffect(() => {
    if (!enableKeyboard) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      // A modal owns the keyboard while it is open. In the idea catalog the
      // arrow keys belong to Swipe Navigation, not to the outer switcher.
      if (
        document.querySelector(
          '[data-slot="dialog-content"][data-state="open"]',
        )
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      event.preventDefault();
      onCycle(event.key === "ArrowRight" ? 1 : -1);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enableKeyboard, onCycle]);

  const active = variants.find((variant) => variant.key === current) ?? variants[0];

  return (
    <div
      className="fixed bottom-4 left-1/2 z-[300] flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-950/95 p-1.5 text-white shadow-[0_12px_34px_rgba(0,0,0,0.38)] ring-1 ring-white/15 backdrop-blur"
      role="group"
      aria-label="Prototype variant switcher"
    >
      <button
        type="button"
        onClick={() => onCycle(-1)}
        className="grid size-8 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        aria-label="Previous prototype variant"
      >
        <ChevronLeft className="size-4" />
      </button>

      <div className="min-w-[178px] px-2 text-center leading-tight sm:min-w-[210px]">
        <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-white/45">
          {eyebrow} · {hint}
        </div>
        <div className="mt-0.5 text-[13px] font-medium">
          <span className="text-[#f0a078]">{active.key}</span>
          <span className="mx-1.5 text-white/30">·</span>
          <span>{active.name}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onCycle(1)}
        className="grid size-8 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        aria-label="Next prototype variant"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
