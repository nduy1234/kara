# Requirements Document: AI Repair Verification Engine

## Introduction

PhantomInspect's main differentiator. An inspector selects a defect, uploads follow-up evidence of the attempted repair (a video or photos), and the system compares it with the original evidence. The result is one of three outcomes with an explanation, confidence, remaining damage, and limitations. Results are saved with their evidence and recorded in the permanent inspection journal.

Verification is visual only. It never certifies building-code compliance, structural safety, electrical safety, or professional inspection approval, and safety-critical repairs always need a person's approval.

Status names follow `repair-coordination`.

## Glossary

- **Original evidence:** the defect's evidence image (the analyzed frame, or a sample illustration for seeded data).
- **Follow-up evidence:** frames extracted from a follow-up video, or uploaded photos, or seeded sample evidence in Demo mode.
- **Outcome:** Visually verified, Unresolved, or Human review required. Distinct from the provider's raw verdict.
- **Safety-critical:** critical severity, exposed wiring, missing materials, or a title mentioning fire, firestop, rated assemblies, guardrails, structure, electrical, gas, egress, smoke, or sprinklers.

## Requirements

### Requirement 1: Select a defect and submit follow-up evidence

**User Story:** As an inspector, I want to pick any defect and upload what the repair looks like now, so that I can check it without walking the whole site again.

#### Acceptance Criteria

1. THE verification workspace SHALL let the user choose any existing task, grouped into "Ready to verify" and "Other tasks (view history only)", and SHALL list the verification queue.
2. THE SYSTEM SHALL accept a follow-up video (MP4, MOV, WebM; up to 8 frames extracted in the browser) or 1–8 photos (JPEG, PNG, WebP, up to 25 MB each, converted to JPEG ≤ 960 px in the browser).
3. IF verification is requested for a task that is not Repair submitted, Verification pending, Unresolved, or Requires human review after an earlier verification THEN THE SYSTEM SHALL respond 409.
4. WHEN evidence is uploaded THE SYSTEM SHALL retrieve the original evidence and store it on the verification as `before`.
5. WHEN evidence is uploaded THE SYSTEM SHALL set Verification pending and record `verification.started`.
6. THE SYSTEM SHALL save the follow-up frames (and video, if any), the source type, and the timestamp with the result.
7. WHEN a result is stored THE SYSTEM SHALL record `verification.completed` in the journal with the outcome, raw verdict, confidence, image count, reasons, and resulting status.
8. IF the comparison fails THEN THE SYSTEM SHALL restore the previous status and record `verification.failed`.
9. IF a verification is already running for the task THEN THE SYSTEM SHALL respond 409, and THE SYSTEM SHALL check the task is still verifiable when the comparison starts.

### Requirement 2: Comparison result

**User Story:** As an inspector, I want an explanation grounded in what is visible, so that I can check the reasoning against the images.

#### Acceptance Criteria

1. THE SYSTEM SHALL send the provider the defect details, the original evidence labeled BEFORE (when it is a real frame), and the follow-up images labeled AFTER 0…n.
2. THE provider result SHALL include: verdict (verified, not_fixed, inconclusive), confidence 0–1, reasoning, same-location judgment (yes, no, unclear), evidence quality (good, partial, poor), best follow-up image index, observations (image index, finding, kind: resolved, remaining damage, new issue, unclear), remaining visible damage, and limitations.
3. IF verdict, confidence, or reasoning is invalid THEN THE SYSTEM SHALL reject the result. Optional fields with invalid values SHALL fall back to safe defaults (unclear, partial, empty lists), and image indexes outside the follow-up SHALL be dropped or clamped.
4. THE prompt SHALL forbid stating or implying code compliance, structural or electrical safety, passing inspection, or approval, and SHALL ask for real limitations.
5. WHEN the provider's text uses compliance, certification, or safety language THE SYSTEM SHALL add a limitation saying it is only a visual observation.

### Requirement 3: Three outcomes

**User Story:** As a project manager, I want a clear outcome, so that I know whether a repair is done, not done, or needs a person.

#### Acceptance Criteria

1. THE SYSTEM SHALL map each result to exactly one outcome:
   - **Visually verified:** the evidence indicates the original visible defect has been addressed.
   - **Unresolved:** the original visible defect remains apparent.
   - **Human review required:** the evidence is insufficient, ambiguous, or inconsistent, or the repair is safety-critical.
