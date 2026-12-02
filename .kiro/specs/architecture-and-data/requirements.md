# Requirements Document: Application Architecture and Database Design

## Introduction

Defines how PhantomInspect is layered, where data lives, and the rules that keep data consistent. The design favors zero infrastructure for the hackathon while keeping a clear path to a real database.

## Requirements

### Requirement 1: Layered architecture

**User Story:** As a developer, I want clear layers with one job each, so that I can change storage, AI, or UI without touching the others.

#### Acceptance Criteria

1. THE SYSTEM SHALL keep domain types, schemas, and business rules in `src/lib/domain` with no file, network, or framework imports.
2. THE SYSTEM SHALL access persisted data only through `src/lib/store`.
3. THE SYSTEM SHALL expose use cases through `src/lib/services`, and pages and API routes SHALL call services instead of the store.
4. THE SYSTEM SHALL route every data mutation through an API route handler under `src/app/api`.
5. THE SYSTEM SHALL keep AI vendor code behind the `AIProvider` interface in `src/lib/ai`.

### Requirement 2: Persistence

**User Story:** As a demo operator, I want the app to run with no database server, so that setup is `npm install` and `npm run dev`.

#### Acceptance Criteria

1. THE SYSTEM SHALL store all records in a single JSON document at `${DATA_DIR}/db.json`, with `DATA_DIR` defaulting to `.data`.
2. THE SYSTEM SHALL store uploaded videos in `${DATA_DIR}/uploads/` with server-generated file names.
3. WHEN `db.json` does not exist THE SYSTEM SHALL create it from seed data.
4. WHEN two mutations arrive at the same time THE SYSTEM SHALL apply them one after the other, so neither overwrites the other.
5. WHEN a mutation throws an error THE SYSTEM SHALL persist none of its changes.
6. WHEN the store writes `db.json` THE SYSTEM SHALL write a temporary file and rename it, so a crash never leaves a half-written file.
7. THE SYSTEM SHALL exclude `.data/` from Git.

### Requirement 3: Data model integrity

**User Story:** As an inspector, I want records to stay linked correctly, so that every defect traces back to its inspection, project, and video.

#### Acceptance Criteria

1. THE SYSTEM SHALL identify every record with a UUID v4 generated on the server.
2. THE SYSTEM SHALL store timestamps as ISO 8601 UTC strings and due dates as `YYYY-MM-DD`.
3. WHEN a defect is created THE SYSTEM SHALL set its `inspectionId` and `projectId` from the source inspection.
4. WHEN a defect is assigned THE SYSTEM SHALL reject contractor IDs that do not exist.
5. WHEN an inspection is created THE SYSTEM SHALL reject project IDs that do not exist.

### Requirement 4: Long-running AI calls

**User Story:** As an inspector, I want the app to stay responsive while the AI works, so that other actions are not blocked.

#### Acceptance Criteria

1. WHILE an AI call is in progress THE SYSTEM SHALL NOT hold the store's write lock.
2. WHEN an AI call finishes THE SYSTEM SHALL write its results in a separate mutation that re-reads current state.

### Requirement 5: Migration path

**User Story:** As a future maintainer, I want a documented route to a production database, so that the JSON store is not a dead end.

#### Acceptance Criteria

1. THE SYSTEM SHALL keep the public API of `src/lib/store` limited to `readDb` and `mutateDb`, so a replacement can implement the same two functions.
2. THE design document SHALL include the relational schema the JSON collections map to.

### Requirement 6: Deployment

**User Story:** As a judge or a new team, I want to run PhantomInspect on a public URL without setting up a server by hand, so that I can try it from any browser.

#### Acceptance Criteria

1. THE repository SHALL provide a Dockerfile that builds a self-contained production server (Next.js `output: standalone`), stores data in `DATA_DIR=/data`, runs as a non-root user, and excludes `.env` files and local data from the build context.
2. THE repository SHALL provide a Render Blueprint (`render.yaml`) for one-click deployment on the free plan, with the AI keys entered at deploy time and never committed.
3. CI SHALL build the image, run it with 512 MB of memory and 0.1 CPU, run the deploy check and the API smoke test against it, and SHALL fail if the container runs out of memory or stops.
4. WHEN `HOSTED_DEMO=true` THE SYSTEM SHALL tell visitors that data resets when the server restarts, and WHEN `MAX_UPLOAD_MB` is set THE SYSTEM SHALL use it as the default upload limit for a new database.
5. WHEN a browser marks a state-changing request `Sec-Fetch-Site: same-origin` THE SYSTEM SHALL accept it even if a hosting proxy rewrote the `Host` header; cross-site requests SHALL still be refused.
6. THE deployment SHALL run as a single instance, because the JSON store and the job registry live in one process.

