import type { NextRequest } from "next/server";
import { ok, route, routeId } from "@/lib/http";
import { getReminderDraft } from "@/lib/services/coordinator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns draft text only. PhantomInspect never sends messages [repair-coordination 5.1]. */
export const GET = route(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = await routeId(ctx.params);
  return ok(await getReminderDraft(id));
});
