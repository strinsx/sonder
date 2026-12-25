import { FakePushProvider } from "./fake-push";
import { createContentProvider } from "./providers";
import { createSonderService, type SonderService } from "./service";
import { MemoryRepository } from "./memory-repository";

type LocalRuntimeGlobal = typeof globalThis & {
  __sonderLocalRepository?: MemoryRepository;
  __sonderLocalService?: SonderService;
  __sonderLocalPushProvider?: FakePushProvider;
  __sonderLocalNowOverride?: string;
};

function getGlobal(): LocalRuntimeGlobal {
  return globalThis as LocalRuntimeGlobal;
}

export function getLocalNow(): Date {
  const override = getGlobal().__sonderLocalNowOverride;
  if (override) {
    const parsed = new Date(override);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export function setLocalNow(value: string | null): Date {
  const store = getGlobal();
  if (value === null) {
    delete store.__sonderLocalNowOverride;
    return getLocalNow();
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid local clock timestamp.");
  }
  store.__sonderLocalNowOverride = parsed.toISOString();
  return parsed;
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

export function getLocalPushProvider(): FakePushProvider {
  const globalStore = getGlobal();
  if (!globalStore.__sonderLocalPushProvider) {
    globalStore.__sonderLocalPushProvider = new FakePushProvider({
      clock: () => getLocalNow(),
    });
  }
  return globalStore.__sonderLocalPushProvider;
}

export function getLocalService(): SonderService {
  const globalStore = getGlobal();
  if (!globalStore.__sonderLocalService) {
    globalStore.__sonderLocalService = createSonderService({
      repo: getLocalRepository(),
      provider: createContentProvider({ localMode: true }),
      push: getLocalPushProvider(),
      clock: () => getLocalNow(),
    });
  }
  return globalStore.__sonderLocalService;
}

export function resetLocalRuntime(): void {
  const globalStore = getGlobal();
  delete globalStore.__sonderLocalService;
  delete globalStore.__sonderLocalRepository;
  delete globalStore.__sonderLocalPushProvider;
  delete globalStore.__sonderLocalNowOverride;
}
