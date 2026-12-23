"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  LoaderCircle,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import Dock from "@/components/ui/dock";
import { Area, AreaChart } from "@/components/charts/area-chart";
import { AreaChartLoading } from "@/components/charts/area-chart-loading";
import { Grid } from "@/components/charts/grid";
import { ChartTooltip } from "@/components/charts/tooltip";
import { XAxis } from "@/components/charts/x-axis";
import {
  Avatar,
  AvatarFallback,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  GOALS,
  LANGUAGES,
  PLATFORMS,
  Q5_PROMPT,
  QUESTIONS,
  SAMPLE_CREATOR,
  type Answers,
  type Direction,
  directionsAreValid,
  effectiveLanguage,
  isQuestionsComplete,
  platformCount,
  quotaReason,
  sampleAnswers,
  sampleDirections,
  sampleUploads,
  suggestedQuota,
  todayLabel,
} from "./data";
import {
  SettingsVariantContent,
  type SettingsState,
  type SettingsVariantKey,
} from "./settings-variants";
import { PlatformIcon } from "./platform-icon";
import { ContentCatalogDialog } from "./content-catalog-dialog";

// Variant B — "Living brief": one progressive document with a persistent
// section rail. Questions are answered all at once; later sections unlock inline.

type Tab = "today" | "journal" | "settings";

const DARK_BUTTON =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#1f1d1a] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#34312c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f1d1a]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfaf7] disabled:cursor-not-allowed disabled:opacity-35";

const FIELD =
  "w-full rounded-lg border border-[#dcd7cd] bg-white px-3.5 py-2.5 text-[15px] leading-relaxed text-[#1f1d1a] placeholder:text-[#a39d92] outline-none transition-colors focus:border-[#c96b43] focus:ring-4 focus:ring-[#c96b43]/10";

const TOPBAR = "sticky top-0 z-30 border-b border-[#dfdbd2] bg-[#f5f3ee]/95 backdrop-blur";

// One series per Content Direction. The pale chart-3/4/5 tokens are mixed with
// the foreground so strokes, value labels, and legend dots stay legible.
const DIRECTION_COLORS = [
  "var(--chart-line-primary)",
  "var(--chart-line-secondary)",
  "color-mix(in oklab, var(--chart-3) 55%, var(--foreground))",
  "color-mix(in oklab, var(--chart-4) 60%, var(--foreground))",
  "color-mix(in oklab, var(--chart-5) 55%, var(--foreground))",
];

