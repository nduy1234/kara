# Design Document: Before-and-After Repair Verification

## Overview

Verification is a single request: upload a follow-up clip, run the AI, store the verdict, and apply the status rule. The rule lives in `statusAfterVerdict` so the service, override path, and tests share it.

## Sequence

```mermaid
sequenceDiagram
  participant UI as VerifyForm
  participant API as POST /api/defects/:id/verifications
  participant S as verifications service
  participant P as AIProvider
  UI->>API: multipart (video, durationSec)
  API->>S: verifyRepair(defectId, file, durationSec)
  S->>S: read defect, require ready_for_verification (else 409)
  S->>S: saveVideo
  S->>P: verifyRepair({ video, defect })
  alt provider ok
    P-->>S: { verdict, confidence, reasoning }
    S->>S: mutate: add Verification, apply statusAfterVerdict, audit
    S-->>UI: 201 Verification
  else provider error
    S->>S: mutate: audit verification.failed
    S-->>UI: 502
  end
```

## Status Rule

```ts
// src/lib/domain/status.ts
statusAfterVerdict(verdict, confidence, threshold):
  verified && confidence >= threshold → "verified"
  not_fixed                          → "assigned"
  otherwise                          → null (stay for manual review)
```

Why `not_fixed` ignores confidence: a wrong rejection costs one extra check, while a wrong verification closes a real defect. The asymmetry is deliberate.

Override calls `statusAfterVerdict(verdict, 1, 0)` and applies it when the defect is `ready_for_verification`, `assigned`, or `verified`.

## Interfaces

| Endpoint | Input | Output |
|----------|-------|--------|
| `POST /api/defects/:id/verifications` | multipart `video`, `durationSec?` | `201 { data: Verification }` |
| `POST /api/verifications/:id/override` | `{ verdict, reason }` | `200 { data: Verification }` |

```ts
interface Verification {
  id; defectId; video: VideoRef;
  verdict: "verified" | "not_fixed" | "inconclusive";
  confidence: number; reasoning: string;
  provider: "gemini" | "demo"; model: string;
  override: { verdict; reason; at } | null;
  createdAt: string;
}
effectiveVerdict(v) = v.override?.verdict ?? v.verdict
```

## Demo Provider

Deterministic per (file name + defect ID): 70% `verified` (confidence 0.80–1.0), 18% `not_fixed` (0.78), 12% `inconclusive` (0.45).

## Phase 3: Before / After Component

`<BeforeAfter defect verification />` (client): two `<video>` elements in a `grid lg:grid-cols-2`. "Before" uses `/api/media/<original>#t=<timestampSec>` with `poster` = evidence thumbnail when present. "After" uses the latest verification's video. Each pane has a caption with the capture date. Placed at the top of the defect detail page when verifications exist.

## Error Handling

| Case | Status | Side effects |
|------|--------|--------------|
| Defect missing | 404 | none |
| Wrong status | 409 | none |
| Bad file | 400 / 413 | none |
| Provider failure | 502 | follow-up video kept on disk, audit `verification.failed` |

## Testing Strategy

- Unit: `statusAfterVerdict` for all verdicts at, above, and below threshold.
- Smoke: verify returns one of three verdicts; override to `verified` closes the defect; audit contains `verification.completed` and `verification.overridden`.
