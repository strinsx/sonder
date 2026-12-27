import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Layers,
  Target,
} from "lucide-react";

import { CHART_ASPECT_RATIOS } from "@/components/sonder/charts/chart-theme";
import { DirectionPublishedChart } from "@/components/sonder/charts/direction-published-chart";
import { PastWeeksChart } from "@/components/sonder/charts/past-weeks-chart";
import { WeeklyQuotaChart } from "@/components/sonder/charts/weekly-quota-chart";
import { JournalTimezoneSync } from "@/components/sonder/journal-timezone-sync";
import type {
  AnalyticsCurrentWeek,
  AnalyticsData,
  AnalyticsPastWeek,
} from "@/lib/sonder/service";
import { formatLocalDate } from "@/lib/sonder/time";

const INK = "#2f2924";
const CREAM = "#f6eedf";
const TERRACOTTA = "#b85c38";

function formatWeekRange(startDay: string, endDay: string): string {
  const start = formatLocalDate(startDay, "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const end = formatLocalDate(endDay, "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${start} – ${end}`;
}

function formatPastWeekRange(startDay: string, endDay: string): string {
  const start = formatLocalDate(startDay, "en-US", {
    month: "short",
    day: "numeric",
  });
  const end = formatLocalDate(endDay, "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${start} – ${end}`;
}

function piecesLabel(value: number): string {
  return `${value} ${value === 1 ? "piece" : "pieces"}`;
}

function comparisonCopy(current: AnalyticsCurrentWeek): {
  label: string;
  headline: string;
  detail: string;
} {
  if (current.weeklyQuota === null || current.remaining === null) {
    return {
      label: "No Weekly Quota",
      headline: "Set a Weekly Quota",
      detail:
        "Choose how many pieces you want to publish each week in Settings to compare this week.",
    };
  }
  if (current.comparison === "below") {
    return {
      label: "Below Weekly Quota",
      headline: `${piecesLabel(current.remaining)} to go`,
      detail: `You have Published ${current.publishedCount} of ${current.weeklyQuota} toward this week's Weekly Quota.`,
    };
  }
  if (current.comparison === "at") {
    return {
      label: "Weekly Quota met",
      headline: "Weekly Quota met",
      detail: `You have Published all ${current.weeklyQuota} pieces in this week's Weekly Quota.`,
    };
  }
  return {
    label: "Beyond Weekly Quota",
    headline: `${piecesLabel(current.overTarget)} beyond target`,
    detail: `You have Published ${current.publishedCount} against a Weekly Quota of ${current.weeklyQuota} this week.`,
  };
}

function ProgressBar({ current }: { current: AnalyticsCurrentWeek }) {
  const quota = current.weeklyQuota;
  const percent =
    quota === null || quota <= 0
      ? 0
      : Math.min(100, Math.round((current.publishedCount / quota) * 100));

  if (quota === null) {
    return (
      <div
        data-testid="analytics-progress"
        className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#f8f0e2]/12"
      >
        <div className="h-full w-0 rounded-full bg-[#d9a17c]" />
      </div>
    );
  }

  return (
    <div
      data-testid="analytics-progress"
      role="progressbar"
      aria-label="Published progress toward Weekly Quota"
      aria-valuemin={0}
      aria-valuemax={quota}
      aria-valuenow={Math.min(current.publishedCount, quota)}
      aria-valuetext={`${current.publishedCount} of ${quota} Published`}
      className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#f8f0e2]/12"
    >
      <div
        className="h-full rounded-full transition-[width]"
        style={{
          width: `${percent}%`,
          backgroundColor:
            current.comparison === "below" ? "#d9a17c" : "#9fc4a4",
        }}
      />
    </div>
  );
}

function StatTile({
  label,
  value,
  testId,
}: {
  label: string;
  value: string | number;
  testId: string;
}) {
  return (
    <div className="rounded-xl border border-[#f8f0e2]/15 bg-[#f8f0e2]/5 px-3.5 py-3">
      <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#d9c7ae]">
        {label}
      </dt>
      <dd
        data-testid={testId}
        className="mt-0.5 font-serif text-2xl font-semibold text-[#f8f0e2]"
      >
        {value}
      </dd>
    </div>
  );
}

function PastWeekRow({ week }: { week: AnalyticsPastWeek }) {
  return (
    <li
      data-testid="analytics-past-week"
      data-week-start={week.weekStart}
      data-week-end={week.weekEnd}
      data-published-count={week.publishedCount}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d9c7ae] bg-[#fbf6ec] px-4 py-3"
    >
      <div className="min-w-0">
        <p
          data-testid="analytics-past-week-range"
          className="text-sm font-semibold tracking-tight text-[#2f2924]"
        >
          <time dateTime={week.weekStart}>
            {formatPastWeekRange(week.weekStart, week.weekEnd)}
          </time>
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-[#6b5b4c]">
          {week.includesOnboarding
            ? "Onboarding week · counted from onboarding onward"
            : "Completed Monday–Sunday week"}
        </p>
      </div>
      <span
        data-testid="analytics-past-week-published"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#b85c38]/25 bg-[#b85c38]/10 px-3 py-1 text-xs font-semibold text-[#914426]"
      >
        <CheckCircle2 aria-hidden="true" className="size-3.5" />
        {week.publishedCount} Published
      </span>
    </li>
  );
}

export function AnalyticsOverview({ analytics }: { analytics: AnalyticsData }) {
  const { currentWeek, pastWeeks, byDirection } = analytics;
  const comparison = comparisonCopy(currentWeek);
  const totalPublished = byDirection.reduce(
    (total, direction) => total + direction.publishedCount,
    0,
  );
  const hasOnboardingWeek = Boolean(
    analytics.onboardedLocalDay &&
      pastWeeks.some((week) => week.includesOnboarding),
  );

  return (
    <section
      data-testid="analytics-overview"
      data-today={analytics.today}
      data-current-published={currentWeek.publishedCount}
      data-weekly-quota={currentWeek.weeklyQuota ?? ""}
      data-week-start={currentWeek.weekStart}
      data-week-end={currentWeek.weekEnd}
      className="mt-8 overflow-hidden rounded-2xl border border-[#d9c7ae] text-[#2f2924] shadow-[0_24px_60px_-45px_rgba(67,48,32,0.55)]"
      style={{ backgroundColor: CREAM }}
    >
      <JournalTimezoneSync initialTimezone={analytics.timezone} />

      <header
        className="border-b border-[#d9c7ae] px-5 py-5 sm:px-7 sm:py-6"
        style={{ backgroundColor: INK }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.18em]"
              style={{ color: "#d9a17c" }}
            >
              Analytics · Current Week
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold leading-tight tracking-tight text-[#f8f0e2] sm:text-3xl">
              Published against your Weekly Quota.
            </h2>
            <p
              data-testid="analytics-week-range"
              className="mt-2 text-sm leading-relaxed text-[#e6d8c2]"
            >
              <CalendarDays
                aria-hidden="true"
                className="mr-1.5 inline size-4 align-[-2px] text-[#d9a17c]"
              />
              <time dateTime={currentWeek.weekStart}>
                {formatWeekRange(currentWeek.weekStart, currentWeek.weekEnd)}
              </time>
            </p>
          </div>
          <div className="rounded-xl border border-[#f8f0e2]/20 bg-[#f8f0e2]/5 px-3.5 py-3 text-xs text-[#f8f0e2]">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#d9a17c]">
              Local timezone
            </p>
            <p data-testid="analytics-timezone" className="mt-1 font-medium">
              {analytics.timezone}
            </p>
            <p className="mt-1.5 text-[11px] text-[#e6d8c2]">
              Today:{" "}
              <span data-testid="analytics-today">{analytics.today}</span>
            </p>
          </div>
        </div>

        <div
          data-testid="analytics-current-week"
          className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]"
        >
          <div className="rounded-2xl border border-[#f8f0e2]/15 bg-[#f8f0e2]/5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#d9a17c]">
                This week&apos;s Published
              </p>
              <span
                data-testid="analytics-current-status"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#f8f0e2]/20 bg-[#f8f0e2]/8 px-2.5 py-1 text-[11px] font-semibold text-[#f8f0e2]"
              >
                {currentWeek.comparison === "below" ? (
                  <Clock3 aria-hidden="true" className="size-3.5 text-[#d9a17c]" />
                ) : currentWeek.comparison === "not_set" ? (
                  <Target aria-hidden="true" className="size-3.5 text-[#d9c7ae]" />
                ) : (
                  <CheckCircle2
                    aria-hidden="true"
                    className="size-3.5 text-[#9fc4a4]"
                  />
                )}
                {comparison.label}
              </span>
            </div>

            <div
              data-testid="analytics-current-summary"
              aria-label={`${currentWeek.publishedCount} Published against a Weekly Quota of ${currentWeek.weeklyQuota ?? "not set"}`}
              className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1"
            >
              <span
                data-testid="analytics-published-count"
                className="font-serif text-6xl font-semibold leading-none tracking-tight text-[#f8f0e2]"
              >
                {currentWeek.publishedCount}
              </span>
              <span
                aria-hidden="true"
                className="font-serif text-3xl leading-none text-[#d9c7ae]/65"
              >
                /
              </span>
              <span
                data-testid="analytics-weekly-quota"
                className="font-serif text-4xl font-semibold leading-none tracking-tight text-[#d9a17c]"
              >
                {currentWeek.weeklyQuota ?? "—"}
              </span>
              <span className="pb-0.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#d9c7ae]">
                Published / Weekly Quota
              </span>
            </div>

            <ProgressBar current={currentWeek} />

            <p
              data-testid="analytics-current-comparison"
              className="mt-4 text-sm font-semibold leading-relaxed text-[#f8f0e2]"
            >
              {comparison.headline}
            </p>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-[#e6d8c2]">
              {comparison.detail}
            </p>
            <p className="mt-3 border-t border-[#f8f0e2]/12 pt-3 text-[11px] leading-relaxed text-[#d9c7ae]">
              Only Published outcomes count toward the Weekly Quota. Skipped
              and Missed days never add to this total, and the week runs Monday
              through Sunday in your local timezone.
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2 content-start">
            <StatTile
              label="Remaining"
              value={currentWeek.remaining ?? "—"}
              testId="analytics-remaining"
            />
            <StatTile
              label="Beyond target"
              value={currentWeek.overTarget}
              testId="analytics-over-target"
            />
            <StatTile
              label="Quota"
              value={currentWeek.weeklyQuota ?? "Not set"}
              testId="analytics-quota-stat"
            />
            <StatTile
              label="Today"
              value={analytics.today}
              testId="analytics-today-stat"
            />
          </dl>
        </div>
      </header>

      <div className="divide-y divide-[#d9c7ae]">
        <section
          aria-labelledby="analytics-weekly-progress-heading"
          data-testid="analytics-weekly-progress-section"
          className="px-5 py-5 sm:px-7 sm:py-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
                <BarChart3 aria-hidden="true" className="size-3.5" />
                Weekly Quota progress
              </p>
              <h3
                id="analytics-weekly-progress-heading"
                className="mt-1 font-serif text-xl font-semibold tracking-tight text-[#2f2924]"
              >
                Cumulative Published this week.
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#5d4c3d]">
                Published outcomes accumulate across this Monday–Sunday local
                week against your live Weekly Quota. Skipped and Missed days
                never add to the curve.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-[#d9c7ae] bg-[#fbf6ec] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6b5b4c]">
              {currentWeek.publishedCount} Published ·{" "}
              {currentWeek.weeklyQuota ?? "No"} Weekly Quota
            </span>
          </div>

          <div className="mt-5 rounded-2xl border border-[#d9c7ae] bg-[#fbf6ec] p-4 sm:p-5">
            <WeeklyQuotaChart
              progress={currentWeek}
              testId="analytics-current-week-chart"
              aspectRatio={CHART_ASPECT_RATIOS.weeklyQuotaOverview}
            />
          </div>
        </section>

        <section
          aria-labelledby="analytics-past-weeks-heading"
          className="px-5 py-5 sm:px-7 sm:py-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
                <BarChart3 aria-hidden="true" className="size-3.5" />
                Past weeks
              </p>
              <h3
                id="analytics-past-weeks-heading"
                className="mt-1 font-serif text-xl font-semibold tracking-tight text-[#2f2924]"
              >
                Completed Monday–Sunday weeks.
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#5d4c3d]">
                Weekly Published totals since onboarding. Zero-Published weeks
                stay on the record, and the current week stays above until it
                closes Sunday at local midnight.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-[#d9c7ae] bg-[#fbf6ec] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6b5b4c]">
              {pastWeeks.length}{" "}
              {pastWeeks.length === 1 ? "week" : "weeks"}
            </span>
          </div>

          {pastWeeks.length === 0 ? (
            <div
              data-testid="analytics-empty-past-weeks"
              className="mt-5 flex items-start gap-3 rounded-xl border border-dashed border-[#c9b79e] bg-[#fbf6ec]/70 px-4 py-4"
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-[#d9c7ae] bg-[#f6eedf] text-[#b85c38]">
                <Clock3 aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#2f2924]">
                  No completed weeks yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#6b5b4c]">
                  Your first weekly history row appears after this Monday–Sunday
                  week closes.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-5 rounded-2xl border border-[#d9c7ae] bg-[#fbf6ec] p-4 sm:p-5">
                <PastWeeksChart pastWeeks={pastWeeks} />
              </div>
              <ol
                data-testid="analytics-past-weeks"
                className="mt-5 grid gap-2"
              >
                {pastWeeks.map((week) => (
                  <PastWeekRow key={week.weekStart} week={week} />
                ))}
              </ol>
            </>
          )}
        </section>

        <section
          aria-labelledby="analytics-directions-heading"
          className="px-5 py-5 sm:px-7 sm:py-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#914426]">
                <Layers aria-hidden="true" className="size-3.5" />
                Content Directions
              </p>
              <h3
                id="analytics-directions-heading"
                className="mt-1 font-serif text-xl font-semibold tracking-tight text-[#2f2924]"
              >
                Published by Content Direction.
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#5d4c3d]">
                All-time Published counts since onboarding, grouped by the
                Content Direction name snapshotted when each Content Idea was
                locked. Renames and refreshes never rewrite history.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#b85c38]/25 bg-[#b85c38]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#914426]">
              <Target aria-hidden="true" className="size-3.5" />
              {totalPublished} Published all-time
            </span>
          </div>

          {totalPublished === 0 ? (
            <p
              data-testid="analytics-empty-published"
              className="mt-4 rounded-xl border border-dashed border-[#c9b79e] bg-[#fbf6ec]/70 px-4 py-3 text-xs leading-relaxed text-[#6b5b4c]"
            >
              Nothing has been Published yet. Your first Published outcome will
              start building these Content Direction counts and your Weekly
              Quota progress.
            </p>
          ) : null}

          {byDirection.length === 0 ? (
            <div
              data-testid="analytics-empty-directions"
              className="mt-5 flex items-start gap-3 rounded-xl border border-dashed border-[#c9b79e] bg-[#fbf6ec]/70 px-4 py-4"
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-[#d9c7ae] bg-[#f6eedf] text-[#b85c38]">
                <Layers aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#2f2924]">
                  No Content Directions yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#6b5b4c]">
                  Approve three to five Content Directions during onboarding to
                  see their Published counts here.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-5 rounded-2xl border border-[#d9c7ae] bg-[#fbf6ec] p-4 sm:p-5">
                <DirectionPublishedChart
                  history={analytics.directionHistory}
                  testId="analytics-direction-chart"
                />
              </div>
              <ul
                data-testid="analytics-directions"
                className="mt-5 grid gap-2 sm:grid-cols-2"
              >
                {byDirection.map((direction) => (
                  <li
                    key={direction.directionName}
                    data-testid="analytics-direction"
                    data-direction-name={direction.directionName}
                    data-active={direction.active ? "true" : "false"}
                    data-published-count={direction.publishedCount}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#d9c7ae] bg-[#fbf6ec] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p
                        data-testid="analytics-direction-name"
                        className="truncate text-sm font-semibold tracking-tight text-[#2f2924]"
                      >
                        {direction.directionName}
                      </p>
                      <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-[#7a6858]">
                        {direction.active
                          ? "Active Content Direction"
                          : "Historical snapshot"}
                      </p>
                    </div>
                    <span
                      data-testid="analytics-direction-count"
                      className="shrink-0 rounded-full border border-[#d9c7ae] bg-[#f6eedf] px-2.5 py-1 text-xs font-semibold text-[#5d4c3d]"
                    >
                      {direction.publishedCount} Published
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9c7ae] bg-[#f1e5d2] px-5 py-3 text-[11px] text-[#6b5b4c] sm:px-7">
        <span className="inline-flex items-center gap-1.5">
          <Target
            aria-hidden="true"
            className="size-3.5"
            style={{ color: TERRACOTTA }}
          />
          Weekly Quota is read live from Settings and applies immediately.
        </span>
        <span className="font-mono uppercase tracking-[0.14em] text-[#7a6858]">
          {hasOnboardingWeek ? "Since onboarding" : "Monday–Sunday local"}
        </span>
      </footer>
    </section>
  );
}
