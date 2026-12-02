import type { NextRequest } from "next/server";
import { UpdateDefectSchema } from "@/lib/domain/schemas";
import { HttpError, jsonBody, ok, route, routeId } from "@/lib/http";
import { getDefect, updateDefect } from "@/lib/services/defects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: NextRequest, ctx: Ctx) => {
  const id = await routeId(ctx.params);
  const result = await getDefect(id);
  if (!result) throw new HttpError(404, "Defect not found.");
  return ok(result);
});

export const PATCH = route(async (req: NextRequest, ctx: Ctx) => {
  const id = await routeId(ctx.params);
  const input = UpdateDefectSchema.parse(await jsonBody(req));
  return ok(await updateDefect(id, input));
});
