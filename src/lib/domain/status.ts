import type { DefectStatus, Verdict } from "./types";

/** Allowed repair task transitions [repair-coordination 2.2]. */
const TRANSITIONS: Record<DefectStatus, readonly DefectStatus[]> = {
  detected: ["awaiting_review", "requires_human_review", "dismissed"],
  awaiting_review: ["assigned", "requires_human_review", "dismissed"],
  requires_human_review: ["awaiting_review", "assigned", "visually_verified", "unresolved", "dismissed"],
  assigned: ["in_progress", "repair_submitted", "awaiting_review", "dismissed"],
  in_progress: ["repair_submitted", "assigned", "dismissed"],
  repair_submitted: ["verification_pending", "in_progress", "assigned"],
  verification_pending: ["visually_verified", "unresolved", "requires_human_review", "repair_submitted"],
  unresolved: ["assigned", "in_progress", "repair_submitted", "requires_human_review"],
  visually_verified: [],
  dismissed: ["awaiting_review"],
};

export function canTransition(from: DefectStatus, to: DefectStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

export function nextStatuses(from: DefectStatus): readonly DefectStatus[] {
  return TRANSITIONS[from];
}

/** Transitions that record a human judgment and therefore need a written reason. */
export function requiresReason(from: DefectStatus, to: DefectStatus): boolean {
  return (from === "requires_human_review" && (to === "visually_verified" || to === "unresolved")) || to === "dismissed";
}

/** Statuses a verification upload may start from. */
export const VERIFIABLE_STATUSES: readonly DefectStatus[] = ["repair_submitted", "verification_pending", "unresolved", "requires_human_review"];

/**
 * Status after an AI verification [repair-verification 3]:
 * verified ≥ threshold → visually_verified; not_fixed → unresolved; anything else → requires_human_review.
 */
export function statusAfterVerdict(verdict: Verdict, confidence: number, threshold: number): DefectStatus {
  if (verdict === "verified" && confidence >= threshold) return "visually_verified";
  if (verdict === "not_fixed") return "unresolved";
  return "requires_human_review";
}

/** Status after an inspector override, which is final regardless of confidence. */
export function statusAfterOverride(verdict: Verdict): DefectStatus {
  return verdict === "verified" ? "visually_verified" : verdict === "not_fixed" ? "unresolved" : "requires_human_review";
}

export const DEFECT_STATUS_LABEL: Record<DefectStatus, string> = {
  detected: "Detected",
  awaiting_review: "Awaiting review",
  assigned: "Assigned",
  in_progress: "In progress",
  repair_submitted: "Repair submitted",
  verification_pending: "Verification pending",
  visually_verified: "Visually verified",
  unresolved: "Unresolved",
  requires_human_review: "Requires human review",
  dismissed: "Dismissed",
};

/** Unresolved work: everything except verified and dismissed. */
export const OPEN_STATUSES: readonly DefectStatus[] = [
  "detected",
  "awaiting_review",
  "assigned",
  "in_progress",
  "repair_submitted",
  "verification_pending",
  "unresolved",
  "requires_human_review",
];

/** Work a contractor owns right now. */
export const CONTRACTOR_STATUSES: readonly DefectStatus[] = ["assigned", "in_progress", "unresolved"];

/** Statuses that need the inspector's attention. */
export const INSPECTOR_STATUSES: readonly DefectStatus[] = ["detected", "awaiting_review", "requires_human_review", "repair_submitted"];

/** Pipeline order used by charts and the task stepper. */
export const PIPELINE: readonly DefectStatus[] = [
  "detected",
  "awaiting_review",
  "assigned",
  "in_progress",
  "repair_submitted",
  "verification_pending",
  "visually_verified",
];
