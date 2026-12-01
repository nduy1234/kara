---
inclusion: fileMatch
fileMatchPattern: ["**/*.test.*", "scripts/**", ".github/workflows/**", "vitest.config.*", "package.json"]
---

# Testing and Quality Requirements

Strategy: #[[file:.kiro/specs/security-privacy-testing/design.md]]

## Quality gates (CI, every push and PR)

1. `npm ci`
2. `npm run build` (Next.js production build, zero warnings expected)
3. `npm run typecheck` (`tsc --noEmit`, strict)
4. End-to-end smoke: `npm start` with a temporary `DATA_DIR`, then `node scripts/smoke.mjs`
4. Journal: `node scripts/verify-journal.mjs` on the smoke database must pass, and must fail on a tampered copy
4. Browser check downloads a PDF report; `pdftotext` and `pdfimages` check its sections and evidence images
5. Unit tests with Vitest once added (`npm test`)

Do not merge with a red CI. Do not skip or weaken a check to get green; fix the cause.

## Smoke test (`scripts/smoke.mjs`)

- Runs against a production server using Demo AI. No external network.
- Each check prints `PASS`/`FAIL` with the requirement ID it covers, as `[spec-name N.M]`, e.g. `"rejects illegal status transition [punch-list-coordination 3.2]"`.
- When you add or change an API behavior, add or update a smoke check in the same PR.
- Keep it dependency-free (Node `fetch`, `FormData`, `Blob`).

## Unit tests (Vitest)

- Location: next to the code, `*.test.ts`.
- Priority targets: `lib/domain/status.ts`, `lib/domain/schemas.ts`, `csvCell`/`defectsToCsv`, `lib/ai/demo.ts` determinism, store queue and rollback.
- Domain tests are pure: no file system, no network, no timers.
- Store tests use a fresh temp `DATA_DIR` per test and clean it up.
- Stub AI by implementing `AIProvider`; never call Gemini in automated tests.
- Test names describe behavior: `"moves not_fixed verdict back to assigned"`.

## Acceptance criteria

- Every task in a spec's `tasks.md` maps to acceptance criteria in its `requirements.md`.
- A task is done only when its acceptance criteria are covered by a smoke check, a unit test, or a written manual check in the PR description.
- Tick the task (`- [x]`) in the same commit that completes it.

## Manual checks before submission

- Demo script end to end with Gemini on real clips.
- Keyboard-only pass of the demo script.
- Every page at 360 px, 768 px, 1280 px.

## Definition of done

Build, typecheck, and smoke pass in CI; spec tasks ticked; README updated if setup or behavior changed; no secrets in the diff.
