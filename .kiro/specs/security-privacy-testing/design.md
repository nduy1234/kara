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
| Unit | `node:test` (`npm run test:unit`) | `lib/domain`, journal chain, append-only guard, `csvCell`, AI validation, Demo rules, `pdfSafe` | CI |
| Hook scripts | `node:test` (`tests/hooks/`) | guard rules and hook protocol, validate and format hooks | CI |
| Specs and Kiro config | `scripts/check-specs.mjs`, `scripts/check-kiro-config.mjs` | requirement traceability; agents, hooks, steering | CI |
| Accessibility | Playwright + axe-core | every route | Phase 4 |
| Manual | Demo script, Gemini on real clips | AI quality | Before submission |

### CI pipeline (`.github/workflows/ci.yml`)

```
checkout → setup-node 22 (npm cache) → npm ci → prettier --check → next build → tsc --noEmit
→ unit tests → hook-script tests → spec and Kiro config checks
→ npm start (DATA_DIR=$RUNNER_TEMP/...) → wait for /api/projects → node scripts/smoke.mjs
```

On smoke failure CI prints `server.log`.

### Unit test layout

```
tests/unit/
  status.test.ts, coordinator.test.ts          # repair-coordination agent
  verification.test.ts, demo-verification.test.ts   # verification agent
  demo-inspection.test.ts                      # phantom-inspection agent
  journal.test.ts, integrity.test.ts, csv.test.ts, validate.test.ts, pdf.test.ts   # quality-assurance agent
  helpers.ts                                   # fixtures (shared)
  alias.cjs, server-only-stub.cjs              # @/ → .unit-dist/src, server-only → empty module
tsconfig.unit.json                              # CommonJS emit to .unit-dist
scripts/test-unit.mjs                           # compile, then node --test
tests/hooks/guard.test.mjs, validate.test.mjs  # hook scripts (plain JS)
```

Node's test runner was chosen over Vitest to avoid a test framework dependency; `tsc` (already a dev dependency) compiles the tests. Store queue and rollback tests are still to do.
