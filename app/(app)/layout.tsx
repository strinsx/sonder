import type { ReactNode } from "react";

import { AppShell } from "@/components/sonder/app-shell";
import { SoftInstallPrompt } from "@/components/sonder/soft-install-prompt";
import { requireOnboardedProfile } from "@/lib/auth";

export const instant = false;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requireOnboardedProfile();
  return (
    <AppShell user={user}>
      <SoftInstallPrompt />
      {children}
    </AppShell>
  );
}
