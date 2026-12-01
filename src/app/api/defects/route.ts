import type { NextRequest } from "next/server";
import { DefectFilterSchema } from "@/lib/domain/schemas";
import { ok, route } from "@/lib/http";
import { listDefects } from "@/lib/services/defects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const filter = DefectFilterSchema.parse({
    status: sp.get("status") || undefined,
    severity: sp.get("severity") || undefined,
    category: sp.get("category") || undefined,
    projectId: sp.get("projectId") || undefined,
  });
  return ok(await listDefects({ ...filter, includeLowConfidence: sp.get("all") === "1" }));
});
