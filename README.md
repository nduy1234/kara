# PhantomInspect

**From Construction Video to Verified Repairs.**

PhantomInspect turns a construction walkthrough video into an evidence-backed punch list, then uses a follow-up video to verify each repair. Every finding carries an evidence frame and the video timestamp where the defect is visible, and every decision is written to an append-only audit journal.

## Modules

| Module | Route | What it does |
|--------|-------|--------------|
| Executive Dashboard | `/` | Open risk by severity, repair progress, contractor workload, latest activity |
| AI Video Inspection | `/inspections` | Upload a walkthrough, extract frames, run multimodal AI, review findings against the video |
| Defects & Evidence | `/defects` | Filterable gallery of findings with evidence frames, category, and confidence |
| Punch List | `/punch-list` | Sortable repair tasks above the confidence threshold, CSV export |
| Contractors | `/contractors` | Contractor directory, assignments, overdue items |
| Repair Verification | `/verification` | Before/after comparison of the evidence frame and follow-up footage |
| Project Records | `/projects` | Final status, outstanding issues, and PDF reports per project |
| Inspection Journal | `/audit` | Hash-chained, append-only timeline with project, defect, contractor, status, type, and date filters |
| Settings & AI | `/settings` | AI provider, models, confidence threshold, inspection focus |

## Quick start

Requires Node.js 20.9 or later.

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY or OPENAI_API_KEY
npm run dev
```

Open http://localhost:3000. Sample data with illustrated, clearly labeled sample images loads on first run.

## Guided demo: Project Riverside

Open **/demo** (or **Guided demo** in the sidebar). No API keys or account are needed. Seven steps take a sample room with three defects through the whole workflow:

1. Load a sample walkthrough. 2. Show three findings: a wall crack, water damage, and exposed wiring. 3. Generate repair tasks. 4. Simulate the contractor repairs. 5. Load a sample follow-up walkthrough. 6. Compare original and follow-up evidence. 7. Final result: wall crack and water damage **Visually verified**, exposed wiring **Unresolved**, "2 of 3 defects visually verified. One issue still requires attention."

Click through step by step, or use **Run all remaining steps**. **Reset demo** restores the starting point. Earlier runs are archived in the append-only journal, not deleted. Every image is a labeled sample illustration and every result is scripted and labeled simulated. The steps use the real task, verification, and journal code; only the AI answers are fixed.

## How the inspection engine works

1. **Upload.** The browser validates the file (MP4 or M4V, MOV, or WebM; the size limit from Settings; up to 30 minutes) and shows a preview with playback controls.
2. **Extract frames.** The browser decodes the video locally and extracts up to 24 representative JPEG frames with timestamps, skipping near-duplicates where the camera stood still.
3. **Upload video and frames.** The server checks each frame's JPEG signature, size, and timestamp, then stores the video and frames.
4. **Analyze.** The server sends the frames to the configured multimodal provider. The model must return strict JSON, and each finding names the frame where the defect is clearest.
5. **Structure.** Each finding becomes a defect with an ID, project and inspection IDs, category, description, severity, confidence, video timestamp, evidence image (that frame), suggested corrective action, repair status, and detection date.

Supported categories: wall cracks, water damage and moisture stains, exposed electrical wiring, missing materials, installation problems, damaged surfaces, and incomplete finishing.

**MOV files:** frame extraction needs a browser that can decode the file. H.264 MOV works in current Chrome, Edge, Firefox, and Safari. HEVC (H.265) MOV from iPhones usually decodes only in Safari. If extraction fails, PhantomInspect says so and suggests exporting as H.264 MP4 or using Safari.

### AI providers

| Provider | Configure | Notes |
|----------|-----------|-------|
| Google Gemini | `GEMINI_API_KEY`, `GEMINI_MODEL` | Frames sent as inline images |
| OpenAI-compatible | `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | Any Chat Completions endpoint with image input (OpenAI, OpenRouter, vLLM, Ollama) |
| Demo mode | No keys | Attaches seeded sample findings to your real frames. Labeled as simulated everywhere and never presented as AI analysis |

Settings → AI provider selects one explicitly, or `Auto` (Gemini, then OpenAI-compatible, then Demo mode). All provider calls run on the server. Keys stay in environment variables and are never returned by the API or sent to the browser.

## Demo flow

