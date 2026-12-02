# Requirements Document: Living Inspection Record and Journal

## Introduction

Every project has a complete, chronological, append-only record of what happened: uploads, processing, detections, evidence, AI recommendations, human approvals, assignments, contractor updates, follow-ups, verification results, unresolved defects, and final status. The record is hash-chained so any edit is detectable, verification history is never overwritten, and a PDF report can be downloaded for any project or inspection.

## Glossary

- **Journal event:** one append-only entry with a sequence number, category (kind), links, evidence media, and a SHA-256 hash chained to the previous event.
- **Decision:** a human approval or override of a verification result, stored as a new record next to the original result.
- **Superseded task:** an unreviewed task from an earlier analysis run, replaced by a new run but kept.
- **Final status:** the record status of an inspection or project, derived from its repair tasks.

## Requirements

### Requirement 1: What is recorded

**User Story:** As a project manager, I want one chronological record per project, so that I can show exactly what was found, decided, repaired, and verified.

#### Acceptance Criteria

1. THE SYSTEM SHALL record journal events in these categories: video upload, inspection processing, defect detected, original evidence, AI recommendation, human approval, repair assignment, contractor update, task update, note, follow-up upload, verification result, unresolved defect, final inspection status, report, and administration.
2. THE SYSTEM SHALL write each event in the same mutation as the change it describes, so a change is never stored without its event.
3. EACH event SHALL include sequence number, ID, UTC timestamp, actor, action, category, entity type and ID, links to project, inspection, task, and contractor where they apply, a human-readable message, evidence media (file, label, SHA-256 when known), the previous event's hash, and its own hash.
4. WHEN a defect is detected THE SYSTEM SHALL record an "original evidence" event with the evidence frame and its SHA-256.
5. WHEN a video, follow-up video, or frame is uploaded THE SYSTEM SHALL compute its SHA-256 and include it in the record.
6. WHEN a task changes THE SYSTEM SHALL categorize the event by its most significant change: assignment or due date → repair assignment; In progress or Repair submitted → contractor update; Visually verified, Unresolved, or Dismissed → human approval; otherwise task update.
7. WHEN a task becomes Unresolved THE SYSTEM SHALL record an "unresolved defect" event stating why and who it goes back to.
8. THE SYSTEM SHALL use these actors: "Lead Inspector" for user actions, "AI (<model>)" or "Demo mode" for provider results, "Repair coordinator" for recommendations, "System" for automatic events, and "Sample data" for seeded history.

### Requirement 2: Reliability and traceability

**User Story:** As an owner's representative, I want proof the record has not been changed, so that it can be relied on in a dispute.

#### Acceptance Criteria

1. THE SYSTEM SHALL NOT expose any API that edits or deletes journal events.
2. THE store SHALL reject, before saving, any mutation that changes or removes an existing journal event, verification result, verification decision, task note, analysis run, uploaded inspection evidence, a task's original evidence, or any inspection, task, or verification record. The whole mutation SHALL be discarded.
3. EACH event's hash SHALL be `SHA-256(previous hash + canonical JSON of the event)`, starting from 64 zeros, with consecutive sequence numbers.
4. THE journal page SHALL recompute the chain and show "Journal verified" with the event count and head hash, or the first broken event and the reason.
5. `scripts/verify-journal.mjs` SHALL verify a saved database without running the app and exit non-zero if any event was changed, removed, or reordered. Because a chain cannot show that its newest events were deleted, WHEN a head hash recorded earlier is passed with `--head` THE script SHALL also exit non-zero unless that event is still in the chain.
6. WHEN data from an earlier version is loaded THE SYSTEM SHALL add links and categories to legacy events, chain them, save immediately, and record a `system.migrated` event.
7. IF the database file cannot be parsed THEN THE SYSTEM SHALL refuse to load it, leave the file untouched, and never replace it with sample data.

### Requirement 3: Verification history is never overwritten

**User Story:** As an inspector, I want every verification attempt and decision kept, so that the history shows what the AI said and what people decided.

