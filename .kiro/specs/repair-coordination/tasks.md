# Implementation Plan: Autonomous Repair Coordination

- [x] 1. Task fields, status set, transition table, and v2 → v3 migration
  - _Requirements: 1.2, 2.1, 2.2_

- [x] 2. Convert findings to tasks after analysis with stored suggestions and audit events
  - _Requirements: 1.1, 1.3, 1.4, 1.5_

- [x] 3. Status rules: verification-only states, reasons for human decisions and dismissal, failure rollback
  - _Requirements: 2.3, 2.4, 2.5, 2.6_

- [x] 4. Approval endpoint and `TaskReview` with pre-filled, labeled suggestions
  - _Requirements: 3.1, 3.2, 3.6_

- [x] 5. `TaskControls`: contractor, deadline, priority, severity, corrective action, status moves with reasons
  - _Requirements: 3.3, 3.4_

- [x] 6. Notes endpoint and thread
  - _Requirements: 3.5_

- [x] 7. Coordinator functions and read-only plan API
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 8. `/coordinator` page with select → review → confirm suggestions and overdue drafts
  - _Requirements: 4.6, 5.2, 5.4, 5.5_

- [x] 9. Reminder drafts only (copy / open in own email app), no sending, no audit side effects
  - _Requirements: 5.1_

- [x] 10. No assignment without inspector action, enforced in services and covered by smoke checks
  - _Requirements: 5.3_

- [x] 11. Unit tests for `recommendPriority`, `suggestContractor`, `nextAction`, and the transition table (`tests/unit/coordinator.test.ts`, `status.test.ts`)
  - _Requirements: 2.2, 4.1, 4.3, 4.4_

- [ ] 12. Contractor portal so contractors can mark repairs submitted themselves (needs authentication)
  - _Requirements: 2.2_
