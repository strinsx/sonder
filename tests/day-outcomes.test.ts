import { describe, expect, it } from "vitest";

import { ConflictError } from "@/lib/sonder/errors";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import type { DayOutcome } from "@/lib/sonder/types";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

function outcome(
  id: string,
  creatorId: string,
  localDay: string,
  value: DayOutcome["outcome"] = "skipped",
): DayOutcome {
  const at = `${localDay}T12:00:00.000Z`;
  return {
    id,
    creatorId,
    localDay,
    outcome: value,
    outcomeAt: at,
    commitmentId: null,
    createdAt: at,
  };
}

describe("Day Outcome persistence", () => {
  it("gets, inserts, and lists Day Outcomes by Creator and local-day range", async () => {
    const repo = new MemoryRepository();
    const first = await repo.insertDayOutcome(
      outcome("o1", ALICE, "2026-01-15", "published"),
    );
    await repo.insertDayOutcome(outcome("o2", ALICE, "2026-01-16"));
    await repo.insertDayOutcome(outcome("o3", ALICE, "2026-01-18"));
    await repo.insertDayOutcome(outcome("o4", BOB, "2026-01-16"));

    await expect(
      repo.getDayOutcomeForLocalDay(ALICE, "2026-01-15"),
    ).resolves.toEqual(first);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE, "2026-01-17"),
    ).resolves.toBeNull();
    await expect(
      repo.getDayOutcomeForLocalDay(BOB, "2026-01-15"),
    ).resolves.toBeNull();
    await expect(
      repo.listDayOutcomes(ALICE, {
        fromLocalDay: "2026-01-16",
        toLocalDay: "2026-01-17",
      }),
    ).resolves.toMatchObject([{ id: "o2", localDay: "2026-01-16" }]);
    await expect(repo.listDayOutcomes(ALICE)).resolves.toHaveLength(3);
    await expect(repo.listDayOutcomes(BOB)).resolves.toHaveLength(1);
  });

  it("rejects duplicate Creator + Local Day inserts and upserts in place", async () => {
    const repo = new MemoryRepository();
    const original = await repo.insertDayOutcome(
      outcome("o1", ALICE, "2026-01-15"),
    );
    await expect(
      repo.insertDayOutcome(outcome("o2", ALICE, "2026-01-15")),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE, "2026-01-15"),
    ).resolves.toEqual(original);

    const updated = await repo.upsertDayOutcome({
      ...original,
      outcome: "published",
      outcomeAt: "2026-01-15T13:00:00.000Z",
      commitmentId: "commitment-1",
    });
    expect(updated).toMatchObject({
      id: "o1",
      outcome: "published",
      commitmentId: "commitment-1",
    });
    await expect(
      repo.getDayOutcomeForLocalDay(ALICE, "2026-01-15"),
    ).resolves.toEqual(updated);
    await expect(repo.listDayOutcomes(ALICE)).resolves.toHaveLength(1);

    const inserted = await repo.upsertDayOutcome(
      outcome("o2", ALICE, "2026-01-16", "missed"),
    );
    expect(inserted.id).toBe("o2");
    await expect(repo.listDayOutcomes(ALICE)).resolves.toHaveLength(2);
  });
});
