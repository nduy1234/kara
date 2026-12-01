# PhantomInspect — Technical Design

## 1. Architecture overview

```
Browser (React 19 client components)
   │  fetch / multipart upload            ▲ server-rendered HTML
   ▼                                      │
Next.js 16 App Router (Node runtime)
   ├── app/(pages)          Server Components read data through services
   ├── app/api/*            Route handlers: validate (zod) → service → JSON
   └── lib/
       ├── domain/          Types, zod schemas, status state machine (pure)
       ├── services/        Use cases: inspections, defects, verification, audit, dashboard
       ├── store/           JSON-file repository with serialized atomic writes
       ├── ai/              AIProvider interface + Gemini and Demo implementations
       └── files.ts         Upload storage, filename validation, range streaming
   ▼
.data/ (gitignored)   db.json + uploads/*.mp4|mov|webm
Gemini API (optional) Files API upload → generateContent with JSON output
```

Rules:
- Pages read through `lib/services`, never `lib/store` directly.
- All writes go through API routes, so every mutation is validated and audited in one place.
- `lib/domain` has no I/O and is the main unit-test target.

## 2. Technology choices

| Concern | Choice | Reason |
|---------|--------|--------|
| Framework | Next.js 16 (App Router), React 19, TypeScript strict | Server components + API routes in one deployable |
| Styling | Tailwind CSS v4 with CSS `@theme` tokens | Fast, consistent design system, no component-library lock-in |
| Icons | lucide-react | Small, tree-shaken |
| Validation | zod | Shared schemas for API input and AI output |
| AI | Google Gemini via `@google/genai` | Native video input with timestamps, one call per video |
| Fallback AI | Deterministic demo provider | Demo works offline and without a key |
| Persistence | JSON file (`.data/db.json`) | Zero infrastructure. Swappable behind the store module |
| Tests | Vitest (domain + services), CI build | Fast, no browser needed for core logic |

Deliberately not used: a database server, ORM, auth provider, queue, or UI kit. Each can be added later behind the existing seams.

## 3. Data model

```ts
type Severity = "critical" | "major" | "minor";
type DefectCategory = "structural" | "electrical" | "plumbing" | "finishes"
  | "fire_safety" | "envelope" | "mechanical" | "safety" | "other";
type InspectionStatus = "uploaded" | "analyzing" | "completed" | "failed";
type DefectStatus = "open" | "assigned" | "in_progress"
  | "ready_for_verification" | "verified" | "dismissed";
type Verdict = "verified" | "not_fixed" | "inconclusive";

Project      { id, name, address, createdAt }
Contractor   { id, name, company, trade, email, createdAt }
Inspection   { id, projectId, title, location, inspector, video: VideoRef | null,
               status, provider, model, summary, error, createdAt, analyzedAt, isSample }
VideoRef     { fileName, mimeType, sizeBytes, durationSec }
Defect       { id, inspectionId, projectId, title, description, category, severity,
               location, timestampSec, confidence, recommendation, status,
               contractorId, dueDate, createdAt, updatedAt }
Verification { id, defectId, video: VideoRef, verdict, confidence, reasoning,
               provider, model, override: { verdict, reason, at } | null, createdAt }
AuditEvent   { id, at, actor, action, entityType, entityId, message }
Settings     { providerMode: "auto"|"gemini"|"mock", model, confidenceThreshold,
               inspectionFocus, maxUploadMb }
```

`db.json` holds `{ version, projects, contractors, inspections, defects, verifications, audit, settings }`.

## 4. Defect status state machine (R4.2)

```
open ──assign──▶ assigned ──start──▶ in_progress ──submit──▶ ready_for_verification
  │                 ▲                                          │      │
  │                 └──────────── verification not_fixed ──────┘      └─ verified
  └─dismiss─▶ dismissed  (also allowed from assigned / in_progress)
```

Implemented as an allow-list in `lib/domain/status.ts` (`canTransition(from, to)`). Services call it before every status write and return HTTP 409 on violation.

## 5. API endpoints

All responses are JSON `{ data }` or `{ error: { message, issues? } }`.

