import type { NextRequest } from "next/server";
import { UpdateSettingsSchema } from "@/lib/domain/schemas";
import { jsonBody, ok, route } from "@/lib/http";
import { getSettings, updateSettings } from "@/lib/services/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Never returns the API key, only whether one is configured [security-privacy-testing 1.2]. */
export const GET = route(async () => ok(await getSettings()));

export const PUT = route(async (req: NextRequest) => {
  const input = UpdateSettingsSchema.parse(await jsonBody(req));
  return ok(await updateSettings(input));
});
