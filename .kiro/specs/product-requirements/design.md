# Design Document: Product Requirements

## Overview

This document maps product requirements to modules and describes the main user journey. Technical details live in `architecture-and-data/design.md` and the feature specs.

## Module Map

| Module | Route | Spec | Product requirement |
|--------|-------|------|---------------------|
| Executive Dashboard | `/` | product-requirements | Req 2 |
| AI Video Inspection | `/inspections`, `/inspections/[id]` | video-inspection-workflow | Req 1.1, 3 |
| Defect Detection & Evidence | `/defects`, `/defects/[id]` | defect-detection-evidence | Req 1.1, 4 |
| Punch List Management | `/punch-list` | punch-list-coordination | Req 1.2, 4.2 |
| Contractor & Repair Coordination | `/contractors` | punch-list-coordination | Req 1.2 |
| AI Repair Verification | `/verification` | repair-verification | Req 1.3, 4.3 |
| Inspection History & Audit Journal | `/audit` | audit-journal-history | Req 1.4 |
| Settings & AI Configuration | `/settings` | defect-detection-evidence, security-privacy-testing | Req 3, 4 |

## Primary Journey

```mermaid
sequenceDiagram
  actor I as Inspector
  participant App as PhantomInspect
  participant AI as AI provider
  actor C as Contractor
  I->>App: Upload walkthrough video
  App->>AI: Analyze video
  AI-->>App: Findings with timestamps and confidence
  App-->>I: Inspection review with video evidence
  I->>App: Dismiss false positives, adjust severity
  I->>App: Assign defect to contractor with due date
  App-->>C: Assignment visible on contractor list / CSV
  C-->>I: Reports repair complete
  I->>App: Mark "Contractor reports fixed"
  I->>App: Upload follow-up video
  App->>AI: Compare follow-up to original defect
  AI-->>App: Verdict + confidence + reasoning
  App-->>I: Defect verified, or returned to contractor
```

## Dashboard Metrics (Req 2)

| Metric | Definition |
|--------|------------|
| Inspections | Count of all inspections |
| Open defects | Defects in `open`, `assigned`, `in_progress`, `ready_for_verification` |
| Awaiting verification | Defects in `ready_for_verification` |
| Verified repairs | Defects in `verified` |
| Overdue | Open defects whose `dueDate` is before today |
| Pass rate | `verified / (verified + not_fixed)` over effective verdicts; `inconclusive` excluded |

## Demo Script

1. Dashboard shows the sample project with open risk.
2. Upload a 30–60 second walkthrough. Findings appear with timestamps.
3. Click a timestamp to jump to the evidence frame. Dismiss one false positive.
4. Assign a critical defect to the firestop contractor, due in 2 days.
5. Move it to "Contractor reports fixed". Upload the follow-up clip.
6. Verdict closes the item. Dashboard and audit journal update.

## Error Handling

Product-level rule: every failure shows a plain-language message near the control that triggered it, and the user can retry without losing data.

## Testing Strategy

The product journey is covered by `scripts/smoke.mjs` in CI (see `security-privacy-testing`).
