import type { NextRequest } from "next/server";
import { ok, route } from "@/lib/http";
import { listAudit } from "@/lib/services/audit";
import { parseJournalFilter, queryJournal } from "@/lib/services/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only journal [audit-journal-history 2.1, 6.4]. Filters: projectId, inspectionId, defectId,
 * contractorId, kind, status, from, to, q, order, limit. `entityId` is kept for older callers.
 */
export const GET = route(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const entityId = sp.get("entityId");
  if (entityId) return ok(await listAudit({ entityId }));
  const filter = parseJournalFilter((k) => sp.get(k) ?? undefined, { limit: 1000 });
  return ok((await queryJournal(filter)).events);
});
