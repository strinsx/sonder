"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  SkipForward,
  WifiOff,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Commitment } from "@/lib/sonder/types";
import { cn } from "@/lib/utils";

export type ResolutionFailure = {
  message: string;
  code?: string;
};

const INPUT_CLASS =
  "w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20";

export function ResolutionErrorAlert({
  failure,
  testId,
}: {
  failure: ResolutionFailure;
  testId?: string;
}) {
  const offline = failure.code === "OFFLINE";

  return (
    <div
      role="alert"
      data-testid={
        testId ?? (offline ? "resolution-offline-error" : "resolution-error")
      }
      data-code={failure.code ?? "ERROR"}
      className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-foreground"
    >
      {offline ? (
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
          {offline ? "You're offline" : "Couldn't resolve today"}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {failure.message}
        </p>
      </div>
    </div>
  );
}

export function CommitmentResolutionControls({
  commitment,
  pending,
  error,
  onPublish,
  onSkip,
  errorTestId,
}: {
  commitment: Commitment;
  pending: "published" | "skipped" | null;
  error: ResolutionFailure | null;
  onPublish: (noteOrLink: string) => void | Promise<void>;
  onSkip: () => void | Promise<void>;
  errorTestId?: string;
}) {
  const [noteOrLink, setNoteOrLink] = useState("");
  const busy = pending !== null;

  return (
    <div
      data-testid="commitment-resolution-controls"
      data-commitment-id={commitment.id}
      className="w-full space-y-3"
    >
      <div>
        <label
          htmlFor="commitment-publish-note"
          className="block text-xs font-semibold text-foreground"
        >
          Link or note{" "}
          <span className="font-normal text-muted-foreground">
            (optional — never required)
          </span>
        </label>
        <textarea
          id="commitment-publish-note"
          data-testid="publish-note-input"
          value={noteOrLink}
          onChange={(event) => setNoteOrLink(event.target.value)}
          rows={2}
          maxLength={4000}
          disabled={busy}
          placeholder="Add a link or note after you publish — or leave this empty."
          className={cn(INPUT_CLASS, "mt-1.5 resize-y")}
        />
      </div>

      {error ? (
        <ResolutionErrorAlert failure={error} testId={errorTestId} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          data-testid="publish-commitment-button"
          aria-label="Mark Commitment as Published"
          aria-busy={pending === "published" || undefined}
          disabled={busy}
          onClick={() => void onPublish(noteOrLink)}
          className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
        >
          {pending === "published" ? (
            <Spinner aria-hidden="true" className="size-4" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="size-4" />
          )}
          {pending === "published" ? "Publishing..." : "Mark Published"}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="commitment-skip-button"
          aria-label="Skip today"
          aria-busy={pending === "skipped" || undefined}
          disabled={busy}
          onClick={() => void onSkip()}
          className="h-10 rounded-xl border-border bg-card px-4 text-sm font-medium"
        >
          {pending === "skipped" ? (
            <Spinner aria-hidden="true" className="size-4" />
          ) : (
            <SkipForward aria-hidden="true" className="size-4" />
          )}
          {pending === "skipped" ? "Skipping..." : "Skip today"}
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Published is one tap on the honor system and counts toward your Weekly
        Quota. Skipped closes today without publishing. Both are final at local
        midnight.
      </p>
    </div>
  );
}
