import { NextResponse } from "next/server";
import { z, ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}

/** Convert any thrown error into a safe JSON error response. */
export function handleError(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          message: "Invalid input",
          issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 400 },
    );
  }
  if (err instanceof HttpError) {
    return NextResponse.json({ error: { message: err.message } }, { status: err.status });
  }
  console.error("[api] unexpected error:", err instanceof Error ? err.message : err);
  return NextResponse.json({ error: { message: "Internal server error" } }, { status: 500 });
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Reject state-changing requests sent by another site [security-privacy-testing 2.6]. PhantomInspect
 * has no login, so without this any page the inspector visits could post to a local instance.
 * Browsers send `Sec-Fetch-Site` and `Origin` on cross-site requests; non-browser clients (scripts,
 * curl) send neither and are allowed.
 */
export function assertSameOrigin(req: Request): void {
  if (SAFE_METHODS.has(req.method)) return;
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    throw new HttpError(403, "Cross-site requests are not allowed.");
  }
  // Pages cannot set Sec-Fetch-Site, so a browser that says "same-origin" is trusted even when a
  // hosting proxy rewrites the Host header.
  if (site === "same-origin") return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  let originHost: string | null = null;
  try {
    originHost = origin === "null" ? null : new URL(origin).host;
  } catch {
    originHost = null;
  }
  if (originHost !== host) throw new HttpError(403, "Cross-site requests are not allowed.");
}

/**
 * Parse a JSON request body. A missing JSON content type is 415 (which also stops cross-site HTML
 * forms, which cannot send it), and a body that is not valid JSON is 400 rather than a server error.
 */
export async function jsonBody(req: Request): Promise<unknown> {
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/([\w.+-]+\+)?json\b/i.test(type)) {
    throw new HttpError(415, "Send the request body as JSON with Content-Type: application/json.");
  }
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
}

/** Wrap a route handler so thrown errors become JSON responses and cross-site writes are refused. */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      if (args[0] instanceof Request) assertSameOrigin(args[0]);
      return await handler(...args);
    } catch (err) {
      return handleError(err);
    }
  };
}

const RouteIdSchema = z.object({ id: z.string().uuid() });

/** Read a record id from route params and reject anything that is not a UUID with 400 [security-privacy-testing 2.2]. */
export async function routeId(params: Promise<{ id: string }>): Promise<string> {
  return RouteIdSchema.parse(await params).id;
}
