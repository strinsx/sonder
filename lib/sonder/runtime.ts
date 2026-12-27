import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isLocalMode } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { getLocalService } from "./local-runtime";
import { createContentProvider } from "./providers";
import { createPushProvider } from "./push";
import { SupabaseRepository } from "./supabase-repository";
import { createSonderService, type SonderService } from "./service";

/**
 * Server-only runtime resolver: process-global MemoryRepository in local
 * mode, RLS-scoped SupabaseRepository in production.
 */
export async function getSonderService(): Promise<SonderService> {
  if (isLocalMode()) {
    return getLocalService();
  }
  const client = await createSupabaseServerClient();
  return createSonderService({
    repo: new SupabaseRepository(client),
    provider: createContentProvider({ localMode: false }),
    push: createPushProvider({ localMode: false }),
  });
}

/**
 * Server-only runtime for scheduled jobs (finalization, and later push
 * reminders): local mode uses the shared in-memory runtime, production uses a
 * service-role Supabase client that can read across every Creator.
 */
export async function getScheduledSonderService(): Promise<SonderService> {
  if (isLocalMode()) {
    return getLocalService();
  }
  return createSonderService({
    repo: new SupabaseRepository(getSupabaseAdminClient()),
    provider: createContentProvider({ localMode: false }),
    push: createPushProvider({ localMode: false }),
  });
}
