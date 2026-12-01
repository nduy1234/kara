import type { NextRequest } from "next/server";
import { z } from "zod";
import { route } from "@/lib/http";
import { generateReport, pdfResponse } from "@/lib/services/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST so that generating a report, which is journaled, is never triggered by a prefetch or crawler. */
export const POST = route(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = z
    .string()
    .uuid()
    .parse((await ctx.params).id);
  return pdfResponse(await generateReport({ projectId: id }));
});
