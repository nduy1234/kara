---
inclusion: fileMatch
fileMatchPattern: ["**/*.test.*", "tests/**", "scripts/**", ".github/workflows/**", "tsconfig*.json", "package.json", "qa/**"]
---

# Testing and Quality Requirements

Strategy: #[[file:.kiro/specs/security-privacy-testing/design.md]]

## Quality gates (CI, every push and PR)

1. `npm ci`
2. `npm run format:check` (Prettier, config in `.prettierrc.json`; Markdown is not formatted)
3. `npm run build` (Next.js production build, zero warnings expected)
4. `npm run typecheck` (`tsc --noEmit`, strict; covers `tests/unit` too)
5. `npm run test:unit` (Node's built-in `node:test`, see below) and `node --test tests/hooks/` (hook scripts)
6. `npm run check:specs` (every `_Requirements: X.Y_` exists and every criterion is covered) and `npm run check:kiro` (agents, hooks, steering, single write owner per file)
7. End-to-end smoke: `npm start` with a temporary `DATA_DIR`, then `node scripts/smoke.mjs`
8. Journal: `node scripts/verify-journal.mjs` on the smoke database must pass, and must fail on a tampered copy
9. Browser check downloads a PDF report; `pdftotext` and `pdfimages` check its sections and evidence images

`npm run check` runs steps 2, 4, 5 (unit), and 6 locally. The Kiro `validate-on-stop` hook runs the same checks on whatever the uncommitted changes touch.

Do not merge with a red CI. Do not skip or weaken a check to get green; fix the cause.

## Smoke test (`scripts/smoke.mjs`)

- Runs against a production server using Demo AI. No external network.
- Each check prints `PASS`/`FAIL` with the requirement ID it covers, as `[spec-name N.M]`, e.g. `"rejects illegal status transition [punch-list-coordination 3.2]"`.
- When you add or change an API behavior, add or update a smoke check in the same PR.
- Keep it dependency-free (Node `fetch`, `FormData`, `Blob`).

## Unit tests (`node:test`)

- Location: `tests/unit/<area>.test.ts`. Shared fixtures are in `tests/unit/helpers.ts`.
- Runner: `npm run test:unit` compiles with `tsc -p tsconfig.unit.json` into `.unit-dist/` and runs `node --test` with `tests/unit/alias.cjs`, which maps `@/` to the compiled sources and stubs `server-only`. No test framework dependency.
- Run a subset by file name prefix: `npm run test:unit -- coordinator status`.
- Use `node:assert/strict`. Each `describe` names the requirement it covers, e.g. `"decideOutcome [repair-verification 3]"`.
- Each test file has one owning agent (see `.kiro/steering/agent-roles.md`).
- Covered: status transitions, coordinator rules, verification outcomes and honesty rules, Demo mode determinism, journal hash chain (including agreement with `scripts/verify-journal.mjs`), append-only guard, CSV escaping, AI output validation, PDF text safety.
- Still to add: store queue and rollback, a failing provider stub for `analyzeInspection`.
- Domain tests are pure: no network, no timers. File system only in a temp directory that the test removes.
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

Format, build, typecheck, unit tests, spec and Kiro checks, and smoke pass in CI; spec tasks ticked; README updated if setup or behavior changed; no secrets in the diff.
