# Testing strategy

PhantomInspect is tested in five layers. Each one checks the behavior described in the specs, at the cheapest level that can show it. When a test fails, the fix goes in the code, not in the test.

| Layer | Tool | Location | Tests | What it proves |
|---|---|---|---|---|
| Static checks | ESLint 9 (`eslint-config-next`), `tsc` strict, Prettier | whole repo | 0 problems | React Hooks rules, jsx-a11y, Next.js rules, unused code, formatting |
| Unit | `node:test` | `tests/unit/` | 125 | Pure rules: status transitions, priorities, outcomes, duplicates, frame planning, hashing, CSV, PDF text, schemas, HTTP helpers |
| Integration | `node:test` | `tests/integration/` | 145 | Real services, route handlers, and the JSON store in a temporary `DATA_DIR`. A local fake server plays the OpenAI-compatible and Gemini APIs |
| Browser end to end | Playwright Test (Chromium) + axe-core | `tests/e2e/` | 31 (+6 skipped) | Real frame extraction from real WebM clips, upload edge cases, the repair flow, the guided demo, forms and CSV exports, every page at 1440, 820, and 360 px, broken links, console errors and CSP violations, security headers, WCAG 2.1 AA scan |
| API smoke | Node `fetch` | `scripts/smoke.mjs` | 148 checks | The whole workflow against a production server in Demo mode |
| Hook scripts | `node:test` | `tests/hooks/` | 48 | Kiro hook rules, exit codes, and stdin protocol |

CI (`.github/workflows/ci.yml`) also runs Prettier, `next build`, `tsc --noEmit`, the spec and Kiro config checks, independent journal verification with edit and truncation tampering, and a Playwright walkthrough that checks the generated PDF with `pdftotext` and `pdfimages`.

## How to run

```bash
npm test                     # unit, integration, and hook-script tests
npm run test:unit            # or: node scripts/run-tests.mjs unit status coordinator   (file-name prefixes)
npm run test:integration
npm run test:coverage        # unit + integration with Node's built-in coverage report
npm run test:related -- src/lib/domain/status.ts   # only the tests whose imports include this file
npm run build && npx playwright install chromium && npm run test:e2e
npm run check                # format, typecheck, unit, integration, hooks, specs, Kiro config
```

The end-to-end suite starts its own production server on port 3100 with a throwaway `DATA_DIR` and no AI keys, so it never touches `.data/` or calls a real provider.

## Tools and why

- **Unit and integration tests use Node's built-in test runner.** `scripts/run-tests.mjs` compiles the tests and the source they import with `tsc` (already a dependency) into `.test-dist/`, maps the `@/` alias, and stubs `server-only`. Each test file runs in its own process, so every integration file gets its own data directory and store.
- **Provider behavior is tested against a fake server, not by mocking code.** `tests/integration/harness.ts` starts a local HTTP server that answers like the OpenAI Chat Completions API and the Gemini `generateContent` API. `OPENAI_BASE_URL`, or the Gemini SDK's own `GOOGLE_GEMINI_BASE_URL`, points at it. The real provider code then runs end to end: request building, headers, parsing, retries, timeouts, and error handling. Tests queue replies such as valid findings, prose around JSON, HTTP 429/500/503, a dropped connection, or no answer at all.
- **Playwright Test is used for the browser layer.** Frame extraction decodes video in the browser, so only a real browser can test it. A fixture fails any test that logs a page error or an unexpected console error. Tests that cause an error on purpose declare the exact message they allow.
- **The fixtures are real media.** `tests/fixtures/` holds small WebM clips made with ffmpeg: a 16 s walkthrough, a static camera, a 40 ms clip, an audio-only file, and a follow-up. It also holds two photos.

## What is tested where

