import type { Metadata } from "next";

import { TodayWorkspace } from "@/components/sonder/today-workspace";
import { requireOnboardedProfile } from "@/lib/auth";
import { getSonderService } from "@/lib/sonder/runtime";

export const metadata: Metadata = {
  title: "Today",
};

export const instant = false;

export default async function TodayPage() {
  const { user, profile } = await requireOnboardedProfile();
  const service = await getSonderService();
  const initialState = await service.getTodayState(user.id, {
    timezone: profile.timezone ?? "UTC",
  });

  return <TodayWorkspace initialState={initialState} />;
}
