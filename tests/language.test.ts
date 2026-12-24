import { describe, expect, it } from "vitest";

import {
  detectDominantLanguage,
  effectiveLanguage,
} from "@/lib/sonder/language";

const emptyAnswers = { q1: "", q2: "", q3: "", q4: "" };

describe("language helpers", () => {
  it("defaults Match my answers to English when answers are empty or ambiguous", () => {
    expect(effectiveLanguage("match_answers", emptyAnswers)).toBe("English");
    expect(effectiveLanguage("match_answers", { ...emptyAnswers, q1: "123" })).toBe(
      "English",
    );
  });

  it("detects the dominant language of the four text answers", () => {
    expect(
      detectDominantLanguage({
        q1: "Ayudo a creadores a publicar contenido con una rutina para la semana",
        q2: "Personas que quiero que publiquen con constancia",
        q3: "Una guía para que publiquen",
        q4: "Soy creador y quiero compartir lo que sé",
      }),
    ).toBe("Spanish");
    expect(
      detectDominantLanguage({
        ...emptyAnswers,
        q1: "私は料理の写真とレシピを書いています",
      }),
    ).toBe("Japanese");
  });

  it("uses an explicit language override instead of matching answers", () => {
    expect(effectiveLanguage("French", { ...emptyAnswers, q1: "Hello world" })).toBe(
      "French",
    );
  });
});