| Area | Unit | Integration | End to end |
|---|---|---|---|
| Video upload and validation | `http.test.ts` (type by MIME or extension, size, declared length) | `upload.test.ts`: real WebM stored with its SHA-256, MP4/M4V/MOV/WebM, sorting, all rejections, route errors | `upload.spec.ts`: browser-side checks before anything is sent |
| Video frame extraction | `frames.test.ts`: candidate times, near-duplicate rule, even spread, luma fingerprint | `upload.test.ts`: frame count, JPEG completeness, timestamps | `upload.spec.ts`: walkthrough, 40 ms clip, static camera, undecodable file, audio only |
| AI response validation | `validate.test.ts`: schemas, code fences, frame indexes, clamping | `analysis.test.ts`: every invalid shape fails the whole result, nothing partial is stored | |
| Defect creation | `coordinator.test.ts` (priority, trade, contractor) | `analysis.test.ts`: tasks, suggestions, journal events per finding | `upload.spec.ts` |
| Evidence attachment | | `analysis.test.ts`: evidence frame and timestamp come from the frame the model named; evidence event carries the frame hash | `upload.spec.ts`: evidence images load |
| Confidence scores | `coordinator.test.ts` (low-confidence priority) | `analysis.test.ts`: below, at, and above the threshold; threshold from Settings; out-of-range values rejected | |
| Punch-list generation | `csv.test.ts` | `coordination.test.ts`: order, filters, dismissed work, CSV formula injection, read-only coordinator plan | `pages.spec.ts` |
| Contractor assignment | `coordinator.test.ts` | `coordination.test.ts`: approve with or without contractor, unknown contractor, suggestions, unassign, reminder drafts | `repair-flow.spec.ts` |
| Repair status transitions | `status.test.ts` | `coordination.test.ts`: allowed path, illegal moves, reasons, safety acknowledgment, closed tasks | |
| Follow-up video processing | | `verification.test.ts`: video and frames stored, BEFORE and AFTER labels sent | `repair-flow.spec.ts`: follow-up WebM through the UI |
| Before-and-after verification | `verification.test.ts`, `demo-verification.test.ts` | `verification.test.ts`: each outcome and reason, clamped indexes, compliance language | `repair-flow.spec.ts` |
| Human review workflow | `status.test.ts` | `verification.test.ts`: reason required, decisions appended, only latest decidable, safety acknowledgment | `repair-flow.spec.ts`: decision panel with a written reason |
| Audit journal creation | `journal.test.ts`, `integrity.test.ts` | `journal-report.test.ts`: every step journaled and linked, chain verified by the app and by `verify-journal.mjs`, edits rejected, reload after restart | `repair-flow.spec.ts`: "Journal verified" |
| PDF report generation | `pdf.test.ts` | `journal-report.test.ts`: valid PDF, every section, embedded evidence images, hash journaled, placeholder for a broken image, route headers | `repair-flow.spec.ts`: download is a PDF |
| Error handling and API security | `http.test.ts` | `api-security.test.ts`: generic 500s, 400 issues, malformed JSON, 415, cross-site writes refused on every endpoint, keys never returned, media traversal, byte ranges | `upload.spec.ts`: cross-site upload from another origin; `pages.spec.ts`: security headers |

## Edge cases

| Edge case | Where it is tested | Behavior |
|---|---|---|
| Invalid video formats | `upload.test.ts`, `http.test.ts`, `upload.spec.ts` | The server refuses text, PNG, AVI, and MKV files with 400 and stores nothing. The browser refuses unsupported types before upload (tested with a text file) |
| Empty uploads | `upload.test.ts`, `upload.spec.ts` | 0-byte video, no frames, or images source with no images: 400 |
| Large video files | `upload.test.ts`, `http.test.ts`, `upload.spec.ts` | Over `maxUploadMb`: 413. A declared `Content-Length` over the limit is refused before the body is read |
| AI provider failures | `analysis.test.ts`, `gemini.test.ts`, `verification.test.ts` | 429 and 5xx retried once; 4xx not retried; dropped connections retried; no answer times out after `AI_TIMEOUT_SEC`. The inspection is marked failed with a plain message, the video is kept, and nothing partial is stored. A failed verification restores the task status |
| Missing credentials | `analysis.test.ts`, `verification.test.ts` | 503 naming the missing key and Demo mode, before anything changes |
| Unreadable frames | `upload.test.ts`, `analysis.test.ts`, `upload.spec.ts` | Non-JPEG or truncated frames refused at upload. A missing or corrupted stored frame fails the analysis with a message that names the frame and no server path, and nothing is sent to the provider. Undecodable video is reported in the browser |
| Duplicate defects | `findings.test.ts`, `analysis.test.ts` | Repeats in one response become one task (the most confident copy). Re-analysis does not duplicate a task that is already live |
| Missing verification evidence | `verification.test.ts` | No images, video without frames, invalid video, unsubmitted task, sample evidence on a real task: refused. If the original evidence file is gone, the comparison runs on the follow-up alone and says so |
| Conflicting repair results | `verification.test.ts` (unit and integration) | "Verified" with remaining damage or a new issue, and "not fixed" with only resolved observations, go to human review. Two uploads at once for one task: the second gets 409 |

