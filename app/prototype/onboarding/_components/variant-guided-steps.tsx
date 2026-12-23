"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  LoaderCircle,
  Plus,
  RefreshCw,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ContentCatalogDialog } from "./content-catalog-dialog";
import {
  GOALS,
  LANGUAGES,
  MATCHED_LANGUAGE,
  PLATFORMS,
  Q5_PROMPT,
  QUESTIONS,
  SAMPLE_CREATOR,
  SAMPLE_IDEA,
  type Answers,
  type Direction,
  directionsAreValid,
  effectiveLanguage,
  isQuestionsComplete,
  platformCount,
  quotaReason,
  sampleAnswers,
  sampleDirections,
  suggestedQuota,
  todayLabel,
} from "./data";

// Variant A — "Guided steps": one focused prompt per screen in a phone-like frame.

type Step =
  | "language"
  | "q1"
  | "q2"
  | "q3"
  | "q4"
  | "q5"
  | "generating"
  | "directions"
  | "quota"
  | "done";

type Tab = "today" | "journal" | "settings";

const FLOW_STEPS: Step[] = [
  "language",
  "q1",
  "q2",
  "q3",
  "q4",
  "q5",
  "directions",
  "quota",
];

const PRIMARY =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#b45f3c] px-6 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(180,95,60,0.22)] transition-colors hover:bg-[#9e5031] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbf8f2] disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none";

const BACK =
  "inline-flex h-12 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-[#7b7065] transition-colors hover:bg-[#f0e8dd] hover:text-[#2e2925] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/30";

const EYEBROW =
  "text-[11px] font-semibold uppercase tracking-[0.18em] text-[#b45f3c]";

const INPUT =
  "w-full rounded-2xl border border-[#e4d9cb] bg-white/70 text-base leading-relaxed text-[#2e2925] placeholder:text-[#a89c8f] outline-none transition-colors focus:border-[#b45f3c] focus:bg-white focus:ring-4 focus:ring-[#b45f3c]/10";

