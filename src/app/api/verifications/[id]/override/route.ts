import type { NextRequest } from "next/server";
import { OverrideVerificationSchema } from "@/lib/domain/schemas";
import { jsonBody, ok, route, routeId } from "@/lib/http";
import { overrideVerification } from "@/lib/services/verifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const id = await routeId(ctx.params);
  const { verdict, reason, acknowledgeSafety } = OverrideVerificationSchema.parse(await jsonBody(req));
  return ok(await overrideVerification(id, verdict, reason, acknowledgeSafety === true));
});
