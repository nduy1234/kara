# Design Document: Security, Privacy, and Testing

## Overview

Controls sit at three points: the API boundary (zod), the file boundary (`lib/files.ts`), and the response boundary (`next.config.ts` headers, `lib/http.ts` error mapping). Tests run in CI against a real production build.

## Threat Model (hackathon scope)

| Threat | Control | Status |
|--------|---------|--------|
| API key leak via repo | `.gitignore`, `.env.example` placeholders, `env.ts` server-only | Done |
| API key leak via UI/API | `apiKeyConfigured` boolean only | Done |
| Path traversal on media | strict file-name regex, no client names on disk | Done |
| Malicious file disguised as video | MIME/extension allow-list | Done; magic bytes Phase 4 |
| Oversized upload / memory | `maxUploadMb` check before buffering to disk | Done (body is still parsed by `formData()`) |
| Spreadsheet formula injection | `csvCell` prefix `'` | Done |
| Clickjacking | `X-Frame-Options: DENY` | Done |
| XSS | React escaping, no `dangerouslySetInnerHTML`; CSP Phase 4 | Partial |
| Prompt injection via video content (e.g. text in frame) | Output schema validation, inspector review, confidence threshold | Mitigated |
| Unauthorized access | None (no auth) | Accepted gap, documented |
| Error detail leak | Generic 500 body, message-only server log | Done |

## Data Flow and Privacy

```mermaid
flowchart LR
  B[Browser] -- HTTPS upload --> S[Next.js server]
  S --> D[(DATA_DIR on server disk)]
  S -- only when Gemini active --> G[Gemini Files API]
  G -- deleted in finally --> X[ ]
```

Retention: data stays until deleted. Phase 4 adds inspection deletion that removes videos and dependent records.

## Planned Controls (Phase 4)

- **Magic bytes:** read first 12 bytes; accept `....ftyp` at offset 4 (MP4/MOV) or `1A 45 DF A3` at offset 0 (WebM).
- **CSP:** `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'`. `unsafe-inline` is needed for Next.js inline bootstrap without nonces; move to nonce-based CSP via `proxy.ts` if time allows.
- **Deletion:** `DELETE /api/inspections/:id` with confirmation in the UI.

## Testing Strategy

| Layer | Tool | Scope | Status |
|-------|------|-------|--------|
| Types | `tsc --noEmit` (strict) | whole repo | CI |
| Build | `next build` | all routes compile | CI |
| End to end | `scripts/smoke.mjs` (Node fetch) | full workflow + negative cases + every page | CI |
| Format | Prettier (`npm run format:check`) | code, JSON, CSS (not Markdown) | CI |
| Unit | `node:test` (`npm run test:unit`) | `lib/domain`, journal chain, append-only guard, `csvCell`, AI validation, Demo rules, `pdfSafe`, frame planning, duplicates, HTTP helpers | CI |
| Integration | `node:test` (`npm run test:integration`) | services, route handlers, and store in a temp `DATA_DIR`; fake OpenAI-compatible server for provider failures | CI, with coverage |
| Browser end to end | Playwright Test (`npm run test:e2e`) | real frame extraction, upload edge cases, repair flow, every page at 1440 and 360 px, console errors, security headers | CI |
| Hook scripts | `node:test` (`tests/hooks/`) | guard rules and hook protocol, validate and format hooks | CI |
| Specs and Kiro config | `scripts/check-specs.mjs`, `scripts/check-kiro-config.mjs` | requirement traceability; agents, hooks, steering | CI |
| Accessibility | Playwright: headings, keyboard skip link, no sideways scroll at 360 px; axe-core rules still to add | every route | Partly CI |
| Manual | Demo script, Gemini on real clips | AI quality | Before submission |

### CI pipeline (`.github/workflows/ci.yml`)

```
checkout → setup-node 22 (npm cache) → npm ci → prettier --check → next build → tsc --noEmit
→ unit + integration tests with coverage → hook-script tests → spec and Kiro config checks
→ Playwright end-to-end tests (own server on :3100, temp DATA_DIR)
→ npm start (DATA_DIR=$RUNNER_TEMP/...) → wait for /api/projects → node scripts/smoke.mjs
→ independent journal verification (edit and truncation tampering)
→ Playwright walkthrough with screenshots and PDF checks (pdftotext, pdfimages)
```

On smoke failure CI prints `server.log`.

### Test layout

The full strategy, with what each layer covers and why, is in `docs/testing-strategy.md`.

```
tests/unit/            node:test, pure modules and small server helpers (no I/O beyond a temp dir)
  status, coordinator                 # repair-coordination agent
  verification, demo-verification    # verification agent
  demo-inspection, frames, findings  # phantom-inspection agent
  journal, integrity, csv, validate, pdf, http   # quality-assurance agent
  helpers.ts                          # fixtures (shared)
tests/integration/     node:test, real services, route handlers, and JSON store in a temp DATA_DIR
  harness.ts                          # boots the app; fake OpenAI-compatible server for provider behavior
  upload, analysis, coordination, verification, journal-report, api-security
tests/e2e/             Playwright Test, Chromium against the production build, Demo AI
  pages, upload, repair-flow          # fails on any page error or unexpected console error
tests/hooks/           node:test, hook scripts (plain JS)
tests/fixtures/        real WebM clips (walkthrough, static, tiny, audio-only, follow-up) and photos
tests/support/         alias.cjs (@/ → .test-dist/src), server-only stub
tsconfig.test.json     CommonJS emit to .test-dist
scripts/run-tests.mjs  compile, then node --test (unit | integration | --files, --coverage)
scripts/test-related.mjs   tests whose import graph includes the changed files
playwright.config.ts   web server on port 3100 with a throwaway DATA_DIR
```

Node's test runner was chosen over Vitest to avoid a test framework dependency for unit and integration tests; `tsc` (already a dev dependency) compiles them. Playwright Test is the one test dependency, because real frame extraction needs a real browser. Store queue and rollback tests are still to do.
