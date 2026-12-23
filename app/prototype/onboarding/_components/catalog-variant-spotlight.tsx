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
  Check,
  Clock3,
  MoveHorizontal,
  RefreshCw,
  Sparkles,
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

// Variant C — "Spotlight": an editorial, full-bleed slide. No container cards or
// neighboring previews; one Content Idea owns the whole room so the swipe is
// the only interaction on screen.

export function CatalogVariantSpotlight({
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

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#141118] bg-[radial-gradient(ellipse_at_top,_rgba(228,133,92,0.18),_transparent_56%)] text-[#f5efe6]">
      <header className="relative z-20 flex items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-full bg-[#e4855c] text-[#1e1518]">
            <Sparkles className="size-4" />
          </span>
          <span className="font-serif text-xl font-semibold leading-none tracking-tight">
            sonder
          </span>
        </div>
        <div className="flex items-center gap-2">
          {ready && (
            <button
              type="button"
              onClick={onReplay}
              title="Replay simulated generation"
              aria-label="Replay simulated generation"
              className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white/55 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
            >
              <RefreshCw className="size-4" />
            </button>
          )}
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close idea catalog"
              className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white/55 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
            >
              <X className="size-4" />
            </button>
          </DialogClose>
        </div>
      </header>

      {ready ? (
        <>
          <div
            className="relative z-10 mx-auto flex w-full max-w-5xl gap-1.5 px-5 sm:px-8"
            aria-hidden="true"
          >
            {ideas.map((item, itemIndex) => (
              <span
                key={item.id}
                className={cn(
                  "h-0.5 flex-1 rounded-full transition-colors duration-300",
                  itemIndex === index
                    ? "bg-[#e4855c]"
                    : itemIndex < index
                      ? "bg-[#e4855c]/45"
                      : "bg-white/12",
                )}
              />
            ))}
          </div>

          <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-5 sm:px-8">
            <AnimatePresence initial={false} custom={direction} mode="popLayout">
              <SpotlightSlide
                key={idea.id}
                idea={idea}
                index={index}
                total={ideas.length}
                direction={direction}
                directionNumber={Math.max(
                  1,
                  directions.findIndex((item) => item.id === idea.directionId) + 1,
                )}
                canPrev={index > 0}
                canNext={index < ideas.length - 1}
                onNext={goNext}
                onPrev={goPrev}
              />
            </AnimatePresence>
          </div>

          <div className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 pb-24 pt-2 sm:px-8">
            <button
              type="button"
              onClick={goNext}
              disabled={index >= ideas.length - 1}
              aria-label="Next Content Idea (swipe left)"
              className="grid size-11 shrink-0 place-items-center rounded-full border border-white/12 bg-white/[0.05] text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 disabled:pointer-events-none disabled:opacity-25"
            >
              <ArrowLeft className="size-4" />
            </button>
            <div className="min-w-0 text-center">
              <p className="font-mono text-[11px] text-white/45">
                {String(index + 1).padStart(2, "0")} /{" "}
                {String(ideas.length).padStart(2, "0")}
              </p>
              <p className="mt-1 text-xs font-medium text-white/55">
                Swipe left for next · swipe right to go back
              </p>
            </div>
            <button
              type="button"
              onClick={goPrev}
              disabled={index <= 0}
              aria-label="Previous Content Idea (swipe right)"
              className="grid size-11 shrink-0 place-items-center rounded-full border border-white/12 bg-white/[0.05] text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 disabled:pointer-events-none disabled:opacity-25"
            >
              <ArrowRight className="size-4" />
            </button>
          </div>
        </>
      ) : (
        <SpotlightLoading
          progress={progress}
          elapsedSeconds={elapsedSeconds}
          directions={directions}
        />
      )}
    </div>
  );
}

