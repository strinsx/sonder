import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Clock3,
  Lock,
  SkipForward,
  type LucideIcon,
} from "lucide-react";

import { JournalActivityChart } from "@/components/sonder/charts/journal-activity-chart";
import { JournalTimezoneSync } from "@/components/sonder/journal-timezone-sync";
import type {
  Journal,
  JournalRejection,
  JournalRow,
} from "@/lib/sonder/service";
import { formatLocalDate } from "@/lib/sonder/time";
import type { IdeaSnapshot } from "@/lib/sonder/types";

const INK = "#2f2924";
const CREAM = "#f6eedf";
const TERRACOTTA = "#b85c38";

function formatDayHeading(localDay: string): string {
  return formatLocalDate(localDay, "en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTimestamp(iso: string, timezone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

type OutcomePalette = {
  label: string;
  description: string;
  icon: LucideIcon;
  className: string;
};

function outcomeDisplay(
  row: JournalRow,
  isToday: boolean,
): OutcomePalette {
  switch (row.outcome) {
    case "published":
      return {
        label: "Published",
        description: "Counts toward your Weekly Quota.",
        icon: CheckCircle2,
        className:
          "border-[#3f6b52]/30 bg-[#3f6b52]/12 text-[#2f5d44]",
      };
    case "skipped":
      return {
        label: "Skipped",
        description: "Intentionally closed for the day without publishing.",
        icon: SkipForward,
        className:
          "border-[#b85c38]/30 bg-[#b85c38]/12 text-[#914426]",
      };
    case "missed":
      return {
        label: "Missed",
        description: "Closed without a Published or Skipped outcome.",
        icon: CircleDashed,
        className:
          "border-[#6b5b4c]/25 bg-[#6b5b4c]/10 text-[#5d4c3d]",
      };
    default:
      return {
        label: "Pending",
        description: isToday
          ? "Today is still open until local midnight."
          : "This Local Day is still open.",
        icon: Clock3,
        className:
          "border-[#c9b79e] bg-[#e8dcc8]/65 text-[#5d4c3d]",
      };
  }
}

function SnapshotField({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  return (
    <div className="min-w-0">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
        {label}
      </p>
      <p
        data-testid={testId}
        className="mt-1 break-words text-sm leading-relaxed text-[#2f2924]"
      >
        {value}
      </p>
    </div>
  );
}

function IdeaSnapshotCard({
  idea,
  directionName,
  directionId,
}: {
  idea: IdeaSnapshot;
  directionName: string;
  directionId: string;
}) {
  return (
    <div
      data-testid="journal-idea-snapshot"
      data-direction-id={directionId}
      className="min-w-0 rounded-xl border border-[#d9c7ae] bg-[#fbf6ec] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
          Locked Content Idea
        </span>
        <span
          data-testid="journal-direction"
          className="inline-flex max-w-full items-center truncate rounded-full border border-[#b85c38]/25 bg-[#b85c38]/10 px-2.5 py-1 text-[11px] font-medium text-[#914426]"
        >
          {directionName || idea.directionName}
        </span>
        <span
          data-testid="journal-idea-direction"
          className="inline-flex max-w-full items-center truncate rounded-full border border-[#d9c7ae] bg-[#f6eedf] px-2.5 py-1 text-[11px] font-medium text-[#5d4c3d]"
        >
          {idea.directionName}
        </span>
      </div>

      <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
        Hook
      </p>
      <h4
        data-testid="journal-hook"
        className="mt-1 font-serif text-xl font-semibold leading-snug tracking-tight text-[#2f2924] sm:text-2xl"
      >
        {idea.hook}
      </h4>

      <div className="mt-4 grid gap-4 border-t border-[#e3d4bf] pt-4 sm:grid-cols-2">
        <SnapshotField
          label="Angle"
          value={idea.angle}
          testId="journal-angle"
        />
        <div className="grid grid-cols-2 gap-3 content-start">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
              Format
            </p>
            <p
              data-testid="journal-format"
              className="mt-1 inline-flex max-w-full items-center rounded-lg border border-[#d9c7ae] bg-[#f6eedf] px-2.5 py-1 text-[11px] font-medium text-[#2f2924]"
            >
              {idea.format}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
              Platform
            </p>
            <p
              data-testid="journal-platform"
              className="mt-1 inline-flex max-w-full items-center rounded-lg border border-[#d9c7ae] bg-[#f6eedf] px-2.5 py-1 text-[11px] font-medium text-[#5d4c3d]"
            >
              {idea.platform}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptySnapshot({ row }: { row: JournalRow }) {
  const message =
    row.outcome === "skipped"
      ? "No Content Idea was locked before this day was Skipped."
      : row.outcome === "missed"
        ? "No Content Idea was locked before this day closed Missed."
        : "No Content Idea is locked yet today. It will appear here if you Lock one before local midnight.";

  return (
    <div
      data-testid="journal-no-idea-snapshot"
      className="flex items-start gap-3 rounded-xl border border-dashed border-[#c9b79e] bg-[#fbf6ec]/70 px-4 py-4"
    >
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-[#d9c7ae] bg-[#f6eedf] text-[#7a6858]">
        <CircleDashed aria-hidden="true" className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#2f2924]">
          No locked idea snapshot
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#6b5b4c]">
          {message}
        </p>
      </div>
    </div>
  );
}

function TimestampItem({
  label,
  iso,
  timezone,
  testId,
}: {
  label: string;
  iso: string;
  timezone: string;
  testId: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
        {label}
      </dt>
      <dd className="mt-0.5 break-words text-xs leading-relaxed text-[#3d342c]">
        <time data-testid={testId} dateTime={iso}>
          {formatTimestamp(iso, timezone)}
        </time>
      </dd>
    </div>
  );
}

function Timestamps({
  row,
  timezone,
}: {
  row: JournalRow;
  timezone: string;
}) {
  const commitment = row.commitment;
  const resolvedTimestamp = row.resolvedAt ?? row.outcomeAt;
  const showOutcomeSeparately =
    row.outcomeAt !== null && row.outcomeAt !== resolvedTimestamp;

  if (
    !commitment &&
    !resolvedTimestamp &&
    !showOutcomeSeparately
  ) {
    return null;
  }

  return (
    <dl
      data-testid="journal-timestamps"
      className="mt-4 grid gap-3 border-t border-[#e3d4bf] pt-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {commitment ? (
        <>
          <TimestampItem
            label="Locked"
            iso={commitment.lockedAt}
            timezone={timezone}
            testId="journal-locked-at"
          />
          <TimestampItem
            label="Deadline"
            iso={commitment.deadlineAt}
            timezone={timezone}
            testId="journal-deadline-at"
          />
        </>
      ) : null}
      {showOutcomeSeparately && row.outcomeAt ? (
        <TimestampItem
          label="Outcome recorded"
          iso={row.outcomeAt}
          timezone={timezone}
          testId="journal-outcome-at"
        />
      ) : null}
      {resolvedTimestamp ? (
        <TimestampItem
          label="Resolved"
          iso={resolvedTimestamp}
          timezone={timezone}
          testId="journal-resolved-at"
        />
      ) : null}
    </dl>
  );
}

function CompactSnapshot({
  label,
  idea,
  directionName,
  directionId,
  testIdPrefix,
}: {
  label: string;
  idea: IdeaSnapshot;
  directionName: string;
  directionId: string;
  testIdPrefix: string;
}) {
  return (
    <div
      data-testid={`${testIdPrefix}-idea`}
      data-direction-id={directionId}
      className="min-w-0"
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
        {label}
      </p>
      <p
        data-testid={`${testIdPrefix}-direction`}
        className="mt-1.5 inline-flex max-w-full items-center truncate rounded-full border border-[#b85c38]/20 bg-[#f6eedf] px-2.5 py-0.5 text-[11px] font-medium text-[#914426]"
      >
        {directionName || idea.directionName}
      </p>
      <p
        data-testid={`${testIdPrefix}-hook`}
        className="mt-2 break-words font-serif text-sm font-semibold leading-snug text-[#2f2924]"
      >
        {idea.hook}
      </p>
      <p
        data-testid={`${testIdPrefix}-angle`}
        className="mt-1 break-words text-xs leading-relaxed text-[#6b5b4c]"
      >
        {idea.angle}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span
          data-testid={`${testIdPrefix}-format`}
          className="inline-flex items-center rounded-md border border-[#d9c7ae] bg-[#fbf6ec] px-2 py-0.5 text-[10px] font-medium text-[#2f2924]"
        >
          {idea.format}
        </span>
        <span
          data-testid={`${testIdPrefix}-platform`}
          className="inline-flex items-center rounded-md border border-[#d9c7ae] bg-[#fbf6ec] px-2 py-0.5 text-[10px] font-medium text-[#5d4c3d]"
        >
          {idea.platform}
        </span>
      </div>
    </div>
  );
}

function RejectionEventCard({
  rejection,
  index,
  total,
  timezone,
}: {
  rejection: JournalRejection;
  index: number;
  total: number;
  timezone: string;
}) {
  return (
    <li
      data-testid="journal-rejection"
      data-created-at={rejection.createdAt}
      className="rounded-xl border border-[#d9c7ae] bg-[#fbf6ec] p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
          <CircleDashed aria-hidden="true" className="size-3.5" />
          Rejected idea {index + 1} of {total}
        </span>
        <time
          data-testid="journal-rejection-created-at"
          dateTime={rejection.createdAt}
          className="text-[11px] text-[#6b5b4c]"
        >
          {formatTimestamp(rejection.createdAt, timezone)}
        </time>
      </div>

      <div className="mt-3 grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <CompactSnapshot
          label="Rejected"
          idea={rejection.rejectedIdeaSnapshot}
          directionName={
            rejection.rejectedIdeaSnapshot.directionName ||
            rejection.rejectedDirection.name
          }
          directionId={rejection.rejectedDirection.id}
          testIdPrefix="journal-rejected"
        />
        <span
          aria-hidden="true"
          className="hidden pt-9 text-[#b85c38] sm:block"
        >
          <ArrowRight className="size-4" />
        </span>
        <span className="sr-only">Replaced with</span>
        <CompactSnapshot
          label="Replacement"
          idea={rejection.replacementIdeaSnapshot}
          directionName={
            rejection.replacementDirection.name ||
            rejection.replacementIdeaSnapshot.directionName
          }
          directionId={rejection.replacementDirection.id}
          testIdPrefix="journal-replacement"
        />
      </div>
    </li>
  );
}

function JournalRowCard({
  row,
  today,
  timezone,
}: {
  row: JournalRow;
  today: string;
  timezone: string;
}) {
  const isToday = row.localDay === today;
  const outcome = outcomeDisplay(row, isToday);
  const OutcomeIcon = outcome.icon;
  const commitment = row.commitment;
  const idea = commitment?.ideaSnapshot ?? null;
  const directionName =
    commitment?.directionSnapshot.name ||
    idea?.directionName ||
    "";
  const directionId =
    commitment?.directionSnapshot.id || commitment?.directionId || "";

  return (
    <li
      data-testid="journal-row"
      data-local-day={row.localDay}
      data-outcome={row.outcome ?? "pending"}
      data-today={isToday ? "true" : "false"}
      data-outcome-at={row.outcomeAt ?? ""}
      data-resolved-at={row.resolvedAt ?? ""}
      className="relative bg-[#fbf6ec]/55 px-4 py-5 sm:px-6 sm:py-6"
    >
      <article aria-labelledby={`journal-day-${row.localDay}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border border-[#d9c7ae] bg-[#f6eedf] text-[#b85c38]">
              <CalendarDays aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7a6858]">
                {isToday ? "Today · Local Day" : "Local Day"}
              </p>
              <h3
                id={`journal-day-${row.localDay}`}
                data-testid="journal-row-date"
                className="mt-0.5 font-serif text-lg font-semibold leading-snug tracking-tight text-[#2f2924] sm:text-xl"
              >
                <time dateTime={row.localDay}>
                  {formatDayHeading(row.localDay)}
                </time>
              </h3>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
            <span
              data-testid="journal-outcome"
              data-outcome={row.outcome ?? "pending"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${outcome.className}`}
            >
              <OutcomeIcon aria-hidden="true" className="size-3.5" />
              {outcome.label}
            </span>
            <p className="max-w-[15rem] text-left text-[11px] leading-relaxed text-[#6b5b4c] sm:text-right">
              {outcome.description}
            </p>
          </div>
        </div>

        <div className="mt-4 sm:ml-12">
          {commitment && idea ? (
            <IdeaSnapshotCard
              idea={idea}
              directionName={directionName}
              directionId={directionId}
            />
          ) : (
            <EmptySnapshot row={row} />
          )}

          {commitment?.publishNoteOrLink ? (
            <div
              data-testid="journal-publish-note"
              className="mt-4 rounded-xl border border-[#b85c38]/25 bg-[#b85c38]/8 px-4 py-3"
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
                Published link or note
              </p>
              <p className="mt-1 break-words text-sm leading-relaxed text-[#2f2924]">
                {commitment.publishNoteOrLink}
              </p>
            </div>
          ) : null}

          <Timestamps row={row} timezone={timezone} />

          {row.rejections.length > 0 ? (
            <section
              data-testid="journal-rejections"
              aria-label={`Rejected idea events for ${row.localDay}`}
              className="mt-5 border-l-2 border-[#b85c38]/45 pl-3 sm:ml-3 sm:pl-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
                  <CircleDashed aria-hidden="true" className="size-3.5" />
                  Rejection events
                </p>
                <span
                  data-testid="journal-rejection-count"
                  className="rounded-full border border-[#d9c7ae] bg-[#f6eedf] px-2.5 py-0.5 text-[10px] font-semibold text-[#5d4c3d]"
                >
                  {row.rejections.length}{" "}
                  {row.rejections.length === 1 ? "rejection" : "rejections"}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#6b5b4c]">
                Rejections swapped the locked Content Idea. They are events on
                this day and never change its {outcome.label} outcome.
              </p>
              <ol className="mt-3 space-y-3">
                {row.rejections.map((rejection, index) => (
                  <RejectionEventCard
                    key={rejection.id}
                    rejection={rejection}
                    index={index}
                    total={row.rejections.length}
                    timezone={timezone}
                  />
                ))}
              </ol>
            </section>
          ) : null}
        </div>
      </article>
    </li>
  );
}

export function JournalLedger({ journal }: { journal: Journal }) {
  const counts = journal.rows.reduce(
    (total, row) => {
      if (row.outcome === "published") total.published += 1;
      else if (row.outcome === "skipped") total.skipped += 1;
      else if (row.outcome === "missed") total.missed += 1;
      else total.pending += 1;
      return total;
    },
    { published: 0, skipped: 0, missed: 0, pending: 0 },
  );

  return (
    <section
      data-testid="journal-ledger"
      className="mt-8 overflow-hidden rounded-2xl border border-[#d9c7ae] text-[#2f2924] shadow-[0_24px_60px_-45px_rgba(67,48,32,0.55)]"
      style={{ backgroundColor: CREAM }}
    >
      <JournalTimezoneSync initialTimezone={journal.timezone} />

      <header className="border-b border-[#d9c7ae] px-5 py-5 sm:px-7 sm:py-6" style={{ backgroundColor: INK }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.18em]"
              style={{ color: "#d9a17c" }}
            >
              Content Journal · Ledger
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold leading-tight tracking-tight text-[#f8f0e2] sm:text-3xl">
              Day by day, recorded in local time.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#e6d8c2]">
              One row per Local Day since onboarding, newest first. Content
              Direction names are snapshots captured when you locked each
              Content Idea, so later edits never rewrite the past.
            </p>
          </div>
          <div className="rounded-xl border border-[#f8f0e2]/20 bg-[#f8f0e2]/5 px-3.5 py-3 text-xs text-[#f8f0e2]">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#d9a17c]">
              Local timezone
            </p>
            <p data-testid="journal-timezone" className="mt-1 font-medium">
              {journal.timezone}
            </p>
            <p className="mt-1.5 text-[11px] text-[#e6d8c2]">
              Today: <span data-testid="journal-today">{journal.today}</span>
            </p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ["Published", counts.published, "journal-count-published", "#d9a17c"],
              ["Skipped", counts.skipped, "journal-count-skipped", "#e6d8c2"],
              ["Missed", counts.missed, "journal-count-missed", "#e6d8c2"],
              ["Pending today", counts.pending, "journal-count-pending", "#e6d8c2"],
            ] as const
          ).map(([label, value, testId, valueColor]) => (
            <div
              key={testId}
              className="rounded-xl border border-[#f8f0e2]/15 bg-[#f8f0e2]/5 px-3.5 py-2.5"
            >
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#d9c7ae]">
                {label}
              </dt>
              <dd
                data-testid={testId}
                className="mt-0.5 font-serif text-2xl font-semibold"
                style={{ color: valueColor }}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      {journal.activity.length > 0 ? (
        <section
          aria-labelledby="journal-activity-heading"
          data-testid="journal-activity-section"
          className="border-b border-[#d9c7ae] bg-[#fbf6ec]/70 px-5 py-5 sm:px-7 sm:py-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
                <CalendarDays aria-hidden="true" className="size-3.5" />
                Activity over time
              </p>
              <h3
                id="journal-activity-heading"
                className="mt-1 font-serif text-xl font-semibold tracking-tight text-[#2f2924]"
              >
                Published, Skipped, and Missed.
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#5d4c3d]">
                One point per Local Day recorded in your Journal, oldest first.
                Pending days stay zero until you Publish or Skip, or until local
                midnight closes the day as Missed.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-[#d9c7ae] bg-[#fbf6ec] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6b5b4c]">
              {journal.activity.length}{" "}
              {journal.activity.length === 1 ? "Local Day" : "Local Days"}
            </span>
          </div>

          <div className="mt-4 rounded-2xl border border-[#d9c7ae] bg-[#fbf6ec] p-4 sm:p-5">
            <JournalActivityChart activity={journal.activity} />
          </div>
        </section>
      ) : null}

      {journal.rows.length === 0 ? (
        <div
          data-testid="journal-empty"
          className="flex flex-col items-center px-6 py-14 text-center"
        >
          <span className="grid size-12 place-items-center rounded-xl border border-[#d9c7ae] bg-[#fbf6ec] text-[#b85c38]">
            <BookOpen aria-hidden="true" className="size-5" />
          </span>
          <h3 className="mt-4 font-serif text-xl font-semibold text-[#2f2924]">
            No eligible Local Days yet.
          </h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[#5d4c3d]">
            Journal rows begin with the Local Day onboarding is completed.
            Days before onboarding never appear here.
          </p>
        </div>
      ) : (
        <ol
          data-testid="journal-rows"
          className="divide-y divide-[#d9c7ae]"
        >
          {journal.rows.map((row) => (
            <JournalRowCard
              key={row.localDay}
              row={row}
              today={journal.today}
              timezone={journal.timezone}
            />
          ))}
        </ol>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9c7ae] bg-[#f1e5d2] px-5 py-3 text-[11px] text-[#6b5b4c] sm:px-7">
        <span className="inline-flex items-center gap-1.5">
          <Lock aria-hidden="true" className="size-3.5" style={{ color: TERRACOTTA }} />
          Locked snapshots and outcomes are final once a Local Day closes.
        </span>
        <span className="font-mono uppercase tracking-[0.14em] text-[#7a6858]">
          Newest first
        </span>
      </footer>
    </section>
  );
}
