import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, route } from "@/lib/http";
import { listAudit } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Read-only audit journal [audit-journal-history 2.1: no write endpoints exist]. */
export const GET = route(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const entityId = z.string().uuid().optional().parse(sp.get("entityId") || undefined);
  const limit = z.coerce.number().int().min(1).max(1000).optional().parse(sp.get("limit") || undefined);
  return ok(await listAudit({ entityId, limit }));
});
