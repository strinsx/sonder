"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import { updateLanguageAction } from "@/app/actions/settings";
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
import {
  LANGUAGE_OPTIONS,
  MATCH_ANSWERS_LANGUAGE,
  type LanguagePreference,
  type SupportedLanguage,
} from "@/lib/sonder/types";
import { cn } from "@/lib/utils";

export function SettingsLanguage({
  initialLanguage,
  matchedLanguage,
}: {
  initialLanguage: LanguagePreference;
  matchedLanguage: SupportedLanguage;
}) {
  const router = useRouter();
  const [language, setLanguage] =
    useState<LanguagePreference>(initialLanguage);
  const [pending, setPending] = useState<LanguagePreference | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const writingLanguage =
    language === MATCH_ANSWERS_LANGUAGE ? matchedLanguage : language;
  const pendingEffective =
    pending === null
      ? writingLanguage
      : pending === MATCH_ANSWERS_LANGUAGE
        ? matchedLanguage
        : pending;
  const dialogOpen = pending !== null;

  function requestChange(next: LanguagePreference) {
    if (next === language || saving) return;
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
    if (!pending || saving) return;
    const next = pending;
    setSaving(true);
    setError(null);

    try {
      const result = await updateLanguageAction(next);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setLanguage(result.data.language);
      setPending(null);
      toast.success("All changes saved", {
        description:
          result.data.language === MATCH_ANSWERS_LANGUAGE
            ? `Sonder will now match your answers — currently ${matchedLanguage}.`
            : `Sonder will now write in ${result.data.language}.`,
      });
      router.refresh();
    } catch {
      setError(
        "We could not save your language. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        data-testid="settings-language"
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_230px]"
      >
        <div>
          <label htmlFor="settings-language" className="block">
            <span className="text-xs font-semibold text-foreground">
              Writing language
            </span>
            <span
              id="settings-language-help"
              className="mt-1 block text-[11px] leading-relaxed text-muted-foreground"
            >
              Defaults to the dominant language of your Onboarding Answers.
            </span>
          </label>
          <div className="relative mt-2.5">
            <select
              id="settings-language"
              value={language}
              aria-describedby="settings-language-help"
              disabled={saving}
              onChange={(event) =>
                requestChange(event.target.value as LanguagePreference)
              }
              className={cn(
                "h-10 w-full appearance-none rounded-lg border border-border bg-card pl-3.5 pr-9 text-[13px] font-medium text-foreground outline-none transition-colors focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 disabled:opacity-60",
              )}
            >
              {LANGUAGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === MATCH_ANSWERS_LANGUAGE
                    ? `${option.label} (default)`
                    : option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-background/70 p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            Writing in
          </p>
          <p
            data-testid="settings-effective-language"
            className="mt-1.5 text-xl font-semibold tracking-tight text-foreground"
          >
            {writingLanguage}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            {language === MATCH_ANSWERS_LANGUAGE
              ? "Matched from the dominant language of your answers."
              : "Explicit override. Your answers can stay in any language."}
          </p>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              {pending === MATCH_ANSWERS_LANGUAGE
                ? "Match your answers again?"
                : `Change writing language to ${pending ?? pendingEffective}?`}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {pending === MATCH_ANSWERS_LANGUAGE
                ? `Sonder will use the dominant language of your Onboarding Answers — currently ${matchedLanguage} — for Content Directions, Content Ideas, replacements, and future Decks.`
                : `Content Directions, Content Ideas, replacements, and future Decks will be written in ${pendingEffective} from now on. Your answers can stay in any language.`}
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
              onClick={confirmChange}
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : null}
              {saving
                ? "Saving…"
                : pending === MATCH_ANSWERS_LANGUAGE
                  ? "Use Match my answers"
                  : `Use ${pendingEffective}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
