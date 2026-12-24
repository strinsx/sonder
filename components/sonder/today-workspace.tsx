"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Clock3,
  RefreshCw,
  Sparkles,
  Sun,
} from "lucide-react";

import {
  getTodayStateAction,
  reportTimezoneAction,
  startDeckAction,
} from "@/app/actions/today";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { TodayState } from "@/lib/sonder/service";
import { formatLocalDate } from "@/lib/sonder/time";
import type { IdeaCard } from "@/lib/sonder/types";

type Failure = {
  message: string;
  code?: string;
};

function browserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone && timezone.trim().length > 0 ? timezone : "UTC";
  } catch {
    return "UTC";
  }
}

function IdeaCardItem({ card }: { card: IdeaCard }) {
  return (
    <article
      data-testid="idea-card"
      data-card-position={card.position}
      className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-none"
    >
      <div className="flex items-center justify-between gap-3">
        <span
          data-testid="idea-card-direction"
          className="inline-flex max-w-[75%] items-center truncate rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary"
        >
          {card.directionName}
        </span>
        <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
          {String(card.position + 1).padStart(2, "0")}
        </span>
      </div>

      <h2 className="mt-4 font-serif text-xl font-semibold leading-snug tracking-tight text-foreground">
        {card.hook}
      </h2>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
        {card.angle}
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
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
  );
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
  const hasDeck = Boolean(today.deck) && today.cards.length > 0;

  return (
    <div data-testid="today-workspace" data-local-day={today.localDay}>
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
              ? "Today's Deck is ready. Browse your Content Ideas, shaped by your active Content Directions."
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

      {!starting && !syncingTimezone && !failure && hasDeck ? (
        <section
          data-testid="today-deck"
          aria-label={`Today's Deck for ${formattedDate}`}
          className="mt-8"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {today.cards.map((card) => (
              <IdeaCardItem key={card.id} card={card} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
