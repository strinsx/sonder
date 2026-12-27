export function formatChartDay(localDay: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${localDay}T12:00:00.000Z`));
}

export function formatChartWeekLabel(
  weekStart: string,
  weekEnd: string,
): string {
  const start = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${weekStart}T12:00:00.000Z`));
  const end = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${weekEnd}T12:00:00.000Z`));
  return `${start} – ${end}`;
}
