# Requirements Document: Audit Journal and Inspection History

## Introduction

Every change in PhantomInspect is written to an append-only journal so the team can prove what was found, who changed it, and how each repair was confirmed. Requirements marked **(Phase 3)** are accepted but not yet implemented.

## Requirements

### Requirement 1: Record every change

**User Story:** As a project manager, I want a complete record of actions, so that I can answer disputes with evidence.

#### Acceptance Criteria

1. THE SYSTEM SHALL record an audit event for: seed load, inspection upload, analysis success, analysis failure, any defect change, verification success, verification failure, verdict override, contractor creation, and settings change.
2. THE SYSTEM SHALL write the audit event in the same mutation as the change it describes, so a change is never stored without its event.
3. EACH event SHALL include `id`, `at` (ISO 8601 UTC), `actor`, `action`, `entityType`, `entityId`, and a human-readable `message`.
4. THE SYSTEM SHALL use these actors: "Lead Inspector" for user actions, "Demo AI" or "AI (<model>)" for AI results, "System" for failures and seeding.
5. WHEN a defect changes THE message SHALL list every changed field with old and new values where applicable.
6. WHEN settings change THE message SHALL name the changed fields and SHALL NOT include secret values.

### Requirement 2: Append-only

**User Story:** As an owner's representative, I want the journal to be tamper-resistant, so that it can be trusted.

#### Acceptance Criteria

1. THE SYSTEM SHALL NOT expose any API that edits or deletes audit events.
2. THE store SHALL only append to the `audit` collection.
3. WHEN an event is written THE SYSTEM SHALL store `prevHash` and `hash = SHA-256(prevHash + canonical JSON of the event)`. **(Phase 3)**
4. WHEN a user opens the audit page THE SYSTEM SHALL verify the hash chain and show "Journal intact" or the first broken event. **(Phase 3)**

### Requirement 3: Journal views

**User Story:** As an inspector, I want to see history where I work, so that I do not have to search a global log.

#### Acceptance Criteria

1. WHEN a user opens `/audit` THE SYSTEM SHALL list up to 500 events newest first with time, message, actor, and action.
2. WHEN the user selects an entity type filter (inspection, defect, verification, contractor, settings) THE SYSTEM SHALL show only events of that type.
3. WHEN an event refers to an inspection or defect THE SYSTEM SHALL link its message to that record.
4. WHEN a user opens an inspection page THE SYSTEM SHALL show that inspection's events.
5. WHEN a user opens a defect page THE SYSTEM SHALL show events for the defect and for its verifications.
6. THE dashboard SHALL show the 8 most recent events.
7. `GET /api/audit` SHALL accept optional `entityId` (uuid) and `limit` (1–1000).

### Requirement 4: Inspection history

**User Story:** As a project manager, I want a table of past inspections, so that I can see coverage over time.

#### Acceptance Criteria

1. WHEN a user opens `/audit` THE SYSTEM SHALL show every inspection with title (linked), project, date, non-dismissed defect count, and status.

### Requirement 5: Export (Phase 3)

**User Story:** As a project manager, I want to export the journal, so that I can attach it to closeout documents.

#### Acceptance Criteria

1. WHEN the user clicks "Export journal" THE SYSTEM SHALL download a CSV of the filtered events using the same cell escaping as the punch list export.
