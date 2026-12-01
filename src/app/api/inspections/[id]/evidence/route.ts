import type { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, ok, route } from "@/lib/http";
import { saveEvidenceFrames } from "@/lib/services/inspections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FRAMES = 100;

/** Multipart: one JPEG per field, field name = defect ID [defect-detection-evidence 4.6]. */
export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const form = await req.formData();
  const frames: Array<{ defectId: string; file: File }> = [];
  for (const [key, value] of form.entries()) {
    if (!(value instanceof File)) continue;
    frames.push({ defectId: z.string().uuid().parse(key), file: value });
  }
  if (frames.length === 0) throw new HttpError(400, "Attach at least one evidence frame.");
  if (frames.length > MAX_FRAMES) throw new HttpError(400, `Attach at most ${MAX_FRAMES} frames.`);
  return ok({ saved: await saveEvidenceFrames(id, frames) }, 201);
});
