"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { saveOnboardingAnswersAction } from "@/app/actions/onboarding";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { detectDominantLanguage } from "@/lib/sonder/language";
import {
  GOALS,
  LANGUAGE_OPTIONS,
  ONBOARDING_QUESTIONS,
  PLATFORMS,
  Q5_PROMPT,
  type GoalId,
  type LanguagePreference,
  type OnboardingAnswers,
  type Platform,
} from "@/lib/sonder/types";
import { cn } from "@/lib/utils";

type Step = "language" | "q1" | "q2" | "q3" | "q4" | "q5" | "saved";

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
  saved: 6,
};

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
}: {
  initialLanguage: LanguagePreference;
  initialAnswers: OnboardingAnswers;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("language");
  const [language, setLanguage] = useState<LanguagePreference>(initialLanguage);
  const [answers, setAnswers] = useState<OnboardingAnswers>(() => ({
    ...initialAnswers,
    platforms: [...initialAnswers.platforms],
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchedLanguage = detectDominantLanguage(answers);
  const stepNumber = STEP_NUMBER[step];
  const progress = Math.round((stepNumber / TOTAL_STEPS) * 100);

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
      setStep("saved");
      toast.success("Answers saved", {
        description:
          "They will be pre-filled when you return before onboarding completes.",
      });
      router.refresh();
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
          {step === "saved"
            ? `Step 6 of ${TOTAL_STEPS} · Answers saved`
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

            <div className="mt-7 flex items-center justify-between gap-3 border-t border-border pt-5">
              <p className="max-w-xs text-[11px] leading-snug text-muted-foreground">
                You can change this later in Settings.
              </p>
              <Button
                type="button"
                onClick={() => setStep(nextStep(step))}
                className={PRIMARY_BUTTON}
              >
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
            onChange={(value) => updateAnswer(step, value)}
            onBack={() => {
              setError(null);
              setStep(previousStep(step));
            }}
            onContinue={() => {
              setError(null);
              setStep(nextStep(step));
            }}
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

        {step === "saved" && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
              Answers saved
            </p>
            <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
              Your language and answers are saved.
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              They&apos;ll be pre-filled when you return. Onboarding still needs
              your Content Directions and Weekly Quota before Sonder can build
              your Deck.
            </p>

            <ol className="mt-5 space-y-2.5">
              <li className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/8 px-3.5 py-3">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Check aria-hidden="true" className="size-3" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Language &amp; Onboarding Questions
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    Saved. Language preference:{" "}
                    {language === "match_answers"
                      ? "Match my answers"
                      : language}
                    .
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl border border-border bg-background/50 px-3.5 py-3">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground">
                  <Circle aria-hidden="true" className="size-2.5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Content Directions
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    Next step — Sonder proposes 3–5 directions for you to edit
                    and approve.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl border border-border bg-background/50 px-3.5 py-3">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground">
                  <Circle aria-hidden="true" className="size-2.5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Weekly Quota
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    Last step — choose how many pieces you&apos;ll publish each
                    week, from 1 to 7.
                  </p>
                </div>
              </li>
            </ol>

            <div className="mt-5 rounded-xl border border-primary/20 bg-primary/8 px-4 py-3 text-xs leading-relaxed text-foreground">
              Onboarding is not complete yet. You&apos;ll enter Today after
              approving 3–5 Content Directions and setting your Weekly Quota.
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError(null);
                  setStep("language");
                }}
                className={SECONDARY_BUTTON}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Edit answers
              </Button>
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3.5 py-2 text-xs font-medium text-muted-foreground">
                <Circle aria-hidden="true" className="size-2.5" />
                Content Directions next
              </span>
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
  onChange,
  onBack,
  onContinue,
}: {
  step: TextStep;
  value: string;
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

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-5">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          className={SECONDARY_BUTTON}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back
        </Button>
        <Button
          type="button"
          onClick={onContinue}
          disabled={!canContinue}
          className={PRIMARY_BUTTON}
        >
          Continue
          <ArrowRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </div>
  );
}
