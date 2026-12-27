import {
  MATCH_ANSWERS_LANGUAGE,
  type LanguagePreference,
  type OnboardingAnswers,
  type SupportedLanguage,
} from "./types";

const STOP_WORDS: Record<string, readonly string[]> = {
  English: [
    "the", "and", "to", "of", "for", "with", "that", "your", "you", "are",
    "is", "in", "on", "what", "who", "how", "my", "we", "i",
  ],
  Spanish: [
    "el", "la", "los", "las", "de", "que", "y", "para", "con", "una", "un",
    "por", "mi", "mis", "soy", "cómo", "qué", "quiero",
  ],
  French: [
    "le", "la", "les", "des", "de", "et", "pour", "avec", "une", "un", "je",
    "mon", "mes", "qui", "que", "comment", "veux",
  ],
  German: [
    "der", "die", "das", "und", "für", "mit", "ein", "eine", "ich", "mein",
    "meine", "wer", "was", "wie", "will", "zu", "den",
  ],
  Portuguese: [
    "o", "a", "os", "as", "de", "que", "e", "para", "com", "uma", "um", "eu",
    "meu", "minha", "quem", "como", "quero", "não",
  ],
  Italian: [
    "il", "lo", "la", "gli", "le", "di", "che", "e", "per", "con", "una",
    "un", "io", "mio", "mia", "chi", "come", "voglio",
  ],
};

function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean);
}

/**
 * Small deterministic heuristic used when the Creator keeps the default
 * "Match my answers" language preference. Defaults to English when the
 * answers are empty or too ambiguous to score.
 */
export function detectDominantLanguage(
  answers: Pick<OnboardingAnswers, "q1" | "q2" | "q3" | "q4">,
): SupportedLanguage {
  const text = [answers.q1, answers.q2, answers.q3, answers.q4]
    .filter((value) => typeof value === "string")
    .join(" ")
    .trim();
  if (!text) return "English";

  if (/[\u3040-\u30ff]/.test(text)) return "Japanese";
  if (/[\u4e00-\u9fff]/.test(text)) return "Chinese (Simplified)";
  if (/[\u0600-\u06ff]/.test(text)) return "Arabic";
  if (/[\u0900-\u097f]/.test(text)) return "Hindi";

  const words = wordsOf(text);
  const counts = Object.entries(STOP_WORDS).map(([language, stopWords]) => {
    const set = new Set(stopWords);
    const hits = words.reduce(
      (total, word) => total + (set.has(word) ? 1 : 0),
      0,
    );
    return { language: language as SupportedLanguage, hits };
  });

  counts.sort((a, b) => b.hits - a.hits);
  const [best, runnerUp] = counts;
  if (!best || best.hits === 0) return "English";
  if (runnerUp && runnerUp.hits === best.hits) return "English";
  return best.language;
}

export function effectiveLanguage(
  preference: LanguagePreference,
  answers: Pick<OnboardingAnswers, "q1" | "q2" | "q3" | "q4">,
): SupportedLanguage {
  if (preference === MATCH_ANSWERS_LANGUAGE) {
    return detectDominantLanguage(answers);
  }
  return preference;
}
