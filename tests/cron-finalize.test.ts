import { afterEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/cron/finalize/route";
import { handleCronFinalizeRequest } from "@/lib/sonder/cron";
import {
  getLocalRepository,
  getLocalService,
  resetLocalRuntime,
} from "@/lib/sonder/local-runtime";
import type { ScheduledJobsResult } from "@/lib/sonder/service";
import { addLocalDays, localDayString } from "@/lib/sonder/time";
import { LOCAL_CREATOR_USER } from "@/lib/supabase/config";

const RESULT: ScheduledJobsResult = {
  finalization: {
    creatorsProcessed: 2,
    missedDaysCreated: 3,
    commitmentsMissed: 1,
  },
};

const originalEnv = {
  localMode: process.env.SONDER_LOCAL_MODE,
  cronSecret: process.env.CRON_SECRET,
};

afterEach(() => {
  vi.restoreAllMocks();
  resetLocalRuntime();
  restoreEnv("SONDER_LOCAL_MODE", originalEnv.localMode);
  restoreEnv("CRON_SECRET", originalEnv.cronSecret);
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function createFakeService() {
  const calls: Array<Date | undefined> = [];
  let getServiceCalls = 0;
  const service = {
    async runScheduledJobs(now?: Date) {
      calls.push(now);
      return RESULT;
    },
  };
  return {
    calls,
    getServiceCalls: () => getServiceCalls,
    getService: async () => {
      getServiceCalls += 1;
      return service;
    },
  };
}

describe("Cron finalization route handler", () => {
  it("rejects missing or wrong secrets with 401 before starting the job", async () => {
    const fake = createFakeService();
    const requests = [
      new Request("http://localhost/api/cron/finalize"),
      new Request("http://localhost/api/cron/finalize", {
        headers: { authorization: "Bearer wrong-secret" },
      }),
      new Request("http://localhost/api/cron/finalize", {
        headers: { "x-cron-secret": "wrong-secret" },
      }),
      new Request("http://localhost/api/cron/finalize", {
        headers: { authorization: "Basic dG9wLXNlY3JldA==" },
      }),
    ];

    for (const request of requests) {
      const response = await handleCronFinalizeRequest(request, {
        getService: fake.getService,
        env: { CRON_SECRET: "top-secret" },
      });
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toMatchObject({ ok: false });
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
    expect(fake.calls).toHaveLength(0);
    expect(fake.getServiceCalls()).toBe(0);
  });

  it("fails closed when CRON_SECRET is unset", async () => {
    const fake = createFakeService();
    const response = await handleCronFinalizeRequest(
      new Request("http://localhost/api/cron/finalize", {
        headers: { authorization: "Bearer anything", "x-cron-secret": "anything" },
      }),
      { getService: fake.getService, env: {} },
    );
    expect(response.status).toBe(401);
    const blank = await handleCronFinalizeRequest(
      new Request("http://localhost/api/cron/finalize", {
        headers: { authorization: "Bearer anything" },
      }),
      { getService: fake.getService, env: { CRON_SECRET: "   " } },
    );
    expect(blank.status).toBe(401);
    expect(fake.getServiceCalls()).toBe(0);
  });

  it.each<{ name: string; headers: Record<string, string> }>([
    { name: "Authorization Bearer", headers: { authorization: "Bearer top-secret" } },
    { name: "lowercase bearer", headers: { authorization: "bearer top-secret" } },
    { name: "x-cron-secret", headers: { "x-cron-secret": "top-secret" } },
  ])(
    "accepts $name and runs scheduled jobs with the provided clock instant",
    async ({ headers }) => {
      const fake = createFakeService();
      const now = new Date("2026-01-16T00:00:00.000Z");
      const response = await handleCronFinalizeRequest(
        new Request("http://localhost/api/cron/finalize", { headers }),
        {
          getService: fake.getService,
          env: { CRON_SECRET: "top-secret" },
          now,
        },
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      await expect(response.json()).resolves.toEqual({
        ok: true,
        finalization: RESULT.finalization,
      });
      expect(fake.calls).toEqual([now]);
    },
  );

  it("returns a 500 JSON error when scheduled jobs fail", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleCronFinalizeRequest(
      new Request("http://localhost/api/cron/finalize", {
        headers: { authorization: "Bearer top-secret" },
      }),
      {
        getService: async () => ({
          async runScheduledJobs() {
            throw new Error("database unavailable");
          },
        }),
        env: { CRON_SECRET: "top-secret" },
      },
    );
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ ok: false });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("wires GET and POST through the protected local runtime in local mode", async () => {
    process.env.SONDER_LOCAL_MODE = "1";
    process.env.CRON_SECRET = "route-secret";
    resetLocalRuntime();

    const service = getLocalService();
    await service.ensureProfile(LOCAL_CREATOR_USER);
    const repo = getLocalRepository();
    const profile = await repo.getProfile(LOCAL_CREATOR_USER.id);
    const today = localDayString(new Date(), "UTC");
    const yesterday = addLocalDays(today, -1);
    await repo.updateProfile({
      ...profile!,
      onboardedAt: new Date(`${yesterday}T12:00:00.000Z`).toISOString(),
      onboardedLocalDay: yesterday,
      timezone: "UTC",
      updatedAt: new Date().toISOString(),
    });

    const unauthorized = await POST(
      new Request("http://localhost/api/cron/finalize", { method: "POST" }),
    );
    expect(unauthorized.status).toBe(401);

    const getResponse = await GET(
      new Request("http://localhost/api/cron/finalize", {
        headers: { authorization: "Bearer route-secret" },
      }),
    );
    expect(getResponse.status).toBe(200);
    const getBody = (await getResponse.json()) as {
      ok: boolean;
      finalization: { missedDaysCreated: number };
    };
    expect(getBody.ok).toBe(true);
    expect(getBody.finalization.missedDaysCreated).toBe(1);
    await expect(
      repo.getDayOutcomeForLocalDay(LOCAL_CREATOR_USER.id, yesterday),
    ).resolves.toMatchObject({ outcome: "missed" });

    const postResponse = await POST(
      new Request("http://localhost/api/cron/finalize", {
        method: "POST",
        headers: { "x-cron-secret": "route-secret" },
      }),
    );
    expect(postResponse.status).toBe(200);
    const postBody = (await postResponse.json()) as {
      ok: boolean;
      finalization: { missedDaysCreated: number };
    };
    expect(postBody.ok).toBe(true);
    expect(postBody.finalization.missedDaysCreated).toBe(0);
  });
});
