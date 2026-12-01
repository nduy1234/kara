# Requirements Document: Multimodal Defect Detection and Evidence Generation

## Introduction

Defines what the AI must return for each finding, how confidence is applied, and how the inspector sees the evidence. Evidence means the exact moment in the source video where the defect is visible.

## Requirements

### Requirement 1: Finding content

**User Story:** As an inspector, I want each finding to be specific and actionable, so that a contractor can fix it without asking questions.

#### Acceptance Criteria

1. THE SYSTEM SHALL store each finding with title (1–120 chars), description (1–1000 chars), category, severity, location (up to 200 chars), `timestampSec` (≥ 0), confidence (0–1), and recommendation (up to 1000 chars).
2. THE SYSTEM SHALL restrict category to `structural`, `electrical`, `plumbing`, `finishes`, `fire_safety`, `envelope`, `mechanical`, `safety`, `other`.
3. WHEN the AI returns an unknown category THE SYSTEM SHALL store it as `other`.
4. THE SYSTEM SHALL restrict severity to `critical`, `major`, `minor`.
5. IF the AI returns an unknown severity, a missing title, or a confidence outside 0–1 THEN THE SYSTEM SHALL reject the whole analysis result.
6. THE SYSTEM SHALL accept at most 100 findings per analysis.

### Requirement 2: Detection prompt rules

**User Story:** As an inspector, I want the AI to report only what it can see, so that I am not chasing guesses.

#### Acceptance Criteria

1. THE inspection prompt SHALL instruct the model to report only visible defects and merge repeat sightings of the same defect.
2. THE inspection prompt SHALL define severity: critical = life safety, fire rating, structural, or active water intrusion; major = code or functional issue to fix before turnover; minor = cosmetic or finish quality.
3. THE inspection prompt SHALL ask for the timestamp of the frame where the defect is most clearly visible.
4. THE inspection prompt SHALL include the inspection title, location, and the `inspectionFocus` setting.
5. THE inspection prompt SHALL require JSON output with `summary` and `findings`.

### Requirement 3: Confidence threshold

**User Story:** As an inspector, I want low-confidence findings held back, so that the punch list stays credible.

#### Acceptance Criteria

1. WHEN a finding's confidence is below `confidenceThreshold` (default 0.6) THE SYSTEM SHALL mark it `belowThreshold` and exclude it from the punch list and its CSV export.
2. WHEN the inspector views an inspection THE SYSTEM SHALL show all its findings, with below-threshold findings dimmed and labeled "below threshold".
3. WHEN the inspector checks "Include low confidence" on `/defects` THE SYSTEM SHALL include below-threshold findings.
4. WHEN the threshold setting changes THE SYSTEM SHALL apply it to existing findings on the next page load.

### Requirement 4: Video evidence

**User Story:** As an inspector, I want to jump straight to the moment a defect appears, so that I can confirm it in seconds.

#### Acceptance Criteria

1. WHEN the inspector clicks a finding's timestamp on the inspection page THE SYSTEM SHALL seek the video to that second and start playback.
2. WHEN the inspector opens a defect detail page THE SYSTEM SHALL load the source video starting at the defect's timestamp.
3. WHEN the browser requests the video with a `Range` header THE SYSTEM SHALL respond 206 with the requested bytes, so seeking works without downloading the whole file.
4. WHEN a defect belongs to a sample inspection with no video THE SYSTEM SHALL show a placeholder that explains no video is attached.
5. THE SYSTEM SHALL display timestamps as `m:ss`.
6. WHEN an analyzed inspection with video is opened THE SYSTEM SHALL capture a still frame at each defect timestamp that has none, store it as a JPEG evidence image, and show it on findings, gallery cards, the punch list, and the verification "Before" pane.
7. WHEN the browser cannot decode the video THE SYSTEM SHALL skip frame capture without an error and keep timestamp playback working.

### Requirement 5: Inspector review

**User Story:** As an inspector, I want to correct the AI, so that the punch list reflects my professional judgment.

#### Acceptance Criteria

1. WHEN the inspector changes a defect's severity THE SYSTEM SHALL save it and record an audit event with old and new values.
2. WHEN the inspector dismisses an `open`, `assigned`, or `in_progress` defect THE SYSTEM SHALL set it to `dismissed` and remove it from the punch list.
3. WHEN the inspector reopens a dismissed defect THE SYSTEM SHALL set it back to `open`.
4. WHEN a defect is `verified` THE SYSTEM SHALL disable severity and assignment edits.

### Requirement 6: Defect gallery

**User Story:** As a project manager, I want to browse all findings with filters, so that I can spot patterns across inspections.

#### Acceptance Criteria

1. WHEN a user opens `/defects` THE SYSTEM SHALL show cards with severity, timestamp, title, description, location, status, category, and confidence.
2. WHEN filters for status, severity, or project are applied THE SYSTEM SHALL keep them in the URL query string.
3. THE SYSTEM SHALL sort defects by severity (critical first), then newest first.
