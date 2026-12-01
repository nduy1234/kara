import { ok, route } from "@/lib/http";
import { journalIntegrity } from "@/lib/services/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recompute the hash chain over the whole journal [audit-journal-history 2.4]. */
export const GET = route(async () => ok(await journalIntegrity()));
