# Requirements Document: Autonomous Repair Coordination

## Introduction

After an inspection, every detected defect becomes an actionable repair task. A rule-based repair coordinator recommends priorities, trades, contractors, due dates, and the next action, and flags overdue work. The coordinator only recommends. Nothing is assigned, sent, or committed without an explicit inspector action, and every important action is written to the audit journal.

This spec supersedes the status workflow in `punch-list-coordination` (Requirement 3) and the verdict-to-status rules in `repair-verification` (Requirement 3).

## Glossary

- **Repair task:** a defect record plus its repair workflow fields. Same ID as the defect.
- **Coordinator:** pure functions in `src/lib/domain/coordinator.ts`. It has no I/O.
- **Suggestion:** a coordinator value stored on the task (trade, contractor, due date) or computed on read (priority, next action). Never applied automatically.

## Requirements

### Requirement 1: Automatic task creation

**User Story:** As an inspector, I want every detected defect turned into a repair task, so that nothing found in the walkthrough gets lost.

#### Acceptance Criteria

1. WHEN analysis stores a finding THE SYSTEM SHALL create it with status `detected` and record a `defect.detected` audit event, then convert it to a repair task in the same mutation.
2. EACH repair task SHALL include: defect description, evidence image, severity, priority (P1–P4), suggested corrective action, suggested responsible trade, suggested contractor (or none), assigned contractor (initially none), suggested due date, due date (initially none), repair status, notes, and activity history.
3. WHEN a task is created THE SYSTEM SHALL set status `awaiting_review`, or `requires_human_review` when the finding's confidence is below the threshold.
4. WHEN a task is created THE SYSTEM SHALL record a `task.created` audit event with actor "Repair coordinator" listing the priority, its reasons, the suggested trade and contractor, and the suggested due date.
5. WHEN analysis is re-run THE SYSTEM SHALL replace only tasks still under review that have not been approved and have no notes.

### Requirement 2: Statuses

**User Story:** As a project manager, I want a precise repair status, so that I know exactly where each repair stands.

#### Acceptance Criteria

1. THE SYSTEM SHALL support these statuses: Detected, Awaiting review, Assigned, In progress, Repair submitted, Verification pending, Visually verified, Unresolved, Requires human review, plus Dismissed for rejected false positives.
2. THE SYSTEM SHALL allow only these transitions and respond 409 to any other:

   | From | To |
   |------|----|
   | Detected | Awaiting review, Requires human review, Dismissed |
   | Awaiting review | Assigned, Requires human review, Dismissed |
   | Requires human review | Awaiting review, Assigned, Visually verified, Unresolved, Dismissed |
   | Assigned | In progress, Repair submitted, Awaiting review, Dismissed |
   | In progress | Repair submitted, Assigned, Dismissed |
   | Repair submitted | Verification pending, In progress, Assigned |
   | Verification pending | Visually verified, Unresolved, Requires human review, Repair submitted |
   | Unresolved | Assigned, In progress, Repair submitted, Requires human review |
   | Visually verified | (none) |
   | Dismissed | Awaiting review |

3. THE SYSTEM SHALL set Verification pending only when follow-up evidence is uploaded, and Visually verified only from a verification verdict, an override, or an inspector decision on a task that requires human review.
4. IF an inspector dismisses a task, or moves a task from Requires human review to Visually verified or Unresolved, without a reason THEN THE SYSTEM SHALL respond 400. The reason SHALL be saved as a task note and in the audit message.
5. WHEN a verification returns `verified` at or above the threshold THE SYSTEM SHALL set Visually verified; `not_fixed` SHALL set Unresolved; anything else SHALL set Requires human review.
6. IF a verification fails THEN THE SYSTEM SHALL restore the status the task had before Verification pending.

### Requirement 3: Inspector control

**User Story:** As an inspector, I want to approve, edit, and assign AI-generated tasks, so that every task I send out reflects my judgment.

#### Acceptance Criteria

1. WHEN the inspector approves a task under review THE SYSTEM SHALL record `approvedAt`, apply any edits to the corrective action, priority, and due date, and record a `task.approved` audit event.
2. WHEN the approval includes a contractor THE SYSTEM SHALL assign it and set Assigned; otherwise the task SHALL stay Awaiting review, marked approved.
3. THE inspector SHALL be able to change the assigned contractor, due date, priority, severity, and corrective action at any time before Visually verified, and each change SHALL be audited with old and new values where applicable.
4. WHEN the contractor is removed from an Assigned or In progress task THE SYSTEM SHALL return it to Awaiting review.
5. THE inspector SHALL be able to add notes (1–2000 characters) to any task. Each note SHALL be audited as `task.note_added`.
6. THE task page SHALL show suggestions pre-filled in the review form, labeled as suggestions, with no change applied until a button is clicked.

### Requirement 4: Coordinator recommendations

**User Story:** As an inspector, I want the system to tell me what to do next, so that I spend my time on the right repairs.

#### Acceptance Criteria

1. THE coordinator SHALL rank all open tasks by urgency and give each a next action with a label, a reason, and a link.
2. THE coordinator SHALL flag a task as overdue when its due date is before today and it is not Visually verified or Dismissed, and SHALL show the number of days overdue.
3. THE coordinator SHALL recommend a priority: critical → P1, major → P2, minor → P3; one step more urgent for exposed wiring or missing materials, for overdue work, and for a failed verification; one step less urgent for a minor finding below the confidence threshold; bounded to P1–P4. It SHALL list the reasons.
4. THE coordinator SHALL suggest a responsible trade from the category (and title keywords such as firestop or duct), and a contractor whose trade matches, preferring the lighter open workload.
5. THE coordinator SHALL suggest a due date of today + 2, 5, 10, or 14 days for P1, P2, P3, or P4.
6. WHEN a user opens `/coordinator` THE SYSTEM SHALL show counts (awaiting approval, needs a decision, overdue, ready to verify), the ranked next actions, suggested assignments, priority recommendations, and overdue repairs.

### Requirement 5: Safety limits

**User Story:** As the account owner, I want the automation to stay advisory, so that it never contacts anyone or commits us to anything on its own.

#### Acceptance Criteria

1. THE SYSTEM SHALL NOT send email, SMS, chat, or any external message. Follow-up reminders SHALL be drafts the inspector can copy or open in their own email app, and drafting SHALL NOT change data or write to the audit journal.
2. THE coordinator API (`GET /api/coordinator`) SHALL be read-only. Suggestions SHALL be applied only through `POST /api/coordinator/apply` with an explicit list of task IDs, after the inspector selects them and confirms on a screen that lists each change.
3. THE SYSTEM SHALL NOT assign a contractor to any task without an inspector action (approval, assignment, or confirmed suggestion).
4. THE confirmation screen SHALL state that applying only updates PhantomInspect, notifies no one, and creates no contract.
5. EVERY applied suggestion SHALL record a `coordinator.suggestion_applied` audit event attributed to the inspector.
