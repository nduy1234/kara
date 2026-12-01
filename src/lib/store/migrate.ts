import { normalizeCategory } from "@/lib/domain/schemas";
import type { Database, DefectCategory } from "@/lib/domain/types";
import { DEFAULT_SETTINGS } from "./defaults";

/** Legacy categories from v1 data → engine categories. */
const LEGACY_CATEGORY: Record<string, DefectCategory> = {
  structural: "wall_crack",
  plumbing: "water_damage",
  electrical: "exposed_wiring",
  safety: "missing_materials",
  fire_safety: "installation_issue",
  envelope: "installation_issue",
  mechanical: "installation_issue",
  finishes: "incomplete_finishing",
  other: "damaged_surface",
};

export const SAMPLE_ILLUSTRATION: Record<DefectCategory, string> = {
  wall_crack: "samples/wall-crack.svg",
  water_damage: "samples/water-damage.svg",
  exposed_wiring: "samples/exposed-wiring.svg",
  missing_materials: "samples/missing-materials.svg",
  installation_issue: "samples/installation-issue.svg",
  damaged_surface: "samples/damaged-surface.svg",
  incomplete_finishing: "samples/incomplete-finishing.svg",
};

/**
 * Bring a stored database up to the current shape. Pure and idempotent, so it is
 * safe to run on every load.
 */
export function migrate(input: unknown): Database {
  const db = input as Database & { version?: number };
  db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
  const sampleIds = new Set(db.inspections.filter((i) => i.isSample).map((i) => i.id));

  for (const i of db.inspections) i.frames ??= [];
  for (const v of db.verifications) v.frames ??= [];
  for (const d of db.defects) {
    const raw = d.category as string;
    d.category = LEGACY_CATEGORY[raw] ?? normalizeCategory(raw);
    d.detectedAt ??= d.createdAt;
    d.evidenceImage ??= null;
    if (!d.evidenceImage && sampleIds.has(d.inspectionId)) d.evidenceImage = SAMPLE_ILLUSTRATION[d.category];
  }
  for (const e of db.audit) {
    if (e.actor === "Demo AI") e.actor = "Demo mode";
  }
  db.version = 2;
  return db;
}
