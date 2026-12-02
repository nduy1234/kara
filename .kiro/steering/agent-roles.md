---
inclusion: auto
name: agent-roles
description: Responsibilities, file ownership, and hand-offs of the four PhantomInspect Kiro agents (phantom-inspection, repair-coordination, verification, quality-assurance). Use when delegating work to an agent or deciding which agent owns a change.
---

# Agent Roles

PhantomInspect has four Kiro custom agents in `.kiro/agents/`. Each owns one part of the product, writes only its own files, and hands everything else off. The main session (the person, or Kiro's default agent working with them) coordinates the agents, edits shared contracts, and commits.

Invoke an agent by name, for example "Use the verification agent to review the safety-critical approval flow". On Kiro Web, custom agents run only as sub-agents.

## Responsibilities

| Agent | Responsible for | Writes (owned files) | Never |
|---|---|---|---|
| `phantom-inspection` | Analyzing video evidence and generating structured defect findings | `src/lib/frames.ts`, `src/lib/ai/inspection-prompt.ts`, `src/lib/ai/demo-inspection.ts`, `src/lib/services/inspections.ts`, `src/components/inspections/**`, `src/components/defects/defect-evidence.tsx`, `src/app/inspections/**`, inspection API routes except reports, `src/lib/domain/findings.ts` (duplicate findings), `tests/unit/{demo-inspection,frames,findings}.test.ts` | Prioritize or assign work, judge repairs, write app data |
| `repair-coordination` | Prioritizing defects, generating punch lists, and recommending repair assignments | `src/lib/domain/coordinator.ts`, `src/lib/domain/status.ts`, `src/lib/services/{defects,coordinator,contractors}.ts`, `src/components/{tasks,coordinator,punch-list,contractors}/**`, `src/components/defects/filter-bar.tsx`, `src/app/{coordinator,punch-list,contractors,defects}/**`, coordinator, contractor, punch-list, and task API routes, `tests/unit/{coordinator,status}.test.ts` | Apply suggestions, assign contractors, or send messages on anyone's behalf; judge repairs |
| `verification` | Comparing original and follow-up evidence and reporting visual verification outcomes | `src/lib/domain/verification.ts`, `src/lib/ai/verification-prompt.ts`, `src/lib/ai/demo-verification.ts`, `src/lib/services/verifications.ts`, `src/components/verification/**`, `src/components/defects/verify-form.tsx`, `src/app/verification/**`, verification API routes, `tests/unit/{verification,demo-verification}.test.ts` | Claim code compliance or safety; record human decisions; verify safety-critical work without a person |
| `quality-assurance` | Checking application behavior, testing important workflows, and identifying defects | `qa/**`, `tests/integration/**`, `tests/e2e/**`, `tests/fixtures/**`, `playwright.config.ts`, `scripts/smoke.mjs`, `scripts/screenshots.mjs`, `tests/unit/{journal,integrity,csv,validate,pdf,http}.test.ts` | Fix application code (it reports defects to the owning agent instead) |

The exact write permissions are in each agent's `permissions.rules`. `node scripts/check-kiro-config.mjs` fails if any file is writable by more than one agent.

## Shared contracts (no agent owner)

These files are used by several agents. Agents may read them but not edit them. An agent that needs a change describes it in its hand-off, and the main session makes it:

- `src/lib/domain/types.ts`, `src/lib/domain/schemas.ts`, `src/lib/domain/journal.ts`
- `src/lib/store/**` (JSON store, append-only guard, hash chain, migrations, seed data)
- `src/lib/ai/provider.ts`, `gemini.ts`, `openai.ts`, `validate.ts`, `json.ts`, `demo.ts`
- `src/lib/services/{audit,journal,record,reports,projects,dashboard,settings}.ts`, `src/lib/reports/**`
- `src/components/{ui,layout,phantom,journal,audit,settings}/**`, app shell pages, journal, report, media, project, dashboard, and settings routes
- `src/lib/http.ts`, `src/lib/files.ts`, `src/lib/jobs.ts`, `src/lib/env.ts`, `src/lib/a11y.ts`, `src/lib/ai/models.ts`
- The guided demo and dashboard: `src/lib/services/demo.ts`, `src/app/demo/**`, `src/app/api/demo/**`, `src/components/{demo,dashboard}/**`
- `next.config.ts` (security headers and CSP), `eslint.config.mjs`, `playwright.config.ts` is QA-owned
- `tests/unit/helpers.ts`, `tests/support/**`, `tests/hooks/**`, `scripts/hooks/**`, `scripts/check-*.mjs`, `scripts/run-tests.mjs`, `scripts/test-related.mjs`, `tsconfig.test.json`
- `.kiro/**`, `package.json`, `package-lock.json`, `.github/**`, `README.md`, `docs/**`, `LICENSE`

## Rules for every agent

- Read the spec for your area before changing it, and keep `_Requirements: X.Y_` references in `tasks.md` accurate.
- Never write `.data/` (the database, uploads, and journal). Change data only through the running app, and only when the person asks. Never read or write `.env` files.
- Do not commit, push, install packages, or call mutating API endpoints. The main session does that.
- Before reporting, run the checks for your files: `npm run typecheck`, `npm run test:related -- <changed files>`, `npm run format:check`. If a check cannot run (for example, dependencies are not installed), say so in the report instead of claiming it passed.
- Label Demo mode output as simulated. Never present your own reasoning about an image as the app's AI result.

## Hand-off report

Every agent ends with this report so the main session can act on it:

```
## Summary        one or two sentences
## Changes        files changed and why (or "none")
## Checks         each command run and its result; checks not run and why
## Findings       structured output for the task (findings, plan, verdict, or defects)
## Hand-offs      "<agent or main session>: what they need to do and why"
## Open questions anything that needs a person's decision
```

## Typical flow

1. `phantom-inspection` turns walkthrough frames into findings, or improves the inspection pipeline.
2. `repair-coordination` prioritizes the findings, builds the punch list, and recommends contractors. The inspector approves in the app.
3. `verification` compares follow-up evidence with the original and reports one of three outcomes. Safety-critical repairs go to a person.
4. `quality-assurance` exercises the workflow end to end, writes a report in `qa/reports/`, and hands each defect to the owning agent.
