export const SEVERITIES = ["critical", "major", "minor"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Defect categories supported by the inspection engine [defect-detection-evidence 1.2]. */
export const DEFECT_CATEGORIES = [
  "wall_crack",
  "water_damage",
  "exposed_wiring",
  "missing_materials",
  "installation_issue",
  "damaged_surface",
  "incomplete_finishing",
] as const;
export type DefectCategory = (typeof DEFECT_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<DefectCategory, string> = {
  wall_crack: "Wall crack",
  water_damage: "Water damage / moisture",
  exposed_wiring: "Exposed electrical wiring",
  missing_materials: "Missing materials",
  installation_issue: "Installation problem",
  damaged_surface: "Damaged surface",
  incomplete_finishing: "Incomplete finishing",
};

/** What the model is told each category means. */
export const CATEGORY_DEFINITION: Record<DefectCategory, string> = {
  wall_crack: "cracks in walls, ceilings, drywall joints, plaster, masonry, or concrete",
  water_damage: "water stains, moisture marks, discoloration from leaks, mold, efflorescence, standing water",
  exposed_wiring: "exposed conductors, open junction boxes, missing cover plates, unsecured cables",
  missing_materials:
    "components that should be installed but are absent: cover plates, trim, insulation, guardrails, hardware, fixtures",
  installation_issue:
    "visibly incorrect installation: misaligned, unsupported, unsealed penetrations, wrong orientation, poor fastening",
  damaged_surface: "dents, gouges, scratches, chips, holes, or broken surfaces on walls, floors, doors, or fixtures",
  incomplete_finishing:
    "unfinished or poor finish work: missing paint, overspray, unsanded patches, missing caulk, uneven tile",
};

export const INSPECTION_STATUSES = ["uploaded", "analyzing", "completed", "failed"] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

/** Repair task lifecycle [repair-coordination 2]. `dismissed` is kept for rejected false positives. */
export const DEFECT_STATUSES = [
  "detected",
  "awaiting_review",
  "assigned",
  "in_progress",
  "repair_submitted",
  "verification_pending",
  "visually_verified",
  "unresolved",
  "requires_human_review",
  "dismissed",
] as const;
export type DefectStatus = (typeof DEFECT_STATUSES)[number];

/** 1 = do now … 4 = when convenient. */
export const PRIORITIES = [1, 2, 3, 4] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface TaskNote {
  id: string;
  at: string;
  author: string;
  text: string;
}

export const VERDICTS = ["verified", "not_fixed", "inconclusive"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** `mock` is the stored value for Demo mode (kept for compatibility with existing data). */
export const PROVIDER_MODES = ["auto", "gemini", "openai", "mock"] as const;
export type ProviderMode = (typeof PROVIDER_MODES)[number];

export type ProviderName = "gemini" | "openai" | "demo";

export const PROVIDER_LABEL: Record<ProviderName, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI-compatible",
  demo: "Demo mode (simulated)",
};

export interface VideoRef {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number | null;
  /** SHA-256 of the stored file, recorded at upload. */
  sha256?: string;
}

/** A still frame extracted from a video, stored as `<uuid>.jpg`. */
export interface FrameRef {
  fileName: string;
  timestampSec: number;
  /** SHA-256 of the stored file, recorded at upload for traceability. */
  sha256?: string;
}

export interface Project {
  id: string;
  name: string;
  address: string;
  createdAt: string;
}

export interface Contractor {
  id: string;
  name: string;
  company: string;
  trade: string;
  email: string;
  createdAt: string;
}

export interface Inspection {
  id: string;
  projectId: string;
  title: string;
  location: string;
  inspector: string;
  video: VideoRef | null;
  /** Representative frames extracted from the video, in time order. These are what the AI analyzes. */
  frames: FrameRef[];
  status: InspectionStatus;
  provider: ProviderName | null;
  model: string | null;
  summary: string | null;
  error: string | null;
  createdAt: string;
  analyzedAt: string | null;
  isSample: boolean;
  /** Every analysis run, oldest first. Append-only; `summary` mirrors the latest run. */
  analyses: AnalysisRun[];
  /** Set when every repair task from this inspection is visually verified or dismissed. */
  closedAt: string | null;
  /** Set when a Demo reset archived this sample inspection. Kept for the journal, hidden from lists. */
  archivedAt?: string | null;
}

export interface AnalysisRun {
  at: string;
  provider: ProviderName;
  model: string;
  summary: string;
  findings: number;
  frames: number;
}

export interface Defect {
  id: string;
  inspectionId: string;
  projectId: string;
  title: string;
  description: string;
  category: DefectCategory;
  severity: Severity;
  location: string;
  /** Original video timestamp of the evidence frame. */
  timestampSec: number;
  confidence: number;
  /** Suggested corrective action. */
  recommendation: string;
  /** Current repair status. */
  status: DefectStatus;
  contractorId: string | null;
  dueDate: string | null;
  /** Repair priority set by the coordinator at task creation; the inspector can change it. */
  priority: Priority;
  /** Coordinator suggestions, stored so they are stable and auditable. Never applied without approval. */
  suggestedTrade: string;
  suggestedContractorId: string | null;
  suggestedDueDate: string | null;
  /** When an inspector approved the AI-generated task. */
  approvedAt: string | null;
  notes: TaskNote[];
  /** Evidence image: a frame file name in uploads, or `samples/<name>.svg` for seeded sample data. */
  evidenceImage: string | null;
  /** Set when a later analysis of the same inspection replaced this unreviewed task. */
  supersededAt?: string | null;
  detectedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** A human decision on a verification. Appended, never edited [audit-journal-history 3]. */
export interface VerificationDecision {
  id: string;
  at: string;
  actor: string;
  verdict: Verdict;
  outcome: VerificationOutcome;
  reason: string;
  /** "approval" when the person agreed with the provider verdict, otherwise "override". */
  kind: "approval" | "override";
  acknowledgedSafety: boolean;
}

/** The three verification outcomes [repair-verification 3]. */
export const VERIFICATION_OUTCOMES = ["visually_verified", "unresolved", "human_review_required"] as const;
export type VerificationOutcome = (typeof VERIFICATION_OUTCOMES)[number];

export const OUTCOME_LABEL: Record<VerificationOutcome, string> = {
  visually_verified: "Visually verified",
  unresolved: "Unresolved",
  human_review_required: "Human review required",
};

export type ObservationKind = "resolved" | "remaining_damage" | "new_issue" | "unclear";

export interface VerificationObservation {
  /** Index into `frames` (the follow-up evidence). */
  afterFrameIndex: number;
  finding: string;
  kind: ObservationKind;
}

export interface Verification {
  id: string;
  defectId: string;
  /** Follow-up video, or null when the evidence was uploaded as images (or is seeded sample evidence). */
  video: VideoRef | null;
  sourceType: "video" | "images" | "sample";
  /** Follow-up evidence frames, in order. */
  frames: FrameRef[];
  /** The original evidence frame the follow-up was compared with. */
  before: FrameRef | null;
  /** Raw provider verdict. The task status follows `outcome`, not this. */
  verdict: Verdict;
  confidence: number;
  /** Explanation of the verdict, grounded in what is visible. */
  reasoning: string;
  sameLocation: "yes" | "no" | "unclear";
  evidenceQuality: "good" | "partial" | "poor";
  /** Follow-up frame that best shows the repaired area. */
  bestAfterIndex: number;
  observations: VerificationObservation[];
  remainingDamage: string[];
  limitations: string[];
  outcome: VerificationOutcome;
  /** Why the outcome was chosen, including any routing to human review. */
  outcomeReasons: string[];
  /** True when a person must approve before the task can be visually verified. */
  requiresHumanApproval: boolean;
  safetyCritical: boolean;
  provider: ProviderName;
  model: string;
  /** Human decisions, oldest first. The provider result above never changes. */
  decisions: VerificationDecision[];
  createdAt: string;
}

export type AuditEntityType = "project" | "inspection" | "defect" | "contractor" | "verification" | "settings";

/** Journal categories shown and filtered in the inspection record [audit-journal-history 1]. */
export const JOURNAL_KINDS = [
  "video_upload",
  "processing",
  "defect_detected",
  "evidence",
  "ai_recommendation",
  "human_approval",
  "assignment",
  "contractor_update",
  "task_update",
  "note",
  "follow_up_upload",
  "verification_result",
  "unresolved",
  "final_status",
  "report",
  "admin",
] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

export const JOURNAL_KIND_LABEL: Record<JournalKind, string> = {
  video_upload: "Video upload",
  processing: "Inspection processing",
  defect_detected: "Defect detected",
  evidence: "Original evidence",
  ai_recommendation: "AI recommendation",
  human_approval: "Human approval",
  assignment: "Repair assignment",
  contractor_update: "Contractor update",
  task_update: "Task update",
  note: "Note",
  follow_up_upload: "Follow-up upload",
  verification_result: "Verification result",
  unresolved: "Unresolved defect",
  final_status: "Final inspection status",
  report: "Report",
  admin: "Administration",
};

export interface JournalMedia {
  fileName: string;
  label: string;
  sha256?: string;
}

/**
 * One journal entry. Append-only and hash-chained: `hash = SHA-256(prevHash + canonical(event))`
 * [audit-journal-history 2].
 */
export interface AuditEvent {
  /** 1-based position in the journal. */
  seq: number;
  id: string;
  at: string;
  actor: string;
  action: string;
  kind: JournalKind;
  entityType: AuditEntityType;
  entityId: string;
  projectId: string | null;
  inspectionId: string | null;
  defectId: string | null;
  contractorId: string | null;
  message: string;
  media: JournalMedia[];
  prevHash: string;
  hash: string;
}

export interface Settings {
  providerMode: ProviderMode;
  /** Gemini model name. */
  model: string;
  /** Model name for the OpenAI-compatible provider. */
  openaiModel: string;
  confidenceThreshold: number;
  inspectionFocus: string;
  maxUploadMb: number;
}

export interface Database {
  version: 5;
  projects: Project[];
  contractors: Contractor[];
  inspections: Inspection[];
  defects: Defect[];
  verifications: Verification[];
  audit: AuditEvent[];
  settings: Settings;
}

export function latestDecision(v: Pick<Verification, "decisions">): VerificationDecision | null {
  return v.decisions.at(-1) ?? null;
}

/** Verdict after the latest human decision, if any. */
export function effectiveVerdict(v: Pick<Verification, "decisions" | "verdict">): Verdict {
  return latestDecision(v)?.verdict ?? v.verdict;
}

/** Outcome after the latest human decision, if any. The original outcome stays on the record. */
export function effectiveOutcome(v: Pick<Verification, "decisions" | "outcome">): VerificationOutcome {
  return latestDecision(v)?.outcome ?? v.outcome;
}

/** True while a safety-critical result still waits for a person's approval. */
export function awaitingApproval(v: Pick<Verification, "decisions" | "requiresHumanApproval">): boolean {
  return v.requiresHumanApproval && v.decisions.length === 0;
}

/** Frame limits shared by the browser extractor and server validation. */
export const FRAME_LIMITS = {
  inspection: { min: 1, max: 24 },
  verification: { min: 1, max: 8 },
  maxBytes: 1.5 * 1024 * 1024,
  maxWidth: 960,
} as const;
