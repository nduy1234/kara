import "server-only";
import { HttpError } from "@/lib/http";

/**
 * In-process registry of long-running jobs (analysis, verification). It tells a job that is really
 * running apart from a status left behind by a server that stopped mid-job, which can be restarted
 * [video-inspection-workflow 2.3, 2.8, repair-verification 1.9]. PhantomInspect runs as one Node process
 * with a local JSON store, so process memory is the right scope.
 */
const key = "__phantominspect_jobs__";
const g = globalThis as unknown as Record<string, Set<string> | undefined>;
const jobs: Set<string> = (g[key] ??= new Set());

export function isRunning(id: string): boolean {
  return jobs.has(id);
}

/** Run `fn` as the only job with this id. A second call while it runs gets 409. */
export async function runExclusive<T>(id: string, conflictMessage: string, fn: () => Promise<T>): Promise<T> {
  if (jobs.has(id)) throw new HttpError(409, conflictMessage);
  jobs.add(id);
  try {
    return await fn();
  } finally {
    jobs.delete(id);
  }
}
