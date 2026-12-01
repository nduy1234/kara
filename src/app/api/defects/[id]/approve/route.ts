import type { NextRequest } from "next/server";
import { ApproveTaskSchema } from "@/lib/domain/schemas";
import { jsonBody, ok, route, routeId } from "@/lib/http";
import { approveTask } from "@/lib/services/defects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Inspector approves an AI-generated task, optionally assigning a contractor [repair-coordination 3.1]. */
export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = await routeId(ctx.params);
  return ok(await approveTask(id, ApproveTaskSchema.parse(await jsonBody(req))));
});
