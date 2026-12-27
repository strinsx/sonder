import { CHART_ASPECT_RATIOS } from "@/components/sonder/charts/chart-theme";
import { RouteChartLoading } from "@/components/sonder/charts/route-chart-loading";

export default function TodayLoading() {
  return (
    <RouteChartLoading
      surface="today"
      charts={[
        {
          testId: "route-loading-today-weekly-quota",
          label: "Loading Weekly Quota progress…",
          aspectRatio: CHART_ASPECT_RATIOS.weeklyQuotaCompact,
        },
        {
          testId: "route-loading-today-directions",
          label: "Loading Published by Content Direction…",
          aspectRatio: CHART_ASPECT_RATIOS.directionPublished,
        },
      ]}
    />
  );
}