1. **Inspections:** drop a short walkthrough clip, watch the frames being extracted, then click *Upload and inspect*.
2. Click a finding, a timeline marker, or a frame to jump to the evidence.
3. **Defect details:** assign a contractor and due date. The item moves to *Assigned*.
4. Mark it *In progress*, then *Contractor reports fixed*.
5. **Verification:** upload a follow-up clip. Its frames are compared with the original evidence frame. A *verified* verdict above the threshold closes the item; *not fixed* sends it back.
6. **Audit journal:** the full chain from upload to verified repair.

## Inspection record and reports

- Every step (uploads, processing, detections, original evidence, AI recommendations, approvals, assignments, contractor updates, follow-ups, verification results, unresolved defects, final status, reports) is written to an append-only journal.
- Events are hash-chained with SHA-256. The store rejects any change to past events, verification results, decisions, notes, or original evidence. Human decisions are added next to the original verification result, never written over it.
- Download a PDF report from a project record or inspection page. Each report's SHA-256 is recorded in the journal.
- Check a saved database independently: `node scripts/verify-journal.mjs .data/db.json`. Add `--head <hash>` with a head hash you recorded earlier (from the journal page or a PDF report) to also detect removal of the newest events.

## Architecture

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · zod

```
src/
  app/            Pages (Server Components) and API routes (app/api/*)
  components/     UI primitives, layout, Phantom assistant, feature components
  lib/domain/     Types, zod schemas, defect status state machine (pure)
  lib/frames.ts   Browser frame extraction
  lib/services/   Use cases. Every mutation records an audit event
  lib/store/      JSON-file repository (.data/db.json): atomic writes, migrations, hash chain, append-only guard
  lib/reports/    PDF report renderer (pdf-lib)
  lib/ai/         AIProvider interface; Gemini, OpenAI-compatible, and Demo implementations; prompts
```

Kiro specs (requirements with EARS acceptance criteria, design, and tasks) live in [`.kiro/specs/`](.kiro/specs/), one folder per feature. Steering documents for product, architecture, design system, AI, security, testing, and agent roles live in [`.kiro/steering/`](.kiro/steering/).

## Kiro agents, hooks, and MCP

Four custom agents split the work: **phantom-inspection** (video evidence to structured findings), **repair-coordination** (priorities, punch lists, assignment recommendations), **verification** (before/after comparison and outcomes), and **quality-assurance** (workflow testing and defect reports). Each can write only its own files. Hooks guard secrets and app data, format edited files, and validate changes before the agent finishes. The QA agent has a pinned Playwright MCP server.

[`docs/kiro-workflow.md`](docs/kiro-workflow.md) explains each part and says which Kiro capabilities were actually used, which are configured but were not exercised in the build environment, and why.

## Development checks

```bash
npm test                           # unit, integration, and hook-script tests (node:test)
npm run build && npm run test:e2e  # Playwright browser tests (first time: npx playwright install chromium)
npm run check                      # Prettier, TypeScript, all Node tests, spec traceability, Kiro config
```

Integration tests run the real services against a throwaway data directory and a local fake AI server, so they need no keys or network. CI also runs the production build, the API smoke test, journal tamper checks, and a Playwright walkthrough that checks the PDF report. See [`docs/testing-strategy.md`](docs/testing-strategy.md) for what each layer covers, the edge cases, and the defects the tests found.

## Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `GEMINI_API_KEY` | _(empty)_ | Enables Gemini. Server-side only |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Default Gemini model (editable in Settings) |
| `OPENAI_API_KEY` | _(empty)_ | Enables the OpenAI-compatible provider. Server-side only |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Endpoint: https, or http://localhost for local servers |
| `OPENAI_MODEL` | `gpt-4o-mini` | Default vision model (editable in Settings) |
| `AI_TIMEOUT_SEC` | `180` | Seconds to wait for one provider request (5–900). Rate limits, 5xx errors, and dropped connections are retried once |
| `DATA_DIR` | `.data` | `db.json`, videos, and frames (gitignored) |

## Limitations

- No authentication. All actions are attributed to "Lead Inspector". State-changing requests from other websites are refused (same-origin check), but anyone who can reach the server can use it. Behind a reverse proxy, pass the original `Host` or `X-Forwarded-Host` header.
- Local file storage. Run with `npm run build && npm start` on a machine with a persistent disk. Serverless hosts with ephemeral file systems will lose uploads.
- The AI analyzes sampled frames, not every moment of the video. Defects visible only between frames can be missed, so walk slowly and pause on problem areas.
- AI findings are assistive. An inspector should review every item before it goes to a contractor.
- Check your AI provider's data-use terms before sending client footage.

## License

[MIT](LICENSE)
