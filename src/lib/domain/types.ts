export const SEVERITIES = ["critical", "major", "minor"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const DEFECT_CATEGORIES = [
  "structural",
  "electrical",
  "plumbing",
  "finishes",
  "fire_safety",
  "envelope",
  "mechanical",
  "safety",
  "other",
] as const;
export type DefectCategory = (typeof DEFECT_CATEGORIES)[number];

export const INSPECTION_STATUSES = ["uploaded", "analyzing", "completed", "failed"] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export const DEFECT_STATUSES = [
  "open",
  "assigned",
  "in_progress",
  "ready_for_verification",
  "verified",
  "dismissed",
] as const;
export type DefectStatus = (typeof DEFECT_STATUSES)[number];

export const VERDICTS = ["verified", "not_fixed", "inconclusive"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const PROVIDER_MODES = ["auto", "gemini", "mock"] as const;
export type ProviderMode = (typeof PROVIDER_MODES)[number];

export type ProviderName = "gemini" | "demo";

export interface VideoRef {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number | null;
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
  timestampSec: number;
  confidence: number;
  recommendation: string;
  status: DefectStatus;
  contractorId: string | null;
  dueDate: string | null;
  /** Still frame captured from the source video at `timestampSec` (`<uuid>.jpg`). */
  evidenceImage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationOverride {
  verdict: Verdict;
  reason: string;
  at: string;
}

export interface Verification {
  id: string;
  defectId: string;
  video: VideoRef;
  verdict: Verdict;
  confidence: number;
  reasoning: string;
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
  model: string;
  confidenceThreshold: number;
  inspectionFocus: string;
  maxUploadMb: number;
}

export interface Database {
  version: 1;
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
