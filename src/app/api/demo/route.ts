import type { NextRequest } from "next/server";
import { z } from "zod";
import { jsonBody, ok, route } from "@/lib/http";
import { getDemoState, nextDemoStep, resetDemo, runDemoToEnd } from "@/lib/services/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Project Riverside guided demo [demo-experience]. Sample data and simulated results only. */
export const GET = route(async () => ok(await getDemoState()));

const ActionSchema = z.object({ action: z.enum(["next", "run_all", "reset"]) });

export const POST = route(async (req: NextRequest) => {
  const { action } = ActionSchema.parse(await jsonBody(req));
  if (action === "reset") return ok(await resetDemo());
  if (action === "run_all") return ok(await runDemoToEnd());
  return ok(await nextDemoStep());
});
