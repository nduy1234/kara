# Requirements Document: Video Upload and AI Inspection Workflow

## Introduction

Covers uploading a walkthrough video, extracting representative frames, running analysis through a provider-independent AI layer, and the inspection lifecycle (`uploaded → analyzing → completed | failed`). What the AI returns and how findings are shown is in `defect-detection-evidence`.

## Requirements

### Requirement 1: Upload a walkthrough video

**User Story:** As a field inspector, I want to upload a phone or body-cam walkthrough with basic context, so that the AI can inspect it.

#### Acceptance Criteria

1. WHEN the inspector submits the upload form with a title (1–120 characters), a project, an optional location (up to 200 characters), and a video file THE SYSTEM SHALL store the video and create an inspection with status `uploaded`.
2. WHEN the file's MIME type is `video/mp4`, `video/quicktime`, `video/x-m4v`, or `video/webm`, or its extension is `.mp4`, `.mov`, `.m4v`, or `.webm`, THE SYSTEM SHALL accept it.
3. IF the file type is anything else THEN THE SYSTEM SHALL respond 400 with "Unsupported file type. Upload an MP4, MOV, or WebM video." and store nothing.
4. IF the file is larger than the `maxUploadMb` setting (default 100) THEN THE SYSTEM SHALL respond 413 and store nothing.
5. IF the file is empty THEN THE SYSTEM SHALL respond 400.
6. WHEN the browser can read the video's duration THE SYSTEM SHALL send it with the upload and store it as `durationSec`.
7. WHEN the browser detects the file has the wrong type, is empty, is over the size limit, or is longer than 30 minutes THE SYSTEM SHALL show the error before uploading.
9. WHEN a file is chosen THE SYSTEM SHALL show a video preview with playback controls before upload.
10. WHILE the video and frames upload THE SYSTEM SHALL show upload progress and a Cancel button that aborts the upload.
11. IF the upload fails or the request is malformed THEN THE SYSTEM SHALL show the server's message and let the user retry without choosing the file again.
8. THE SYSTEM SHALL name the stored file `<uuid>.<ext>` and never use the client's file name on disk.
12. IF an upload's declared `Content-Length` exceeds the video limit plus room for 24 frames THEN THE SYSTEM SHALL respond 413 before reading the body.
13. IF any part of an upload is rejected THEN THE SYSTEM SHALL leave no stored files: the video is checked before any frame is written.

### Requirement 2: Run AI analysis

**User Story:** As a field inspector, I want analysis to start right after upload, so that I get findings without extra clicks.

#### Acceptance Criteria

1. WHEN an upload succeeds from the upload form THE SYSTEM SHALL start analysis immediately and show "Uploading video…" then "AI is inspecting the video…".
2. WHEN analysis starts THE SYSTEM SHALL set the inspection status to `analyzing`, clear any previous error, and send the stored frames (not the full video) to the active provider.
3. IF analysis is already running for the inspection THEN THE SYSTEM SHALL respond 409.
4. IF the inspection has no video THEN THE SYSTEM SHALL respond 400.
5. WHEN analysis succeeds THE SYSTEM SHALL store each finding as a defect with status `open`, set status `completed`, and store the provider name, model, summary, and `analyzedAt`.
6. WHEN analysis is re-run on a completed inspection THE SYSTEM SHALL replace its defects that are still `open` and keep defects that have moved past `open`.
7. WHEN analysis finishes, successfully or not, THE SYSTEM SHALL navigate to the inspection detail page.
8. IF an inspection is `analyzing` but no analysis for it is running in the server (for example after a restart) THEN THE SYSTEM SHALL allow analysis to start again and journal that the earlier run was interrupted.

### Requirement 3: Handle analysis failure

**User Story:** As a field inspector, I want a clear message and a retry when analysis fails, so that a flaky network or AI error does not lose my upload.

#### Acceptance Criteria

