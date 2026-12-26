import { CHART_ASPECT_RATIOS } from "@/components/sonder/charts/chart-theme";
import { RouteChartLoading } from "@/components/sonder/charts/route-chart-loading";

export default function JournalLoading() {
  return (
    <RouteChartLoading
      surface="journal"
      charts={[
        {
          testId: "route-loading-journal-activity",
          label: "Loading Published, Skipped, and Missed activity…",
          aspectRatio: CHART_ASPECT_RATIOS.journalActivity,
          wide: true,
        },
      ]}
    />
  );
}
