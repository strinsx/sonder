import type { ReactNode } from "react";

import { AppShell } from "@/components/sonder/app-shell";
import { requireOnboardedProfile } from "@/lib/auth";
import { getSonderService } from "@/lib/sonder/runtime";

export const instant = false;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requireOnboardedProfile();
  const service = await getSonderService();
  const activeCommitment = await service.getActiveCommitment(user.id);
  return (
    <AppShell user={user} activeCommitment={activeCommitment}>
      {children}
    </AppShell>
  );
}
