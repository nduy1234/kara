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

- [ ] 7. Upload progress
  - Replace `fetch` with `XMLHttpRequest` in the upload form to show a percentage bar during upload
  - _Requirements: 2.1_

- [ ] 8. Validate Gemini on real footage
  - [ ] 8.1 Run 3 walkthrough clips (30–90 s) through Gemini, record findings, latency, and false positives
  - [ ] 8.2 Tune `inspectionPrompt` and the default threshold based on results
  - _Requirements: 2.5, 5.1_

- [ ] 9. Unit test: failing provider stub leaves inspection `failed` with the video intact
  - _Requirements: 3.1, 3.4_
