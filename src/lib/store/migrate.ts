import { normalizeCategory } from "@/lib/domain/schemas";
import { openLoad, recommendPriority, suggestContractor, suggestTrade } from "@/lib/domain/coordinator";
import { kindFor } from "@/lib/domain/journal";
import type { AuditEvent, Database, DefectCategory, DefectStatus, VerificationDecision } from "@/lib/domain/types";
import { decideOutcome, outcomeForVerdict } from "@/lib/domain/verification";
import { appendEvent, linksFor, rechain } from "./journal-chain";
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
    const legacyVerdict = (v as typeof v & { override?: { verdict: string } | null }).override?.verdict ?? v.verdict;
    v.outcome ??=
      legacyVerdict === "verified"
        ? "visually_verified"
        : legacyVerdict === "not_fixed"
          ? "unresolved"
          : "human_review_required";
    v.outcomeReasons ??= ["Recorded before structured verification was introduced."];
  }
  const load = openLoad(db.defects);
  const today = new Date().toISOString().slice(0, 10);
  for (const d of db.defects) {
    const raw = d.category as string;
    d.category = LEGACY_CATEGORY[raw] ?? normalizeCategory(raw);
    const legacy = LEGACY_STATUS[d.status as string];
    if (legacy)
      d.status =
        legacy === "awaiting_review" && d.confidence < db.settings.confidenceThreshold
          ? "requires_human_review"
          : legacy;
    d.notes ??= [];
    d.approvedAt ??= d.contractorId ? d.updatedAt : null;
    d.suggestedTrade ??= suggestTrade(d);
    if (d.suggestedContractorId === undefined)
      d.suggestedContractorId = suggestContractor(d, db.contractors, load)?.id ?? null;
    d.suggestedDueDate ??= null;
    d.priority ??= recommendPriority(d, { today, threshold: db.settings.confidenceThreshold }).priority;
    d.detectedAt ??= d.createdAt;
    d.evidenceImage ??= null;
    if (!d.evidenceImage && sampleIds.has(d.inspectionId)) d.evidenceImage = SAMPLE_ILLUSTRATION[d.category];
  }
  for (const e of db.audit) {
    if (e.actor === "Demo AI") e.actor = "Demo mode";
  }

  // v5: append-only verification decisions, analysis history, journal links and hash chain.
  const fromVersion = db.version ?? 1;
  let convertedDecisions = 0;
  for (const i of db.inspections) {
    i.closedAt ??= null;
    i.analyses ??=
      i.analyzedAt && i.provider
        ? [
            {
              at: i.analyzedAt,
              provider: i.provider,
              model: i.model ?? "",
              summary: i.summary ?? "",
              findings: db.defects.filter((d) => d.inspectionId === i.id).length,
              frames: i.frames.length,
            },
          ]
        : [];
  }
  for (const v of db.verifications) {
    const legacy = (
      v as typeof v & { override?: { verdict: VerificationDecision["verdict"]; reason: string; at: string } | null }
    ).override;
    if (v.decisions === undefined) {
      v.decisions = [];
      if (legacy) {
        // v4 overwrote the outcome on override; restore the original from the stored provider result.
        const original = decideOutcome(v, {
          threshold: db.settings.confidenceThreshold,
          safetyCritical: v.safetyCritical,
        });
        v.outcome = original.outcome;
        v.requiresHumanApproval = original.requiresHumanApproval;
        v.decisions.push({
          id: `migrated-${v.id}`,
          at: legacy.at,
          actor: "Lead Inspector",
          verdict: legacy.verdict,
          outcome: outcomeForVerdict(legacy.verdict),
          reason: legacy.reason,
          kind: legacy.verdict === v.verdict ? "approval" : "override",
          acknowledgedSafety: v.safetyCritical && legacy.verdict === "verified",
        });
        convertedDecisions++;
      }
    }
    delete (v as { override?: unknown }).override;
  }
  const firstUnchained = db.audit.findIndex((e) => !e.hash);
  if (firstUnchained >= 0) {
    for (const e of db.audit.slice(firstUnchained) as AuditEvent[]) {
      e.kind ??= kindFor(e.action, e.message);
      e.media ??= [];
      const links = linksFor(db, e.entityType, e.entityId);
      e.projectId ??= links.projectId;
      e.inspectionId ??= links.inspectionId;
      e.defectId ??= links.defectId;
      e.contractorId ??= links.contractorId;
    }
    rechain(db.audit, firstUnchained);
  }
  if (fromVersion < 5 && db.audit.length > 0) {
    appendEvent(db, {
      action: "system.migrated",
      entityType: "settings",
      entityId: "settings",
      actor: "System",
      message: `Data migrated from v${fromVersion} to v5: journal hash-chained (${db.audit.length} events), ${convertedDecisions} verification override${convertedDecisions === 1 ? "" : "s"} converted to decision records.`,
    });
  }

  db.version = 5;
  return db;
}
