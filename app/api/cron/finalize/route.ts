import { handleCronFinalizeRequest } from "@/lib/sonder/cron";
import { getScheduledSonderService } from "@/lib/sonder/runtime";

// Scheduled server-side finalization for every Creator. Protect with
// CRON_SECRET supplied as `Authorization: Bearer <secret>` or
// `x-cron-secret`. Next 16 cacheComponents does not support route segment
// config exports (dynamic/runtime), so reading request headers keeps this GET
// dynamic and every response is explicitly no-store.
async function handle(request: Request): Promise<Response> {
  return handleCronFinalizeRequest(request, {
    getService: getScheduledSonderService,
  });
}

export async function GET(request: Request): Promise<Response> {
  return handle(request);
}

export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
