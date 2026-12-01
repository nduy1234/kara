import { normalizeCategory } from "@/lib/domain/schemas";
import { openLoad, recommendPriority, suggestContractor, suggestTrade } from "@/lib/domain/coordinator";
import type { Database, DefectCategory, DefectStatus } from "@/lib/domain/types";
import { DEFAULT_SETTINGS } from "./defaults";

/** v2 statuses → repair task statuses. */
const LEGACY_STATUS: Record<string, DefectStatus> = {
  open: "awaiting_review",
  ready_for_verification: "repair_submitted",
  verified: "visually_verified",
};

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

/** Seeded "after repair" illustrations for Demo-mode sample follow-ups. */
export const AFTER_ILLUSTRATION: Record<DefectCategory, string> = {
  wall_crack: "samples/after-wall-crack.svg",
  water_damage: "samples/after-water-damage.svg",
  exposed_wiring: "samples/after-exposed-wiring.svg",
  missing_materials: "samples/after-missing-materials.svg",
  installation_issue: "samples/after-installation-issue.svg",
  damaged_surface: "samples/after-damaged-surface.svg",
  incomplete_finishing: "samples/after-incomplete-finishing.svg",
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
  for (const v of db.verifications) {
    v.frames ??= [];
    v.sourceType ??= v.video ? "video" : "images";
    v.before ??= null;
    v.sameLocation ??= "unclear";
    v.evidenceQuality ??= "partial";
    v.bestAfterIndex ??= 0;
    v.observations ??= [];
    v.remainingDamage ??= [];
    v.limitations ??= [];
    v.safetyCritical ??= false;
    v.requiresHumanApproval ??= false;
    const verdict = v.override?.verdict ?? v.verdict;
    v.outcome ??= verdict === "verified" ? "visually_verified" : verdict === "not_fixed" ? "unresolved" : "human_review_required";
    v.outcomeReasons ??= ["Recorded before structured verification was introduced."];
  }
  const load = openLoad(db.defects);
  const today = new Date().toISOString().slice(0, 10);
  for (const d of db.defects) {
    const raw = d.category as string;
    d.category = LEGACY_CATEGORY[raw] ?? normalizeCategory(raw);
    const legacy = LEGACY_STATUS[d.status as string];
    if (legacy) d.status = legacy === "awaiting_review" && d.confidence < db.settings.confidenceThreshold ? "requires_human_review" : legacy;
    d.notes ??= [];
    d.approvedAt ??= d.contractorId ? d.updatedAt : null;
    d.suggestedTrade ??= suggestTrade(d);
    if (d.suggestedContractorId === undefined) d.suggestedContractorId = suggestContractor(d, db.contractors, load)?.id ?? null;
    d.suggestedDueDate ??= null;
    d.priority ??= recommendPriority(d, { today, threshold: db.settings.confidenceThreshold }).priority;
    d.detectedAt ??= d.createdAt;
    d.evidenceImage ??= null;
    if (!d.evidenceImage && sampleIds.has(d.inspectionId)) d.evidenceImage = SAMPLE_ILLUSTRATION[d.category];
  }
  for (const e of db.audit) {
    if (e.actor === "Demo AI") e.actor = "Demo mode";
  }
  db.version = 4;
  return db;
}
