"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import { updateWeeklyQuotaAction } from "@/app/actions/settings";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WEEKLY_QUOTA_MAX, WEEKLY_QUOTA_MIN } from "@/lib/sonder/types";
import { cn } from "@/lib/utils";

const QUOTA_OPTIONS = Array.from(
  { length: WEEKLY_QUOTA_MAX - WEEKLY_QUOTA_MIN + 1 },
  (_, index) => WEEKLY_QUOTA_MIN + index,
);

function piecesLabel(value: number): string {
  return `${value} ${value === 1 ? "piece" : "pieces"}`;
}

export function SettingsWeeklyQuota({
  initialQuota,
  initialPublishedCount = 0,
  weekStart,
  weekEnd,
}: {
  initialQuota: number | null;
  initialPublishedCount?: number;
  weekStart?: string;
  weekEnd?: string;
}) {
  const router = useRouter();
  const [quota, setQuota] = useState<number | null>(initialQuota);
  const [pending, setPending] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogOpen = pending !== null;

  function requestChange(next: number) {
    if (next === quota || saving) return;
    setError(null);
    setPending(next);
  }

  function handleDialogOpenChange(open: boolean) {
    if (!open && !saving) {
      setPending(null);
      setError(null);
    }
  }

  async function confirmChange() {
    if (pending === null || saving) return;
    const next = pending;
    setSaving(true);
    setError(null);

    try {
      const result = await updateWeeklyQuotaAction(next);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setQuota(result.data.weeklyQuota);
      setPending(null);
      toast.success("All changes saved", {
        description: `Weekly Quota is now ${piecesLabel(result.data.weeklyQuota)} per week, effective immediately for the current Monday–Sunday week.`,
      });
      router.refresh();
    } catch {
      setError(
        "We could not save your Weekly Quota. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        data-testid="settings-weekly-quota"
        className="rounded-xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p
              id="settings-weekly-quota-label"
              className="text-xs font-semibold text-foreground"
            >
              Pieces per week
            </p>
            <div
              role="group"
              aria-labelledby="settings-weekly-quota-label"
              className="mt-2.5 flex flex-wrap gap-1.5"
            >
              {QUOTA_OPTIONS.map((value) => {
                const selected = quota === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${piecesLabel(value)} per week`}
                    onClick={() => requestChange(value)}
                    disabled={saving}
                    className={cn(
                      "grid size-10 place-items-center rounded-lg border text-sm font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25 disabled:opacity-60",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background/60 text-foreground hover:border-primary/50",
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 max-w-xs text-[11px] leading-relaxed text-muted-foreground">
              Most creators land between 3 and 4. Pick what you can repeat on a
              normal week, not an ideal one.
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-border bg-background/70 p-4 sm:w-[230px]">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              This week · Mon–Sun
            </p>
            <p className="mt-1.5 text-3xl font-semibold tracking-tight text-foreground">
              <span data-testid="weekly-quota-published-count">
                {initialPublishedCount}
              </span>
              <span className="text-lg font-medium text-muted-foreground">
                {" "}
                / {quota ?? "—"}
              </span>
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              pieces Published so far. Only Published entries count, and
              changing the quota updates the target now.
            </p>
            {weekStart && weekEnd ? (
              <p
                data-testid="weekly-quota-week-range"
                className="mt-1 text-[11px] leading-relaxed text-muted-foreground"
              >
                Current week: Mon {weekStart} – Sun {weekEnd}.
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              {pending === null
                ? "Change Weekly Quota?"
                : `Change Weekly Quota to ${piecesLabel(pending)} per week?`}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {quota === null ? "Not set" : `${piecesLabel(quota)} per week`} →{" "}
              {pending === null
                ? "the new quota"
                : `${piecesLabel(pending)} per week`}
              . The new target applies immediately to the current Monday–Sunday
              local week; only Published entries count toward it.
            </DialogDescription>
          </DialogHeader>

          {error ? (
            <Alert
              role="alert"
              className="border-destructive/25 bg-destructive/5"
            >
              <AlertDescription className="text-sm text-foreground">
                {error}
              </AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPending(null);
                setError(null);
              }}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void confirmChange()}
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : (
                <Check aria-hidden="true" className="size-4" />
              )}
              {saving || pending === null
                ? "Saving…"
                : `Set quota to ${pending}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
