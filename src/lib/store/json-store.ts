import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { dbPath, env } from "@/lib/env";
import type { Database } from "@/lib/domain/types";
import { assertAppendOnly } from "./integrity";
import { migrate } from "./migrate";
import { createSeedDatabase } from "./seed";

/**
 * Minimal JSON-file repository.
 * - Reads are served from an in-memory copy loaded once per process.
 * - Writes are serialized through a promise queue and persisted atomically (temp file + rename).
 * Swap this module for a real database without touching services.
 */

interface StoreState {
  db: Database | null;
  queue: Promise<unknown>;
}

const globalKey = "__phantominspect_store__";
const g = globalThis as unknown as Record<string, StoreState | undefined>;
const state: StoreState = (g[globalKey] ??= { db: null, queue: Promise.resolve() });

async function load(): Promise<Database> {
  if (state.db) return state.db;
  try {
    const raw = await fs.readFile(dbPath, "utf8");
    let parsed: { version?: number };
    try {
      parsed = JSON.parse(raw) as { version?: number };
    } catch {
      // Never replace a damaged database with sample data: the journal in it may be the only record.
      throw new Error(
        `The database file ${path.basename(dbPath)} is not valid JSON. It was left untouched; restore it from a backup or move it aside to start fresh.`,
      );
    }
    const fromVersion = parsed.version;
    state.db = migrate(parsed);
    // Save migrated data right away so the migration event is durable.
    if (fromVersion !== state.db.version) await persist(state.db);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    state.db = createSeedDatabase();
    await persist(state.db);
  }
  return state.db;
}

async function persist(db: Database): Promise<void> {
  await fs.mkdir(env.dataDir, { recursive: true });
  const tmp = path.join(env.dataDir, `db.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(tmp, dbPath);
}

/** Read-only snapshot. Callers must not mutate the returned object. */
export async function readDb(): Promise<Readonly<Database>> {
  await state.queue;
  return load();
}

/**
 * Run a mutation against the database and persist it.
 * Mutations run one at a time. If the mutator throws, nothing is persisted.
 */
export function mutateDb<T>(mutator: (db: Database) => T | Promise<T>): Promise<T> {
  const run = state.queue.then(async () => {
    const current = await load();
    const draft = structuredClone(current);
    const result = await mutator(draft);
    // Reject edits to history before anything is written [audit-journal-history 2–3].
    assertAppendOnly(current, draft);
    await persist(draft);
    state.db = draft;
    return result;
  });
  state.queue = run.catch(() => undefined);
  return run;
}
