"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock3,
  RefreshCw,
  Sparkles,
  Sun,
} from "lucide-react";

import {
  getTodayStateAction,
  reportTimezoneAction,
  startDeckAction,
  updateLastViewedIndexAction,
} from "@/app/actions/today";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { TodayState } from "@/lib/sonder/service";
import { formatLocalDate } from "@/lib/sonder/time";
import type { Deck, IdeaCard } from "@/lib/sonder/types";

type Failure = {
  message: string;
  code?: string;
};

const SWIPE_THRESHOLD_PX = 64;
const DRAG_AXIS_START_PX = 8;

function browserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone && timezone.trim().length > 0 ? timezone : "UTC";
  } catch {
    return "UTC";
  }
}

function clampIndex(index: number, cardCount: number): number {
  const maxIndex = Math.max(0, cardCount - 1);
  if (!Number.isFinite(index)) return 0;
  return Math.min(maxIndex, Math.max(0, Math.trunc(index)));
}

function LoadingDeck() {
  return (
    <section
      data-testid="today-loading"
      role="status"
      aria-live="polite"
      aria-label="Generating today's Deck"
      className="mt-8"
    >
      <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
        <Spinner aria-hidden="true" className="size-4 text-primary" />
        <span>Generating today&apos;s Deck — shaping 20 Content Ideas.</span>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="rounded-2xl border border-border bg-card p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-28 rounded-full" />
              <Skeleton className="h-3 w-6" />
            </div>
            <Skeleton className="mt-4 h-6 w-11/12" />
            <Skeleton className="mt-2 h-6 w-2/3" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-1.5 h-4 w-4/5" />
            <div className="mt-5 flex gap-2 border-t border-border pt-4">
              <Skeleton className="h-6 w-20 rounded-lg" />
              <Skeleton className="h-6 w-16 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function EmptyDeck({
  directionCount,
  onStart,
}: {
  directionCount: number;
  onStart: () => void;
}) {
  return (
    <section
      data-testid="today-start-state"
      className="mt-8 overflow-hidden rounded-2xl border border-border bg-card shadow-none"
    >
      <div className="flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex size-11 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
          <Sun aria-hidden="true" className="size-5" />
        </div>
        <div className="max-w-xl">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            Today&apos;s Deck
          </p>
          <h2 className="mt-1.5 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Start today&apos;s Deck when you&apos;re ready.
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
            Sonder will generate 20 Content Ideas spread across your{" "}
            {directionCount} active Content Directions and your selected
            platforms. Today&apos;s Deck stays ready until local midnight.
          </p>
        </div>
        <div>
          <Button
            type="button"
            data-testid="today-start"
            onClick={onStart}
            className="h-11 rounded-xl px-5 text-sm font-semibold"
          >
            <Sparkles aria-hidden="true" />
            Start today&apos;s Deck
          </Button>
        </div>
      </div>
    </section>
  );
}

