"use client";

// PROTOTYPE - throwaway UI, not production.
// Question: what should Settings look like inside onboarding Variant B's
// workspace? Three structural takes, chained under
// /prototype/onboarding?variant=B&settings=A|B|C.

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Globe,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Smartphone,
  Target,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GoogleIcon } from "@/components/prototype/auth/google-oauth";
import {
  LANGUAGES,
  SAMPLE_CREATOR,
  effectiveLanguage,
  type Direction,
} from "./data";

export const SETTINGS_VARIANTS = [
  { key: "A", name: "Section ledger" },
  { key: "B", name: "Split index" },
  { key: "C", name: "Brief mirror" },
] as const;

export type SettingsVariantKey = (typeof SETTINGS_VARIANTS)[number]["key"];

export function normalizeSettingsVariant(
  value: string | null | undefined,
): SettingsVariantKey | null {
  const candidate = value?.trim().toUpperCase();
  const match = SETTINGS_VARIANTS.find((variant) => variant.key === candidate);
  return match?.key ?? null;
}

export type SettingsState = {
  directions: Direction[];
  quota: number;
  language: string;
  reminders: boolean;
  installed: boolean;
};

export type SettingsVariantProps = {
  settings: SettingsState;
  onChange: (patch: Partial<SettingsState>) => void;
  onLogout?: () => void;
};

type RefreshPhase = "idle" | "confirm" | "opened";

type PendingChange =
  | { kind: "language"; value: string }
  | { kind: "quota"; value: number }
  | { kind: "reminders"; value: boolean }
  | { kind: "install" }
  | { kind: "refresh" }
  | { kind: "logout" };

type ConfirmationCopy = {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "danger";
};

const QUOTA_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

const PRIMARY_BUTTON =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#1f1d1a] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#34312c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f1d1a]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfaf7] disabled:cursor-not-allowed disabled:opacity-35";

const SECONDARY_BUTTON =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#d8d3c9] bg-white px-3.5 text-xs font-medium text-[#4f4a43] transition-colors hover:border-[#b8b1a5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 disabled:cursor-not-allowed disabled:opacity-35";

const GHOST_BUTTON =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#6b665d] transition-colors hover:bg-[#f0ece4] hover:text-[#1f1d1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30";

const DANGER_BUTTON =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#a65030] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#8d4529] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a65030]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfaf7]";

const ICON_TILE =
  "grid size-9 shrink-0 place-items-center rounded-lg bg-[#f8f6f1] text-[#a65030] ring-1 ring-[#e1ddd4]";

function SettingSwitch({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfaf7]",
        checked
          ? "border-[#1f1d1a] bg-[#1f1d1a]"
          : "border-[#d8d3c9] bg-[#e9e4da]",
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[22px]" : "translate-x-[3px]",
        )}
      />
    </button>
  );
}

function describeChange(
  change: PendingChange,
  settings: SettingsState,
): ConfirmationCopy {
  switch (change.kind) {
    case "language": {
      const effective = effectiveLanguage(change.value);
      return {
        title:
          change.value === "match"
            ? "Match your answers again?"
            : `Change writing language to ${effective}?`,
        description:
          change.value === "match"
            ? `Sonder will use the dominant language of your onboarding answers — currently ${effective} — for Content Directions, Content Ideas, replacements, and future Decks.`
            : `Content Directions, Content Ideas, replacements, and future Decks will be written in ${effective} from now on. Your answers can stay in any language.`,
        confirmLabel:
          change.value === "match" ? "Use Match my answers" : `Use ${effective}`,
      };
    }
    case "quota": {
      const next = change.value;
      return {
        title: `Change Weekly Quota to ${next} ${next === 1 ? "piece" : "pieces"}?`,
        description: `${settings.quota} → ${next} per week. The new target applies immediately to the current Monday–Sunday week; only Published entries count toward it.`,
        confirmLabel: `Set quota to ${next}`,
      };
    }
    case "reminders":
      return {
        title: change.value
          ? "Turn Commitment reminders on?"
          : "Turn Commitment reminders off?",
        description: change.value
          ? settings.installed
            ? "Sonder will send one push reminder when a Commitment starts, and one about three hours before midnight if it is still unresolved."
            : "Sonder will send two push reminders per Commitment. Install Sonder on this device so they can reach you outside the browser."
          : "Sonder will stop sending push reminders when a Commitment starts and three hours before midnight. You can turn them back on anytime.",
        confirmLabel: change.value ? "Turn reminders on" : "Turn reminders off",
      };
    case "install":
      return {
        title: "Install Sonder on this device?",
        description:
          "Sonder will be added to your home screen so Today is one tap away and reminders can reach you even when the browser is closed.",
        confirmLabel: "Install app",
      };
    case "refresh":
      return {
        title: "Refresh Content Directions?",
        description:
          "This reopens your five onboarding questions pre-filled, then proposes a new set of Content Directions. Nothing changes until you keep or replace each one.",
        confirmLabel: "Start refresh",
      };
    case "logout":
      return {
        title: "Log out of Sonder?",
        description:
          "You'll return to the sign-in screen. Your Content Directions, Weekly Quota, and Content Journal stay attached to this Google account.",
        confirmLabel: "Log out",
        tone: "danger",
      };
  }
}

