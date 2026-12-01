import type { NextRequest } from "next/server";
import { z } from "zod";
import { framesFromForm } from "@/lib/files";
import { HttpError, ok, route } from "@/lib/http";
import { verifyRepair } from "@/lib/services/verifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Follow-up video plus `frame:<milliseconds>` JPEG fields → repair verdict [repair-verification 1–3]. */
export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "The upload was incomplete or malformed. Try again.");
  }
  const file = form.get("video");
  if (!(file instanceof File)) throw new HttpError(400, "Attach a follow-up video in the \"video\" field.");
  const durationSec = z.coerce.number().min(0).optional().parse(form.get("durationSec") || undefined);
  return ok(await verifyRepair(id, file, framesFromForm(form), durationSec ?? null), 201);
});
