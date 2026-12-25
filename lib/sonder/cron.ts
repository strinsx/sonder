import { timingSafeEqual } from "node:crypto";

import type { ScheduledJobsResult } from "./service";

export type ScheduledJobsRunner = {
  runScheduledJobs(now?: Date): Promise<ScheduledJobsResult>;
};

export type CronFinalizeHandlerDeps = {
  getService: () => Promise<ScheduledJobsRunner>;
  now?: Date;
  env?: Record<string, string | undefined>;
};

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
};

function secretsMatch(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (providedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(providedBytes, expectedBytes);
}

function cronSecretCandidates(request: Request): string[] {
  const candidates: string[] = [];
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (match) candidates.push(match[1].trim());
  }
  const headerSecret = request.headers.get("x-cron-secret");
  if (headerSecret) candidates.push(headerSecret.trim());
  return candidates.filter((candidate) => candidate.length > 0);
}

export function isAuthorizedCronRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = env.CRON_SECRET?.trim();
  if (!expected) return false;
  return cronSecretCandidates(request).some((candidate) =>
    secretsMatch(candidate, expected),
  );
}

export async function handleCronFinalizeRequest(
  request: Request,
  deps: CronFinalizeHandlerDeps,
): Promise<Response> {
  if (!isAuthorizedCronRequest(request, deps.env)) {
    return Response.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const service = await deps.getService();
    const now = deps.now ?? new Date();
    const result = await service.runScheduledJobs(now);
    return Response.json(
      { ok: true, ...result },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("Cron finalization failed", error);
    return Response.json(
      { ok: false, error: "Finalization failed" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
