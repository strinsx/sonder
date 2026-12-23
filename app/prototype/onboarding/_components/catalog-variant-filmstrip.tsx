"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { animate, motion, useMotionValue } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  RefreshCw,
  X,
} from "lucide-react";
import { DialogClose } from "@/components/ui/dialog";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { PlatformIcon } from "./platform-icon";
import {
  directionGenerationState,
  generationStageLabel,
  useIdeaDeck,
  type CatalogIdea,
  type CatalogVariantProps,
} from "./content-catalog-shared";

// Variant B — "Filmstrip": a horizontal editorial shelf. The active idea sits
// center stage while its neighbors peek in from both sides, so browsing feels
// like moving through a catalog rather than flipping a single card.

const SPRING = { type: "spring" as const, stiffness: 280, damping: 32 };
const DRAG_SPRING = { type: "spring" as const, stiffness: 420, damping: 36 };

export function CatalogVariantFilmstrip({
  phase,
  progress,
  elapsedSeconds,
  ideas,
  directions,
  onReplay,
}: CatalogVariantProps) {
  const ready = phase === "ready";

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#f5f3ee] text-[#1f1d1a]">
      <header className="relative z-20 flex items-center justify-between border-b border-[#e3dfd6] bg-[#fbfaf7]/95 px-5 py-4 backdrop-blur sm:px-8">
        <div className="flex items-center gap-3">
          <span className="text-[15px] font-semibold tracking-[-0.02em]">
            sonder
          </span>
          <span className="h-4 w-px bg-[#dcd7cd]" aria-hidden="true" />
          <span className="text-xs text-[#7a756c]">Idea catalog</span>
        </div>
        <div className="flex items-center gap-2">
          {ready && (
            <button
              type="button"
              onClick={onReplay}
              title="Replay simulated generation"
              aria-label="Replay simulated generation"
              className="grid size-9 place-items-center rounded-full border border-[#dcd7cd] bg-white text-[#625d54] transition-colors hover:bg-[#f3f0e9] hover:text-[#1f1d1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
            >
              <RefreshCw className="size-4" />
            </button>
          )}
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close idea catalog"
              className="grid size-9 place-items-center rounded-full border border-[#dcd7cd] bg-white text-[#625d54] transition-colors hover:bg-[#f3f0e9] hover:text-[#1f1d1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
            >
              <X className="size-4" />
            </button>
          </DialogClose>
        </div>
      </header>

      {ready ? (
        <FilmstripDeck
          ideas={ideas}
          directions={directions}
        />
      ) : (
        <FilmstripLoading
          progress={progress}
          elapsedSeconds={elapsedSeconds}
          directions={directions}
        />
      )}
    </div>
  );
}

