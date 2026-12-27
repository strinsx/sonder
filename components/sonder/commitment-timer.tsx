"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Formats a remaining duration as HH:MM:SS using the absolute server Deadline.
 */
export function formatRemainingTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Live countdown derived from the server's absolute `deadlineAt` timestamp.
 * Travel or client clock-boundary recalculation never moves the Deadline.
 */
export function CommitmentCountdown({
  deadlineAt,
  className,
  testId,
}: {
  deadlineAt: string;
  className?: string;
  testId?: string;
}) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    function tick() {
      setNowMs(Date.now());
    }
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [deadlineAt]);

  const deadlineMs = Date.parse(deadlineAt);
  const remainingMs =
    nowMs === null || !Number.isFinite(deadlineMs)
      ? null
      : Math.max(0, deadlineMs - nowMs);
  const expired = remainingMs === 0;

  return (
    <span
      role="timer"
      aria-label="Time left before Deadline"
      data-testid={testId}
      data-expired={expired ? "true" : "false"}
      suppressHydrationWarning
      className={cn("font-mono tabular-nums", className)}
    >
      {remainingMs === null ? "--:--:--" : formatRemainingTime(remainingMs)}
    </span>
  );
}
