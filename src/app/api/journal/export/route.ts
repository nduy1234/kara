import type { NextRequest } from "next/server";
import { route } from "@/lib/http";
import { journalCsv, parseJournalFilter } from "@/lib/services/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const csv = await journalCsv(parseJournalFilter((k) => sp.get(k) ?? undefined, { order: "asc" }));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="phantominspect-journal-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
});
