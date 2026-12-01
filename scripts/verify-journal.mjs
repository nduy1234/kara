// Independently verify a PhantomInspect journal without running the app [audit-journal-history 2.5].
// Usage: node scripts/verify-journal.mjs [path/to/db.json]   (default .data/db.json)
// Exits 0 when the chain is intact, 1 when any event was edited, removed, or reordered.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const file = process.argv[2] ?? ".data/db.json";
const db = JSON.parse(await readFile(file, "utf8"));
const events = db.audit ?? [];
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// Must match canonicalEvent() in src/lib/domain/journal.ts.
const canonical = (e) =>
  JSON.stringify([
    e.seq,
    e.id,
    e.at,
    e.actor,
    e.action,
    e.kind,
    e.entityType,
    e.entityId,
    e.projectId,
    e.inspectionId,
    e.defectId,
    e.contractorId,
    e.message,
    (e.media ?? []).map((m) => [m.fileName, m.label, m.sha256 ?? null]),
  ]);

let prev = "0".repeat(64);
for (let i = 0; i < events.length; i++) {
  const e = events[i];
  const problem =
    e.seq !== i + 1
      ? `has sequence number ${e.seq}, expected ${i + 1}`
      : e.prevHash !== prev
        ? "does not link to the previous event"
        : sha256(prev + canonical(e)) !== e.hash
          ? "was changed after it was recorded"
          : null;
  if (problem) {
    console.error(`BROKEN  event #${i + 1} (${e.action}) ${problem}.`);
    process.exit(1);
  }
  prev = e.hash;
}

// Verifications must keep their decisions as an append-only list next to the original result.
const bad = (db.verifications ?? []).filter((v) => !Array.isArray(v.decisions) || "override" in v);
if (bad.length) {
  console.error(`BROKEN  ${bad.length} verification record(s) are missing their decision history.`);
  process.exit(1);
}
console.log(`OK  ${events.length} events verified. Head hash ${prev}`);
