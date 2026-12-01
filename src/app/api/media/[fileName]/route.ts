import type { NextRequest } from "next/server";
import { streamVideo } from "@/lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Stream an uploaded video with Range support so the player can seek to evidence timestamps. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ fileName: string }> }) {
  const { fileName } = await ctx.params;
  return streamVideo(fileName, req.headers.get("range"));
}