const TAB_ITEMS: {
  id: Tab;
  label: string;
  icon: typeof Sun;
}[] = [
  { id: "today", label: "Today", icon: Sun },
  { id: "journal", label: "Journal", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];

function directionsWithValidIds(directions: Direction[]) {
  return directions.map((direction) => {
    if (direction.id !== "new") return direction;
    return { ...direction, id: `custom-${Date.now()}` };
  });
}

function stepNumberFor(step: Step) {
  if (step === "done") return 8;
  if (step === "generating") return 7;
  return FLOW_STEPS.indexOf(step) + 1;
}

export function VariantGuidedSteps() {
  const [step, setStep] = useState<Step>("language");
  const [language, setLanguage] = useState("match");
  const [answers, setAnswers] = useState<Answers>(() => sampleAnswers());
  const [directions, setDirections] = useState<Direction[]>(() =>
    sampleDirections(),
  );
  const [quota, setQuota] = useState<number | null>(null);
  const [quotaTouched, setQuotaTouched] = useState(false);
  const [tab, setTab] = useState<Tab>("today");
  const [installed, setInstalled] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState(false);

  const suggestion = suggestedQuota(answers);
  const selectedQuota = quota ?? suggestion;

  useEffect(() => {
    if (step !== "generating") return;
    const timer = window.setTimeout(() => setStep("directions"), 1100);
    return () => window.clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    if (!starting) return;
    const timer = window.setTimeout(() => {
      setStarting(false);
      setStarted(true);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [starting]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step, tab]);

  function resetFlow() {
    setStep("language");
    setLanguage("match");
    setAnswers(sampleAnswers());
    setDirections(sampleDirections());
    setQuota(null);
    setQuotaTouched(false);
    setTab("today");
    setInstalled(false);
    setInstallDismissed(false);
    setStarting(false);
    setStarted(false);
  }

  function startGeneration() {
    if (!isQuestionsComplete(answers)) return;
    setDirections(sampleDirections());
    setStep("generating");
  }

  function approveDirections() {
    if (!directionsAreValid(directions)) return;
    setDirections(
      directionsWithValidIds(directions).map((direction) => ({
        ...direction,
        name: direction.name.trim(),
        description: direction.description.trim(),
      })),
    );
    if (!quotaTouched) setQuota(suggestion);
    setStep("quota");
  }

  function updateDirection(
    id: string,
    field: "name" | "description",
    value: string,
  ) {
    setDirections((current) =>
      current.map((direction) =>
        direction.id === id ? { ...direction, [field]: value } : direction,
      ),
    );
  }

  function addDirection() {
    if (directions.length >= 5) return;
    setDirections((current) => [
      ...current,
      {
        id: `new-${Date.now()}`,
        name: "",
        description: "",
      },
    ]);
  }

  function removeDirection(id: string) {
    if (directions.length <= 3) return;
    setDirections((current) =>
      current.filter((direction) => direction.id !== id),
    );
  }

  function togglePlatform(platform: string) {
    setAnswers((current) => ({
      ...current,
      platforms: current.platforms.includes(platform)
        ? current.platforms.filter((item) => item !== platform)
        : [...current.platforms, platform],
    }));
  }

  const stepNumber = stepNumberFor(step);
  const progress =
    step === "done" ? 100 : Math.round((stepNumber / FLOW_STEPS.length) * 100);

  if (step === "done") {
    return (
      <main className="min-h-dvh bg-[#e9e1d4] px-4 pb-28 pt-6 text-[#2e2925] sm:px-6 sm:pt-10">
        <div className="mx-auto w-full max-w-[460px]">
          <TodayFrame
            directions={directions}
            quota={selectedQuota}
            language={language}
            tab={tab}
            onTab={setTab}
            installed={installed}
            installDismissed={installDismissed}
            onInstall={() => setInstalled(true)}
            onDismissInstall={() => setInstallDismissed(true)}
            starting={starting}
            started={started}
            onStart={() => setStarting(true)}
          />
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={resetFlow}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#6f6458] transition-colors hover:bg-[#dcd2c3] hover:text-[#2e2925] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/30"
            >
              <RefreshCw className="size-3.5" />
              Replay onboarding
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-[#e9e1d4] px-4 pb-28 pt-6 text-[#2e2925] sm:px-6 sm:pt-10">
      <section className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-[460px] flex-col overflow-hidden rounded-[32px] border border-[#dfd4c4] bg-[#fbf8f2] shadow-[0_30px_80px_rgba(73,53,35,0.16)] sm:min-h-[720px]">
        <header className="flex items-center justify-between px-6 pt-5 sm:px-8">
          <span className="font-serif text-[23px] font-semibold lowercase tracking-tight">
            sonder<span className="text-[#b45f3c]">.</span>
          </span>
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#8c8175]">
            Step {stepNumber} of {FLOW_STEPS.length}
          </span>
        </header>
        <div className="mt-4 px-6 sm:px-8">
          <div className="h-1 overflow-hidden rounded-full bg-[#ece4d9]">
            <div
              className="h-full rounded-full bg-[#b45f3c] transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col px-6 pb-6 pt-7 sm:px-8 sm:pb-8">
          {step === "language" && (
            <LanguageStep
              language={language}
              onLanguage={setLanguage}
              onContinue={() => setStep("q1")}
            />
          )}

          {(step === "q1" ||
            step === "q2" ||
            step === "q3" ||
            step === "q4") && (
            <QuestionStep
              step={step}
              value={answers[step]}
              onChange={(value) =>
                setAnswers((current) => ({ ...current, [step]: value }))
              }
              onBack={() => {
                if (step === "q1") setStep("language");
                else if (step === "q2") setStep("q1");
                else if (step === "q3") setStep("q2");
                else setStep("q3");
              }}
              onContinue={() => {
                if (step === "q1") setStep("q2");
                else if (step === "q2") setStep("q3");
                else if (step === "q3") setStep("q4");
                else setStep("q5");
              }}
            />
          )}

          {step === "q5" && (
            <Q5Step
              answers={answers}
              onTogglePlatform={togglePlatform}
              onOtherPlatform={(value) =>
                setAnswers((current) => ({ ...current, otherPlatform: value }))
              }
              onGoal={(goal) =>
                setAnswers((current) => ({ ...current, goal }))
              }
              onNotes={(notes) =>
                setAnswers((current) => ({ ...current, notes }))
              }
              onBack={() => setStep("q4")}
              onContinue={startGeneration}
            />
          )}

          {step === "generating" && <GeneratingStep />}

          {step === "directions" && (
            <DirectionsStep
              directions={directions}
              language={language}
              onUpdate={updateDirection}
              onAdd={addDirection}
              onRemove={removeDirection}
              onBack={() => setStep("q5")}
              onApprove={approveDirections}
            />
          )}

          {step === "quota" && (
            <QuotaStep
              quota={selectedQuota}
              suggestion={suggestion}
              reason={quotaReason(answers)}
              touched={quotaTouched}
              onQuota={(value) => {
                setQuotaTouched(true);
                setQuota(value);
              }}
              onBack={() => setStep("directions")}
              onConfirm={() => setStep("done")}
            />
          )}
        </div>
      </section>
    </main>
  );
}

function LanguageStep({
  language,
  onLanguage,
  onContinue,
}: {
  language: string;
  onLanguage: (language: string) => void;
  onContinue: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div>
        <p className={EYEBROW}>Language</p>
        <h1 className="mt-3 font-serif text-[32px] leading-[1.12] tracking-[-0.01em]">
          What language should Sonder write in?
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#7c7267]">
          Your Content Directions and every Content Idea will be written in this
          language.
        </p>
      </div>

      <div className="mt-6 space-y-4">
        <button
          type="button"
          aria-pressed={language === "match"}
          onClick={() => onLanguage("match")}
          className={cn(
            "flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35",
            language === "match"
              ? "border-[#b45f3c] bg-[#f8ede6] shadow-[0_8px_24px_rgba(180,95,60,0.08)]"
              : "border-[#e6dccf] bg-white/50 hover:border-[#d3c1ae]",
          )}
        >
          <span
            className={cn(
              "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
              language === "match"
                ? "border-[#b45f3c] bg-[#b45f3c] text-white"
                : "border-[#cdbfb0] bg-white",
            )}
          >
            {language === "match" && <Check className="size-3" />}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">
              Match my answers
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-[#7c7267]">
              We&apos;ll use the main language of your answers —{" "}
              {MATCHED_LANGUAGE} for these sample answers.
            </span>
          </span>
        </button>

        <div>
          <p className="px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-[#8c8175]">
            Or pick a language
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {LANGUAGES.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={language === item}
                onClick={() => onLanguage(item)}
                className={cn(
                  "h-9 rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35",
                  language === item
                    ? "border-[#b45f3c] bg-[#b45f3c] text-white"
                    : "border-[#e4d9cb] bg-white/60 text-[#5f554b] hover:border-[#cdbba7] hover:bg-white",
                )}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#ece3d8] pt-5">
        <span className="text-[11px] leading-snug text-[#9a8f82]">
          Prototype · sample answers pre-filled
        </span>
        <button type="button" onClick={onContinue} className={PRIMARY}>
          Continue
          <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

function QuestionStep({
  step,
  value,
  onChange,
  onBack,
  onContinue,
}: {
  step: "q1" | "q2" | "q3" | "q4";
  value: string;
  onChange: (value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const questionIndex = Number(step.slice(1)) - 1;
  const question = QUESTIONS[questionIndex];
  const canContinue = value.trim().length > 0;

  return (
    <div className="flex flex-1 flex-col">
      <div>
        <p className={EYEBROW}>
          {question.short} · {questionIndex + 1} of 5
        </p>
        <h1 className="mt-3 font-serif text-[30px] leading-[1.15] tracking-[-0.01em]">
          {question.prompt}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#7c7267]">
          {question.helper}
        </p>
      </div>

      <textarea
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={6}
        placeholder="Write in your own words…"
        className={cn(INPUT, "mt-6 min-h-[164px] resize-none p-4")}
      />
      <p className="mt-2 text-right text-[11px] text-[#9a8f82]">
        {value.trim().length} characters
      </p>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#ece3d8] pt-5">
        <button type="button" onClick={onBack} className={BACK}>
          <ArrowLeft className="size-4" />
          Back
        </button>
        <button
          type="button"
          onClick={onContinue}
          disabled={!canContinue}
          className={PRIMARY}
        >
          Continue
          <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Q5Step({
  answers,
  onTogglePlatform,
  onOtherPlatform,
  onGoal,
  onNotes,
  onBack,
  onContinue,
}: {
  answers: Answers;
  onTogglePlatform: (platform: string) => void;
  onOtherPlatform: (value: string) => void;
  onGoal: (goal: Answers["goal"]) => void;
  onNotes: (value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const canContinue = isQuestionsComplete(answers);

  return (
    <div className="flex flex-1 flex-col">
      <div>
        <p className={EYEBROW}>Platforms &amp; goal · 5 of 5</p>
        <h1 className="mt-3 font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">
          {Q5_PROMPT}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#7c7267]">
          Pick every platform you&apos;re considering, then the one goal that
          matters most right now.
        </p>
      </div>

      <div className="mt-5 space-y-5">
        <fieldset>
          <legend className="text-xs font-semibold text-[#4b433b]">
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
                  onClick={() => onTogglePlatform(platform)}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35",
                    selected
                      ? "border-[#b45f3c] bg-[#f8ede6] text-[#8d4529]"
                      : "border-[#e4d9cb] bg-white/60 text-[#5f554b] hover:border-[#cdbba7]",
                  )}
                >
                  {selected && <Check className="size-3" />}
                  {platform}
                </button>
              );
            })}
          </div>
          <label className="mt-3 block">
            <span className="text-[11px] font-medium text-[#8c8175]">
              Other platform (optional)
            </span>
            <input
              type="text"
              value={answers.otherPlatform}
              onChange={(event) => onOtherPlatform(event.target.value)}
              placeholder="e.g. Substack Notes"
              className={cn(INPUT, "mt-1.5 h-11 rounded-xl px-3.5 text-sm")}
            />
          </label>
          <p className="mt-2 text-[11px] text-[#9a8f82]">
            {platformCount(answers)} selected — at least one is required.
          </p>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold text-[#4b433b]">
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
                  onClick={() => onGoal(goal.id)}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35",
                    selected
                      ? "border-[#b45f3c] bg-[#f8ede6]"
                      : "border-[#e6dccf] bg-white/50 hover:border-[#d3c1ae]",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                      selected
                        ? "border-[#b45f3c] bg-[#b45f3c] text-white"
                        : "border-[#cdbfb0] bg-white",
                    )}
                  >
                    {selected && <Check className="size-2.5" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold leading-snug">
                      {goal.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-[#83786c]">
                      {goal.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="block">
          <span className="text-xs font-semibold text-[#4b433b]">
            Anything else? (optional)
          </span>
          <textarea
            value={answers.notes}
            onChange={(event) => onNotes(event.target.value)}
            rows={2}
            placeholder="A launch, a constraint, a platform you're curious about…"
            className={cn(
              INPUT,
              "mt-2 resize-none rounded-xl px-3.5 py-2.5 text-sm",
            )}
          />
        </label>
      </div>

      <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#ece3d8] pt-5">
        <button type="button" onClick={onBack} className={BACK}>
          <ArrowLeft className="size-4" />
          Back
        </button>
        <button
          type="button"
          onClick={onContinue}
          disabled={!canContinue}
          className={PRIMARY}
        >
          Draft my directions
          <Sparkles className="size-4" />
        </button>
      </div>
    </div>
  );
}

function GeneratingStep() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
      <div className="grid size-16 place-items-center rounded-full bg-[#f4e7dd] text-[#b45f3c]">
        <LoaderCircle className="size-7 animate-spin" />
      </div>
      <p className={cn(EYEBROW, "mt-6")}>One moment</p>
      <h1 className="mt-2 font-serif text-[30px] leading-tight">
        Finding your Content Directions
      </h1>
      <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#7c7267]">
        Reading your five answers and looking for the themes only you could
        own…
      </p>
      <div className="mt-8 w-full max-w-xs space-y-2.5" aria-hidden="true">
        {[100, 86, 68].map((width) => (
          <div
            key={width}
            className="h-11 animate-pulse rounded-2xl bg-[#f0e8dd]"
            style={{ width: `${width}%`, marginInline: "auto" }}
          />
        ))}
      </div>
      <p className="sr-only" role="status">
        Sonder is drafting your Content Directions.
      </p>
    </div>
  );
}

function DirectionsStep({
  directions,
  language,
  onUpdate,
  onAdd,
  onRemove,
  onBack,
  onApprove,
}: {
  directions: Direction[];
  language: string;
  onUpdate: (
    id: string,
    field: "name" | "description",
    value: string,
  ) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onBack: () => void;
  onApprove: () => void;
}) {
  const valid = directionsAreValid(directions);
  const languageValue = effectiveLanguage(language);

  return (
    <div className="flex flex-1 flex-col">
      <div>
        <p className={EYEBROW}>Review · Content Directions</p>
        <h1 className="mt-3 font-serif text-[30px] leading-[1.14] tracking-[-0.01em]">
          Here&apos;s what we heard.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#7c7267]">
          Keep, rename, or rewrite these. Choose 3 to 5 that feel like you —
          they shape every deck and idea.
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#f1e9df] px-3 py-1.5 text-[11px] text-[#6f6458]">
          <Sparkles className="size-3 text-[#b45f3c]" />
          Written in {languageValue}
          {language === "match" ? " · matched to your answers" : ""}
        </p>
      </div>

      <div className="mt-5 space-y-3">
        {directions.map((direction, index) => (
          <div
            key={direction.id}
            className="rounded-2xl border border-[#e6dccf] bg-white/65 p-3.5 shadow-[0_1px_0_rgba(63,44,27,0.03)]"
          >
            <div className="flex items-center gap-2">
              <span className="w-5 shrink-0 font-mono text-[11px] text-[#b45f3c]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <input
                type="text"
                aria-label={`Content Direction ${index + 1} name`}
                value={direction.name}
                onChange={(event) =>
                  onUpdate(direction.id, "name", event.target.value)
                }
                placeholder="Name this direction"
                className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 font-serif text-lg font-medium leading-snug outline-none transition-colors placeholder:text-[#b0a496] hover:border-[#dfd3c4] focus:border-[#b45f3c] focus:bg-white"
              />
              <button
                type="button"
                aria-label={`Remove ${direction.name || "Content Direction"}`}
                disabled={directions.length <= 3}
                onClick={() => onRemove(direction.id)}
                className="grid size-7 shrink-0 place-items-center rounded-full text-[#9a8f82] transition-colors hover:bg-[#f4e7dd] hover:text-[#a65030] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/30 disabled:pointer-events-none disabled:opacity-25"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
            <textarea
              aria-label={`Content Direction ${index + 1} description`}
              value={direction.description}
              onChange={(event) =>
                onUpdate(direction.id, "description", event.target.value)
              }
              rows={2}
              placeholder="What does this direction cover, and for whom?"
              className="mt-1.5 min-h-12 w-full field-sizing-content resize-none rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-sm leading-relaxed text-[#6c6257] outline-none transition-colors placeholder:text-[#b0a496] hover:border-[#dfd3c4] focus:border-[#b45f3c] focus:bg-white"
            />
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onAdd}
          disabled={directions.length >= 5}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-[#d3c4b3] px-3.5 text-xs font-medium text-[#6f6458] transition-colors hover:border-[#b45f3c] hover:text-[#8d4529] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/30 disabled:pointer-events-none disabled:opacity-35"
        >
          <Plus className="size-3.5" />
          Add a direction
        </button>
        <span className="text-[11px] text-[#8c8175]">
          {directions.length} of 5 · {valid ? "ready" : "needs 3–5"}
        </span>
      </div>

      <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#ece3d8] pt-5">
        <button type="button" onClick={onBack} className={BACK}>
          <ArrowLeft className="size-4" />
          Back
        </button>
        <button
          type="button"
          onClick={onApprove}
          disabled={!valid}
          className={PRIMARY}
        >
          Approve {directions.length} directions
          <Check className="size-4" />
        </button>
      </div>
    </div>
  );
}

function QuotaStep({
  quota,
  suggestion,
  reason,
  touched,
  onQuota,
  onBack,
  onConfirm,
}: {
  quota: number;
  suggestion: number;
  reason: string;
  touched: boolean;
  onQuota: (quota: number) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div>
        <p className={EYEBROW}>Weekly Quota</p>
        <h1 className="mt-3 font-serif text-[30px] leading-[1.14] tracking-[-0.01em]">
          How many pieces do you want to publish each week?
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#7c7267]">
          Pick from 1 to 7. Only Published entries count toward it, and you can
          change it later in Settings.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-7 gap-1.5 sm:gap-2">
        {[1, 2, 3, 4, 5, 6, 7].map((value) => {
          const selected = quota === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              aria-label={`${value} ${value === 1 ? "piece" : "pieces"} per week`}
              onClick={() => onQuota(value)}
              className={cn(
                "relative aspect-square rounded-2xl border font-serif text-2xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbf8f2]",
                selected
                  ? "border-[#b45f3c] bg-[#b45f3c] text-white shadow-[0_8px_18px_rgba(180,95,60,0.25)]"
                  : "border-[#e4d9cb] bg-white/60 text-[#4b433b] hover:border-[#c9b7a3] hover:bg-white",
              )}
            >
              {value}
              {value === suggestion && (
                <span
                  className={cn(
                    "absolute -right-1 -top-1 size-2.5 rounded-full ring-2",
                    selected
                      ? "bg-[#fbf8f2] ring-[#b45f3c]"
                      : "bg-[#b45f3c] ring-[#fbf8f2]",
                  )}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[#f3ebe1] p-3.5">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-[#b45f3c]" />
        <p className="text-xs leading-relaxed text-[#6f6458]">
          <span className="font-semibold text-[#2e2925]">
            Suggested: {suggestion}.
          </span>{" "}
          {reason}{" "}
          {touched && quota !== suggestion
            ? `You picked ${quota} instead — that's fine, it's your call.`
            : "It's pre-filled and fully editable."}
        </p>
      </div>

      <p className="mt-4 font-serif text-lg text-[#4b433b]">
        {quota} {quota === 1 ? "piece" : "pieces"} a week.
      </p>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#ece3d8] pt-5">
        <button type="button" onClick={onBack} className={BACK}>
          <ArrowLeft className="size-4" />
          Back
        </button>
        <button type="button" onClick={onConfirm} className={PRIMARY}>
          Finish setup
          <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

function TodayFrame({
  directions,
  quota,
  language,
  tab,
  onTab,
  installed,
  installDismissed,
  onInstall,
  onDismissInstall,
  starting,
  started,
  onStart,
}: {
  directions: Direction[];
  quota: number;
  language: string;
  tab: Tab;
  onTab: (tab: Tab) => void;
  installed: boolean;
  installDismissed: boolean;
  onInstall: () => void;
  onDismissInstall: () => void;
  starting: boolean;
  started: boolean;
  onStart: () => void;
}) {
  const todayIndex = (new Date().getDay() + 6) % 7;
  const weekdays = ["M", "T", "W", "T", "F", "S", "S"];
  const firstDirection = directions[0]?.name ?? SAMPLE_IDEA.directionName;
  const [catalogOpen, setCatalogOpen] = useState(false);

  return (
    <section className="flex min-h-[calc(100dvh-9rem)] w-full flex-col overflow-hidden rounded-[32px] border border-[#dfd4c4] bg-[#fbf8f2] shadow-[0_30px_80px_rgba(73,53,35,0.16)] sm:min-h-[720px]">
      <header className="flex items-center justify-between border-b border-[#ece3d8] px-6 py-4 sm:px-7">
        <span className="font-serif text-[23px] font-semibold lowercase tracking-tight">
          sonder<span className="text-[#b45f3c]">.</span>
        </span>
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-full bg-[#efe4d7] text-[11px] font-semibold text-[#6f6458]">
            M
          </span>
          <span className="text-xs font-medium text-[#6f6458]">
            {SAMPLE_CREATOR.firstName}
          </span>
        </div>
      </header>

      <div className="flex-1 px-6 pb-6 pt-5 sm:px-7">
        {tab === "today" && (
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#8c8175]">
              {todayLabel()}
            </p>
            <h1 className="mt-2 font-serif text-[30px] leading-[1.12] tracking-[-0.01em]">
              You&apos;re set up, {SAMPLE_CREATOR.firstName}.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#7c7267]">
              Your Content Directions are live. Start today&apos;s Deck whenever
              you&apos;re ready.
            </p>

            {!installed && !installDismissed && (
              <div className="mt-5 rounded-2xl border border-[#e4d6c5] bg-[#f4ece1] p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#b45f3c] text-white">
                    <Smartphone className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      Keep Sonder one tap away
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#7a7065]">
                      Add it to your home screen for gentle reminders before
                      midnight. Not required to start.
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onInstall}
                        className="inline-flex h-8 items-center rounded-full bg-[#b45f3c] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#9e5031] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f4ece1]"
                      >
                        Install app
                      </button>
                      <button
                        type="button"
                        onClick={onDismissInstall}
                        className="inline-flex h-8 items-center rounded-full px-3 text-xs font-medium text-[#6f6458] transition-colors hover:bg-[#e9dfd1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/30"
                      >
                        Not now
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {installed && (
              <p
                role="status"
                className="mt-5 flex items-center gap-2 rounded-2xl border border-[#d9e2d4] bg-[#f1f5ee] px-4 py-3 text-xs font-medium text-[#4f6248]"
              >
                <Check className="size-4" />
                Installed — look for Sonder on your home screen.
              </p>
            )}

            <div className="mt-4 rounded-2xl bg-[#2f2a25] p-5 text-[#fbf8f2]">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/50">
                    Weekly Quota
                  </p>
                  <p className="mt-2 font-serif text-[44px] leading-none">
                    0
                    <span className="ml-1 text-2xl text-white/45">
                      / {quota}
                    </span>
                  </p>
                  <p className="mt-2 text-xs text-white/55">
                    pieces published this week
                  </p>
                </div>
                <div className="flex gap-1 pb-1">
                  {weekdays.map((day, index) => (
                    <span
                      key={`${day}-${index}`}
                      className={cn(
                        "grid size-6 place-items-center rounded-full text-[10px] font-semibold",
                        index === todayIndex
                          ? "bg-[#f0a078] text-[#2f2a25]"
                          : "bg-white/8 text-white/40",
                      )}
                    >
                      {day}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-[#e5dccf] bg-white/60 p-5">
              {!started ? (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#b45f3c]">
                    Today&apos;s Deck
                  </p>
                  <h2 className="mt-2 font-serif text-[23px] leading-tight">
                    Ready when you are.
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#7c7267]">
                    Up to 20 Content Ideas shaped to your{" "}
                    {directions.length} Content Directions and{" "}
                    {language === "match" ? "English" : effectiveLanguage(language)}.
                  </p>
                  <button
                    type="button"
                    onClick={onStart}
                    disabled={starting}
                    className={cn(PRIMARY, "mt-4 w-full")}
                  >
                    {starting ? (
                      <>
                        <LoaderCircle className="size-4 animate-spin" />
                        Shaping your Deck…
                      </>
                    ) : (
                      <>
                        Start today&apos;s Deck
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#b45f3c]">
                      Deck preview · 1 of up to 20
                    </p>
                    <span className="rounded-full bg-[#f0e8dd] px-2.5 py-1 text-[10px] font-medium text-[#6f6458]">
                      {SAMPLE_IDEA.platform}
                    </span>
                  </div>
                  <p className="mt-3 font-serif text-[22px] leading-snug">
                    {SAMPLE_IDEA.hook}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[#6c6257]">
                    {SAMPLE_IDEA.angle}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="rounded-full bg-[#f8ede6] px-3 py-1 text-[11px] font-medium text-[#8d4529]">
                      {firstDirection}
                    </span>
                    <span className="rounded-full bg-[#f0e8dd] px-3 py-1 text-[11px] font-medium text-[#6f6458]">
                      {SAMPLE_IDEA.format}
                    </span>
                  </div>
                  <p className="mt-4 text-[11px] leading-relaxed text-[#9a8f82]">
                    Prototype preview: the full Deck, Swipe Navigation, and
                    Lock come next.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="group mt-4 flex w-full items-center gap-3 rounded-2xl border border-[#e4d9cb] bg-white/70 p-4 text-left transition-colors hover:border-[#c9b7a3] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/35"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f3ebe1] text-[#b45f3c]">
                <Sparkles className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  Browse today’s idea catalog
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-[#7c7267]">
                  Open the full-screen swipe deck. Sonder takes a moment to
                  shape the ideas first.
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-[#9a8f82] transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        )}

        {tab !== "today" && <TabPlaceholder tab={tab} />}
      </div>

      <nav
        className="grid grid-cols-3 border-t border-[#ece3d8] bg-[#fbf8f2] px-2 py-2"
        aria-label="Primary"
      >
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTab(item.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45f3c]/30",
                active
                  ? "text-[#b45f3c]"
                  : "text-[#8c8175] hover:bg-[#f3ebe1] hover:text-[#4b433b]",
              )}
            >
              <Icon className="size-[18px]" />
              {item.label}
            </button>
          );
        })}
      </nav>
      <ContentCatalogDialog
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        directions={directions}
        defaultVariant="A"
      />
    </section>
  );
}

function TabPlaceholder({ tab }: { tab: Exclude<Tab, "today"> }) {
  const copy = {
    journal: {
      icon: BookOpen,
      title: "Content Journal",
      body: "Your first Published, Skipped, or Missed day will land here once you start using Today.",
    },
    settings: {
      icon: Settings,
      title: "Settings",
      body: "Content Directions, language, Weekly Quota, and your account live here after onboarding.",
    },
  }[tab];
  const Icon = copy.icon;

  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#dfd3c4] bg-white/40 px-6 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-[#f3ebe1] text-[#b45f3c]">
        <Icon className="size-5" />
      </span>
      <h2 className="mt-4 font-serif text-2xl">{copy.title}</h2>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#7c7267]">
        {copy.body}
      </p>
    </div>
  );
}