function scrollToSection(id: string) {
  window.setTimeout(() => {
    document.getElementById(id)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, 60);
}

export function VariantLivingBrief({
  settingsVariant = null,
  onOpenSettings,
  onLeaveSettings,
}: {
  settingsVariant?: SettingsVariantKey | null;
  onOpenSettings?: () => void;
  onLeaveSettings?: () => void;
} = {}) {
  const router = useRouter();
  const [language, setLanguage] = useState("match");
  const [answers, setAnswers] = useState<Answers>(() => sampleAnswers());
  const [directions, setDirections] = useState<Direction[]>(() =>
    sampleDirections(),
  );
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [approved, setApproved] = useState(false);
  const [quota, setQuota] = useState<number | null>(null);
  const [quotaTouched, setQuotaTouched] = useState(false);
  const [completed, setCompleted] = useState(settingsVariant !== null);

  const questionsComplete = isQuestionsComplete(answers);
  const suggestion = suggestedQuota(answers);
  const selectedQuota = quota ?? suggestion;

  useEffect(() => {
    if (!generating) return;
    const timer = window.setTimeout(() => {
      setGenerating(false);
      setGenerated(true);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [generating]);

  function logOut() {
    router.push("/prototype/auth?variant=B");
  }

  function resetFlow() {
    setLanguage("match");
    setAnswers(sampleAnswers());
    setDirections(sampleDirections());
    setGenerating(false);
    setGenerated(false);
    setApproved(false);
    setQuota(null);
    setQuotaTouched(false);
    setCompleted(false);
    if (settingsVariant !== null) onLeaveSettings?.();
    window.scrollTo({ top: 0 });
  }

  function startGeneration() {
    if (!questionsComplete) return;
    setGenerating(true);
    setGenerated(false);
    setApproved(false);
    setDirections(sampleDirections());
    setQuota(null);
    setQuotaTouched(false);
    scrollToSection("section-directions");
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
      { id: `new-${Date.now()}`, name: "", description: "" },
    ]);
  }

  function removeDirection(id: string) {
    if (directions.length <= 3) return;
    setDirections((current) =>
      current.filter((direction) => direction.id !== id),
    );
  }

  function approveDirections() {
    if (!directionsAreValid(directions)) return;
    setDirections((current) =>
      current.map((direction) => ({
        ...direction,
        name: direction.name.trim(),
        description: direction.description.trim(),
      })),
    );
    if (!quotaTouched) setQuota(suggestion);
    setApproved(true);
    scrollToSection("section-quota");
  }

  function finishSetup() {
    if (!approved) return;
    setCompleted(true);
    window.scrollTo({ top: 0 });
  }

  if (completed) {
    const platforms = [
      ...answers.platforms,
      ...(answers.otherPlatform.trim() ? [answers.otherPlatform.trim()] : []),
    ];
    return (
      <TodayWorkspace
        directions={directions}
        quota={selectedQuota}
        language={language}
        platforms={platforms}
        settingsVariant={settingsVariant}
        onOpenSettings={onOpenSettings}
        onLeaveSettings={onLeaveSettings}
        onReplay={resetFlow}
        onLogout={logOut}
      />
    );
  }

  const answeredCount =
    [answers.q1, answers.q2, answers.q3, answers.q4].filter((answer) =>
      answer.trim(),
    ).length + (platformCount(answers) > 0 && answers.goal ? 1 : 0);

  const sections: {
    id: string;
    number: string;
    label: string;
    status: string;
    state: "done" | "active" | "locked";
  }[] = [
    {
      id: "section-language",
      number: "01",
      label: "Language",
      status: language === "match" ? "Match my answers" : language,
      state: "done",
    },
    {
      id: "section-questions",
      number: "02",
      label: "The five questions",
      status: questionsComplete ? "5 of 5 answered" : `${answeredCount} of 5 answered`,
      state: questionsComplete ? "done" : "active",
    },
    {
      id: "section-directions",
      number: "03",
      label: "Content Directions",
      status: approved
        ? `${directions.length} approved`
        : generating
          ? "Drafting…"
          : generated
            ? `${directions.length} of 5`
            : "Locked",
      state: approved ? "done" : generated || generating ? "active" : "locked",
    },
    {
      id: "section-quota",
      number: "04",
      label: "Weekly Quota",
      status: !approved ? "Locked" : `${selectedQuota} per week`,
      state: approved ? "active" : "locked",
    },
  ];

  const doneCount = sections.filter((section) => section.state === "done").length;
  const directionValid = directionsAreValid(directions);

  return (
    <div className="min-h-dvh bg-[#f5f3ee] pb-28 text-[#1f1d1a]">
      <BrandBar label="Creator Brief" />

      <div className="mx-auto grid min-h-[calc(100dvh-3.5rem)] w-full max-w-6xl border-x border-[#e3dfd6] bg-[#fbfaf7] lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="border-b border-[#e3dfd6] bg-[#f5f3ee] px-4 py-5 sm:px-5 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8a857b]">
            Onboarding
          </p>
          <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em]">
            Creator brief
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6b665d]">
            Everything you tell Sonder in one place. Sample data is filled in so
            you can move quickly.
          </p>

          <div className="mt-5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#4f4a43]">Sections ready</span>
              <span className="font-mono text-[#8a857b]">{doneCount} / 4</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e5e0d6]">
              <div
                className="h-full rounded-full bg-[#c96b43] transition-[width] duration-300"
                style={{ width: `${(doneCount / 4) * 100}%` }}
              />
            </div>
          </div>

          <nav className="mt-5 space-y-1" aria-label="Brief sections">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                disabled={section.state === "locked"}
                onClick={() => scrollToSection(section.id)}
                aria-current={section.state === "active" ? "step" : undefined}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30",
                  section.state === "active"
                    ? "bg-white shadow-[0_1px_2px_rgba(31,29,26,0.06)] ring-1 ring-[#dcd7cd]"
                    : section.state === "done"
                      ? "hover:bg-white/70"
                      : "cursor-not-allowed opacity-45",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 font-mono text-[10px]",
                    section.state === "done"
                      ? "text-[#5f7a55]"
                      : section.state === "active"
                        ? "text-[#c96b43]"
                        : "text-[#8a857b]",
                  )}
                >
                  {section.state === "done" ? (
                    <Check className="size-3.5" />
                  ) : (
                    section.number
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold">
                    {section.label}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-[#7a756c]">
                    {section.status}
                  </span>
                </span>
              </button>
            ))}
          </nav>

          <div className="mt-6 border-t border-[#e3dfd6] pt-4">
            <p className="text-[11px] leading-relaxed text-[#8a857b]">
              Prototype only. Answers stay in memory and are not saved.
            </p>
            <button
              type="button"
              onClick={resetFlow}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-[#6b665d] transition-colors hover:bg-[#e9e4da] hover:text-[#1f1d1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
            >
              <RotateCcw className="size-3" />
              Start over
            </button>
          </div>
        </aside>

        <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
          <div className="mx-auto max-w-[760px]">
            <header>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#c96b43]">
                Onboarding · Creator brief
              </p>
              <h1 className="mt-3 max-w-2xl text-3xl font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[38px]">
                Tell Sonder what only you can say.
              </h1>
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[#6b665d]">
                Your answers become a handful of Content Directions — the
                themes every daily Deck is built from. Fill in what sounds like
                you, then approve them below.
              </p>
            </header>

            <section
              id="section-language"
              className="mt-9 scroll-mt-20 border-t border-[#e3dfd6] pt-7"
            >
              <SectionHeader
                number="01"
                kicker="Language"
                title="Which language should Sonder write in?"
                description="Applies to Content Directions, Content Ideas, replacements, and future Decks."
                status={language === "match" ? "Default" : "Set"}
                tone="neutral"
              />
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={language === "match"}
                  onClick={() => setLanguage("match")}
                  className={cn(
                    "inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35",
                    language === "match"
                      ? "border-[#1f1d1a] bg-[#1f1d1a] text-white"
                      : "border-[#d8d3c9] bg-white text-[#4f4a43] hover:border-[#b8b1a5]",
                  )}
                >
                  Match my answers
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em]",
                      language === "match"
                        ? "bg-white/15 text-white/75"
                        : "bg-[#f0ece4] text-[#8a857b]",
                    )}
                  >
                    default
                  </span>
                </button>
                {LANGUAGES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={language === item}
                    onClick={() => setLanguage(item)}
                    className={cn(
                      "inline-flex h-9 items-center rounded-lg border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35",
                      language === item
                        ? "border-[#1f1d1a] bg-[#1f1d1a] text-white"
                        : "border-[#d8d3c9] bg-white text-[#4f4a43] hover:border-[#b8b1a5]",
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#6b665d]">
                Directions and ideas will be written in{" "}
                <span className="font-semibold text-[#1f1d1a]">
                  {effectiveLanguage(language)}
                </span>
                .{" "}
                {language === "match"
                  ? "Matched from the dominant language of your answers."
                  : "You chose this explicitly — your answers can stay in any language."}
              </p>
            </section>

            <section
              id="section-questions"
              className="mt-9 scroll-mt-20 border-t border-[#e3dfd6] pt-7"
            >
              <SectionHeader
                number="02"
                kicker="The five questions"
                title="Work, audience, value, and edge."
                description="Four short answers, then where you publish and what you want to achieve. Everything here stays editable."
                status={
                  questionsComplete
                    ? "5 of 5 answered"
                    : `${answeredCount} of 5 answered`
                }
                tone={questionsComplete ? "done" : "neutral"}
              />

              <div className="mt-6 space-y-5">
                {QUESTIONS.map((question, index) => (
                  <div
                    key={question.id}
                    className="grid gap-2 sm:grid-cols-[28px_minmax(0,1fr)]"
                  >
                    <span className="pt-2 font-mono text-[10px] text-[#9a9488]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <label className="block">
                      <span className="block text-sm font-semibold tracking-[-0.01em]">
                        {question.prompt}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-[#7a756c]">
                        {question.helper}
                      </span>
                      <textarea
                        value={answers[question.id]}
                        onChange={(event) =>
                          setAnswers((current) => ({
                            ...current,
                            [question.id]: event.target.value,
                          }))
                        }
                        rows={3}
                        placeholder="Write in your own words…"
                        className={cn(FIELD, "mt-2.5 resize-y")}
                      />
                    </label>
                  </div>
                ))}

                <div className="grid gap-2 sm:grid-cols-[28px_minmax(0,1fr)]">
                  <span className="pt-2 font-mono text-[10px] text-[#9a9488]">
                    05
                  </span>
                  <fieldset>
                    <legend className="text-sm font-semibold tracking-[-0.01em]">
                      {Q5_PROMPT}
                    </legend>
                    <div className="mt-2.5 space-y-4 rounded-xl border border-[#e1ddd4] bg-[#f8f6f1] p-4">
                      <div>
                        <p className="text-xs font-semibold text-[#4f4a43]">
                          Where will you publish?
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {PLATFORMS.map((platform) => {
                            const selected =
                              answers.platforms.includes(platform);
                            return (
                              <button
                                key={platform}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  setAnswers((current) => ({
                                    ...current,
                                    platforms: current.platforms.includes(
                                      platform,
                                    )
                                      ? current.platforms.filter(
                                          (item) => item !== platform,
                                        )
                                      : [...current.platforms, platform],
                                  }))
                                }
                                className={cn(
                                  "group relative grid size-10 place-items-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8f6f1]",
                                  selected
                                    ? "border-[#1f1d1a] bg-[#1f1d1a] text-white"
                                    : "border-[#d8d3c9] bg-white text-[#4f4a43] hover:border-[#b8b1a5] hover:text-[#1f1d1a]",
                                )}
                              >
                                <PlatformIcon platform={platform} className="size-[18px]" />
                                <span className="sr-only">{platform}</span>
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute -top-8 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1f1d1a] px-2 py-1 text-[10px] font-medium text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                                >
                                  {platform}
                                </span>
                                {selected && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute -right-1.5 -top-1.5 grid size-4 place-items-center rounded-full bg-[#c96b43] text-white ring-2 ring-[#f8f6f1]"
                                  >
                                    <Check className="size-2.5" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <label className="mt-2.5 flex items-center gap-2">
                          <span className="shrink-0 text-[11px] text-[#7a756c]">
                            Other
                          </span>
                          <input
                            type="text"
                            value={answers.otherPlatform}
                            onChange={(event) =>
                              setAnswers((current) => ({
                                ...current,
                                otherPlatform: event.target.value,
                              }))
                            }
                            placeholder="e.g. Substack Notes"
                            className="h-8 w-full max-w-xs rounded-md border border-[#d8d3c9] bg-white px-2.5 text-xs outline-none transition-colors focus:border-[#c96b43] focus:ring-4 focus:ring-[#c96b43]/10"
                          />
                          <span className="hidden text-[11px] text-[#8a857b] sm:inline">
                            {platformCount(answers)} selected
                          </span>
                        </label>
                      </div>

                      <div className="border-t border-[#e6e1d8] pt-4">
                        <p className="text-xs font-semibold text-[#4f4a43]">
                          What do you want to achieve?
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {GOALS.map((goal) => {
                            const selected = answers.goal === goal.id;
                            return (
                              <button
                                key={goal.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  setAnswers((current) => ({
                                    ...current,
                                    goal: goal.id,
                                  }))
                                }
                                className={cn(
                                  "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35",
                                  selected
                                    ? "border-[#c96b43] bg-[#fbf1eb] ring-1 ring-[#c96b43]"
                                    : "border-[#dcd7cd] bg-white hover:border-[#bfb8ac]",
                                )}
                              >
                                <span
                                  className={cn(
                                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                                    selected
                                      ? "border-[#c96b43] bg-[#c96b43] text-white"
                                      : "border-[#c5bfb4] bg-white",
                                  )}
                                >
                                  {selected && <Check className="size-2.5" />}
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold leading-snug">
                                    {goal.label}
                                  </span>
                                  <span className="mt-0.5 block text-[11px] leading-snug text-[#7a756c]">
                                    {goal.description}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <label className="block border-t border-[#e6e1d8] pt-4">
                        <span className="text-xs font-semibold text-[#4f4a43]">
                          Anything else? (optional)
                        </span>
                        <textarea
                          value={answers.notes}
                          onChange={(event) =>
                            setAnswers((current) => ({
                              ...current,
                              notes: event.target.value,
                            }))
                          }
                          rows={2}
                          placeholder="A launch, a constraint, a platform you're curious about…"
                          className="mt-1.5 w-full resize-none rounded-lg border border-[#d8d3c9] bg-white px-3 py-2 text-sm leading-relaxed outline-none transition-colors placeholder:text-[#a39d92] focus:border-[#c96b43] focus:ring-4 focus:ring-[#c96b43]/10"
                        />
                      </label>
                    </div>
                  </fieldset>
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-[#ebe7df] pt-4 sm:flex-row sm:items-center">
                <p className="text-xs leading-relaxed text-[#7a756c]">
                  {questionsComplete
                    ? "All five questions answered. Sonder can draft your Content Directions now."
                    : "Answer all five questions to unlock drafting."}
                </p>
                <button
                  type="button"
                  onClick={startGeneration}
                  disabled={!questionsComplete || generating}
                  className={DARK_BUTTON}
                >
                  {generating ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" />
                      Drafting directions…
                    </>
                  ) : generated ? (
                    <>
                      Redraft my Content Directions
                      <ArrowRight className="size-4" />
                    </>
                  ) : (
                    <>
                      Draft my Content Directions
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </button>
              </div>
            </section>

            <section
              id="section-directions"
              className="mt-9 scroll-mt-20 border-t border-[#e3dfd6] pt-7"
            >
              <SectionHeader
                number="03"
                kicker="Content Directions"
                title="The themes Sonder proposes for you."
                description="Drawn from your five answers, platforms, goal, and language. Edit any name or description, keep 3 to 5, then approve."
                status={
                  approved
                    ? "Approved"
                    : generating
                      ? "Drafting…"
                      : generated
                        ? `${directions.length} of 5`
                        : "Locked"
                }
                tone={approved ? "done" : generated ? "accent" : "muted"}
              />

              {!generated && !generating && (
                <div className="mt-5 flex items-center gap-2.5 rounded-lg border border-dashed border-[#d8d3c9] bg-[#f3f0e9] px-4 py-3.5 text-sm text-[#7a756c]">
                  <Lock className="size-4 shrink-0 text-[#9a9488]" />
                  Answer the five questions and draft your directions to unlock
                  this section.
                </div>
              )}

              {generating && (
                <div className="mt-5 rounded-xl border border-[#dcd7cd] bg-white p-4">
                  <div
                    role="status"
                    className="flex items-center gap-2 text-sm font-medium text-[#4f4a43]"
                  >
                    <LoaderCircle className="size-4 animate-spin text-[#c96b43]" />
                    Sonder is reading your brief and looking for 3–5 themes…
                  </div>
                  <div className="mt-4 space-y-3" aria-hidden="true">
                    {[84, 70, 78, 62].map((width, index) => (
                      <div
                        key={index}
                        className="animate-pulse rounded-lg bg-[#f0ece4] p-3.5"
                        style={{ width: `${width}%` }}
                      >
                        <div className="h-3 w-2/3 rounded bg-[#e2ddd3]" />
                        <div className="mt-2 h-2.5 w-full rounded bg-[#e9e5dc]" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {generated && !approved && (
                <>
                  <p className="mt-4 text-xs leading-relaxed text-[#6b665d]">
                    Written in{" "}
                    <span className="font-semibold text-[#1f1d1a]">
                      {effectiveLanguage(language)}
                    </span>
                    {language === "match" ? " · matched to your answers" : ""}.
                    Click any field to edit it.
                  </p>
                  <div className="mt-3 divide-y divide-[#e7e2d9] overflow-hidden rounded-xl border border-[#dcd7cd] bg-white">
                    {directions.map((direction, index) => (
                      <div
                        key={direction.id}
                        className="grid gap-1 px-3 py-3.5 sm:grid-cols-[28px_minmax(0,1fr)_28px] sm:gap-2 sm:px-4"
                      >
                        <span className="pt-2 font-mono text-[10px] text-[#c96b43]">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <input
                            type="text"
                            aria-label={`Content Direction ${index + 1} name`}
                            value={direction.name}
                            onChange={(event) =>
                              updateDirection(
                                direction.id,
                                "name",
                                event.target.value,
                              )
                            }
                            placeholder="Name this Content Direction"
                            className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[15px] font-semibold tracking-[-0.01em] outline-none transition-colors placeholder:text-[#a39d92] hover:border-[#e1ddd4] focus:border-[#c96b43] focus:bg-white"
                          />
                          <textarea
                            aria-label={`Content Direction ${index + 1} description`}
                            value={direction.description}
                            onChange={(event) =>
                              updateDirection(
                                direction.id,
                                "description",
                                event.target.value,
                              )
                            }
                            rows={2}
                            placeholder="What does this direction cover, and for whom?"
                            className="mt-0.5 min-h-12 w-full field-sizing-content resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm leading-relaxed text-[#625d54] outline-none transition-colors placeholder:text-[#a39d92] hover:border-[#e1ddd4] focus:border-[#c96b43] focus:bg-white"
                          />
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${direction.name || "Content Direction"}`}
                          disabled={directions.length <= 3}
                          onClick={() => removeDirection(direction.id)}
                          className="grid size-7 place-items-center justify-self-end rounded-md text-[#9a9488] transition-colors hover:bg-[#f7ebe5] hover:text-[#a65030] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30 disabled:pointer-events-none disabled:opacity-25"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={addDirection}
                      disabled={directions.length >= 5}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-[#cfc8bc] px-3.5 text-xs font-medium text-[#625d54] transition-colors hover:border-[#c96b43] hover:text-[#a65030] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30 disabled:pointer-events-none disabled:opacity-35"
                    >
                      <Plus className="size-3.5" />
                      Add a Content Direction
                    </button>
                    <span className="text-[11px] text-[#7a756c]">
                      {directions.length} of 5 · 3 minimum ·{" "}
                      {directionValid ? "ready to approve" : "needs names & descriptions"}
                    </span>
                  </div>
                  <div className="mt-5 flex justify-end">
                    <button
                      type="button"
                      onClick={approveDirections}
                      disabled={!directionValid}
                      className={DARK_BUTTON}
                    >
                      Approve {directions.length} Content Directions
                      <Check className="size-4" />
                    </button>
                  </div>
                </>
              )}

              {approved && (
                <div className="mt-5 rounded-xl border border-[#d6e0cf] bg-[#f4f7f1] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        <CheckCircle2 className="size-4 text-[#5f7a55]" />
                        {directions.length} Content Directions approved
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#626d5b]">
                        These seed today&apos;s Deck and future Decks. Past
                        entries keep their original direction name.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setApproved(false);
                        scrollToSection("section-directions");
                      }}
                      className="inline-flex h-8 items-center rounded-md border border-[#cbd8c3] bg-white px-3 text-xs font-medium text-[#4f6248] transition-colors hover:bg-[#eef3ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5f7a55]/30"
                    >
                      Edit
                    </button>
                  </div>
                  <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {directions.map((direction) => (
                      <li
                        key={direction.id}
                        className="rounded-lg bg-white/75 px-3 py-2 text-xs leading-relaxed ring-1 ring-[#e0e7da]"
                      >
                        <span className="font-semibold text-[#1f1d1a]">
                          {direction.name}
                        </span>
                        <span className="text-[#6b665d]">
                          {" "}
                          — {direction.description}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section
              id="section-quota"
              className="mt-9 scroll-mt-20 border-t border-[#e3dfd6] pt-7"
            >
              <SectionHeader
                number="04"
                kicker="Weekly Quota"
                title="How many pieces will you publish each week?"
                description="Pick from 1 to 7. Only Published entries count toward the Monday–Sunday total, and edits apply to the current week."
                status={
                  !approved
                    ? "Locked"
                    : quotaTouched && quota !== suggestion
                      ? "Your pick"
                      : `Suggested ${suggestion}`
                }
                tone={!approved ? "muted" : "accent"}
              />

              {!approved && (
                <div className="mt-5 flex items-center gap-2.5 rounded-lg border border-dashed border-[#d8d3c9] bg-[#f3f0e9] px-4 py-3.5 text-sm text-[#7a756c]">
                  <Lock className="size-4 shrink-0 text-[#9a9488]" />
                  Approve your Content Directions first — the suggestion reads
                  your platforms and goal.
                </div>
              )}

              {approved && (
                <>
                  <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_270px] lg:items-start">
                    <div>
                      <div className="flex flex-wrap gap-2">
                        {[1, 2, 3, 4, 5, 6, 7].map((value) => {
                          const selected = selectedQuota === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={selected}
                              aria-label={`${value} ${value === 1 ? "piece" : "pieces"} per week`}
                              onClick={() => {
                                setQuotaTouched(true);
                                setQuota(value);
                              }}
                              className={cn(
                                "relative grid size-11 place-items-center rounded-lg border text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfaf7]",
                                selected
                                  ? "border-[#1f1d1a] bg-[#1f1d1a] text-white"
                                  : "border-[#d8d3c9] bg-white text-[#4f4a43] hover:border-[#b8b1a5]",
                              )}
                            >
                              {value}
                              {value === suggestion && (
                                <span
                                  className={cn(
                                    "absolute -right-1 -top-1 size-2.5 rounded-full ring-2",
                                    selected
                                      ? "bg-[#fbfaf7] ring-[#1f1d1a]"
                                      : "bg-[#c96b43] ring-[#fbfaf7]",
                                  )}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-[#6b665d]">
                        <span className="font-semibold text-[#1f1d1a]">
                          {selectedQuota}{" "}
                          {selectedQuota === 1 ? "piece" : "pieces"} per week.
                        </span>{" "}
                        {quotaTouched && selectedQuota !== suggestion
                          ? `You picked ${selectedQuota}; Sonder suggested ${suggestion}. Either is fine.`
                          : "Pre-filled from Sonder's suggestion above; change it if another number feels more realistic."}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#e1ddd4] bg-[#f8f6f1] p-4">
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#c96b43]">
                        Sonder suggests {suggestion}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#625d54]">
                        {quotaReason(answers)} You can change your Weekly Quota
                        later in Settings.
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col gap-3 border-t border-[#ebe7df] pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-relaxed text-[#7a756c]">
                      Next: a soft install prompt, then Today. Onboarding
                      completes when you finish setup.
                    </p>
                    <button
                      type="button"
                      onClick={finishSetup}
                      className={DARK_BUTTON}
                    >
                      Finish setup
                      <ArrowRight className="size-4" />
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

function BrandBar({
  label,
  workspace = false,
  onReplay,
  onLogout,
}: {
  label: string;
  workspace?: boolean;
  onReplay?: () => void;
  onLogout?: () => void;
}) {
  return (
    <header className={TOPBAR}>
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[#1f1d1a] font-serif text-sm font-bold text-[#fbfaf7]">
            s
          </span>
          <span className="text-sm font-semibold tracking-[-0.01em]">
            sonder
          </span>
          <span className="text-[#c9c3b8]">/</span>
          <span className="truncate text-sm text-[#6b665d]">{label}</span>
          <span className="hidden rounded-full border border-[#d8d3c9] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#8a857b] sm:inline">
            Prototype
          </span>
        </div>
        {workspace ? (
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="-my-1 flex min-w-0 cursor-pointer items-center gap-2 rounded-full px-1 py-1 text-left transition-colors hover:bg-[#f0ece4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30 data-[state=open]:bg-[#f0ece4]"
                >
                  <Avatar className="size-7 after:border-[#e1ddd4]">
                    <AvatarFallback className="bg-[#e7e1d6] text-[10px] font-semibold text-[#4f4a43]">
                      M
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 max-w-16 leading-tight min-[360px]:max-w-24 sm:max-w-none">
                    <span className="block truncate text-xs font-semibold text-[#1f1d1a]">
                      {SAMPLE_CREATOR.name}
                    </span>
                    <span className="block truncate text-[10px] text-[#7a756c]">
                      {SAMPLE_CREATOR.email}
                    </span>
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={10}
                className="w-36 min-w-0 rounded-xl border border-[#e3dfd6] bg-white p-1 text-[#1f1d1a] shadow-lg ring-0"
              >
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={onLogout}
                  className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#a65030] focus:bg-[#fbf1eb] focus:text-[#a65030]"
                >
                  <LogOut className="size-3.5" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span
              className="hidden h-5 w-px bg-[#e1ddd4] md:block"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onReplay}
              aria-label="Replay onboarding"
              title="Replay onboarding"
              className="inline-flex size-8 items-center justify-center rounded-full border border-[#dcd7cd] bg-white text-[11px] font-medium text-[#5b564e] transition-colors hover:border-[#c9c3b8] hover:text-[#1f1d1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30 sm:h-auto sm:w-auto sm:gap-1.5 sm:px-2.5 sm:py-1.5"
            >
              <RotateCcw className="size-3" />
              <span className="hidden sm:inline">Replay onboarding</span>
            </button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-2 text-xs text-[#6b665d]">
            <span className="hidden md:inline">Signed in as</span>
            <span className="grid size-6 place-items-center rounded-full bg-[#e7e1d6] text-[10px] font-semibold text-[#4f4a43]">
              M
            </span>
            <span className="hidden font-medium text-[#1f1d1a] sm:inline">
              {SAMPLE_CREATOR.name}
            </span>
          </div>
        )}
      </div>
    </header>
  );
}

function SectionHeader({
  number,
  kicker,
  title,
  description,
  status,
  tone,
}: {
  number: string;
  kicker: string;
  title: string;
  description: string;
  status: string;
  tone: "neutral" | "accent" | "done" | "muted";
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 font-mono text-[11px] text-[#c96b43]">
          {number}
        </span>
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
            {kicker}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-[-0.025em]">
            {title}
          </h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#6b665d]">
            {description}
          </p>
        </div>
      </div>
      <span
        className={cn(
          "shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-medium",
          tone === "done" && "border-[#d6e0cf] bg-[#f1f5ee] text-[#4f6248]",
          tone === "accent" && "border-[#f0d8ca] bg-[#fbf1eb] text-[#a65030]",
          tone === "neutral" && "border-[#dcd7cd] bg-white text-[#625d54]",
          tone === "muted" && "border-[#e1ddd4] bg-[#f3f0e9] text-[#8a857b]",
        )}
      >
        {status}
      </span>
    </div>
  );
}

const NAV_ITEMS: { id: Tab; label: string; icon: typeof Sun }[] = [
  { id: "today", label: "Today", icon: Sun },
  { id: "journal", label: "Journal", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];

function TodayWorkspace({
  directions,
  quota,
  language,
  platforms,
  settingsVariant,
  onOpenSettings,
  onLeaveSettings,
  onReplay,
  onLogout,
}: {
  directions: Direction[];
  quota: number;
  language: string;
  platforms: string[];
  settingsVariant: SettingsVariantKey | null;
  onOpenSettings?: () => void;
  onLeaveSettings?: () => void;
  onReplay: () => void;
  onLogout: () => void;
}) {
  const settingsOpen = settingsVariant !== null;
  const [tab, setTab] = useState<Tab>(settingsOpen ? "settings" : "today");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [lastSettingsOpen, setLastSettingsOpen] = useState(settingsOpen);
  const [installed, setInstalled] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [settingsState, setSettingsState] = useState<SettingsState>(() => ({
    directions,
    quota,
    language,
    reminders: true,
    installed: false,
  }));
  const [uploadsLoading, setUploadsLoading] = useState(true);
  const uploadChartData = useMemo(
    () => sampleUploads(directions.length),
    [directions.length],
  );

  useEffect(() => {
    if (!uploadsLoading) return;
    const timer = window.setTimeout(() => setUploadsLoading(false), 1400);
    return () => window.clearTimeout(timer);
  }, [uploadsLoading]);

  // Keep the active tab in step with the URL-owned settings chain when the
  // user enters Settings, leaves it, or navigates with back/forward.
  if (settingsOpen !== lastSettingsOpen) {
    setLastSettingsOpen(settingsOpen);
    if (settingsOpen) {
      setTab("settings");
    } else if (tab === "settings") {
      setTab("today");
    }
  }

  function updateSettings(patch: Partial<SettingsState>) {
    if (patch.installed) setInstalled(true);
    setSettingsState((current) => ({ ...current, ...patch }));
  }

  function handleTabChange(next: Tab) {
    setTab(next);
    if (next === "settings" && !settingsOpen) onOpenSettings?.();
    if (next !== "settings" && settingsOpen) onLeaveSettings?.();
  }

  const todayIndex = (new Date().getDay() + 6) % 7;
  const weekdays = ["M", "T", "W", "T", "F", "S", "S"];
  const tabLabel =
    NAV_ITEMS.find((item) => item.id === tab)?.label ?? "Today";

  return (
    <div className="min-h-dvh bg-[#f5f3ee] pb-52 text-[#1f1d1a]">
      <BrandBar
        label={tabLabel}
        workspace
        onReplay={onReplay}
        onLogout={onLogout}
      />
      <div className="mx-auto min-h-[calc(100dvh-3.5rem)] w-full max-w-6xl border-x border-[#e3dfd6] bg-[#fbfaf7]">
        <main className="mx-auto w-full max-w-5xl px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
          {tab === "today" && (
            <>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
                  {todayLabel()}
                </p>
                <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
                  Welcome back, {SAMPLE_CREATOR.firstName}.
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[#6b665d]">
                  Your brief is set. Start today&apos;s Deck when you&apos;re
                  ready.
                </p>
              </div>

              {!installed && !installDismissed && (
                <div className="mt-5 flex flex-col gap-3 rounded-xl border border-[#d9d4ca] bg-[#f3f0e9] p-4 sm:flex-row sm:items-center">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-[#1f1d1a] ring-1 ring-[#dcd7cd]">
                    <Smartphone className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      Add Sonder to your home screen
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#6b665d]">
                      Optional. It gives you gentle reminders before midnight
                      and keeps Today one tap away.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInstalled(true)}
                      className="inline-flex h-8 items-center rounded-lg bg-[#1f1d1a] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#34312c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f1d1a]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f3f0e9]"
                    >
                      Install
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstallDismissed(true)}
                      className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium text-[#6b665d] transition-colors hover:bg-[#e9e4da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
                    >
                      Not now
                    </button>
                  </div>
                </div>
              )}

              {installed && (
                <p
                  role="status"
                  className="mt-5 flex items-center gap-2 rounded-xl border border-[#d6e0cf] bg-[#f1f5ee] px-4 py-3 text-xs font-medium text-[#4f6248]"
                >
                  <Check className="size-4" />
                  Installed — open Sonder from your home screen anytime.
                </p>
              )}

              <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
                <div className="min-w-0 space-y-5">
                  <section className="rounded-xl border border-[#dcd7cd] bg-white p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-sm font-semibold">Weekly Quota</h2>
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8a857b]">
                        0 / {quota} published
                      </span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-4xl font-semibold tracking-[-0.045em]">
                          0
                          <span className="text-xl font-medium text-[#b3ada2]">
                            {" "}
                            / {quota}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-[#6b665d]">
                          pieces published this week
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        {weekdays.map((day, index) => (
                          <span
                            key={`${day}-${index}`}
                            className={cn(
                              "grid size-6 place-items-center rounded-full text-[10px] font-semibold",
                              index === todayIndex
                                ? "bg-[#1f1d1a] text-white"
                                : "bg-[#f0ece4] text-[#8a857b]",
                            )}
                          >
                            {day}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#eeeae2]">
                      <div className="h-full w-0 rounded-full bg-[#c96b43]" />
                    </div>
                  </section>

                  <section className="rounded-xl border border-[#dcd7cd] bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#c96b43]">
                          Uploads · Last 30 days
                        </p>
                        <h2 className="mt-1.5 text-xl font-semibold tracking-[-0.025em]">
                          Contents uploaded by Content Direction
                        </h2>
                        <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-[#6b665d]">
                          Cumulative uploads across your {directions.length}{" "}
                          Content Directions. Hover any day to see each
                          direction&apos;s total.
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#dcd7cd] px-2.5 py-1 text-[10px] font-medium text-[#625d54]">
                        Sample data
                      </span>
                    </div>

                    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                      {directions.map((direction, index) => (
                        <li
                          key={direction.id}
                          className="flex items-center gap-1.5 text-[11px] font-medium text-[#625d54]"
                        >
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                DIRECTION_COLORS[
                                  index % DIRECTION_COLORS.length
                                ],
                            }}
                            aria-hidden="true"
                          />
                          {direction.name || `Content Direction ${index + 1}`}
                        </li>
                      ))}
                    </ul>

                    <div className="mt-2">
                      {uploadsLoading ? (
                        <AreaChartLoading
                          loadingStyle="sweep"
                          label="Loading uploads…"
                        />
                      ) : (
                        <AreaChart data={uploadChartData}>
                          <Grid horizontal />
                          {directions.map((direction, index) => (
                            <Area
                              key={direction.id}
                              dataKey={`direction-${index}`}
                              fill={
                                DIRECTION_COLORS[
                                  index % DIRECTION_COLORS.length
                                ]
                              }
                              showValue
                              valueLabelMaxCount={5}
                            />
                          ))}
                          <XAxis />
                          <ChartTooltip
                            rows={(point) =>
                              directions.flatMap((direction, index) => {
                                const value = point[`direction-${index}`];
                                if (typeof value !== "number") return [];
                                return [
                                  {
                                    color:
                                      DIRECTION_COLORS[
                                        index % DIRECTION_COLORS.length
                                      ],
                                    label:
                                      direction.name ||
                                      `Content Direction ${index + 1}`,
                                    value,
                                  },
                                ];
                              })
                            }
                          />
                        </AreaChart>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#8a857b]">
                      Prototype preview: totals are sample data for how many
                      contents have been uploaded in each direction.
                    </p>
                  </section>
                </div>

                <aside className="space-y-5">
                  <section className="rounded-xl border border-[#dcd7cd] bg-white p-5">
                    <h2 className="text-sm font-semibold">
                      Your Content Directions
                    </h2>
                    <ol className="mt-3 space-y-3">
                      {directions.map((direction, index) => (
                        <li key={direction.id} className="flex gap-2.5">
                          <span className="pt-0.5 font-mono text-[10px] text-[#c96b43]">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">
                              {direction.name}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-[#6b665d]">
                              {direction.description}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                  <section className="rounded-xl border border-[#dcd7cd] bg-white p-5">
                    <h2 className="text-sm font-semibold">Brief</h2>
                    <dl className="mt-3 space-y-2 text-xs">
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#7a756c]">Language</dt>
                        <dd className="font-medium">
                          {effectiveLanguage(language)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#7a756c]">Weekly Quota</dt>
                        <dd className="font-medium">{quota} / week</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="shrink-0 text-[#7a756c]">Platforms</dt>
                        <dd className="flex flex-wrap justify-end gap-1.5">
                          {platforms.map((platform) => (
                            <span
                              key={platform}
                              role="img"
                              aria-label={platform}
                              title={platform}
                              className="grid size-6 place-items-center rounded-md bg-[#f3f0e9] text-[#4f4a43] ring-1 ring-[#e1ddd4]"
                            >
                              <PlatformIcon platform={platform} className="size-3.5" />
                            </span>
                          ))}
                        </dd>
                      </div>
                    </dl>
                  </section>
                  <button
                    type="button"
                    onClick={() => setCatalogOpen(true)}
                    className="group flex w-full items-center gap-3 rounded-xl bg-[#1f1d1a] p-4 text-left text-white transition-colors hover:bg-[#34312c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f1d1a]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfaf7]"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-[#f0a078]">
                      <Sparkles className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        Browse today’s ideas
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-white/55">
                        Open a focused, full-screen catalog of Content Ideas.
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-white/55 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </aside>
              </div>
            </>
          )}

          {tab === "journal" && (
            <WorkspacePlaceholder
              icon={<BookOpen className="size-5" />}
              eyebrow="Journal"
              title="Your Content Journal starts after your first day."
              body="Published, Skipped, and Missed days will appear here with the locked Content Idea and its Content Direction name. Rejections will attach to the day as events."
            />
          )}

          {tab === "settings" && (
            <SettingsVariantContent
              variant={settingsVariant ?? "A"}
              settings={settingsState}
              onChange={updateSettings}
              onLogout={onLogout}
            />
          )}
        </main>
      </div>
      <WorkspaceDock tab={tab} onTabChange={handleTabChange} />
      <ContentCatalogDialog
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        directions={directions}
        defaultVariant="B"
      />
    </div>
  );
}

function WorkspaceDock({
  tab,
  onTabChange,
}: {
  tab: Tab;
  onTabChange: (tab: Tab) => void;
}) {
  const activeLabel =
    NAV_ITEMS.find((item) => item.id === tab)?.label ?? "Today";
  const items = NAV_ITEMS.map((item) => ({
    icon: item.icon,
    label: item.label,
    onClick: () => onTabChange(item.id),
  }));

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[250] flex justify-center px-4">
      <div className="pointer-events-auto">
        <Dock
          items={items}
          defaultActive={activeLabel}
          className="w-auto py-0 [--primary:#b45f3c]"
        />
      </div>
    </div>
  );
}

function WorkspacePlaceholder({
  icon,
  eyebrow,
  title,
  body,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  body: string;
}) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
        {eyebrow}
      </p>
      <div className="mt-5 flex max-w-2xl flex-col items-start rounded-xl border border-dashed border-[#d8d3c9] bg-[#f8f6f1] p-6">
        <span className="grid size-10 place-items-center rounded-lg bg-white text-[#c96b43] ring-1 ring-[#dcd7cd]">
          {icon}
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-[-0.025em]">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#6b665d]">{body}</p>
      </div>
    </div>
  );
}
