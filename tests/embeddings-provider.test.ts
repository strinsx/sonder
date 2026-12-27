import { afterEach, describe, expect, it } from "vitest";

import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import {
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  GeminiContentProvider,
} from "@/lib/sonder/gemini";
import {
  buildDeterministicEmbedding,
  cosineSimilarity,
  normalizedCosineSimilarity,
} from "@/lib/sonder/embeddings";
import {
  DeterministicContentProvider,
  createContentProvider,
} from "@/lib/sonder/providers";
import {
  GenerationError,
  QuotaExhaustedError,
  TransientGenerationError,
} from "@/lib/sonder/errors";
import { EMBEDDING_DIMENSIONS } from "@/lib/sonder/types";

const originalEnv = {
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL,
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL,
};

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", originalEnv.apiKey);
  restoreEnv("GEMINI_MODEL", originalEnv.model);
  restoreEnv("GEMINI_EMBEDDING_MODEL", originalEnv.embeddingModel);
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function embeddingResponse(values: unknown): Response {
  return new Response(JSON.stringify({ embedding: { values } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function vectorWithCosine(cosine: number): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  vector[0] = 1;
  vector[1] = Math.sqrt(Math.max(0, 1 - cosine * cosine));
  return vector;
}

describe("embedding similarity helpers", () => {
  it("normalizes cosine similarity into 0..1 and handles boundaries safely", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
    expect(cosineSimilarity([1, 0], [1])).toBe(0);
    expect(
      cosineSimilarity([1, 0], [0.9, Math.sqrt(1 - 0.9 * 0.9)]),
    ).toBeCloseTo(0.9);
    expect(normalizedCosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
  });

  it("builds deterministic 768-dimensional embeddings with semantic overlap", () => {
    const first = buildDeterministicEmbedding(
      "A calm weekly publishing routine for solo creators",
    );
    const second = buildDeterministicEmbedding(
      "A calm weekly publishing routine for solo creators",
    );
    const similar = buildDeterministicEmbedding(
      "A calm weekly publishing routine for independent creators",
    );
    const unrelated = buildDeterministicEmbedding(
      "Pricing ceramic glazes for seasonal studio drops",
    );

    expect(first).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(first.every((value) => Number.isFinite(value))).toBe(true);
    expect(second).toEqual(first);
    expect(cosineSimilarity(first, second)).toBeCloseTo(1);
    expect(cosineSimilarity(first, similar)).toBeGreaterThan(
      cosineSimilarity(first, unrelated),
    );
    expect(cosineSimilarity(first, unrelated)).toBeLessThan(0.9);
  });
});

describe("ContentProvider embeddings", () => {
  it("provides deterministic local embeddings", async () => {
    const provider = new DeterministicContentProvider();
    const first = await provider.embedText("Hook\nAngle");
    const second = await provider.embedText("Hook\nAngle");

    expect(first).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(first.every((value) => Number.isFinite(value))).toBe(true);
    expect(second).toEqual(first);
  });

  it("records calls and supports scripted vectors, functions, and failures in FakeContentProvider", async () => {
    const scripted = vectorWithCosine(1);
    const provider = new FakeContentProvider({
      embeddingResponses: [
        scripted,
        new TransientGenerationError("Embedding unavailable."),
        (text) => {
          const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
          vector[0] = text.length;
          return vector;
        },
      ],
    });

    await expect(provider.embedText("one")).resolves.toEqual(scripted);
    await expect(provider.embedText("two")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );
    const dynamic = await provider.embedText("three");
    expect(dynamic[0]).toBe(5);
    expect(provider.embeddingCalls).toEqual(["one", "two", "three"]);

    const fallback = new FakeContentProvider();
    const defaultVector = await fallback.embedText("fallback text");
    expect(defaultVector).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it("calls Gemini embedContent with the configured model, key, request shape, and returns validated vectors", async () => {
    delete process.env.GEMINI_EMBEDDING_MODEL;
    const values = vectorWithCosine(0.95);
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const provider = new GeminiContentProvider({
      apiKey: "test-gemini-key",
      fetch: async (url, init) => {
        capturedUrl = String(url);
        capturedInit = init;
        return embeddingResponse(values);
      },
    });

    const result = await provider.embedText("Hook\nAngle");

    expect(result).toEqual(values);
    expect(capturedUrl).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_EMBEDDING_MODEL}:embedContent`,
    );
    expect(capturedInit?.method).toBe("POST");
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-gemini-key");
    expect(headers["content-type"]).toBe("application/json");
    const body = JSON.parse(String(capturedInit?.body)) as {
      model: string;
      content: { parts: Array<{ text: string }> };
      outputDimensionality: number;
    };
    expect(body.model).toBe(`models/${DEFAULT_GEMINI_EMBEDDING_MODEL}`);
    expect(body.content.parts).toEqual([{ text: "Hook\nAngle" }]);
    expect(body.outputDimensionality).toBe(EMBEDDING_DIMENSIONS);
  });

  it("reads GEMINI_EMBEDDING_MODEL and uses the same GEMINI_API_KEY", async () => {
    process.env.GEMINI_API_KEY = "env-key";
    process.env.GEMINI_EMBEDDING_MODEL = "gemini-custom-embedding";
    let capturedUrl = "";
    let capturedKey = "";
    const provider = new GeminiContentProvider({
      fetch: async (url, init) => {
        capturedUrl = String(url);
        capturedKey = (init?.headers as Record<string, string>)[
          "x-goog-api-key"
        ];
        return embeddingResponse(vectorWithCosine(1));
      },
    });

    await provider.embedText("text");

    expect(capturedUrl).toContain(
      "/models/gemini-custom-embedding:embedContent",
    );
    expect(capturedKey).toBe("env-key");

    process.env.GEMINI_EMBEDDING_MODEL = "gemini-env-embedding";
    expect(createContentProvider({ localMode: false })).toBeInstanceOf(
      GeminiContentProvider,
    );
  });

  it("rejects missing keys, invalid embedding responses, and network failures", async () => {
    delete process.env.GEMINI_API_KEY;
    const noKey = new GeminiContentProvider({
      fetch: async () => {
        throw new Error("fetch should not be called");
      },
    });
    await expect(noKey.embedText("text")).rejects.toBeInstanceOf(
      GenerationError,
    );

    const wrongLength = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => embeddingResponse([1, 2, 3]),
    });
    await expect(wrongLength.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const nonFinite = vectorWithCosine(1);
    nonFinite[3] = Number.NaN;
    const nonFiniteProvider = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => embeddingResponse(nonFinite),
    });
    await expect(nonFiniteProvider.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const wrongShape = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        new Response(JSON.stringify({ embeddings: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    await expect(wrongShape.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const unreadable = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => new Response("not json", { status: 200 }),
    });
    await expect(unreadable.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const network = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => {
        throw new TypeError("network down");
      },
    });
    await expect(network.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const timeout = new GeminiContentProvider({
      apiKey: "key",
      timeoutMs: 1,
      fetch: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    });
    await expect(timeout.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );
  });

  it("maps embedding HTTP errors consistently with quota, transient, and persistent semantics", async () => {
    const quota = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        new Response(
          JSON.stringify({
            error: {
              status: "RESOURCE_EXHAUSTED",
              message:
                "You exceeded your current quota, please check your plan and billing details.",
            },
          }),
          { status: 429 },
        ),
    });
    await expect(quota.embedText("text")).rejects.toBeInstanceOf(
      QuotaExhaustedError,
    );

    const rateLimit = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () =>
        new Response(
          JSON.stringify({
            error: {
              status: "RESOURCE_EXHAUSTED",
              message:
                "Quota exceeded for quota metric 'Generate Content API requests per minute'.",
            },
          }),
          { status: 429 },
        ),
    });
    await expect(rateLimit.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const unavailable = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => new Response("{}", { status: 503 }),
    });
    await expect(unavailable.embedText("text")).rejects.toBeInstanceOf(
      TransientGenerationError,
    );

    const badKey = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => new Response("{}", { status: 401 }),
    });
    await expect(badKey.embedText("text")).rejects.toBeInstanceOf(
      GenerationError,
    );

    const missingModel = new GeminiContentProvider({
      apiKey: "key",
      fetch: async () => new Response("{}", { status: 404 }),
    });
    await expect(missingModel.embedText("text")).rejects.toThrow(
      /GEMINI_EMBEDDING_MODEL/,
    );
  });
});
