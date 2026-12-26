"use client";

import type { TooltipRow } from "@/components/charts/tooltip";
import type { AnalyticsPastWeek } from "@/lib/sonder/service";

import { formatChartWeekLabel } from "./chart-format";
import {
  CHART_ASPECT_RATIOS,
  chartColorAt,
} from "./chart-theme";
import { SonderAreaChart, type SonderChartSeries } from "./sonder-area-chart";

export type PastWeeksChartProps = {
  pastWeeks: AnalyticsPastWeek[];
  loading?: boolean;
  testId?: string;
  loadingLabel?: string;
  aspectRatio?: (typeof CHART_ASPECT_RATIOS)[keyof typeof CHART_ASPECT_RATIOS];
};

export function PastWeeksChart({
  pastWeeks,
  loading = false,
  testId = "analytics-past-weeks-chart",
  loadingLabel = "Loading past-week Published history…",
  aspectRatio = CHART_ASPECT_RATIOS.pastWeeks,
}: PastWeeksChartProps) {
  if (!loading && pastWeeks.length === 0) {
    return (
      <div
        data-testid={testId}
        data-chart-state="empty"
        className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground"
      >
        Completed weekly Published history appears here after your first
        Monday–Sunday week closes.
      </div>
    );
  }

  const weeksOldestFirst = [...pastWeeks].reverse();
  const data = weeksOldestFirst.map((week) => ({
    date: week.weekStart,
    published: week.publishedCount,
  }));
  const dateLabels = weeksOldestFirst.map((week) =>
    formatChartWeekLabel(week.weekStart, week.weekEnd),
  );
  const series: SonderChartSeries[] = [
    {
      dataKey: "published",
      label: "Published",
      color: chartColorAt(0),
      showValue: true,
    },
  ];
  const tooltipRows = (point: Record<string, unknown>): TooltipRow[] => [
    {
      color: chartColorAt(0),
      label: "Published",
      value: typeof point.published === "number" ? point.published : 0,
    },
  ];
  const totalPublished = pastWeeks.reduce(
    (total, week) => total + week.publishedCount,
    0,
  );
  const latest = pastWeeks[0];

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
      legend={[
        {
          label: "Published",
          color: chartColorAt(0),
          meta: `${totalPublished} across ${pastWeeks.length} ${
            pastWeeks.length === 1 ? "week" : "weeks"
          }`,
          testId: `${testId}-legend`,
        },
      ]}
      legendAriaLabel="Past-week Published history legend"
      chartAriaLabel={`Completed weekly Published history: ${weeksOldestFirst
        .map(
          (week) =>
            `${formatChartWeekLabel(week.weekStart, week.weekEnd)}: ${week.publishedCount} Published`,
        )
        .join("; ")}.`}
      metadata={{
        "data-week-count": pastWeeks.length,
        "data-published-total": totalPublished,
        "data-latest-week-start": latest?.weekStart ?? "",
        "data-latest-published": latest?.publishedCount ?? 0,
      }}
    />
  );
}
