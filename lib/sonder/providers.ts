import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
} from "./errors";
import {
  DEFAULT_GEMINI_MODEL,
  GeminiContentProvider,
} from "./gemini";
import {
  GOAL_LABELS,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  type ContentDirectionDraft,
  type GoalId,
  type OnboardingAnswers,
  type SupportedLanguage,
  type WeeklyQuotaSuggestion,
} from "./types";

export {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
};
export { DEFAULT_GEMINI_MODEL, GeminiContentProvider };
export type { WeeklyQuotaSuggestion } from "./types";

export type DirectionProposalInput = {
  answers: OnboardingAnswers;
  language: SupportedLanguage;
  platforms: string[];
  goal: GoalId | "";
};

export type WeeklyQuotaSuggestionInput = {
  platforms: string[];
  goal: GoalId | "";
};

/**
 * Provider-agnostic content generation boundary. Direction proposals and
 * Weekly Quota suggestions share the same seam; deck cards and embeddings
 * join it in later tickets.
 */
export interface ContentProvider {
  proposeDirections(
    input: DirectionProposalInput,
  ): Promise<ContentDirectionDraft[]>;
  suggestWeeklyQuota(
    input: WeeklyQuotaSuggestionInput,
  ): Promise<WeeklyQuotaSuggestion>;
}

const QUOTA_BY_GOAL: Record<GoalId, number> = {
  audience: 4,
  authority: 3,
  educate: 4,
  entertain: 5,
  community: 4,
  customers: 2,
};

/**
 * Deterministic Weekly Quota suggestion shared by the local/e2e provider and
 * used as the fallback when a provider returns an invalid suggestion.
 */
export function suggestDeterministicWeeklyQuota(
  input: WeeklyQuotaSuggestionInput,
): WeeklyQuotaSuggestion {
  const base = input.goal ? QUOTA_BY_GOAL[input.goal] : 3;
  const platforms = new Set(
    input.platforms
      .map((platform) => platform.trim())
      .filter((platform) => platform.length > 0),
  );
  let suggested = base;
  if (platforms.size >= 4) {
    suggested = Math.min(WEEKLY_QUOTA_MAX, base + 1);
  } else if (platforms.size === 1) {
    suggested = Math.max(WEEKLY_QUOTA_MIN, base - 1);
  }
  const goalLabel = input.goal ? GOAL_LABELS[input.goal] : "your goal";
  const noun = platforms.size === 1 ? "platform" : "platforms";
  return {
    suggested: Math.min(WEEKLY_QUOTA_MAX, Math.max(WEEKLY_QUOTA_MIN, suggested)),
    reason: `Suggested for ${goalLabel} across ${platforms.size} ${noun}.`,
  };
}

export type DeterministicContentProviderOptions = {
  /** Small delay so local/e2e loading states are observable. */
  delayMs?: number;
  sleep?: (delayMs: number) => Promise<void>;
};

const DETERMINISTIC_DIRECTIONS: Record<
  SupportedLanguage,
  readonly ContentDirectionDraft[]
