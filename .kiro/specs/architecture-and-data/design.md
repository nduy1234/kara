# Design Document: Application Architecture and Database Design

## Overview

A single Next.js 16 application. Server Components render pages from services. Client components call API routes for mutations and then `router.refresh()`. AI providers and storage sit behind small interfaces.

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    P[Server-rendered pages]
    CC[Client components<br/>forms, player, actions]
  end
  subgraph "Next.js (Node runtime)"
    Pages[app/**/page.tsx]
    API[app/api/**/route.ts<br/>zod validation]
    S[lib/services<br/>use cases + audit]
    D[lib/domain<br/>types, schemas, status rules]
    St[lib/store<br/>readDb / mutateDb]
    AI[lib/ai<br/>AIProvider]
    F[lib/files<br/>upload + range streaming]
  end
  FS[(.data/db.json<br/>.data/uploads/*)]
  G[Gemini API]
  CC -- fetch JSON / multipart --> API
  Pages --> S
  API --> S
  S --> D
  S --> St --> FS
  S --> AI --> G
  S --> F --> FS
```

### Directory layout

```
src/
  app/                 pages, layout, globals.css
  app/api/             route handlers (one folder per resource)
  components/ui/       design-system primitives
  components/<feature> feature components (client where interactive)
  lib/domain/          types.ts, schemas.ts, status.ts
  lib/services/        inspections, defects, verifications, contractors, settings, audit, dashboard
  lib/store/           json-store.ts, seed.ts
  lib/ai/              provider.ts, gemini.ts, openai.ts, demo.ts, demo-inspection.ts, demo-verification.ts,
                       inspection-prompt.ts, verification-prompt.ts, json.ts, validate.ts
  lib/                 env.ts, files.ts, http.ts, utils.ts, api-client.ts, search-params.ts
scripts/smoke.mjs      end-to-end smoke test
```

### Request flow for a mutation

1. Client component sends JSON or multipart to `/api/...`.
2. Route handler parses input with a zod schema from `lib/domain/schemas.ts`.
3. Service runs inside `mutateDb`, checks rules (`canTransition`, foreign keys), writes the change, and calls `recordAudit` in the same mutation.
4. `route()` wrapper converts `ZodError` → 400, `HttpError` → its status, anything else → 500 with a generic message.
5. Client shows the error or refreshes the page.

## Data Models

`db.json` shape:

```ts
interface Database {
  version: 1;
  projects: Project[];
  contractors: Contractor[];
  inspections: Inspection[];
  defects: Defect[];
  verifications: Verification[];
  audit: AuditEvent[];
  settings: Settings;
}
```

Entity definitions are in `src/lib/domain/types.ts`, the single source of truth.

### Entity relationships

```mermaid
erDiagram
  PROJECT ||--o{ INSPECTION : has
  PROJECT ||--o{ DEFECT : has
  INSPECTION ||--o{ DEFECT : produces
  CONTRACTOR ||--o{ DEFECT : "assigned to"
  DEFECT ||--o{ VERIFICATION : "checked by"
  AUDIT_EVENT }o--|| ANY_ENTITY : references
```

### Relational mapping (migration target, Requirement 5.2)

```sql
CREATE TABLE projects     (id uuid PRIMARY KEY, name text NOT NULL, address text NOT NULL, created_at timestamptz NOT NULL);
CREATE TABLE contractors  (id uuid PRIMARY KEY, name text NOT NULL, company text NOT NULL, trade text NOT NULL,
                           email text NOT NULL, created_at timestamptz NOT NULL);
CREATE TABLE inspections  (id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id),
                           title text NOT NULL, location text NOT NULL, inspector text NOT NULL,
                           video_file text, video_mime text, video_bytes bigint, video_duration_sec real,
                           status text NOT NULL CHECK (status IN ('uploaded','analyzing','completed','failed')),
                           provider text, model text, summary text, error text,
                           created_at timestamptz NOT NULL, analyzed_at timestamptz, is_sample boolean NOT NULL DEFAULT false);
CREATE TABLE defects      (id uuid PRIMARY KEY, inspection_id uuid NOT NULL REFERENCES inspections(id),
                           project_id uuid NOT NULL REFERENCES projects(id), title text NOT NULL, description text NOT NULL,
                           category text NOT NULL, severity text NOT NULL CHECK (severity IN ('critical','major','minor')),
                           location text NOT NULL, timestamp_sec real NOT NULL, confidence real NOT NULL CHECK (confidence BETWEEN 0 AND 1),
                           recommendation text NOT NULL, status text NOT NULL, contractor_id uuid REFERENCES contractors(id),
                           due_date date, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE INDEX defects_status_idx ON defects(status);
CREATE TABLE verifications(id uuid PRIMARY KEY, defect_id uuid NOT NULL REFERENCES defects(id),
                           video_file text NOT NULL, verdict text NOT NULL, confidence real NOT NULL, reasoning text NOT NULL,
                           provider text NOT NULL, model text NOT NULL,
                           override_verdict text, override_reason text, override_at timestamptz, created_at timestamptz NOT NULL);
CREATE TABLE audit_events (id uuid PRIMARY KEY, at timestamptz NOT NULL, actor text NOT NULL, action text NOT NULL,
                           entity_type text NOT NULL, entity_id text NOT NULL, message text NOT NULL);
-- audit_events: grant INSERT and SELECT only; no UPDATE or DELETE.
```

Videos would move to object storage with the same `<uuid>.<ext>` keys.

## Store Implementation

- In-memory copy cached on `globalThis` so dev hot reload keeps one instance.
- `mutateDb(fn)` chains onto a promise queue, deep-clones the current state, runs `fn` on the clone, persists, then swaps the cache. A throw discards the clone.
- `readDb()` waits for queued writes, then returns the cached object (read-only by convention).

## Error Handling

| Error | HTTP | Source |
|-------|------|--------|
| Invalid input | 400 | `ZodError` |
| Unknown foreign key, bad file | 400 | `HttpError` in services / `files.ts` |
| Record not found | 404 | `HttpError` |
| Illegal state change, analysis already running | 409 | `HttpError` |
| Upload too large | 413 | `files.ts` |
| AI provider failure | 502 | services wrap provider errors |
| Anything else | 500 | generic message, details only in server log |

## Testing Strategy

- Unit: `canTransition`, `statusAfterVerdict`, schemas (pure, no I/O).
- Store: concurrent `mutateDb` calls preserve both changes; a throwing mutator leaves `db.json` unchanged. Run against a temp `DATA_DIR`.
- End to end: `scripts/smoke.mjs`.
