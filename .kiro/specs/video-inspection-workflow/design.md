# Design Document: Video Upload and AI Inspection Workflow

## Overview

Upload and analysis are two API calls made back to back by the upload form. Keeping them separate lets the detail page retry analysis without re-uploading.

## Sequence

```mermaid
sequenceDiagram
  participant UI as UploadForm (client)
  participant API as /api/inspections
  participant AN as /api/inspections/:id/analyze
  participant S as inspections service
  participant P as AIProvider
  UI->>UI: readVideoDuration(file), size check
  UI->>API: POST multipart (video, title, projectId, location, durationSec)
  API->>S: createInspection
  S->>S: saveVideo → .data/uploads/<uuid>.<ext>
  S-->>UI: 201 Inspection {status: uploaded}
  UI->>AN: POST
  AN->>S: analyzeInspection
  S->>S: mutate: status = analyzing
  S->>P: analyzeInspection(video, title, location, focus)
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
| `POST /api/inspections` | multipart: `video` (File), `title`, `projectId` (uuid), `location?`, `inspector?`, `durationSec?` | `201 { data: Inspection }` |
| `POST /api/inspections/:id/analyze` | none | `200 { data: Inspection }` or `4xx/502 { error }` |
| `GET /api/inspections` | none | `{ data: Inspection & { defectCount, projectName }[] }` |
| `GET /api/inspections/:id` | none | `{ data: { inspection, defects, project } }` |

Route config: `runtime = "nodejs"`, `maxDuration = 300` on analyze.

## Gemini Call (inside `GeminiProvider`)

1. `files.upload({ file: absolutePath, config: { mimeType } })`.
2. Poll `files.get` every 3 s while state is `PROCESSING`, up to 4 minutes.
3. Require state `ACTIVE`, then `models.generateContent` with the file part and `inspectionPrompt(...)`, `responseMimeType: "application/json"`, `temperature: 0.2`.
4. Strip code fences, `JSON.parse`, validate with `AnalysisResultSchema`.
5. Always delete the uploaded Gemini file in `finally`.

## Error Handling

| Case | Status | Inspection state |
|------|--------|------------------|
| Bad type / empty | 400 | not created |
| Too large | 413 | not created |
| Unknown project | 400 | not created |
| Already analyzing | 409 | unchanged |
| Provider error, timeout, invalid JSON, schema mismatch | 502 | `failed` with message |

## Testing Strategy

- Smoke test: non-video upload rejected (400), valid upload 201, analyze completes, defects have timestamps within the reported duration.
- Planned unit test: `analyzeInspection` with a provider stub that throws sets `failed` and keeps the video.
- Manual: Gemini run on 3 real clips (see tasks).
