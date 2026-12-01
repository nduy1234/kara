import type { NextRequest } from "next/server";
import { ok, route } from "@/lib/http";
import { analyzeInspection } from "@/lib/services/inspections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Gemini video processing can take a while. */
export const maxDuration = 300;

export const POST = route(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return ok(await analyzeInspection(id));
});
