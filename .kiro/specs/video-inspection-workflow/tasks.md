# Implementation Plan: Video Upload and AI Inspection Workflow

- [x] 1. Video storage
  - [x] 1.1 `saveVideo` with MIME/extension allow-list, size and empty checks, UUID file names
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.8_
  - [x] 1.2 `POST /api/inspections` multipart handler with zod field validation
    - _Requirements: 1.1_

- [x] 2. Upload form
  - Client duration read, client size check, phased button labels, auto-analyze, navigate on finish
  - _Requirements: 1.6, 1.7, 2.1, 2.7_

- [x] 3. Analysis service
  - [x] 3.1 Two-phase mutation, 409 when running, 400 when no video
    - _Requirements: 2.2, 2.3, 2.4_
  - [x] 3.2 Store findings, replace only `open` defects on re-run
    - _Requirements: 2.5, 2.6_
  - [x] 3.3 Failure path: `failed`, stored error, 502, video kept
    - _Requirements: 3.1, 3.4_

- [x] 4. Detail page states: run, retry, analyzing notice
  - _Requirements: 3.2, 3.3_

- [x] 5. Inspection list with empty state
  - _Requirements: 4.1, 4.2_

- [x] 6. Provider resolution (`auto`, `gemini`, `mock`)
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 7. Upload progress
  - `uploadWithProgress` (XHR) drives a percentage bar and the processing stepper
  - _Requirements: 2.1_

- [x] 8. Browser frame extraction with de-duplication, live preview, and decode-failure message
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.7_

- [x] 9. Server frame validation and storage (`saveFrames`, `frame:<ms>` fields)
  - _Requirements: 6.5, 6.6_

- [x] 10. Provider-independent AI layer: Gemini (frames), OpenAI-compatible (fetch), Demo mode
  - _Requirements: 2.2, 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 5.8_

- [x] 11. Demo-mode labeling across summary, pages, toasts, and audit
  - _Requirements: 5.5_

- [x] 12. Upload preview, client validation (type, size, empty, 30 min), progress with Cancel, retryable errors
  - _Requirements: 1.7, 1.9, 1.10, 1.11_

- [ ] 13. Validate Gemini on real footage
  - [ ] 13.1 Run 3 walkthrough clips (30–90 s) through Gemini and an OpenAI-compatible model, record findings, latency, and false positives
  - [ ] 13.2 Tune `inspectionPrompt` and the default threshold based on results
  - _Requirements: 2.5, 5.1_

- [x] 14. Integration test: a failing provider leaves the inspection `failed` with the video intact (`tests/integration/analysis.test.ts`, fake OpenAI-compatible server)
  - _Requirements: 3.1, 3.4_

- [x] 15. Upload reliability: declared-size check, no files left after a rejected upload, M4V, complete-JPEG frames (`tests/integration/upload.test.ts`)
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.12, 1.13, 6.5_

- [x] 16. Provider reliability: timeout setting, one retry, plain error messages, refuse missing credentials with 503, restart interrupted analyses (`tests/integration/analysis.test.ts`)
  - _Requirements: 2.3, 2.8, 3.5, 5.4, 5.7_

- [x] 17. Frame extraction: pure planning helpers with unit tests; clamp candidate times; fail cleanly on unreadable stored frames; browser tests with real WebM clips (`tests/unit/frames.test.ts`, `tests/e2e/upload.spec.ts`)
  - _Requirements: 6.1, 6.2, 6.4, 6.8, 6.9_

- [x] 18. Current default Gemini model, retired-name mapping, and unsupported-parameter fallback (`src/lib/ai/models.ts`, `tests/integration/gemini.test.ts`, `analysis.test.ts`)
  - _Requirements: 5.9, 5.10_
