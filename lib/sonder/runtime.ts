import { isLocalMode } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { getLocalService } from "./local-runtime";
import { createContentProvider } from "./providers";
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
  });
}
