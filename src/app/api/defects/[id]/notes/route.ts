import type { NextRequest } from "next/server";
import { AddNoteSchema } from "@/lib/domain/schemas";
import { jsonBody, ok, route, routeId } from "@/lib/http";
import { addTaskNote } from "@/lib/services/defects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = await routeId(ctx.params);
  const { text } = AddNoteSchema.parse(await jsonBody(req));
  return ok(await addTaskNote(id, text), 201);
});
