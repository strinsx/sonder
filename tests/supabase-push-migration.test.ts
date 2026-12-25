import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../supabase/migrations/0003_push_reminders.sql", import.meta.url),
);
const sql = readFileSync(migrationPath, "utf8");

describe("Commitment reminder persistence migration", () => {
  it("creates idempotent per-Commitment reminder storage with a unique kind", () => {
    expect(sql).toContain("create table public.commitment_reminders");
    expect(sql).toContain("commitment_id uuid not null");
    expect(sql).toMatch(/kind text not null check \(kind in \('start', 'three_hour'\)\)/i);
    expect(sql).toMatch(
      /status text not null default 'pending' check \([\s\S]*?'pending', 'sent', 'cancelled'/i,
    );
    expect(sql).toContain("unique (commitment_id, kind)");
    expect(sql).toContain("sent_at timestamptz");
    expect(sql).toContain("cancelled_at timestamptz");
    expect(sql).toContain("due_at timestamptz not null");
  });

  it("scopes rows to their Creator with row level security and grants", () => {
    expect(sql).toContain(
      "alter table public.commitment_reminders enable row level security",
    );
    for (const operation of ["select", "insert", "update", "delete"]) {
      expect(sql).toContain(
        `create policy commitment_reminders_${operation}_own`,
      );
    }
    const ownPolicies = sql.match(/creator_id = auth\.uid\(\)/g) ?? [];
    expect(ownPolicies.length).toBeGreaterThanOrEqual(5);
    expect(sql).toMatch(
      /grant select, insert, update, delete on public\.commitment_reminders[\s\S]*to authenticated/i,
    );
  });
});
