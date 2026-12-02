import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, route } from "@/lib/http";
import { getCoordinatorPlan } from "@/lib/services/coordinator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Read-only recommendations. Nothing changes until the inspector applies something. */
export const GET = route(async (req: NextRequest) => {
  const projectId = z
    .string()
    .uuid()
    .optional()
    .parse(req.nextUrl.searchParams.get("projectId") || undefined);
  return ok(await getCoordinatorPlan({ projectId }));
});
