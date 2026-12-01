# PhantomInspect — Implementation Tasks

Each phase ends with a working demo. Requirement IDs refer to `requirements.md`.

## Phase 1 — Foundation (this commit)
- [x] 1.1 Next.js 16 + TypeScript strict + Tailwind v4 project setup, security headers, `.env.example`
- [x] 1.2 Domain types, zod schemas, defect status state machine (R4.2)
- [x] 1.3 JSON-file store with atomic serialized writes and sample seed data
- [x] 1.4 AI provider interface, demo provider, Gemini provider (R2, R6, R8.3)
- [x] 1.5 Services and API routes for all endpoints in design §5
- [x] 1.6 App shell, design system primitives, responsive navigation
- [x] 1.7 Pages for all eight modules wired to real data
- [x] 1.8 GitHub Actions CI: install, typecheck, build

## Phase 2 — Inspection and evidence polish
- [ ] 2.1 Capture evidence thumbnails from the video at each defect timestamp (client canvas) and store them
- [ ] 2.2 Timeline strip under the player with defect markers
- [ ] 2.3 Upload progress bar and analysis progress states
- [ ] 2.4 Test Gemini prompts against 3 real walkthrough clips and tune the prompt and threshold

## Phase 3 — Coordination and verification polish
- [ ] 3.1 Contractor detail view with overdue highlighting and simple performance stats
- [ ] 3.2 Side-by-side before/after evidence on the verification screen
- [ ] 3.3 Printable punch list / PDF-friendly view

## Phase 4 — Quality and submission
- [ ] 4.1 Vitest unit tests: state machine, schemas, demo provider, CSV, dashboard aggregation
- [ ] 4.2 Service-level end-to-end test against a temp `DATA_DIR`
- [ ] 4.3 Accessibility pass (focus order, labels, contrast)
- [ ] 4.4 README demo script, screenshots, architecture diagram, demo video
- [ ] 4.5 Deploy target decision (local `next start` vs. VM) and final submission by Dec 4, 2:00 PM PT