| Method | Path | Purpose | Req |
|--------|------|---------|-----|
| GET | `/api/dashboard` | Aggregated metrics | R1 |
| GET | `/api/inspections` | List inspections | R7.4 |
| POST | `/api/inspections` | Multipart upload: `video`, `title`, `projectId`, `location`, `durationSec` | R2.1, R2.5 |
| GET | `/api/inspections/:id` | Inspection with defects | R3 |
| POST | `/api/inspections/:id/analyze` | Run AI analysis (sync, up to 300 s) | R2.2–R2.4 |
| GET | `/api/defects` | Filter by `status`, `severity`, `projectId` | R4.1 |
| PATCH | `/api/defects/:id` | Change status, severity, assignment | R3.4, R4.2, R5.2 |
| POST | `/api/defects/:id/verifications` | Multipart follow-up video → AI verdict | R6.1–R6.3 |
| POST | `/api/verifications/:id/override` | Override verdict with reason | R6.4 |
| GET | `/api/punch-list/export` | CSV export of filtered defects | R4.3 |
| GET, POST | `/api/contractors` | List / create contractors | R5.1 |
| GET | `/api/projects` | List projects | R2.1 |
| GET | `/api/audit` | Audit journal (read-only) | R7 |
| GET, PUT | `/api/settings` | Read / update AI configuration | R8 |
| GET | `/api/media/:fileName` | Stream video with HTTP Range support | R3.2 |

## 6. AI provider design

```ts
interface AIProvider {
  readonly name: "gemini" | "demo";
  readonly model: string;
  analyzeInspection(input: { video: StoredVideo; location: string; focus: string })
    : Promise<{ summary: string; findings: Finding[] }>;
  verifyRepair(input: { video: StoredVideo; defect: Defect })
    : Promise<{ verdict: Verdict; confidence: number; reasoning: string }>;
}
```

- `resolveProvider(settings)` picks Gemini or Demo per R8.3.
- **Gemini:** upload with the Files API, poll until `ACTIVE`, call `generateContent` with the video part and a prompt that requires strict JSON. Parse and validate with zod (`FindingSchema`, `VerdictSchema`). Delete the remote file afterwards.
- **Demo:** seeded pseudo-random selection from a catalog of realistic construction defects. Timestamps are spread across the reported video duration. Output is deterministic for a given file, so demos are repeatable. The UI labels results "Demo AI".
- Prompts live in `lib/ai/prompts.ts` and ask for: visible defects only, timestamp in seconds of the clearest frame, category and severity from fixed enums, confidence, and a concrete fix.

## 7. Storage and media

- `DATA_DIR` env var (default `.data`). `db.json` is written to a temp file then renamed. Writes run through a single promise queue so concurrent requests cannot interleave.
- Uploaded files are named `<uuid>.<ext>`. The media route accepts only `^[0-9a-f-]{36}\.(mp4|mov|webm)$`, which blocks path traversal.
- The media route implements `Range` requests so the browser can seek to evidence timestamps.

## 8. UI structure and design system

- App shell: fixed left sidebar on `lg+`, top bar with a menu drawer on smaller screens.
- Tokens in `globals.css` `@theme`: brand (indigo-violet "phantom"), neutral slate surfaces, severity colors (critical red, major amber, minor sky), status colors.
- Primitives in `components/ui`: `Button`, `Card`, `Badge`, `PageHeader`, `StatCard`, `EmptyState`, `Field`/`Input`/`Select`/`Textarea`.
- Routes: `/` dashboard, `/inspections`, `/inspections/[id]`, `/defects`, `/defects/[id]`, `/punch-list`, `/contractors`, `/verification`, `/audit`, `/settings`.

## 9. Security

- `GEMINI_API_KEY` read only in `lib/env.ts` (server-only import). Settings API reports `apiKeyConfigured: boolean`.
- zod validation on every route body, query, and multipart field. MIME and extension allow-list, size limit enforced before writing.
- Security headers in `next.config.ts`: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`.
- No auth in the demo. Documented as the first production gap.

## 10. Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Gemini latency (30–120 s per video) | Demo feels stuck | Progress state in UI, `maxDuration = 300`, keep demo clips under 60 s |
| AI returns malformed JSON or hallucinated defects | Bad data | JSON response mode + zod validation, confidence threshold, inspector can dismiss |
| No API key / quota exhausted during judging | Demo breaks | Demo provider fallback in `auto` mode |
| Model name deprecated | Calls fail | Model configurable in Settings and `GEMINI_MODEL` |
| Serverless file system is ephemeral (Vercel) | Uploads lost between invocations | Run the demo with `next start` locally or on a VM. Swap the store for a database plus blob storage for hosted use |
| Large uploads held in memory by `formData()` | Memory spikes | Size limit (default 100 MB) checked before buffering to disk |
| Timeline (3 days) | Unfinished modules | Tasks ordered so each phase leaves a working demo |

## 11. Testing strategy

- **Unit (Vitest):** status state machine, zod schemas (valid and invalid AI output), demo provider determinism, CSV export escaping, dashboard aggregation.
- **Service tests:** run against a temp `DATA_DIR` to cover upload → analyze → assign → verify → audit trail.
- **CI (GitHub Actions):** install, `tsc --noEmit`, tests, `next build` on every push and PR.
- **Manual demo script:** upload sample clip → analyze → review evidence → assign → mark ready → upload follow-up → verified → audit journal shows the full chain.
