import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
} from "./errors";
import {
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  DEFAULT_GEMINI_MODEL,
  GeminiContentProvider,
} from "./gemini";
import {
  buildDeterministicEmbedding,
  cosineSimilarity,
  ideaEmbeddingText,
  normalizedCosineSimilarity,
} from "./embeddings";
import {
  GOAL_LABELS,
  MAX_DECK_CARDS,
  WEEKLY_QUOTA_MAX,
  WEEKLY_QUOTA_MIN,
  formatsForPlatform,
  type ContentDirectionDraft,
  type ContentFormat,
  type GeneratedIdeaCard,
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
export {
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  DEFAULT_GEMINI_MODEL,
  GeminiContentProvider,
};
export {
  buildDeterministicEmbedding,
  cosineSimilarity,
  normalizedCosineSimilarity,
};
export type { EmbeddingSimilarity } from "./embeddings";
export type { WeeklyQuotaSuggestion } from "./types";

export type DirectionProposalContext = {
  name: string;
  description: string;
};

export type DirectionProposalInput = {
  answers: OnboardingAnswers;
  language: SupportedLanguage;
  platforms: string[];
  goal: GoalId | "";
  mode?: "onboarding" | "refresh";
  currentAnswers?: OnboardingAnswers;
  activeDirections?: DirectionProposalContext[];
  retiredDirections?: DirectionProposalContext[];
};

export type WeeklyQuotaSuggestionInput = {
  platforms: string[];
  goal: GoalId | "";
};

export type DeckDirectionInput = {
  id: string;
  name: string;
  description: string;
};

export type RecentIdeaHistoryInput = {
  hook: string;
  directionName: string;
};

export type RecentIdeaDetailInput = {
  hook: string;
  angle: string;
  directionName: string;
};

export type GenerateDeckInput = {
  answers: OnboardingAnswers;
  language: SupportedLanguage;
  directions: DeckDirectionInput[];
  platforms: string[];
  goal: GoalId | "";
  targetCount: number;
  recentHistory?: RecentIdeaHistoryInput[];
  /** Optional structured history used only by deterministic local providers. */
  historicalIdeas?: RecentIdeaDetailInput[];
};

export type GenerateReplacementInput = {
  answers: OnboardingAnswers;
  language: SupportedLanguage;
  directions: DeckDirectionInput[];
  direction: {
    id: string;
    name: string;
    description: string;
  };
  platforms: string[];
  goal: GoalId | "";
  recentHistory?: RecentIdeaHistoryInput[];
  excludedHooks?: string[];
  /** Optional structured history used only by deterministic local providers. */
  historicalIdeas?: RecentIdeaDetailInput[];
};

/**
 * Provider-agnostic content generation boundary. Direction proposals, Weekly
 * Quota suggestions, and Deck generation share the same seam.
 */
export interface ContentProvider {
  proposeDirections(
    input: DirectionProposalInput,
  ): Promise<ContentDirectionDraft[]>;
  suggestWeeklyQuota(
    input: WeeklyQuotaSuggestionInput,
  ): Promise<WeeklyQuotaSuggestion>;
  generateDeck(input: GenerateDeckInput): Promise<GeneratedIdeaCard[]>;
  generateReplacement(
    input: GenerateReplacementInput,
  ): Promise<GeneratedIdeaCard>;
  embedText(text: string): Promise<number[]>;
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

const DETERMINISTIC_REFRESH_DIRECTIONS: Record<
  SupportedLanguage,
  readonly ContentDirectionDraft[]
> = {
  English: [
    {
      name: "Studio Notes",
      description: "Short reflections and decisions from ongoing projects.",
    },
    {
      name: "How-To Sessions",
      description: "Practical walkthroughs the audience can try today.",
    },
    {
      name: "Lessons Learned",
      description: "Honest takeaways from mistakes, experiments, and iterations.",
    },
    {
      name: "Behind the Scenes",
      description: "The routines, tools, and choices behind the work.",
    },
  ],
  Spanish: [
    {
      name: "Notas de estudio",
      description: "Reflexiones breves y decisiones de proyectos en curso.",
    },
    {
      name: "Sesiones prácticas",
      description: "Recorridos prácticos que tu audiencia puede probar hoy.",
    },
    {
      name: "Lecciones aprendidas",
      description: "Aprendizajes honestos de errores, experimentos e iteraciones.",
    },
    {
      name: "Detrás de escena",
      description: "Las rutinas, herramientas y decisiones detrás del trabajo.",
    },
  ],
  French: [
    {
      name: "Notes d'atelier",
      description: "Réflexions courtes et décisions issues de projets en cours.",
    },
    {
      name: "Sessions pratiques",
      description: "Des pas-à-pas concrets que votre audience peut tester aujourd'hui.",
    },
    {
      name: "Leçons apprises",
      description: "Retours honnêtes sur les erreurs, expériences et itérations.",
    },
    {
      name: "Dans les coulisses",
      description: "Les routines, outils et choix derrière le travail.",
    },
  ],
  German: [
    {
      name: "Ateliernotizen",
      description: "Kurze Gedanken und Entscheidungen aus laufenden Projekten.",
    },
    {
      name: "Praxissitzungen",
      description: "Konkrete Anleitungen, die Ihr Publikum heute ausprobieren kann.",
    },
    {
      name: "Gelernte Lektionen",
      description: "Ehrliche Erkenntnisse aus Fehlern, Experimenten und Iterationen.",
    },
    {
      name: "Hinter den Kulissen",
      description: "Routinen, Werkzeuge und Entscheidungen hinter der Arbeit.",
    },
  ],
  Portuguese: [
    {
      name: "Notas de estúdio",
      description: "Reflexões curtas e decisões de projetos em andamento.",
    },
    {
      name: "Sessões práticas",
      description: "Passo a passo prático que sua audiência pode testar hoje.",
    },
    {
      name: "Lições aprendidas",
      description: "Aprendizados honestos de erros, experimentos e iterações.",
    },
    {
      name: "Nos bastidores",
      description: "As rotinas, ferramentas e escolhas por trás do trabalho.",
    },
  ],
  Italian: [
    {
      name: "Note di studio",
      description: "Riflessioni brevi e decisioni da progetti in corso.",
    },
    {
      name: "Sessioni pratiche",
      description: "Percorsi pratici che il tuo pubblico può provare oggi.",
    },
    {
      name: "Lezioni imparate",
      description: "Spunti onesti da errori, esperimenti e iterazioni.",
    },
    {
      name: "Dietro le quinte",
      description: "Routine, strumenti e scelte dietro il lavoro.",
    },
  ],
  Japanese: [
    {
      name: "スタジオノート",
      description: "進行中のプロジェクトからの短い振り返りと判断の記録。",
    },
    {
      name: "実践セッション",
      description: "読者が今日試せる具体的な手順の解説。",
    },
    {
      name: "学んだ教訓",
      description: "失敗や実験、試行錯誤から得た正直な学び。",
    },
    {
      name: "舞台裏",
      description: "仕事を支える日々の習慣、道具、選択肢。",
    },
  ],
  Hindi: [
    {
      name: "स्टूडियो नोट्स",
      description: "चल रही परियोजनाओं से छोटे विचार और निर्णय।",
    },
    {
      name: "व्यावहारिक सत्र",
      description: "आज ही आज़माने योग्य व्यावहारिक चरण-दर-चरण मार्गदर्शन।",
    },
    {
      name: "सीखे गए सबक",
      description: "गलतियों, प्रयोगों और दोहराव से मिली ईमानदार सीख।",
    },
    {
      name: "पर्दे के पीछे",
      description: "काम के पीछे की दिनचर्या, औज़ार और फ़ैसले।",
    },
  ],
  Arabic: [
    {
      name: "ملاحظات الاستوديو",
      description: "تأملات قصيرة وقرارات من مشاريع جارية.",
    },
    {
      name: "جلسات عملية",
      description: "خطوات تطبيقية يمكن لجمهورك تجربتها اليوم.",
    },
    {
      name: "دروس مستفادة",
      description: "خلاصات صادقة من الأخطاء والتجارب والتحسينات.",
    },
    {
      name: "خلف الكواليس",
      description: "الروتين والأدوات والخيارات وراء العمل.",
    },
  ],
  "Chinese (Simplified)": [
    {
      name: "工作室笔记",
      description: "来自进行中项目的简短思考与决策记录。",
    },
    {
      name: "实践课堂",
      description: "受众今天就能尝试的实用分步讲解。",
    },
    {
      name: "经验教训",
      description: "从错误、实验和反复打磨中得到的真诚收获。",
    },
    {
      name: "幕后故事",
      description: "工作背后的日常习惯、工具与选择。",
    },
  ],
};

type DeckTemplates = {
  hooks: readonly string[];
  angles: readonly string[];
};

const DETERMINISTIC_DECK_TEMPLATES: Record<SupportedLanguage, DeckTemplates> = {
  English: {
    hooks: [
      "The {direction} habit I wish I had started sooner",
      "What nobody tells you about {direction}",
      "A five-minute {direction} routine that actually sticks",
      "Three mistakes I made with {direction} — and how I fixed them",
      "Behind the scenes of my {direction} process",
      "The one question to ask before your next {direction} experiment",
      "How I turned a small {direction} win into a repeatable system",
    ],
    angles: [
      "A short, concrete walkthrough of the steps, tools, and decision points behind this idea.",
      "Share one specific lesson from your own work, then show the audience how to apply it today.",
      "Contrast the common approach with a simpler alternative, using a real example to make the difference clear.",
      "Tell the story of a small experiment: what you tried, what changed, and what you would do next.",
    ],
  },
  Spanish: {
    hooks: [
      "El hábito de {direction} que ojalá hubiera empezado antes",
      "Lo que nadie te cuenta sobre {direction}",
      "Una rutina de cinco minutos para {direction} que sí funciona",
      "Tres errores que cometí con {direction} y cómo los corregí",
      "Así es mi proceso de {direction} por dentro",
      "La pregunta clave antes de tu próximo experimento de {direction}",
      "Cómo convertí un pequeño logro de {direction} en un sistema repetible",
    ],
    angles: [
      "Un recorrido breve y concreto por los pasos, herramientas y decisiones detrás de esta idea.",
      "Comparte una lección concreta de tu propio trabajo y muestra cómo aplicarla hoy.",
      "Contrasta el enfoque habitual con una alternativa más simple usando un ejemplo real.",
      "Cuenta la historia de un pequeño experimento: qué probaste, qué cambió y qué harías después.",
    ],
  },
  French: {
    hooks: [
      "L'habitude {direction} que j'aurais aimé commencer plus tôt",
      "Ce que personne ne vous dit sur {direction}",
      "Une routine de cinq minutes pour {direction} qui tient vraiment",
      "Trois erreurs que j'ai faites avec {direction} — et comment je les ai corrigées",
      "Dans les coulisses de mon processus de {direction}",
      "La question à se poser avant votre prochaine expérience de {direction}",
      "Comment j'ai transformé une petite victoire de {direction} en système reproductible",
    ],
    angles: [
      "Un aperçu court et concret des étapes, outils et décisions derrière cette idée.",
      "Partagez une leçon précise de votre travail, puis montrez comment l'appliquer dès aujourd'hui.",
      "Comparez l'approche habituelle à une alternative plus simple avec un exemple réel.",
      "Racontez une petite expérience : ce que vous avez essayé, ce qui a changé et la suite.",
    ],
  },
  German: {
    hooks: [
      "Die Gewohnheit rund um {direction}, die ich früher hätte beginnen sollen",
      "Was Ihnen niemand über {direction} erzählt",
      "Eine Fünf-Minuten-Routine für {direction}, die wirklich hält",
      "Drei Fehler bei {direction} — und wie ich sie behoben habe",
      "Ein Blick hinter die Kulissen meines {direction}-Prozesses",
      "Die eine Frage vor Ihrem nächsten {direction}-Experiment",
      "Wie aus einem kleinen Erfolg bei {direction} ein wiederholbares System wurde",
    ],
    angles: [
      "Ein kurzer, konkreter Einblick in Schritte, Werkzeuge und Entscheidungen hinter dieser Idee.",
      "Teilen Sie eine konkrete Lektion aus Ihrer Arbeit und zeigen Sie, wie man sie heute anwendet.",
      "Stellen Sie den üblichen Ansatz einer einfacheren Alternative mit einem echten Beispiel gegenüber.",
      "Erzählen Sie von einem kleinen Experiment: was Sie versucht haben, was sich geändert hat und wie es weitergeht.",
    ],
  },
  Portuguese: {
    hooks: [
      "O hábito de {direction} que eu gostaria de ter começado antes",
      "O que ninguém conta sobre {direction}",
      "Uma rotina de cinco minutos para {direction} que realmente funciona",
      "Três erros que cometi com {direction} — e como corrigi",
      "Nos bastidores do meu processo de {direction}",
      "A pergunta certa antes do seu próximo experimento de {direction}",
      "Como transformei uma pequena vitória de {direction} em um sistema repetível",
    ],
    angles: [
      "Um panorama curto e concreto das etapas, ferramentas e decisões por trás desta ideia.",
      "Compartilhe uma lição específica do seu trabalho e mostre como aplicá-la hoje.",
      "Compare a abordagem comum com uma alternativa mais simples usando um exemplo real.",
      "Conte a história de um pequeno experimento: o que você testou, o que mudou e o próximo passo.",
    ],
  },
  Italian: {
    hooks: [
      "L'abitudine di {direction} che avrei voluto iniziare prima",
      "Quello che nessuno ti dice su {direction}",
      "Una routine di cinque minuti per {direction} che funziona davvero",
      "Tre errori che ho fatto con {direction} — e come li ho risolti",
      "Dietro le quinte del mio processo di {direction}",
      "La domanda giusta prima del tuo prossimo esperimento di {direction}",
      "Come ho trasformato una piccola vittoria di {direction} in un sistema ripetibile",
    ],
    angles: [
      "Una panoramica breve e concreta di passaggi, strumenti e decisioni dietro questa idea.",
      "Condividi una lezione specifica del tuo lavoro e mostra come applicarla oggi.",
      "Confronta l'approccio comune con un'alternativa più semplice usando un esempio reale.",
      "Racconta un piccolo esperimento: cosa hai provato, cosa è cambiato e il passo successivo.",
    ],
  },
  Japanese: {
    hooks: [
      "もっと早く始めればよかった{direction}の習慣",
      "{direction}について誰も教えてくれないこと",
      "本当に続く{direction}の5分ルーティン",
      "{direction}でやった3つの失敗と直し方",
      "私の{direction}プロセスの舞台裏",
      "次の{direction}実験の前に問いかけたいこと",
      "小さな{direction}の成功を再現できる仕組みに変えた方法",
    ],
    angles: [
      "このアイデアの手順、道具、判断を短く具体的に紹介します。",
      "自分の仕事から得た具体的な学びを共有し、今日からどう使えるかを示します。",
      "よくある方法と、よりシンプルな代替案を実例で比べます。",
      "小さな実験の話をします。試したこと、変わったこと、次の一歩を伝えます。",
    ],
  },
  Hindi: {
    hooks: [
      "{direction} की वह आदत जो मैंने पहले शुरू कर ली होती",
      "{direction} के बारे में वह बात जो कोई नहीं बताता",
      "{direction} के लिए पाँच मिनट की ऐसी दिनचर्या जो वाकई टिकती है",
      "{direction} में मेरी तीन गलतियाँ — और उन्हें सुधारने का तरीका",
      "मेरी {direction} प्रक्रिया के पीछे की कहानी",
      "अगले {direction} प्रयोग से पहले पूछा जाने वाला सवाल",
      "{direction} की एक छोटी जीत को दोहराने लायक तरीके में कैसे बदला",
    ],
    angles: [
      "इस आइडिया के पीछे के चरणों, औज़ारों और फ़ैसलों का छोटा और ठोस जायज़ा।",
      "अपने काम से एक ख़ास सीख साझा करें और दिखाएँ कि उसे आज कैसे लागू किया जाए।",
      "आम तरीके की तुलना एक सरल विकल्प से करें और असली उदाहरण से फ़र्क़ साफ़ करें।",
      "एक छोटे प्रयोग की कहानी बताएँ: क्या आज़माया, क्या बदला और अगला क़दम क्या है।",
    ],
  },
  Arabic: {
    hooks: [
      "عادة {direction} التي تمنيت لو بدأتها أبكر",
      "ما لا يخبرك به أحد عن {direction}",
      "روتين من خمس دقائق لـ{direction} يستمر فعلًا",
      "ثلاثة أخطاء وقعت فيها مع {direction} وكيف أصلحتها",
      "من وراء الكواليس في عملية {direction}",
      "السؤال الذي يستحق أن تطرحه قبل تجربتك القادمة في {direction}",
      "كيف حوّلت نجاحًا صغيرًا في {direction} إلى نظام قابل للتكرار",
    ],
    angles: [
      "نظرة سريعة وملموسة على الخطوات والأدوات والقرارات وراء هذه الفكرة.",
      "شارك درسًا محددًا من عملك ثم بيّن كيف يمكن تطبيقه اليوم.",
      "قارن بين الطريقة الشائعة وبديل أبسط باستخدام مثال واقعي.",
      "احكِ قصة تجربة صغيرة: ماذا جرّبت، وما الذي تغيّر، وما الخطوة التالية.",
    ],
  },
  "Chinese (Simplified)": {
    hooks: [
      "我希望早点开始的{direction}习惯",
      "关于{direction}没人会告诉你的事",
      "真正能坚持的{direction}五分钟日常",
      "我在{direction}上犯过的三个错误，以及怎么改的",
      "我的{direction}流程幕后",
      "下一次{direction}尝试前值得先问自己的问题",
      "我如何把{direction}的一次小成果变成可重复的方法",
    ],
    angles: [
      "简短具体地拆解这个想法背后的步骤、工具和判断。",
      "分享你工作中的一条具体经验，并说明受众今天怎样用起来。",
      "把常见做法和一个更简单的替代方案对比，用真实例子讲清差别。",
      "讲一个小尝试的故事：试了什么、有什么变化、下一步怎么做。",
    ],
  },
};

export function targetDirectionCounts(
  directionCount: number,
  targetCount: number,
): number[] {
  if (directionCount <= 0) return [];
  const base = Math.floor(targetCount / directionCount);
  const remainder = targetCount % directionCount;
  return Array.from(
    { length: directionCount },
    (_, index) => base + (index < remainder ? 1 : 0),
  );
}

/**
 * Deterministic, localized Content Idea output used by the local/e2e provider.
 * Cards are balanced across Content Directions, interleaved round-robin, and
 * spread across the selected platforms with platform-supported formats.
 */
/**
 * Deterministic, localized fresh same-direction replacement card used by the
 * local/e2e provider and fake provider defaults. Avoids hooks already present
 * in the supplied recent history so repeated Rejections keep producing new ideas.
 */
export function buildDeterministicReplacementCard(
  input: GenerateReplacementInput,
): GeneratedIdeaCard {
  const templates =
    DETERMINISTIC_DECK_TEMPLATES[input.language] ??
    DETERMINISTIC_DECK_TEMPLATES.English;
  const platforms =
    input.platforms.length > 0 ? input.platforms : ["Other"];
  const history = input.recentHistory ?? [];
  const usedHooks = new Set(
    [
      ...history.map((item) => item.hook),
      ...(input.excludedHooks ?? []),
    ].map((hook) => hook.trim().toLowerCase()),
  );
  const directionName = input.direction.name;
  const usedCount = usedHooks.size;
  const historicalEmbeddings = (input.historicalIdeas ?? []).map((idea) =>
    buildDeterministicEmbedding(ideaEmbeddingText(idea)),
  );

  const renderedHooks = templates.hooks.map((template) =>
    template.replaceAll("{direction}", directionName),
  );
  const startIndex = usedCount % renderedHooks.length;
  const preferredAngleIndex = usedCount % templates.angles.length;
  const isFreshFromHistory = (hook: string, angle: string) => {
    if (historicalEmbeddings.length === 0) return true;
    const embedding = buildDeterministicEmbedding(
      ideaEmbeddingText({ hook, angle }),
    );
    return historicalEmbeddings.every(
      (historical) => cosineSimilarity(embedding, historical) < 0.9,
    );
  };

  let hook = "";
  let angle = "";
  let found = false;
  for (
    let offset = 0;
    offset < renderedHooks.length && !found;
    offset += 1
  ) {
    const baseHook = renderedHooks[(startIndex + offset) % renderedHooks.length];
    const variants = [baseHook];
    for (let cycle = usedCount + 2; cycle < usedCount + 20; cycle += 1) {
      variants.push(`${baseHook} (${cycle})`);
    }
    for (const candidateHook of variants) {
      if (usedHooks.has(candidateHook.trim().toLowerCase())) continue;
      for (
        let angleOffset = 0;
        angleOffset < templates.angles.length;
        angleOffset += 1
      ) {
        const candidateAngle =
          templates.angles[
            (preferredAngleIndex + angleOffset) % templates.angles.length
          ];
        if (!isFreshFromHistory(candidateHook, candidateAngle)) continue;
        hook = candidateHook;
        angle = candidateAngle;
        found = true;
        break;
      }
      if (found) break;
    }
  }
  if (!found) {
    hook = `${renderedHooks[startIndex]} (${usedCount + 2})`;
    let cycle = usedCount + 3;
    while (usedHooks.has(hook.trim().toLowerCase())) {
      hook = `${renderedHooks[startIndex]} (${cycle})`;
      cycle += 1;
    }
    angle = templates.angles[preferredAngleIndex];
  }

  const platform = platforms[usedCount % platforms.length];
  const allowed = formatsForPlatform(platform);
  const format: ContentFormat = allowed[usedCount % allowed.length];

  return {
    directionId: input.direction.id,
    directionName,
    hook,
    angle,
    format,
    platform,
  };
}

export function buildDeterministicDeckCards(
  input: GenerateDeckInput,
): GeneratedIdeaCard[] {
  const templates =
    DETERMINISTIC_DECK_TEMPLATES[input.language] ??
    DETERMINISTIC_DECK_TEMPLATES.English;
  const directions = input.directions;
  if (directions.length === 0) return [];
  const total = Math.max(
    1,
    Math.min(MAX_DECK_CARDS, Math.floor(input.targetCount || MAX_DECK_CARDS)),
  );
  const counts = targetDirectionCounts(directions.length, total);
  const platforms =
    input.platforms.length > 0 ? input.platforms : ["Other"];

  const usedHooks = new Set(
    (input.recentHistory ?? []).map((item) => item.hook.trim().toLowerCase()),
  );
  const historicalEmbeddings = (input.historicalIdeas ?? []).map((idea) =>
    buildDeterministicEmbedding(ideaEmbeddingText(idea)),
  );
  const isFreshFromHistory = (hook: string, angle: string) => {
    if (historicalEmbeddings.length === 0) return true;
    const embedding = buildDeterministicEmbedding(
      ideaEmbeddingText({ hook, angle }),
    );
    return historicalEmbeddings.every(
      (historical) => cosineSimilarity(embedding, historical) < 0.9,
    );
  };
  const usedPairs = new Set<string>();
  const renderedByDirection = directions.map((direction) =>
    templates.hooks.map((template) =>
      template.replaceAll("{direction}", direction.name),
    ),
  );

  const slots: Array<{
    directionIndex: number;
    serial: number;
  }> = [];
  const maxCount = Math.max(0, ...counts);
  for (let round = 0; round < maxCount; round += 1) {
    for (
      let directionIndex = 0;
      directionIndex < directions.length;
      directionIndex += 1
    ) {
      if (round < counts[directionIndex]) {
        slots.push({ directionIndex, serial: slots.length });
      }
    }
  }

  const cards: Array<{
    directionId: string;
    directionName: string;
    hook: string;
    angle: string;
  }> = [];

  for (const slot of slots) {
    const direction = directions[slot.directionIndex];
    const renderedHooks = renderedByDirection[slot.directionIndex];
    const preferredHookIndex = slot.serial % renderedHooks.length;
    const preferredAngleIndex = slot.serial % templates.angles.length;
    let chosen: { hook: string; angle: string; pairKey: string } | undefined;

    // Prefer an unused base hook and a hook/angle combination not yet used in
    // this Deck, keeping cards semantically distinct under local embeddings.
    for (
      let hookOffset = 0;
      hookOffset < renderedHooks.length && !chosen;
      hookOffset += 1
    ) {
      const hookIndex =
        (preferredHookIndex + hookOffset) % renderedHooks.length;
      const hook = renderedHooks[hookIndex];
      if (usedHooks.has(hook.trim().toLowerCase())) continue;
      for (
        let angleOffset = 0;
        angleOffset < templates.angles.length;
        angleOffset += 1
      ) {
        const angleIndex =
          (preferredAngleIndex + angleOffset) % templates.angles.length;
        const pairKey = `${hookIndex}:${angleIndex}`;
        if (usedPairs.has(pairKey)) continue;
        const candidateAngle = templates.angles[angleIndex];
        if (!isFreshFromHistory(hook, candidateAngle)) continue;
        chosen = {
          hook,
          angle: candidateAngle,
          pairKey,
        };
        break;
      }
    }

    // If history or the Deck already used every base hook for this direction,
    // add a deterministic variant suffix so the card stays fresh.
    for (
      let hookOffset = 0;
      hookOffset < renderedHooks.length && !chosen;
      hookOffset += 1
    ) {
      const hookIndex =
        (preferredHookIndex + hookOffset) % renderedHooks.length;
      const baseHook = renderedHooks[hookIndex];
      for (let cycle = 2; cycle < 20 && !chosen; cycle += 1) {
        const hook = `${baseHook} (${cycle})`;
        if (usedHooks.has(hook.trim().toLowerCase())) continue;
        for (
          let angleOffset = 0;
          angleOffset < templates.angles.length;
          angleOffset += 1
        ) {
          const angleIndex =
            (preferredAngleIndex + angleOffset) % templates.angles.length;
          const pairKey = `${hookIndex}:${angleIndex}`;
          if (usedPairs.has(pairKey)) continue;
          const candidateAngle = templates.angles[angleIndex];
          if (!isFreshFromHistory(hook, candidateAngle)) continue;
          chosen = {
            hook,
            angle: candidateAngle,
            pairKey,
          };
          break;
        }
      }
    }

    if (!chosen) {
      throw new Error("Could not generate a deterministic Content Idea.");
    }
    usedHooks.add(chosen.hook.trim().toLowerCase());
    usedPairs.add(chosen.pairKey);
    cards.push({
      directionId: direction.id,
      directionName: direction.name,
      hook: chosen.hook,
      angle: chosen.angle,
    });
  }

  const platformUsage = new Map<string, number>();
  return cards.map((card, index) => {
    const platform = platforms[index % platforms.length];
    const usage = platformUsage.get(platform) ?? 0;
    platformUsage.set(platform, usage + 1);
    const allowed = formatsForPlatform(platform);
    const format: ContentFormat = allowed[usage % allowed.length];
    return { ...card, format, platform };
  });
}

/**
 * Local/e2e provider with deterministic, plausible Content Directions and
 * Deck ideas. It uses the same interface as Gemini and never touches the
 * network.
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
    const table =
      input.mode === "refresh"
        ? DETERMINISTIC_REFRESH_DIRECTIONS
        : DETERMINISTIC_DIRECTIONS;
    const directions =
      table[input.language] ?? table.English;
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

  async generateDeck(input: GenerateDeckInput): Promise<GeneratedIdeaCard[]> {
    if (this.delayMs > 0) {
      await this.sleep(this.delayMs);
    }
    return buildDeterministicDeckCards(input);
  }

  async generateReplacement(
    input: GenerateReplacementInput,
  ): Promise<GeneratedIdeaCard> {
    if (this.delayMs > 0) {
      await this.sleep(this.delayMs);
    }
    return buildDeterministicReplacementCard(input);
  }

  async embedText(text: string): Promise<number[]> {
    return buildDeterministicEmbedding(text);
  }
}

export type CreateContentProviderOptions = {
  localMode?: boolean;
  deterministicDelayMs?: number;
};

/**
 * Select the runtime ContentProvider. Only explicit local/e2e mode uses the
 * deterministic provider; production always uses Gemini and surfaces a clear
 * configuration error when credentials are missing rather than silently
 * changing generation semantics.
 */
export function createContentProvider(
  options: CreateContentProviderOptions = {},
): ContentProvider {
  const localMode = options.localMode ?? false;
  if (localMode) {
    return new DeterministicContentProvider({
      delayMs: options.deterministicDelayMs ?? 400,
    });
  }
  return new GeminiContentProvider({
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    embeddingModel:
      process.env.GEMINI_EMBEDDING_MODEL?.trim() ||
      DEFAULT_GEMINI_EMBEDDING_MODEL,
  });
}
