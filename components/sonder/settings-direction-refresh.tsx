"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  LoaderCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import {
  applyDirectionRefreshAction,
  proposeDirectionRefreshAction,
} from "@/app/actions/direction-refresh";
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
import { detectDominantLanguage } from "@/lib/sonder/language";
import {
  GOALS,
  MAX_CONTENT_DIRECTIONS,
  MIN_CONTENT_DIRECTIONS,
  ONBOARDING_QUESTIONS,
  PLATFORMS,
  Q5_PROMPT,
  type ContentDirection,
  type ContentDirectionDraft,
  type GoalId,
  type LanguagePreference,
  type OnboardingAnswers,
  type Platform,
} from "@/lib/sonder/types";
import { cn } from "@/lib/utils";

type Step = "confirm" | "questions" | "review";
type ActiveDecision = "keep" | "replace";
type ProposedDecision = "keep" | "skip";

const INPUT_CLASS =
  "w-full rounded-xl border border-border bg-card px-3.5 py-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20";

function cloneAnswers(answers: OnboardingAnswers): OnboardingAnswers {
  return { ...answers, platforms: [...answers.platforms] };
}

export function SettingsDirectionRefresh({
  initialAnswers,
  initialLanguage,
  initialActiveDirections,
  initialRetiredDirections,
}: {
  initialAnswers: OnboardingAnswers;
  initialLanguage: LanguagePreference;
  initialActiveDirections: ContentDirection[];
  initialRetiredDirections: ContentDirection[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("confirm");
  const [savedAnswers, setSavedAnswers] = useState<OnboardingAnswers>(() =>
    cloneAnswers(initialAnswers),
  );
  const language: LanguagePreference = initialLanguage;
  const [activeDirections, setActiveDirections] = useState<ContentDirection[]>(
    initialActiveDirections,
  );
  const [retiredDirections, setRetiredDirections] = useState<
    ContentDirection[]
  >(initialRetiredDirections);

  const [answers, setAnswers] = useState<OnboardingAnswers>(() =>
    cloneAnswers(initialAnswers),
  );
  const [proposedDirections, setProposedDirections] = useState<
    ContentDirectionDraft[]
  >([]);
  const [activeDecisions, setActiveDecisions] = useState<
    Record<string, ActiveDecision>
  >({});
  const [proposedDecisions, setProposedDecisions] = useState<
    Record<number, ProposedDecision>
  >({});
  const [proposing, setProposing] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const localMatchedLanguage = detectDominantLanguage(answers);
  const localWritingLanguage =
    language === "match_answers" ? localMatchedLanguage : language;
  const hasPlatform =
    answers.platforms.length > 0 || answers.otherPlatform.trim().length > 0;
  const answersComplete =
    [answers.q1, answers.q2, answers.q3, answers.q4].every(
      (value) => value.trim().length > 0,
    ) &&
    hasPlatform &&
    answers.goal !== "";

  const keptActiveCount = activeDirections.filter(
    (direction) => activeDecisions[direction.id] === "keep",
  ).length;
  const keptProposedCount = proposedDirections.filter(
    (_direction, index) => proposedDecisions[index] === "keep",
  ).length;
  const resultingActiveCount = keptActiveCount + keptProposedCount;
  const activeCountValid =
    resultingActiveCount >= MIN_CONTENT_DIRECTIONS &&
    resultingActiveCount <= MAX_CONTENT_DIRECTIONS;

  const matchedFromSaved = detectDominantLanguage(savedAnswers);
  const writingFromSaved =
    language === "match_answers" ? matchedFromSaved : language;

  function requestRefresh() {
    setStep("confirm");
    setProposalError(null);
    setApplyError(null);
    setOpen(true);
  }

  function startRefresh() {
    setAnswers(cloneAnswers(savedAnswers));
    setStep("questions");
    setProposedDirections([]);
    setActiveDecisions({});
    setProposedDecisions({});
    setProposalError(null);
    setApplyError(null);
  }

  function handleOpenChange(next: boolean) {
    if (!next && (proposing || applying)) return;
    setOpen(next);
    if (!next) {
      setProposalError(null);
      setApplyError(null);
    }
  }

  function updateAnswer<K extends keyof OnboardingAnswers>(
    key: K,
    value: OnboardingAnswers[K],
  ) {
    setAnswers((current) => ({ ...current, [key]: value }));
  }

  function togglePlatform(platform: Platform) {
    setAnswers((current) => ({
      ...current,
      platforms: current.platforms.includes(platform)
        ? current.platforms.filter((item) => item !== platform)
        : [...current.platforms, platform],
    }));
  }

  async function handlePropose() {
    if (!answersComplete || proposing) return;
    setProposing(true);
    setProposalError(null);

    try {
      const result = await proposeDirectionRefreshAction(answers);
      if (!result.ok) {
        setProposalError(result.error);
        return;
      }
      const proposal = result.data;
      setAnswers(cloneAnswers(proposal.answers));
      setProposedDirections(proposal.proposedDirections);
      setActiveDirections(proposal.activeDirections);
      setRetiredDirections(proposal.retiredDirections);
      setActiveDecisions(
        Object.fromEntries(
          proposal.activeDirections.map((direction) => [
            direction.id,
            "keep" as const,
          ]),
        ),
      );
      setProposedDecisions(
        Object.fromEntries(
          proposal.proposedDirections.map((_direction, index) => [
            index,
            "skip" as const,
          ]),
        ),
      );
      setStep("review");
    } catch {
      setProposalError(
        "We could not draft refreshed Content Directions. Check your connection and try again.",
      );
    } finally {
      setProposing(false);
    }
  }

  async function handleApply() {
    if (!activeCountValid || applying) return;
    setApplying(true);
    setApplyError(null);

    try {
      const result = await applyDirectionRefreshAction({
        answers,
        proposedDirections,
        activeDecisions: activeDirections.map((direction) => ({
          id: direction.id,
          action: activeDecisions[direction.id] ?? "keep",
        })),
        proposedDecisions: proposedDirections.map((_direction, index) => ({
          index,
          action: proposedDecisions[index] ?? "skip",
        })),
      });
      if (!result.ok) {
        setApplyError(result.error);
        return;
      }

      const applied = result.data;
      setSavedAnswers(cloneAnswers(applied.answers));
      setActiveDirections(applied.activeDirections);
      setRetiredDirections(applied.retiredDirections);
      setOpen(false);
      toast.success("All changes saved", {
        description: `${applied.activeDirections.length} active Content Directions are ready. Today's Commitment and current Deck stay unchanged; new directions shape future Decks.`,
      });
      router.refresh();
    } catch {
      setApplyError(
        "We could not save your refreshed Content Directions. Nothing was changed — check your connection and try again.",
      );
    } finally {
      setApplying(false);
    }
  }

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {activeDirections.length > 0 ? (
          <ol
            data-testid="settings-active-directions"
            className="divide-y divide-border"
          >
            {activeDirections.map((direction, index) => (
              <li
                key={direction.id}
                data-testid="settings-active-direction"
                className="flex gap-3 px-4 py-3.5"
              >
                <span
                  aria-hidden="true"
                  className="pt-0.5 font-mono text-[10px] text-primary"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold tracking-tight text-foreground">
                    {direction.name}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {direction.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="px-4 py-3.5 text-sm leading-relaxed text-muted-foreground">
            No active Content Directions yet. Approve three to five during
            onboarding to shape your Deck.
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/60 px-4 py-3">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            A refresh keeps the answers you already gave and pre-fills them.
            Written in{" "}
            <span className="font-semibold text-foreground">
              {writingFromSaved}
            </span>
            {language === "match_answers"
              ? " · matched to your answers."
              : " · your chosen language."}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={requestRefresh}
            data-testid="refresh-directions-trigger"
            className="h-9 shrink-0 rounded-lg px-3.5 text-xs font-semibold"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Refresh directions
          </Button>
        </div>
      </div>

      {retiredDirections.length > 0 ? (
        <details
          data-testid="retired-directions"
          className="mt-3 rounded-xl border border-border bg-card"
        >
          <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-foreground">
            Retired Content Directions ({retiredDirections.length})
          </summary>
          <ol className="divide-y divide-border border-t border-border">
            {retiredDirections.map((direction) => (
              <li
                key={direction.id}
                data-testid="retired-direction"
                className="px-4 py-3"
              >
                <p className="text-xs font-semibold text-foreground">
                  {direction.name}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  {direction.description}
                </p>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          className={
            step === "confirm"
              ? "sm:max-w-md"
              : "max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
          }
        >
          {step === "confirm" ? (
            <>
              <DialogHeader>
                <DialogTitle className="font-serif text-xl font-semibold">
                  Refresh Content Directions?
                </DialogTitle>
                <DialogDescription className="leading-relaxed">
                  This reopens your five onboarding questions pre-filled, then
                  proposes a new set of Content Directions. Nothing changes
                  until you keep or replace each one.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={startRefresh}
                  data-testid="refresh-confirm"
                  className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
                >
                  <RefreshCw aria-hidden="true" className="size-4" />
                  Start refresh
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-semibold">
              Refresh Content Directions
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {step === "questions"
                ? "Your five Onboarding Questions are pre-filled with your current answers. Edit anything that changed, then ask Sonder to propose a fresh set. Nothing is saved until you apply the refresh."
                : "Keep or replace each current Content Direction and choose which proposed directions to keep. End with 3–5 active Content Directions."}
            </DialogDescription>
          </DialogHeader>

          {step === "questions" ? (
            <div data-testid="refresh-questions" className="space-y-5">
              <p className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                Writing language:{" "}
                <span className="font-semibold text-foreground">
                  {localWritingLanguage}
                </span>
                {language === "match_answers"
                  ? ` · matched to your answers (saved: ${matchedFromSaved})`
                  : " · your chosen language in Settings"}
                . Change it in the Language section if needed.
              </p>

              {ONBOARDING_QUESTIONS.map((question, index) => (
                <div key={question.id}>
                  <label
                    htmlFor={`refresh-${question.id}`}
                    className="block text-xs font-semibold text-foreground"
                  >
                    {question.prompt}
                  </label>
                  <p
                    id={`refresh-${question.id}-helper`}
                    className="mt-1 text-[11px] leading-relaxed text-muted-foreground"
                  >
                    {question.helper}
                  </p>
                  <textarea
                    id={`refresh-${question.id}`}
                    value={answers[question.id]}
                    onChange={(event) =>
                      updateAnswer(question.id, event.target.value)
                    }
                    rows={3}
                    maxLength={4000}
                    autoFocus={index === 0}
                    aria-describedby={`refresh-${question.id}-helper`}
                    placeholder={`Answer question ${index + 1}…`}
                    className={cn(INPUT_CLASS, "mt-2 min-h-20 resize-y")}
                  />
                </div>
              ))}

              <div>
                <fieldset>
                  <legend className="text-xs font-semibold text-foreground">
                    {Q5_PROMPT}
                  </legend>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {PLATFORMS.map((platform) => {
                      const selected = answers.platforms.includes(platform);
                      return (
                        <button
                          key={platform}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => togglePlatform(platform)}
                          className={cn(
                            "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                            selected
                              ? "border-primary bg-primary/12 text-primary"
                              : "border-border bg-background/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                          )}
                        >
                          {selected ? (
                            <Check aria-hidden="true" className="size-3" />
                          ) : null}
                          {platform}
                        </button>
                      );
                    })}
                  </div>

                  <label className="mt-3 block">
                    <span className="text-xs font-semibold text-foreground">
                      Other platform (optional)
                    </span>
                    <input
                      type="text"
                      value={answers.otherPlatform}
                      onChange={(event) =>
                        updateAnswer("otherPlatform", event.target.value)
                      }
                      placeholder="e.g. Substack Notes"
                      className={cn(INPUT_CLASS, "mt-1.5 h-11 py-0")}
                    />
                  </label>
                </fieldset>

                <fieldset className="mt-4">
                  <legend className="text-xs font-semibold text-foreground">
                    What do you want to achieve?
                  </legend>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {GOALS.map((goal) => {
                      const selected = answers.goal === goal.id;
                      return (
                        <button
                          key={goal.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            updateAnswer("goal", goal.id as GoalId)
                          }
                          className={cn(
                            "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                            selected
                              ? "border-primary bg-primary/10"
                              : "border-border bg-background/50 hover:border-primary/40",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                              selected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card",
                            )}
                          >
                            {selected ? (
                              <Check
                                aria-hidden="true"
                                className="size-2.5"
                              />
                            ) : null}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-snug text-foreground">
                              {goal.label}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                              {goal.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <label className="mt-4 block">
                  <span className="text-xs font-semibold text-foreground">
                    Anything else? (optional)
                  </span>
                  <textarea
                    value={answers.notes}
                    onChange={(event) =>
                      updateAnswer("notes", event.target.value)
                    }
                    rows={2}
                    maxLength={4000}
                    placeholder="A launch, a constraint, a platform you're curious about…"
                    className={cn(INPUT_CLASS, "mt-2 resize-y")}
                  />
                </label>
              </div>

              {proposalError ? (
                <Alert
                  role="alert"
                  data-testid="refresh-proposal-error"
                  className="border-destructive/25 bg-destructive/5"
                >
                  <AlertDescription className="text-sm text-foreground">
                    {proposalError}
                  </AlertDescription>
                </Alert>
              ) : null}

              {proposing ? (
                <p
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 text-xs leading-relaxed text-muted-foreground"
                >
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-3.5 animate-spin text-primary"
                  />
                  Drafting new Content Directions in {localWritingLanguage}…
                </p>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                  disabled={proposing}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => void handlePropose()}
                  disabled={!answersComplete || proposing}
                  aria-busy={proposing}
                  data-testid="refresh-propose"
                  className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
                >
                  {proposing ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin"
                    />
                  ) : (
                    <Sparkles aria-hidden="true" className="size-4" />
                  )}
                  {proposing
                    ? "Drafting new Content Directions…"
                    : "Propose new Content Directions"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div data-testid="refresh-review" className="space-y-5">
              <p className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                Written in{" "}
                <span className="font-semibold text-foreground">
                  {localWritingLanguage}
                </span>
                . Today&apos;s Commitment and cached Deck stay frozen; these
                choices shape future Decks.
              </p>

              <section aria-labelledby="refresh-current-directions-heading">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="refresh-current-directions-heading"
                    className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                  >
                    Current Content Directions
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    Keep or replace each one
                  </span>
                </div>
                <ol className="mt-2 space-y-2">
                  {activeDirections.map((direction) => {
                    const decision =
                      activeDecisions[direction.id] ?? "keep";
                    return (
                      <li
                        key={direction.id}
                        data-testid="refresh-active-direction"
                        data-direction-id={direction.id}
                        data-decision={decision}
                        className="rounded-xl border border-border bg-card p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold tracking-tight text-foreground">
                              {direction.name}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                              {direction.description}
                            </p>
                          </div>
                          <div
                            role="group"
                            aria-label={`Keep or replace ${direction.name}`}
                            className="flex shrink-0 overflow-hidden rounded-lg border border-border"
                          >
                            <button
                              type="button"
                              aria-pressed={decision === "keep"}
                              aria-label={`Keep ${direction.name}`}
                              data-testid="refresh-active-keep"
                              onClick={() =>
                                setActiveDecisions((current) => ({
                                  ...current,
                                  [direction.id]: "keep",
                                }))
                              }
                              className={cn(
                                "h-8 px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                                decision === "keep"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-background text-muted-foreground hover:text-foreground",
                              )}
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              aria-pressed={decision === "replace"}
                              aria-label={`Replace ${direction.name}`}
                              data-testid="refresh-active-replace"
                              onClick={() =>
                                setActiveDecisions((current) => ({
                                  ...current,
                                  [direction.id]: "replace",
                                }))
                              }
                              className={cn(
                                "h-8 border-l border-border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                                decision === "replace"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-background text-muted-foreground hover:text-foreground",
                              )}
                            >
                              Replace
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>

              <section aria-labelledby="refresh-proposed-directions-heading">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="refresh-proposed-directions-heading"
                    className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                  >
                    Proposed Content Directions
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    Keep to add · Skip leaves it out
                  </span>
                </div>
                <ol className="mt-2 space-y-2">
                  {proposedDirections.map((direction, index) => {
                    const decision = proposedDecisions[index] ?? "skip";
                    return (
                      <li
                        key={`${direction.name}-${index}`}
                        data-testid="refresh-proposed-direction"
                        data-proposed-index={index}
                        data-decision={decision}
                        className="rounded-xl border border-border bg-card p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold tracking-tight text-foreground">
                              {direction.name}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                              {direction.description}
                            </p>
                          </div>
                          <div
                            role="group"
                            aria-label={`Keep or skip proposed direction ${index + 1}: ${direction.name}`}
                            className="flex shrink-0 overflow-hidden rounded-lg border border-border"
                          >
                            <button
                              type="button"
                              aria-pressed={decision === "keep"}
                              aria-label={`Keep proposed direction ${index + 1}: ${direction.name}`}
                              data-testid="refresh-proposed-keep"
                              onClick={() =>
                                setProposedDecisions((current) => ({
                                  ...current,
                                  [index]: "keep",
                                }))
                              }
                              className={cn(
                                "h-8 px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                                decision === "keep"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-background text-muted-foreground hover:text-foreground",
                              )}
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              aria-pressed={decision === "skip"}
                              aria-label={`Skip proposed direction ${index + 1}: ${direction.name}`}
                              data-testid="refresh-proposed-skip"
                              onClick={() =>
                                setProposedDecisions((current) => ({
                                  ...current,
                                  [index]: "skip",
                                }))
                              }
                              className={cn(
                                "h-8 border-l border-border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                                decision === "skip"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-background text-muted-foreground hover:text-foreground",
                              )}
                            >
                              Skip
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>

              <div className="rounded-xl border border-border bg-background/60 px-3.5 py-3">
                <p
                  data-testid="refresh-active-count"
                  className="text-xs font-semibold text-foreground"
                >
                  {resultingActiveCount} active after refresh
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  Keep between {MIN_CONTENT_DIRECTIONS} and{" "}
                  {MAX_CONTENT_DIRECTIONS} active Content Directions. Replaced
                  directions are retired and kept in your history; skipped
                  proposals are not saved.
                </p>
                {!activeCountValid ? (
                  <Alert
                    role="alert"
                    data-testid="refresh-count-error"
                    className="mt-2 border-destructive/25 bg-destructive/5"
                  >
                    <AlertDescription className="text-xs leading-relaxed text-foreground">
                      Keep between {MIN_CONTENT_DIRECTIONS} and{" "}
                      {MAX_CONTENT_DIRECTIONS} active Content Directions.
                      Currently {resultingActiveCount}.
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>

              {applyError ? (
                <Alert
                  role="alert"
                  data-testid="refresh-apply-error"
                  className="border-destructive/25 bg-destructive/5"
                >
                  <AlertDescription className="text-sm text-foreground">
                    {applyError}
                  </AlertDescription>
                </Alert>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setApplyError(null);
                    setStep("questions");
                  }}
                  disabled={applying}
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  Back to answers
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                  disabled={applying}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => void handleApply()}
                  disabled={!activeCountValid || applying}
                  aria-busy={applying}
                  data-testid="refresh-apply"
                  className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
                >
                  {applying ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin"
                    />
                  ) : (
                    <Check aria-hidden="true" className="size-4" />
                  )}
                  {applying ? "Saving…" : "Save refreshed directions"}
                </Button>
              </DialogFooter>
            </div>
          )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
