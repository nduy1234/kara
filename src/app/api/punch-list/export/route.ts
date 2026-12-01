import type { NextRequest } from "next/server";
import { DefectFilterSchema } from "@/lib/domain/schemas";
import { route } from "@/lib/http";
import { defectsToCsv, listDefects } from "@/lib/services/defects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** CSV export of the filtered punch list (R4.3). */
export const GET = route(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const filter = DefectFilterSchema.parse({
    status: sp.get("status") || undefined,
    severity: sp.get("severity") || undefined,
    projectId: sp.get("projectId") || undefined,
  });
  const csv = defectsToCsv(await listDefects(filter));
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="phantominspect-punch-list-${stamp}.csv"`,
    },
  });
});