function SpotlightSlide({
  idea,
  index,
  total,
  direction,
  directionNumber,
  canPrev,
  canNext,
  onNext,
  onPrev,
}: {
  idea: CatalogIdea;
  index: number;
  total: number;
  direction: "next" | "prev";
  directionNumber: number;
  canPrev: boolean;
  canNext: boolean;
  onNext: () => void;
  onPrev: () => void;
}) {
  const x = useMotionValue(direction === "next" ? 420 : -420);
  const rotate = useTransform(x, [-260, 0, 260], [-1.4, 0, 1.4]);

  useEffect(() => {
    const controls = animate(x, 0, {
      type: "spring",
      stiffness: 240,
      damping: 28,
    });
    return () => controls.stop();
  }, [x]);

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (info.offset.x < -64 && canNext) {
      onNext();
      return;
    }
    if (info.offset.x > 64 && canPrev) {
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
      dragElastic={0.55}
      dragMomentum={false}
      onDragEnd={handleDragEnd}
      style={{ x, rotate }}
      initial={{ scale: 0.97, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{
        x: direction === "next" ? -620 : 620,
        rotate: direction === "next" ? -2 : 2,
        opacity: 0,
        transition: { duration: 0.24, ease: "easeIn" },
      }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="relative w-full max-w-4xl cursor-grab touch-pan-y select-none py-4 active:cursor-grabbing sm:py-8"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-2 -top-6 font-serif text-[170px] leading-none text-white/[0.035] sm:-left-6 sm:-top-10 sm:text-[260px]"
      >
        {String(index + 1).padStart(2, "0")}
      </span>

      <div className="relative flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-2 rounded-full bg-[#e4855c]/15 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#f0a078]">
          <span className="font-mono">
            {String(directionNumber).padStart(2, "0")}
          </span>
          {idea.directionName}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/65">
          <PlatformIcon platform={idea.platform} className="size-3.5" />
          {idea.platform}
        </span>
        <span className="rounded-full border border-white/10 px-3 py-1.5 text-[11px] font-medium text-white/50">
          {idea.format}
        </span>
      </div>

      <h2 className="relative mt-6 max-w-3xl font-serif text-[32px] leading-[1.07] tracking-[-0.015em] sm:mt-8 sm:text-[52px] lg:text-[60px]">
        {idea.hook}
      </h2>
      <p className="relative mt-5 max-w-2xl text-[15px] leading-relaxed text-white/60 sm:text-base">
        {idea.angle}
      </p>

      <div className="relative mt-7 flex items-center gap-2 text-[11px] text-white/35">
        <MoveHorizontal className="size-3.5" />
        <span>
          Idea {index + 1} of {total} · shaped for {idea.platform}
        </span>
      </div>
    </motion.article>
  );
}

function SpotlightLoading({
  progress,
  elapsedSeconds,
  directions,
}: {
  progress: number;
  elapsedSeconds: number;
  directions: CatalogVariantProps["directions"];
}) {
  return (
    <div className="relative z-10 flex min-h-0 flex-1 overflow-y-auto px-5 pb-24 sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="mx-auto my-auto w-full max-w-xl py-4">
        <div className="text-center">
          <div className="relative mx-auto grid size-16 place-items-center rounded-full border border-[#e4855c]/30 bg-[#e4855c]/10 text-[#f0a078]">
            <Spinner className="size-7" aria-label="Generating Content Ideas" />
          </div>
          <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#f0a078]">
            Generating Content Ideas
          </p>
          <h2 className="mt-2 font-serif text-[30px] leading-[1.08] sm:text-[40px]">
            We’re taking our time with this one.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-white/50">
            Every Content Direction gets its own pass. Rushing is how ideas
            start sounding the same — this usually takes 10–20 seconds.
          </p>

          <Marker
            variant="separator"
            className="mx-auto mt-5 max-w-xs text-[11px] text-white/35 [&::after]:bg-white/12 [&::before]:bg-white/12"
          >
            <MarkerIcon>
              <Clock3 />
            </MarkerIcon>
            <MarkerContent>Usually takes 10–20 seconds</MarkerContent>
          </Marker>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between gap-4 text-[11px] text-white/50">
            <span className="truncate" role="status" aria-live="polite">
              {generationStageLabel(progress)}
            </span>
            <span className="shrink-0 font-mono text-white/35">
              {progress}% · {elapsedSeconds}s
            </span>
          </div>
          <Progress
            value={progress}
            aria-label="Generating Content Ideas"
            className="mt-2 h-1.5 bg-white/10 [&_[data-slot=progress-indicator]]:bg-[#e4855c]"
          />
        </div>

        <ol className="mt-5 space-y-2">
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
                  "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors",
                  state === "done" &&
                    "border-[#496144]/60 bg-[#2a3a28]/45 text-[#b8d3b2]",
                  state === "active" &&
                    "border-[#e4855c]/35 bg-[#e4855c]/10 text-[#fbf7f0]",
                  state === "waiting" &&
                    "border-white/8 bg-white/[0.025] text-white/35",
                )}
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full border border-current/30">
                  {state === "done" && <Check className="size-3" />}
                  {state === "active" && <Spinner className="size-3.5" />}
                  {state === "waiting" && (
                    <span
                      className="size-1.5 rounded-full bg-current"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {direction.name}
                </span>
                <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] opacity-70">
                  {state === "done"
                    ? "Shaped"
                    : state === "active"
                      ? "Shaping"
                      : "Queued"}
                </span>
              </li>
            );
          })}
        </ol>

        <p className="mt-4 text-center text-[10px] text-white/25">
          Prototype: generation is simulated over about 8 seconds.
        </p>
      </div>
    </div>
  );
}
