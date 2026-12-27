"use client";

import type { TooltipRow } from "@/components/charts/tooltip";
import type { JournalActivityDay } from "@/lib/sonder/service";

import { formatChartDay } from "./chart-format";
import {
  CHART_ASPECT_RATIOS,
} from "./chart-theme";
import { SonderAreaChart, type SonderChartSeries } from "./sonder-area-chart";

export type JournalActivityChartProps = {
  activity: JournalActivityDay[];
  loading?: boolean;
  testId?: string;
  loadingLabel?: string;
  aspectRatio?: (typeof CHART_ASPECT_RATIOS)[keyof typeof CHART_ASPECT_RATIOS];
};

const PUBLISHED_COLOR = "var(--chart-positive)";
const SKIPPED_COLOR = "var(--chart-1)";
const MISSED_COLOR = "var(--chart-negative)";

export function JournalActivityChart({
  activity,
  loading = false,
  testId = "journal-activity-chart",
  loadingLabel = "Loading Journal activity…",
  aspectRatio = CHART_ASPECT_RATIOS.journalActivity,
}: JournalActivityChartProps) {
  if (!loading && activity.length === 0) {
    return (
      <div
        data-testid={testId}
        data-chart-state="empty"
        className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground"
      >
        Activity appears here after your first Local Day is recorded in the
        Content Journal.
      </div>
    );
  }

  const data = activity.map((day) => ({
    date: day.localDay,
    published: day.published,
    skipped: day.skipped,
    missed: day.missed,
  }));
  const dateLabels = activity.map((day) => formatChartDay(day.localDay));

  const series: SonderChartSeries[] = [
    {
      dataKey: "published",
      label: "Published",
      color: PUBLISHED_COLOR,
      showValue: true,
      valueLabelFormatter: (value) => (value > 0 ? String(value) : ""),
    },
    {
      dataKey: "skipped",
      label: "Skipped",
      color: SKIPPED_COLOR,
      showValue: true,
      valueLabelFormatter: (value) => (value > 0 ? String(value) : ""),
    },
    {
      dataKey: "missed",
      label: "Missed",
      color: MISSED_COLOR,
      showValue: true,
      valueLabelFormatter: (value) => (value > 0 ? String(value) : ""),
    },
  ];

  const tooltipRows = (point: Record<string, unknown>): TooltipRow[] => [
    {
      color: PUBLISHED_COLOR,
      label: "Published",
      value: typeof point.published === "number" ? point.published : 0,
    },
    {
      color: SKIPPED_COLOR,
      label: "Skipped",
      value: typeof point.skipped === "number" ? point.skipped : 0,
    },
    {
      color: MISSED_COLOR,
      label: "Missed",
      value: typeof point.missed === "number" ? point.missed : 0,
    },
  ];

  const totals = activity.reduce(
    (total, day) => ({
      published: total.published + day.published,
      skipped: total.skipped + day.skipped,
      missed: total.missed + day.missed,
      pending:
        total.pending +
        (day.published === 0 && day.skipped === 0 && day.missed === 0 ? 1 : 0),
    }),
    { published: 0, skipped: 0, missed: 0, pending: 0 },
  );

  const legend = [
    {
      label: "Published",
      color: PUBLISHED_COLOR,
      meta: totals.published,
      testId: `${testId}-legend-published`,
    },
    {
      label: "Skipped",
      color: SKIPPED_COLOR,
      meta: totals.skipped,
      testId: `${testId}-legend-skipped`,
    },
    {
      label: "Missed",
      color: MISSED_COLOR,
      meta: totals.missed,
      testId: `${testId}-legend-missed`,
    },
  ];

  return (
    <SonderAreaChart
      testId={testId}
      loading={loading}
      loadingLabel={loadingLabel}
      aspectRatio={aspectRatio}
      data={data}
      series={series}
      dateLabels={dateLabels}
      tooltipRows={tooltipRows}
      legend={legend}
      legendAriaLabel="Journal activity legend"
      chartAriaLabel={`Journal activity across ${activity.length} Local Days: ${totals.published} Published, ${totals.skipped} Skipped, ${totals.missed} Missed.`}
      metadata={{
        "data-activity-days": activity.length,
        "data-total-published": totals.published,
        "data-total-skipped": totals.skipped,
        "data-total-missed": totals.missed,
        "data-total-pending": totals.pending,
      }}
    />
  );
}
