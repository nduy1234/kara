import type { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, ok, route } from "@/lib/http";
import { verifyRepair } from "@/lib/services/verifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Upload a follow-up video and run AI repair verification [repair-verification 1–3]. */
export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const form = await req.formData();
  const file = form.get("video");
  if (!(file instanceof File)) throw new HttpError(400, "Attach a follow-up video in the \"video\" field.");
  const durationSec = z.coerce.number().min(0).optional().parse(form.get("durationSec") || undefined);
  return ok(await verifyRepair(id, file, durationSec ?? null), 201);
});
