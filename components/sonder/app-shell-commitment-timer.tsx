"use client";

import Link from "next/link";
import { Clock3 } from "lucide-react";

import { CommitmentCountdown } from "@/components/sonder/commitment-timer";
import type { Commitment } from "@/lib/sonder/types";

export function AppShellCommitmentTimer({
  commitment,
}: {
  commitment: Commitment | null;
}) {
  if (!commitment) return null;

  return (
    <div
      data-testid="app-shell-commitment-timer"
      className="flex min-w-0 items-center justify-between gap-3"
    >
      <Link
        href="/today"
        className="inline-flex min-w-0 items-center gap-2 rounded-lg text-xs font-medium text-foreground outline-none transition-colors hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Clock3 aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className="hidden truncate sm:inline">
          Commitment · {commitment.directionSnapshot.name}
        </span>
        <span className="sm:hidden">Commitment</span>
      </Link>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <span>Deadline in</span>
        <CommitmentCountdown
          deadlineAt={commitment.deadlineAt}
          testId="app-shell-commitment-countdown"
          className="font-semibold text-primary"
        />
      </span>
    </div>
  );
}
