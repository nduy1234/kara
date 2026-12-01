import type { NextRequest } from "next/server";
import { CreateContractorSchema } from "@/lib/domain/schemas";
import { jsonBody, ok, route } from "@/lib/http";
import { createContractor, listContractors } from "@/lib/services/contractors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => ok(await listContractors()));

export const POST = route(async (req: NextRequest) => {
  const input = CreateContractorSchema.parse(await jsonBody(req));
  return ok(await createContractor(input), 201);
});
