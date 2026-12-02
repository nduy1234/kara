import type { NextRequest } from "next/server";
import { z } from "zod";
import { route } from "@/lib/http";
import { generateReport, pdfResponse } from "@/lib/services/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = route(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = z
    .string()
    .uuid()
    .parse((await ctx.params).id);
  return pdfResponse(await generateReport({ projectId: "", inspectionId: id }));
});