#### Acceptance Criteria

1. WHEN an inspector approves or overrides a verification THE SYSTEM SHALL append a decision (ID, time, actor, verdict, outcome, reason, kind, safety acknowledgment) and SHALL NOT change the original provider result or outcome.
2. THE effective outcome SHALL be the latest decision's outcome, or the original outcome when there is none.
3. EVERY verification attempt for a task SHALL be kept and shown, oldest to newest, with its decisions.
4. THE result panel SHALL show the original result and every decision in order.
5. WHEN v4 data with an `override` field is loaded THE SYSTEM SHALL restore the original outcome from the stored provider result and convert the override into a decision.

### Requirement 4: Inspection history

**User Story:** As a project manager, I want earlier analyses kept, so that re-running the AI does not erase what it found before.

#### Acceptance Criteria

1. THE SYSTEM SHALL list every inspection with title, project, date, current task count, provider, and final status.
2. EACH analysis run SHALL be appended to the inspection's analysis history (time, provider, model, summary, findings, frames).
3. WHEN an inspection is re-analyzed THE SYSTEM SHALL mark its unapproved, note-free tasks under review as superseded and dismissed, keep them with their evidence and history, and record `task.superseded` for each.
4. Superseded tasks SHALL be excluded from current counts, punch lists, and reports, and labeled where shown.

### Requirement 5: Final inspection status

**User Story:** As an owner, I want to know when an inspection is actually finished.

#### Acceptance Criteria

1. THE SYSTEM SHALL derive a final status for each inspection and project: not inspected, awaiting analysis, open (with outstanding, unresolved, and needs-review counts), or closed (verified and dismissed counts).
2. WHEN every current task of an analyzed inspection is Visually verified or Dismissed THE SYSTEM SHALL record `inspection.closed` with the final status.
3. WHEN a task of a closed inspection reopens THE SYSTEM SHALL record `inspection.reopened`.
4. THE project record, project list, journal sidebar, and PDF report SHALL show the final status the same way.

### Requirement 6: Timeline and filters

**User Story:** As an inspector, I want to follow one thread of work through the record.

#### Acceptance Criteria

1. THE journal page SHALL show events as a day-grouped timeline with category, time, actor, message, sequence number and short hash, links to project, inspection, task (with current status), and contractor, and evidence thumbnails (marked SAMPLE for sample illustrations).
2. THE SYSTEM SHALL filter by project, inspection, defect, contractor, current task status, category, date range, and text, in combination, kept in the URL.
3. THE SYSTEM SHALL show per-category counts for the current filters, newest-first or chronological order, and load more in pages of 200.
4. `GET /api/audit` SHALL accept the same filters. `GET /api/journal/export` SHALL return the filtered journal as CSV, including each event's previous hash and hash.
5. EACH project SHALL have a record page with final status, status breakdown, inspections, outstanding issues, verification results, contractors, and its chronological journal with filters.

### Requirement 7: PDF reports

**User Story:** As a project manager, I want a downloadable report I can send to an owner.

#### Acceptance Criteria

1. THE SYSTEM SHALL generate a PDF for a project (`POST /api/projects/:id/report`) or one inspection (`POST /api/inspections/:id/report`). Generation SHALL NOT be possible with GET.
2. THE report SHALL contain: project information, final status and KPIs, repair progress, inspection summary, each detected defect with its evidence image, severity, priority, status, confidence, recommended repair, suggested trade, assigned contractor, due date, and overdue days, each verification with original and follow-up images, outcome, confidence, reasons, remaining damage, and human decisions, outstanding issues, and the journal for its scope with short hashes.
3. THE report SHALL state the scope limits (no code, safety, or inspection certification), label sample and Demo-mode content, and state the journal integrity result.
4. WHEN a report is generated THE SYSTEM SHALL record `report.generated` with the report ID, page count, final status, and the PDF's SHA-256, and return the ID and hash in response headers.
5. Sample illustrations SHALL appear in reports as rasterized JPEG copies (`scripts/rasterize-samples.mjs`).
