import { CHART_ASPECT_RATIOS } from "@/components/sonder/charts/chart-theme";
import { RouteChartLoading } from "@/components/sonder/charts/route-chart-loading";

export default function AnalyticsLoading() {
  return (
    <RouteChartLoading
      surface="analytics"
      charts={[
        {
          testId: "route-loading-analytics-weekly-quota",
          label: "Loading current-week Weekly Quota progress…",
          aspectRatio: CHART_ASPECT_RATIOS.weeklyQuotaOverview,
          wide: true,
        },
        {
          testId: "route-loading-analytics-past-weeks",
          label: "Loading past-week Published history…",
          aspectRatio: CHART_ASPECT_RATIOS.pastWeeks,
          wide: true,
        },
        {
          testId: "route-loading-analytics-directions",
          label: "Loading Published by Content Direction…",
          aspectRatio: CHART_ASPECT_RATIOS.directionPublished,
          wide: true,
        },
      ]}
    />
  );
}
