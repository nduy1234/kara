import type { NextRequest } from "next/server";
import { CreateInspectionFieldsSchema } from "@/lib/domain/schemas";
import { HttpError, ok, route } from "@/lib/http";
import { createInspection, listInspections } from "@/lib/services/inspections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => ok(await listInspections()));

/** Multipart upload of a walkthrough video [video-inspection-workflow 1]. */
export const POST = route(async (req: NextRequest) => {
  const form = await req.formData();
  const file = form.get("video");
  if (!(file instanceof File)) throw new HttpError(400, "Attach a video file in the \"video\" field.");
  const fields = CreateInspectionFieldsSchema.parse({
    title: form.get("title"),
    projectId: form.get("projectId"),
    location: form.get("location") ?? undefined,
    inspector: form.get("inspector") || undefined,
    durationSec: form.get("durationSec") || undefined,
  });
  const inspection = await createInspection({ file, ...fields });
  return ok(inspection, 201);
});
