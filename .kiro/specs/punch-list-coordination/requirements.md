# Requirements Document: Autonomous Punch-List Generation and Repair Coordination

## Introduction

AI findings become punch list items automatically when analysis completes. This spec defines the punch list, the defect status workflow, contractor assignment, and the Phase 3 suggestions that reduce manual coordination work. Requirements marked **(Phase 3)** are accepted but not yet implemented.

## Requirements

### Requirement 1: Automatic punch list

**User Story:** As an inspector, I want findings to land on the punch list without re-typing, so that I can send work out the same day.

#### Acceptance Criteria

1. WHEN analysis completes THE SYSTEM SHALL add every finding to the punch list as a repair task (see `repair-coordination` Requirement 1).
2. THE punch list SHALL exclude `dismissed` tasks. Low-confidence findings appear with status Requires human review.
3. THE SYSTEM SHALL show, per item: title, project, location, severity, status, contractor (or "Unassigned"), due date, and a link to the evidence timestamp.
4. WHEN a due date is before today and the item is not verified THE SYSTEM SHALL show the date in red.
5. WHEN status, severity, or project filters are applied THE SYSTEM SHALL filter the list and keep the filters in the URL.

### Requirement 2: CSV export

**User Story:** As a project manager, I want to export the punch list, so that I can share it with contractors who do not use the app.

#### Acceptance Criteria

1. WHEN the user clicks "Export CSV" THE SYSTEM SHALL download a CSV containing the currently filtered punch list.
2. THE CSV SHALL include ID, project, title, category, severity, status, location, video time, confidence, contractor, company, due date, and recommendation.
3. WHEN a cell starts with `=`, `+`, `-`, `@`, tab, or carriage return THE SYSTEM SHALL prefix it with `'` to prevent spreadsheet formula injection.
4. WHEN a cell contains a comma, quote, or line break THE SYSTEM SHALL quote it and double any quotes.
5. THE file name SHALL be `phantominspect-punch-list-YYYY-MM-DD.csv`.

### Requirement 3: Status workflow

> **Superseded** by `repair-coordination` Requirement 2. The table below is the v2 workflow, kept for history; the app now uses the nine repair task statuses.

**User Story:** As an inspector, I want a fixed repair workflow, so that every item's state is unambiguous.

#### Acceptance Criteria

1. THE SYSTEM SHALL allow only these status changes:

   | From | To |
   |------|----|
   | open | assigned, dismissed |
   | assigned | in_progress, ready_for_verification, dismissed, open |
   | in_progress | ready_for_verification, assigned, dismissed |
   | ready_for_verification | verified, assigned |
   | dismissed | open |
   | verified | (none) |

2. IF a requested status change is not in the table THEN THE SYSTEM SHALL respond 409 with the from and to status names.
3. IF a client requests `verified` through `PATCH /api/defects/:id` THEN THE SYSTEM SHALL respond 409, because only a repair verification can verify a defect.
4. IF a client requests `assigned` for a defect with no contractor THEN THE SYSTEM SHALL respond 400.
5. WHEN a status changes THE SYSTEM SHALL update `updatedAt` and record an audit event.

### Requirement 4: Contractor management

**User Story:** As a project manager, I want a contractor directory, so that I can assign work to the right trade.

#### Acceptance Criteria

1. WHEN the user submits name (1–80), company (1–120), trade (1–60), and a valid email THE SYSTEM SHALL create the contractor and record an audit event.
2. WHEN a user opens `/contractors` THE SYSTEM SHALL list each contractor with open, overdue, and verified counts and their open items.
3. WHEN an open item's due date is before today THE SYSTEM SHALL label it overdue.

### Requirement 5: Assignment

**User Story:** As an inspector, I want to assign a defect with a due date in one step, so that the contractor knows what to fix and by when.

#### Acceptance Criteria

1. WHEN the inspector saves a contractor on a task under review THE SYSTEM SHALL set the contractor, record the approval, and move the task to Assigned.
2. WHEN the inspector saves a due date THE SYSTEM SHALL store it as `YYYY-MM-DD`.
3. IF the contractor ID does not exist THEN THE SYSTEM SHALL respond 400.
4. WHEN the contractor is removed from an Assigned or In progress task THE SYSTEM SHALL move it back to Awaiting review.

### Requirement 6: Suggested assignment (Phase 3)

> **Implemented** by `repair-coordination` Requirements 1, 4, and 5, with explicit approval in place of "Assign all suggested".

**User Story:** As an inspector, I want the app to propose who should fix each item and by when, so that coordination takes one click per item.

#### Acceptance Criteria

1. WHEN a defect is `open` THE SYSTEM SHALL suggest the contractor whose trade matches the defect category using the trade map in the design document.
2. WHEN no contractor matches THE SYSTEM SHALL suggest none and leave the selector on "Unassigned".
3. WHEN a defect is `open` THE SYSTEM SHALL suggest a due date of today + 2 days for critical, + 7 for major, + 14 for minor.
4. WHEN the inspector clicks "Assign all suggested" on an inspection THE SYSTEM SHALL apply every suggestion for that inspection's open defects in one mutation and record one audit event per defect.
5. THE SYSTEM SHALL never apply a suggestion without an explicit inspector action.
