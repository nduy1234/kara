import type { DefectStatus, Verdict } from "./types";

/** Allowed defect status transitions [punch-list-coordination 3.1]. */
const TRANSITIONS: Record<DefectStatus, readonly DefectStatus[]> = {
  open: ["assigned", "dismissed"],
  assigned: ["in_progress", "ready_for_verification", "dismissed", "open"],
  in_progress: ["ready_for_verification", "assigned", "dismissed"],
  ready_for_verification: ["verified", "assigned"],
  verified: [],
  dismissed: ["open"],
};

export function canTransition(from: DefectStatus, to: DefectStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

export function nextStatuses(from: DefectStatus): readonly DefectStatus[] {
  return TRANSITIONS[from];
}

/**
 * Status a defect moves to after an AI verification [repair-verification 3.1–3.4].
 * Returns null when the defect should stay in ready_for_verification for manual review.
 */
export function statusAfterVerdict(
  verdict: Verdict,
  confidence: number,
  threshold: number,
): DefectStatus | null {
  if (verdict === "verified" && confidence >= threshold) return "verified";
  if (verdict === "not_fixed") return "assigned";
  return null;
}

export const DEFECT_STATUS_LABEL: Record<DefectStatus, string> = {
  open: "Open",
  assigned: "Assigned",
  in_progress: "In progress",
  ready_for_verification: "Ready for verification",
  verified: "Verified",
  dismissed: "Dismissed",
};

/** Statuses that count as unresolved work on the punch list. */
export const OPEN_STATUSES: readonly DefectStatus[] = [
  "open",
  "assigned",
  "in_progress",
  "ready_for_verification",
];
