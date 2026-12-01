# Implementation Plan: Autonomous Punch-List Generation and Repair Coordination

- [x] 1. Punch list page with filters, overdue highlighting, evidence links
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 2. CSV export with formula-injection protection
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 3. Status allow-list and `updateDefect` rules
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 4. Contractor directory and create form
  - _Requirements: 4.1, 4.2, 4.3_

- [x] 5. Assignment with due date, auto-move to `assigned`
  - _Requirements: 5.1, 5.2, 5.3_

- [x] 6. Unassign moves Assigned / In progress back to Awaiting review
  - Update `updateDefect` step 1 and add a smoke check
  - _Requirements: 5.4_

- [x] 7. Suggested assignment (see repair-coordination)
  - [x] 7.1 `suggestContractor` and `suggestDueDate` in `lib/domain/suggest.ts`
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 7.2 Pre-fill `DefectActions` with suggestions and label them "Suggested"
    - _Requirements: 6.1, 6.3, 6.5_
  - [x] 7.3 Explicit select → review → confirm via `POST /api/coordinator/apply` (replaces "Assign all suggested")
    - _Requirements: 6.4, 6.5_

- [x] 8. Unit tests: transition table, `csvCell`, suggestion functions (`tests/unit/status.test.ts`, `csv.test.ts`, `coordinator.test.ts`)
  - _Requirements: 2.3, 2.4, 3.1, 6.1, 6.3_