function FailureNotice({
  failure,
  onRetry,
}: {
  failure: Failure;
  onRetry: () => void;
}) {
  const quotaExhausted = failure.code === "QUOTA_EXHAUSTED";
  return (
    <section
      data-testid={quotaExhausted ? "today-quota-error" : "today-error"}
      className="mt-8"
    >
      <Alert
        variant="destructive"
        className="rounded-2xl border-border bg-card p-5 sm:p-6"
      >
        {quotaExhausted ? (
          <Clock3 aria-hidden="true" className="text-primary" />
        ) : (
          <AlertTriangle aria-hidden="true" className="text-destructive" />
        )}
        <AlertTitle className="font-serif text-lg font-semibold tracking-tight text-foreground">
          {quotaExhausted
            ? "Deck generation is unavailable right now"
            : "Today's Deck didn't start"}
        </AlertTitle>
        <AlertDescription className="mt-1.5 space-y-4 text-sm leading-relaxed text-muted-foreground">
          <p>{failure.message}</p>
          {quotaExhausted ? (
            <p>
              No partial Deck was saved. Today&apos;s start is still safe to try
              again after the quota resets.
            </p>
          ) : (
            <div>
              <Button
                type="button"
                data-testid="today-retry"
                onClick={onRetry}
                variant="outline"
                className="h-10 rounded-xl px-4 text-sm font-medium"
              >
                <RefreshCw aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}
        </AlertDescription>
      </Alert>
    </section>
  );
}

function DeckBrowser({ deck, cards }: { deck: Deck; cards: IdeaCard[] }) {
  const initialIndex = clampIndex(deck.lastViewedIndex, cards.length);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [persistError, setPersistError] = useState<string | null>(null);

  const currentIndexRef = useRef(initialIndex);
  const desiredIndexRef = useRef(initialIndex);
  const lastSavedIndexRef = useRef(initialIndex);
  const writeInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);
  const dragAxisRef = useRef<"x" | "y" | null>(null);
  const dragXRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const flushPersist = useCallback(async () => {
    if (writeInFlightRef.current) return;
    writeInFlightRef.current = true;
    try {
      while (
        mountedRef.current &&
        desiredIndexRef.current !== lastSavedIndexRef.current
      ) {
        const target = desiredIndexRef.current;
        let result;
        try {
          result = await updateLastViewedIndexAction(deck.id, target);
        } catch {
          if (mountedRef.current) {
            setPersistError(
              "We couldn't save your place. You can keep browsing — try moving again to sync.",
            );
          }
          return;
        }
        if (!result.ok) {
          if (mountedRef.current) setPersistError(result.error);
          return;
        }
        lastSavedIndexRef.current = result.data.lastViewedIndex;
        if (mountedRef.current) setPersistError(null);
      }
    } finally {
      writeInFlightRef.current = false;
    }
  }, [deck.id]);

  const navigateTo = useCallback(
    (nextIndex: number) => {
      const clamped = clampIndex(nextIndex, cards.length);
      if (clamped === currentIndexRef.current) return;
      currentIndexRef.current = clamped;
      desiredIndexRef.current = clamped;
      setCurrentIndex(clamped);
      setPersistError(null);
      dragXRef.current = 0;
      setDragX(0);
      setDragging(false);
      void flushPersist();
    },
    [cards.length, flushPersist],
  );

  const goNext = useCallback(() => {
    navigateTo(currentIndexRef.current + 1);
  }, [navigateTo]);

  const goPrev = useCallback(() => {
    navigateTo(currentIndexRef.current - 1);
  }, [navigateTo]);

  useEffect(() => {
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
  }, [goNext, goPrev]);

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select")) return;

    dragStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    };
    dragAxisRef.current = null;
    dragXRef.current = 0;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a progressive enhancement for reliable drag end.
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;

    if (dragAxisRef.current === null) {
      if (
        Math.abs(dx) < DRAG_AXIS_START_PX &&
        Math.abs(dy) < DRAG_AXIS_START_PX
      ) {
        return;
      }
      dragAxisRef.current = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      if (dragAxisRef.current === "x") setDragging(true);
    }

    if (dragAxisRef.current !== "x") return;
    dragXRef.current = dx;
    setDragX(dx);
  }

  function endPointerDrag(
    event: ReactPointerEvent<HTMLElement>,
    cancelled: boolean,
  ) {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    dragStartRef.current = null;
    const axis = dragAxisRef.current;
    dragAxisRef.current = null;

    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore capture release errors from interrupted pointers.
      }
    }

    const dx = cancelled ? 0 : event.clientX - start.x;
    const wasHorizontal = axis === "x";

    dragXRef.current = 0;
    setDragX(0);
    setDragging(false);

    if (!wasHorizontal || cancelled) return;
    if (dx <= -SWIPE_THRESHOLD_PX) {
      goNext();
    } else if (dx >= SWIPE_THRESHOLD_PX) {
      goPrev();
    }
  }

  const card = cards[currentIndex];
  if (!card) return null;

  const isFirst = currentIndex <= 0;
  const isLast = currentIndex >= cards.length - 1;
  const dragTransform =
    dragX === 0
      ? "translate3d(0, 0, 0)"
      : `translate3d(${dragX}px, 0, 0) rotate(${dragX / 42}deg)`;

  return (
    <section
      data-testid="today-deck"
      aria-label="Today's Deck"
      className="mt-8"
    >
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center justify-between gap-3 px-1 pb-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            Today&apos;s Deck
          </p>
          <span
            data-testid="deck-position"
            aria-live="polite"
            aria-label={`Content Idea ${currentIndex + 1} of ${cards.length}`}
            className="font-mono text-xs tracking-[0.08em] text-muted-foreground"
          >
            {currentIndex + 1} of {cards.length}
          </span>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-5 top-4 h-full rounded-[2rem] border border-border bg-card/50"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2.5 top-2 h-full rounded-[2rem] border border-border bg-card/75"
          />

          <article
            key={card.id}
            data-testid="idea-card"
            data-card-id={card.id}
            data-card-position={card.position}
            data-card-index={currentIndex}
            data-card-state={card.state}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => endPointerDrag(event, false)}
            onPointerCancel={(event) => endPointerDrag(event, true)}
            style={{ transform: dragTransform }}
            className={`relative touch-pan-y select-none rounded-[2rem] border border-border bg-card p-6 shadow-[0_28px_60px_-42px_rgba(43,36,55,0.45)] sm:p-8 ${
              dragging
                ? "cursor-grabbing transition-none"
                : "cursor-grab transition-transform duration-200 ease-out"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span
                data-testid="idea-card-direction"
                className="inline-flex max-w-[78%] items-center truncate rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary"
              >
                {card.directionName}
              </span>
              <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
                {String(card.position + 1).padStart(2, "0")}
              </span>
            </div>

            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Hook
            </p>
            <h2
              data-testid="idea-card-hook"
              className="mt-1.5 font-serif text-2xl font-semibold leading-snug tracking-tight text-foreground sm:text-3xl"
            >
              {card.hook}
            </h2>

            <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Angle
            </p>
            <p
              data-testid="idea-card-angle"
              className="mt-1.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]"
            >
              {card.angle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-border pt-5">
              <span
                data-testid="idea-card-format"
                className="inline-flex items-center rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground"
              >
                {card.format}
              </span>
              <span
                data-testid="idea-card-platform"
                className="inline-flex items-center rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
              >
                {card.platform}
              </span>
            </div>
          </article>
        </div>

        {persistError ? (
          <p
            role="status"
            data-testid="deck-persist-error"
            className="mt-3 text-center text-xs leading-relaxed text-muted-foreground"
          >
            {persistError}
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-between gap-4">
          <Button
            type="button"
            variant="outline"
            size="icon"
            data-testid="deck-next"
            aria-label="Next Content Idea (swipe left)"
            title="Next Content Idea (swipe left)"
            onClick={goNext}
            disabled={isLast}
            className="size-11 shrink-0 rounded-full border-border bg-card text-foreground hover:bg-muted"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
          </Button>

          <div className="min-w-0 text-center">
            <p className="text-xs font-medium text-muted-foreground">
              Swipe left for next · swipe right to go back
            </p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/75">
              or use ← →
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            data-testid="deck-prev"
            aria-label="Previous Content Idea (swipe right)"
            title="Previous Content Idea (swipe right)"
            onClick={goPrev}
            disabled={isFirst}
            className="size-11 shrink-0 rounded-full border-border bg-card text-foreground hover:bg-muted"
          >
            <ArrowRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

export function TodayWorkspace({
  initialState,
}: {
  initialState: TodayState;
}) {
  const router = useRouter();
  const [today, setToday] = useState<TodayState>(initialState);
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [syncingTimezone, setSyncingTimezone] = useState(false);

  useEffect(() => {
    const timezone = browserTimezone();
    if (!timezone || timezone === initialState.timezone) return;
    let cancelled = false;

    async function syncTimezone() {
      setSyncingTimezone(true);
      try {
        await reportTimezoneAction(timezone);
        const result = await getTodayStateAction(timezone);
        if (!cancelled && result.ok) {
          setToday(result.data);
        }
      } catch {
        // Keep the server-rendered state; Start will still send the browser
        // timezone explicitly.
      } finally {
        if (!cancelled) setSyncingTimezone(false);
      }
    }

    void syncTimezone();
    return () => {
      cancelled = true;
    };
  }, [initialState.timezone]);

  async function handleStart() {
    if (starting) return;
    setStarting(true);
    setFailure(null);

    try {
      const result = await startDeckAction(browserTimezone());
      if (!result.ok) {
        setFailure({ message: result.error, code: result.code });
        return;
      }
      setToday(result.data);
      router.refresh();
    } catch {
      setFailure({
        message:
          "We could not start today's Deck. Check your connection and try again.",
      });
    } finally {
      setStarting(false);
    }
  }

  const formattedDate = formatLocalDate(today.localDay);
  const hasDeck =
    Boolean(today.deck) && today.cards.length > 0 && today.deck !== null;

  return (
    <div
      data-testid="today-workspace"
      data-local-day={today.localDay}
      data-commitment-id={today.commitment?.id ?? ""}
      data-day-outcome={today.dayOutcome?.outcome ?? ""}
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            Today
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            <time dateTime={today.localDay}>{formattedDate}</time>
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {hasDeck
              ? "Today's Deck is ready. Swipe through your Content Ideas — browsing is never a judgment."
              : "One idea, ready for today. Start your Deck and browse today's Content Ideas."}
          </p>
        </div>
        {hasDeck ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
            <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
            {today.cards.length} ideas
          </span>
        ) : null}
      </header>

      {starting || syncingTimezone ? <LoadingDeck /> : null}

      {!starting && !syncingTimezone && failure ? (
        <FailureNotice failure={failure} onRetry={handleStart} />
      ) : null}

      {!starting && !syncingTimezone && !failure && !hasDeck ? (
        <EmptyDeck
          directionCount={today.directions.length}
          onStart={handleStart}
        />
      ) : null}

      {!starting && !syncingTimezone && !failure && hasDeck && today.deck ? (
        <DeckBrowser key={today.deck.id} deck={today.deck} cards={today.cards} />
      ) : null}
    </div>
  );
}
