# How PhantomInspect uses Kiro

This page lists the Kiro capabilities in this repository and says, for each one, whether it was actually used while building PhantomInspect, is configured but was not exercised, or is not used. Nothing here is simulated. Where a capability could not run in the build environment, the reason is stated.

The app was built in **Kiro Web** (browser, cloud sandbox). That environment matters for several entries below:

- The sandbox blocks the npm registry, so `node_modules` could not be installed there. Builds, type checks, the smoke test, browser checks, and Prettier against the locked version ran in **GitHub Actions** (`.github/workflows/ci.yml`), not in the sandbox.
- The repository is cloned into a subfolder of the Kiro Web workspace (`/projects/sandbox/kara`), not at the workspace root.
- Custom agents and hooks are loaded when a session starts. The ones added here were committed during the session that created them, so that session could not load them.

## Capability status

| Capability | In the repo | Status | Evidence |
|---|---|---|---|
| Specs | 11 specs in [`.kiro/specs/`](../.kiro/specs/), each with `requirements.md` (EARS criteria), `design.md`, `tasks.md` | **Used.** Written before each feature, followed during implementation, tasks ticked as completed | 328 acceptance criteria and 395 task references; `npm run check:specs` verifies every reference exists and every criterion is covered (CI) |
| Steering | 7 files in [`.kiro/steering/`](../.kiro/steering/): `product`, `tech`, `security-privacy` (always); `ai-integration`, `design-system`, `testing-quality` (fileMatch); `agent-roles` (auto) | **Used** as written project rules, read and followed during the build. Whether Kiro Web auto-included them from the repo subfolder was not verified | `npm run check:kiro` validates front matter and `#[[file:...]]` references (CI) |
| Custom agents | 4 agents in [`.kiro/agents/`](../.kiro/agents/), prompts in [`.kiro/agent-prompts/`](../.kiro/agent-prompts/) | **Configured, not run as Kiro agents.** Invoking `quality-assurance` as a sub-agent in the authoring session returned `Agent 'quality-assurance' not found in registry`. The QA prompt itself was exercised: a general-purpose sub-agent ran a QA pass following the committed prompt word for word | [`qa/reports/2026-12-01-qa-pass.md`](../qa/reports/2026-12-01-qa-pass.md); `npm run check:kiro` checks every agent and that no file is writable by two agents (CI) |
| Agent permissions | `permissions.rules` per agent (write ownership, allowed and denied shell commands, secrets) | **Configured.** Enforced by Kiro IDE and CLI per the docs. The Kiro docs do not say whether Kiro Web enforces an agent's `permissions`; Web approves sandbox actions unless "Approve for me" is on | Ownership overlap check in `scripts/check-kiro-config.mjs` |
| Hooks | 6 hooks in [`.kiro/hooks/`](../.kiro/hooks/), scripts in [`scripts/hooks/`](../scripts/hooks/) | **Configured, not triggered live.** They were added mid-session. The scripts were tested by feeding them the JSON Kiro sends on stdin | 48 tests in `tests/hooks/` (`npm run test:hooks`, CI) cover the guard rules, exit codes, `ask` decisions, and the validate and format hooks |
| MCP | Playwright MCP (`@playwright/mcp@0.0.86`, pinned) in the `quality-assurance` agent only | **Configured, not exercised.** The sandbox cannot download npm packages or run a browser. Browser coverage came from plain Playwright in CI (`scripts/screenshots.mjs`), which is not MCP | CI `screenshots` artifact |
| Sub-agents (built-in) | none (session feature) | **Used** in the authoring session: `introspect` to confirm agent, hook, and MCP formats against kiro.dev docs; `general-task-execution` to run the QA pass | This page; the QA report |
| Powers, knowledge bases, spec "Run all tasks", Autonomous mode | none | **Not used** | |

No workspace `mcp.json` is committed. PhantomInspect has no external services to connect (it stores data in a local JSON file, and the AI providers are called from app code), so no other MCP server would add real functionality. GitHub work used the `gh` CLI, not an MCP server.

## The four agents

