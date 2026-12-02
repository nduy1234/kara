// Independently verify a PhantomInspect journal without running the app [audit-journal-history 2.5].
// Usage: node scripts/verify-journal.mjs [path/to/db.json] [--head <hash>]   (default .data/db.json)
// Exits 0 when the chain is intact, 1 when any event was edited, removed, or reordered.
//
// The chain alone cannot show that the newest events were deleted. Pass a head hash you recorded
// earlier (shown on the journal page and in every PDF report) with --head: the check then also fails
// unless that event is still in the chain, so removing it or anything before it is detected.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const headAt = args.indexOf("--head");
const expectedHead = headAt >= 0 ? args[headAt + 1] : null;
if (headAt >= 0 && !/^[0-9a-f]{64}$/.test(expectedHead ?? "")) {
  console.error("Usage: node scripts/verify-journal.mjs [db.json] [--head <64-character hex hash>]");
  process.exit(2);
}
const file = args.filter((a, i) => !a.startsWith("--") && !(headAt >= 0 && i === headAt + 1))[0] ?? ".data/db.json";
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
if (expectedHead) {
  const at = events.findIndex((e) => e.hash === expectedHead);
  if (at < 0) {
    console.error(
      `BROKEN  the recorded head ${expectedHead.slice(0, 12)}… is not in the journal. Events were removed (journal now has ${events.length}).`,
    );
    process.exit(1);
  }
  console.log(`OK  recorded head is event #${at + 1}; ${events.length - at - 1} event(s) were added after it.`);
}
console.log(`OK  ${events.length} events verified. Head hash ${prev}`);
