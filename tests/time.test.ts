import { describe, expect, it } from "vitest";

import {
  addLocalDays,
  formatLocalDate,
  isoWeekRange,
  isValidTimeZone,
  localDayString,
  mondayOfWeek,
  nextLocalMidnight,
  weekDays,
} from "@/lib/sonder/time";

describe("Intl-based Local Day time helpers", () => {
  it("computes the Local Day in the supplied timezone", () => {
    const instant = new Date("2026-01-15T03:00:00.000Z");
    expect(localDayString(instant, "America/Los_Angeles")).toBe("2026-01-14");
    expect(localDayString(instant, "UTC")).toBe("2026-01-15");
    expect(localDayString(instant, "Asia/Tokyo")).toBe("2026-01-15");
  });

  it("finds the next local midnight across standard and daylight-saving offsets", () => {
    expect(
      nextLocalMidnight(
        new Date("2026-01-15T10:00:00.000Z"),
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-01-16T05:00:00.000Z");

    // New York springs forward on 2026-03-08.
    expect(
      nextLocalMidnight(
        new Date("2026-03-07T12:00:00.000Z"),
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-03-08T05:00:00.000Z");
    expect(
      nextLocalMidnight(
        new Date("2026-03-08T12:00:00.000Z"),
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-03-09T04:00:00.000Z");

    // London is on British Summer Time in June.
    expect(
      nextLocalMidnight(
        new Date("2026-06-10T12:00:00.000Z"),
        "Europe/London",
      ).toISOString(),
    ).toBe("2026-06-10T23:00:00.000Z");
  });

  it("adds Local Days and computes Monday-Sunday weeks", () => {
    expect(addLocalDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addLocalDays("2025-12-31", 1)).toBe("2026-01-01");
    expect(addLocalDays("2026-01-01", -1)).toBe("2025-12-31");

    expect(mondayOfWeek("2026-01-15")).toBe("2026-01-12");
    expect(mondayOfWeek("2026-01-18")).toBe("2026-01-12");
    expect(mondayOfWeek("2026-01-12")).toBe("2026-01-12");

    expect(weekDays("2026-01-15")).toEqual([
      "2026-01-12",
      "2026-01-13",
      "2026-01-14",
      "2026-01-15",
      "2026-01-16",
      "2026-01-17",
      "2026-01-18",
    ]);
    expect(isoWeekRange("2026-01-15")).toEqual({
      start: "2026-01-12",
      end: "2026-01-18",
    });
  });

  it("validates IANA timezones and formats Local Days", () => {
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(formatLocalDate("2026-01-15")).toBe("Thursday, January 15");
  });
});
