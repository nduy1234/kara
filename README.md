# PhantomInspect

**From Construction Video to Verified Repairs.**

PhantomInspect is an autonomous AI construction inspection and repair verification platform. It transforms ordinary construction walkthrough videos into evidence-backed punch lists, coordinates repair workflows, and visually verifies completed fixes.

Built for the Kiroween 2026 hackathon with [Kiro](https://kiro.dev). MIT licensed.

![Dashboard: the five-stage workflow with live counts](docs/screenshots/dashboard.jpg)

| | |
|---|---|
| **Public app URL** | **https://phantominspect.onrender.com**: Demo mode on Render's free plan, so no keys or account are needed. After 15 minutes without visitors it sleeps, and the next visit takes about a minute. Data resets to the sample project when it restarts. |
| **Demo video** | [PhantomInspect-demo.mp4](https://github.com/nduy1234/kara/releases/download/demo-video-v1/PhantomInspect-demo.mp4) (2:40, 1080p, narrated, 42 MB) from the [demo-video-v1 release](https://github.com/nduy1234/kara/releases/tag/demo-video-v1). It was recorded from the running app in Demo mode, so the AI results shown are simulated and labeled that way. How it is built: [demo-video/README.md](demo-video/README.md). |
| **Try it without keys** | Open the guided demo at https://phantominspect.onrender.com/demo, or run it locally: `npm install && npm run build && npm start`, then open http://localhost:3000/demo |

## Product overview

A site inspector walks a unit with a phone. PhantomInspect turns that video into a punch list and follows each item until a follow-up video shows it fixed.

1. **Upload video.** The browser extracts up to 24 representative frames locally. Only JPEG frames go to the server, never the full video to the AI.
2. **Detect defects.** A multimodal model finds visible defects in seven categories: wall cracks, water damage, exposed wiring, missing materials, installation issues, damaged surfaces, and incomplete finishing. Each finding links to the frame and timestamp where it is clearest, with severity and confidence.
3. **Generate the punch list.** Each finding becomes a repair task with priority, trade, suggested contractor, and due date. Low-confidence findings go to human review instead of being hidden.
4. **Coordinate repairs.** The coordinator ranks the next action for every task and flags overdue work. It only recommends: the inspector approves every assignment, and PhantomInspect never sends messages.
5. **Verify fixes.** A follow-up video or photos are compared with the original evidence. Each result is **Visually verified**, **Unresolved**, or **Human review required**. Safety-critical repairs always need a person's acknowledged sign-off.

Every step is written to a hash-chained, append-only **inspection journal**. Project and inspection reports can be downloaded as PDFs.

**What it does not claim.** Verification is a visual comparison. It does not certify building-code compliance, structural or electrical safety, or inspection approval, and the app says so next to every result.

**Phantom**, the ghost assistant, names the single most urgent next step, such as "Follow up with SealRight Firestop, 2 days overdue", and links straight to it. It never acts on its own.

## Screenshots

| | |
|---|---|
| ![Guided demo final result](docs/screenshots/guided-demo.jpg) Guided demo: 2 of 3 defects verified | ![Frames extracted in the browser](docs/screenshots/frame-extraction.jpg) Frames extracted in the browser |
| ![Inspection workspace with findings on the video timeline](docs/screenshots/inspection-workspace.jpg) Findings on the video timeline | ![Defect detail with evidence frame](docs/screenshots/defect-evidence.jpg) Evidence frame and repair task |
| ![Punch list](docs/screenshots/punch-list.jpg) Punch list | ![Repair coordinator](docs/screenshots/coordinator.jpg) Repair coordinator |
| ![Before and after verification](docs/screenshots/verification.jpg) Before/after verification | ![Highlight changes heatmap](docs/screenshots/verification-changes.jpg) Highlight-changes view |
| ![Inspection journal](docs/screenshots/journal.jpg) Hash-chained inspection journal | ![PDF report first page](docs/screenshots/pdf-report.jpg) PDF report |

![Mobile dashboard](docs/screenshots/mobile-dashboard.jpg)

These are captured by the CI browser walkthrough (`scripts/screenshots.mjs`) from a production build, except the guided demo, which was captured locally the same way. Every CI run uploads the full set, 40+ screens at desktop, tablet, and mobile sizes, as the `screenshots` artifact.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    U[Upload form] -->|decode video, extract ≤24 JPEG frames| F[frames.ts]
    V[Verification form] -->|follow-up video or photos → ≤8 frames| F
    UI[Pages: dashboard, punch list, coordinator, verification, journal]
    P[Phantom assistant]
  end
  subgraph "Next.js server (App Router, Node runtime)"
    API[API routes<br/>zod validation, same-origin check, UUID ids]
    S[Services<br/>inspections · defects · coordinator · verifications · reports · demo]
    D[Domain rules, pure<br/>status machine · priorities · decideOutcome · duplicates · journal hashing]
    AI[AIProvider<br/>Gemini · OpenAI-compatible · Demo]
    ST[(JSON store<br/>DATA_DIR/db.json + uploads<br/>append-only guard, SHA-256 chain)]
    PDF[PDF reports<br/>pdf-lib]
  end
  F -->|multipart: video + frames| API
  UI --> API
  P --> API
  API --> S --> D
  S --> AI
  S --> ST
  S --> PDF
  AI -->|frames only, server-side keys| EXT[(Gemini API or<br/>OpenAI-compatible endpoint)]
```

| Layer | Path | Notes |
|---|---|---|
| Pages and API | `src/app/` | Server Components; `app/api/*` route handlers wrapped in `route()` for errors and the same-origin check |
| UI | `src/components/` | Tailwind CSS v4, dark theme, accessible tabs, Phantom dock |
| Domain | `src/lib/domain/` | Pure, unit-tested rules |
| Services | `src/lib/services/` | Use cases; every mutation writes a journal event in the same transaction |
| AI | `src/lib/ai/` | Provider interface, prompts, schema validation, Demo rules |
| Store | `src/lib/store/` | Atomic JSON writes, migrations, hash chain, append-only guard |

Stack: Next.js 16 · React 19 · TypeScript (strict) · Tailwind CSS v4 · zod · pdf-lib · `@google/genai`. Node.js 20.9 or later.

## Installation

```bash
git clone https://github.com/nduy1234/kara.git
cd kara
npm install
cp .env.example .env.local   # optional; leave keys empty for Demo mode
npm run build
npm start                    # http://localhost:3000
```

For development, use `npm run dev` instead of build and start. Data (database, videos, frames) is stored in `.data/`, which is ignored by Git. Set `DATA_DIR` to store it elsewhere.

### Configuration (`.env.local`)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | empty | Enables Google Gemini. Server-side only |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model (editable in Settings). `gemini-2.5-flash` was shut down by Google on 1 Dec 2026; retired names are mapped to the current default automatically |
| `OPENAI_API_KEY` | empty | Enables the OpenAI-compatible provider. Server-side only |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Any Chat Completions endpoint with image input; https, or http://localhost |
| `OPENAI_MODEL` | `gpt-4o-mini` | Vision model (editable in Settings). OpenAI retires `gpt-4o-mini` from its API on 14 Jan 2027 and recommends `gpt-6-luna`; reasoning models that reject `temperature` are handled automatically |
| `AI_TIMEOUT_SEC` | `180` | Seconds per provider request (5–900). Rate limits, 5xx errors, and dropped connections are retried once |
| `DATA_DIR` | `.data` | Where `db.json`, videos, and frames are stored |
| `MAX_UPLOAD_MB` | `100` | Default video upload limit for a new database (also editable in Settings) |
| `HOSTED_DEMO` | `false` | Set `true` on a public instance without a persistent disk; the sidebar then says data resets on restart |

`.env.example` lists these names with empty keys. `.env` and `.env.*` (except `.env.example`) are ignored by Git.

## Deployment

**Live demo: https://phantominspect.onrender.com**, deployed with the button below. The [Live deploy check](.github/workflows/deploy-check.yml) workflow checks it from GitHub's servers every day and on demand. The check is read-only:

- every page;
- the security headers;
- that no API keys are exposed;
- the main pages in Chromium at desktop and phone width, failing on any page error, console error, or CSP violation.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/nduy1234/kara)

To deploy your own copy:

The button reads [`render.yaml`](render.yaml) and creates one free web service from the [`Dockerfile`](Dockerfile):

1. Click the button and sign in to Render (a GitHub login works).
2. Leave `GEMINI_API_KEY` and `OPENAI_API_KEY` empty for Demo mode, or paste a key for real AI analysis. Keys are stored by Render, never in the repository.
3. Click **Deploy Blueprint**. The first build takes a few minutes. The app is then at `https://<service-name>.onrender.com`, and every push to `main` redeploys it.

What the free plan means:

- **Sleep.** The service sleeps after 15 minutes without visitors, and the first visit after that waits about a minute.
- **Data resets.** The disk is not persistent, so data returns to the seeded sample project and the guided demo whenever the instance restarts. The sidebar says so (`HOSTED_DEMO=true`).
- **Upload limit.** Uploads are capped at 50 MB (`MAX_UPLOAD_MB`) to fit in 512 MB of memory.
- **Keeping data.** For persistent data, use a paid instance with a disk mounted at `/data`.

**Verified in CI.** Every CI run builds this image and runs it with the free plan's limits: 512 MB of memory and 0.1 CPU. Against that container it runs the deploy check (every page, security headers, no keys exposed), the full API smoke test, and a 45 MB upload. It then checks that the container is still running, was not killed for memory, and kept a valid journal.

**Other hosts.** Any Docker host works:

```bash
docker build -t phantominspect .
docker run -p 3000:3000 -v phantominspect-data:/data phantominspect
```

Run a single instance: the JSON store and the job registry live in one process.

**Check a deployment.** This runs read-only checks against a running instance:

```bash
BASE_URL=https://<your-app>.onrender.com node scripts/deploy-check.mjs
```

## Two modes

### Real AI mode

Set `GEMINI_API_KEY` or `OPENAI_API_KEY` and restart. In **Settings → AI provider**, choose `Auto` (Gemini first, then OpenAI-compatible), or pick one explicitly.

- Extracted frames are sent from the server to the provider, never the full video and never from the browser. Keys stay in environment variables and are never returned by the API.
- The model must return strict JSON. A result with an invalid field or a frame index that was not sent is rejected whole. The inspection shows the error and can be retried, and nothing partial is stored.
- If the selected provider has no key, analysis and verification are refused up front with a message naming the missing key.
- Timeouts (`AI_TIMEOUT_SEC`), one retry for rate limits, 5xx errors, and dropped connections, and API keys removed from provider error text apply to both providers.
- **Not verified against live APIs here.** This repository's tests exercise both providers end to end against a local server that speaks the Gemini and OpenAI protocols, but no test or CI run calls the real services (no keys are available to CI). Try one real inspection with your key before relying on it.
- Check your provider's data-use terms before sending client footage.

### Demonstration mode (no keys)

With no key configured, PhantomInspect runs in **Demo mode**. Everything works: real frame extraction, tasks, coordination, verification rules, journal, and PDFs. Findings and verdicts are simulated.

- **Demo mode results** are seeded sample findings attached to your real frames by fixed rules. Demo mode does not look at image content.
- **Labeling.** Every simulated result is labeled "Demo mode (simulated)" in the UI, toasts, journal, and reports, and is never described as AI analysis.
- **Guided demo, Project Riverside** (`/demo`): seven steps take one sample room with three defects through the whole workflow:
  1. Sample walkthrough.
  2. Findings with evidence, timestamps, severity, and confidence.
  3. Repair tasks.
  4. Simulated repairs.
  5. Sample follow-up.
  6. Before/after comparison.
  7. Final result: wall crack and water damage **Visually verified**, exposed wiring **Unresolved**, "2 of 3 defects visually verified. One issue still requires attention."
- **Running the guided demo.** Go step by step, or use **Run all remaining steps**. **Reset demo** restores the start. Earlier runs are archived in the journal, not deleted. All images are labeled "Sample illustration".

## Testing

```bash
npm test                            # unit, integration, and hook-script tests (node:test)
npm run test:coverage               # unit + integration with a coverage report
npm run build && npx playwright install chromium && npm run test:e2e   # browser tests
npm run lint                        # ESLint (Next.js core-web-vitals, TypeScript, React Hooks, jsx-a11y)
npm run check                       # Prettier, ESLint, TypeScript, all Node tests, spec and Kiro config checks
```

Integration tests run the real services against a throwaway data directory and a local fake AI server that answers like the Gemini and OpenAI APIs, so they need no keys or network. The browser tests start their own production server with Demo AI. [`docs/testing-strategy.md`](docs/testing-strategy.md) explains what each layer covers, the edge cases, and the defects the tests found.

### Results

These are from the final pre-submission audit: GitHub Actions run [46821820470](https://github.com/nduy1234/kara/actions/runs/46821820470) on the audit pull request, the same checks run locally, and a clean clone set up with the steps above. GitHub Actions runs every check on every push.

| Check | Result |
|---|---|
| Dependency audit (`npm audit`, all and production dependencies) | 0 vulnerabilities |
| Production build (`next build`) | Passes, no warnings |
| TypeScript strict (`tsc --noEmit`) | Passes |
| ESLint (`npm run lint`) | 0 errors, 0 warnings |
| Prettier | Passes |
| Unit tests | 125 passed, 0 failed |
| Integration tests | 145 passed, 0 failed |
| Hook-script tests | 48 passed, 0 failed |
| Playwright end-to-end (Chromium at 1440, 820, and 360 px) | 31 passed, 6 skipped (desktop-only checks on the tablet and mobile projects), 0 failed |
| Accessibility (axe-core, WCAG 2.1 A and AA, every page) | 0 serious or critical violations |
| API smoke test | 148 checks passed |
| Live deployment, checked from GitHub Actions ([run 46847008110](https://github.com/nduy1234/kara/actions/runs/46847008110)) | All 12 pages 200 (median 296 ms, slowest 901 ms). Security headers present; no keys exposed; Demo mode. Chromium at 1440 and 390 px: no errors |
| Journal tamper detection (edit and truncation) | Both detected |
| Browser walkthrough | 0 console errors; 9-page PDF with 18 embedded images |
| Coverage (unit + integration) | 92.4% lines, 86.8% branches, 91.3% functions of the code the Node tests load |
| Clean setup (fresh clone, `.env.local` from `.env.example`, build, start) | All pages 200, Demo mode active, guided demo ends 2 of 3 verified, reset works, journal verifies |
| Spec traceability | 11 specs, 335 acceptance criteria, all covered by tasks |

### Security checks

- **Secrets in Git.** No `.env` files or keys are tracked. A scan of the full Git history for Google, OpenAI, and GitHub key formats and private keys found none, apart from the obvious fake keys in tests.
- **Dependency audit.** CI runs `npm audit` on production dependencies and fails on any high or critical advisory. The latest run found 0 vulnerabilities.
- **Uploads.** A video's first bytes must match its container (MP4/MOV box or WebM header), so a renamed file is refused.
- **Content-Security-Policy.** Scripts, styles, fonts, media, and connections are limited to the app's own origin; plugins, framing, and cross-origin form posts are blocked.
- **API input and same-origin checks.** Every route validates its input with zod and record IDs as UUIDs. State-changing requests from other sites are refused with 403. Malformed JSON gets 400 and a wrong content type gets 415.
- **Media.** Files are served only by server-generated names, so path traversal returns 404, with `nosniff` and security headers. CSV exports neutralize spreadsheet formulas.
- **Provider errors.** API keys are removed from provider error text before it is stored or shown.

## Kiro

The whole `.kiro/` directory is tracked:

- **Specs:** 11 specs in [`.kiro/specs/`](.kiro/specs/). Each has `requirements.md` with EARS acceptance criteria, `design.md`, and `tasks.md`. `npm run check:specs` verifies every task reference and that every criterion is covered.
- **Steering:** 7 documents in [`.kiro/steering/`](.kiro/steering/) for product, tech, security, design system, AI integration, testing, and agent roles.
- **Custom agents:** 4 in [`.kiro/agents/`](.kiro/agents/): phantom-inspection, repair-coordination, verification, and quality-assurance. Each may write only its own files.
- **Hooks:** 6 in [`.kiro/hooks/`](.kiro/hooks/). A guard blocks secrets and destructive commands, edited files are formatted, related tests run on save, and the hooks validate before the agent finishes and after each spec task.
- **MCP:** a pinned Playwright MCP server for the QA agent.

[`docs/kiro-workflow.md`](docs/kiro-workflow.md) states honestly which of these were used while building, which are configured but were not exercised in the build environment, and why.

## Limitations

- **No authentication.** All actions are attributed to "Lead Inspector". Cross-site writes are refused, but anyone who can reach the server can use it. Behind a reverse proxy, pass the original `Host` or `X-Forwarded-Host`.
- **Local file storage.** Hosts with ephemeral disks, such as most serverless platforms, will lose data.
- **Sampled frames.** The AI sees sampled frames, not every moment of the video, so walk slowly and pause on problem areas. AI findings need an inspector's review.
- **Browsers.** Only Chromium is tested automatically. HEVC MOV files from iPhones usually decode only in Safari.
- **Model quality.** No automated test calls a real model. AI quality was not measured on a labeled set of real site videos.

## Roadmap

1. **Hosted deployment** with a managed database and object storage in place of the local JSON store.
2. **Accounts and roles** for inspector, project manager, and contractor, with contractor-submitted follow-up evidence.
3. **An evaluation set** of labeled walkthroughs to measure detection and verification accuracy per provider and tune the confidence threshold.
4. **Floor-plan pinning**, so each defect is placed on the drawing, not only on the video timeline.
5. **Offline capture** on site with sync when back online.

## License

[MIT](LICENSE) © 2026 Day Nguyen
