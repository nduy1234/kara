# PhantomInspect

**From Construction Video to Verified Repairs.**

PhantomInspect turns a construction walkthrough video into an evidence-backed punch list, then uses a follow-up video to verify each repair. Every finding links to the exact moment in the video where the defect is visible, and every decision is written to an append-only audit journal.

## Modules

| Module | Route | What it does |
|--------|-------|--------------|
| Executive Dashboard | `/` | Open risk by severity, verification pass rate, contractor workload, latest activity |
| AI Video Inspection | `/inspections` | Upload a walkthrough, run multimodal AI, review findings against the video |
| Defects & Evidence | `/defects` | Filterable gallery of findings with confidence, category, and timestamped evidence |
| Punch List | `/punch-list` | Actionable list above the confidence threshold, CSV export |
| Contractors | `/contractors` | Contractor directory, assignments, overdue items |
| Repair Verification | `/verification` | Upload follow-up clips. AI returns verified / not fixed / inconclusive |
| History & Audit | `/audit` | Inspection history and the full event journal |
| Settings & AI | `/settings` | Provider mode, model, confidence threshold, inspection focus |

## Quick start

Requires Node.js 20.9 or later.

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY for real AI
npm run dev
```

Open http://localhost:3000. Sample data loads on first run.

Without `GEMINI_API_KEY`, the app uses a built-in **Demo AI** provider that returns realistic, repeatable findings so the full workflow can be shown offline. The active engine is shown in the sidebar and on the Settings page.

## Demo flow

1. **AI Video Inspection:** upload a short walkthrough clip and click *Upload and analyze*.
2. Click a timestamp next to a finding to jump to that frame. Dismiss false positives or adjust severity.
3. **Defect detail:** assign a contractor and due date. The item moves to *Assigned*.
4. Mark it *In progress*, then *Contractor reports fixed*.
5. **Repair Verification:** upload a follow-up clip. A *verified* verdict above the threshold closes the item. *Not fixed* sends it back to the contractor.
6. **History & Audit:** the journal shows the complete chain from upload to verified repair.

## Architecture

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · zod · Gemini (`@google/genai`)

```
src/
  app/            Pages (Server Components) and API routes (app/api/*)
  components/     UI primitives, layout, and feature components
  lib/domain/     Types, zod schemas, defect status state machine (pure)
  lib/services/   Use cases. Every mutation records an audit event
  lib/store/      JSON-file repository (.data/db.json) with atomic writes
  lib/ai/         AIProvider interface, Gemini and Demo implementations, prompts
```

Kiro specs (requirements with EARS acceptance criteria, design, and tasks) live in [`.kiro/specs/`](.kiro/specs/), one folder per feature. Steering documents for product, architecture, design system, AI, security, and testing live in [`.kiro/steering/`](.kiro/steering/).

## Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `GEMINI_API_KEY` | _(empty)_ | Enables Gemini analysis. Server-side only, never sent to the browser |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Default model. Can be changed in Settings |
| `DATA_DIR` | `.data` | Location of `db.json` and uploaded videos (gitignored) |

## Limitations

- No authentication. All actions are attributed to "Lead Inspector".
- Local file storage. Run with `npm run build && npm start` on a machine with a persistent disk. Serverless hosts with ephemeral file systems will lose uploads.
- AI findings are assistive. An inspector should review every item before it goes to a contractor.

## License

[MIT](LICENSE)
