# Requirements Document: Security, Privacy, and Testing

## Introduction

PhantomInspect handles job-site video that can show people, addresses, and client property, and it holds an AI API key. This spec sets the security controls, privacy rules, and the test strategy. Requirements marked **(Phase 4)** are accepted but not yet implemented.

## Requirements

### Requirement 1: Secrets

**User Story:** As the repository owner, I want API keys kept out of code and the browser, so that a public repo cannot leak them.

#### Acceptance Criteria

1. THE SYSTEM SHALL read `GEMINI_API_KEY` and `OPENAI_API_KEY` only from the server environment, only in `src/lib/env.ts`, which imports `server-only`.
2. THE SYSTEM SHALL NOT return, render, or log the API key; settings SHALL expose only `apiKeyConfigured: boolean`.
3. THE repository SHALL ignore `.env` and `.env.*` except `.env.example`, which SHALL contain only empty placeholders.
4. THE SYSTEM SHALL NOT store the API key in `db.json` or settings.
5. THE SYSTEM SHALL remove the configured API key and key-shaped tokens from provider error text before storing or showing it.

### Requirement 2: Input validation

**User Story:** As a developer, I want every input checked at the API boundary, so that bad data never reaches services.

#### Acceptance Criteria

1. EVERY API route SHALL validate its JSON body, query string, and multipart fields with a zod schema before calling a service.
2. IF validation fails THEN THE SYSTEM SHALL respond 400 with a message and a list of `{ path, message }` issues.
3. THE SYSTEM SHALL validate all record IDs as UUIDs.
4. THE SYSTEM SHALL restrict model settings to letters, digits, `.`, `-`, `_`, `:`, and `/` (max 80 chars), and SHALL reject names that are paths (`..` or `.` segments, a leading or trailing `/`, or `//`).
5. WHEN an upload is accepted THE SYSTEM SHALL check that the file's leading bytes match the claimed container: an MP4/M4V/MOV box (`ftyp`, `moov`, `mdat`, `wide`, `free`, `skip`, `pnot`) at byte 4, or the WebM header `1A 45 DF A3`, and SHALL respond 400 and store nothing otherwise.
6. IF a state-changing request comes from another site (`Sec-Fetch-Site` other than same-origin or none, or an `Origin` that does not match the host) THEN THE SYSTEM SHALL respond 403 and change nothing.
7. THE SYSTEM SHALL respond 415 to a JSON endpoint called without a JSON content type, and 400 to a body that is not valid JSON.

### Requirement 3: File and media safety

**User Story:** As an operator, I want uploads isolated, so that no request can read or write outside the upload folder.

#### Acceptance Criteria

1. THE SYSTEM SHALL store uploads under server-generated `<uuid>.<ext>` names.
2. WHEN a media request's file name does not match `^[0-9a-f-]{36}\.(mp4|mov|webm|jpg)$` THE SYSTEM SHALL respond 404.
4. WHEN frames are uploaded THE SYSTEM SHALL require the JPEG signature `FF D8 FF` and a size of at most 1.5 MB per frame.
3. THE SYSTEM SHALL serve media with its stored MIME type and `X-Content-Type-Options: nosniff`.

### Requirement 4: HTTP hardening

**User Story:** As an operator, I want safe defaults on every response.

#### Acceptance Criteria

1. THE SYSTEM SHALL send `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and a `Permissions-Policy` that disables camera, microphone, and geolocation.
2. THE SYSTEM SHALL NOT send the `X-Powered-By` header.
3. IF an unexpected error occurs THEN THE SYSTEM SHALL respond 500 with "Internal server error" and log only the error message server-side.
4. THE SYSTEM SHALL send a Content-Security-Policy that limits scripts, styles, fonts, media, and connections to `self` (plus `blob:` and `data:` images and `blob:` media for browser-extracted frames), forbids plugins and framing, and restricts `base-uri` and `form-action` to `self`.
5. THE CSV exports (punch list and journal) SHALL neutralize spreadsheet formula injection.

### Requirement 5: Privacy

**User Story:** As a construction client, I want my site footage handled carefully, so that it is not exposed or kept longer than needed.

#### Acceptance Criteria

1. THE SYSTEM SHALL keep videos, frames, and records on the server's disk under `DATA_DIR`.
2. THE SYSTEM SHALL send only extracted frames, never the full video, to an AI provider, and only from the server.
3. WHEN Demo AI is active THE SYSTEM SHALL send no data to any external service.
4. THE README SHALL tell operators to review Google's Gemini API data-use terms and use a paid tier for client footage.
5. THE inspection prompt SHALL ask only about construction defects and SHALL NOT ask the model to identify people.
6. THE SYSTEM SHALL NOT delete inspections, videos, frames, defects, or verifications, because they form the permanent inspection record (see audit-journal-history 2.2); THE README SHALL state that removing client footage requires deleting `DATA_DIR` by hand.

### Requirement 6: Known gaps (documented, accepted for the hackathon)

**User Story:** As a reviewer, I want security gaps stated plainly, so that nobody deploys the demo as production.

#### Acceptance Criteria

1. THE README SHALL state that there is no authentication and all actions are attributed to "Lead Inspector".
2. THE README SHALL state that local storage is not suitable for serverless hosts.

### Requirement 7: Testing and quality gates

**User Story:** As the team, I want automated checks on every push, so that the demo never breaks before the deadline.

#### Acceptance Criteria

1. WHEN code is pushed to `main` or a `feat/**` branch, or a pull request is opened, CI SHALL run `npm ci`, `npm run build`, `npm run typecheck`, and the end-to-end smoke test.
2. THE smoke test SHALL run against a production build with a temporary `DATA_DIR` and Demo AI, and SHALL fail CI on any failed check.
3. THE smoke test SHALL cover: upload validation, analysis, illegal transition, assignment, full status flow, verification, override, audit events, key non-exposure, range requests, path traversal, CSV export, and a 200 response from every page.
4. THE project SHALL have unit tests (Node's built-in `node:test`) for domain rules, schemas, CSV escaping, and the Demo provider, run in CI.
5. A pull request SHALL NOT be merged while CI is failing.
6. CI SHALL also run integration tests (real services and store in a temporary `DATA_DIR`, with a local fake AI provider) with a coverage report, and browser end-to-end tests with Playwright against the production build that fail on any page error or unexpected console error.
7. THE repository SHALL provide Kiro hooks that run the tests related to a change: on file save (IDE and CLI) and before the agent finishes a turn.
8. CI SHALL run ESLint (Next.js core-web-vitals and TypeScript rules, including React Hooks and jsx-a11y rules) and a production dependency audit that fails on high or critical advisories.
