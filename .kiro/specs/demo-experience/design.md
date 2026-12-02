# Design: Guided Demo (Project Riverside)

- `src/lib/services/demo.ts`: fixed project ID, a script of three findings and their follow-up results, and step functions. The current step is derived from stored data (live inspection, task statuses, journal events `demo.followup_loaded` and `demo.result_reported`), so the demo survives restarts and needs no extra state.
- Steps 4 and 6 call the real services (`approveTask`, `updateDefect`, `addTaskNote`, `verifyRepair`). Step 6 passes a `ScriptedDemoProvider` (`isRealAI: false`) to `verifyRepair`, so outcomes come from the real `decideOutcome` rules.
- Reset sets `archivedAt` on the run's inspection and `supersededAt` on its tasks; nothing is deleted.
- `POST /api/demo` with `{ action: "next" | "run_all" | "reset" }`; `GET /api/demo` returns the state. `/demo` renders `DemoRunner`.
- Tests: `tests/integration/demo.test.ts`, `tests/e2e/demo.spec.ts`.
