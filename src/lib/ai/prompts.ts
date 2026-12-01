import { DEFECT_CATEGORIES, SEVERITIES } from "@/lib/domain/types";
import type { Defect } from "@/lib/domain/types";
import { formatTimestamp } from "@/lib/utils";

export function inspectionPrompt(opts: { title: string; location: string; focus: string }): string {
  return `You are a senior construction quality inspector reviewing a site walkthrough video.

Inspection: ${opts.title}
Location: ${opts.location || "not specified"}
Inspector focus: ${opts.focus || "general quality and safety"}

Identify every VISIBLE construction defect, code concern, or incomplete work item in the video.
Rules:
- Report only what you can actually see. Do not guess about hidden conditions.
- One entry per distinct defect. Merge repeated sightings of the same defect.
- "timestampSec" is the time in seconds of the frame where the defect is most clearly visible.
- "category" must be one of: ${DEFECT_CATEGORIES.join(", ")}.
- "severity" must be one of: ${SEVERITIES.join(", ")}.
  critical = life safety, fire rating, structural, or active water intrusion.
  major = code or functional issue that must be fixed before turnover.
  minor = cosmetic or finish quality.
- "confidence" is 0 to 1: how sure you are that this is a real defect.
- "recommendation" is a concrete corrective action a contractor can follow.
- "location" describes where in the space the defect is (room, wall, height).

Respond with JSON only, matching exactly:
{
  "summary": "2-3 sentence overview of the walkthrough and overall condition",
  "findings": [
    {
      "title": "short defect name",
      "description": "what is visible and why it is a problem",
      "category": "...",
      "severity": "...",
      "location": "...",
      "timestampSec": 0,
      "confidence": 0.0,
      "recommendation": "..."
    }
  ]
}
If there are no defects, return an empty "findings" array.`;
}

export function verificationPrompt(defect: Defect): string {
  return `You are a senior construction quality inspector verifying that a reported defect has been repaired.

Original defect (from the inspection at ${formatTimestamp(defect.timestampSec)} of the original video):
- Title: ${defect.title}
- Description: ${defect.description}
- Location: ${defect.location || "not specified"}
- Required fix: ${defect.recommendation || "not specified"}

The attached video is the follow-up recording taken after the contractor reported the repair complete.
Decide whether the defect is fixed.
- "verified": the location is clearly visible and the defect is corrected per the required fix.
- "not_fixed": the location is visible and the defect is still present or the fix is incomplete or wrong.
- "inconclusive": the location is not clearly shown, the view is obstructed, or the video quality is too poor to judge.

Respond with JSON only, matching exactly:
{ "verdict": "verified" | "not_fixed" | "inconclusive", "confidence": 0.0, "reasoning": "what you saw that supports the verdict" }`;
}
