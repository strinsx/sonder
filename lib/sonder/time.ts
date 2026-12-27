const DAY_MS = 24 * 60 * 60 * 1000;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

export function parseLocalDay(day: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) {
    throw new RangeError(`Invalid Local Day: ${day}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const values: Record<string, number> = {};
  for (const part of getPartsFormatter(timeZone).formatToParts(date)) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour === 24 ? 0 : values.hour,
    minute: values.minute,
    second: values.second,
  };
}

export function localDayString(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function addLocalDays(day: string, delta: number): string {
  const { year, month, day: dayOfMonth } = parseLocalDay(day);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth + delta));
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function utcDateFromLocalDay(day: string): Date {
  const { year, month, day: dayOfMonth } = parseLocalDay(day);
  return new Date(Date.UTC(year, month - 1, dayOfMonth));
}

export function weekdayOfLocalDay(
  day: string,
): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  return utcDateFromLocalDay(day).getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

export function mondayOfWeek(day: string): string {
  const weekday = weekdayOfLocalDay(day);
  const daysSinceMonday = (weekday + 6) % 7;
  return addLocalDays(day, -daysSinceMonday);
}

export function weekDays(day: string): string[] {
  const monday = mondayOfWeek(day);
  return Array.from({ length: 7 }, (_, index) => addLocalDays(monday, index));
}

export function isoWeekRange(day: string): { start: string; end: string } {
  const start = mondayOfWeek(day);
  return { start, end: addLocalDays(start, 6) };
}

function offsetMsAt(date: Date, timeZone: string): number {
  const rounded = new Date(Math.floor(date.getTime() / 1000) * 1000);
  const parts = zonedParts(rounded, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - rounded.getTime();
}

function localMidnightUtc(day: string, timeZone: string): Date {
  const { year, month, day: dayOfMonth } = parseLocalDay(day);
  const guess = Date.UTC(year, month - 1, dayOfMonth);
  let candidate = guess - offsetMsAt(new Date(guess), timeZone);
  candidate = guess - offsetMsAt(new Date(candidate), timeZone);
  return new Date(candidate);
}

export function nextLocalMidnight(date: Date, timeZone: string): Date {
  const today = localDayString(date, timeZone);
  let candidateDay = addLocalDays(today, 1);
  let candidate = localMidnightUtc(candidateDay, timeZone);

  // Timezone transitions can move local midnight; walk forward until the
  // candidate is strictly after the supplied instant.
  for (let attempt = 0; attempt < 3 && candidate.getTime() <= date.getTime(); attempt += 1) {
    candidateDay = addLocalDays(candidateDay, 1);
    candidate = localMidnightUtc(candidateDay, timeZone);
  }

  return candidate;
}

export function localDayStart(date: Date, timeZone: string): Date {
  const day = localDayString(date, timeZone);
  const midnight = localMidnightUtc(day, timeZone);
  if (midnight.getTime() <= date.getTime()) return midnight;
  return localMidnightUtc(addLocalDays(day, -1), timeZone);
}

export function formatLocalDate(
  day: string,
  locale = "en-US",
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  },
): string {
  const { year, month, day: dayOfMonth } = parseLocalDay(day);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth, 12));
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: "UTC",
  }).format(date);
}

export function localDaysBetween(startDay: string, endDay: string): string[] {
  const days: string[] = [];
  let current = startDay;
  const startMs = utcDateFromLocalDay(startDay).getTime();
  const endMs = utcDateFromLocalDay(endDay).getTime();
  if (startMs > endMs) return days;
  const count = Math.round((endMs - startMs) / DAY_MS);
  for (let index = 0; index <= count; index += 1) {
    days.push(current);
    current = addLocalDays(current, 1);
  }
  return days;
}
