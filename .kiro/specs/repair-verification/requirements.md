# Requirements Document: Before-and-After Repair Verification

## Introduction

When a contractor reports a repair complete, the inspector records a short follow-up video. The AI compares it with the original finding and returns a verdict. The inspector can override any verdict. Requirements marked **(Phase 3)** are accepted but not yet implemented.

## Requirements

### Requirement 1: Submit a follow-up video

**User Story:** As an inspector, I want to verify a repair from a short clip, so that I do not have to walk the whole site again.

#### Acceptance Criteria

1. WHEN a task is Repair submitted, Verification pending, Unresolved, or Requires human review THE SYSTEM SHALL show a "Verify repair" upload on the task page, and the `/verification` queue SHALL list Repair submitted, Verification pending, and verified-but-undecided tasks.
2. IF a verification is submitted for a task in any other status THEN THE SYSTEM SHALL respond 409.
3. THE SYSTEM SHALL apply the same file type, size, naming, and frame validation rules as inspection uploads, with 1–8 frames.
4. WHEN the browser can read the clip's duration THE SYSTEM SHALL send it as `durationSec`.

### Requirement 2: AI verdict

**User Story:** As an inspector, I want a clear verdict with reasoning, so that I can trust or challenge it quickly.

#### Acceptance Criteria

1. THE SYSTEM SHALL send the AI the defect title, category, description, location, recommended fix, original timestamp, the original evidence frame labeled BEFORE (when it is a real frame), and up to 8 frames extracted from the follow-up video labeled AFTER.
2. THE SYSTEM SHALL require a verdict of `verified`, `not_fixed`, or `inconclusive`, a confidence from 0 to 1, and reasoning (1–2000 characters).
3. THE verification prompt SHALL define `inconclusive` as: location not clearly shown, view obstructed, or video too poor to judge.
4. WHEN a verdict is returned THE SYSTEM SHALL store it with provider, model, video reference, follow-up frames, and timestamp, and show it to the inspector immediately.
6. WHEN Demo mode produces a verdict THE SYSTEM SHALL label it as simulated in the reasoning, the toast, the Phantom message, a notice on the page, and the audit journal.
5. IF the AI call fails or returns invalid output THEN THE SYSTEM SHALL respond 502, leave the defect status unchanged, and record a `verification.failed` audit event.

### Requirement 3: Status after verdict

> **Updated** by `repair-coordination` Requirement 2.5: verified ≥ threshold → Visually verified, not_fixed → Unresolved, otherwise Requires human review. Criteria below use the new status names.

**User Story:** As an inspector, I want confident results applied automatically and doubtful ones left to me, so that the AI saves time without closing real defects.

#### Acceptance Criteria

1. WHEN the verdict is `verified` and confidence is at or above the threshold THE SYSTEM SHALL set Visually verified.
2. WHEN the verdict is `verified` and confidence is below the threshold THE SYSTEM SHALL set Requires human review.
3. WHEN the verdict is `not_fixed` THE SYSTEM SHALL set Unresolved; the coordinator then recommends sending it back to the same contractor.
4. WHEN the verdict is `inconclusive` THE SYSTEM SHALL set Requires human review.
5. WHEN a status changes because of a verdict THE SYSTEM SHALL say so in the audit message.

### Requirement 4: Inspector override

**User Story:** As an inspector, I want to overrule the AI with a reason, so that my judgment is final and documented.

#### Acceptance Criteria

1. WHEN the inspector submits an override verdict with a reason (1–500 characters) THE SYSTEM SHALL store it on the verification, keeping the original AI verdict.
2. WHEN the override verdict is `verified` THE SYSTEM SHALL set Visually verified regardless of confidence.
3. WHEN the override verdict is `not_fixed` THE SYSTEM SHALL set Unresolved.
4. WHEN the override verdict is `inconclusive` THE SYSTEM SHALL set Requires human review. The override reason SHALL also be saved as a task note.
5. THE SYSTEM SHALL show the effective verdict (override if present, else AI) with an "Overridden" badge and the original verdict and reason.
6. THE SYSTEM SHALL use effective verdicts for the dashboard pass rate.

### Requirement 5: Verification queue

**User Story:** As an inspector, I want one place listing everything waiting for verification, so that I can clear the queue in one site visit.

#### Acceptance Criteria

1. WHEN a user opens `/verification` THE SYSTEM SHALL list the verification queue with status, location, contractor, and original timestamp.
2. THE SYSTEM SHALL show the 10 most recent verdicts with confidence, time, defect link, and reasoning.

### Requirement 6: Before-and-after view (Phase 3)

**User Story:** As a project manager, I want to see the original defect and the repair side by side, so that I can confirm the fix without reading reasoning.

#### Acceptance Criteria

1. WHEN a defect has at least one verification THE SYSTEM SHALL show the original video at the defect timestamp next to the latest follow-up video, stacked on screens narrower than 1024 px.
2. WHEN an evidence thumbnail exists for the defect THE SYSTEM SHALL show it as the "Before" poster image.
3. THE SYSTEM SHALL label the panes "Before" and "After" with their capture dates.
