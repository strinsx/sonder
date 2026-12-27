"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  approveDirectionsAction,
  completeOnboardingAction,
  proposeDirectionsAction,
  saveOnboardingAnswersAction,
  saveOnboardingDraftAction,
  suggestWeeklyQuotaAction,
} from "@/app/actions/onboarding";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { detectDominantLanguage } from "@/lib/sonder/language";
import {
  GOALS,
  LANGUAGE_OPTIONS,
  MAX_CONTENT_DIRECTIONS,
  MIN_CONTENT_DIRECTIONS,
  ONBOARDING_QUESTIONS,
  PLATFORMS,
  Q5_PROMPT,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  type ContentDirection,
  type GoalId,
  type LanguagePreference,
  type OnboardingAnswers,
  type Platform,
  type WeeklyQuotaSuggestion,
} from "@/lib/sonder/types";
import { cn } from "@/lib/utils";

type Step =
  | "language"
  | "q1"
  | "q2"
  | "q3"
  | "q4"
  | "q5"
  | "proposing"
  | "directions"
  | "quota";

type DraftDirection = {
  key: string;
  name: string;
  description: string;
};

const TEXT_STEPS = ["q1", "q2", "q3", "q4"] as const;
type TextStep = (typeof TEXT_STEPS)[number];

const TOTAL_STEPS = 8;

const STEP_NUMBER: Record<Step, number> = {
  language: 1,
  q1: 2,
  q2: 3,
  q3: 4,
  q4: 5,
  q5: 6,
  proposing: 7,
  directions: 7,
  quota: 8,
};

const QUOTA_OPTIONS = Array.from(
  { length: WEEKLY_QUOTA_MAX - WEEKLY_QUOTA_MIN + 1 },
  (_, index) => WEEKLY_QUOTA_MIN + index,
);

function browserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone && timezone.trim().length > 0 ? timezone : "UTC";
  } catch {
    return "UTC";
  }
}

function piecesLabel(value: number): string {
  return `${value} ${value === 1 ? "piece" : "pieces"}`;
}

const INPUT_CLASS =
  "w-full rounded-xl border border-border bg-card px-3.5 py-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20";

const SECONDARY_BUTTON =
  "h-11 rounded-xl border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted";

const PRIMARY_BUTTON =
  "h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/85";

function isTextStep(step: Step): step is TextStep {
  return (TEXT_STEPS as readonly string[]).includes(step);
}

function nextStep(step: Step): Step {
  switch (step) {
    case "language":
      return "q1";
    case "q1":
      return "q2";
    case "q2":
      return "q3";
    case "q3":
      return "q4";
    default:
      return "q5";
  }
}

function previousStep(step: Step): Step {
  switch (step) {
    case "q1":
      return "language";
    case "q2":
      return "q1";
    case "q3":
      return "q2";
    case "q4":
      return "q3";
    default:
      return "q4";
  }
}

