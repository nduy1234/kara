import type { NextRequest } from "next/server";
import { HttpError, ok, route, routeId } from "@/lib/http";
import { getInspection } from "@/lib/services/inspections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = await routeId(ctx.params);
  const result = await getInspection(id);
  if (!result) throw new HttpError(404, "Inspection not found.");
  return ok(result);
});
