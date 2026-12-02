import type { NextRequest } from "next/server";
import { z } from "zod";
import { FRAME_LIMITS } from "@/lib/domain/types";
import { assertDeclaredSize, framesFromForm } from "@/lib/files";
import { HttpError, ok, route, routeId } from "@/lib/http";
import { getSettings } from "@/lib/services/settings";
import { verifyRepair, type FollowUpEvidence } from "@/lib/services/verifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Follow-up evidence → before/after verification [repair-verification 1].
 * `source=video`: `video` file + `frame:<ms>` JPEGs extracted in the browser.
 * `source=images`: `frame:<ms>` JPEGs from uploaded photos.
 * `source=sample`: seeded sample evidence (Demo mode, sample tasks only).
 */
export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = await routeId(ctx.params);
  assertDeclaredSize(req, (await getSettings()).settings.maxUploadMb, FRAME_LIMITS.verification.max);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "The upload was incomplete or malformed. Try again.");
  }
  const file = form.get("video");
  const source = z
    .enum(["video", "images", "sample"])
    .parse(form.get("source") || (file instanceof File ? "video" : "images"));
  let evidence: FollowUpEvidence;
  if (source === "sample") {
    evidence = { kind: "sample" };
  } else if (source === "video") {
    if (!(file instanceof File)) throw new HttpError(400, 'Attach a follow-up video in the "video" field.');
    const durationSec = z.coerce
      .number()
      .min(0)
      .optional()
      .parse(form.get("durationSec") || undefined);
    evidence = { kind: "video", file, frames: framesFromForm(form), durationSec: durationSec ?? null };
  } else {
    evidence = { kind: "images", frames: framesFromForm(form) };
  }
  return ok(await verifyRepair(id, evidence), 201);
});
