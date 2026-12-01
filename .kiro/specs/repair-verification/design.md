# Design Document: AI Repair Verification Engine

## Overview

```mermaid
sequenceDiagram
  actor I as Inspector
  participant UI as VerifyForm
  participant API as POST /api/defects/:id/verifications
  participant S as verifyRepair
  participant P as AIProvider
  participant D as decideOutcome
  I->>UI: choose video or photos (or sample evidence in Demo mode)
  UI->>UI: extractFrames / imagesToFrames → JPEG ≤ 960 px
  UI->>API: multipart: source, frame:<ms>×n, video?
  API->>S: verifyRepair(defectId, evidence)
  S->>S: check status, store frames (+video), before = defect.evidenceImage
  S->>S: mutate: Verification pending, audit verification.started
  S->>P: verifyRepair({ defect, before, after, afterCount, attempt, sample })
  P-->>S: VerificationResult (validated, indexes clamped)
  S->>D: decideOutcome(result, { threshold, safetyCritical })
  D-->>S: outcome, status, requiresHumanApproval, reasons
  S->>S: mutate: store Verification, set status, audit verification.completed
  S-->>UI: 201 Verification
```

## Data Model

```ts
interface Verification {
  id; defectId; createdAt;
  video: VideoRef | null; sourceType: "video" | "images" | "sample";
  frames: FrameRef[];            // follow-up evidence
  before: FrameRef | null;       // original evidence used for the comparison
  verdict; confidence; reasoning;                       // raw provider result
  sameLocation: "yes" | "no" | "unclear"; evidenceQuality: "good" | "partial" | "poor";
  bestAfterIndex; observations: { afterFrameIndex; finding; kind }[];
  remainingDamage: string[]; limitations: string[];
  outcome: "visually_verified" | "unresolved" | "human_review_required";
  outcomeReasons: string[]; requiresHumanApproval: boolean; safetyCritical: boolean;
  provider; model; override: { verdict; reason; at } | null;
}
```

v3 records are migrated with safe defaults and an outcome derived from the effective verdict.

## Outcome Rules (`src/lib/domain/verification.ts`)

```
decideOutcome(r, { threshold, safetyCritical }):
  sameLocation = no          → human review
  evidenceQuality = poor     → human review
  verdict = inconclusive     → human review
  sameLocation = unclear     → human review
  confidence < threshold     → human review
  verdict = not_fixed        → unresolved
  safetyCritical             → human review, requiresHumanApproval
  otherwise                  → visually verified
```

Low-confidence "not fixed" now goes to human review (previously always Unresolved): an ambiguous result should be decided by a person whichever way it leans.

Human decision: `overrideVerification(id, verdict, reason, acknowledgeSafety)`; latest verification only; safety-critical "verified" requires `acknowledgeSafety`. The same acknowledgment is required for a manual `PATCH` to Visually verified on a safety-critical task.

## Providers

- Gemini and OpenAI-compatible: BEFORE image, then `AFTER 0…n`, with `verificationPrompt` (forbids compliance claims, asks for limitations). Output validated by `validateVerification(raw, afterCount)`.
- Demo: fixed rules (Requirement 6.2). Never reads image bytes. Seeded sample evidence uses `public/samples/after-<category>.svg`.

## Comparison Interface

| Component | Role |
|-----------|------|
| `ComparisonViewer` (client) | Side by side, wipe slider, change heatmap (320×180 grayscale, 3×3 blur, brightness-normalized absolute difference, threshold 18/255), follow-up strip, observation list |
| `VerificationResult` | Outcome hero, confidence meter, reasons, reasoning, judgments, remaining damage, limitations, disclaimer |
| `HumanDecision` (client) | Approve / mark unresolved with reason and safety acknowledgment |
| `VerifyForm` (client) | Video or photos, previews, sample evidence button in Demo mode |
| `DefectPicker` (client) | Choose any task |
| `VerificationDisclaimer` | Fixed no-certification text |

The heatmap is computed in the browser from same-origin images and is display-only. It never affects the outcome.

## Error Handling

| Case | Status |
|------|--------|
| Task not verifiable | 409 |
| Missing or invalid frames, too many photos | 400 |
| Sample evidence with a real provider or a real inspection | 400 |
| Decision on an earlier attempt | 409 |
| Safety-critical approval without acknowledgment | 400 |
| Provider failure | 502, status restored |

## Testing Strategy

- Smoke: video result shape and stored evidence; status follows outcome; safety-critical never auto-verified; Demo rules for minor (verified), major first attempt (unresolved), safety-critical second attempt (human approval); acknowledgment required; latest-only decisions; single photo → human review; sample evidence refused for real inspections; journal entries.
- Browser: video verification through the UI with stored frames; slider and change heatmap render; photo verification with two images; seeded sample evidence.
- Unit tests: `decideOutcome` table, `isSafetyCritical`, `complianceLanguageWarning`, `validateVerification` clamping, Demo verification rules.
