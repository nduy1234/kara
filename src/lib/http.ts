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

/** Wrap a route handler so thrown errors become JSON responses. */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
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
