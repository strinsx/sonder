import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../supabase/migrations/0001_initial_schema.sql", import.meta.url),
);
const sql = readFileSync(migrationPath, "utf8");

const CREATOR_TABLES = [
  "content_directions",
  "decks",
  "idea_cards",
  "commitments",
  "day_outcomes",
  "rejection_events",
  "push_subscriptions",
];

describe("initial Supabase migration", () => {
  it("enables pgvector and creates every table with the expected checks", () => {
    expect(sql).toMatch(/create extension if not exists vector/i);
    expect(sql).toContain("embedding vector(768)");
    expect(sql).toMatch(
      /using hnsw\s*\(embedding vector_cosine_ops\)/i,
    );

    for (const table of [
      "profiles",
      ...CREATOR_TABLES,
    ]) {
      expect(sql).toContain(`create table public.${table}`);
    }

    expect(sql).toContain("weekly_quota between 1 and 7");
    expect(sql).toContain("unique (creator_id, local_day)");
    expect(sql).toContain("unique (deck_id, position)");
    expect(sql).toContain("unique (creator_id, endpoint)");
    expect(sql).toContain("'Long-form post'");
    expect(sql).toContain("status in ('active', 'retired')");
    expect(sql).toContain(
      "outcome in ('published', 'skipped', 'missed')",
    );
  });

  it("enables RLS on every table with Creator-scoped policies", () => {
    for (const table of ["profiles", ...CREATOR_TABLES]) {
      expect(sql).toContain(
        `alter table public.${table} enable row level security`,
      );
    }

    const policyCount = (sql.match(/create policy /g) ?? []).length;
    expect(policyCount).toBe(8 * 4);

    expect(sql).toMatch(
      /create policy profiles_select_own[\s\S]*?using \(id = auth\.uid\(\)\)/,
    );
    for (const table of CREATOR_TABLES) {
      const pattern = new RegExp(
        `create policy ${table}_select_own[\\s\\S]*?using \\(creator_id = auth\\.uid\\(\\)\\)`,
      );
      expect(sql).toMatch(pattern);
      const insertPattern = new RegExp(
        `create policy ${table}_insert_own[\\s\\S]*?with check \\(creator_id = auth\\.uid\\(\\)\\)`,
      );
      expect(sql).toMatch(insertPattern);
    }
  });
});
