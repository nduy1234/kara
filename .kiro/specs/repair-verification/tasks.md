# Implementation Plan: AI Repair Verification Engine

- [x] 1. Defect picker and verification queue in the workspace
  - _Requirements: 1.1, 5.1_

- [x] 2. Follow-up evidence as video or photos, converted to frames in the browser
  - _Requirements: 1.2_

- [x] 3. `verifyRepair`: status checks, stored before/after evidence, pending state, rollback on failure, journal entries
  - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

- [x] 4. Structured comparison prompt, schema with safe fallbacks, index clamping, compliance-language guard
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 5. `decideOutcome` with three outcomes, reasons, and status mapping
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 6. Safety-critical detection, human approval panel, acknowledgment on both approval paths, latest-only decisions
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 7. Verification history and recent results
  - _Requirements: 5.2, 5.3_

- [x] 8. Demo rules, seeded sample evidence and verification, refusals outside Demo mode
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 9. `ComparisonViewer`: side by side, slider, change heatmap, follow-up strip, linked observations
  - _Requirements: 7.1, 7.2, 7.3, 7.4_

- [x] 10. `VerificationResult` and disclaimer on every result
  - _Requirements: 7.5, 8.1, 8.2, 8.3_

- [x] 11. Unit tests for `decideOutcome`, `isSafetyCritical`, `complianceLanguageWarning`, and `validateVerification` (`tests/unit/verification.test.ts`, `validate.test.ts`)
  - _Requirements: 2.3, 2.5, 3.2, 4.3_

- [x] 13. Conflicting results go to human review; one verification per task at a time (`tests/unit/verification.test.ts`, `tests/integration/verification.test.ts`)
  - _Requirements: 1.8, 1.9, 3.6_

- [ ] 12. Validate the prompt on real before/after pairs with Gemini and an OpenAI-compatible model; tune the threshold
  - _Requirements: 2.1, 2.4_
