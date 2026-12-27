"use client";

import type { ReactNode } from "react";
import {
  CheckCircle2,
  Clock3,
  LockKeyhole,
  SkipForward,
} from "lucide-react";

import { CommitmentCountdown } from "@/components/sonder/commitment-timer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Commitment } from "@/lib/sonder/types";

export function CommitmentDialog({
  commitment,
  open,
  onOpenChange,
  resolutionControls,
}: {
  commitment: Commitment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Slot for Publish / Reject / Skip controls in later tickets. */
  resolutionControls?: ReactNode;
}) {
  if (!commitment) return null;

  const idea = commitment.ideaSnapshot;
  const direction = commitment.directionSnapshot;
  const active = commitment.status === "active";
  const title =
    commitment.status === "published"
      ? "Commitment Published"
      : commitment.status === "skipped"
        ? "Day Skipped"
        : commitment.status === "missed"
          ? "Day Missed"
          : "Content Idea Locked";
  const description = active
    ? "You committed to this Content Idea and Content Direction for today. The Deadline is fixed at local midnight — keep browsing your Deck while it runs."
    : commitment.status === "published"
      ? "Today's Commitment is closed as Published and counts toward your Weekly Quota. Keep browsing today's Deck — Locking is disabled until tomorrow."
      : commitment.status === "skipped"
        ? "Today is closed as Skipped. Keep browsing today's Deck — Locking is disabled until tomorrow."
        : "This Local Day closed as Missed. Keep browsing today's Deck — Locking is disabled until tomorrow.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="commitment-dialog"
        data-commitment-status={commitment.status}
        className="max-h-[92dvh] gap-5 overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-[0_30px_70px_-45px_rgba(43,36,55,0.6)] sm:max-w-lg"
      >
        <DialogHeader className="gap-2 text-left">
          <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            <LockKeyhole aria-hidden="true" className="size-3.5" />
            Today&apos;s Commitment
          </p>
          <DialogTitle className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            {title}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-border bg-background/70 p-4">
          <span
            data-testid="commitment-direction"
            className="inline-flex max-w-full items-center truncate rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary"
          >
            {direction.name || idea.directionName}
          </span>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            Hook
          </p>
          <h3
            data-testid="commitment-hook"
            className="mt-1 font-serif text-xl font-semibold leading-snug tracking-tight text-foreground"
          >
            {idea.hook}
          </h3>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            Angle
          </p>
          <p
            data-testid="commitment-angle"
            className="mt-1 text-sm leading-relaxed text-muted-foreground"
          >
            {idea.angle}
          </p>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
            <span
              data-testid="commitment-format"
              className="inline-flex items-center rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground"
            >
              {idea.format}
            </span>
            <span
              data-testid="commitment-platform"
              className="inline-flex items-center rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
            >
              {idea.platform}
            </span>
          </div>
        </div>

        {commitment.publishNoteOrLink ? (
          <div
            data-testid="commitment-publish-note"
            className="rounded-xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground"
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Published link or note
            </p>
            <p className="mt-1 break-words leading-relaxed">
              {commitment.publishNoteOrLink}
            </p>
          </div>
        ) : null}

        {active ? (
          <div
            data-testid="commitment-dialog-timer"
            className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/10 px-4 py-3"
          >
            <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
              <Clock3 aria-hidden="true" className="size-4 text-primary" />
              Deadline in
            </span>
            <CommitmentCountdown
              deadlineAt={commitment.deadlineAt}
              testId="commitment-dialog-countdown"
              className="text-lg font-semibold text-primary"
            />
          </div>
        ) : (
          <div
            data-testid="commitment-dialog-resolved"
            data-outcome={commitment.status}
            className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/10 px-4 py-3"
          >
            <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
              {commitment.status === "published" ? (
                <CheckCircle2 aria-hidden="true" className="size-4 text-primary" />
              ) : (
                <SkipForward aria-hidden="true" className="size-4 text-primary" />
              )}
              Resolved for today
            </span>
            <span className="text-sm font-semibold capitalize text-primary">
              {commitment.status}
            </span>
          </div>
        )}

        <DialogFooter className="gap-3 rounded-b-xl border-border bg-muted/40 p-4 sm:flex-col sm:items-stretch">
          {resolutionControls ? (
            <div
              data-testid="commitment-resolution-slot"
              className="flex w-full flex-wrap items-center gap-2"
            >
              {resolutionControls}
            </div>
          ) : null}
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              data-testid="commitment-dialog-dismiss"
              className="h-10 self-end rounded-xl px-4 text-sm font-medium"
            >
              Keep browsing Deck
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
