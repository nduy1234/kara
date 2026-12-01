# Design Document: Audit Journal and Inspection History

## Overview

`recordAudit(db, event)` is called inside the same `mutateDb` callback as the change, which makes the change and its event atomic. Reads go through `listAudit`.

## Event Catalog

| Action | Entity type | Actor | Written by |
|--------|-------------|-------|------------|
| `seed.created` | inspection | System | `createSeedDatabase` |
| `inspection.uploaded` | inspection | Lead Inspector | `createInspection` |
| `inspection.analyzed` | inspection | Demo AI / AI (model) | `analyzeInspection` |
| `inspection.analysis_failed` | inspection | System | `analyzeInspection` |
| `inspection.evidence_captured` | inspection | Phantom | `saveEvidenceFrames` |
| `defect.detected` | defect | AI (model) / Demo mode | `convertToTasks` |
| `task.created` | defect | Repair coordinator | `convertToTasks` |
| `task.approved` | defect | Lead Inspector | `approveTask` |
| `task.note_added` | defect | Lead Inspector | `addTaskNote` |
| `coordinator.suggestion_applied` | defect | Lead Inspector | `applySuggestions` |
| `verification.started` | defect | Lead Inspector | `verifyRepair` |
| `defect.updated` | defect | Lead Inspector | `updateDefect` |
| `verification.completed` | verification | Demo AI / AI (model) | `verifyRepair` |
| `verification.failed` | defect | System | `verifyRepair` |
| `verification.approved` | verification | Lead Inspector | `overrideVerification` (decision matches provider verdict) |
| `verification.overridden` | verification | Lead Inspector | `overrideVerification` |
| `contractor.created` | contractor | Lead Inspector | `createContractor` |
| `settings.updated` | settings | Lead Inspector | `updateSettings` |

New actions must follow `<entity>.<past_tense_verb>` and be added to this table.

## Interfaces

```ts
recordAudit(db: Database, e: { action; entityType; entityId; message; actor? }): AuditEvent
listAudit(opts?: { entityId?; entityIds?: string[]; entityType?; limit? }): Promise<AuditEvent[]>  // newest first
```

`GET /api/audit?entityId=<uuid>&limit=<1..1000>` is the only HTTP surface. It is read-only.

## Phase 3: Hash Chain

```ts
interface AuditEvent { /* existing fields */ prevHash: string; hash: string }
canonical(e) = JSON.stringify([e.id, e.at, e.actor, e.action, e.entityType, e.entityId, e.message])
hash = sha256Hex(prevHash + canonical(e))   // prevHash of first event = "0".repeat(64)
```

- Migration: on load, if events lack `hash`, compute the chain once and persist.
- `verifyAuditChain(events)` returns `{ ok: true }` or `{ ok: false, brokenAt: id }`. The audit page shows the result in the header.
- Limit: this proves tampering of `db.json` after the fact, not by someone who recomputes the whole chain. Production would anchor the latest hash externally.

## UI

- `/audit`: inspection history table, then event log card with type filter links (`?type=`), each row: time, message (linked if inspection/defect), actor, action badge.
- Inspection page "Inspection journal" card: `listAudit({ entityId })`.
- Defect page "Defect history" card: `listAudit({ entityIds: [defectId, ...verificationIds] })`.

## Error Handling

Invalid `entityId` or `limit` → 400 via zod. Unknown `type` on the page is ignored (shows all).

## Testing Strategy

- Smoke: after the full flow, the journal contains `inspection.uploaded`, `inspection.analyzed`, `defect.updated`, `verification.completed`, `verification.overridden`.
- Unit (Phase 3): chain verifies; editing one message breaks it at that event.
