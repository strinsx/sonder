import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const sql = readFileSync(
  fileURLToPath(
    new URL("../supabase/migrations/0004_review_hardening.sql", import.meta.url),
  ),
  "utf8",
);

describe("Review hardening Supabase migration", () => {
  it("removes stale upper bounds from deck resume and card positions", () => {
    expect(sql).toMatch(
      /alter table public\.decks[\s\S]*?drop constraint if exists decks_last_viewed_index_check/i,
    );
    expect(sql).toMatch(
      /add constraint decks_last_viewed_index_check check \(last_viewed_index >= 0\)/i,
    );
    expect(sql).toMatch(
      /alter table public\.idea_cards[\s\S]*?drop constraint if exists idea_cards_position_check/i,
    );
    expect(sql).toMatch(
      /add constraint idea_cards_position_check check \(position >= 0\)/i,
    );
  });

  it("adds processing and failed reminder statuses", () => {
    expect(sql).toMatch(
      /commitment_reminders_status_check check \([\s\S]*?'pending'[\s\S]*?'processing'[\s\S]*?'sent'[\s\S]*?'cancelled'[\s\S]*?'failed'/i,
    );
  });

  it("enforces onboarding, finality, one-per-day, and deck protection invariants", () => {
    for (const trigger of [
      "profiles_preserve_onboarding",
      "commitments_preserve_finality",
      "day_outcomes_preserve_finality",
      "commitments_single_per_day",
      "day_outcomes_single_per_day",
      "decks_preserve_commitments",
    ]) {
      expect(sql).toContain(`create trigger ${trigger}`);
    }
    expect(sql).toContain("Onboarding completion cannot be changed.");
    expect(sql).toContain("Resolved Commitments cannot be modified or deleted.");
    expect(sql).toContain("Finalized Day Outcomes cannot be modified or deleted.");
    expect(sql).toContain("A Deck with a Commitment cannot be deleted.");
  });
});
