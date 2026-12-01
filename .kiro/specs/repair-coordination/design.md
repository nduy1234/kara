# Design Document: Autonomous Repair Coordination

## Overview

Three pieces:

1. **Task conversion** in `analyzeInspection` (`convertToTasks`): detected → awaiting review / requires human review, with stored suggestions.
2. **Coordinator** (`src/lib/domain/coordinator.ts`): pure functions for trade, contractor, priority, due date, next action, plan, and reminder drafts.
3. **Inspector actions** through API routes that validate, change data in one mutation, and write audit events.

```mermaid
flowchart LR
  A[AI findings] --> D[detected]
  D -->|convertToTasks| R{confidence ≥ threshold?}
  R -- yes --> AR[awaiting_review]
  R -- no --> HR[requires_human_review]
  AR -->|approve + contractor| AS[assigned]
  HR -->|approve + contractor| AS
  AS --> IP[in_progress] --> RS[repair_submitted]
  AS --> RS
  RS -->|follow-up upload| VP[verification_pending]
  VP -->|verified ≥ threshold| VV[visually_verified]
  VP -->|not_fixed| UN[unresolved]
  VP -->|inconclusive / low| HR
  UN -->|send back| AS
  HR -->|inspector decision + reason| VV
  HR -->|inspector decision + reason| UN
  AR -->|reason| X[dismissed]
  X -->|reopen| AR
```

## Data Model

New `Defect` fields (migrated on load from v2 data):

```ts
priority: 1 | 2 | 3 | 4;
suggestedTrade: string;
suggestedContractorId: string | null;
suggestedDueDate: string | null;   // YYYY-MM-DD
approvedAt: string | null;
notes: Array<{ id; at; author; text }>;
```

Legacy statuses map: `open → awaiting_review` (or `requires_human_review` below threshold), `ready_for_verification → repair_submitted`, `verified → visually_verified`.

## Coordinator Functions

| Function | Purpose |
|----------|---------|
| `suggestTrade(task)` | Category → trade, refined by title keywords |
| `suggestContractor(task, contractors, openLoad)` | Keyword score on contractor trade/company, tie-break by lighter load |
| `recommendPriority(task, { today, threshold, failedVerifications })` | Priority + reasons (Requirement 4.3) |
| `suggestDueDate(priority, today)` | +2 / +5 / +10 / +14 days |
| `nextAction(task, ctx)` | `{ kind, label, reason, href, urgency }` per status |
| `buildPlan(tasks, contractors, opts)` | Ranked queue, overdue, awaiting approval, priority changes, counts |
| `draftReminder(task, contractor, late)` | Plain-text follow-up for the inspector to send |

Urgency: base = priority × 10, then follow-up on overdue (−6 − days), decide (−4), verify / send back (−5), review (−3), waiting (+5 + days until due).

## API

| Method | Path | Notes |
|--------|------|-------|
| PATCH | `/api/defects/:id` | `status`, `severity`, `priority`, `recommendation`, `contractorId`, `dueDate`, `reason` |
| POST | `/api/defects/:id/approve` | `{ contractorId?, dueDate?, priority?, recommendation? }` |
| POST | `/api/defects/:id/notes` | `{ text }` |
| GET | `/api/defects/:id/reminder` | Draft `{ to, subject, body }`. No side effects |
| GET | `/api/coordinator` | Read-only plan |
| POST | `/api/coordinator/apply` | `{ defectIds: uuid[1..100], kind: "assign" \| "priority" }` |

## Audit Events

| Action | Actor | When |
|--------|-------|------|
| `defect.detected` | AI (model) / Demo mode | Finding stored |
| `task.created` | Repair coordinator | Task conversion with suggestions |
| `task.approved` | Lead Inspector | Approval, with edits and assignment |
| `defect.updated` | Lead Inspector | Any edit or status change, with reason when given |
| `task.note_added` | Lead Inspector | Note |
| `coordinator.suggestion_applied` | Lead Inspector | Confirmed suggestion |
| `verification.started` | Lead Inspector | Follow-up uploaded, status → Verification pending |

## UI

- `/coordinator`: Phantom summary, four KPI cards, ranked next actions, `ApplySuggestions` (assign, priority) with select → review → confirm, overdue list with `ReminderDraft`.
- Task page (`/defects/[id]`): status stepper, next action card, `TaskReview` (when under review), `TaskControls`, verify upload, notes thread, activity history from the audit journal.
- Punch list: priority, status chips for each status, assignee or suggested contractor, deadline, next action column (sortable).

## Testing Strategy

- Smoke: tasks created with suggestions and never auto-assigned; per-task audit events; coordinator read-only; explicit apply; approve with and without contractor; illegal transitions; reasons required; notes; reminder draft has no side effects; full flow to Visually verified; unassign returns to review.
- Browser: approve a task through the UI; select, review, and confirm a suggestion; verify that nothing changes before confirmation.
- Unit tests: `recommendPriority`, `suggestContractor`, `nextAction`, `buildPlan`, `draftReminder`, transition table.
