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
  CheckCircle2,
  Clock3,
  Lock,
  LockKeyhole,
  RefreshCw,
  SkipForward,
  Sparkles,
  Sun,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";

import {
  getTodayStateAction,
  lockIdeaAction,
  publishCommitmentAction,
  rejectIdeaAction,
  reportTimezoneAction,
  skipDayAction,
  startDeckAction,
  updateLastViewedIndexAction,
} from "@/app/actions/today";
import { CHART_ASPECT_RATIOS } from "@/components/sonder/charts/chart-theme";
import { DirectionPublishedChart } from "@/components/sonder/charts/direction-published-chart";
import { WeeklyQuotaChart } from "@/components/sonder/charts/weekly-quota-chart";
import { CommitmentCountdown } from "@/components/sonder/commitment-timer";
import { CommitmentDialog } from "@/components/sonder/commitment-dialog";
import {
  CommitmentResolutionControls,
  ResolutionErrorAlert,
  type ResolutionFailure,
} from "@/components/sonder/commitment-resolution-controls";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { TodayState } from "@/lib/sonder/service";
import { formatLocalDate } from "@/lib/sonder/time";
import type {
  Commitment,
  DayOutcome,
  Deck,
  IdeaCard,
} from "@/lib/sonder/types";

type Failure = {
  message: string;
  code?: string;
};

const SWIPE_THRESHOLD_PX = 64;
const DRAG_AXIS_START_PX = 8;
const HOLD_DURATION_MS = 1000;
const PROGRESS_RING_RADIUS = 18;
const PROGRESS_RING_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RING_RADIUS;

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
        <span>Generating today&apos;s Deck — shaping up to 20 Content Ideas.</span>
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
            Sonder will generate up to 20 Content Ideas spread across your{" "}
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

