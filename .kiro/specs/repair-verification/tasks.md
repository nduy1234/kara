# Implementation Plan: Before-and-After Repair Verification

- [x] 1. Verification upload endpoint and `VerifyForm`
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. Verification prompt and `VerificationResultSchema`
  - _Requirements: 2.1, 2.2, 2.3_

- [x] 3. `verifyRepair` service with failure audit
  - _Requirements: 2.4, 2.5_

- [x] 4. `statusAfterVerdict` rule and audit messages
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 5. Override endpoint, `OverrideForm`, effective verdict display and pass rate
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [x] 6. `/verification` queue and recent verdicts
  - _Requirements: 5.1, 5.2_

- [x] 7. Before / After component on the defect page and verification workspace
  - [x] 7.1 `BeforeAfter` client component, responsive grid
    - _Requirements: 6.1, 6.3_
  - [x] 7.2 Use evidence thumbnail as poster (depends on defect-detection-evidence task 8)
    - _Requirements: 6.2_

- [x] 8. Frame-based before/after verification (BEFORE evidence frame + AFTER follow-up frames) and Demo-mode labeling
  - _Requirements: 1.3, 2.1, 2.4, 2.6_

- [ ] 9. Unit tests for `statusAfterVerdict`
  - _Requirements: 3.1, 3.2, 3.3, 3.4_
