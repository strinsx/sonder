import { TransientGenerationError } from "./errors";
import { EMBEDDING_DIMENSIONS } from "./types";

export type EmbeddingSimilarity = (
  a: readonly number[],
  b: readonly number[],
) => number;

export function isValidEmbedding(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === EMBEDDING_DIMENSIONS &&
    value.every(
      (item) => typeof item === "number" && Number.isFinite(item),
    )
  );
}

export function assertValidEmbedding(
  value: unknown,
  message = "The embedding provider returned an invalid embedding vector.",
): number[] {
  if (!isValidEmbedding(value)) {
    throw new TransientGenerationError(message);
  }
  return value;
}

/**
 * Cosine similarity normalized into 0..1. Opposite or degenerate vectors map
 * to 0 and identical vectors map to 1.
 */
export function cosineSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    a.length === 0 ||
    a.length !== b.length
  ) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (
      typeof left !== "number" ||
      typeof right !== "number" ||
      !Number.isFinite(left) ||
      !Number.isFinite(right)
    ) {
      return 0;
    }
    dot += left * right;
    normA += left * left;
    normB += right * right;
  }
  if (normA <= 0 || normB <= 0) return 0;
  const cosine = dot / Math.sqrt(normA * normB);
  if (!Number.isFinite(cosine)) return 0;
  return Math.min(1, Math.max(0, cosine));
}

export const normalizedCosineSimilarity = cosineSimilarity;

export function ideaEmbeddingText(idea: {
  hook: string;
  angle: string;
}): string {
  return `${idea.hook.trim()}\n${idea.angle.trim()}`;
}

function hashToken(token: string, seed: number): number {
  let hash = (2166136261 ^ seed) >>> 0;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Deterministic, localized token-hash embedding used by the local/e2e
 * provider and test defaults. Shared words and bigrams produce higher cosine
 * similarity, while unrelated ideas stay well below the dedupe threshold.
 */
export function buildDeterministicEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (tokens.length === 0) {
    vector[0] = 1;
    return vector;
  }

  const addFeature = (feature: string, weight: number, seed: number) => {
    const index = hashToken(feature, seed) % EMBEDDING_DIMENSIONS;
    vector[index] += weight;
  };

  for (const token of tokens) {
    addFeature(token, 1, 0);
  }
  for (let index = 0; index < tokens.length - 1; index += 1) {
    addFeature(`${tokens[index]} ${tokens[index + 1]}`, 0.5, 1);
  }

  let norm = 0;
  for (const value of vector) {
    norm += value * value;
  }
  norm = Math.sqrt(norm);
  if (norm === 0) {
    vector[0] = 1;
    return vector;
  }
  return vector.map((value) => value / norm);
}
