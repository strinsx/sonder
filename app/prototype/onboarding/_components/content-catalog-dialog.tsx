"use client";

import { useCallback, useMemo, useState } from "react";
import { PrototypeSwitcher } from "@/components/prototype/prototype-switcher";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { CATALOG_IDEA_SEEDS } from "./content-catalog-data";
import {
  CONTENT_SWIPE_VARIANTS,
  normalizeSwipeVariant,
  useSimulatedGeneration,
  type CatalogIdea,
  type CatalogPhase,
  type SwipeVariantKey,
} from "./content-catalog-shared";
import type { Direction } from "./data";
import { CatalogVariantSpotlight } from "./catalog-variant-spotlight";
import { CatalogVariantStackedDeck } from "./catalog-variant-stacked-deck";
import { CatalogVariantFilmstrip } from "./catalog-variant-filmstrip";

// Prototype: one full-screen idea catalog dialog with three structurally
// different Swipe Navigation variants, switchable from the floating pill
// inside the dialog. The first open simulates the slow generation pass; later
// opens resume the already-shaped catalog, like a cached daily Deck.

export function ContentCatalogDialog({
  open,
  onOpenChange,
  directions,
  defaultVariant = "A",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  directions: Direction[];
  defaultVariant?: SwipeVariantKey;
}) {
  const [variant, setVariant] = useState<SwipeVariantKey>(() =>
    normalizeSwipeVariant(defaultVariant),
  );
  const [phase, setPhase] = useState<CatalogPhase>("idle");
  const [runId, setRunId] = useState(0);

  // "idle" means the dialog has never shaped its catalog. The first open starts
  // generating without an effect: the phase is derived until it finishes.
  const activePhase: CatalogPhase =
    phase === "ready" ? "ready" : open ? "generating" : phase;

  const finishGeneration = useCallback(() => setPhase("ready"), []);
  const { progress, elapsedSeconds } = useSimulatedGeneration(
    open && phase !== "ready",
    runId,
    finishGeneration,
  );

  const replay = useCallback(() => {
    setRunId((current) => current + 1);
    setPhase("generating");
  }, []);

  const cycleVariant = useCallback((cycleDirection: -1 | 1) => {
    setVariant((current) => {
      const currentIndex = CONTENT_SWIPE_VARIANTS.findIndex(
        (item) => item.key === current,
      );
      const nextIndex =
        (currentIndex + cycleDirection + CONTENT_SWIPE_VARIANTS.length) %
        CONTENT_SWIPE_VARIANTS.length;
      return CONTENT_SWIPE_VARIANTS[nextIndex].key;
    });
  }, []);

  const ideas = useMemo<CatalogIdea[]>(
    () =>
      CATALOG_IDEA_SEEDS.map((seed) => {
        const matched = directions.find(
          (direction) => direction.id === seed.directionId,
        );
        return {
          ...seed,
          directionName:
            matched?.name.trim() || seed.directionName,
        };
      }),
    [directions],
  );

  const variantProps = {
    phase: activePhase,
    progress,
    elapsedSeconds,
    ideas,
    directions,
    onReplay: replay,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="fixed inset-0 top-0 left-0 z-[400] flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-[#f5f3ee] p-0 text-[#1f1d1a] ring-0 duration-200 data-open:zoom-in-100 sm:max-w-none"
      >
        <DialogTitle className="sr-only">Today’s Content Ideas</DialogTitle>
        <DialogDescription className="sr-only">
          A full-screen catalog of generated Content Ideas. Swipe left for the
          next idea and swipe right to go back. Generation is simulated and
          usually takes 10 to 20 seconds.
        </DialogDescription>

        <div className="flex min-h-0 flex-1 flex-col">
          {variant === "A" && (
            <CatalogVariantStackedDeck key={`A-${runId}`} {...variantProps} />
          )}
          {variant === "B" && (
            <CatalogVariantFilmstrip key={`B-${runId}`} {...variantProps} />
          )}
          {variant === "C" && (
            <CatalogVariantSpotlight key={`C-${runId}`} {...variantProps} />
          )}
        </div>

        <PrototypeSwitcher
          variants={CONTENT_SWIPE_VARIANTS}
          current={variant}
          onCycle={cycleVariant}
          eyebrow="Content swipe prototype"
          enableKeyboard={false}
          hint="click to flip"
        />
      </DialogContent>
    </Dialog>
  );
}
