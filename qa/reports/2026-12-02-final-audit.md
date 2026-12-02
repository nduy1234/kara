# Final pre-submission audit (2026-12-02)

**Scope:** every page, API route, service, and test suite, the CI workflow, the `.kiro/` configuration, the GitHub repository settings, and the submission requirements.

**Environment:**
- A Kiro Web sandbox with no internet access except GitHub. The dependencies, ESLint, and axe-core were installed through a GitHub Actions job.
- Chromium 1255 (Playwright 1.65.1) for the browser tests.
- No AI provider keys were available.

## Defects found and fixed

| # | Area | Defect | Fix | Test |
|---|---|---|---|---|
| 1 | Real AI mode | The default Gemini model `gemini-2.5-flash` was shut down by Google on 1 Dec 2026. Real Gemini analysis would fail or be rerouted. | Default is `gemini-3.8-flash`. Retired names saved in Settings are mapped to it, and the provider status says so. Gemini 3+ uses the default temperature. | `tests/integration/gemini.test.ts` |
| 2 | Real AI mode | OpenAI reasoning models (the recommended replacement for `gpt-4o-mini`, which OpenAI retires on 14 Jan 2027) reject `temperature`. Switching models would fail every request. | The provider drops a parameter the endpoint reports as unsupported and resends the request once. | `tests/integration/analysis.test.ts` |
| 3 | Security | Any bytes were accepted as a video, for example a text file renamed `.mp4` (spec 2.5, never built). | The leading bytes must match the container (MP4/MOV box or WebM header). The check runs before anything is stored. | `tests/unit/http.test.ts`, `tests/integration/upload.test.ts` |
| 4 | Security | No Content-Security-Policy (spec 4.4, never built). | A CSP limits scripts, styles, fonts, media, and connections to the app's own origin, and blocks plugins, framing, and cross-origin form posts. | Every browser test fails on CSP violations; `pages.spec.ts` checks the header |
| 5 | Code quality | No linter was configured. ESLint (Next.js core-web-vitals + TypeScript) found 9 problems. Six were React state updates inside effects, which cause cascading renders: the upload stepper, mobile menu, Phantom dock (two), and comparison viewer (two). Three were unused imports or directives. | Each was fixed in the code: state is adjusted during render or in the event handler, and the heatmap result is keyed by image pair. No rules were disabled for these. | `npm run lint`: 0 problems, run in CI and in the Stop hook |
| 6 | Accessibility | White text on the brand blue (#168fff) was 3.27:1 on every primary button, selected tab, and filter chip, below WCAG AA. | Solid fills use #0960c2 (6.1:1). Count badges inside chips are raised to 90% opacity. | `tests/e2e/a11y.spec.ts` (axe-core, every page) |
| 7 | Accessibility | Accessible names did not contain the visible text on the logo links, the Phantom button, and the frame-strip buttons (WCAG 2.5.3). The journal skipped a heading level. | Names are built from the visible text plus screen-reader text. Day headings are `h2`. | `a11y.spec.ts`: 0 violations of any impact |
| 8 | Guided demo | The sample walkthrough's page offered "Run demo analysis", which could only fail, because it has illustrations, not a video. | The page links to the guided demo instead, and the server refuses the request with 409. | `tests/integration/demo.test.ts` |
| 9 | Dashboard | Demo runs archived by "Reset demo" were still counted in the dashboard's inspection totals, recent inspections, and project counts. | Archived runs are excluded. | `demo.test.ts` |
| 10 | Specs | Five implemented UX criteria were still marked "Phase 4". A deletion requirement contradicted the permanent, append-only record. Store tests and stuck-analysis recovery were open tasks. | Specs now match the code: 335 criteria, all covered by tasks. Deletion is documented as not supported by design. | `npm run check:specs` |
| 11 | Tests | Store concurrency and atomic writes, the tablet layout, and the Settings, Contractors, task-note, and CSV-export forms had no tests. | Added `store.test.ts`, an 820 px Playwright project, and `forms.spec.ts`. | |

Two test-infrastructure findings:
- The cross-site upload test had used the app itself as the "other site". Once the CSP was in place, the app's own CSP blocked that page. The test now serves the attacker page from a separate loopback server.
- I disabled the same-origin check and re-ran the test: it failed, with the inspection count going from 1 to 2. So the test does catch the bug it was written for.

## Results

| Check | Result |
|---|---|
| `npm audit` (all and production) | 0 vulnerabilities |
| ESLint | 0 errors, 0 warnings |
| `tsc --noEmit`, Prettier, `next build` | Pass |
| Unit / integration / hook-script tests | 125 / 145 / 48 passed, 0 failed |
| Playwright (Chromium 1440, 820, 360 px) | 31 passed, 6 skipped (desktop-only checks), 0 failed |
| axe-core, WCAG 2.1 A and AA, every page | 0 violations of any impact |
| API smoke test | 148 checks passed |
| Specs | 11 specs, 335 criteria, all covered |

## Not verified

- **Real Gemini and OpenAI calls.** No keys were available. Both providers are tested end to end against a local server that speaks their protocols, but a real call has not been made.
- **Other browsers.** Safari, Firefox, and real phones were not tested.
