# Design Document: Autonomous Punch-List Generation and Repair Coordination

## Overview

The punch list is a filtered view over defects, not a separate table. Status rules live in one allow-list (`src/lib/domain/status.ts`) that both the API and the UI read, so the UI only offers moves the server accepts.

## Status Workflow

```mermaid
stateDiagram-v2
  [*] --> open: AI finding
  open --> assigned: contractor saved
  open --> dismissed
  assigned --> in_progress
  assigned --> ready_for_verification
  assigned --> open: unassign
  assigned --> dismissed
  in_progress --> ready_for_verification: contractor reports fixed
  in_progress --> assigned
  in_progress --> dismissed
  ready_for_verification --> verified: AI verified ≥ threshold, or override
  ready_for_verification --> assigned: AI not_fixed, or override
  dismissed --> open: reopen
  verified --> [*]
```

## Interfaces

| Endpoint | Input | Notes |
|----------|-------|-------|
| `GET /api/defects?status&severity&projectId&all=1` | query | `all=1` includes below-threshold |
| `PATCH /api/defects/:id` | `{ status?, severity?, contractorId?: uuid \| null, dueDate?: "YYYY-MM-DD" \| null }` | at least one field |
| `GET /api/punch-list/export?status&severity&projectId` | query | `text/csv`, attachment |
| `GET /api/contractors` | none | contractors with `open[]`, `overdue`, `verified` |
| `POST /api/contractors` | `{ name, company, trade, email }` | 201 |

### `updateDefect` order of operations

1. Contractor change (validate FK). If defect is `open` and no explicit status was sent, set target status `assigned`.
2. Due date change.
3. Severity change.
4. Status change: `canTransition` → reject `verified` → require contractor for `assigned`.
5. If anything changed: `updatedAt`, one audit event listing all changes.

### UI

- `DefectActions` (client) shows contractor + due date with "Save assignment", a severity select that saves on change, and one button per allowed transition from `nextStatuses()`, minus `verified` and minus `open → assigned` (handled by saving a contractor).
- Button labels: `in_progress` "Mark in progress", `ready_for_verification` "Contractor reports fixed", `dismissed` "Dismiss as false positive", `open` "Reopen", `assigned` "Back to assigned".

## Phase 3: Suggestions

### Trade map

| Defect category | Matches contractor trade containing (case-insensitive) |
|-----------------|--------------------------------------------------------|
| electrical | "electric" |
| plumbing | "plumb" |
| finishes | "drywall", "paint", "finish", "tile" |
| fire_safety | "firestop", "fire" |
| envelope | "envelope", "glazing", "window", "roof", "waterproof" |
| mechanical | "mechanical", "hvac", "duct" |
| structural | "structural", "framing", "concrete" |
| safety | "general", "safety" |
| other | none |

Tie-break: contractor with fewest open items.

### Functions

```ts
// src/lib/domain/suggest.ts (pure)
suggestContractor(defect: Defect, contractors: ContractorWorkload[]): Contractor | null
suggestDueDate(severity: Severity, today: Date): string // YYYY-MM-DD
```

`POST /api/inspections/:id/assign-suggested` applies suggestions to that inspection's `open` defects inside one `mutateDb` call.

## Error Handling

| Case | Status |
|------|--------|
| Empty PATCH body | 400 "No changes provided" |
| Bad due date format | 400 "Use YYYY-MM-DD" |
| Unknown contractor | 400 |
| Illegal transition / direct `verified` | 409 |

## Testing Strategy

- Unit: every row of the transition table, plus 3 illegal moves.
- Unit: `csvCell` formula prefixing and quoting.
- Unit (Phase 3): trade map and due-date offsets.
- Smoke: illegal `open → ready_for_verification` is 409; assign moves to `assigned`; CSV header is correct.
