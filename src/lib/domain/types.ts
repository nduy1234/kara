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
  missing_materials: "components that should be installed but are absent: cover plates, trim, insulation, guardrails, hardware, fixtures",
  installation_issue: "visibly incorrect installation: misaligned, unsupported, unsealed penetrations, wrong orientation, poor fastening",
  damaged_surface: "dents, gouges, scratches, chips, holes, or broken surfaces on walls, floors, doors, or fixtures",
  incomplete_finishing: "unfinished or poor finish work: missing paint, overspray, unsanded patches, missing caulk, uneven tile",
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
}

/** A still frame extracted from a video, stored as `<uuid>.jpg`. */
export interface FrameRef {
  fileName: string;
  timestampSec: number;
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
  detectedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationOverride {
  verdict: Verdict;
  reason: string;
  at: string;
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
  override: VerificationOverride | null;
  createdAt: string;
}

export type AuditEntityType =
  | "project"
  | "inspection"
  | "defect"
  | "contractor"
  | "verification"
  | "settings";

export interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  message: string;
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
  version: 4;
  projects: Project[];
  contractors: Contractor[];
  inspections: Inspection[];
  defects: Defect[];
  verifications: Verification[];
  audit: AuditEvent[];
  settings: Settings;
}

/** Effective verdict after any manual override. */
export function effectiveVerdict(v: Verification): Verdict {
  return v.override?.verdict ?? v.verdict;
}

/** Frame limits shared by the browser extractor and server validation. */
export const FRAME_LIMITS = {
  inspection: { min: 1, max: 24 },
  verification: { min: 1, max: 8 },
  maxBytes: 1.5 * 1024 * 1024,
  maxWidth: 960,
} as const;
