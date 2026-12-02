---
inclusion: fileMatch
fileMatchPattern: ["**/*.test.*", "**/*.spec.ts", "tests/**", "scripts/**", ".github/workflows/**", "tsconfig*.json", "playwright.config.ts", "package.json", "qa/**"]
---

# Testing and Quality Requirements

Strategy: #[[file:docs/testing-strategy.md]]
Spec: #[[file:.kiro/specs/security-privacy-testing/design.md]]

## Quality gates (CI, every push and PR)

1. `npm ci`
2. `npm audit --omit=dev --audit-level=high` (production dependencies)
3. `npm run format:check` (Prettier, config in `.prettierrc.json`; Markdown is not formatted) and `npm run lint` (ESLint, zero problems)
4. `npm run build` (Next.js production build, zero warnings expected; needs no network)
5. `npm run typecheck` (`tsc --noEmit`, strict; covers all tests)
6. `npm run test:coverage` (unit and integration tests with Node's coverage report) and `npm run test:hooks`
7. `npm run check:specs` and `npm run check:kiro`
8. `npm run test:e2e` (Playwright against the production build, Chromium at 1440, 820, and 360 px; includes the axe-core accessibility scan)
9. API smoke: `npm start` with a temporary `DATA_DIR`, then `node scripts/smoke.mjs`
10. Journal: `node scripts/verify-journal.mjs` on the smoke database must pass, and must fail on an edited copy and, with `--head`, on a truncated copy
11. Browser walkthrough downloads a PDF report; `pdftotext` and `pdfimages` check its sections and evidence images

`npm run check` runs Prettier, ESLint, TypeScript, the Node tests, and the spec and Kiro checks locally. The Kiro hooks run the related tests: `test-on-save` after each saved file (IDE, CLI), `validate-on-stop` before the agent finishes a turn.

Do not merge with a red CI. Do not skip or weaken a check to get green; fix the cause. A test that fails because the code is wrong stays as it is; fix the code.

## Which layer

- **Unit** (`tests/unit/`): pure rules and small helpers. No network, no timers; file system only in a temp directory.
- **Integration** (`tests/integration/`): services, route handlers, and the store through `harness.ts` (`bootApp`), which uses a throwaway `DATA_DIR`. Import app modules through `bootApp()` so the environment is set first. Script AI behavior with the fake server (`FakeOpenAI.completion`, `FakeOpenAI.gemini`, `"hang"`, `"drop"`, status codes); never call a real provider.
- **End to end** (`tests/e2e/`): anything that needs a real browser, such as frame extraction, file pickers, downloads, layout, console errors, and cross-origin behavior. Use `test` and `expect` from `./fixtures`: they fail on page errors and unexpected console errors. Allow a specific expected error with `test.use({ allowedConsoleErrors: [/…/] })`. Open pages with `waitUntil: "networkidle"` before interacting.
- **Smoke** (`scripts/smoke.mjs`): the whole API workflow against a production server, dependency-free. Each check prints `PASS`/`FAIL` with its requirement ID.

## Conventions

- Each `describe` or check names the requirement it covers, as `[spec-name N.M]`.
- Test names describe behavior: `"a failed comparison restores the previous status and is journaled"`.
- Use `node:assert/strict` in Node tests. Assert on journal events by action (`findLast`), not position, because later events (for example `inspection.closed`) may follow.
- Real media lives in `tests/fixtures/`. Generate new clips with ffmpeg and keep them small.
- Each test file has one owning agent (see `.kiro/steering/agent-roles.md`).
- Run one area: `npm run test:unit -- coordinator`, `npm run test:integration -- upload`, `npm run test:related -- <file>`.
- When you add or change an API behavior, add a test at the lowest layer that shows it, and a smoke check if it is part of the main workflow.

## Acceptance criteria

- Every task in a spec's `tasks.md` maps to acceptance criteria in its `requirements.md`.
- A task is done only when its acceptance criteria are covered by a test, a smoke check, or a written manual check in the PR description.
- Tick the task (`- [x]`) in the same commit that completes it.

## Manual checks before submission

- Demo script end to end with Gemini on real clips.
- Keyboard-only pass of the demo script.
- Every page at 768 px (360 px and 1440 px are automated).
- Safari with an iPhone HEVC clip.

## Definition of done

Format, build, typecheck, unit, integration, hook, end-to-end, spec, and Kiro checks, and the smoke test pass in CI; spec tasks ticked; README updated if setup or behavior changed; no secrets in the diff.
