# Requirements Document: Video Upload and AI Inspection Workflow

## Introduction

Covers uploading a walkthrough video, running AI analysis, and the inspection lifecycle (`uploaded → analyzing → completed | failed`). What the AI returns and how findings are shown is in `defect-detection-evidence`.

## Requirements

### Requirement 1: Upload a walkthrough video

**User Story:** As a field inspector, I want to upload a phone or body-cam walkthrough with basic context, so that the AI can inspect it.

#### Acceptance Criteria

1. WHEN the inspector submits the upload form with a title (1–120 characters), a project, an optional location (up to 200 characters), and a video file THE SYSTEM SHALL store the video and create an inspection with status `uploaded`.
2. WHEN the file's MIME type is `video/mp4`, `video/quicktime`, or `video/webm`, or its extension is `.mp4`, `.mov`, or `.webm`, THE SYSTEM SHALL accept it.
3. IF the file type is anything else THEN THE SYSTEM SHALL respond 400 with "Unsupported file type. Upload an MP4, MOV, or WebM video." and store nothing.
4. IF the file is larger than the `maxUploadMb` setting (default 100) THEN THE SYSTEM SHALL respond 413 and store nothing.
5. IF the file is empty THEN THE SYSTEM SHALL respond 400.
6. WHEN the browser can read the video's duration THE SYSTEM SHALL send it with the upload and store it as `durationSec`.
7. WHEN the browser detects the file is over the size limit THE SYSTEM SHALL show the error before uploading.
8. THE SYSTEM SHALL name the stored file `<uuid>.<ext>` and never use the client's file name on disk.

### Requirement 2: Run AI analysis

**User Story:** As a field inspector, I want analysis to start right after upload, so that I get findings without extra clicks.

#### Acceptance Criteria

1. WHEN an upload succeeds from the upload form THE SYSTEM SHALL start analysis immediately and show "Uploading video…" then "AI is inspecting the video…".
2. WHEN analysis starts THE SYSTEM SHALL set the inspection status to `analyzing` and clear any previous error.
3. IF analysis is already running for the inspection THEN THE SYSTEM SHALL respond 409.
4. IF the inspection has no video THEN THE SYSTEM SHALL respond 400.
5. WHEN analysis succeeds THE SYSTEM SHALL store each finding as a defect with status `open`, set status `completed`, and store the provider name, model, summary, and `analyzedAt`.
6. WHEN analysis is re-run on a completed inspection THE SYSTEM SHALL replace its defects that are still `open` and keep defects that have moved past `open`.
7. WHEN analysis finishes, successfully or not, THE SYSTEM SHALL navigate to the inspection detail page.

### Requirement 3: Handle analysis failure

**User Story:** As a field inspector, I want a clear message and a retry when analysis fails, so that a flaky network or AI error does not lose my upload.

#### Acceptance Criteria

1. IF the AI provider throws or returns output that fails schema validation THEN THE SYSTEM SHALL set status `failed`, store the error message (max 500 characters), and respond 502.
2. WHEN an inspection is `failed` THE SYSTEM SHALL show the error and a "Retry analysis" button on the detail page.
3. WHEN an inspection is `uploaded` THE SYSTEM SHALL show a "Run AI analysis" button on the detail page.
4. WHEN analysis fails THE SYSTEM SHALL keep the uploaded video so it can be retried.

### Requirement 4: Inspection list

**User Story:** As a project manager, I want to see all inspections, so that I can find past walkthroughs.

#### Acceptance Criteria

1. WHEN a user opens `/inspections` THE SYSTEM SHALL list inspections newest first with title, project, location, date, non-dismissed defect count, provider, and status.
2. WHEN there are no inspections THE SYSTEM SHALL show an empty state that points to the upload form.

### Requirement 5: Provider selection

**User Story:** As an operator, I want analysis to use the right AI engine automatically, so that the demo works with or without a key.

#### Acceptance Criteria

1. WHEN provider mode is `auto` and `GEMINI_API_KEY` is set THE SYSTEM SHALL use Gemini with the configured model.
2. WHEN provider mode is `auto` and no key is set THE SYSTEM SHALL use Demo AI.
3. WHEN provider mode is `mock` THE SYSTEM SHALL use Demo AI.
4. WHEN provider mode is `gemini` and no key is set THE SYSTEM SHALL fail analysis with "GEMINI_API_KEY is not configured."
