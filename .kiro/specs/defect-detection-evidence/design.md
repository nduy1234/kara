# Design Document: Multimodal Defect Detection and Evidence Generation

## Overview

One multimodal call per video returns all findings. Each finding carries a timestamp, so evidence is a pointer into the original video rather than a separate artifact. Phase 2 adds still-frame thumbnails captured in the browser.

## AI Output Contract

```ts
// src/lib/domain/schemas.ts
FindingSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(1000),
  category: z.enum(DEFECT_CATEGORIES).catch("other"),
  severity: z.enum(SEVERITIES),
  location: z.string().trim().max(200).default(""),
  timestampSec: z.coerce.number().min(0),
  confidence: z.coerce.number().min(0).max(1),
  recommendation: z.string().trim().max(1000).default(""),
});
AnalysisResultSchema = z.object({ summary: z.string().max(2000).default(""), findings: z.array(FindingSchema).max(100) });
```

Both providers return data that must pass this schema. A failure rejects the whole result (Requirement 1.5), so partial or corrupt data is never stored.

## Providers

| Provider | Behavior |
|----------|----------|
| `GeminiProvider` | Uploads video via Files API, runs `inspectionPrompt`, JSON response mode, temperature 0.2 |
| `DemoProvider` | Seeded PRNG keyed by stored file name. Picks 3–6 items from an 11-item catalog. Spreads timestamps across `durationSec` (120 s if unknown). Confidence 0.55–0.98. 1.2 s artificial delay |

## Confidence Handling

```mermaid
flowchart LR
  F[Finding] --> C{confidence >= threshold?}
  C -- yes --> PL[Punch list + CSV + dashboard counts]
  C -- no --> R[Inspection review only<br/>dimmed, 'below threshold']
  R -- inspector keeps it --> S[Severity edit / assign still allowed from detail page]
```

`belowThreshold` is computed at read time in `listDefects` / `getDefect` (`toView`), not stored, so threshold changes apply immediately.

## Evidence Playback

- `EvidencePlayer` (client): `<video>` plus an ordered list of findings. Clicking a timestamp sets `video.currentTime = timestampSec` and calls `play()`.
- Defect detail: `<video src="/api/media/<file>#t=<seconds>">` uses the W3C media fragment to start at the timestamp.
- `/api/media/[fileName]`: validates `^[0-9a-f-]{36}\.(mp4|mov|webm)$`, streams with `Range` support (200 full, 206 partial, 416 unsatisfiable).

## Planned: Evidence Thumbnails (Phase 2)

1. After analysis completes, the inspection page loads the video in a hidden `<video>`.
2. For each defect, seek to `timestampSec`, draw the frame to a `<canvas>`, export JPEG (quality 0.8, max width 640).
3. `POST /api/defects/:id/evidence` with the JPEG; server stores `<uuid>.jpg` and sets `defect.evidenceImage`.
4. Cards and the punch list show the thumbnail. CSV includes the image URL.

## Planned: Timeline Markers (Phase 2)

A bar under the player, width = duration, with a colored tick per defect (severity color) positioned at `timestampSec / durationSec`. Ticks are buttons with the defect title as accessible name.

## Error Handling

- Schema failure → analysis `failed` with the zod message (see video-inspection-workflow).
- Missing video file on disk → media route 404, player shows browser error state.

## Testing Strategy

- Unit: `FindingSchema` accepts valid output, maps unknown category to `other`, rejects confidence 1.5 and severity "high".
- Unit: Demo provider returns the same findings for the same file name.
- Smoke: range request returns 206 with correct `Content-Range`; path traversal returns 404.
