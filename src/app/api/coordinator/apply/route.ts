import type { NextRequest } from "next/server";
import { ApplySuggestionsSchema } from "@/lib/domain/schemas";
import { jsonBody, ok, route } from "@/lib/http";
import { applySuggestions } from "@/lib/services/defects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apply suggestions the inspector selected and confirmed. Each change is audited. */
export const POST = route(async (req: NextRequest) => {
  const { defectIds, kind } = ApplySuggestionsSchema.parse(await jsonBody(req));
  return ok(await applySuggestions(defectIds, kind));
});