2. THE SYSTEM SHALL choose Human review required when the follow-up appears to show a different location, the location cannot be confirmed, the evidence quality is poor, the verdict is inconclusive, or the confidence is below the threshold.
3. OTHERWISE, not_fixed SHALL give Unresolved and verified SHALL give Visually verified, except as in Requirement 4.3.
4. THE task status SHALL follow the outcome: Visually verified, Unresolved, or Requires human review.
5. THE SYSTEM SHALL store the reasons for the outcome and show them.
6. IF a result contradicts itself (verified while listing remaining damage or a new issue, or not_fixed while every observation is resolved) THEN THE SYSTEM SHALL choose Human review required with a reason saying so.

### Requirement 4: Human approval

**User Story:** As the responsible inspector, I want the final say, and I want the system to stop and ask me on safety-critical repairs.

#### Acceptance Criteria

1. WHEN a task is Requires human review after a verification THE SYSTEM SHALL show a human decision panel with "Approve as visually verified" and "Mark unresolved", each requiring a reason.
2. THE inspector SHALL be able to change the outcome of the latest verification at any time; earlier attempts SHALL be read-only (409).
3. WHEN a safety-critical repair's comparison indicates it was addressed THE SYSTEM SHALL set Human review required with `requiresHumanApproval`, and SHALL NOT set Visually verified automatically.
4. IF an inspector marks a safety-critical repair Visually verified, through a verification decision or a manual status change, without acknowledging that PhantomInspect does not certify safety or compliance THEN THE SYSTEM SHALL respond 400.
5. WHEN a decision matches the provider verdict THE SYSTEM SHALL record `verification.approved`; otherwise `verification.overridden`. Both SHALL save the reason as a task note and keep the original provider result.

### Requirement 5: Verification queue and history

**User Story:** As an inspector, I want to see what is waiting and what was tried before.

#### Acceptance Criteria

1. THE queue SHALL list Repair submitted, Verification pending, and Requires human review tasks that have a verification, with status, contractor, timestamp, and a safety-critical flag.
2. THE workspace SHALL list every verification attempt for the selected task and let the user open any of them.
3. THE workspace SHALL show the 10 most recent results across projects with outcome and first reason.

### Requirement 6: Seeded evidence and predictable Demo outcomes

**User Story:** As a judge or new user without AI credentials, I want to see every outcome, clearly labeled as a demonstration.

#### Acceptance Criteria

1. WHEN no AI provider is configured THE SYSTEM SHALL use Demo mode, which does not look at images and labels every result as simulated in the reasoning, limitations, badges, toasts, notices, Phantom copy, and the journal.
2. Demo mode SHALL follow fixed rules: fewer than 2 follow-up images → inconclusive (poor evidence); major severity on the first attempt → not fixed; otherwise → verified (then routed by Requirement 3 and 4).
3. WHEN a sample task is verified in Demo mode THE SYSTEM SHALL offer "Use seeded sample evidence", which uses a labeled "after" illustration as the follow-up.
4. IF sample evidence is requested with a real provider, or for a task from a real inspection, THEN THE SYSTEM SHALL respond 400.
5. THE seed data SHALL include one completed sample verification.

### Requirement 7: Comparison interface

**User Story:** As an inspector, I want to see the change, not just read about it.

#### Acceptance Criteria

1. THE comparison SHALL show original and follow-up images side by side, a wipe slider, and a "Highlight changes" view.
2. THE "Highlight changes" view SHALL overlay a heatmap of pixel differences after brightness normalization, show the share of the image that changed, and state that camera movement also appears as change.
3. THE comparison SHALL show a strip of follow-up images with the provider's clearest image preselected and remaining-damage images marked.
4. THE observations list SHALL link each observation to its follow-up image.
5. THE result panel SHALL show the outcome, confidence with the threshold marker, reasons, reasoning, same-location and evidence-quality judgments, remaining damage, limitations (provider plus standard), and the disclaimer.

### Requirement 8: No certification claims

**User Story:** As the account owner, I want the product to be honest about what a visual check can show.

#### Acceptance Criteria

1. THE SYSTEM SHALL show the disclaimer on the verification workspace and with every result: visual comparison only; not a certification of building-code compliance, structural safety, electrical safety, or professional inspection approval; safety-critical repairs need a qualified person's sign-off.
2. THE SYSTEM SHALL always show the standard limitations with every result.
3. No UI copy, Phantom message, or toast SHALL describe a result as compliant, safe, certified, or approved by PhantomInspect.
