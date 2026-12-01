# Implementation Plan: Multimodal Defect Detection and Evidence Generation

- [x] 1. Finding schema, engine categories, keyword category mapping, frame index validation
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

- [x] 2. Frame-based inspection prompt with category definitions, severity rules, and JSON contract
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 3. Demo mode with a seven-category catalog on real frames, labeled as simulated; seeded sample illustrations
  - _Requirements: 1.1, 4.4, 4.8_

- [x] 4. Confidence threshold applied at read time
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 5. Evidence playback
  - [x] 5.1 `EvidencePlayer` seek-and-play list
    - _Requirements: 4.1, 4.5_
  - [x] 5.2 Defect detail video with media fragment start time
    - _Requirements: 4.2, 4.4_
  - [x] 5.3 Range-capable media route
    - _Requirements: 4.3_

- [x] 6. Inspector review controls: severity, dismiss, reopen, verified lock
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 7. Defect gallery with URL filters and severity sort
  - _Requirements: 6.1, 6.2, 6.3_

- [x] 8. Evidence images from analyzed frames on every surface, neighbouring frames on the defect page
  - _Requirements: 4.1, 4.6, 4.7, 6.1_

- [x] 9. Timeline markers under the evidence player
  - _Requirements: 4.1_

- [x] 10. Unit tests for `FindingSchema`, `normalizeCategory`, and Demo provider determinism (`tests/unit/validate.test.ts`, `demo-inspection.test.ts`)
  - _Requirements: 1.3, 1.5, 1.7_

- [x] 11. Skip duplicate findings within a response and against live tasks (`src/lib/domain/findings.ts`, `tests/unit/findings.test.ts`, `tests/integration/analysis.test.ts`)
  - _Requirements: 1.8_
