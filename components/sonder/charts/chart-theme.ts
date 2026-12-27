export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

export const CHART_ASPECT_RATIOS = {
  weeklyQuotaCompact: "5 / 2",
  weeklyQuotaOverview: "3 / 1",
  journalActivity: "5 / 2",
  pastWeeks: "5 / 2",
  directionPublished: "5 / 2",
} as const;

export const CHART_MARGIN = {
  top: 36,
  right: 24,
  bottom: 30,
  left: 24,
};

export function chartColorAt(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length];
}