function FilmstripDeck({
  ideas,
  directions,
}: {
  ideas: CatalogIdea[];
  directions: CatalogVariantProps["directions"];
}) {
  const { index, goNext, goPrev } = useIdeaDeck(ideas.length, true);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startBase: number } | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const update = () => setViewportWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const compact = viewportWidth > 0 && viewportWidth < 640;
  const gap = compact ? 16 : 24;
  const cardWidth =
    viewportWidth > 0
      ? Math.min(520, Math.max(276, viewportWidth * (compact ? 0.8 : 0.6)))
      : 320;
  const centeredOffset = (viewportWidth - cardWidth) / 2;
  const baseX = viewportWidth
    ? centeredOffset - index * (cardWidth + gap)
    : 0;

  const x = useMotionValue(baseX);

  useEffect(() => {
    const controls = animate(x, baseX, SPRING);
    return () => controls.stop();
  }, [baseX, x]);

  function snapBack() {
    animate(x, baseX, DRAG_SPRING);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startBase: x.get() };
    setDragging(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = event.clientX - drag.startX;
    x.set(drag.startBase + delta * 0.92);
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDragging(false);
    const delta = event.clientX - drag.startX;
    const threshold = Math.min(110, cardWidth * 0.2);

    if (delta < -threshold && index < ideas.length - 1) {
      goNext();
      return;
    }
    if (delta > threshold && index > 0) {
      goPrev();
      return;
    }
    snapBack();
  }

  function cancelDrag() {
    dragRef.current = null;
    setDragging(false);
    snapBack();
  }

  return (
    <>
      <div className="relative z-10 flex items-center justify-between gap-4 px-5 pt-5 sm:px-8">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#8a857b]">
            Today’s Content Ideas
          </p>
          <p className="font-mono text-[11px] text-[#8a857b]">
            {String(index + 1).padStart(2, "0")} /{" "}
            {String(ideas.length).padStart(2, "0")}
          </p>
        </div>
      </div>

      <Progress
        value={((index + 1) / ideas.length) * 100}
        aria-label="Position in today’s idea catalog"
        className="relative z-10 mx-auto mt-3 h-px w-full max-w-5xl bg-[#e3dfd6] [&_[data-slot=progress-indicator]]:bg-[#c96b43]"
      />

      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={cancelDrag}
        className={cn(
          "relative z-10 flex min-h-0 flex-1 touch-pan-y select-none items-center overflow-hidden",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <motion.div
          style={{ x, gap }}
          className="flex items-stretch will-change-transform"
        >
          {ideas.map((idea, ideaIndex) => {
            const active = ideaIndex === index;
            const directionNumber = Math.max(
              1,
              directions.findIndex((item) => item.id === idea.directionId) + 1,
            );
            return (
              <article
                key={idea.id}
                aria-hidden={!active}
                style={{ width: cardWidth }}
                className={cn(
                  "flex min-h-[344px] shrink-0 flex-col rounded-[26px] border bg-white p-5 transition-[transform,opacity,box-shadow,border-color] duration-300 sm:min-h-[420px] sm:p-8",
                  active
                    ? "scale-100 border-[#dcd7cd] opacity-100 shadow-[0_24px_60px_rgba(31,29,26,0.10)]"
                    : "scale-[0.94] border-[#e7e2d9] opacity-45 shadow-none",
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex min-w-0 items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#c96b43]">
                    <span className="font-mono">
                      {String(directionNumber).padStart(2, "0")}
                    </span>
                    <span className="truncate">{idea.directionName}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e3dfd6] bg-[#fbfaf7] px-2.5 py-1 text-[10px] font-medium text-[#625d54]">
                    <PlatformIcon platform={idea.platform} className="size-3.5" />
                    {idea.platform}
                  </span>
                </div>

                <p className="mt-5 text-[22px] font-semibold leading-[1.16] tracking-[-0.025em] sm:mt-7 sm:text-[31px]">
                  {idea.hook}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[#6b665d]">
                  {idea.angle}
                </p>

                <div className="mt-auto flex items-center justify-between gap-4 border-t border-[#ece8e1] pt-4">
                  <span className="rounded-full bg-[#fbf1eb] px-3 py-1 text-[11px] font-medium text-[#a65030]">
                    {idea.format}
                  </span>
                  <span className="text-[11px] text-[#9a948a]">
                    {active ? "Drag left or right" : ""}
                  </span>
                </div>
              </article>
            );
          })}
        </motion.div>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 pb-24 pt-3 sm:px-8">
        <button
          type="button"
          onClick={goNext}
          disabled={index >= ideas.length - 1}
          aria-label="Next Content Idea (swipe left)"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-[#dcd7cd] bg-white text-[#4f4a43] transition-colors hover:bg-[#f3f0e9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30 disabled:pointer-events-none disabled:opacity-30"
        >
          <ArrowLeft className="size-4" />
        </button>
        <div className="min-w-0 text-center">
          <p className="text-xs font-medium text-[#6b665d]">
            Swipe left for next · swipe right to go back
          </p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-[#9a948a]">
            or use ← →
          </p>
        </div>
        <button
          type="button"
          onClick={goPrev}
          disabled={index <= 0}
          aria-label="Previous Content Idea (swipe right)"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-[#dcd7cd] bg-white text-[#4f4a43] transition-colors hover:bg-[#f3f0e9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30 disabled:pointer-events-none disabled:opacity-30"
        >
          <ArrowRight className="size-4" />
        </button>
      </div>
    </>
  );
}

function FilmstripLoading({
  progress,
  elapsedSeconds,
  directions,
}: {
  progress: number;
  elapsedSeconds: number;
  directions: CatalogVariantProps["directions"];
}) {
  return (
    <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="border-b border-[#e3dfd6] bg-[#fbfaf7]">
        <div className="mx-auto w-full max-w-5xl px-5 py-4 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#4f4a43]">
              <Spinner className="size-4 text-[#c96b43]" aria-label="Generating Content Ideas" />
              <span className="truncate" role="status" aria-live="polite">
                {generationStageLabel(progress)}…
              </span>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-[#8a857b]">
              {progress}% · {elapsedSeconds}s
            </span>
          </div>
          <Progress
            value={progress}
            aria-label="Generating Content Ideas"
            className="mt-3 h-1.5 bg-[#e8e3da] [&_[data-slot=progress-indicator]]:bg-[#c96b43]"
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-5 py-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#c96b43]">
          Building your catalog
        </p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
          A shelf worth browsing takes shape one idea at a time.
        </h2>
        <p className="mt-2 max-w-lg text-center text-sm leading-relaxed text-[#6b665d]">
          Sonder is drafting ideas across your {directions.length} Content
          Directions and checking each one against your voice.
        </p>

        <Marker
          variant="separator"
          className="mt-4 w-full max-w-sm text-[11px] text-[#8a857b]"
        >
          <MarkerIcon>
            <Clock3 />
          </MarkerIcon>
          <MarkerContent>Usually takes 10–20 seconds</MarkerContent>
        </Marker>

        <div
          className="mt-6 flex w-full max-w-5xl items-stretch justify-center gap-4 overflow-hidden sm:gap-6"
          aria-hidden="true"
        >
          {[0, 1, 2].map((slot) => (
            <div
              key={slot}
              className={cn(
                "flex h-[260px] shrink-0 flex-col rounded-[26px] border border-[#e6e1d8] bg-white p-5 sm:h-[300px] sm:p-7",
                slot === 1
                  ? "w-[76vw] max-w-[380px] animate-pulse shadow-[0_18px_44px_rgba(31,29,26,0.07)]"
                  : "hidden w-[300px] opacity-40 sm:flex",
              )}
            >
              <div className="flex items-center justify-between">
                <div className="h-2.5 w-28 rounded-full bg-[#eeeae3]" />
                <div className="h-5 w-20 rounded-full bg-[#f3f0ea]" />
              </div>
              <div className="mt-8 h-4 w-11/12 rounded-full bg-[#e8e3da]" />
              <div className="mt-2.5 h-4 w-8/12 rounded-full bg-[#e8e3da]" />
              <div className="mt-5 h-2.5 w-full rounded-full bg-[#f1ede6]" />
              <div className="mt-2 h-2.5 w-9/12 rounded-full bg-[#f1ede6]" />
              <div className="mt-auto flex items-center justify-between border-t border-[#f0ece5] pt-4">
                <div className="h-6 w-20 rounded-full bg-[#f7e8df]" />
                <div className="h-2.5 w-16 rounded-full bg-[#eeeae3]" />
              </div>
            </div>
          ))}
        </div>

        <ul className="mt-5 flex max-w-2xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {directions.map((direction, directionIndex) => {
            const state = directionGenerationState(
              progress,
              directionIndex,
              directions.length,
            );
            return (
              <li
                key={direction.id}
                className={cn(
                  "inline-flex items-center gap-1.5 text-[11px]",
                  state === "done" && "text-[#5f7a55]",
                  state === "active" && "font-medium text-[#a65030]",
                  state === "waiting" && "text-[#a39d92]",
                )}
              >
                {state === "done" && <Check className="size-3.5" />}
                {state === "active" && <Spinner className="size-3.5" />}
                {state === "waiting" && (
                  <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                )}
                {direction.name}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
