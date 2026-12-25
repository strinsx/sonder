"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { reportTimezoneAction } from "@/app/actions/today";

function browserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone && timezone.trim().length > 0 ? timezone : "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * Keeps the Journal aligned with the Creator's device Local Day, matching the
 * Today workspace. When the reported device timezone differs from the profile
 * snapshot, persist it and refresh the server-rendered Journal.
 */
export function JournalTimezoneSync({
  initialTimezone,
}: {
  initialTimezone: string;
}) {
  const router = useRouter();
  const syncingRef = useRef(false);

  useEffect(() => {
    const timezone = browserTimezone();
    if (!timezone || timezone === initialTimezone || syncingRef.current) {
      return;
    }
    syncingRef.current = true;
    let cancelled = false;

    async function syncTimezone() {
      try {
        const result = await reportTimezoneAction(timezone);
        if (!cancelled && result.ok) {
          router.refresh();
        }
      } catch {
        // Keep the server-rendered Journal; Today will still report the
        // browser timezone on the next visit.
      } finally {
        syncingRef.current = false;
      }
    }

    void syncTimezone();
    return () => {
      cancelled = true;
    };
  }, [initialTimezone, router]);

  return null;
}
