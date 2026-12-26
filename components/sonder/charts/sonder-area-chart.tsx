"use client";

import type { ReactNode } from "react";

import { Area, AreaChart } from "@/components/charts/area-chart";
import { AreaChartLoading } from "@/components/charts/area-chart-loading";
import { Grid } from "@/components/charts/grid";
import { ChartTooltip, type TooltipRow } from "@/components/charts/tooltip";
import { XAxis } from "@/components/charts/x-axis";
import { cn } from "@/lib/utils";

import {
  CHART_MARGIN,
  chartColorAt,
  type CHART_ASPECT_RATIOS,
} from "./chart-theme";

export type SonderChartSeries = {
  /** Key in each data row for this series. */
  dataKey: string;
  /** Domain label shown in the legend and tooltip. */
  label: string;
  /** Theme token color; defaults to the next `--chart-*` token. */
  color?: string;
  /** Show direct value labels. Defaults to true. */
  showValue?: boolean;
  fillOpacity?: number;
  valueLabelFormatter?: (value: number) => string;
};

export type SonderChartLegendItem = {
  label: string;
  color: string;
  meta?: string | number;
  testId?: string;
};

export type SonderAreaChartProps = {
  data: Record<string, unknown>[];
  series: SonderChartSeries[];
  xDataKey?: string;
  dateLabels?: string[];
  tooltipRows?: (point: Record<string, unknown>) => TooltipRow[];
  loading?: boolean;
  loadingLabel: string;
  aspectRatio?: (typeof CHART_ASPECT_RATIOS)[keyof typeof CHART_ASPECT_RATIOS];
  className?: string;
  testId?: string;
  chartAriaLabel: string;
  legend?: SonderChartLegendItem[];
  legendAriaLabel?: string;
  metadata?: Record<string, string | number | undefined>;
  children?: ReactNode;
};

function defaultRows(
  point: Record<string, unknown>,
  series: SonderChartSeries[],
): TooltipRow[] {
  return series.flatMap((item) => {
    const value = point[item.dataKey];
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    return [
      {
        color: item.color ?? chartColorAt(0),
        label: item.label,
        value,
      },
    ];
  });
}

export function SonderAreaChart({
  data,
  series,
  xDataKey = "date",
  dateLabels,
  tooltipRows,
  loading = false,
  loadingLabel,
  aspectRatio,
  className,
  testId,
  chartAriaLabel,
  legend,
  legendAriaLabel = "Chart legend",
  metadata,
  children,
}: SonderAreaChartProps) {
  const resolvedSeries = series.map((item, index) => ({
    ...item,
    color: item.color ?? chartColorAt(index),
  }));

  return (
    <div
      data-testid={testId}
      data-chart-frame={testId ? undefined : "true"}
      data-chart-state={loading ? "loading" : "loaded"}
      data-chart-loading-style={loading ? "sweep" : undefined}
      data-chart-aspect-ratio={aspectRatio}
      className={cn("w-full", className)}
      {...metadata}
    >
      {legend && legend.length > 0 ? (
        <ul
          aria-label={legendAriaLabel}
          className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] leading-relaxed"
        >
          {legend.map((item) => (
            <li
              key={`${item.label}-${item.color}`}
              data-testid={item.testId}
              className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground"
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate">{item.label}</span>
              {item.meta !== undefined ? (
                <span className="font-mono text-[10px] tabular-nums text-foreground/80">
                  {item.meta}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {loading ? (
        <div className="w-full">
          <AreaChartLoading
            loadingStyle="sweep"
            label={loadingLabel}
            aspectRatio={aspectRatio}
            margin={CHART_MARGIN}
          />
        </div>
      ) : (
        <div role="img" aria-label={chartAriaLabel} className="w-full">
          <AreaChart
            data={data}
            xDataKey={xDataKey}
            aspectRatio={aspectRatio}
            margin={CHART_MARGIN}
          >
            <Grid horizontal />
            {resolvedSeries.map((item) => (
              <Area
                key={item.dataKey}
                dataKey={item.dataKey}
                fill={item.color}
                stroke={item.color}
                fillOpacity={item.fillOpacity}
                showValue={item.showValue ?? true}
                valueLabelMaxCount={5}
                valueLabelFormatter={item.valueLabelFormatter}
              />
            ))}
            <XAxis />
            <ChartTooltip
              dateLabels={dateLabels}
              rows={
                tooltipRows ??
                ((point) => defaultRows(point, resolvedSeries))
              }
            />
          </AreaChart>
        </div>
      )}
      {children}
    </div>
  );
}
