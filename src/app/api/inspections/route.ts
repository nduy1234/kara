import type { NextRequest } from "next/server";
import { CreateInspectionFieldsSchema } from "@/lib/domain/schemas";
import { FRAME_LIMITS } from "@/lib/domain/types";
import { assertDeclaredSize, framesFromForm } from "@/lib/files";
import { HttpError, ok, route } from "@/lib/http";
import { createInspection, listInspections } from "@/lib/services/inspections";
import { getSettings } from "@/lib/services/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => ok(await listInspections()));

/**
 * Multipart upload [video-inspection-workflow 1, 6]: `video` file, metadata fields, and
 * extracted frames as `frame:<milliseconds>` JPEG fields.
 */
export const POST = route(async (req: NextRequest) => {
  assertDeclaredSize(req, (await getSettings()).settings.maxUploadMb, FRAME_LIMITS.inspection.max);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "The upload was incomplete or malformed. Try again.");
  }
  const file = form.get("video");
  if (!(file instanceof File)) throw new HttpError(400, 'Attach a video file in the "video" field.');
  const fields = CreateInspectionFieldsSchema.parse({
    title: form.get("title"),
    projectId: form.get("projectId"),
    location: form.get("location") ?? undefined,
    inspector: form.get("inspector") || undefined,
    durationSec: form.get("durationSec") || undefined,
  });
  const inspection = await createInspection({ file, frames: framesFromForm(form), ...fields });
  return ok(inspection, 201);
});
