/**
 * Repair verification rules [repair-verification]. Pure functions: decide the outcome from a
 * provider result, decide what is safety-critical, and keep limitations honest.
 */
import type { Defect, DefectStatus, Verdict, VerificationOutcome } from "./types";

/** Shown with every verification result, whatever the provider says. */
export const STANDARD_LIMITATIONS = [
  "Visual comparison of selected frames only. Conditions hidden behind finishes, inside walls, or out of frame are not assessed.",
  "Differences in camera angle, lighting, distance, and resolution can hide or exaggerate changes.",
  "This is not a certification of building-code compliance, structural safety, electrical safety, or professional inspection approval.",
] as const;

export const DISCLAIMER =
  "PhantomInspect compares images to see whether a visible defect appears addressed. It does not certify building-code compliance, structural safety, electrical safety, or professional inspection approval. Safety-critical repairs need a qualified person's sign-off.";

const SAFETY_TITLE =
  /fire|firestop|rated|guardrail|handrail|fall|structural|beam|joist|load|electri|energi[sz]ed|conductor|junction|breaker|gas|egress|smoke|sprinkler/i;

/** Repairs where a wrong "verified" could hurt someone. These always need human approval. */
export function isSafetyCritical(d: Pick<Defect, "severity" | "category" | "title">): boolean {
  return (
    d.severity === "critical" ||
    d.category === "exposed_wiring" ||
    d.category === "missing_materials" ||
    SAFETY_TITLE.test(d.title)
  );
}

const COMPLIANCE_LANGUAGE =
  /(code[- ]?compliant|compl(y|ies|iance) with|meets (the )?(building )?code|to code\b|certif|passes? inspection|inspection approv|approved by|safe to (use|energi[sz]e|occupy)|structurally (sound|safe)|electrically safe)/i;

/** Flag provider text that sounds like a compliance or safety certification. */
export function complianceLanguageWarning(text: string): string | null {
  return COMPLIANCE_LANGUAGE.test(text)
    ? "The provider used compliance, certification, or safety language. Treat it only as a visual observation, not an approval."
    : null;
}

export interface OutcomeInput {
  verdict: Verdict;
  confidence: number;
  sameLocation: "yes" | "no" | "unclear";
  evidenceQuality: "good" | "partial" | "poor";
  /** Visible damage the provider says remains. */
  remainingDamage?: readonly string[];
  observations?: ReadonlyArray<{ kind: "resolved" | "remaining_damage" | "new_issue" | "unclear" }>;
}

/**
 * A result whose verdict contradicts its own details [repair-verification 3.6]: "verified" while
 * listing remaining damage or a new issue, or "not fixed" while every observation is resolved.
 */
export function conflictingResult(r: OutcomeInput): string | null {
  const observations = r.observations ?? [];
  const remaining = r.remainingDamage ?? [];
  if (
    r.verdict === "verified" &&
    (remaining.length > 0 || observations.some((o) => o.kind === "remaining_damage" || o.kind === "new_issue"))
  ) {
    return "The result says the repair looks complete but also lists remaining damage or a new issue.";
  }
  if (
    r.verdict === "not_fixed" &&
    remaining.length === 0 &&
    observations.length > 0 &&
    observations.every((o) => o.kind === "resolved")
  ) {
    return "The result says the defect is still visible but every observation it lists is resolved.";
  }
  return null;
}

export interface OutcomeDecision {
  outcome: VerificationOutcome;
  status: DefectStatus;
  requiresHumanApproval: boolean;
  reasons: string[];
}

/**
 * Map a provider result to one of three outcomes [repair-verification 3]. Anything insufficient,
 * ambiguous, or inconsistent goes to human review; safety-critical "verified" results need approval.
 */
export function decideOutcome(r: OutcomeInput, ctx: { threshold: number; safetyCritical: boolean }): OutcomeDecision {
  const review = (reasons: string[], requiresHumanApproval = false): OutcomeDecision => ({
    outcome: "human_review_required",
    status: "requires_human_review",
    requiresHumanApproval,
    reasons,
  });
  const pct = `${Math.round(r.confidence * 100)}%`;
  if (r.sameLocation === "no")
    return review(["The follow-up does not appear to show the same location as the original evidence."]);
  if (r.evidenceQuality === "poor") return review(["The follow-up evidence is too unclear to judge."]);
  if (r.verdict === "inconclusive") return review(["The comparison was inconclusive."]);
  const conflict = conflictingResult(r);
  if (conflict) return review([conflict]);
  if (r.sameLocation === "unclear")
    return review(["It could not be confirmed that the follow-up shows the same location."]);
  if (r.confidence < ctx.threshold)
    return review([`Confidence ${pct} is below the ${Math.round(ctx.threshold * 100)}% threshold.`]);
  if (r.verdict === "not_fixed") {
    return {
      outcome: "unresolved",
      status: "unresolved",
      requiresHumanApproval: false,
      reasons: [`The original defect still appears visible (${pct} confidence).`],
    };
  }
  if (ctx.safetyCritical) {
    return review(
      [
        "The evidence suggests the defect was addressed, but this is a safety-critical repair, so a person must approve it.",
      ],
      true,
    );
  }
  return {
    outcome: "visually_verified",
    status: "visually_verified",
    requiresHumanApproval: false,
    reasons: [`The original defect no longer appears visible (${pct} confidence).`],
  };
}

/** Outcome for a human decision (override or approval), which is final. */
export function outcomeForVerdict(v: Verdict): VerificationOutcome {
  return v === "verified" ? "visually_verified" : v === "not_fixed" ? "unresolved" : "human_review_required";
}
