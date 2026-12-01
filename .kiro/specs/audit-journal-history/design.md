# Design Document: Living Inspection Record and Journal

## Overview

```mermaid
flowchart LR
  S[Services] -->|recordAudit inside mutateDb| A[appendEvent]
  A -->|seq, kind, links, media, prevHash, hash| J[(db.audit)]
  M[mutateDb] -->|before save| G[assertAppendOnly]
  G -- violation --> X[throw, discard mutation]
  J --> Q[queryJournal filters] --> UI[/audit, /projects/:id/]
  J --> V[verifyChain] --> B[Integrity badge, report, CLI]
  R[generateReport] --> P[renderReport pdf-lib] --> PDF
  R -->|report.generated + SHA-256| A
```

## Event Model

```ts
interface AuditEvent {
  seq: number; id: string; at: string; actor: string; action: string;
  kind: JournalKind;                          // 16 categories, see requirements 1.1
  entityType; entityId;
  projectId; inspectionId; defectId; contractorId;   // resolved by linksFor() at write time
  message: string;
  media: { fileName; label; sha256? }[];
  prevHash: string; hash: string;
}
canonicalEvent(e) = JSON.stringify([seq, id, at, actor, action, kind, entityType, entityId,
  projectId, inspectionId, defectId, contractorId, message, media.map(m => [fileName, label, sha256 ?? null])])
hash = sha256(prevHash + canonicalEvent(e))     // prevHash of #1 = "0" × 64
```

`appendEvent` (`src/lib/store/journal-chain.ts`) is the only writer. `scripts/verify-journal.mjs` duplicates `canonicalEvent` so the chain can be checked without the app.

## Action Catalog

| Action | Kind | Actor |
|--------|------|-------|
| `inspection.uploaded` | video_upload | Lead Inspector |
| `inspection.analyzed`, `inspection.analysis_failed` | processing | AI / Demo mode / System |
| `task.superseded` | processing | System |
| `defect.detected` | defect_detected | AI / Demo mode |
| `evidence.recorded` | evidence | System |
| `task.created` | ai_recommendation | Repair coordinator |
| `task.approved`, `coordinator.suggestion_applied`, `verification.approved`, `verification.overridden` | human_approval | Lead Inspector |
| `defect.updated` | assignment / contractor_update / human_approval / task_update (by change) | Lead Inspector |
| `task.note_added` | note | Lead Inspector |
| `verification.started` | follow_up_upload | Lead Inspector |
| `verification.completed`, `verification.failed` | verification_result | AI / Demo mode / System |
| `defect.unresolved` | unresolved | System |
| `inspection.closed`, `inspection.reopened` | final_status | System |
| `report.generated` | report | Lead Inspector |
| `contractor.created`, `settings.updated`, `system.migrated` | admin | Lead Inspector / System |

## Append-Only Guard (`src/lib/store/integrity.ts`)

`mutateDb` clones the current state, runs the mutator on the clone, then calls `assertAppendOnly(current, draft)` before persisting. It checks:

- `audit`: old events are an exact prefix of the new list.
- Verifications: none removed; every field except `decisions` unchanged; `decisions` is a prefix-extension.
- Tasks: none removed; `evidenceImage`, `detectedAt`, `timestampSec` unchanged; `notes` prefix-extension.
- Inspections: none removed; `frames` and `video` unchanged; `analyses` prefix-extension.

A violation throws `IntegrityError` and nothing is saved. Status, assignment, and other workflow fields stay editable because each change is journaled.

## Verification Decisions

`Verification.decisions: VerificationDecision[]` replaces v4's single mutable `override`. Helpers: `latestDecision`, `effectiveVerdict`, `effectiveOutcome`, `awaitingApproval`. Migration v4 → v5 recomputes the original outcome with `decideOutcome` from the stored provider fields and converts `override` into the first decision.

## Final Status (`recordStatus` in `src/lib/domain/journal.ts`)

```
no inspections            → not_started
none analyzed             → processing
no current tasks          → closed (no defects)
any OPEN_STATUSES task    → open  (outstanding, unresolved, needs review)
else                      → closed (verified, dismissed)
```

`syncInspectionClosure` runs after task status changes and analyses, and writes `inspection.closed` / `inspection.reopened` on transitions.

## Queries

`queryJournal(filter)` filters `db.audit` by links, current task status, kind, date (UTC day), and text; returns events (ordered, limited), matched count, per-kind counts ignoring the kind filter, and the chain check. `parseJournalFilter` validates each URL field separately so one bad value does not discard the others.

## PDF Reports (`src/lib/reports/pdf.ts`)

- pdf-lib with standard Helvetica/Courier; text passes through `pdfSafe` (WinAnsi mapping).
- US Letter, cover page (navy band, final status, six KPIs, progress bar and legend, sample/demo notice, scope disclaimer, traceability), then numbered sections: project information, inspection summary, detected defects and repairs (evidence image, pills, facts, recommendation, verification before/after and decisions, attempt table), outstanding issues, journal table (latest 400 events).
- Running header and footer with page numbers and "Visual record only. Not a code, safety, or inspection certification."
- Images: uploaded frames read from `DATA_DIR/uploads`; sample SVGs mapped to rasterized JPEGs in `public/samples`.
- `generateReport` records `report.generated` with the PDF's SHA-256 after rendering; the response carries `X-Report-Id` and `X-Report-Sha256`. POST only, so prefetches never create journal events.

## UI

| Route / component | Purpose |
|-------------------|---------|
| `/audit` | Integrity badge, filters, category chips with counts, `JournalTimeline`, load more, CSV export, project records sidebar |
| `/projects` | Project record cards with status, KPIs, progress, report download |
| `/projects/[id]` | Final status, breakdown, inspections (with inspection PDFs), filtered chronological journal, outstanding issues, verification results, contractors |
| `JournalTimeline` | Day groups, category icons, `#seq · hash`, link chips, evidence thumbnails |
| `ReportButton` | POST, download blob, toast with report ID and hash |
| `IntegrityBadge`, `RecordStatusBadge` | Shared status displays |

## Testing Strategy

- Smoke: decisions appended without changing the original result; three decisions in order; re-analysis keeps and supersedes; analysis runs kept; closed and reopened events; chain recomputed independently and matched to the integrity endpoint; every requested event type present for the project; evidence SHA-256 matches the stored file; each filter; PDF download, header hash, journal entry, GET refused, 404; CSV export.
- CI: `verify-journal.mjs` passes on the smoke database, fails on a copy with one edited message, and fails with `--head` on a copy whose newest events were removed.
- CI: browser downloads the project report; `pdftotext` checks every section; `pdfimages` checks embedded evidence; first pages rendered to PNG for review.
- Unit tests: `assertAppendOnly` cases, `recordStatus`, `kindFor`, the hash chain (and agreement with `scripts/verify-journal.mjs`), `pdfSafe`.
