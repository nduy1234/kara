import { ok, route } from "@/lib/http";
import { listProjects } from "@/lib/services/contractors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => ok(await listProjects()));