Each agent owns one part of the product and writes only its own files. The main session (you, or Kiro's default agent working with you) edits shared contracts such as `types.ts`, `schemas.ts`, the store, and the providers, and makes commits. The full responsibility matrix and hand-off format are in [`.kiro/steering/agent-roles.md`](../.kiro/steering/agent-roles.md).

| Agent | Responsible for | Writes | Tools |
|---|---|---|---|
| `phantom-inspection` | Analyzing video evidence and generating structured defect findings | Frame extraction, inspection prompt, Demo inspection rules, inspection service, UI, and API | read, write, shell |
| `repair-coordination` | Prioritizing defects, generating punch lists, and recommending repair assignments | Coordinator rules, status machine, task, contractor, and punch-list code and API | read, write, shell |
| `verification` | Comparing original and follow-up evidence and reporting visual verification outcomes | Verification rules, verification prompt, Demo verification rules, verification service, UI, and API | read, write, shell |
| `quality-assurance` | Checking application behavior, testing important workflows, and identifying defects | `qa/**`, integration and end-to-end tests, test fixtures, smoke and browser scripts, cross-cutting unit tests. Never application code | read, write, shell, Playwright MCP |

How the separation is kept:

- Each agent has an `fs_write` allow rule for its own paths and a deny rule for `**` that excludes them. Kiro applies deny over allow, so an agent cannot write another agent's files or a shared contract.
- Owned paths start with `**/` so the rules match whether the repository is the workspace root (IDE, CLI) or a subfolder (Kiro Web).
- `scripts/check-kiro-config.mjs` fails CI if any tracked file is writable by more than one agent, or if an agent's deny rule blocks one of its own paths.
- All agents are denied `git push`, `git commit`, `git reset`, package installs, mutating `curl` calls, and `.env` reads.
- Shared fixtures (`tests/unit/helpers.ts`) and the hook scripts have no agent owner.

To use an agent:

- **Kiro IDE:** pick it in the agent selector in the chat input.
- **Kiro CLI:** `kiro-cli --agent quality-assurance`, or `/agent swap`.
- **Kiro Web:** custom agents run only as sub-agents. Ask by name, for example "Use the verification agent to compare these before and after photos".

## Hooks

| File | Trigger | Runs | What it does | Surfaces |
|---|---|---|---|---|
| `guard-protected-files.json` | PreToolUse (file and shell tools) | `scripts/hooks/guard.mjs` | Blocks `.env` reads and writes (except `.env.example`), writes to `.data/`, force pushes, `reset --hard`, `clean -f`, recursive deletes of the repo, and git config changes. Asks before edits to hooks, Kiro settings, the lockfile, or the license, and before `git push` | Web, IDE, CLI |
| `format-on-edit.json` | PostToolUse (write tools) | `scripts/hooks/format-changed.mjs` | Runs Prettier on the edited file. Never fails the tool call | Web, IDE, CLI |
| `validate-on-stop.json` | Stop | `scripts/hooks/validate.mjs` | Checks what the uncommitted changes touch (Prettier, ESLint, TypeScript, the unit and integration tests whose imports include the changed files, hook tests, spec traceability, Kiro config). On failure the agent gets the summary and keeps working, once per turn. Unchanged work is skipped | Web, IDE, CLI |
| `validate-after-task.json` | PostTaskExec | `scripts/hooks/validate.mjs --full` | All checks over the whole repo after a spec task | IDE, CLI |
| `spec-sync.json` | PostFileSave (`src/lib/{domain,ai,services}/*.ts`) | agent prompt | Reminds the agent to update the matching spec and unit tests, or hand off if another agent owns the file | IDE, CLI |
| `test-on-save.json` | PostFileSave (`src`, `tests`, `scripts` code files) | `scripts/test-related.mjs --from-hook` | Runs only the unit and integration tests whose import graph includes the saved file, plus hook-script tests for hook scripts. UI files covered only by the browser suite are listed as a reminder | IDE, CLI |

Limits:

- The guard's shell checks read the command text. They catch common forms such as `rm -rf`, redirects into `.data/`, and git flags, including through `bash -c` and `git -C`, but a determined command can get around them. They are a safety net on top of Kiro's own permission prompts, not a sandbox.
- Hook commands use repo-relative paths and a POSIX shell (`[ -f script ] || exit 0; node script`). When the hook runs outside the repository root, it exits 0 and does nothing, so a missing script never blocks the agent. Windows users need WSL or Git Bash.
- Checks that need `node_modules` are skipped, and reported as skipped, until `npm install` has run.

## Checks

```bash
npm run check          # format:check, typecheck, test:unit, test:integration, test:hooks, check:specs, check:kiro
npm run test:related -- src/lib/domain/status.ts   # only the tests that depend on a file
npm run build && npm run test:e2e                  # Playwright browser tests
```

CI runs the same checks, then a production build, the Playwright end-to-end tests, the API smoke test, independent journal verification (including edit and truncation tampering), and a Playwright browser walkthrough that produces screenshots and a PDF report. The full testing strategy is in [`docs/testing-strategy.md`](testing-strategy.md).

## What the agent workflow produced

The QA pass ([report](../qa/reports/2026-12-01-qa-pass.md)) reviewed the important workflows using the committed QA prompt. It found 9 confirmed defects, 2 of them major:

- a repair that became safety-critical after its verification could be approved without the safety acknowledgment;
- a status edit could close a verification without recording the decision on it.

All 9 were fixed in the same pull request, each with a new smoke check. The report states which checks could not run in the sandbox and why.
