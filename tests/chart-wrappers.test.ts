import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd());
const CHARTS_DIR = join(ROOT, "components", "sonder", "charts");
const APP_DIR = join(ROOT, "app", "(app)");

function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function sourceFilesUnder(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...sourceFilesUnder(fullPath));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

function relativePath(filePath: string): string {
  return relative(ROOT, filePath);
}

describe("Sonder chart wrappers and loading treatment", () => {
  it("never imports the bundled Bklit package or references it in source", () => {
    const files = ["app", "components", "lib", "e2e"].flatMap((directory) =>
      sourceFilesUnder(join(ROOT, directory)),
    );
    expect(files.length).toBeGreaterThan(0);

    const offenders = files.filter((filePath) =>
      readFileSync(filePath, "utf8").includes("@bklitui/ui"),
    );
    expect(offenders.map(relativePath)).toEqual([]);
  });

  it("uses the installed local chart components with Value Labels and sweep loading", () => {
    const wrapper = read("components/sonder/charts/sonder-area-chart.tsx");

    expect(wrapper).toContain('from "@/components/charts/area-chart"');
    expect(wrapper).toContain('from "@/components/charts/area-chart-loading"');
    expect(wrapper).toContain('from "@/components/charts/grid"');
    expect(wrapper).toContain('from "@/components/charts/x-axis"');
    expect(wrapper).toContain('from "@/components/charts/tooltip"');
    expect(wrapper).toContain("<Grid horizontal");
    expect(wrapper).toContain("showValue={item.showValue ?? true}");
    expect(wrapper).toContain("valueLabelMaxCount={5}");
    expect(wrapper).toContain("<XAxis />");
    expect(wrapper).toContain("<ChartTooltip");
    expect(wrapper).toContain("AreaChartLoading");
    expect(wrapper).toContain('loadingStyle="sweep"');
    expect(wrapper).toContain("aspectRatio={aspectRatio}");
    expect(wrapper).not.toContain("@bklitui/ui");
  });

  it("uses only Sonder theme token colors in chart wrappers", () => {
    const files = sourceFilesUnder(CHARTS_DIR);
    expect(files.length).toBeGreaterThan(0);
    const hexColor = /#[0-9a-fA-F]{3,8}\b/;
    const hardcodedRgb = /\b(?:rgb|rgba|hsl|hsla|oklch)\(/;

    for (const filePath of files) {
      const contents = readFileSync(filePath, "utf8");
      expect(contents, relativePath(filePath)).not.toMatch(hexColor);
      expect(contents, relativePath(filePath)).not.toMatch(hardcodedRgb);
    }

    const theme = read("components/sonder/charts/chart-theme.ts");
    expect(theme).toContain('"var(--chart-1)"');
    expect(theme).toContain('"var(--chart-5)"');
    expect(read("components/sonder/charts/journal-activity-chart.tsx")).toContain(
      "var(--chart-positive)",
    );
    expect(read("components/sonder/charts/journal-activity-chart.tsx")).toContain(
      "var(--chart-negative)",
    );
  });

  it("uses domain labels and matching aspect ratios in each overview wrapper", () => {
    const weekly = read("components/sonder/charts/weekly-quota-chart.tsx");
    expect(weekly).toContain('label: "Weekly Quota"');
    expect(weekly).toContain('label: "Published"');
    expect(weekly).toContain("CHART_ASPECT_RATIOS.weeklyQuotaCompact");

    const journal = read("components/sonder/charts/journal-activity-chart.tsx");
    expect(journal).toContain('label: "Published"');
    expect(journal).toContain('label: "Skipped"');
    expect(journal).toContain('label: "Missed"');
    expect(journal).toContain("CHART_ASPECT_RATIOS.journalActivity");
    expect(journal).toContain("data-chart-state=\"empty\"");

    const directions = read(
      "components/sonder/charts/direction-published-chart.tsx",
    );
    expect(directions).toContain("Published by Content Direction");
    expect(directions).toContain("CHART_ASPECT_RATIOS.directionPublished");

    const pastWeeks = read("components/sonder/charts/past-weeks-chart.tsx");
    expect(pastWeeks).toContain('label: "Published"');
    expect(pastWeeks).toContain("CHART_ASPECT_RATIOS.pastWeeks");
  });

  it("provides route loading files that reserve matching sweep chart layouts", () => {
    const expectations = [
      {
        route: "today",
        aspects: ["weeklyQuotaCompact", "directionPublished"],
      },
      {
        route: "journal",
        aspects: ["journalActivity"],
      },
      {
        route: "analytics",
        aspects: ["weeklyQuotaOverview", "pastWeeks", "directionPublished"],
      },
    ] as const;

    for (const { route, aspects } of expectations) {
      const loading = readFileSync(
        join(APP_DIR, route, "loading.tsx"),
        "utf8",
      );
      expect(loading).toContain("RouteChartLoading");
      expect(loading).toContain(`surface="${route}"`);
      for (const aspect of aspects) {
        expect(loading).toContain(`CHART_ASPECT_RATIOS.${aspect}`);
      }
    }

    const routeLoading = read(
      "components/sonder/charts/route-chart-loading.tsx",
    );
    expect(routeLoading).toContain("AreaChartLoading");
    expect(routeLoading).toContain('loadingStyle="sweep"');
    expect(routeLoading).toContain("aspectRatio={chart.aspectRatio}");
    expect(routeLoading).toContain('data-chart-loading-style="sweep"');
    expect(routeLoading).toContain("data-chart-aspect-ratio={chart.aspectRatio}");
    expect(routeLoading).toContain('aria-busy="true"');

    const theme = read("components/sonder/charts/chart-theme.ts");
    for (const { aspects } of expectations) {
      for (const aspect of aspects) {
        expect(theme).toContain(`${aspect}:`);
      }
    }
  });

  it("wires overview surfaces to the shared charts and route-loaded aspects", () => {
    const today = read("components/sonder/today-workspace.tsx");
    expect(today).toContain("<WeeklyQuotaChart");
    expect(today).toContain("aspectRatio={CHART_ASPECT_RATIOS.weeklyQuotaCompact}");
    expect(today).toContain("<DirectionPublishedChart");
    expect(today).toContain(
      "aspectRatio={CHART_ASPECT_RATIOS.directionPublished}",
    );

    const journal = read("components/sonder/journal-ledger.tsx");
    expect(journal).toContain("<JournalActivityChart");

    const analytics = read("components/sonder/analytics-overview.tsx");
    expect(analytics).toContain("<WeeklyQuotaChart");
    expect(analytics).toContain(
      "aspectRatio={CHART_ASPECT_RATIOS.weeklyQuotaOverview}",
    );
    expect(analytics).toContain("<PastWeeksChart");
    expect(analytics).toContain("<DirectionPublishedChart");
  });
});
