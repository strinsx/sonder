import { createContentProvider } from "./providers";
import { createSonderService, type SonderService } from "./service";
import { MemoryRepository } from "./memory-repository";

type LocalRuntimeGlobal = typeof globalThis & {
  __sonderLocalRepository?: MemoryRepository;
  __sonderLocalService?: SonderService;
};

function getGlobal(): LocalRuntimeGlobal {
  return globalThis as LocalRuntimeGlobal;
}

/**
 * Process-global MemoryRepository used only by the local/e2e auth seam.
 * Production always resolves to SupabaseRepository.
 */
export function getLocalRepository(): MemoryRepository {
  const globalStore = getGlobal();
  if (!globalStore.__sonderLocalRepository) {
    globalStore.__sonderLocalRepository = new MemoryRepository();
  }
  return globalStore.__sonderLocalRepository;
}

export function getLocalService(): SonderService {
  const globalStore = getGlobal();
  if (!globalStore.__sonderLocalService) {
    globalStore.__sonderLocalService = createSonderService({
      repo: getLocalRepository(),
      provider: createContentProvider({ localMode: true }),
    });
  }
  return globalStore.__sonderLocalService;
}

export function resetLocalRuntime(): void {
  const globalStore = getGlobal();
  delete globalStore.__sonderLocalService;
  delete globalStore.__sonderLocalRepository;
}
