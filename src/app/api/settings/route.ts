import type { NextRequest } from "next/server";
import { UpdateSettingsSchema } from "@/lib/domain/schemas";
import { ok, route } from "@/lib/http";
import { getSettings, updateSettings } from "@/lib/services/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Never returns the API key, only whether one is configured (R8.1). */
export const GET = route(async () => ok(await getSettings()));

export const PUT = route(async (req: NextRequest) => {
  const input = UpdateSettingsSchema.parse(await req.json());
  return ok(await updateSettings(input));
});
