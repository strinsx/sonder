"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  LoaderCircle,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Smartphone,
  Sparkles,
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
  platformCount,
  quotaReason,
  sampleAnswers,
  sampleDirections,
  suggestedQuota,
  todayLabel,
} from "./data";

// Variant C — "Coach chat": onboarding as a warm conversation with Sonder.
// Answers are sent as chat messages; directions arrive as an editable card
// inside the thread; Weekly Quota is picked from quick replies.

type Phase =
  | "language"
  | "questions"
  | "q5"
  | "generating"
  | "directions"
  | "quota"
  | "done";

type Tab = "today" | "journal" | "settings";

const PAGE_BG =
  "min-h-dvh bg-[#141118] bg-[radial-gradient(ellipse_at_top,_rgba(228,133,92,0.16),_transparent_55%)] text-[#f5efe6]";

const CORAL_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#e4855c] px-5 text-sm font-semibold text-[#1e1518] transition-colors hover:bg-[#f09a73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1b1722] disabled:cursor-not-allowed disabled:opacity-35";

export function VariantCoachChat() {
  const [phase, setPhase] = useState<Phase>("language");
  const [qIndex, setQIndex] = useState(0);
  const [language, setLanguage] = useState("match");
  const [answers, setAnswers] = useState<Answers>(() => sampleAnswers());
  const [draft, setDraft] = useState(() => sampleAnswers().q1);
  const [directions, setDirections] = useState<Direction[]>(() =>
    sampleDirections(),
  );
  const [quota, setQuota] = useState<number | null>(null);

  const threadRef = useRef<HTMLDivElement>(null);
  const suggestion = suggestedQuota(answers);
  const selectedQuota = quota ?? suggestion;

  useEffect(() => {
    if (phase !== "generating") return;
    const timer = window.setTimeout(() => setPhase("directions"), 1300);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === "done") return;
    const node = threadRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [phase, qIndex]);

  function resetFlow() {
    setPhase("language");
    setQIndex(0);
    setLanguage("match");
    const fresh = sampleAnswers();
    setAnswers(fresh);
    setDraft(fresh.q1);
    setDirections(sampleDirections());
    setQuota(null);
  }

  function chooseLanguage(value: string) {
    setLanguage(value);
    setPhase("questions");
    setQIndex(0);
  }

  function sendAnswer() {
    const value = draft.trim();
    if (!value || phase !== "questions") return;
    const question = QUESTIONS[qIndex];
    const nextAnswers = { ...answers, [question.id]: value };
    setAnswers(nextAnswers);
    if (qIndex < QUESTIONS.length - 1) {
      const nextQuestion = QUESTIONS[qIndex + 1];
      setQIndex(qIndex + 1);
      setDraft(nextAnswers[nextQuestion.id]);
    } else {
      setPhase("q5");
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      sendAnswer();
    }
  }

  function sendQ5() {
    if (!answers.goal || platformCount(answers) === 0) return;
    setDirections(sampleDirections());
    setPhase("generating");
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
    setPhase("quota");
  }

  function finishOnboarding() {
    setQuota(selectedQuota);
    setPhase("done");
  }

  if (phase === "done") {
    const platforms = [
      ...answers.platforms,
      ...(answers.otherPlatform.trim() ? [answers.otherPlatform.trim()] : []),
    ];
    return (
      <CoachToday
        directions={directions}
        quota={selectedQuota}
        language={language}
        platforms={platforms}
        onReplay={resetFlow}
      />
    );
  }

  const stageLabel =
    phase === "language"
      ? "Language"
      : phase === "questions"
        ? `Question ${qIndex + 1} of 5`
        : phase === "q5"
          ? "Question 5 of 5"
          : phase === "generating"
            ? "Drafting"
            : phase === "directions"
              ? "Content Directions"
              : "Weekly Quota";

  const currentQuestion = QUESTIONS[qIndex];
  const languageSummary =
    language === "match"
      ? `Match my answers (${MATCHED_LANGUAGE})`
      : language;
  const q5Answered =
    phase === "generating" || phase === "directions" || phase === "quota";

  return (
    <main className={cn(PAGE_BG, "px-3 pb-24 pt-3 sm:px-5 sm:pt-5")}>
      <section className="mx-auto flex h-[calc(100dvh-7.5rem)] min-h-[620px] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#1b1722]/95 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full bg-[#e4855c] text-[#1e1518]">
              <Sparkles className="size-4" />
            </span>
            <div>
              <p className="font-serif text-xl font-semibold leading-none tracking-tight">
                sonder
              </p>
              <p className="mt-1 text-[9px] font-medium uppercase tracking-[0.2em] text-white/40">
                Onboarding coach
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/65 sm:inline-flex">
              {stageLabel}
            </span>
            <button
              type="button"
              onClick={resetFlow}
              aria-label="Restart onboarding"
              title="Restart onboarding"
              className="grid size-8 place-items-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        </header>

        <div
          ref={threadRef}
          className="flex-1 overflow-y-auto px-4 py-6 sm:px-7"
          aria-live="polite"
        >
          <div className="mx-auto max-w-2xl space-y-4">
            <AssistantMessage>
              <p>
                Hi {SAMPLE_CREATOR.firstName} — I&apos;m your Sonder coach.
                I&apos;ll turn a few answers into your Content Directions: the
                themes every daily Deck is built from.
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-white/55">
                No essays needed. Sample answers are loaded so you can click
                through quickly, and you can rewrite anything in your own words.
              </p>
            </AssistantMessage>

            {phase === "language" && (
              <AssistantMessage>
                <p>
                  First, what language should I write your Content Directions
                  and Content Ideas in?
                </p>
                <div className="mt-3 space-y-3">
                  <button
                    type="button"
                    onClick={() => chooseLanguage("match")}
                    className="flex w-full items-start gap-3 rounded-xl border border-white/10 bg-black/15 p-3 text-left transition-colors hover:border-[#e4855c]/70 hover:bg-[#e4855c]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
                  >
                    <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-[#e4855c]">
                      <span className="size-1.5 rounded-full bg-[#e4855c]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[#fbf7f0]">
                        Match my answers
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-white/55">
                        Use the main language of my answers — {MATCHED_LANGUAGE}{" "}
                        in this sample.
                      </span>
                    </span>
                  </button>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">
                      Or write in a specific language
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {LANGUAGES.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => chooseLanguage(item)}
                          className="h-8 rounded-full border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-white/70 transition-colors hover:border-[#e4855c]/60 hover:bg-[#e4855c]/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </AssistantMessage>
            )}

            {phase !== "language" && (
              <>
                <UserBubble>{languageSummary}</UserBubble>

                {QUESTIONS.slice(0, qIndex).map((question) => (
                  <Fragment key={question.id}>
                    <AssistantMessage>
                      <p>{question.prompt}</p>
                    </AssistantMessage>
                    <UserBubble>{answers[question.id]}</UserBubble>
                  </Fragment>
                ))}

                {phase === "questions" && (
                  <AssistantMessage>
                    <p>{currentQuestion.prompt}</p>
                  </AssistantMessage>
                )}

                {(phase === "q5" || q5Answered) && (
                  <AssistantMessage>
                    <p>{Q5_PROMPT}</p>
                  </AssistantMessage>
                )}

                {q5Answered && (
                  <UserBubble>
                    <Q5AnswerSummary answers={answers} />
                  </UserBubble>
                )}

                {phase === "generating" && (
                  <AssistantMessage>
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1" aria-hidden="true">
                        {[0, 1, 2].map((dot) => (
                          <span
                            key={dot}
                            className="size-1.5 animate-bounce rounded-full bg-[#e4855c]"
                            style={{ animationDelay: `${dot * 140}ms` }}
                          />
                        ))}
                      </span>
                      <span className="text-sm text-white/60">
                        Sonder is reading your answers and drafting your Content
                        Directions…
                      </span>
                    </div>
                    <div className="mt-4 space-y-2" aria-hidden="true">
                      {[90, 74, 82].map((width, index) => (
                        <div
                          key={index}
                          className="h-10 animate-pulse rounded-xl bg-white/[0.05]"
                          style={{ width: `${width}%` }}
                        />
                      ))}
                    </div>
                  </AssistantMessage>
                )}

                {phase === "directions" && (
                  <AssistantMessage wide>
                    <DirectionsReviewCard
                      directions={directions}
                      language={language}
                      onUpdate={updateDirection}
                      onAdd={addDirection}
                      onRemove={removeDirection}
                      onApprove={approveDirections}
                    />
                  </AssistantMessage>
                )}

                {phase === "quota" && (
                  <>
                    <AssistantMessage wide>
                      <div>
                        <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f0a078]">
                          <Sparkles className="size-3" />
                          Content Directions · approved
                        </p>
                        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                          {directions.map((direction, index) => (
                            <li
                              key={direction.id}
                              className="rounded-xl border border-white/10 bg-black/15 px-3 py-2.5 text-xs leading-relaxed"
                            >
                              <span className="mr-1.5 font-mono text-[10px] text-[#f0a078]">
                                {String(index + 1).padStart(2, "0")}
                              </span>
                              <span className="font-semibold text-[#fbf7f0]">
                                {direction.name}
                              </span>
                              <span className="mt-0.5 block text-white/55">
                                {direction.description}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </AssistantMessage>
                    <UserBubble>
                      Approved {directions.length} Content Directions.
                    </UserBubble>
                    <AssistantMessage>
                      <p>
                        Last thing — how many pieces do you want to publish each
                        week? Pick from 1 to 7; only Published entries count.
                      </p>
                      <p className="mt-2 rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-xs leading-relaxed text-white/60">
                        <span className="font-semibold text-[#f0a078]">
                          Suggested: {suggestion}.
                        </span>{" "}
                        {quotaReason(answers)} You can change it later in
                        Settings.
                      </p>
                    </AssistantMessage>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {phase === "language" && (
          <div className="border-t border-white/10 bg-[#18141f] px-4 py-3.5 text-center text-xs text-white/35 sm:px-6">
            Pick a language above to start the conversation.
          </div>
        )}

        {phase === "questions" && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              sendAnswer();
            }}
            className="border-t border-white/10 bg-[#18141f] px-4 pb-4 pt-3 sm:px-6"
          >
            <div className="mx-auto max-w-2xl">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2 transition-colors focus-within:border-[#e4855c]/60">
                <textarea
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  rows={2}
                  placeholder="Write your answer…"
                  aria-label="Your answer"
                  className="max-h-36 w-full resize-none bg-transparent px-2.5 py-2 text-base leading-relaxed text-[#f7f1e7] outline-none placeholder:text-white/30"
                />
                <div className="flex items-center justify-between gap-3 px-1.5 pb-0.5">
                  <span className="text-[11px] leading-snug text-white/40">
                    {draft === currentQuestion.sample
                      ? "Sample answer loaded — edit it or send as is."
                      : draft.trim()
                        ? "Enter to send · Shift+Enter for a new line"
                        : "Answer in your own words to continue."}
                  </span>
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    aria-label="Send answer"
                    className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#e4855c] text-[#1e1518] transition-colors hover:bg-[#f09a73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <Send className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {phase === "q5" && (
          <Q5Composer
            answers={answers}
            onTogglePlatform={(platform) =>
              setAnswers((current) => ({
                ...current,
                platforms: current.platforms.includes(platform)
                  ? current.platforms.filter((item) => item !== platform)
                  : [...current.platforms, platform],
              }))
            }
            onOtherPlatform={(value) =>
              setAnswers((current) => ({ ...current, otherPlatform: value }))
            }
            onGoal={(goal) =>
              setAnswers((current) => ({ ...current, goal }))
            }
            onNotes={(notes) =>
              setAnswers((current) => ({ ...current, notes }))
            }
            onSend={sendQ5}
          />
        )}

        {phase === "generating" && (
          <div className="flex items-center justify-center gap-2 border-t border-white/10 bg-[#18141f] px-4 py-4 text-xs text-white/45 sm:px-6">
            <LoaderCircle className="size-3.5 animate-spin text-[#e4855c]" />
            Drafting your Content Directions…
          </div>
        )}

        {phase === "directions" && (
          <div className="border-t border-white/10 bg-[#18141f] px-4 py-3.5 text-center text-xs leading-relaxed text-white/40 sm:px-6">
            Edit anything above, then approve 3–5 Content Directions to keep
            going.
          </div>
        )}

        {phase === "quota" && (
          <QuotaComposer
            quota={selectedQuota}
            suggestion={suggestion}
            onQuota={setQuota}
            onConfirm={finishOnboarding}
          />
        )}
      </section>
    </main>
  );
}

function AssistantMessage({
  children,
  wide = false,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[#e4855c] font-serif text-sm font-bold text-[#1e1518]">
        s
      </span>
      <div
        className={cn(
          "min-w-0 rounded-2xl rounded-tl-md border border-white/10 bg-white/[0.055] px-4 py-3 text-sm leading-relaxed text-[#f1ebe2]",
          wide ? "w-full" : "max-w-[88%]",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[88%] rounded-2xl rounded-br-md bg-[#e4855c] px-4 py-2.5 text-sm leading-relaxed text-[#21171a] shadow-[0_6px_18px_rgba(0,0,0,0.18)]">
        {children}
      </div>
    </div>
  );
}

function Q5AnswerSummary({ answers }: { answers: Answers }) {
  const goal = GOALS.find((item) => item.id === answers.goal);
  const platforms = [
    ...answers.platforms,
    ...(answers.otherPlatform.trim() ? [answers.otherPlatform.trim()] : []),
  ];

  return (
    <span className="block space-y-1.5">
      <span className="flex flex-wrap gap-1.5">
        {platforms.map((platform) => (
          <span
            key={platform}
            className="rounded-full bg-[#1e1518]/12 px-2.5 py-1 text-[11px] font-semibold"
          >
            {platform}
          </span>
        ))}
      </span>
      <span className="block text-[13px]">
        Goal: <span className="font-semibold">{goal?.label}</span>
      </span>
      {answers.notes.trim() && (
        <span className="block text-xs opacity-75">{answers.notes}</span>
      )}
    </span>
  );
}

function Q5Composer({
  answers,
  onTogglePlatform,
  onOtherPlatform,
  onGoal,
  onNotes,
  onSend,
}: {
  answers: Answers;
  onTogglePlatform: (platform: string) => void;
  onOtherPlatform: (value: string) => void;
  onGoal: (goal: Answers["goal"]) => void;
  onNotes: (value: string) => void;
  onSend: () => void;
}) {
  const canSend = platformCount(answers) > 0 && Boolean(answers.goal);

  return (
    <div className="border-t border-white/10 bg-[#18141f] px-4 pb-4 pt-3 sm:px-6">
      <div className="mx-auto max-w-2xl sm:max-h-none">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f0a078]">
            Your reply
          </p>
          <p className="text-[11px] text-white/35">
            Tap to choose · {platformCount(answers)}{" "}
            {platformCount(answers) === 1 ? "platform" : "platforms"}
          </p>
        </div>

        <div className="mt-2.5">
          <p className="text-xs font-medium text-white/75">Platforms</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {PLATFORMS.map((platform) => {
              const selected = answers.platforms.includes(platform);
              return (
                <button
                  key={platform}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onTogglePlatform(platform)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50",
                    selected
                      ? "border-[#e4855c] bg-[#e4855c] text-[#1e1518]"
                      : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white",
                  )}
                >
                  {selected && <Check className="size-3" />}
                  {platform}
                </button>
              );
            })}
          </div>
          <label className="mt-2 flex items-center gap-2.5">
            <span className="shrink-0 text-[11px] text-white/40">Other</span>
            <input
              type="text"
              value={answers.otherPlatform}
              onChange={(event) => onOtherPlatform(event.target.value)}
              placeholder="e.g. Substack Notes"
              className="h-8 w-full max-w-[220px] rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#e4855c]"
            />
          </label>
        </div>

        <div className="mt-3">
          <p className="text-xs font-medium text-white/75">Primary goal</p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {GOALS.map((goal) => {
              const selected = answers.goal === goal.id;
              return (
                <button
                  key={goal.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onGoal(goal.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50",
                    selected
                      ? "border-[#e4855c] bg-[#e4855c]/15 text-[#ffd9c8]"
                      : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-3.5 shrink-0 place-items-center rounded-full border",
                      selected
                        ? "border-[#e4855c] bg-[#e4855c] text-[#1e1518]"
                        : "border-white/25",
                    )}
                  >
                    {selected && <Check className="size-2.5" />}
                  </span>
                  {goal.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={answers.notes}
            onChange={(event) => onNotes(event.target.value)}
            placeholder="Optional notes — a launch, a constraint…"
            aria-label="Optional notes"
            className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#e4855c]"
          />
          <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            className={cn(CORAL_BUTTON, "h-9 shrink-0 px-4 text-xs")}
          >
            Send answer
            <Send className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function DirectionsReviewCard({
  directions,
  language,
  onUpdate,
  onAdd,
  onRemove,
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
  onApprove: () => void;
}) {
  const valid = directionsAreValid(directions);

  return (
    <div>
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f0a078]">
        <Sparkles className="size-3" />
        Content Directions · {effectiveLanguage(language)}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-white/70">
        Here&apos;s what I heard in your answers. Edit any name or description,
        keep 3 to 5, then approve them — they&apos;ll shape every Deck and idea.
      </p>

      <div className="mt-4 space-y-2.5">
        {directions.map((direction, index) => (
          <div
            key={direction.id}
            className="rounded-xl border border-white/10 bg-black/15 p-3"
          >
            <div className="flex items-center gap-2">
              <span className="w-5 shrink-0 font-mono text-[10px] text-[#f0a078]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <input
                type="text"
                aria-label={`Content Direction ${index + 1} name`}
                value={direction.name}
                onChange={(event) =>
                  onUpdate(direction.id, "name", event.target.value)
                }
                placeholder="Name this Content Direction"
                className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-[#fbf7f0] outline-none transition-colors placeholder:text-white/25 hover:border-white/15 focus:border-[#e4855c] focus:bg-black/20"
              />
              <button
                type="button"
                aria-label={`Remove ${direction.name || "Content Direction"}`}
                disabled={directions.length <= 3}
                onClick={() => onRemove(direction.id)}
                className="grid size-7 shrink-0 place-items-center rounded-full text-white/35 transition-colors hover:bg-white/10 hover:text-[#ffb697] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 disabled:pointer-events-none disabled:opacity-25"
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
              className="mt-1 min-h-12 w-full field-sizing-content resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs leading-relaxed text-white/65 outline-none transition-colors placeholder:text-white/25 hover:border-white/15 focus:border-[#e4855c] focus:bg-black/20"
            />
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onAdd}
          disabled={directions.length >= 5}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-white/20 px-3 text-[11px] font-medium text-white/60 transition-colors hover:border-[#e4855c]/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 disabled:pointer-events-none disabled:opacity-30"
        >
          <Plus className="size-3" />
          Add a direction
        </button>
        <span className="text-[11px] text-white/35">
          {directions.length} of 5 · {valid ? "ready" : "needs 3–5"}
        </span>
      </div>

      <button
        type="button"
        onClick={onApprove}
        disabled={!valid}
        className={cn(CORAL_BUTTON, "mt-4 h-10 w-full")}
      >
        Approve {directions.length} Content Directions
        <Check className="size-4" />
      </button>
    </div>
  );
}

function QuotaComposer({
  quota,
  suggestion,
  onQuota,
  onConfirm,
}: {
  quota: number;
  suggestion: number;
  onQuota: (value: number) => void;
  onConfirm: () => void;
}) {
  return (
    <div className="border-t border-white/10 bg-[#18141f] px-4 pb-4 pt-3 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f0a078]">
            Your Weekly Quota
          </p>
          <p className="text-[11px] text-white/35">
            Suggested{" "}
            <span className="font-semibold text-[#f0a078]">{suggestion}</span>
            {quota !== suggestion ? ` · you picked ${quota}` : ""}
          </p>
        </div>
        <div className="mt-3 flex items-center gap-1.5 sm:gap-2">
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
                  "relative grid h-10 flex-1 place-items-center rounded-xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50",
                  selected
                    ? "border-[#e4855c] bg-[#e4855c] text-[#1e1518]"
                    : "border-white/10 bg-white/[0.04] text-white/65 hover:border-white/25 hover:text-white",
                )}
              >
                {value}
                {value === suggestion && (
                  <span
                    className={cn(
                      "absolute -right-0.5 -top-0.5 size-2 rounded-full ring-2",
                      selected
                        ? "bg-[#18141f] ring-[#e4855c]"
                        : "bg-[#e4855c] ring-[#18141f]",
                    )}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] leading-relaxed text-white/40">
            {quota} {quota === 1 ? "piece" : "pieces"} a week. Change it later
            in Settings; edits apply to the current week.
          </p>
          <button
            type="button"
            onClick={onConfirm}
            className={cn(CORAL_BUTTON, "h-9 shrink-0 px-4 text-xs")}
          >
            Confirm {quota} {quota === 1 ? "piece" : "pieces"} a week
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function CoachToday({
  directions,
  quota,
  language,
  platforms,
  onReplay,
}: {
  directions: Direction[];
  quota: number;
  language: string;
  platforms: string[];
  onReplay: () => void;
}) {
  const [tab, setTab] = useState<Tab>("today");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!starting) return;
    const timer = window.setTimeout(() => {
      setStarting(false);
      setStarted(true);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [starting]);

  const firstDirection = directions[0]?.name ?? SAMPLE_IDEA.directionName;
  const languageValue = effectiveLanguage(language);

  return (
    <main className={cn(PAGE_BG, "px-3 pb-24 pt-3 sm:px-5 sm:pt-5")}>
      <section className="mx-auto flex min-h-[calc(100dvh-7.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#1b1722]/95 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full bg-[#e4855c] text-[#1e1518]">
              <Sparkles className="size-4" />
            </span>
            <p className="font-serif text-xl font-semibold leading-none tracking-tight">
              sonder
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <nav
              className="flex items-center gap-0.5 rounded-full border border-white/10 bg-white/[0.04] p-1"
              aria-label="Primary"
            >
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "journal", label: "Journal" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-current={tab === item.id ? "page" : undefined}
                  className={cn(
                    "h-7 rounded-full px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50 sm:px-3",
                    tab === item.id
                      ? "bg-[#e4855c] font-semibold text-[#1e1518]"
                      : "text-white/55 hover:text-white",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </nav>
            <button
              type="button"
              onClick={() => setTab("settings")}
              aria-label="Settings"
              title="Settings"
              aria-current={tab === "settings" ? "page" : undefined}
              className={cn(
                "grid size-8 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50",
                tab === "settings"
                  ? "bg-[#e4855c] text-[#1e1518]"
                  : "text-white/45 hover:bg-white/10 hover:text-white",
              )}
            >
              <Settings className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={onReplay}
              aria-label="Replay onboarding"
              title="Replay onboarding"
              className="grid size-8 place-items-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        </header>

        <div className="flex-1 px-4 py-6 sm:px-7">
          <div className="mx-auto max-w-2xl">
            {tab === "today" && (
              <>
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
                  {todayLabel()}
                </p>
                <h1 className="mt-2 font-serif text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
                  You&apos;re set up, {SAMPLE_CREATOR.firstName}.
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-white/55">
                  Your Content Directions are live. Start today&apos;s Deck
                  whenever you&apos;re ready.
                </p>

                {!installed && !installDismissed && (
                  <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.045] p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e4855c]/15 text-[#f0a078]">
                        <Smartphone className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#fbf7f0]">
                          Take Sonder with you
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-white/50">
                          Add it to your home screen for gentle reminders
                          before midnight. Totally optional — Today works here
                          in your browser.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInstalled(true)}
                            className={cn(CORAL_BUTTON, "h-8 px-3.5 text-xs")}
                          >
                            Add to home screen
                          </button>
                          <button
                            type="button"
                            onClick={() => setInstallDismissed(true)}
                            className="inline-flex h-8 items-center rounded-xl px-3 text-xs font-medium text-white/55 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
                          >
                            Maybe later
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {installed && (
                  <p
                    role="status"
                    className="mt-5 flex items-center gap-2 rounded-2xl border border-[#496144]/50 bg-[#2a3a28]/50 px-4 py-3 text-xs font-medium text-[#b8d3b2]"
                  >
                    <Check className="size-4" />
                    Installed — look for Sonder on your home screen.
                  </p>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-3.5 sm:p-4">
                    <p className="text-[9px] font-medium uppercase tracking-[0.15em] text-white/40">
                      Weekly Quota
                    </p>
                    <p className="mt-2 font-serif text-[30px] leading-none sm:text-4xl">
                      0
                      <span className="text-base text-white/35 sm:text-xl">
                        {" "}
                        / {quota}
                      </span>
                    </p>
                    <p className="mt-1.5 text-[10px] leading-snug text-white/45">
                      published this week
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-3.5 sm:p-4">
                    <p className="text-[9px] font-medium uppercase tracking-[0.15em] text-white/40">
                      Language
                    </p>
                    <p className="mt-2.5 truncate font-serif text-xl leading-none sm:text-2xl">
                      {languageValue}
                    </p>
                    <p className="mt-2 text-[10px] leading-snug text-white/45">
                      {language === "match"
                        ? "Matched to answers"
                        : "Explicit override"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-3.5 sm:p-4">
                    <p className="text-[9px] font-medium uppercase tracking-[0.15em] text-white/40">
                      Directions
                    </p>
                    <p className="mt-2.5 font-serif text-xl leading-none sm:text-2xl">
                      {directions.length} active
                    </p>
                    <p className="mt-2 text-[10px] leading-snug text-white/45">
                      shaping your Decks
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.045] p-5">
                  {!started ? (
                    <>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f0a078]">
                        Today&apos;s Deck
                      </p>
                      <h2 className="mt-1.5 font-serif text-2xl leading-tight">
                        One good idea is enough for today.
                      </h2>
                      <p className="mt-2 max-w-lg text-sm leading-relaxed text-white/55">
                        Up to 20 Content Ideas shaped to your{" "}
                        {directions.length} Content Directions, spread across{" "}
                        {platforms.join(", ")} and written in {languageValue}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setStarting(true)}
                        disabled={starting}
                        className={cn(CORAL_BUTTON, "mt-4 h-11 w-full sm:w-auto")}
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f0a078]">
                          Deck preview · 1 of up to 20
                        </p>
                        <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-medium text-white/60">
                          {SAMPLE_IDEA.platform}
                        </span>
                      </div>
                      <h2 className="mt-3 font-serif text-2xl leading-snug">
                        {SAMPLE_IDEA.hook}
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-white/60">
                        {SAMPLE_IDEA.angle}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <span className="rounded-full bg-[#e4855c]/15 px-3 py-1 text-[11px] font-medium text-[#f0a078]">
                          {firstDirection}
                        </span>
                        <span className="rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-white/60">
                          {SAMPLE_IDEA.format}
                        </span>
                      </div>
                      <p className="mt-4 text-[11px] leading-relaxed text-white/35">
                        Prototype preview: the full Deck, Swipe Navigation, and
                        Lock come next.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">
                    Your Content Directions
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {directions.map((direction) => (
                      <span
                        key={direction.id}
                        className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/65"
                      >
                        {direction.name}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setCatalogOpen(true)}
                  className="group mt-4 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] p-4 text-left transition-colors hover:border-[#e4855c]/35 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4855c]/50"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e4855c]/15 text-[#f0a078]">
                    <Sparkles className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[#fbf7f0]">
                      Browse today’s idea catalog
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-white/50">
                      Open the full-screen swipe deck. Sonder takes a moment to
                      shape the ideas first.
                    </span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-white/40 transition-transform group-hover:translate-x-0.5" />
                </button>
              </>
            )}

            {tab === "journal" && (
              <CoachPlaceholder
                icon={<BookOpen className="size-5" />}
                eyebrow="Journal"
                title="No days in your Content Journal yet."
                body="Published, Skipped, and Missed days will land here with the locked Content Idea and its Content Direction. Rejections will attach as events, not outcomes."
              />
            )}

            {tab === "settings" && (
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
                  Settings
                </p>
                <h1 className="mt-2 font-serif text-3xl">
                  Your Sonder setup.
                </h1>
                <div className="mt-5 divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.045] text-sm">
                  {[
                    {
                      label: "Content Directions",
                      value: `${directions.length} active`,
                    },
                    {
                      label: "Language",
                      value: languageValue,
                    },
                    {
                      label: "Weekly Quota",
                      value: `${quota} ${quota === 1 ? "piece" : "pieces"} / week`,
                    },
                    {
                      label: "Account",
                      value: SAMPLE_CREATOR.email,
                    },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5"
                    >
                      <span className="text-white/50">{row.label}</span>
                      <span className="text-xs font-semibold text-white/80">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      <ContentCatalogDialog
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        directions={directions}
        defaultVariant="C"
      />
    </main>
  );
}

function CoachPlaceholder({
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
      <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
        {eyebrow}
      </p>
      <div className="mt-5 flex flex-col items-start rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-6">
        <span className="grid size-10 place-items-center rounded-xl bg-[#e4855c]/15 text-[#f0a078]">
          {icon}
        </span>
        <h1 className="mt-4 font-serif text-2xl leading-tight">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/55">{body}</p>
      </div>
    </div>
  );
}