export function SettingsVariantContent({
  variant,
  ...props
}: SettingsVariantProps & { variant: SettingsVariantKey }) {
  if (variant === "B") return <VariantB {...props} />;
  if (variant === "C") return <VariantC {...props} />;
  return <VariantA {...props} />;
}

// Variant A - "Section ledger": a single-column settings document that mirrors
// the Living brief's numbered sections, with every control expanded inline.
function VariantA({ settings, onChange, onLogout }: SettingsVariantProps) {
  const [refreshOpened, setRefreshOpened] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);
  const writingLanguage = effectiveLanguage(settings.language);
  const confirmation = pendingChange
    ? describeChange(pendingChange, settings)
    : null;

  function confirmChange() {
    if (!pendingChange) return;
    const change = pendingChange;
    setPendingChange(null);

    switch (change.kind) {
      case "language":
        onChange({ language: change.value });
        toast.success("All changes saved", {
          description: `Sonder will now write in ${effectiveLanguage(change.value)}.`,
        });
        break;
      case "quota":
        onChange({ quota: change.value });
        toast.success("All changes saved", {
          description: `Weekly Quota set to ${change.value} ${
            change.value === 1 ? "piece" : "pieces"
          } per week.`,
        });
        break;
      case "reminders":
        onChange({ reminders: change.value });
        toast.success("All changes saved", {
          description: change.value
            ? "Commitment reminders are on."
            : "Commitment reminders are off.",
        });
        break;
      case "install":
        onChange({ installed: true });
        toast.success("All changes saved", {
          description: "Sonder is installed on this device.",
        });
        break;
      case "refresh":
        setRefreshOpened(true);
        break;
      case "logout":
        onLogout?.();
        break;
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
          Settings
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
          Your Sonder setup.
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#6b665d]">
          Five things shape every Deck and your Content Journal. Each change
          asks for confirmation, then applies immediately.
        </p>
      </header>

      <section className="mt-8 border-t border-[#e3dfd6] pt-7">
        <LedgerHeading
          number="01"
          kicker="Content Directions"
          title="The lanes every Deck is built from."
          description="Keep three to five. Refresh reopens your pre-filled questions and proposes a new set for you to keep or replace."
          value={`${settings.directions.length} active`}
        />
        <div className="mt-5 overflow-hidden rounded-xl border border-[#dcd7cd] bg-white">
          <ol className="divide-y divide-[#ebe7df]">
            {settings.directions.map((direction, index) => (
              <li key={direction.id} className="flex gap-3 px-4 py-3.5">
                <span className="pt-0.5 font-mono text-[10px] text-[#c96b43]">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold tracking-[-0.01em]">
                    {direction.name}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#6b665d]">
                    {direction.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebe7df] bg-[#f8f6f1] px-4 py-3">
            <p className="text-[11px] leading-relaxed text-[#7a756c]">
              A refresh keeps the answers you already gave and pre-fills them.
            </p>
            <button
              type="button"
              onClick={() => setPendingChange({ kind: "refresh" })}
              className={SECONDARY_BUTTON}
            >
              <RefreshCw className="size-3.5" />
              Refresh directions
            </button>
          </div>
        </div>
        {refreshOpened && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f0d8ca] bg-[#fbf1eb] p-4">
            <p className="text-[11px] font-medium leading-relaxed text-[#7d3b22]">
              Prototype stub — the pre-filled questions and proposed directions
              would open here.
            </p>
            <button
              type="button"
              onClick={() => setRefreshOpened(false)}
              className={GHOST_BUTTON}
            >
              Done
            </button>
          </div>
        )}
      </section>

      <section className="mt-8 border-t border-[#e3dfd6] pt-7">
        <LedgerHeading
          number="02"
          kicker="Language"
          title="Which language should Sonder write in?"
          description="Applies to Content Directions, Content Ideas, replacements, and future Decks."
          value={writingLanguage}
        />
        <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_230px]">
          <label className="block">
            <span className="text-xs font-semibold text-[#4f4a43]">
              Writing language
            </span>
            <span className="mt-1 block text-[11px] leading-relaxed text-[#7a756c]">
              Defaults to the dominant language of your onboarding answers.
            </span>
            <span className="relative mt-2.5 block">
              <select
                value={settings.language}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value !== settings.language) {
                    setPendingChange({ kind: "language", value });
                  }
                }}
                className="h-10 w-full appearance-none rounded-lg border border-[#d8d3c9] bg-white pl-3.5 pr-9 text-[13px] font-medium text-[#1f1d1a] outline-none transition-colors focus:border-[#c96b43] focus:ring-4 focus:ring-[#c96b43]/10"
              >
                <option value="match">Match my answers (default)</option>
                {LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#8a857b]" />
            </span>
          </label>
          <div className="rounded-xl border border-[#e1ddd4] bg-[#f8f6f1] p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
              Writing in
            </p>
            <p className="mt-1.5 text-xl font-semibold tracking-[-0.02em]">
              {writingLanguage}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#6b665d]">
              {settings.language === "match"
                ? "Matched from the dominant language of your answers."
                : "Explicit override. Your answers can stay in any language."}
            </p>
          </div>
        </div>
      </section>

      <section className="mt-8 border-t border-[#e3dfd6] pt-7">
        <LedgerHeading
          number="03"
          kicker="Weekly Quota"
          title="How many pieces will you publish each week?"
          description="Pick from 1 to 7. Only Published entries count, and edits apply immediately to the current Monday–Sunday week."
          value={`${settings.quota} / week`}
        />
        <div className="mt-5 rounded-xl border border-[#dcd7cd] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-[#4f4a43]">
                Pieces per week
              </p>
              <div
                className="mt-2.5 flex flex-wrap gap-1.5"
                role="group"
                aria-label="Weekly Quota"
              >
                {QUOTA_OPTIONS.map((value) => {
                  const selected = settings.quota === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${value} ${value === 1 ? "piece" : "pieces"} per week`}
                      onClick={() => {
                        if (!selected) {
                          setPendingChange({ kind: "quota", value });
                        }
                      }}
                      className={cn(
                        "grid size-10 place-items-center rounded-lg border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-white",
                        selected
                          ? "border-[#1f1d1a] bg-[#1f1d1a] text-white"
                          : "border-[#d8d3c9] bg-white text-[#4f4a43] hover:border-[#b8b1a5]",
                      )}
                    >
                      {value}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2.5 max-w-xs text-[11px] leading-relaxed text-[#7a756c]">
                Most creators land between 3 and 4. Pick what you can repeat on
                a normal week, not an ideal one.
              </p>
            </div>
            <div className="shrink-0 rounded-xl bg-[#f8f6f1] p-4 sm:w-[220px]">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
                This week · Mon–Sun
              </p>
              <p className="mt-1.5 text-3xl font-semibold tracking-[-0.04em]">
                0
                <span className="text-lg font-medium text-[#b3ada2]">
                  {" "}
                  / {settings.quota}
                </span>
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#6b665d]">
                pieces published so far. Changing the quota updates the target
                now.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 border-t border-[#e3dfd6] pt-7">
        <LedgerHeading
          number="04"
          kicker="Reminders & app"
          title="Stay gentle, not naggy."
          description="Sonder sends two push reminders for an active Commitment: one when you lock a Content Idea, and one about three hours before midnight if it is still unresolved."
          value={settings.reminders ? "Reminders on" : "Reminders off"}
        />
        <div className="mt-5 divide-y divide-[#ebe7df] overflow-hidden rounded-xl border border-[#dcd7cd] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className={ICON_TILE}>
                <Bell className="size-4" />
              </span>
              <div>
                <p className="text-xs font-semibold">Commitment reminders</p>
                <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-[#6b665d]">
                  Optional push notifications before the Deadline. Both cancel
                  as soon as the Commitment resolves.
                </p>
              </div>
            </div>
            <SettingSwitch
              checked={settings.reminders}
              onToggle={() =>
                setPendingChange({
                  kind: "reminders",
                  value: !settings.reminders,
                })
              }
              label="Commitment reminders"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#f8f6f1] p-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className={ICON_TILE}>
                <Smartphone className="size-4" />
              </span>
              <div>
                <p className="text-xs font-semibold">Install Sonder</p>
                <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-[#6b665d]">
                  {settings.installed
                    ? "Installed on this device — Today is one tap away."
                    : "Add it to your home screen for reminders and quicker access."}
                </p>
              </div>
            </div>
            {settings.installed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e0cf] bg-[#f1f5ee] px-2.5 py-1 text-[10px] font-medium text-[#4f6248]">
                <Check className="size-3" />
                Installed
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setPendingChange({ kind: "install" })}
                className={SECONDARY_BUTTON}
              >
                <Smartphone className="size-3.5" />
                Install app
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="mt-8 border-t border-[#e3dfd6] pt-7">
        <LedgerHeading
          number="05"
          kicker="Account"
          title="Signed in and portable."
          description="Your brief, Weekly Quota, and Content Journal belong to this Google account."
          value={
            <span role="img" aria-label="Google" className="flex items-center">
              <GoogleIcon className="size-3.5" />
            </span>
          }
        />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#dcd7cd] bg-white p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e7e1d6] text-sm font-semibold text-[#4f4a43]">
              M
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {SAMPLE_CREATOR.name}
              </p>
              <p className="flex items-center gap-1.5 truncate text-xs text-[#7a756c]">
                {SAMPLE_CREATOR.email}
                <span aria-hidden="true">·</span>
                <GoogleIcon className="size-3.5" />
                <span className="sr-only">Google</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingChange({ kind: "logout" })}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#f0d8ca] bg-[#fbf1eb] px-3.5 text-xs font-semibold text-[#a65030] transition-colors hover:bg-[#f7e6dc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
          >
            <LogOut className="size-3.5" />
            Log out
          </button>
        </div>
      </section>

      <p className="mt-8 border-t border-[#e3dfd6] pt-4 text-[11px] leading-relaxed text-[#8a857b]">
        Prototype only. Changes stay in memory for this session.
      </p>

      <Dialog
        open={pendingChange !== null}
        onOpenChange={(open) => {
          if (!open) setPendingChange(null);
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] gap-4 rounded-2xl border border-[#dcd7cd] bg-[#fbfaf7] p-5 text-[#1f1d1a] shadow-[0_24px_70px_-18px_rgba(31,29,26,0.45)] ring-0 sm:max-w-[430px]">
          {confirmation && (
            <>
              <DialogHeader className="gap-2 pr-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#c96b43]">
                  Confirm change
                </p>
                <DialogTitle className="text-xl font-semibold leading-tight tracking-[-0.025em] text-[#1f1d1a]">
                  {confirmation.title}
                </DialogTitle>
                <DialogDescription className="text-sm leading-relaxed text-[#6b665d]">
                  {confirmation.description}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="-mx-5 -mb-5 flex-col-reverse gap-2 rounded-b-2xl border-t border-[#ebe7df] bg-[#f8f6f1] p-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPendingChange(null)}
                  className={SECONDARY_BUTTON}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmChange}
                  className={
                    confirmation.tone === "danger"
                      ? DANGER_BUTTON
                      : PRIMARY_BUTTON
                  }
                >
                  {confirmation.confirmLabel}
                </button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LedgerHeading({
  number,
  kicker,
  title,
  description,
  value,
}: {
  number: string;
  kicker: string;
  title: string;
  description: string;
  value: ReactNode;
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
      <span className="shrink-0 rounded-full border border-[#dcd7cd] bg-white px-2.5 py-1 text-[10px] font-medium text-[#625d54]">
        {value}
      </span>
    </div>
  );
}

// Variant B - "Split index": a master-detail settings navigator. The left rail
// lists every section with its live value; the right pane edits one at a time.
function VariantB({ settings, onChange, onLogout }: SettingsVariantProps) {
  const [section, setSection] = useState<
    "directions" | "language" | "quota" | "reminders" | "account"
  >("directions");
  const [refreshPhase, setRefreshPhase] = useState<RefreshPhase>("idle");
  const writingLanguage = effectiveLanguage(settings.language);

  const sections = [
    {
      id: "directions" as const,
      label: "Content Directions",
      value: `${settings.directions.length} active`,
      icon: Compass,
      kicker: "01 · Intent",
      title: "The lanes every Deck is built from.",
      description:
        "Three to five Content Directions shape each day's ideas. Refresh proposes a new set from your pre-filled questions, and you keep or replace each one.",
    },
    {
      id: "language" as const,
      label: "Language",
      value: writingLanguage,
      icon: Globe,
      kicker: "02 · Voice",
      title: "Which language should Sonder write in?",
      description:
        "Applies to Content Directions, Content Ideas, replacements, and future Decks.",
    },
    {
      id: "quota" as const,
      label: "Weekly Quota",
      value: `${settings.quota} / week`,
      icon: Target,
      kicker: "03 · Cadence",
      title: "How many pieces each week?",
      description:
        "One to seven. Only Published entries count, and edits apply immediately to the current Monday–Sunday week.",
    },
    {
      id: "reminders" as const,
      label: "Reminders & app",
      value: settings.reminders ? "On" : "Off",
      icon: Bell,
      kicker: "04 · Nudges",
      title: "Reminders and app install.",
      description:
        "Two push reminders per Commitment, plus the option to keep Today one tap away.",
    },
    {
      id: "account" as const,
      label: "Account",
      value: "Google",
      icon: User,
      kicker: "05 · Account",
      title: "Signed in with Google.",
      description:
        "Your brief, Content Journal, and account belong to this Google account.",
    },
  ];

  const activeSection =
    sections.find((item) => item.id === section) ?? sections[0];

  return (
    <div className="grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
          Settings
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em]">
          Your Sonder setup.
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#6b665d]">
          Pick a section. Changes apply immediately.
        </p>

        <nav className="mt-5 space-y-1" aria-label="Settings sections">
          {sections.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30",
                  active
                    ? "bg-[#1f1d1a] text-white shadow-[0_2px_8px_rgba(31,29,26,0.12)]"
                    : "text-[#4f4a43] hover:bg-[#f0ece4]",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    active ? "text-[#f0a078]" : "text-[#8a857b]",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold">
                    {item.label}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-[10px]",
                      active ? "text-white/50" : "text-[#8a857b]",
                    )}
                  >
                    {item.value}
                  </span>
                </span>
                <ChevronRight
                  className={cn(
                    "size-3.5 shrink-0",
                    active ? "text-white/35" : "text-[#c9c3b8]",
                  )}
                />
              </button>
            );
          })}
        </nav>

        <div className="mt-5 rounded-xl border border-[#e1ddd4] bg-[#f8f6f1] p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
            Prototype
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#6b665d]">
            Settings stay in memory for this session. Nothing is sent to a
            server.
          </p>
        </div>
      </aside>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-[#dcd7cd] bg-white">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ebe7df] px-5 py-5">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#c96b43]">
              {activeSection.kicker}
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
              {activeSection.title}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#6b665d]">
              {activeSection.description}
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-[#dcd7cd] bg-[#f8f6f1] px-2.5 py-1 text-[10px] font-medium text-[#625d54]">
            {activeSection.value}
          </span>
        </header>

        <div className="p-5">
          {section === "directions" && (
            <div>
              <ol className="space-y-2.5">
                {settings.directions.map((direction, index) => (
                  <li
                    key={direction.id}
                    className="flex gap-3 rounded-xl border border-[#e1ddd4] bg-[#fbfaf7] px-4 py-3.5"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white font-mono text-[10px] text-[#c96b43] ring-1 ring-[#e1ddd4]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold tracking-[-0.01em]">
                        {direction.name}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#6b665d]">
                        {direction.description}
                      </p>
                    </div>
                    <span className="hidden shrink-0 self-start rounded-full bg-[#f1f5ee] px-2 py-0.5 text-[10px] font-medium text-[#4f6248] sm:inline">
                      Active
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#d8d3c9] bg-[#f8f6f1] px-4 py-3.5">
                <p className="max-w-xs text-[11px] leading-relaxed text-[#6b665d]">
                  Want a fresh angle? Refresh reopens your five onboarding
                  questions pre-filled.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setRefreshPhase((phase) =>
                      phase === "idle" ? "confirm" : "idle",
                    )
                  }
                  className={SECONDARY_BUTTON}
                >
                  <RefreshCw className="size-3.5" />
                  {refreshPhase === "idle"
                    ? "Refresh Content Directions"
                    : "Close"}
                </button>
              </div>

              {refreshPhase !== "idle" && (
                <div className="mt-3 rounded-xl border border-[#1f1d1a] bg-[#1f1d1a] p-4 text-[#fbfaf7]">
                  {refreshPhase === "confirm" ? (
                    <>
                      <div className="flex items-start gap-2.5">
                        <RefreshCw className="mt-0.5 size-4 shrink-0 text-[#f0a078]" />
                        <div>
                          <p className="text-xs font-semibold">
                            Refresh preview
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-white/55">
                            Your pre-filled questions open first, then a
                            proposed set of 3–5 Content Directions. Nothing
                            changes until you keep or replace each one.
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setRefreshPhase("opened")}
                          className="inline-flex h-8 items-center rounded-lg bg-white px-3 text-[11px] font-semibold text-[#1f1d1a] transition-colors hover:bg-[#f0ece4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                        >
                          Open pre-filled questions
                        </button>
                        <button
                          type="button"
                          onClick={() => setRefreshPhase("idle")}
                          className="inline-flex h-8 items-center rounded-lg px-3 text-[11px] font-medium text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                        >
                          Not now
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[11px] leading-relaxed text-white/65">
                        Prototype stub — the Content Direction Refresh flow
                        would open here.
                      </p>
                      <button
                        type="button"
                        onClick={() => setRefreshPhase("idle")}
                        className="inline-flex h-8 items-center rounded-lg px-3 text-[11px] font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {section === "language" && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => onChange({ language: "match" })}
                aria-pressed={settings.language === "match"}
                className={cn(
                  "flex w-full items-start justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35",
                  settings.language === "match"
                    ? "border-[#1f1d1a] bg-[#1f1d1a] text-white"
                    : "border-[#e1ddd4] bg-[#fbfaf7] hover:border-[#c9c3b8]",
                )}
              >
                <span>
                  <span className="block text-xs font-semibold">
                    Match my answers
                  </span>
                  <span
                    className={cn(
                      "mt-1 block text-[11px] leading-relaxed",
                      settings.language === "match"
                        ? "text-white/55"
                        : "text-[#6b665d]",
                    )}
                  >
                    Use the dominant language of your onboarding answers —
                    currently {effectiveLanguage("match")}.
                  </span>
                </span>
                <span
                  className={cn(
                    "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                    settings.language === "match"
                      ? "border-white bg-white text-[#1f1d1a]"
                      : "border-[#c9c3b8]",
                  )}
                >
                  {settings.language === "match" && (
                    <Check className="size-3" />
                  )}
                </span>
              </button>

              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
                  Or choose a language
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {LANGUAGES.map((language) => {
                    const selected = settings.language === language;
                    return (
                      <button
                        key={language}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChange({ language })}
                        className={cn(
                          "flex h-10 items-center justify-between gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35",
                          selected
                            ? "border-[#c96b43] bg-[#fbf1eb] text-[#8a4024]"
                            : "border-[#d8d3c9] bg-white text-[#4f4a43] hover:border-[#b8b1a5]",
                        )}
                      >
                        {language}
                        {selected && <Check className="size-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-[#7a756c]">
                Writing in{" "}
                <span className="font-semibold text-[#1f1d1a]">
                  {writingLanguage}
                </span>
                .{" "}
                {settings.language === "match"
                  ? "Matched from the dominant language of your answers."
                  : "Explicit override; your answers can stay in any language."}
              </p>
            </div>
          )}

          {section === "quota" && (
            <div>
              <div className="rounded-2xl border border-[#e1ddd4] bg-[#f8f6f1] px-5 py-6">
                <div className="flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ quota: Math.max(1, settings.quota - 1) })
                    }
                    disabled={settings.quota <= 1}
                    aria-label="Decrease Weekly Quota"
                    className="grid size-11 place-items-center rounded-full border border-[#d8d3c9] bg-white text-[#4f4a43] transition-colors hover:border-[#b8b1a5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Minus className="size-4" />
                  </button>
                  <div className="text-center">
                    <p className="text-5xl font-semibold leading-none tracking-[-0.05em]">
                      {settings.quota}
                    </p>
                    <p className="mt-2 text-xs font-medium text-[#6b665d]">
                      {settings.quota === 1 ? "piece" : "pieces"} per week
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ quota: Math.min(7, settings.quota + 1) })
                    }
                    disabled={settings.quota >= 7}
                    aria-label="Increase Weekly Quota"
                    className="grid size-11 place-items-center rounded-full border border-[#d8d3c9] bg-white text-[#4f4a43] transition-colors hover:border-[#b8b1a5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
                <div className="mt-5 flex justify-center gap-1">
                  {QUOTA_OPTIONS.map((value) => {
                    const selected = settings.quota === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-label={`${value} ${value === 1 ? "piece" : "pieces"} per week`}
                        aria-pressed={selected}
                        onClick={() => onChange({ quota: value })}
                        className="group grid h-5 w-5 place-items-center focus-visible:outline-none"
                      >
                        <span
                          className={cn(
                            "h-1.5 rounded-full transition-all",
                            selected
                              ? "w-4 bg-[#c96b43]"
                              : "w-1.5 bg-[#c9c3b8] group-hover:bg-[#a39d92]",
                          )}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d6e0cf] bg-[#f1f5ee] px-4 py-3 text-[11px] text-[#4f6248]">
                <span className="font-medium">This week · Monday to Sunday</span>
                <span>
                  0 of {settings.quota} published · target updates immediately
                </span>
              </div>
            </div>
          )}

          {section === "reminders" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#e1ddd4] bg-[#fbfaf7] p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">
                      Commitment reminders
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#6b665d]">
                      One when a Commitment starts, and one about three hours
                      before midnight if it is still unresolved.
                    </p>
                  </div>
                  <SettingSwitch
                    checked={settings.reminders}
                    onToggle={() =>
                      onChange({ reminders: !settings.reminders })
                    }
                    label="Commitment reminders"
                  />
                </div>
                <div className="mt-4 grid gap-2 border-t border-[#e7e2d9] pt-3 sm:grid-cols-2">
                  {["Lock reminder", "3 hours before Deadline"].map((item) => (
                    <div
                      key={item}
                      className="flex items-center gap-2 text-[11px] text-[#625d54]"
                    >
                      <span
                        className={cn(
                          "grid size-4 place-items-center rounded-full",
                          settings.reminders
                            ? "bg-[#e5efe0] text-[#4f6248]"
                            : "bg-[#eeeae2] text-[#9a9488]",
                        )}
                      >
                        {settings.reminders ? (
                          <Check className="size-2.5" />
                        ) : (
                          <Minus className="size-2.5" />
                        )}
                      </span>
                      {item}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e1ddd4] bg-white p-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className={ICON_TILE}>
                    <Smartphone className="size-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold">
                      Sonder on your home screen
                    </p>
                    <p className="mt-0.5 max-w-sm text-[11px] leading-relaxed text-[#6b665d]">
                      {settings.installed
                        ? "Installed on this device. Reminders can reach you even when the browser is closed."
                        : "Install to unlock push reminders where the platform requires it."}
                    </p>
                  </div>
                </div>
                {settings.installed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e0cf] bg-[#f1f5ee] px-2.5 py-1 text-[10px] font-medium text-[#4f6248]">
                    <Check className="size-3" />
                    Installed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onChange({ installed: true })}
                    className={SECONDARY_BUTTON}
                  >
                    <Smartphone className="size-3.5" />
                    Install app
                  </button>
                )}
              </div>
            </div>
          )}

          {section === "account" && (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="flex min-w-0 items-center gap-3.5 rounded-xl border border-[#e1ddd4] bg-[#fbfaf7] p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e7e1d6] text-sm font-semibold text-[#4f4a43]">
                  M
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {SAMPLE_CREATOR.name}
                  </p>
                  <p className="truncate text-xs text-[#7a756c]">
                    {SAMPLE_CREATOR.email}
                  </p>
                  <span className="mt-1.5 inline-flex rounded-full border border-[#dcd7cd] bg-white px-2 py-0.5 text-[10px] font-medium text-[#625d54]">
                    Google account
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#f0d8ca] bg-[#fbf1eb] px-3.5 text-xs font-semibold text-[#a65030] transition-colors hover:bg-[#f7e6dc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
              >
                <LogOut className="size-3.5" />
                Log out
              </button>
            </div>
          )}

        </div>
      </section>
    </div>
  );
}

// Variant C - "Brief mirror": a dark live preview of the Creator Brief sits on
// one side while dense control rows on the other edit it in place.
function VariantC({ settings, onChange, onLogout }: SettingsVariantProps) {
  const [refreshPhase, setRefreshPhase] = useState<RefreshPhase>("idle");
  const writingLanguage = effectiveLanguage(settings.language);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] xl:items-start">
      <aside className="xl:sticky xl:top-20">
        <section className="overflow-hidden rounded-2xl bg-[#1f1d1a] text-[#fbfaf7] shadow-[0_18px_40px_-24px_rgba(31,29,26,0.6)]">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#f0a078]">
                Live brief
              </p>
              <h1 className="mt-1.5 text-xl font-semibold tracking-[-0.025em]">
                How Sonder sees you.
              </h1>
            </div>
            <span className="mt-0.5 shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-medium text-white/55">
              Live preview
            </span>
          </div>

          <div className="p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white">
                M
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {SAMPLE_CREATOR.name}
                </p>
                <p className="truncate text-[11px] text-white/45">
                  {SAMPLE_CREATOR.email}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/[0.06] p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
                  Language
                </p>
                <p className="mt-1.5 truncate text-lg font-semibold tracking-[-0.02em]">
                  {writingLanguage}
                </p>
                <p className="mt-0.5 text-[10px] text-white/40">
                  {settings.language === "match" ? "Matched" : "Chosen"}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.06] p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
                  Weekly Quota
                </p>
                <p className="mt-1.5 text-2xl font-semibold leading-none tracking-[-0.04em]">
                  {settings.quota}
                  <span className="ml-1 text-xs font-medium text-white/45">
                    / week
                  </span>
                </p>
                <p className="mt-1.5 text-[10px] text-white/40">
                  0 published this week
                </p>
              </div>
            </div>

            <div className="mt-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
                Content Directions · {settings.directions.length}
              </p>
              <div className="mt-2 space-y-2">
                {settings.directions.map((direction, index) => (
                  <div
                    key={direction.id}
                    className="flex gap-2.5 rounded-lg bg-white/[0.045] px-3 py-2.5"
                  >
                    <span className="pt-0.5 font-mono text-[10px] text-[#f0a078]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">
                        {direction.name}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-white/45">
                        {direction.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-white/55">
              <span className="flex items-center gap-2">
                <Bell className="size-3.5" />
                Reminders {settings.reminders ? "on" : "off"}
              </span>
              <span className="flex items-center gap-2">
                <Smartphone className="size-3.5" />
                {settings.installed ? "Installed" : "Not installed"}
              </span>
            </div>
          </div>
        </section>
        <p className="mt-2.5 px-1 text-[11px] leading-relaxed text-[#8a857b]">
          This brief is what Today, replacements, and every future Deck read
          from.
        </p>
      </aside>

      <div className="min-w-0">
        <header>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8a857b]">
            Settings
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em]">
            Change what shapes the Deck.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#6b665d]">
            Edit on the right and watch the brief respond on the left.
          </p>
        </header>

        <div className="mt-5 overflow-hidden rounded-2xl border border-[#dcd7cd] bg-white">
          <div className="border-b border-[#ebe7df] p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className={ICON_TILE}>
                  <Globe className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Language</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#7a756c]">
                    Directions, ideas, replacements, and future Decks.
                  </p>
                </div>
              </div>
              <span className="relative block shrink-0 sm:w-[220px]">
                <select
                  value={settings.language}
                  onChange={(event) =>
                    onChange({ language: event.target.value })
                  }
                  className="h-9 w-full appearance-none rounded-lg border border-[#d8d3c9] bg-[#fbfaf7] pl-3 pr-8 text-xs font-medium text-[#1f1d1a] outline-none transition-colors focus:border-[#c96b43] focus:ring-4 focus:ring-[#c96b43]/10"
                >
                  <option value="match">Match my answers</option>
                  {LANGUAGES.map((language) => (
                    <option key={language} value={language}>
                      {language}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-[#8a857b]" />
              </span>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#7a756c] sm:pl-12">
              Writing in{" "}
              <span className="font-semibold text-[#1f1d1a]">
                {writingLanguage}
              </span>
              .{" "}
              {settings.language === "match"
                ? "Matched from the dominant language of your answers."
                : "Explicit override; your answers can stay in any language."}
            </p>
          </div>

          <div className="border-b border-[#ebe7df] p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className={ICON_TILE}>
                <Target className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Weekly Quota</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#7a756c]">
                      Applies to the current Monday–Sunday week.
                    </p>
                  </div>
                  <p className="text-sm font-semibold">
                    {settings.quota}{" "}
                    <span className="text-[11px] font-medium text-[#7a756c]">
                      {settings.quota === 1 ? "piece" : "pieces"} / week
                    </span>
                  </p>
                </div>
                <input
                  type="range"
                  min={1}
                  max={7}
                  step={1}
                  value={settings.quota}
                  onChange={(event) =>
                    onChange({ quota: Number(event.target.value) })
                  }
                  aria-label="Weekly Quota"
                  className="mt-3 h-1.5 w-full cursor-pointer accent-[#c96b43]"
                />
                <div className="mt-1 flex justify-between">
                  {QUOTA_OPTIONS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={`${value} ${value === 1 ? "piece" : "pieces"} per week`}
                      aria-pressed={settings.quota === value}
                      onClick={() => onChange({ quota: value })}
                      className={cn(
                        "grid h-5 w-5 place-items-center rounded-full font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/35",
                        settings.quota === value
                          ? "bg-[#1f1d1a] font-semibold text-white"
                          : "text-[#8a857b] hover:bg-[#f0ece4]",
                      )}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="border-b border-[#ebe7df] p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className={ICON_TILE}>
                <Compass className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Content Directions</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#7a756c]">
                      {settings.directions.length} active. Refresh reopens your
                      pre-filled questions and proposes a new set.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRefreshPhase((phase) =>
                        phase === "idle" ? "confirm" : "idle",
                      )
                    }
                    className={SECONDARY_BUTTON}
                  >
                    <RefreshCw className="size-3.5" />
                    {refreshPhase === "idle" ? "Refresh" : "Close"}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {settings.directions.map((direction) => (
                    <span
                      key={direction.id}
                      className="rounded-full border border-[#e1ddd4] bg-[#fbfaf7] px-2.5 py-1 text-[11px] font-medium text-[#4f4a43]"
                    >
                      {direction.name}
                    </span>
                  ))}
                </div>

                {refreshPhase !== "idle" && (
                  <div className="mt-3 rounded-xl border border-[#f0d8ca] bg-[#fbf1eb] p-4">
                    {refreshPhase === "confirm" ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <RefreshCw className="mt-0.5 size-4 shrink-0 text-[#a65030]" />
                          <div>
                            <p className="text-xs font-semibold text-[#7d3b22]">
                              Refresh Content Directions?
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-[#8d5a47]">
                              Your five questions reopen pre-filled, then
                              Sonder proposes a new set to keep or replace one
                              by one.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRefreshPhase("opened")}
                          className={PRIMARY_BUTTON}
                        >
                          Start refresh
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[11px] font-medium leading-relaxed text-[#7d3b22]">
                          Prototype stub — the pre-filled questions and proposed
                          directions would open here.
                        </p>
                        <button
                          type="button"
                          onClick={() => setRefreshPhase("idle")}
                          className={GHOST_BUTTON}
                        >
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-b border-[#ebe7df] p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className={ICON_TILE}>
                <Bell className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">
                      Commitment reminders
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#7a756c]">
                      Push when a Commitment starts and three hours before
                      midnight if it is still open.
                    </p>
                  </div>
                  <SettingSwitch
                    checked={settings.reminders}
                    onToggle={() =>
                      onChange({ reminders: !settings.reminders })
                    }
                    label="Commitment reminders"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] leading-relaxed text-[#7a756c]">
                    {settings.installed
                      ? "Sonder is installed on this device."
                      : "Install Sonder to let reminders reach this device."}
                  </p>
                  {settings.installed ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e0cf] bg-[#f1f5ee] px-2.5 py-1 text-[10px] font-medium text-[#4f6248]">
                      <Check className="size-3" />
                      Installed
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onChange({ installed: true })}
                      className={SECONDARY_BUTTON}
                    >
                      <Smartphone className="size-3.5" />
                      Install app
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className={ICON_TILE}>
                <User className="size-4" />
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {SAMPLE_CREATOR.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#7a756c]">
                    {SAMPLE_CREATOR.email} · Signed in with Google
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#f0d8ca] bg-[#fbf1eb] px-3.5 text-xs font-semibold text-[#a65030] transition-colors hover:bg-[#f7e6dc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96b43]/30"
                >
                  <LogOut className="size-3.5" />
                  Log out
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