1. IF the AI provider throws or returns output that fails schema validation THEN THE SYSTEM SHALL set status `failed`, store the error message (max 500 characters), and respond 502.
2. WHEN an inspection is `failed` THE SYSTEM SHALL show the error and a "Retry analysis" button on the detail page.
3. WHEN an inspection is `uploaded` THE SYSTEM SHALL show a "Run AI analysis" button on the detail page.
4. WHEN analysis fails THE SYSTEM SHALL keep the uploaded video so it can be retried.
5. THE SYSTEM SHALL wait at most `AI_TIMEOUT_SEC` (default 180 s) for a provider response, SHALL retry once after a rate limit, a 5xx response, or a dropped connection, SHALL NOT retry other client errors or timeouts, and SHALL describe timeouts and unreachable providers in plain words without stack traces.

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
4. WHEN provider mode is `gemini` and no key is set THE SYSTEM SHALL refuse analysis and verification with 503 and a message naming `GEMINI_API_KEY` and Demo mode, before changing the inspection or task.
5. WHEN Demo mode produces results THE SYSTEM SHALL label them as simulated in the inspection summary, the findings header, a visible notice on inspection, defect, and verification pages, toasts, and the audit journal, and SHALL NOT describe them as AI analysis.
6. WHEN provider mode is `auto` and only `OPENAI_API_KEY` is set THE SYSTEM SHALL use the OpenAI-compatible provider with the configured model and `OPENAI_BASE_URL`.
7. WHEN provider mode is `openai` and no key is set THE SYSTEM SHALL refuse analysis and verification with 503 and a message naming `OPENAI_API_KEY` and Demo mode, before changing the inspection or task.
8. THE SYSTEM SHALL call every AI provider from the server only. API keys SHALL come from environment variables and SHALL NOT be sent to the browser.
9. THE default Gemini model SHALL be one Google currently supports (`gemini-3.8-flash`; `gemini-2.5-flash` was shut down on 1 December 2026), and WHEN Settings name a retired Gemini model THE SYSTEM SHALL use the replacement and say so in the provider status.
10. IF an OpenAI-compatible endpoint rejects `temperature` or `response_format` as unsupported (for example a reasoning model) THEN THE SYSTEM SHALL send the request again without that parameter.

### Requirement 6: Frame extraction

**User Story:** As an inspector, I want the app to pick representative frames from my video, so that the AI sees the important moments and every finding has a still image as evidence.

#### Acceptance Criteria

1. WHEN a video is chosen THE SYSTEM SHALL decode it in the browser and extract up to 24 JPEG frames (up to 960 px wide) with their timestamps, spread across the whole video.
2. WHEN consecutive candidate frames are nearly identical THE SYSTEM SHALL skip the duplicate so the frames represent different views, but SHALL NOT leave a gap longer than 1.5 × (duration ÷ 24) between kept frames.
3. WHILE frames are extracted THE SYSTEM SHALL show progress and the frames as they are captured.
4. IF the browser cannot decode the video (for example HEVC MOV outside Safari) THEN THE SYSTEM SHALL say so and suggest exporting as H.264 MP4 or using Safari.
5. WHEN frames are uploaded THE SYSTEM SHALL require 1–24 frames, each a complete JPEG (starting `FF D8 FF` and ending `FF D9`) under 1.5 MB with a non-negative timestamp no later than the video duration plus one second, and SHALL reject the upload otherwise.
6. THE SYSTEM SHALL store frames as `<uuid>.jpg` in time order on the inspection.
7. WHEN a follow-up verification video is chosen THE SYSTEM SHALL extract up to 8 frames the same way.
8. THE SYSTEM SHALL keep every candidate frame time inside the video (never negative, never past the end), including for clips shorter than 50 ms.
9. IF a stored frame is missing, unreadable, or not a complete JPEG when analysis runs THEN THE SYSTEM SHALL fail the analysis with a message that names the frame and no server path, and SHALL send nothing to the provider.
