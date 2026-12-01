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
- Before every commit, check the diff for keys or tokens.

## API boundary

- Every route parses body, query, and multipart fields with a zod schema from `src/lib/domain/schemas.ts` before calling a service.
- IDs are UUIDs; validate them. Dates are `YYYY-MM-DD`. Free text has max lengths.
- Use `route()` so `ZodError` → 400 with issues, `HttpError` → its status, anything else → 500 "Internal server error".
- Log only `error.message` on 500s. Never log request bodies, video content, or headers.
- State changes are rule-checked in services (`canTransition`, foreign keys). Never trust the client to enforce rules.
- No endpoint may edit or delete audit events.

## Files and media

- Uploads: allow-listed types only (MP4, MOV, WebM), size checked against `maxUploadMb`, saved as `<uuid>.<ext>`. Never use client file names on disk.
- Evidence images: JPEG only, signature `FF D8 FF` checked, max 1.5 MB.
- Media route: serve only names matching `^[0-9a-f-]{36}\.(mp4|mov|webm|jpg)$` from the uploads folder; anything else is 404.
- Never build a file path from unvalidated input.

## Output safety

- Rely on React escaping. Do not use `dangerouslySetInnerHTML`.
- CSV cells starting with `= + - @ \t \r` are prefixed with `'`.
- Security headers live in `next.config.ts`. Do not remove them.

## Privacy

- Site videos can show people, addresses, and client property. Treat them as confidential.
- Data stays in `DATA_DIR` on the server. The only external transfer is to Gemini during analysis or verification, and the remote file is deleted afterwards.
- Demo AI must make no network calls.
- Prompts ask only about construction defects, never about people.
- `.data/` is gitignored. Never commit sample client footage; demo clips must be our own recordings.

## Accepted gaps (hackathon)

No authentication, no rate limiting, local disk storage. These are documented in the README. Do not present the demo as production-ready.
