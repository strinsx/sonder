"use client";

import { useEffect } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BatteryFull,
  Clock3,
  RefreshCw,
  Signal,
  Wifi,
  X,
} from "lucide-react";
import { DialogClose } from "@/components/ui/dialog";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { PlatformIcon } from "./platform-icon";
import {
  generationStageLabel,
  useIdeaDeck,
  type CatalogIdea,
  type CatalogVariantProps,
} from "./content-catalog-shared";

// Variant A — "Stacked deck": one 9:16 phone-shaped Content Idea at a time,
// with the rest of the catalog stacked behind it like a deck of screens.

const PHONE_WIDTH = "min(88vw, 40dvh, 368px)";

const FORMAT_CUES: Record<string, string> = {
  "Short video":
    "Open on the hook in the first two seconds. Vertical, captioned, no slow intro.",
  Carousel:
    "Lead with the boldest slide. One idea per slide, and a save-worthy last frame.",
  Article:
    "Promise up top, skimmable steps, and one clear takeaway at the end.",
  "Long-form post":
    "Promise up top, skimmable sections, and one clear next step at the end.",
};

function formatCue(format: string) {
  return (
    FORMAT_CUES[format] ??
    "Keep one idea per piece, lead with the hook, and end with a clear next step."
  );
}

export function CatalogVariantStackedDeck({
  phase,
  progress,
  elapsedSeconds,
  ideas,
  directions,
  onReplay,
}: CatalogVariantProps) {
  const ready = phase === "ready";
  const { index, direction, goNext, goPrev } = useIdeaDeck(
    ideas.length,
    ready,
  );
  const idea = ideas[index];
  const directionNumber = Math.max(
    1,
    directions.findIndex((item) => item.id === idea.directionId) + 1,
  );
  const directionDescription = directions.find(
    (item) => item.id === idea.directionId,
  )?.description;
  const nextIdea = ideas[index + 1];

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#f7f2e9] text-[#2e2925]">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(214,147,110,0.22),_transparent_58%)]"
        aria-hidden="true"
      />

      <header className="relative z-20 flex items-center justify-between px-5 py-4 sm:px-8">
        <span className="font-serif text-[22px] font-semibold lowercase tracking-tight">
          sonder<span className="text-[#b45f3c]">.</span>
        </span>
        <div className="flex items-center gap-2">
          {ready && (
            <button
              type="button"
              onClick={onReplay}
              title="Replay simulated generation"
              aria-label="Replay simulated generation"
              className="grid size-10 place-items-center rounded-full border border-[#e4d9cb] bg-white/55 text-[#6f6458] transition-colors hover:bg-white hover:text-[#2e2925] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35"
            >
              <RefreshCw className="size-4" />
            </button>
          )}
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close idea catalog"
              className="grid size-10 place-items-center rounded-full border border-[#e4d9cb] bg-white/55 text-[#6f6458] transition-colors hover:bg-white hover:text-[#2e2925] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35"
            >
              <X className="size-4" />
            </button>
          </DialogClose>
        </div>
      </header>

      {ready ? (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col px-4 pb-24 sm:px-8">
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-1 pb-2">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#9a8f82]">
              Today’s idea catalog
            </span>
            <span className="font-mono text-[11px] text-[#8c8175]">
              {String(index + 1).padStart(2, "0")} /{" "}
              {String(ideas.length).padStart(2, "0")}
            </span>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="relative my-auto mb-8 w-fit">
              {nextIdea && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[2.7rem] border-[5px] border-[#2f2a25]/15 bg-[#2f2a25]/15 p-[5px]"
                  style={{
                    transform: "translateY(10px) scale(0.955)",
                    transformOrigin: "center bottom",
                  }}
                >
                  <div className="relative flex h-full flex-col overflow-hidden rounded-[2.1rem] bg-[#fbf7f0] px-5 pb-5 pt-7">
                    <span className="absolute left-1/2 top-2 h-1.5 w-11 -translate-x-1/2 rounded-full bg-[#2f2a25]/20" />
                    <div className="flex gap-1">
                      {Array.from({ length: ideas.length }).map((_, segmentIndex) => (
                        <span
                          key={segmentIndex}
                          className={cn(
                            "h-[2px] flex-1 rounded-full",
                            segmentIndex === index + 1
                              ? "bg-[#b45f3c]/45"
                              : segmentIndex <= index
                                ? "bg-[#b45f3c]/25"
                                : "bg-[#e9e0d3]",
                          )}
                        />
                      ))}
                    </div>
                    <div className="mt-5 h-2 w-20 rounded-full bg-[#eadfce]" />
                    <div className="mt-4 h-3 w-11/12 rounded-full bg-[#e8e3da]" />
                    <div className="mt-1.5 h-3 w-8/12 rounded-full bg-[#e8e3da]" />
                    <div className="mt-4 h-2 w-full rounded-full bg-[#f1ede6]" />
                    <div className="mt-1.5 h-2 w-10/12 rounded-full bg-[#f1ede6]" />
                    <div className="mt-1.5 h-2 w-6/12 rounded-full bg-[#f1ede6]" />
                    <div className="mt-auto h-14 rounded-2xl border border-[#efe7dc] bg-[#faf6ef]" />
                  </div>
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[2.7rem] border-[5px] border-[#2f2a25]/10 bg-[#2f2a25]/10"
                style={{
                  transform: `translateY(${nextIdea ? 20 : 10}px) scale(${nextIdea ? 0.91 : 0.955})`,
                  transformOrigin: "center bottom",
                }}
              />

              <AnimatePresence initial={false} custom={direction} mode="popLayout">
                <StackedIdeaCard
                  key={idea.id}
                  idea={idea}
                  index={index}
                  total={ideas.length}
                  directionNumber={directionNumber}
                  directionDescription={directionDescription}
                  direction={direction}
                  canPrev={index > 0}
                  canNext={index < ideas.length - 1}
                  onNext={goNext}
                  onPrev={goPrev}
                />
              </AnimatePresence>
            </div>
          </div>

          <div className="mx-auto mt-2 flex w-full max-w-md items-center justify-between gap-4">
            <button
              type="button"
              onClick={goNext}
              disabled={index >= ideas.length - 1}
              aria-label="Next Content Idea (swipe left)"
              className="grid size-11 shrink-0 place-items-center rounded-full border border-[#e0d4c4] bg-white/70 text-[#4b433b] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35 disabled:pointer-events-none disabled:opacity-30"
            >
              <ArrowLeft className="size-4" />
            </button>
            <div className="min-w-0 text-center">
              <p className="text-xs font-medium text-[#6f6458]">
                Swipe left for next · swipe right to go back
              </p>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-[#a19587]">
                or use ← →
              </p>
            </div>
            <button
              type="button"
              onClick={goPrev}
              disabled={index <= 0}
              aria-label="Previous Content Idea (swipe right)"
              className="grid size-11 shrink-0 place-items-center rounded-full border border-[#e0d4c4] bg-white/70 text-[#4b433b] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35 disabled:pointer-events-none disabled:opacity-30"
            >
              <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      ) : (
        <StackedDeckLoading
          progress={progress}
          elapsedSeconds={elapsedSeconds}
          directions={directions}
        />
      )}
    </div>
  );
}

function StackedIdeaCard({
  idea,
  index,
  total,
  directionNumber,
  directionDescription,
  direction,
  canPrev,
  canNext,
  onNext,
  onPrev,
}: {
  idea: CatalogIdea;
  index: number;
  total: number;
  directionNumber: number;
  directionDescription?: string;
  direction: "next" | "prev";
  canPrev: boolean;
  canNext: boolean;
  onNext: () => void;
  onPrev: () => void;
}) {
  const x = useMotionValue(direction === "next" ? 360 : -360);
  const rotate = useTransform(x, [-260, 0, 260], [-4.5, 0, 4.5]);
  const nextStamp = useTransform(x, [-130, -30, 0], [0.95, 0.25, 0]);
  const backStamp = useTransform(x, [0, 30, 130], [0, 0.25, 0.95]);

  useEffect(() => {
    const controls = animate(x, 0, {
      type: "spring",
      stiffness: 260,
      damping: 28,
    });
    return () => controls.stop();
  }, [x]);

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (info.offset.x < -68 && canNext) {
      onNext();
      return;
    }
    if (info.offset.x > 68 && canPrev) {
      onPrev();
      return;
    }
    animate(x, 0, { type: "spring", stiffness: 420, damping: 34 });
  }

  return (
    <motion.article
      layout={false}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.58}
      dragMomentum={false}
      onDragEnd={handleDragEnd}
      style={{ x, rotate, width: PHONE_WIDTH }}
      initial={{ scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{
        x: direction === "next" ? -580 : 580,
        rotate: direction === "next" ? -9 : 9,
        opacity: 0,
        transition: { duration: 0.22, ease: "easeIn" },
      }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
      className="relative z-10 aspect-[9/16] cursor-grab touch-pan-y select-none rounded-[2.7rem] border-[6px] border-[#2f2a25] bg-[#2f2a25] p-[5px] shadow-[0_30px_70px_rgba(73,53,35,0.28)] active:cursor-grabbing"
      aria-label={`${idea.hook}. Content Direction: ${idea.directionName}. Format: ${idea.format}. Platform: ${idea.platform}.`}
    >
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[2.1rem] bg-[#fffdf9] px-5 pb-3.5 pt-2 [container-type:inline-size]">
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-1.5 h-1.5 w-11 -translate-x-1/2 rounded-full bg-[#2f2a25]/75"
        />

        {/* Phone status bar */}
        <div
          className="mt-0.5 flex items-center justify-between text-[8.5px] font-semibold text-[#2e2925]/80"
          aria-hidden="true"
        >
          <span className="w-14 pl-1">9:41</span>
          <span className="flex items-center gap-1">
            <Signal className="size-2.5" strokeWidth={2.5} />
            <Wifi className="size-2.5" strokeWidth={2.5} />
            <BatteryFull className="size-3.5" strokeWidth={2} />
          </span>
        </div>

        <div className="mt-3 flex gap-1" aria-hidden="true">
          {Array.from({ length: total }).map((_, segmentIndex) => (
            <span
              key={segmentIndex}
              className={cn(
                "h-[2.5px] flex-1 rounded-full transition-colors duration-300",
                segmentIndex === index
                  ? "bg-[#b45f3c]"
                  : segmentIndex < index
                    ? "bg-[#b45f3c]/45"
                    : "bg-[#e9e0d3]",
              )}
            />
          ))}
        </div>

        <motion.span
          aria-hidden="true"
          style={{ opacity: nextStamp }}
          className="pointer-events-none absolute left-1/2 top-[47%] z-10 -translate-x-1/2 -translate-y-1/2 rotate-[-6deg] whitespace-nowrap rounded-full border-2 border-[#b45f3c] bg-[#fffdf9]/95 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#b45f3c]"
        >
          Next idea
        </motion.span>
        <motion.span
          aria-hidden="true"
          style={{ opacity: backStamp }}
          className="pointer-events-none absolute left-1/2 top-[47%] z-10 -translate-x-1/2 -translate-y-1/2 rotate-[6deg] whitespace-nowrap rounded-full border-2 border-[#8c8175] bg-[#fffdf9]/95 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#6f6458]"
        >
          Back
        </motion.span>

        {/* Direction + position */}
        <div className="mt-4 flex items-center justify-between gap-2 border-b border-[#f0e8dc] pb-2.5">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.13em] text-[#b45f3c]">
            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-[#f6ebe1] font-mono text-[8px] tracking-normal">
              {String(directionNumber).padStart(2, "0")}
            </span>
            <span className="truncate">{idea.directionName}</span>
          </span>
          <span className="shrink-0 font-mono text-[8.5px] tracking-[0.12em] text-[#a19587]">
            {String(index + 1).padStart(2, "0")} /{" "}
            {String(total).padStart(2, "0")}
          </span>
        </div>

        <h2
          className="mt-5 font-serif tracking-[-0.018em] text-[#2e2925]"
          style={{
            fontSize: "clamp(1.34rem, 8.6cqw, 2.15rem)",
            lineHeight: 1.1,
          }}
        >
          {idea.hook}
        </h2>

        <div className="mt-5">
          <p className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.18em] text-[#b45f3c]">
            <span className="h-px w-3 bg-[#d8a58e]" aria-hidden="true" />
            The angle
          </p>
          <p
            className="mt-2 leading-relaxed text-[#5f564c]"
            style={{ fontSize: "clamp(0.76rem, 4cqw, 0.93rem)" }}
          >
            {idea.angle}
          </p>
        </div>

        {directionDescription && (
          <div className="mt-4 rounded-2xl border border-[#efe6da] bg-[#faf6ef]/85 px-3.5 py-3">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-[#9a8f82]">
              Why it fits your brief
            </p>
            <p
              className="mt-1.5 leading-relaxed text-[#756a5e]"
              style={{ fontSize: "clamp(0.68rem, 3.5cqw, 0.8rem)" }}
            >
              {directionDescription}
            </p>
          </div>
        )}

        <div className="mt-3.5">
          <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-[#9a8f82]">
            How to make it
          </p>
          <p
            className="mt-1.5 leading-relaxed text-[#756a5e]"
            style={{ fontSize: "clamp(0.68rem, 3.5cqw, 0.8rem)" }}
          >
            {formatCue(idea.format)}
          </p>
        </div>

        <div className="flex-1" aria-hidden="true" />

        {/* Idea metadata footer */}
        <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-[#ece3d7] bg-[#faf6ef]">
          <div className="min-w-0 px-3.5 py-2.5">
            <dt className="font-mono text-[7.5px] uppercase tracking-[0.16em] text-[#9a8f82]">
              Format
            </dt>
            <dd className="mt-1 truncate text-[11px] font-semibold text-[#8d4529]">
              {idea.format}
            </dd>
          </div>
          <div className="flex min-w-0 flex-col border-l border-[#e9dfd2] px-3.5 py-2.5">
            <dt className="font-mono text-[7.5px] uppercase tracking-[0.16em] text-[#9a8f82]">
              Shaped for
            </dt>
            <dd className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[#4b433b]">
              <PlatformIcon platform={idea.platform} className="size-3.5 shrink-0" />
              <span className="truncate">{idea.platform}</span>
            </dd>
          </div>
        </dl>

        <span
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-16 rounded-full bg-[#2f2a25]/20"
        />
      </div>
    </motion.article>
  );
}

function StackedDeckLoading({
  progress,
  elapsedSeconds,
  directions,
}: {
  progress: number;
  elapsedSeconds: number;
  directions: CatalogVariantProps["directions"];
}) {
  return (
    <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 pb-28 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="mx-auto w-full max-w-md text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#f4e7dd] text-[#b45f3c]">
          <Spinner className="size-6" aria-label="Generating Content Ideas" />
        </div>
        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#b45f3c]">
          Drafting today’s ideas
        </p>
        <h2 className="mt-2 font-serif text-[30px] leading-[1.12] sm:text-[36px]">
          Good ideas take a moment.
        </h2>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-[#7c7267]">
          Sonder is reading your brief and shaping a catalog around your{" "}
          {directions.length} Content Directions. This is the slow part — it
          usually takes 10–20 seconds.
        </p>

        <Marker
          variant="separator"
          className="mx-auto mt-4 w-full max-w-sm text-[11px] text-[#9a8f82] [&::after]:bg-[#e4d9cb] [&::before]:bg-[#e4d9cb]"
        >
          <MarkerIcon>
            <Clock3 />
          </MarkerIcon>
          <MarkerContent>Usually takes 10–20 seconds</MarkerContent>
        </Marker>

        <div className="mx-auto mt-4 w-full max-w-sm">
          <div className="flex items-center justify-between gap-4 text-[11px] text-[#7c7267]">
            <span className="truncate" role="status" aria-live="polite">
              {generationStageLabel(progress)}
            </span>
            <span className="shrink-0 font-mono text-[#9a8f82]">
              {progress}% · {elapsedSeconds}s
            </span>
          </div>
          <Progress
            value={progress}
            aria-label="Generating Content Ideas"
            className="mt-2 h-2 bg-[#eadfce] [&_[data-slot=progress-indicator]]:bg-[#b45f3c]"
          />
        </div>
      </div>
    </div>
  );
}
