"use client";

import { useCallback, useEffect, useState } from "react";
import type { Direction } from "./data";
import type { CatalogIdeaSeed } from "./content-catalog-data";

export type CatalogPhase = "idle" | "generating" | "ready";

export type CatalogIdea = Omit<CatalogIdeaSeed, "directionId"> & {
  directionId: string;
};

export type CatalogVariantProps = {
  phase: CatalogPhase;
  progress: number;
  elapsedSeconds: number;
  ideas: CatalogIdea[];
  directions: Direction[];
  onReplay: () => void;
};

export const CONTENT_SWIPE_VARIANTS = [
  { key: "A", name: "Stacked deck" },
  { key: "B", name: "Filmstrip" },
  { key: "C", name: "Spotlight" },
] as const;

export type SwipeVariantKey = (typeof CONTENT_SWIPE_VARIANTS)[number]["key"];

export function normalizeSwipeVariant(
  value: string | null | undefined,
): SwipeVariantKey {
  const upper = value?.trim().toUpperCase();
  return upper === "B" || upper === "C" ? upper : "A";
}

/**
 * Simulated generation runs for 8 seconds with plateaus, so each step reads
 * as real work rather than a decorative instant progress bar.
 */
export const GENERATION_DURATION_MS = 8000;

const PROGRESS_POINTS: [number, number][] = [
  [0, 0],
  [0.1, 16],
  [0.2, 18],
  [0.37, 41],
  [0.47, 43],
  [0.62, 65],
  [0.72, 67],
  [0.86, 86],
  [0.94, 88],
  [1, 100],
];

export function simulatedGenerationProgress(t: number) {
  const clamped = Math.min(1, Math.max(0, t));
  for (let index = 1; index < PROGRESS_POINTS.length; index += 1) {
    const [toT, toValue] = PROGRESS_POINTS[index];
    const [fromT, fromValue] = PROGRESS_POINTS[index - 1];
    if (clamped <= toT) {
      const span = toT - fromT;
      if (span === 0) return toValue;
      return fromValue + ((clamped - fromT) / span) * (toValue - fromValue);
    }
  }
  return 100;
}

export function useSimulatedGeneration(
  active: boolean,
  runId: number,
  onDone: () => void,
) {
  // Tagged with runId so a replay shows 0% immediately without a reset effect.
  const [snapshot, setSnapshot] = useState({
    runId,
    progress: 0,
    elapsedMs: 0,
  });

  useEffect(() => {
    if (!active) return;
    const startedAt = performance.now();
    let finished = false;
    let finishTimer: number | undefined;

    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const clampedElapsed = Math.min(elapsed, GENERATION_DURATION_MS);
      const progress = Math.min(
        100,
        Math.round(
          simulatedGenerationProgress(elapsed / GENERATION_DURATION_MS),
        ),
      );

      setSnapshot({
        runId,
        progress,
        elapsedMs: clampedElapsed,
      });

      if (elapsed >= GENERATION_DURATION_MS && !finished) {
        finished = true;
        window.clearInterval(timer);
        finishTimer = window.setTimeout(() => onDone(), 180);
      }
    }, 110);

    return () => {
      finished = true;
      window.clearInterval(timer);
      if (finishTimer !== undefined) window.clearTimeout(finishTimer);
    };
  }, [active, onDone, runId]);

  const current = snapshot.runId === runId ? snapshot : { progress: 0, elapsedMs: 0 };

  return {
    progress: current.progress,
    elapsedSeconds: Math.floor(current.elapsedMs / 1000),
  };
}

export type GenerationStage = {
  progress: number;
  label: string;
};

export const GENERATION_STAGES: GenerationStage[] = [
  {
    progress: 20,
    label: "Reading your Creator Brief and Content Directions",
  },
  {
    progress: 45,
    label: "Drafting fresh angles for every Content Direction",
  },
  {
    progress: 69,
    label: "Shaping hooks and formats for your platforms",
  },
  {
    progress: 90,
    label: "Checking voice, variety, and repetition",
  },
  {
    progress: 101,
    label: "Arranging your idea catalog",
  },
];

export function generationStageLabel(progress: number) {
  return (
    GENERATION_STAGES.find((stage) => progress < stage.progress)?.label ??
    "Nearly there"
  );
}

/**
 * Per-Content-Direction progress for the richer loading flows. Directions
 * finish one after another as the shared progress bar moves.
 */
export function directionGenerationThreshold(index: number, count: number) {
  return 20 + ((index + 1) / Math.max(1, count)) * 72;
}

export function directionGenerationState(
  progress: number,
  index: number,
  count: number,
): "done" | "active" | "waiting" {
  if (progress >= directionGenerationThreshold(index, count)) return "done";
  const previousThreshold =
    index === 0 ? 0 : directionGenerationThreshold(index - 1, count);
  return progress >= previousThreshold ? "active" : "waiting";
}

/**
 * Shared Swipe Navigation for all three catalog variants.
 * Left swipe / ArrowLeft advances to the next Content Idea.
 * Right swipe / ArrowRight returns to the previous Content Idea.
 */
export function useIdeaDeck(count: number, keyboardEnabled: boolean) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<"next" | "prev">("next");

  const goNext = useCallback(() => {
    if (index >= count - 1) return;
    setDirection("next");
    setIndex(index + 1);
  }, [count, index]);

  const goPrev = useCallback(() => {
    if (index <= 0) return;
    setDirection("prev");
    setIndex(index - 1);
  }, [index]);

  useEffect(() => {
    if (!keyboardEnabled) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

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
      if (event.key === "ArrowLeft") goNext();
      else goPrev();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, keyboardEnabled]);

  return { index, direction, goNext, goPrev };
}
