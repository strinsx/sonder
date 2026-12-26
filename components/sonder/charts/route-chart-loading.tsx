import { AreaChartLoading } from "@/components/charts/area-chart-loading";

import {
  CHART_ASPECT_RATIOS,
  CHART_MARGIN,
} from "./chart-theme";

export type RouteChartLoadingSpec = {
  label: string;
  aspectRatio: (typeof CHART_ASPECT_RATIOS)[keyof typeof CHART_ASPECT_RATIOS];
  testId: string;
  wide?: boolean;
};

export function RouteChartLoading({
  surface,
  charts,
}: {
  surface: "today" | "journal" | "analytics";
  charts: RouteChartLoadingSpec[];
}) {
  return (
    <div
      data-testid={`route-loading-${surface}`}
      data-route-loading={surface}
      data-chart-loading-style="sweep"
      aria-busy="true"
      className="mt-8 overflow-hidden rounded-2xl border border-border bg-card p-5 sm:p-7"
    >
      <div aria-hidden="true" className="space-y-3">
        <div className="h-3 w-28 rounded-full bg-muted" />
        <div className="h-7 w-64 max-w-full rounded-lg bg-muted" />
        <div className="h-3 w-full max-w-xl rounded-full bg-muted/70" />
      </div>

      <div className="mt-5">
        <div aria-hidden="true" className="flex flex-wrap gap-4">
          <div className="h-2.5 w-24 rounded-full bg-muted" />
          <div className="h-2.5 w-24 rounded-full bg-muted" />
          <div className="h-2.5 w-24 rounded-full bg-muted" />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {charts.map((chart) => (
            <div
              key={chart.testId}
              data-testid={chart.testId}
              data-chart-state="loading"
              data-chart-loading-style="sweep"
              data-chart-aspect-ratio={chart.aspectRatio}
              className={
                chart.wide ? "lg:col-span-2" : undefined
              }
            >
              <AreaChartLoading
                loadingStyle="sweep"
                label={chart.label}
                aspectRatio={chart.aspectRatio}
                margin={CHART_MARGIN}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