> = {
  English: [
    {
      name: "Behind the Work",
      description:
        "Process notes, decisions, and lessons from your day-to-day work.",
    },
    {
      name: "Practical Playbooks",
      description:
        "Step-by-step lessons your audience can apply right away.",
    },
    {
      name: "Field Notes",
      description:
        "Observations and small experiments that build your point of view.",
    },
    {
      name: "Audience Questions",
      description:
        "Answers to the questions your audience is already asking.",
    },
  ],
  Spanish: [
    {
      name: "Detrás del trabajo",
      description:
        "Notas de proceso, decisiones y aprendizajes de tu trabajo diario.",
    },
    {
      name: "Guías prácticas",
      description:
        "Lecciones paso a paso que tu audiencia puede aplicar de inmediato.",
    },
    {
      name: "Notas de campo",
      description:
        "Observaciones y pequeños experimentos que construyen tu punto de vista.",
    },
    {
      name: "Preguntas de la audiencia",
      description:
        "Respuestas a las preguntas que tu audiencia ya está haciendo.",
    },
  ],
  French: [
    {
      name: "Coulisses du métier",
      description:
        "Notes de processus, décisions et leçons de votre travail quotidien.",
    },
    {
      name: "Guides pratiques",
      description:
        "Des leçons étape par étape que votre audience peut appliquer tout de suite.",
    },
    {
      name: "Carnet de terrain",
      description:
        "Observations et petites expériences qui affirment votre point de vue.",
    },
    {
      name: "Questions du public",
      description:
        "Des réponses aux questions que votre audience se pose déjà.",
    },
  ],
  German: [
    {
      name: "Hinter den Kulissen",
      description:
        "prozessnotizen, Entscheidungen und Erkenntnisse aus deiner täglichen Arbeit.",
    },
    {
      name: "Praxisleitfäden",
      description:
        "Schritt-für-Schritt-Lektionen, die dein Publikum sofort anwenden kann.",
    },
    {
      name: "Feldnotizen",
      description:
        "Beobachtungen und kleine Experimente, die deine Perspektive schärfen.",
    },
    {
      name: "Fragen deines Publikums",
      description:
        "Antworten auf die Fragen, die dein Publikum bereits stellt.",
    },
  ],
  Portuguese: [
    {
      name: "Por trás do trabalho",
      description:
        "Notas de processo, decisões e aprendizados do seu trabalho diário.",
    },
    {
      name: "Guias práticos",
      description:
        "Lições passo a passo que sua audiência pode aplicar imediatamente.",
    },
    {
      name: "Notas de campo",
      description:
        "Observações e pequenos experimentos que constroem seu ponto de vista.",
    },
    {
      name: "Perguntas da audiência",
      description:
        "Respostas às perguntas que sua audiência já está fazendo.",
    },
  ],
  Italian: [
    {
      name: "Dietro il lavoro",
      description:
        "Note di processo, decisioni e lezioni dal tuo lavoro quotidiano.",
    },
    {
      name: "Guide pratiche",
      description:
        "Lezioni passo passo che il tuo pubblico può applicare subito.",
    },
    {
      name: "Note sul campo",
      description:
        "Osservazioni e piccoli esperimenti che costruiscono il tuo punto di vista.",
    },
    {
      name: "Domande del pubblico",
      description:
        "Risposte alle domande che il tuo pubblico sta già facendo.",
    },
  ],
  Japanese: [
    {
      name: "仕事の舞台裏",
      description: "日々の仕事におけるプロセス、判断、学びの記録。",
    },
    {
      name: "実践ガイド",
      description: "読者がすぐに試せるステップごとのレッスン。",
    },
    {
      name: "現場ノート",
      description: "視点を育てる観察と小さな実験の記録。",
    },
    {
      name: "読者の質問",
      description: "読者がすでに抱いている疑問への回答。",
    },
  ],
  Hindi: [
    {
      name: "काम के पीछे",
      description: "रोज़ के काम की प्रक्रिया, फ़ैसले और सीख की नोट्स।",
    },
    {
      name: "व्यावहारिक गाइड",
      description: "आपकी ऑडियंस तुरंत लागू कर सके ऐसे चरण-दर-चरण सबक।",
    },
    {
      name: "फ़ील्ड नोट्स",
      description: "आपका नज़रिया बनाने वाले अवलोकन और छोटे प्रयोग।",
    },
    {
      name: "ऑडियंस के सवाल",
      description: "आपकी ऑडियंस जो सवाल पहले से पूछ रही है, उनके जवाब।",
    },
  ],
  Arabic: [
    {
      name: "خلف الكواليس",
      description: "ملاحظات وقرارات ودروس من عملك اليومي.",
    },
    {
      name: "أدلة عملية",
      description: "دروس خطوة بخطوة يمكن لجمهورك تطبيقها فورًا.",
    },
    {
      name: "ملاحظات ميدانية",
      description: "ملاحظات وتجارب صغيرة تبني وجهة نظرك.",
    },
    {
      name: "أسئلة الجمهور",
      description: "إجابات عن الأسئلة التي يطرحها جمهورك بالفعل.",
    },
  ],
  "Chinese (Simplified)": [
    {
      name: "工作幕后",
      description: "日常工作中的过程记录、决策与经验教训。",
    },
    {
      name: "实用指南",
      description: "受众可以立即应用的循序渐进的课程。",
    },
    {
      name: "现场笔记",
      description: "塑造你独特视角的观察与小实验。",
    },
    {
      name: "受众问题",
      description: "回答受众已经在提出的问题。",
    },
  ],
};

/**
 * Local/e2e provider with deterministic, plausible Content Directions. It uses
 * the same interface as Gemini and never touches the network.
 */
export class DeterministicContentProvider implements ContentProvider {
  private readonly delayMs: number;
  private readonly sleep: (delayMs: number) => Promise<void>;

  constructor(options: DeterministicContentProviderOptions = {}) {
    this.delayMs = Math.max(0, options.delayMs ?? 0);
    this.sleep =
      options.sleep ??
      ((ms) =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, ms);
        }));
  }

  async proposeDirections(
    input: DirectionProposalInput,
  ): Promise<ContentDirectionDraft[]> {
    if (this.delayMs > 0) {
      await this.sleep(this.delayMs);
    }
    const directions =
      DETERMINISTIC_DIRECTIONS[input.language] ?? DETERMINISTIC_DIRECTIONS.English;
    return directions.map((direction) => ({ ...direction }));
  }

  async suggestWeeklyQuota(
    input: WeeklyQuotaSuggestionInput,
  ): Promise<WeeklyQuotaSuggestion> {
    if (this.delayMs > 0) {
      await this.sleep(this.delayMs);
    }
    return suggestDeterministicWeeklyQuota(input);
  }
}

export type CreateContentProviderOptions = {
  localMode?: boolean;
  deterministicDelayMs?: number;
};

/**
 * Select the runtime ContentProvider. Local/e2e mode and missing Gemini
 * credentials use the deterministic provider; production uses Gemini.
 */
export function createContentProvider(
  options: CreateContentProviderOptions = {},
): ContentProvider {
  const localMode = options.localMode ?? false;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (localMode || !apiKey) {
    return new DeterministicContentProvider({
      delayMs:
        options.deterministicDelayMs ?? (localMode ? 400 : 0),
    });
  }
  return new GeminiContentProvider({
    apiKey,
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  });
}
