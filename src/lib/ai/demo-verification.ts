import type { VerificationResult } from "@/lib/domain/schemas";
import type { Defect } from "@/lib/domain/types";

export interface DemoVerificationInput {
  defect: Pick<Defect, "title" | "severity">;
  /** Number of follow-up frames, including seeded sample evidence that has no bytes. */
  afterCount: number;
  /** 1 for the first verification of this task, 2 for the second, … */
  attempt: number;
  /** True when the follow-up is seeded sample evidence. */
  sample: boolean;
}

/**
 * Predictable demo outcomes [repair-verification 6]. Pure: demo mode never looks at the images.
 * 1. Fewer than 2 follow-up images → inconclusive (insufficient evidence).
 * 2. Major severity, first attempt → not fixed.
 * 3. Otherwise → verified (safety-critical repairs are then routed to human approval).
 */
export function demoVerification({ defect, afterCount, attempt, sample }: DemoVerificationInput): VerificationResult {
  const note = "Demo mode (simulated, not AI analysis):";
  const limitations = ["Demo mode did not look at the images. This result follows fixed demonstration rules."];
  const lastIndex = Math.max(0, afterCount - 1);
  if (afterCount < 2 && !sample) {
    return {
      verdict: "inconclusive",
      confidence: 0.4,
      reasoning: `${note} only ${afterCount} follow-up image was provided, so the demo rule treats the evidence as insufficient.`,
      sameLocation: "unclear",
      evidenceQuality: "poor",
      bestAfterFrameIndex: 0,
      observations: [
        {
          afterFrameIndex: 0,
          finding: "Sample observation: the repaired area is not clearly framed.",
          kind: "unclear",
        },
      ],
      remainingDamage: [],
      limitations,
    };
  }
  if (defect.severity === "major" && attempt === 1) {
    return {
      verdict: "not_fixed",
      confidence: 0.82,
      reasoning: `${note} on the first follow-up for a major defect, the demo rule reports that "${defect.title}" is still visible.`,
      sameLocation: "yes",
      evidenceQuality: "good",
      bestAfterFrameIndex: Math.min(1, lastIndex),
      observations: [
        { afterFrameIndex: 0, finding: "Sample observation: part of the area has been worked on.", kind: "resolved" },
        {
          afterFrameIndex: Math.min(1, lastIndex),
          finding: `Sample observation: the ${defect.title.toLowerCase()} condition is still visible.`,
          kind: "remaining_damage",
        },
      ],
      remainingDamage: [`${defect.title} (sample)`],
      limitations,
    };
  }
  return {
    verdict: "verified",
    confidence: 0.9,
    reasoning: `${note} the demo rule reports that the "${defect.title}" condition no longer appears in the follow-up.`,
    sameLocation: "yes",
    evidenceQuality: "good",
    bestAfterFrameIndex: lastIndex,
    observations: [
      {
        afterFrameIndex: lastIndex,
        finding: "Sample observation: the original defect is no longer visible.",
        kind: "resolved",
      },
    ],
    remainingDamage: [],
    limitations,
  };
}
