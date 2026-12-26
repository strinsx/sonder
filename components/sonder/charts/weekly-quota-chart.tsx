"use client";

import type { TooltipRow } from "@/components/charts/tooltip";
import type { WeeklyQuotaProgress } from "@/lib/sonder/service";

import { formatChartDay } from "./chart-format";
import {
  CHART_ASPECT_RATIOS,
  chartColorAt,
} from "./chart-theme";
import { SonderAreaChart, type SonderChartSeries } from "./sonder-area-chart";

export type WeeklyQuotaChartProps = {
  progress: Pick<
    WeeklyQuotaProgress,
    "weekStart" | "weekEnd" | "weeklyQuota" | "publishedCount" | "days"
  >;
  loading?: boolean;
  testId?: string;
  loadingLabel?: string;
  aspectRatio?: (typeof CHART_ASPECT_RATIOS)[keyof typeof CHART_ASPECT_RATIOS];
};

export function WeeklyQuotaChart({
  progress,
  loading = false,
  testId = "weekly-quota-chart",
  loadingLabel = "Loading Weekly Quota progress…",
  aspectRatio = CHART_ASPECT_RATIOS.weeklyQuotaCompact,
}: WeeklyQuotaChartProps) {
  const quota = progress.weeklyQuota;
  const dayByLocalDay = new Map(
    progress.days.map((day) => [day.localDay, day]),
  );
  const data = progress.days.map((day) => ({
    date: day.localDay,
    published: day.cumulativePublished,
    ...(quota !== null ? { weeklyQuota: quota } : {}),
  }));
  const dateLabels = progress.days.map((day) => formatChartDay(day.localDay));

  const series: SonderChartSeries[] = [];
  if (quota !== null) {
    series.push({
      dataKey: "weeklyQuota",
      label: "Weekly Quota",
      color: chartColorAt(1),
      showValue: false,
      fillOpacity: 0.08,
    });
  }
  series.push({
    dataKey: "published",
    label: "Published",
    color: chartColorAt(0),
    showValue: true,
  });

  const tooltipRows = (point: Record<string, unknown>): TooltipRow[] => {
    const localDay = typeof point.date === "string" ? point.date : "";
    const day = dayByLocalDay.get(localDay);
    const publishedToDate =
      typeof point.published === "number" ? point.published : 0;
    const rows: TooltipRow[] = [
      {
        color: chartColorAt(0),
        label: "Published that day",
        value: day?.publishedCount ?? 0,
      },
      {
        color: chartColorAt(0),
        label: "Published to date",
        value: publishedToDate,
      },
    ];
    if (quota !== null && typeof point.weeklyQuota === "number") {
      rows.push({
        color: chartColorAt(1),
        label: "Weekly Quota",
        value: point.weeklyQuota,
      });
    }
    return rows;
  };

  const legend = [
    {
      label: "Published",
      color: chartColorAt(0),
      meta: progress.publishedCount,
      testId: `${testId}-legend-published`,
    },
    ...(quota !== null
      ? [
          {
            label: "Weekly Quota",
            color: chartColorAt(1),
            meta: quota,
            testId: `${testId}-legend-quota`,
          },
        ]
      : []),
  ];

  const quotaDescription =
    quota !== null
      ? `against a Weekly Quota of ${quota}`
      : "with no Weekly Quota set";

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
      legendAriaLabel="Weekly Quota progress legend"
      chartAriaLabel={`Weekly Quota progress from ${progress.weekStart} to ${progress.weekEnd}: ${progress.publishedCount} Published ${quotaDescription}. Shows cumulative Published by Local Day.`}
      metadata={{
        "data-week-start": progress.weekStart,
        "data-week-end": progress.weekEnd,
        "data-published-count": progress.publishedCount,
        "data-weekly-quota": quota ?? "",
      }}
    />
  );
}
