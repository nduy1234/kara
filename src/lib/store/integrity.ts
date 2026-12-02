import type { Database } from "@/lib/domain/types";

/**
 * Storage-level guard [audit-journal-history 2–3]. Every mutation is checked before it is saved:
 * journal events, verification results, decisions, notes, analysis runs, original evidence, and
 * records themselves may only be appended to, never edited or removed. A violation throws and the
 * whole mutation is discarded.
 */
export class IntegrityError extends Error {
  constructor(message: string) {
    super(`Integrity violation: ${message}`);
    this.name = "IntegrityError";
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function assertPrefix(label: string, before: readonly unknown[], after: readonly unknown[]) {
  if (after.length < before.length) throw new IntegrityError(`${label} were removed.`);
  for (let i = 0; i < before.length; i++) {
    if (!same(before[i], after[i])) throw new IntegrityError(`${label} #${i + 1} was changed.`);
  }
}

export function assertAppendOnly(prev: Readonly<Database>, next: Readonly<Database>): void {
  assertPrefix("Journal events", prev.audit, next.audit);

  const nextVerifications = new Map(next.verifications.map((v) => [v.id, v]));
  for (const v of prev.verifications) {
    const n = nextVerifications.get(v.id);
    if (!n) throw new IntegrityError(`verification ${v.id} was removed.`);
    const { decisions: a, ...coreA } = v;
    const { decisions: b, ...coreB } = n;
    if (!same(coreA, coreB)) throw new IntegrityError(`verification ${v.id} was changed. Record a decision instead.`);
    assertPrefix(`Decisions on verification ${v.id}`, a, b);
  }

  const nextDefects = new Map(next.defects.map((d) => [d.id, d]));
  for (const d of prev.defects) {
    const n = nextDefects.get(d.id);
    if (!n) throw new IntegrityError(`repair task ${d.id} was removed.`);
    if (n.evidenceImage !== d.evidenceImage || n.detectedAt !== d.detectedAt || n.timestampSec !== d.timestampSec) {
      throw new IntegrityError(`original evidence of repair task ${d.id} was changed.`);
    }
    assertPrefix(`Notes on repair task ${d.id}`, d.notes, n.notes);
  }

  const nextInspections = new Map(next.inspections.map((i) => [i.id, i]));
  for (const i of prev.inspections) {
    const n = nextInspections.get(i.id);
    if (!n) throw new IntegrityError(`inspection ${i.id} was removed.`);
    if (!same(i.frames, n.frames) || !same(i.video, n.video))
      throw new IntegrityError(`uploaded evidence of inspection ${i.id} was changed.`);
    assertPrefix(`Analysis runs of inspection ${i.id}`, i.analyses, n.analyses);
  }
}