export function OnboardingFlow({
  initialLanguage,
  initialAnswers,
  initialDirections = [],
  initialQuota = null,
}: {
  initialLanguage: LanguagePreference;
  initialAnswers: OnboardingAnswers;
  initialDirections?: ContentDirection[];
  initialQuota?: number | null;
}) {
  const router = useRouter();
  const draftKeyRef = useRef(0);
  const hasInitialDirections =
    initialDirections.length >= MIN_CONTENT_DIRECTIONS &&
    initialDirections.length <= MAX_CONTENT_DIRECTIONS;
  const initialStep: Step = hasInitialDirections
    ? "quota"
    : (() => {
        const textAnswers = [
          initialAnswers.q1,
          initialAnswers.q2,
          initialAnswers.q3,
          initialAnswers.q4,
        ];
        const firstEmpty = textAnswers.findIndex(
          (value) => value.trim().length === 0,
        );
        if (firstEmpty === -1) return "q5";
        if (firstEmpty === 0 && textAnswers.every((value) => !value.trim())) {
          return "language";
        }
        return TEXT_STEPS[firstEmpty];
      })();
  const [step, setStep] = useState<Step>(initialStep);
  const [language, setLanguage] = useState<LanguagePreference>(initialLanguage);
  const [answers, setAnswers] = useState<OnboardingAnswers>(() => ({
    ...initialAnswers,
    platforms: [...initialAnswers.platforms],
  }));
  const [saving, setSaving] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftDirection[]>(() =>
    hasInitialDirections
      ? initialDirections.map((direction, index) => ({
          key: `initial-${direction.id}-${index}`,
          name: direction.name,
          description: direction.description,
        }))
      : [],
  );
  const [approvedDirections, setApprovedDirections] =
    useState<ContentDirection[]>(initialDirections);
  const [proposalLoading, setProposalLoading] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [quota, setQuota] = useState<number | null>(initialQuota);
  const [quotaSuggestion, setQuotaSuggestion] =
    useState<WeeklyQuotaSuggestion | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [quotaEdited, setQuotaEdited] = useState(initialQuota !== null);
  const quotaEditedRef = useRef(initialQuota !== null);
  const suggestionRequestedRef = useRef(false);

  const matchedLanguage = detectDominantLanguage(answers);
  const writingLanguage =
    language === "match_answers" ? matchedLanguage : language;
  const stepNumber = STEP_NUMBER[step];
  const progress = Math.round((stepNumber / TOTAL_STEPS) * 100);

  const fetchQuotaSuggestion = useCallback(async () => {
    setQuotaLoading(true);
    setQuotaError(null);
    try {
      const result = await suggestWeeklyQuotaAction();
      if (!result.ok) {
        setQuotaError(result.error);
        return;
      }
      setQuotaSuggestion(result.data);
      if (!quotaEditedRef.current) {
        setQuota(result.data.suggested);
      }
    } catch {
      setQuotaError(
        "We could not suggest a Weekly Quota. Pick a number from 1 to 7 or try again.",
      );
    } finally {
      setQuotaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (step !== "quota" || suggestionRequestedRef.current) return;
    suggestionRequestedRef.current = true;
    void fetchQuotaSuggestion();
  }, [step, fetchQuotaSuggestion]);

  function nextDraftKey(prefix: string): string {
    draftKeyRef.current += 1;
    return `${prefix}-${draftKeyRef.current}`;
  }

  function updateDraft(
    key: string,
    field: "name" | "description",
    value: string,
  ) {
    setDrafts((current) =>
      current.map((draft) =>
        draft.key === key ? { ...draft, [field]: value } : draft,
      ),
    );
  }

  function addDraft() {
    if (drafts.length >= MAX_CONTENT_DIRECTIONS) return;
    setDrafts((current) => [
      ...current,
      { key: nextDraftKey("new"), name: "", description: "" },
    ]);
  }

  function removeDraft(key: string) {
    if (drafts.length <= MIN_CONTENT_DIRECTIONS) return;
    setDrafts((current) => current.filter((draft) => draft.key !== key));
  }

  const draftsReady =
    drafts.length >= MIN_CONTENT_DIRECTIONS &&
    drafts.length <= MAX_CONTENT_DIRECTIONS &&
    drafts.every(
      (draft) =>
        draft.name.trim().length > 0 && draft.description.trim().length > 0,
    );

  async function requestProposal() {
    setProposalError(null);
    setApproveError(null);
    setProposalLoading(true);
    setStep("proposing");

    try {
      const result = await proposeDirectionsAction();
      if (!result.ok) {
        setProposalError(result.error);
        return;
      }
      setDrafts(
        result.data.map((direction, index) => ({
          key: `proposal-${Date.now()}-${index}`,
          name: direction.name,
          description: direction.description,
        })),
      );
      setStep("directions");
    } catch {
      setProposalError(
        "We could not draft your Content Directions. Check your connection and try again.",
      );
    } finally {
      setProposalLoading(false);
    }
  }

  async function handleApprove() {
    if (!draftsReady || approving) return;
    setApproving(true);
    setApproveError(null);

    try {
      const result = await approveDirectionsAction(
        drafts.map(({ name, description }) => ({ name, description })),
      );
      if (!result.ok) {
        setApproveError(result.error);
        return;
      }

      setApprovedDirections(result.data);
      setDrafts(
        result.data.map((direction, index) => ({
          key: `approved-${direction.id}-${index}`,
          name: direction.name,
          description: direction.description,
        })),
      );
      setStep("quota");
      toast.success("Content Directions saved", {
        description: `${result.data.length} active Content Directions are ready. Choose your Weekly Quota next.`,
      });
      router.refresh();
    } catch {
      setApproveError(
        "We could not save your Content Directions. Check your connection and try again.",
      );
    } finally {
      setApproving(false);
    }
  }

  async function handleComplete() {
    if (quota === null || completing) return;
    setCompleting(true);
    setCompleteError(null);

    try {
      const result = await completeOnboardingAction({
        quota,
        timezone: browserTimezone(),
      });
      if (!result.ok) {
        setCompleteError(result.error);
        return;
      }

      toast.success("Onboarding complete", {
        description: `Weekly Quota set to ${piecesLabel(quota)} per week. Your first Deck is ready when you are.`,
      });
      router.push("/today?welcome=1");
      router.refresh();
    } catch {
      setCompleteError(
        "We could not complete onboarding. Your answers are still saved — check your connection and try again.",
      );
    } finally {
      setCompleting(false);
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

  const hasPlatform =
    answers.platforms.length > 0 || answers.otherPlatform.trim().length > 0;
  const q5Complete = hasPlatform && answers.goal !== "";

  async function persistDraft(): Promise<boolean> {
    if (draftSaving) return false;
    setDraftSaving(true);
    setError(null);
    try {
      const result = await saveOnboardingDraftAction({
        language,
        answers,
      });
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      setLanguage(result.data.language);
      setAnswers({
        ...result.data.answers,
        platforms: [...result.data.answers.platforms],
      });
      return true;
    } catch {
      setError(
        "We could not save your onboarding progress. Check your connection and try again.",
      );
      return false;
    } finally {
      setDraftSaving(false);
    }
  }

  async function handleLanguageContinue() {
    if (draftSaving) return;
    const saved = await persistDraft();
    if (!saved) return;
    setError(null);
    setStep(nextStep("language"));
  }

  async function handleTextContinue(currentStep: TextStep) {
    if (draftSaving) return;
    const saved = await persistDraft();
    if (!saved) return;
    setError(null);
    setStep(nextStep(currentStep));
  }

  async function handleSave() {
    if (!q5Complete || saving) return;
    setSaving(true);
    setError(null);

    try {
      const result = await saveOnboardingAnswersAction({
        language,
        answers,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setLanguage(result.data.language);
      setAnswers({
        ...result.data.answers,
        platforms: [...result.data.answers.platforms],
      });
      toast.success("Answers saved", {
        description:
          "Sonder is drafting Content Directions from your answers now.",
      });
      router.refresh();
      await requestProposal();
    } catch {
      setError(
        "We could not save your answers. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Onboarding setup"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_28px_60px_-42px_rgba(43,36,55,0.45)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 sm:px-7">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
          Onboarding
        </p>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {step === "proposing"
            ? `Step ${stepNumber} of ${TOTAL_STEPS} · Drafting directions`
            : step === "directions"
              ? `Step ${stepNumber} of ${TOTAL_STEPS} · Review directions`
              : step === "quota"
                ? `Step ${stepNumber} of ${TOTAL_STEPS} · Weekly Quota`
                : `Step ${stepNumber} of ${TOTAL_STEPS}`}
        </p>
      </header>
      <div className="mt-3 px-5 sm:px-7">
        <Progress
          value={progress}
          aria-label="Onboarding progress"
          className="h-1.5 bg-muted"
        />
      </div>

      <div className="flex flex-col px-5 pb-6 pt-6 sm:px-7 sm:pb-8">
        {step === "language" && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Language
            </p>
            <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
              What language should Sonder write in?
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Your Content Directions, Content Ideas, replacements, and future
              Decks will be written in this language.
            </p>

            <div className="mt-6 space-y-4">
              <button
                type="button"
                aria-pressed={language === "match_answers"}
                onClick={() => setLanguage("match_answers")}
                className={cn(
                  "flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                  language === "match_answers"
                    ? "border-primary bg-primary/10 shadow-[0_8px_24px_-18px_var(--primary)]"
                    : "border-border bg-background/60 hover:border-primary/40",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                    language === "match_answers"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card",
                  )}
                >
                  {language === "match_answers" ? (
                    <Check aria-hidden="true" className="size-3" />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">
                    Match my answers
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    We&apos;ll use the main language of your answers — currently{" "}
                    {matchedLanguage} for what you&apos;ve written so far.
                  </span>
                </span>
              </button>

              <div>
                <p
                  id="language-options-label"
                  className="px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground"
                >
                  Or pick a language
                </p>
                <div
                  role="group"
                  aria-labelledby="language-options-label"
                  className="mt-2 flex flex-wrap gap-2"
                >
                  {LANGUAGE_OPTIONS.filter(
                    (option) => option.value !== "match_answers",
                  ).map((option) => {
                    const selected = language === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setLanguage(option.value)}
                        className={cn(
                          "h-9 rounded-full border px-3.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background/60 text-muted-foreground hover:border-primary/40 hover:bg-card hover:text-foreground",
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {error ? (
              <Alert
                role="alert"
                className="mt-5 border-destructive/25 bg-destructive/5"
              >
                <AlertDescription className="text-sm text-foreground">
                  {error}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="mt-7 flex items-center justify-between gap-3 border-t border-border pt-5">
              <p className="max-w-xs text-[11px] leading-snug text-muted-foreground">
                You can change this later in Settings.
              </p>
              <Button
                type="button"
                onClick={() => void handleLanguageContinue()}
                disabled={draftSaving}
                aria-busy={draftSaving}
                className={PRIMARY_BUTTON}
              >
                {draftSaving ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : null}
                Continue
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
        )}

        {isTextStep(step) && (
          <TextQuestionStep
            step={step}
            value={answers[step]}
            error={error}
            saving={draftSaving}
            onChange={(value) => updateAnswer(step, value)}
            onBack={() => {
              setError(null);
              setStep(previousStep(step));
            }}
            onContinue={() => void handleTextContinue(step)}
          />
        )}

        {step === "q5" && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Platforms &amp; goal · Question 5 of 5
            </p>
            <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
              {Q5_PROMPT}
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Pick every platform you&apos;re considering, then the one goal that
              matters most right now.
            </p>

            <div className="mt-5 space-y-6">
              <fieldset>
                <legend className="text-xs font-semibold text-foreground">
                  Where will you publish?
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

                <label className="mt-4 block">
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
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {hasPlatform
                    ? `${answers.platforms.length + (answers.otherPlatform.trim() ? 1 : 0)} selected.`
                    : "Select at least one platform or add an Other platform."}
                </p>
              </fieldset>

              <fieldset>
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
                        onClick={() => updateAnswer("goal", goal.id as GoalId)}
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
                            <Check aria-hidden="true" className="size-2.5" />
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

              <label className="block">
                <span className="text-xs font-semibold text-foreground">
                  Anything else? (optional)
                </span>
                <textarea
                  value={answers.notes}
                  onChange={(event) => updateAnswer("notes", event.target.value)}
                  rows={2}
                  placeholder="A launch, a constraint, a platform you're curious about…"
                  className={cn(INPUT_CLASS, "mt-2 resize-y")}
                />
              </label>
            </div>

            {error ? (
              <Alert className="mt-5 border-destructive/25 bg-destructive/5">
                <AlertDescription className="text-sm text-foreground">
                  {error}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="mt-6 rounded-xl border border-border bg-background/60 px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground">Next:</span>{" "}
              Sonder proposes 3–5 Content Directions for you to review, then you
              choose your Weekly Quota. Onboarding is not complete until both
              are done.
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError(null);
                  setStep(previousStep(step));
                }}
                disabled={saving}
                className={SECONDARY_BUTTON}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Back
              </Button>
              <Button
                type="button"
                onClick={handleSave}
                disabled={!q5Complete || saving}
                aria-busy={saving}
                className={PRIMARY_BUTTON}
              >
                {saving ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Sparkles aria-hidden="true" className="size-4" />
                )}
                {saving ? "Saving…" : "Save & continue"}
              </Button>
            </div>
          </div>
        )}

        {step === "proposing" && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Content Directions · Step 7 of 8
            </p>
            <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
              {proposalError
                ? "We couldn't draft your Content Directions."
                : "Sonder is drafting your Content Directions."}
            </h2>

            {proposalError ? (
              <>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Your language and Onboarding Questions are still saved, and
                  nothing was lost. Retry now, or go back to edit your answers.
                </p>
                <Alert
                  role="alert"
                  className="mt-5 border-destructive/25 bg-destructive/5"
                >
                  <AlertDescription className="text-sm text-foreground">
                    {proposalError}
                  </AlertDescription>
                </Alert>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setProposalError(null);
                      setError(null);
                      setStep("language");
                    }}
                    disabled={proposalLoading}
                    className={SECONDARY_BUTTON}
                  >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                    Edit answers
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void requestProposal()}
                    disabled={proposalLoading}
                    aria-busy={proposalLoading}
                    className={PRIMARY_BUTTON}
                  >
                    {proposalLoading ? (
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-4 animate-spin"
                      />
                    ) : (
                      <RotateCcw aria-hidden="true" className="size-4" />
                    )}
                    {proposalLoading ? "Retrying…" : "Retry"}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Reading your answers, platforms, goal, and language — drafting
                  3–5 Content Directions in{" "}
                  <span className="font-semibold text-foreground">
                    {writingLanguage}
                  </span>
                  . This usually takes a moment.
                </p>
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-5 rounded-xl border border-border bg-background/50 p-4"
                >
                  <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin text-primary"
                    />
                    Finding themes that fit your work and audience…
                  </p>
                  <div className="mt-4 space-y-3" aria-hidden="true">
                    {[84, 70, 78, 62].map((width, index) => (
                      <div
                        key={index}
                        className="animate-pulse rounded-lg bg-muted/70 p-3.5"
                        style={{ width: `${width}%` }}
                      >
                        <div className="h-3 w-2/3 rounded bg-muted" />
                        <div className="mt-2 h-2.5 w-full rounded bg-muted/80" />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {step === "directions" && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Content Directions · Step 7 of 8
            </p>
            <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
              Review your Content Directions.
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Drafted from your five answers, platforms, goal, and writing
              language. Edit any name or description, keep 3–5, then approve.
            </p>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Written in{" "}
              <span className="font-semibold text-foreground">
                {writingLanguage}
              </span>
              {language === "match_answers"
                ? " · matched to your answers"
                : " · your chosen language"}
              .
            </p>

            <ol className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-background/50">
              {drafts.map((draft, index) => {
                const nameId = `direction-name-${draft.key}`;
                const descriptionId = `direction-description-${draft.key}`;
                return (
                  <li
                    key={draft.key}
                    className="grid gap-1 px-3 py-3.5 sm:grid-cols-[28px_minmax(0,1fr)_32px] sm:gap-2 sm:px-4"
                  >
                    <span className="pt-2 font-mono text-[10px] text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <label htmlFor={nameId} className="sr-only">
                        Content Direction {index + 1} name
                      </label>
                      <input
                        id={nameId}
                        type="text"
                        value={draft.name}
                        onChange={(event) =>
                          updateDraft(draft.key, "name", event.target.value)
                        }
                        placeholder="Name this Content Direction"
                        className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[15px] font-semibold tracking-tight text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border focus-visible:border-primary focus-visible:bg-card focus-visible:ring-3 focus-visible:ring-primary/20"
                      />
                      <label htmlFor={descriptionId} className="sr-only">
                        Content Direction {index + 1} description
                      </label>
                      <textarea
                        id={descriptionId}
                        value={draft.description}
                        onChange={(event) =>
                          updateDraft(
                            draft.key,
                            "description",
                            event.target.value,
                          )
                        }
                        rows={2}
                        placeholder="What does this direction cover, and for whom?"
                        className="mt-0.5 min-h-12 w-full resize-y rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm leading-relaxed text-muted-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border focus-visible:border-primary focus-visible:bg-card focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${draft.name.trim() || `Content Direction ${index + 1}`}`}
                      disabled={
                        drafts.length <= MIN_CONTENT_DIRECTIONS || approving
                      }
                      onClick={() => removeDraft(draft.key)}
                      className="grid size-8 place-items-center justify-self-end rounded-md text-muted-foreground transition-colors outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-3 focus-visible:ring-primary/25 disabled:pointer-events-none disabled:opacity-30"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ol>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={addDraft}
                disabled={
                  drafts.length >= MAX_CONTENT_DIRECTIONS || approving
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-border px-3.5 text-xs font-medium text-muted-foreground transition-colors outline-none hover:border-primary hover:text-primary focus-visible:ring-3 focus-visible:ring-primary/25 disabled:pointer-events-none disabled:opacity-35"
              >
                <Plus aria-hidden="true" className="size-3.5" />
                Add a Content Direction
              </button>
              <span className="text-[11px] text-muted-foreground">
                {drafts.length} of {MAX_CONTENT_DIRECTIONS} ·{" "}
                {MIN_CONTENT_DIRECTIONS} minimum ·{" "}
                {draftsReady
                  ? "ready to approve"
                  : "needs names & descriptions"}
              </span>
            </div>

            {approveError ? (
              <Alert
                role="alert"
                className="mt-5 border-destructive/25 bg-destructive/5"
              >
                <AlertDescription className="text-sm text-foreground">
                  {approveError}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setApproveError(null);
                  setStep("language");
                }}
                disabled={approving}
                className={SECONDARY_BUTTON}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Edit answers
              </Button>
              <Button
                type="button"
                onClick={() => void handleApprove()}
                disabled={!draftsReady || approving}
                aria-busy={approving}
                className={PRIMARY_BUTTON}
              >
                {approving ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Check aria-hidden="true" className="size-4" />
                )}
                {approving
                  ? "Saving…"
                  : `Approve ${drafts.length} Content Directions`}
              </Button>
            </div>
          </div>
        )}

        {step === "quota" && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Weekly Quota · Step 8 of 8
            </p>
            <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
              How many pieces will you publish each week?
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Your {approvedDirections.length} Content Directions are saved.
              Pick from 1 to 7; only Published entries count toward your
              Monday–Sunday local week.
            </p>

            <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
              <div>
                <p
                  id="onboarding-weekly-quota-label"
                  className="text-xs font-semibold text-foreground"
                >
                  Pieces per week
                </p>
                <div
                  role="group"
                  aria-labelledby="onboarding-weekly-quota-label"
                  className="mt-2.5 flex flex-wrap gap-2"
                >
                  {QUOTA_OPTIONS.map((value) => {
                    const selected = quota === value;
                    const suggested = quotaSuggestion?.suggested === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${piecesLabel(value)} per week`}
                        onClick={() => {
                          quotaEditedRef.current = true;
                          setQuotaEdited(true);
                          setCompleteError(null);
                          setQuota(value);
                        }}
                        disabled={completing}
                        className={cn(
                          "relative grid size-11 place-items-center rounded-lg border text-base font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/25 disabled:opacity-60",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background/60 text-foreground hover:border-primary/50",
                        )}
                      >
                        {value}
                        {suggested ? (
                          <span
                            aria-hidden="true"
                            className={cn(
                              "absolute -right-1 -top-1 size-2.5 rounded-full ring-2",
                              selected
                                ? "bg-background ring-primary"
                                : "bg-primary ring-background",
                            )}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  {quota === null ? (
                    "Choose a number from 1 to 7."
                  ) : (
                    <>
                      <span className="font-semibold text-foreground">
                        {piecesLabel(quota)} per week.
                      </span>{" "}
                      {quotaEdited &&
                      quotaSuggestion &&
                      quota !== quotaSuggestion.suggested
                        ? `You picked ${quota}; Sonder suggested ${quotaSuggestion.suggested}. Either is fine.`
                        : "Pre-filled from Sonder's suggestion; change it if another number feels more realistic."}
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background/60 p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
                  {quotaLoading
                    ? "Sonder is suggesting"
                    : quotaSuggestion
                      ? `Sonder suggests ${quotaSuggestion.suggested}`
                      : "Sonder's suggestion"}
                </p>
                {quotaLoading ? (
                  <p
                    role="status"
                    aria-live="polite"
                    className="mt-2 flex items-center gap-2 text-xs leading-relaxed text-muted-foreground"
                  >
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-3.5 animate-spin text-primary"
                    />
                    Reading your platforms and goal…
                  </p>
                ) : quotaError ? (
                  <div className="mt-2">
                    <Alert
                      role="alert"
                      className="border-destructive/25 bg-destructive/5"
                    >
                      <AlertDescription className="text-xs leading-relaxed text-foreground">
                        {quotaError}
                      </AlertDescription>
                    </Alert>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void fetchQuotaSuggestion()}
                      disabled={quotaLoading || completing}
                      className="mt-2.5 h-8 rounded-lg text-xs"
                    >
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                      Retry suggestion
                    </Button>
                  </div>
                ) : quotaSuggestion ? (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {quotaSuggestion.reason} You can change your Weekly Quota
                    later in Settings.
                  </p>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Pick any whole number from 1 to 7. You can change it later
                    in Settings.
                  </p>
                )}
              </div>
            </div>

            {completeError ? (
              <Alert
                role="alert"
                className="mt-5 border-destructive/25 bg-destructive/5"
              >
                <AlertDescription className="text-sm text-foreground">
                  {completeError}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="mt-6 rounded-xl border border-primary/20 bg-primary/8 px-4 py-3 text-xs leading-relaxed text-foreground">
              Onboarding completes when you confirm your Weekly Quota. You can
              change it any time in Settings.
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCompleteError(null);
                  setDrafts(
                    approvedDirections.map((direction, index) => ({
                      key: `reopen-${direction.id}-${index}`,
                      name: direction.name,
                      description: direction.description,
                    })),
                  );
                  setStep("directions");
                }}
                disabled={completing}
                className={SECONDARY_BUTTON}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Edit Content Directions
              </Button>
              <Button
                type="button"
                onClick={() => void handleComplete()}
                disabled={quota === null || completing}
                aria-busy={completing}
                className={PRIMARY_BUTTON}
              >
                {completing ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Check aria-hidden="true" className="size-4" />
                )}
                {completing ? "Completing…" : "Confirm Weekly Quota"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function TextQuestionStep({
  step,
  value,
  error,
  saving,
  onChange,
  onBack,
  onContinue,
}: {
  step: TextStep;
  value: string;
  error: string | null;
  saving: boolean;
  onChange: (value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const index = TEXT_STEPS.indexOf(step);
  const question = ONBOARDING_QUESTIONS[index];
  const canContinue = value.trim().length > 0;
  const headingId = `onboarding-${question.id}-heading`;
  const helperId = `onboarding-${question.id}-helper`;
  const inputId = `onboarding-${question.id}`;

  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
        {question.short} · Question {index + 1} of 5
      </p>
      <h2
        id={headingId}
        className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl"
      >
        {question.prompt}
      </h2>
      <p
        id={helperId}
        className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground"
      >
        {question.helper}
      </p>

      <label htmlFor={inputId} className="sr-only">
        {question.prompt}
      </label>
      <textarea
        id={inputId}
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={6}
        maxLength={4000}
        aria-describedby={helperId}
        placeholder="Write in your own words…"
        className={cn(INPUT_CLASS, "mt-5 min-h-40 resize-y p-4")}
      />
      <p className="mt-2 text-right text-[11px] text-muted-foreground">
        {value.trim().length} characters
      </p>

      {error ? (
        <Alert
          role="alert"
          className="mt-4 border-destructive/25 bg-destructive/5"
        >
          <AlertDescription className="text-sm text-foreground">
            {error}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-5">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={saving}
          className={SECONDARY_BUTTON}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back
        </Button>
        <Button
          type="button"
          onClick={onContinue}
          disabled={!canContinue || saving}
          aria-busy={saving}
          className={PRIMARY_BUTTON}
        >
          {saving ? (
            <LoaderCircle
              aria-hidden="true"
              className="size-4 animate-spin"
            />
          ) : null}
          Continue
          <ArrowRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </div>
  );
}
