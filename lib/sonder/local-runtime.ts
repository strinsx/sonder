import { FakePushProvider } from "./fake-push";
import {
  createContentProvider,
  type ContentProvider,
} from "./providers";
import { createSonderService, type SonderService } from "./service";
import { MemoryRepository } from "./memory-repository";

export type LocalDuplicateIdea = {
  hook: string;
  angle: string;
};

type LocalGenerationSeam = {
  duplicateNextReplacement?: LocalDuplicateIdea;
  duplicateNextDeckCard?: LocalDuplicateIdea;
};

type LocalRuntimeGlobal = typeof globalThis & {
  __sonderLocalRepository?: MemoryRepository;
  __sonderLocalService?: SonderService;
  __sonderLocalPushProvider?: FakePushProvider;
  __sonderLocalNowOverride?: string;
  __sonderLocalGenerationSeam?: LocalGenerationSeam;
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

function readDuplicateIdea(value: unknown): LocalDuplicateIdea | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.hook !== "string" || typeof input.angle !== "string") {
    return null;
  }
  const hook = input.hook.trim();
  const angle = input.angle.trim();
  if (!hook || !angle) return null;
  return { hook, angle };
}

/**
 * Local/e2e-only seam used to force one near-duplicate generation so the
 * embedding guard's regeneration path can be verified through the real UI.
 * Only reachable when local mode + SONDER_E2E_RESET are active.
 */
export function setLocalGenerationSeam(input: unknown): LocalGenerationSeam {
  const globalStore = getGlobal();
  const body =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const seam: LocalGenerationSeam = {};
  if ("duplicateNextReplacement" in body) {
    if (body.duplicateNextReplacement === null) {
      delete seam.duplicateNextReplacement;
    } else {
      const duplicate = readDuplicateIdea(body.duplicateNextReplacement);
      if (duplicate) seam.duplicateNextReplacement = duplicate;
    }
  }
  if ("duplicateNextDeckCard" in body) {
    if (body.duplicateNextDeckCard === null) {
      delete seam.duplicateNextDeckCard;
    } else {
      const duplicate = readDuplicateIdea(body.duplicateNextDeckCard);
      if (duplicate) seam.duplicateNextDeckCard = duplicate;
    }
  }
  if (
    body.reset === true ||
    (!seam.duplicateNextReplacement && !seam.duplicateNextDeckCard)
  ) {
    delete globalStore.__sonderLocalGenerationSeam;
  } else {
    const existing = globalStore.__sonderLocalGenerationSeam ?? {};
    globalStore.__sonderLocalGenerationSeam = { ...existing, ...seam };
  }
  return { ...(globalStore.__sonderLocalGenerationSeam ?? {}) };
}

function createLocalContentProvider(): ContentProvider {
  const base = createContentProvider({ localMode: true });
  const globalStore = getGlobal();
  return {
    proposeDirections: (input) => base.proposeDirections(input),
    suggestWeeklyQuota: (input) => base.suggestWeeklyQuota(input),
    embedText: (text) => base.embedText(text),
    generateDeck: async (input) => {
      const cards = await base.generateDeck(input);
      const duplicate = globalStore.__sonderLocalGenerationSeam?.duplicateNextDeckCard;
      if (duplicate) {
        delete globalStore.__sonderLocalGenerationSeam?.duplicateNextDeckCard;
        if (cards.length > 0) {
          return cards.map((card, index) =>
            index === 0
              ? { ...card, hook: duplicate.hook, angle: duplicate.angle }
              : card,
          );
        }
      }
      return cards;
    },
    generateReplacement: async (input) => {
      const card = await base.generateReplacement(input);
      const duplicate =
        globalStore.__sonderLocalGenerationSeam?.duplicateNextReplacement;
      if (duplicate) {
        delete globalStore.__sonderLocalGenerationSeam
          ?.duplicateNextReplacement;
        return { ...card, hook: duplicate.hook, angle: duplicate.angle };
      }
      return card;
    },
  };
}

export function getLocalService(): SonderService {
  const globalStore = getGlobal();
  if (!globalStore.__sonderLocalService) {
    globalStore.__sonderLocalService = createSonderService({
      repo: getLocalRepository(),
      provider: createLocalContentProvider(),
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
  delete globalStore.__sonderLocalGenerationSeam;
}