function TodayCommitmentIndicator({
  commitment,
  onOpen,
}: {
  commitment: Commitment;
  onOpen: () => void;
}) {
  const active = commitment.status === "active";
  const idea = commitment.ideaSnapshot;

  return (
    <section
      data-testid="commitment-timer-indicator"
      data-commitment-status={commitment.status}
      aria-label="Today's Commitment"
      className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/10 px-4 py-3"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-primary/20 bg-card text-primary">
          <LockKeyhole aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            {active ? "Active Commitment" : `Commitment ${commitment.status}`}
          </p>
          <p className="truncate text-sm font-medium text-foreground">
            {idea.hook}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {commitment.directionSnapshot.name || idea.directionName}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {active ? (
          <span className="inline-flex items-center gap-2 rounded-lg border border-primary/20 bg-card px-3 py-2 text-xs text-muted-foreground">
            <Clock3 aria-hidden="true" className="size-3.5 text-primary" />
            <span>Deadline in</span>
            <CommitmentCountdown
              deadlineAt={commitment.deadlineAt}
              testId="today-commitment-countdown"
              className="font-semibold text-primary"
            />
          </span>
        ) : (
          <span className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground">
            Closed for today
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="commitment-view-button"
          onClick={onOpen}
          className="h-9 rounded-xl border-border bg-card px-3 text-xs font-medium"
        >
          View
        </Button>
      </div>
    </section>
  );
}

function DayOutcomeBanner({ outcome }: { outcome: DayOutcome }) {
  const published = outcome.outcome === "published";
  const skipped = outcome.outcome === "skipped";
  const label = published ? "Published" : skipped ? "Skipped" : "Missed";
  const description = published
    ? "Today is resolved as Published and counts toward your Weekly Quota. Keep browsing today's Deck — Locking is disabled until tomorrow."
    : skipped
      ? "Today is closed as Skipped. Keep browsing today's Deck — Locking is disabled until tomorrow."
      : "Today closed as Missed. Keep browsing today's Deck — Locking is disabled until tomorrow.";

  return (
    <section
      data-testid="today-day-outcome"
      data-outcome={outcome.outcome}
      aria-label={`Today's Day Outcome: ${label}`}
      className="mt-4 flex items-start gap-3 rounded-2xl border border-primary/25 bg-card px-4 py-3"
    >
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
        {published ? (
          <CheckCircle2 aria-hidden="true" className="size-4" />
        ) : (
          <SkipForward aria-hidden="true" className="size-4" />
        )}
      </span>
      <div className="min-w-0">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
          Today&apos;s Day Outcome
        </p>
        <p className="mt-0.5 text-sm font-semibold text-foreground">
          {label}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
    </section>
  );
}

type ActiveHold = {
  source: "pointer" | "keyboard";
  pointerId: number | null;
  cardId: string;
  startedAt: number;
  raf: number | null;
  timeout: number | null;
  completed: boolean;
};

function DeckBrowser({
  deck,
  cards,
  commitment,
  canLock,
  lockDisabledReason,
  onLocked,
}: {
  deck: Deck;
  cards: IdeaCard[];
  commitment: Commitment | null;
  canLock: boolean;
  lockDisabledReason: string | null;
  onLocked: (state: TodayState) => void;
}) {
  const initialIndex = clampIndex(deck.lastViewedIndex, cards.length);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [persistError, setPersistError] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [locking, setLocking] = useState(false);
  const [lockError, setLockError] = useState<Failure | null>(null);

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
  const holdRef = useRef<ActiveHold | null>(null);
  const lockInFlightRef = useRef(false);
  const canLockRef = useRef(canLock);
  const lockingRef = useRef(locking);

  useEffect(() => {
    canLockRef.current = canLock;
  }, [canLock]);

  useEffect(() => {
    lockingRef.current = locking;
  }, [locking]);

  const card = cards[currentIndex];

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const hold = holdRef.current;
      if (hold) {
        if (hold.raf !== null) cancelAnimationFrame(hold.raf);
        if (hold.timeout !== null) window.clearTimeout(hold.timeout);
        holdRef.current = null;
      }
    };
  }, []);

  const clearHoldResources = useCallback(() => {
    const hold = holdRef.current;
    if (!hold) return;
    if (hold.raf !== null) cancelAnimationFrame(hold.raf);
    if (hold.timeout !== null) window.clearTimeout(hold.timeout);
    hold.raf = null;
    hold.timeout = null;
  }, []);

  const cancelHold = useCallback(() => {
    const hold = holdRef.current;
    if (!hold || hold.completed) return;
    clearHoldResources();
    holdRef.current = null;
    if (mountedRef.current) {
      setHolding(false);
      setHoldProgress(0);
    }
  }, [clearHoldResources]);

  const completeHold = useCallback(
    async (hold: ActiveHold, targetCard: IdeaCard) => {
      if (holdRef.current !== hold || hold.completed) return;
      hold.completed = true;
      clearHoldResources();
      setHoldProgress(1);
      setHolding(false);

      // A completed hold must not also register as a Swipe Navigation drag.
      dragStartRef.current = null;
      dragAxisRef.current = null;
      dragXRef.current = 0;
      setDragX(0);
      setDragging(false);

      if (
        !canLockRef.current ||
        targetCard.state !== "available" ||
        lockInFlightRef.current
      ) {
        holdRef.current = null;
        setHoldProgress(0);
        return;
      }

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.vibrate === "function"
      ) {
        try {
          navigator.vibrate(10);
        } catch {
          // Haptics are best-effort and unsupported in many browsers.
        }
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        holdRef.current = null;
        setHoldProgress(0);
        setLockError({
          code: "OFFLINE",
          message:
            "You're offline. Reconnect to Lock this Content Idea — nothing was saved.",
        });
        return;
      }

      lockInFlightRef.current = true;
      setLocking(true);
      setLockError(null);
      try {
        const result = await lockIdeaAction(
          deck.id,
          targetCard.id,
          browserTimezone(),
        );
        if (!result.ok) {
          setLockError({ code: result.code, message: result.error });
          return;
        }
        onLocked(result.data);
      } catch {
        // The transport dropped before we could read the result. Re-read
        // persisted state so we never report failure if the Lock succeeded.
        let reconciled = false;
        try {
          const refreshed = await getTodayStateAction(browserTimezone());
          if (
            refreshed.ok &&
            refreshed.data.commitment?.ideaCardId === targetCard.id
          ) {
            onLocked(refreshed.data);
            reconciled = true;
          }
        } catch {
          // Still unreachable; show the offline state below.
        }
        if (!reconciled) {
          setLockError({
            code: "OFFLINE",
            message:
              "We couldn't reach Sonder. You appear to be offline — nothing was Locked. Please try again.",
          });
        }
      } finally {
        lockInFlightRef.current = false;
        holdRef.current = null;
        if (mountedRef.current) {
          setLocking(false);
          setHoldProgress(0);
          setHolding(false);
        }
      }
    },
    [clearHoldResources, deck.id, onLocked],
  );

  const startHold = useCallback(
    (
      targetCard: IdeaCard,
      source: ActiveHold["source"],
      pointerId: number | null = null,
    ) => {
      if (
        !canLockRef.current ||
        lockingRef.current ||
        targetCard.state !== "available" ||
        holdRef.current
      ) {
        return;
      }
      setLockError(null);
      setHolding(true);
      setHoldProgress(0);
      const hold: ActiveHold = {
        source,
        pointerId,
        cardId: targetCard.id,
        startedAt: performance.now(),
        raf: null,
        timeout: null,
        completed: false,
      };
      holdRef.current = hold;

      const tick = () => {
        if (holdRef.current !== hold || hold.completed) return;
        const elapsed = performance.now() - hold.startedAt;
        const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
        setHoldProgress(progress);
        if (progress < 1) {
          hold.raf = requestAnimationFrame(tick);
        }
      };
      hold.raf = requestAnimationFrame(tick);
      hold.timeout = window.setTimeout(() => {
        void completeHold(hold, targetCard);
      }, HOLD_DURATION_MS);
    },
    [completeHold],
  );

  useEffect(() => {
    if (!canLock) cancelHold();
  }, [canLock, cancelHold]);

  useEffect(() => {
    if (holdRef.current && holdRef.current.cardId !== card?.id) {
      cancelHold();
    }
  }, [card?.id, cancelHold]);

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
      cancelHold();
      currentIndexRef.current = clamped;
      desiredIndexRef.current = clamped;
      setCurrentIndex(clamped);
      setPersistError(null);
      setLockError(null);
      dragXRef.current = 0;
      setDragX(0);
      setDragging(false);
      void flushPersist();
    },
    [cancelHold, cards.length, flushPersist],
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
      if (
        target?.closest('[role="dialog"]') ||
        document.querySelector('[role="dialog"][data-state="open"]')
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
    if (!card || locking) return;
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
    startHold(card, "pointer", event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;

    if (holdRef.current && !holdRef.current.completed) {
      const rect = event.currentTarget.getBoundingClientRect();
      const outsideCard =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;
      if (
        outsideCard ||
        Math.abs(dx) >= DRAG_AXIS_START_PX ||
        Math.abs(dy) >= DRAG_AXIS_START_PX
      ) {
        cancelHold();
      }
    }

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
    cancelHold();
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

  function handleLockButtonPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (!card || locking) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    startHold(card, "pointer", event.pointerId);
  }

  function handleLockButtonCancel(
    event?: ReactPointerEvent<HTMLButtonElement>,
  ) {
    event?.stopPropagation();
    cancelHold();
  }

  function handleLockButtonKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
  ) {
    if (!card || locking) return;
    if (event.key !== " " && event.key !== "Enter") return;
    if (event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
    startHold(card, "keyboard");
  }

  function handleLockButtonKeyUp(
    event: React.KeyboardEvent<HTMLButtonElement>,
  ) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    cancelHold();
  }

  if (!card) return null;

  const isFirst = currentIndex <= 0;
  const isLast = currentIndex >= cards.length - 1;
  const dragTransform =
    dragX === 0
      ? "translate3d(0, 0, 0)"
      : `translate3d(${dragX}px, 0, 0) rotate(${dragX / 42}deg)`;
  const cardLockable =
    canLock && card.state === "available" && !locking && !commitment;
  const ringVisible = holding || locking;
  const ringProgress = locking ? 1 : holdProgress;
  const offlineError = lockError?.code === "OFFLINE";

  return (
    <section
      data-testid="today-deck"
      aria-label="Today's Deck"
      className="mt-6"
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

        {!canLock && lockDisabledReason ? (
          <div
            data-testid="lock-disabled-banner"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-xs leading-relaxed text-muted-foreground"
          >
            <LockKeyhole
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-primary"
            />
            <p>{lockDisabledReason}</p>
          </div>
        ) : null}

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
            data-lock-disabled={!canLock ? "true" : "false"}
            data-holding={holding ? "true" : "false"}
            data-locking={locking ? "true" : "false"}
            aria-busy={locking || undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => {
              cancelHold();
              endPointerDrag(event, false);
            }}
            onPointerCancel={(event) => {
              cancelHold();
              endPointerDrag(event, true);
            }}
            onPointerLeave={() => cancelHold()}
            onContextMenu={(event) => event.preventDefault()}
            style={{ transform: dragTransform }}
            className={`relative touch-pan-y select-none rounded-[2rem] border border-border bg-card p-6 shadow-[0_28px_60px_-42px_rgba(43,36,55,0.45)] sm:p-8 ${
              dragging
                ? "cursor-grabbing transition-none"
                : "cursor-grab transition-transform duration-200 ease-out"
            }`}
          >
            {ringVisible ? (
              <div
                data-testid="lock-progress-ring"
                role="progressbar"
                aria-label={
                  locking ? "Locking Content Idea" : "Hold to Lock progress"
                }
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(ringProgress * 100)}
                className="pointer-events-none absolute right-5 top-5 z-10 grid size-12 place-items-center rounded-full bg-card/95 shadow-[0_10px_30px_-16px_rgba(43,36,55,0.6)] sm:right-7 sm:top-7"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 44 44"
                  className="absolute inset-0 size-full -rotate-90"
                >
                  <circle
                    cx="22"
                    cy="22"
                    r={PROGRESS_RING_RADIUS}
                    fill="none"
                    strokeWidth="3.5"
                    className="stroke-border"
                  />
                  <circle
                    cx="22"
                    cy="22"
                    r={PROGRESS_RING_RADIUS}
                    fill="none"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={PROGRESS_RING_CIRCUMFERENCE}
                    strokeDashoffset={
                      PROGRESS_RING_CIRCUMFERENCE * (1 - ringProgress)
                    }
                    className="stroke-primary transition-[stroke-dashoffset] duration-75 ease-linear"
                  />
                </svg>
                {locking ? (
                  <Spinner
                    aria-hidden="true"
                    className="relative size-4 text-primary"
                  />
                ) : (
                  <Lock
                    aria-hidden="true"
                    className="relative size-4 text-primary"
                  />
                )}
              </div>
            ) : null}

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

            {card.state === "locked" ? (
              <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
                <Lock aria-hidden="true" className="size-3" />
                Locked for today
              </p>
            ) : null}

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

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <Button
                type="button"
                data-testid="lock-hold-button"
                variant={cardLockable ? "default" : "outline"}
                disabled={!cardLockable}
                aria-busy={locking || undefined}
                aria-label={
                  locking
                    ? "Locking Content Idea"
                    : cardLockable
                      ? "Hold to Lock this Content Idea"
                      : "Locking is disabled for today"
                }
                onPointerDown={handleLockButtonPointerDown}
                onPointerUp={handleLockButtonCancel}
                onPointerLeave={handleLockButtonCancel}
                onPointerCancel={handleLockButtonCancel}
                onKeyDown={handleLockButtonKeyDown}
                onKeyUp={handleLockButtonKeyUp}
                onBlur={() => {
                  // A pointer hold on the card can blur the previously focused
                  // Lock button; only keyboard holds cancel on blur.
                  if (holdRef.current?.source === "keyboard") cancelHold();
                }}
                onContextMenu={(event) => event.preventDefault()}
                className="h-10 rounded-xl px-4 text-sm font-medium"
              >
                {locking ? (
                  <Spinner aria-hidden="true" className="size-4" />
                ) : (
                  <Lock aria-hidden="true" className="size-4" />
                )}
                {locking
                  ? "Locking..."
                  : cardLockable
                    ? "Hold to Lock"
                    : "Locking disabled"}
              </Button>
              <span
                data-testid={
                  !cardLockable && !locking ? "lock-disabled-state" : undefined
                }
                className="text-xs leading-relaxed text-muted-foreground"
              >
                {locking
                  ? "Saving your Commitment..."
                  : cardLockable
                    ? "Hold for 1 second — release early to cancel."
                    : card.state === "locked"
                      ? "This Content Idea is Locked for today."
                      : "Locking another idea is disabled until tomorrow."}
              </span>
            </div>
          </article>
        </div>

        {locking ? (
          <p
            role="status"
            data-testid="lock-loading"
            className="mx-auto mt-3 flex max-w-2xl items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm text-muted-foreground"
          >
            <Spinner aria-hidden="true" className="size-4 text-primary" />
            Locking your Content Idea...
          </p>
        ) : null}

        {lockError ? (
          <div
            role="alert"
            data-testid={offlineError ? "lock-offline-error" : "lock-error"}
            data-code={lockError.code ?? "ERROR"}
            className="mx-auto mt-3 flex max-w-2xl items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-foreground"
          >
            {offlineError ? (
              <WifiOff
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-destructive"
              />
            ) : (
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-destructive"
              />
            )}
            <div className="min-w-0">
              <p className="font-medium">
                {offlineError ? "You're offline" : "Couldn't Lock this idea"}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {lockError.message}
              </p>
            </div>
          </div>
        ) : null}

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
  const [commitmentDialogOpen, setCommitmentDialogOpen] = useState(false);
  const [resolving, setResolving] = useState<
    "published" | "skipped" | "rejected" | null
  >(null);
  const [resolutionError, setResolutionError] = useState<{
    scope: "dialog" | "deck";
    failure: ResolutionFailure;
  } | null>(null);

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

  const handleLocked = useCallback(
    (nextState: TodayState) => {
      setToday(nextState);
      setFailure(null);
      setResolutionError(null);
      setCommitmentDialogOpen(true);
      router.refresh();
    },
    [router],
  );

  async function handlePublish(noteOrLink: string) {
    const commitment = today.commitment;
    if (!commitment || commitment.status !== "active" || resolving) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setResolutionError({
        scope: "dialog",
        failure: {
          code: "OFFLINE",
          message:
            "You're offline. Reconnect to mark this Commitment Published — nothing was changed.",
        },
      });
      return;
    }

    setResolving("published");
    setResolutionError(null);
    try {
      const result = await publishCommitmentAction(
        commitment.id,
        noteOrLink,
      );
      if (!result.ok) {
        setResolutionError({
          scope: "dialog",
          failure: { code: result.code, message: result.error },
        });
        return;
      }
      setToday(result.data);
      setFailure(null);
      setCommitmentDialogOpen(false);
      setResolutionError(null);
      toast.success("Published", {
        description:
          "Today's Commitment is marked Published and counts toward your Weekly Quota. You can keep browsing today's Deck.",
      });
      router.refresh();
    } catch {
      setResolutionError({
        scope: "dialog",
        failure: {
          code: "OFFLINE",
          message:
            "We couldn't reach Sonder. You appear to be offline — nothing was changed. Please try again.",
        },
      });
    } finally {
      setResolving(null);
    }
  }

  async function handleReject() {
    const commitment = today.commitment;
    if (!commitment || commitment.status !== "active" || resolving) return;
    if (!today.canReject) {
      const message =
        today.rejectDisabledReason ??
        "Reject is unavailable for this Content Idea right now.";
      setResolutionError({
        scope: "dialog",
        failure: { code: "REJECT_LIMIT_REACHED", message },
      });
      toast.error("Reject is unavailable", { description: message });
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const message =
        "You're offline. Reconnect to reject this Content Idea — nothing was changed and today's Deadline is untouched.";
      setResolutionError({
        scope: "dialog",
        failure: { code: "OFFLINE", message },
      });
      toast.error("You're offline", { description: message });
      return;
    }

    setResolving("rejected");
    setResolutionError(null);
    try {
      const result = await rejectIdeaAction(commitment.id);
      if (!result.ok) {
        const failure = { code: result.code, message: result.error };
        setResolutionError({ scope: "dialog", failure });
        toast.error("Couldn't replace this Content Idea", {
          description: result.error,
        });
        return;
      }
      setToday(result.data);
      setFailure(null);
      setResolutionError(null);
      const replacement = result.data.commitment?.ideaSnapshot;
      toast.success("Content Idea replaced", {
        description: replacement
          ? `Now locked: "${replacement.hook}" — ${replacement.directionName}. Today's Deadline is unchanged.`
          : "A new Content Idea is locked. Today's Deadline is unchanged.",
      });
      router.refresh();
    } catch {
      const failure = {
        code: "OFFLINE",
        message:
          "We couldn't reach Sonder. You appear to be offline — your current Content Idea is still locked and today's Deadline is untouched. Please try again.",
      };
      setResolutionError({ scope: "dialog", failure });
      toast.error("Couldn't replace this Content Idea", {
        description: failure.message,
      });
    } finally {
      setResolving(null);
    }
  }

  async function handleSkip(scope: "dialog" | "deck", commitmentId?: string) {
    if (resolving) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setResolutionError({
        scope,
        failure: {
          code: "OFFLINE",
          message:
            "You're offline. Reconnect to Skip today — nothing was changed.",
        },
      });
      return;
    }

    setResolving("skipped");
    setResolutionError(null);
    try {
      const result = await skipDayAction(browserTimezone(), commitmentId);
      if (!result.ok) {
        setResolutionError({
          scope,
          failure: { code: result.code, message: result.error },
        });
        return;
      }
      setToday(result.data);
      setFailure(null);
      setCommitmentDialogOpen(false);
      setResolutionError(null);
      toast.success("Day skipped", {
        description:
          "Today is closed as Skipped and any running timer is stopped. You can keep browsing today's Deck.",
      });
      router.refresh();
    } catch {
      setResolutionError({
        scope,
        failure: {
          code: "OFFLINE",
          message:
            "We couldn't reach Sonder. You appear to be offline — nothing was changed. Please try again.",
        },
      });
    } finally {
      setResolving(null);
    }
  }

  const formattedDate = formatLocalDate(today.localDay);
  const hasDeck =
    Boolean(today.deck) && today.cards.length > 0 && today.deck !== null;

  return (
    <div
      data-testid="today-workspace"
      data-local-day={today.localDay}
      data-deck-id={today.deck?.id ?? ""}
      data-commitment-id={today.commitment?.id ?? ""}
      data-commitment-status={today.commitment?.status ?? ""}
      data-commitment-deadline-at={today.commitment?.deadlineAt ?? ""}
      data-day-outcome={today.dayOutcome?.outcome ?? ""}
      data-can-lock={today.canLock ? "true" : "false"}
      data-can-reject={today.canReject ? "true" : "false"}
      data-fresh-rejections-used={today.freshRejectionsUsed}
      data-fresh-rejections-remaining={today.freshRejectionsRemaining}
      data-rejection-count={today.rejectionEvents.length}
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
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {hasDeck ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
              <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
              {today.cards.length} ideas
            </span>
          ) : null}
          {today.canSkip ? (
            <Button
              type="button"
              variant="outline"
              data-testid="today-skip"
              aria-label="Skip today"
              aria-busy={resolving === "skipped" || undefined}
              disabled={resolving !== null}
              onClick={() => void handleSkip("deck")}
              className="h-9 rounded-full border-border bg-card px-4 text-xs font-medium"
            >
              {resolving === "skipped" ? (
                <Spinner aria-hidden="true" className="size-3.5" />
              ) : (
                <SkipForward aria-hidden="true" className="size-3.5" />
              )}
              Skip today
            </Button>
          ) : null}
        </div>
      </header>

      {resolutionError?.scope === "deck" ? (
        <div className="mt-4">
          <ResolutionErrorAlert failure={resolutionError.failure} />
        </div>
      ) : null}

      {today.commitment ? (
        <TodayCommitmentIndicator
          commitment={today.commitment}
          onOpen={() => {
            setResolutionError(null);
            setCommitmentDialogOpen(true);
          }}
        />
      ) : null}

      {today.dayOutcome ? (
        <DayOutcomeBanner outcome={today.dayOutcome} />
      ) : null}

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
        <DeckBrowser
          key={today.deck.id}
          deck={today.deck}
          cards={today.cards}
          commitment={today.commitment}
          canLock={today.canLock}
          lockDisabledReason={today.lockDisabledReason}
          onLocked={handleLocked}
        />
      ) : null}

      <section
        aria-labelledby="today-overview-heading"
        data-testid="today-overview"
        className="mt-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Overview
            </p>
            <h2
              id="today-overview-heading"
              className="mt-1 font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
            >
              Weekly Quota and Content Directions.
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Real Published outcomes from your Content Journal, shown alongside
              Today&apos;s Deck.
            </p>
          </div>
          <p
            data-testid="today-weekly-quota-context"
            className="inline-flex shrink-0 items-center rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground"
          >
            {today.weeklyProgress.publishedCount} Published this week
            {today.weeklyProgress.weeklyQuota !== null
              ? ` · ${today.weeklyProgress.weeklyQuota} Weekly Quota`
              : " · No Weekly Quota"}
          </p>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <article
            data-testid="today-weekly-quota-card"
            className="rounded-2xl border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-semibold tracking-tight text-foreground">
                  Weekly Quota progress
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Cumulative Published by Local Day, Monday through Sunday.
                </p>
              </div>
            </div>
            <div className="mt-3">
              <WeeklyQuotaChart
                progress={today.weeklyProgress}
                testId="today-weekly-quota-chart"
                aspectRatio={CHART_ASPECT_RATIOS.weeklyQuotaCompact}
              />
            </div>
          </article>

          <article
            data-testid="today-direction-card"
            className="rounded-2xl border border-border bg-card p-4 sm:p-5"
          >
            <div className="min-w-0">
              <h3 className="font-serif text-lg font-semibold tracking-tight text-foreground">
                Published by Content Direction
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Cumulative Published since onboarding, grouped by the Content
                Direction snapshotted at Lock.
              </p>
            </div>
            <div className="mt-3">
              <DirectionPublishedChart
                history={today.directionHistory}
                testId="today-direction-chart"
                aspectRatio={CHART_ASPECT_RATIOS.directionPublished}
              />
            </div>
          </article>
        </div>
      </section>

      <CommitmentDialog
        commitment={today.commitment}
        open={commitmentDialogOpen && today.commitment !== null}
        onOpenChange={(open) => {
          setCommitmentDialogOpen(open);
          if (!open) {
            setResolutionError((current) =>
              current?.scope === "dialog" ? null : current,
            );
          }
        }}
        resolutionControls={
          today.commitment && today.commitment.status === "active" ? (
            <CommitmentResolutionControls
              key={today.commitment.id}
              commitment={today.commitment}
              pending={resolving}
              error={
                resolutionError?.scope === "dialog"
                  ? resolutionError.failure
                  : null
              }
              canReject={today.canReject}
              rejectDisabledReason={today.rejectDisabledReason}
              freshRejectionsUsed={today.freshRejectionsUsed}
              freshRejectionsRemaining={today.freshRejectionsRemaining}
              rejectionCount={today.rejectionEvents.length}
              onPublish={handlePublish}
              onReject={handleReject}
              onSkip={() => handleSkip("dialog", today.commitment!.id)}
            />
          ) : null
        }
      />
    </div>
  );
}
