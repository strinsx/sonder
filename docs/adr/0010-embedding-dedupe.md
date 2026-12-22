# Embedding guard against repeated ideas

Every generated content idea stores an embedding; after generation, cards too similar to any past idea (published or rejected) are dropped or regenerated, and the generation prompt also includes recent idea history. This keeps the promise that rejected ideas never regenerate. Embeddings use Gemini `gemini-embedding-001` through the same API key as idea generation. We rejected prompt-history-only avoidance (probabilistic) and a topic-key ledger (depends on consistent LLM keys).