## Defects these tests found, and the fixes

These were real problems in the code before this test suite. Each fix has a test that fails without it.

1. **Any website could change data in a running instance.** PhantomInspect has no login, so a page the inspector visited could post forms to `localhost:3000`. State-changing requests from another site now get 403. The Playwright test that posts from a second origin creates an inspection when the check is removed, and is refused with it.
2. **Malformed JSON bodies caused 500 errors.** They now return 400, and requests without a JSON content type return 415.
3. **Model names that are paths were accepted by Settings.** The Gemini SDK refuses `..` segments only when an analysis runs, so the inspection then fails. A name like `a//b` gets through and produces a malformed request URL. Such names are now rejected when the setting is saved.
4. **Gemini requests had no timeout or retry.** A provider that never answered left the inspection in "analyzing". Requests to both providers now time out after `AI_TIMEOUT_SEC` (default 180 s), and rate limits, 5xx responses, and dropped connections are retried once.
5. **An "analyzing" status left by a stopped server blocked the inspection.** Every retry got 409. Running jobs are now tracked in memory, so an interrupted run can start again, and the interruption is journaled.
6. **Missing credentials started an analysis and then failed it.** This is now a 503 before anything changes.
7. **Two verifications for one task could run at once.** That produced two results for the same attempt. The second now gets 409, and the task status is checked again when the comparison starts.
8. **Duplicate findings created duplicate tasks,** and re-analysis duplicated tasks that were already approved.
9. **Self-contradicting provider results were accepted.** A "verified" result that listed remaining damage became Visually verified. It now goes to human review.
10. **A missing stored frame leaked the server path** in the `ENOENT` error message shown to the user and saved in the journal.
11. **Truncated JPEG frames were accepted.** Frames must now end with the JPEG end marker.
12. **Very large uploads were read fully into memory before the size check.** The declared length is now checked first.
13. **Clips shorter than 50 ms got a negative frame timestamp,** which the server then rejected. Candidate times are now kept inside the video.
14. **A corrupt `db.json` failed with a raw JSON parse error.** The file was already left untouched. The message now says what is wrong and that the file was not replaced.
15. **`next build` needed network access to Google Fonts,** so offline and sandboxed builds failed. The fonts are now self-hosted.

The final pre-submission audit found and fixed more; see the list in the README's audit notes and `qa/reports/2026-12-02-final-audit.md`.

The QA pass in `qa/reports/2026-12-01-qa-pass.md` found nine more defects (QA-1 to QA-9). They are fixed and covered by smoke checks.

## Kiro hooks that run tests

| Hook | Trigger | What runs |
|---|---|---|
| `test-on-save.json` | PostFileSave (IDE, CLI) | `scripts/test-related.mjs`: the unit and integration tests whose import graph includes the saved file, and the hook-script tests for hook scripts |
| `validate-on-stop.json` | Stop (Web, IDE, CLI) | Prettier, TypeScript, and the related tests for all uncommitted changes. On failure the agent keeps working |
| `validate-after-task.json` | PostTaskExec (IDE, CLI) | Every check, including all unit and integration tests |

UI files that no Node test imports are listed by `test-related.mjs` as covered only by the browser suite. The browser suite needs a production build, so no hook runs it on every save.

## Known limits

- **Real providers.** No test calls Gemini or an OpenAI model. The fake server checks both request and response formats as the providers document them, but not how well a model finds defects. AI quality still needs the manual checks on real clips listed in `.kiro/steering/testing-quality.md`.
- **Browsers.** Only Chromium is tested. Safari-only HEVC MOV decoding, Firefox, and real phones are not.
- **Coverage.** The report covers compiled JavaScript: 91% of lines, 86% of branches, and 90% of functions across the files the Node tests load (CI run on this branch). The browser half of `src/lib/frames.ts` is covered only by the Playwright suite.
- **Still to do.** Load and performance tests, and browsers other than Chromium.
- **Cross-site check.** It assumes requests reach the app with their original `Host` header (or `X-Forwarded-Host` from a proxy).
