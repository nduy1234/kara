---
inclusion: always
---

# Data Privacy and API Security

Spec: #[[file:.kiro/specs/security-privacy-testing/requirements.md]]

## Secrets

- Never commit secrets. `.env` and `.env.*` are ignored; only `.env.example` with empty values is tracked.
- Read secrets only in `src/lib/env.ts` (imports `server-only`).
- Never return, render, log, or store a secret. Expose status as a boolean (`apiKeyConfigured`).
- Never put secrets in `NEXT_PUBLIC_*` variables.
- Provider errors may be shown to users, but never include request headers or bodies (they carry the key).
- `OPENAI_BASE_URL` must be https, or http only for localhost model servers.
- Before every commit, check the diff for keys or tokens.

## API boundary

- Every route parses body, query, and multipart fields with a zod schema from `src/lib/domain/schemas.ts` before calling a service.
- IDs are UUIDs; validate them. Dates are `YYYY-MM-DD`. Free text has max lengths.
- Use `route()` so `ZodError` → 400 with issues, `HttpError` → its status, anything else → 500 "Internal server error".
- Log only `error.message` on 500s. Never log request bodies, video content, or headers.
- State changes are rule-checked in services (`canTransition`, foreign keys). Never trust the client to enforce rules.
- No endpoint may edit or delete audit events. Write events only through `recordAudit` (which calls `appendEvent`), inside the same `mutateDb` call as the change.
- History is append-only and enforced by `assertAppendOnly` in the store: journal events, verification results and decisions, task notes, analysis runs, and original evidence. To change an outcome, append a decision; to replace findings, supersede them. Never delete records.
- Never change `canonicalEvent` without a migration that re-chains existing events and a matching change to `scripts/verify-journal.mjs`.
- Generating a report writes to the journal, so report endpoints are POST only.

## Files and media

- Uploads: the leading bytes must match the claimed container (`hasVideoSignature`). Allow-listed types only (MP4, MOV, WebM), size checked against `maxUploadMb`, saved as `<uuid>.<ext>`. Never use client file names on disk.
- Frames: JPEG only, signature `FF D8 FF` checked, max 1.5 MB each, 1–24 per inspection and 1–8 per verification, timestamps within the video. Field names are `frame:<milliseconds>`; never trust client file names.
- Media route: serve only names matching `^[0-9a-f-]{36}\.(mp4|mov|webm|jpg)$` from the uploads folder; anything else is 404.
- Never build a file path from unvalidated input.

## Output safety

- Rely on React escaping. Do not use `dangerouslySetInnerHTML`.
- CSV cells starting with `= + - @ \t \r` are prefixed with `'`.
- Security headers, including the Content-Security-Policy, live in `next.config.ts`. Do not remove them. A new external origin (CDN, analytics, font host) needs a CSP change and a reason; prefer self-hosting.
- State-changing requests from other sites are refused by `route()` (`assertSameOrigin`). JSON bodies go through `jsonBody()` (415 for a non-JSON content type, 400 for malformed JSON).

## Privacy

- Site videos can show people, addresses, and client property. Treat them as confidential.
- Data stays in `DATA_DIR` on the server. The only external transfer is the extracted frames sent to the configured AI provider during analysis or verification. The full video is never sent.
- Demo AI must make no network calls.
- Prompts ask only about construction defects, never about people.
- `.data/` is gitignored. Never commit sample client footage; demo clips must be our own recordings.

## Automation limits

- The repair coordinator (`src/lib/domain/coordinator.ts`) is advisory. It has no I/O and must never be called from code that writes data without an inspector request.
- Never add code that sends email, SMS, chat, webhooks, or any external message. Reminders are drafts the user copies or opens in their own mail client.
- Never assign a contractor, set a due date, or change priority on the user's behalf. Bulk changes go through `POST /api/coordinator/apply` with explicit IDs after a confirmation screen.
- Every important action writes an audit event in the same mutation.
- Never present a verification result as a certification of code compliance or safety. Safety-critical sign-off requires the user's explicit acknowledgment (`acknowledgeSafety`).

## Accepted gaps (hackathon)

No authentication, no rate limiting, local disk storage. These are documented in the README. Do not present the demo as production-ready.
