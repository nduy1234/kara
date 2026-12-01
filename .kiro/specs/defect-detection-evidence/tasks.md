# Implementation Plan: Multimodal Defect Detection and Evidence Generation

- [x] 1. Finding schema and enums
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 2. Inspection prompt with visibility rules, severity definitions, and JSON contract
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 3. Demo provider with deterministic catalog-based findings
  - _Requirements: 1.1_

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

- [ ] 8. Evidence thumbnails
  - [ ] 8.1 Add `evidenceImage: string | null` to `Defect`
  - [ ] 8.2 Client frame capture at each timestamp after analysis
  - [ ] 8.3 `POST /api/defects/:id/evidence` (JPEG only, max 1 MB) and media route support for `.jpg`
  - [ ] 8.4 Show thumbnails on gallery cards and punch list rows
  - _Requirements: 4.1, 6.1_

- [ ] 9. Timeline markers under the evidence player
  - _Requirements: 4.1_

- [ ] 10. Unit tests for `FindingSchema` and Demo provider determinism
  - _Requirements: 1.3, 1.5_
