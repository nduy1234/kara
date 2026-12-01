# Design Document: Video Upload and AI Inspection Workflow

## Overview

Frames are extracted in the browser (no server video tooling needed), uploaded with the video, and analyzed by the provider chosen in Settings. Upload and analysis are two API calls, so the detail page can retry analysis without re-uploading.

## Sequence

```mermaid
sequenceDiagram
  participant UI as UploadForm (client)
  participant API as /api/inspections
  participant AN as /api/inspections/:id/analyze
  participant S as inspections service
  participant P as AIProvider
  UI->>UI: validate type and size, show preview
  UI->>UI: extractFrames(file): seek, draw to canvas, JPEG, skip near-duplicates
  UI->>API: POST multipart (video, frame:<ms> × N, title, projectId, location, durationSec) with progress
  API->>S: createInspection
  S->>S: saveFrames (validate JPEG, size, timestamps), saveVideo
  S-->>UI: 201 Inspection {status: uploaded, frames}
  UI->>AN: POST
  AN->>S: analyzeInspection
  S->>S: mutate: status = analyzing
  S->>P: analyzeInspection(frames, title, location, focus)
  alt success
    P-->>S: {summary, findings[]}
    S->>S: mutate: replace open defects, status = completed, audit
    S-->>UI: 200
  else failure
    S->>S: mutate: status = failed, error, audit
    S-->>UI: 502 {error}
  end
  UI->>UI: router.push(/inspections/:id)
```

## State Machine

```mermaid
stateDiagram-v2
  [*] --> uploaded
  uploaded --> analyzing: analyze
  failed --> analyzing: retry
  completed --> analyzing: re-run
  analyzing --> completed: findings valid
  analyzing --> failed: provider error / invalid output
```

## Interfaces

| Endpoint | Input | Output |
|----------|-------|--------|
| `POST /api/inspections` | multipart: `video` (File), `frame:<ms>` JPEG fields (1–24), `title`, `projectId` (uuid), `location?`, `inspector?`, `durationSec?` | `201 { data: Inspection }` |
| `POST /api/inspections/:id/analyze` | none | `200 { data: Inspection }` or `4xx/502 { error }` |
| `GET /api/inspections` | none | `{ data: Inspection & { defectCount, projectName }[] }` |
| `GET /api/inspections/:id` | none | `{ data: { inspection, defects, project } }` |

Route config: `runtime = "nodejs"`, `maxDuration = 300` on analyze.

## Provider-Independent AI Layer

```ts
interface AIProvider {
  name: "gemini" | "openai" | "demo"; model: string; isRealAI: boolean;
  analyzeInspection({ frames, title, location, focus, durationSec }): Promise<AnalysisResult>;
  verifyRepair({ defect, before, after }): Promise<VerificationResult>;
}
```

| Provider | Transport | Images |
|----------|-----------|--------|
| `GeminiProvider` | `@google/genai` `models.generateContent`, JSON response mode | inline base64 parts, each preceded by `Frame <i> at <t>s` |
| `OpenAICompatibleProvider` | `fetch` to `${OPENAI_BASE_URL}/chat/completions`, `response_format: json_object`, 180 s timeout | `image_url` data URLs |
| `DemoProvider` | none (no network) | does not read image content; seeded sample findings assigned to real frame indices |

All providers share `inspectionPrompt` / `verificationPrompt` and `validateAnalysis` / `validateVerification`. Adding a provider means implementing the interface and adding one case to `resolveProvider`.

## Frame Extraction (`src/lib/frames.ts`)

- Candidates: `min(2 × maxFrames, duration / 1.5 s)` evenly spaced times.
- For each: seek, compute a 16×9 grayscale fingerprint, skip if mean difference from the last kept frame < 6/255 and the gap since that frame is under 1.5 × (duration ÷ maxFrames), else draw at ≤ 960 px and encode JPEG q 0.8.
- If more than `maxFrames` remain, keep an even spread.
- Form fields: `frame:<milliseconds>` so the server reads timestamps without trusting file names.

## Error Handling

| Case | Status | Inspection state |
|------|--------|------------------|
| Bad type / empty | 400 | not created |
| Missing, non-JPEG, oversized, too many, or out-of-range frames | 400 | not created |
| Malformed multipart body | 400 | not created |
| Too large | 413 | not created |
| Unknown project | 400 | not created |
| Already analyzing | 409 | unchanged |
| Provider error, timeout, invalid JSON, schema mismatch | 502 | `failed` with message |

## Testing Strategy

- Smoke test: non-video upload rejected (400), valid upload 201, analyze completes, defects have timestamps within the reported duration.
- Planned unit test: `analyzeInspection` with a provider stub that throws sets `failed` and keeps the video.
- Manual: Gemini run on 3 real clips (see tasks).
