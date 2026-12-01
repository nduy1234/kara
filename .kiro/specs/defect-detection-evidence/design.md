# Design Document: Multimodal Defect Detection and Evidence Generation

## Overview

One multimodal call per video returns all findings. Each finding carries a timestamp, so evidence is a pointer into the original video rather than a separate artifact. Phase 2 adds still-frame thumbnails captured in the browser.

## AI Output Contract

```ts
// src/lib/domain/schemas.ts
FindingSchema = z.object({
  title, description,
  category: z.preprocess(normalizeCategory, z.enum(DEFECT_CATEGORIES)), // keyword mapping for off-list labels
  severity: z.enum(SEVERITIES),
  location, confidence: 0..1, recommendation,
  frameIndex: z.coerce.number().int().min(0),   // must be < frames sent (validateAnalysis)
});
AnalysisResultSchema = z.object({ summary, findings: z.array(FindingSchema).max(100) });
```

All providers' output must pass this schema. A failure rejects the whole result, so partial or corrupt data is never stored.

## From Finding to Defect

```
finding.frameIndex ──▶ inspection.frames[i] ──▶ defect.evidenceImage = frame.fileName
                                             └─▶ defect.timestampSec = frame.timestampSec
defect.id = uuid, projectId/inspectionId from the inspection, status = "open", detectedAt = now
```

## Providers

See `video-inspection-workflow/design.md` for the provider layer. Demo mode does not read image content: it selects 3–6 items from a 14-item catalog covering all seven categories (seeded by the frames) and assigns them to distinct real frames, and its summary states that no AI analysis was performed.

## Confidence Handling

```mermaid
flowchart LR
  F[Finding] --> C{confidence >= threshold?}
  C -- yes --> PL[Punch list + CSV + dashboard counts]
  C -- no --> R[Inspection review only<br/>dimmed, 'below threshold']
  R -- inspector keeps it --> S[Severity edit / assign still allowed from detail page]
```

`belowThreshold` is computed at read time in `listDefects` / `getDefect` (`toView`), not stored, so threshold changes apply immediately.

## Evidence Display

- `InspectionWorkspace`: video, severity-colored timeline markers, an "Analyzed frames" strip (evidence frames highlighted), and findings with thumbnails.
- `DefectEvidence`: tabs for "Evidence image" (the analyzed frame) and "Source video" (`#t=<seconds>` media fragment), plus the neighbouring analyzed frames.
- `evidencePath(name)`: `/api/media/<uuid>.jpg` for frames, `/samples/<name>.svg` for seeded sample illustrations.
- `/api/media/[fileName]`: validates `^[0-9a-f-]{36}\.(mp4|mov|webm|jpg)$`, streams with `Range` support.

## Error Handling

- Schema failure → analysis `failed` with the zod message (see video-inspection-workflow).
- Missing video file on disk → media route 404, player shows browser error state.

## Testing Strategy

- Unit: `FindingSchema` accepts valid output, maps "moisture stain" to `water_damage` and unknown labels to `installation_issue`, rejects confidence 1.5, severity "high", and a frameIndex ≥ frame count.
- Unit: Demo provider returns the same findings for the same frames.
- Smoke: every finding has all required fields, an evidence image that is one of the uploaded frames, and that frame's timestamp.
- Smoke: range request returns 206 with correct `Content-Range`; path traversal returns 404.
