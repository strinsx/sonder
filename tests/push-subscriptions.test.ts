import { describe, expect, it } from "vitest";

import { ValidationError } from "@/lib/sonder/errors";
import { FakeContentProvider } from "@/lib/sonder/fake-provider";
import { MemoryRepository } from "@/lib/sonder/memory-repository";
import { createSonderService } from "@/lib/sonder/service";
import type { PushSubscription } from "@/lib/sonder/types";

const ALICE = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
};

const BOB = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "bob@example.com",
  name: "Bob",
};

const ENDPOINT_A = "https://fcm.googleapis.com/fcm/send/device-a";
const ENDPOINT_B = "https://updates.push.services.mozilla.com/wpush/v2/device-b";

function createTestService(now = new Date("2026-01-15T10:00:00.000Z")) {
  const repo = new MemoryRepository();
  let idCounter = 0;
  let currentNow = now;
  const service = createSonderService({
    repo,
    provider: new FakeContentProvider(),
    clock: () => currentNow,
    ids: () => `fixed-id-${++idCounter}`,
    retry: { sleep: async () => {} },
  });
  return {
    repo,
    service,
    setNow: (next: Date) => {
      currentNow = next;
    },
  };
}

describe("Push subscription storage", () => {
  it("stores an endpoint and keys per Creator device and upserts by Creator + endpoint", async () => {
    const { repo, service, setNow } = createTestService();
    await service.ensureProfile(ALICE);

    const first = await service.savePushSubscription(ALICE.id, {
      endpoint: `  ${ENDPOINT_A}  `,
      keys: { p256dh: "  BBITFBUWFxgZGhscHR4fICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj9AQUJDREVGR0hJSktMTU5PUFE  ", auth: "  ERITFBUWFxgZGhscHR4fIA  " },
    });

    expect(first).toMatchObject({
      id: "fixed-id-1",
      creatorId: ALICE.id,
      endpoint: ENDPOINT_A,
      keys: { p256dh: "BBITFBUWFxgZGhscHR4fICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj9AQUJDREVGR0hJSktMTU5PUFE", auth: "ERITFBUWFxgZGhscHR4fIA" },
      createdAt: "2026-01-15T10:00:00.000Z",
    });
    expect((await service.getProfile(ALICE.id))?.remindersEnabled).toBe(true);
    await expect(service.listPushSubscriptions(ALICE.id)).resolves.toEqual([
      first,
    ]);

    setNow(new Date("2026-01-15T11:00:00.000Z"));
    const updated = await service.savePushSubscription(ALICE.id, {
      endpoint: ENDPOINT_A,
      keys: { p256dh: "BBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1g", auth: "GBkaGxwdHh8gISIjJCUmJw" },
    });

    expect(updated.id).toBe(first.id);
    expect(updated.keys).toEqual({ p256dh: "BBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1g", auth: "GBkaGxwdHh8gISIjJCUmJw" });
    expect(updated.createdAt).toBe(first.createdAt);
    const stored = await repo.listPushSubscriptions(ALICE.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].keys).toEqual({ p256dh: "BBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1g", auth: "GBkaGxwdHh8gISIjJCUmJw" });

    // A second device adds a second subscription for the same Creator.
    const secondDevice = await service.savePushSubscription(ALICE.id, {
      endpoint: ENDPOINT_B,
      keys: { p256dh: "BCAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4_QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl8", auth: "HyAhIiMkJSYnKCkqKywtLg" },
    });
    expect(secondDevice.id).not.toBe(first.id);
    await expect(
      service.listPushSubscriptions(ALICE.id),
    ).resolves.toHaveLength(2);
  });

  it("scopes subscriptions to the owning Creator for listing and deletion", async () => {
    const { repo, service } = createTestService();
    await service.ensureProfile(ALICE);
    await service.ensureProfile(BOB);

    const aliceSubscription = await service.savePushSubscription(ALICE.id, {
      endpoint: ENDPOINT_A,
      keys: { p256dh: "BCcoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj9AQUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVpbXF1eX2BhYmNkZWY", auth: "JicoKSorLC0uLzAxMjM0NQ" },
    });
    const bobSubscription = await service.savePushSubscription(BOB.id, {
      endpoint: ENDPOINT_A,
      keys: { p256dh: "BC4vMDEyMzQ1Njc4OTo7PD0-P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1hZWltcXV5fYGFiY2RlZmdoaWprbG0", auth: "LS4vMDEyMzQ1Njc4OTo7PA" },
    });
    expect(bobSubscription.id).not.toBe(aliceSubscription.id);

    await expect(service.listPushSubscriptions(BOB.id)).resolves.toEqual([
      bobSubscription,
    ]);

    // Alice cannot remove Bob's endpoint by claiming it as her own.
    await expect(
      service.removePushSubscription(ALICE.id, ENDPOINT_A),
    ).resolves.toMatchObject({
      removed: true,
      subscriptionsRemaining: 0,
      remindersEnabled: false,
    });
    await expect(service.listPushSubscriptions(ALICE.id)).resolves.toEqual([]);
    await expect(service.listPushSubscriptions(BOB.id)).resolves.toEqual([
      bobSubscription,
    ]);

    // Removing an endpoint that does not belong to the Creator is a no-op.
    const noOp = await service.removePushSubscription(
      ALICE.id,
      "https://fcm.googleapis.com/fcm/send/unknown",
    );
    expect(noOp).toMatchObject({
      removed: false,
      subscriptionsRemaining: 0,
      remindersEnabled: false,
    });
    await expect(service.listPushSubscriptions(BOB.id)).resolves.toEqual([
      bobSubscription,
    ]);

    const bobRemoved = await service.removePushSubscription(
      BOB.id,
      ENDPOINT_A,
    );
    expect(bobRemoved.removed).toBe(true);
    expect((await service.getProfile(BOB.id))?.remindersEnabled).toBe(false);
    await expect(repo.listPushSubscriptions(BOB.id)).resolves.toEqual([]);
  });

  it.each([
    ["null input", null],
    ["list input", []],
    ["missing endpoint", { keys: { p256dh: "a", auth: "b" } }],
    ["blank endpoint", { endpoint: "   ", keys: { p256dh: "a", auth: "b" } }],
    [
      "http endpoint",
      { endpoint: "http://fcm.googleapis.com/fcm/send/a", keys: { p256dh: "a", auth: "b" } },
    ],
    [
      "not a URL endpoint",
      { endpoint: "not-a-url", keys: { p256dh: "a", auth: "b" } },
    ],
    [
      "missing keys",
      { endpoint: ENDPOINT_A, keys: null },
    ],
    [
      "missing p256dh",
      { endpoint: ENDPOINT_A, keys: { auth: "b" } },
    ],
    [
      "blank auth",
      { endpoint: ENDPOINT_A, keys: { p256dh: "a", auth: "   " } },
    ],
    [
      "non-string key",
      { endpoint: ENDPOINT_A, keys: { p256dh: 5, auth: "b" } },
    ],
  ])("rejects invalid subscription input: %s", async (_name, input) => {
    const { service } = createTestService();
    await service.ensureProfile(ALICE);

    await expect(
      service.savePushSubscription(ALICE.id, input),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(service.listPushSubscriptions(ALICE.id)).resolves.toEqual(
      [],
    );
  });

  it("rejects untrusted endpoints, embedded credentials, and malformed subscription keys", async () => {
    const validKeys = {
      p256dh:
        "BBITFBUWFxgZGhscHR4fICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj9AQUJDREVGR0hJSktMTU5PUFE",
      auth: "ERITFBUWFxgZGhscHR4fIA",
    };
    const invalidInputs: unknown[] = [
      {
        endpoint: "https://attacker.example.test/subscriptions/device-a",
        keys: validKeys,
      },
      {
        endpoint: "https://user:pass@fcm.googleapis.com/fcm/send/device-a",
        keys: validKeys,
      },
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-a",
        keys: { ...validKeys, p256dh: "ERITFBUWFxgZGhscHR4fIA" },
      },
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-a",
        keys: { ...validKeys, p256dh: `A${validKeys.p256dh.slice(1)}` },
      },
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-a",
        keys: { ...validKeys, auth: "ERITFBUWFxgZGhscHR4fIA==" },
      },
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/device-a",
        keys: { ...validKeys, auth: "ERITFBUWFxgZGhscHR4f" },
      },
    ];
    for (const input of invalidInputs) {
      const { service } = createTestService();
      await service.ensureProfile(ALICE);
      await expect(
        service.savePushSubscription(ALICE.id, input),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    // Windows Notification Service endpoints stay supported.
    const { service } = createTestService();
    await service.ensureProfile(ALICE);
    await expect(
      service.savePushSubscription(ALICE.id, {
        endpoint: "https://wns2-am3p.notify.windows.com/w/?token=abc",
        keys: validKeys,
      }),
    ).resolves.toMatchObject({
      endpoint: "https://wns2-am3p.notify.windows.com/w/?token=abc",
    });
  });

  it("upserts and deletes directly through the repository contract", async () => {
    const repo = new MemoryRepository();
    const base: PushSubscription = {
      id: "sub-1",
      creatorId: ALICE.id,
      endpoint: ENDPOINT_A,
      keys: { p256dh: "BDU2Nzg5Ojs8PT4_QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl9gYWJjZGVmZ2hpamtsbW5vcHFyc3Q", auth: "NDU2Nzg5Ojs8PT4_QEFCQw" },
      createdAt: "2026-01-15T10:00:00.000Z",
    };
    await expect(repo.upsertPushSubscription(base)).resolves.toEqual(base);

    const upserted = await repo.upsertPushSubscription({
      ...base,
      id: "sub-2",
      keys: { p256dh: "BDw9Pj9AQUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVpbXF1eX2BhYmNkZWZnaGlqa2xtbm9wcXJzdHV2d3h5ens", auth: "Ozw9Pj9AQUJDREVGR0hJSg" },
      createdAt: "2026-01-15T11:00:00.000Z",
    });
    expect(upserted.id).toBe("sub-1");
    expect(upserted.keys).toEqual({ p256dh: "BDw9Pj9AQUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVpbXF1eX2BhYmNkZWZnaGlqa2xtbm9wcXJzdHV2d3h5ens", auth: "Ozw9Pj9AQUJDREVGR0hJSg" });
    await expect(repo.listPushSubscriptions(ALICE.id)).resolves.toEqual([
      upserted,
    ]);

    await repo.deletePushSubscription(ALICE.id, ENDPOINT_A);
    await expect(repo.listPushSubscriptions(ALICE.id)).resolves.toEqual([]);
  });
});
