"use client";

import type { TooltipRow } from "@/components/charts/tooltip";
import type { DirectionPublishedHistory } from "@/lib/sonder/service";

import { formatChartDay } from "./chart-format";
import {
  CHART_ASPECT_RATIOS,
  chartColorAt,
} from "./chart-theme";
import { SonderAreaChart, type SonderChartSeries } from "./sonder-area-chart";

export type DirectionPublishedChartProps = {
  history: DirectionPublishedHistory;
  loading?: boolean;
  testId?: string;
  loadingLabel?: string;
  aspectRatio?: (typeof CHART_ASPECT_RATIOS)[keyof typeof CHART_ASPECT_RATIOS];
};

export function DirectionPublishedChart({
  history,
  loading = false,
  testId = "direction-published-chart",
  loadingLabel = "Loading Published by Content Direction…",
  aspectRatio = CHART_ASPECT_RATIOS.directionPublished,
}: DirectionPublishedChartProps) {
  if (!loading && history.series.length === 0) {
    return (
      <div
        data-testid={testId}
        data-chart-state="empty"
        className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground"
      >
        Published counts by Content Direction appear here once you approve
        Content Directions.
      </div>
    );
  }

  const dataKeys = history.series.map((_, index) => `direction-${index}`);
  const colorByKey = new Map(
    dataKeys.map((key, index) => [key, chartColorAt(index)]),
  );
  const data = history.dates.map((date, dateIndex) => {
    const row: Record<string, unknown> = { date };
    history.series.forEach((series, seriesIndex) => {
      row[dataKeys[seriesIndex]] = series.counts[dateIndex] ?? 0;
    });
    return row;
  });
  const dateLabels = history.dates.map(formatChartDay);

  const series: SonderChartSeries[] = history.series.map(
    (direction, index) => ({
      dataKey: dataKeys[index],
      label: direction.directionName,
      color: chartColorAt(index),
      showValue: true,
    }),
  );

  const tooltipRows = (point: Record<string, unknown>): TooltipRow[] =>
    history.series.flatMap((direction, index) => {
      const key = dataKeys[index];
      const value = point[key];
      if (typeof value !== "number" || !Number.isFinite(value)) return [];
      return [
        {
          color: colorByKey.get(key) ?? chartColorAt(index),
          label: direction.directionName,
          value,
        },
      ];
    });

  const legend = history.series.map((direction, index) => ({
    label: direction.directionName,
    color: chartColorAt(index),
    meta: `${direction.total} Published`,
    testId: `${testId}-legend-${index}`,
  }));

  const totalPublished = history.series.reduce(
    (total, direction) => total + direction.total,
    0,
  );
  const summary = history.series
    .map(
      (direction) =>
        `${direction.directionName}: ${direction.total} Published`,
    )
    .join("; ");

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
      legendAriaLabel="Published by Content Direction legend"
      chartAriaLabel={`Cumulative Published by Content Direction since onboarding: ${summary}.`}
      metadata={{
        "data-date-count": history.dates.length,
        "data-direction-count": history.series.length,
        "data-published-total": totalPublished,
        "data-series-summary": history.series
          .map(
            (direction) =>
              `${direction.directionName}:${direction.total}`,
          )
          .join("|"),
      }}
    />
  );
}
