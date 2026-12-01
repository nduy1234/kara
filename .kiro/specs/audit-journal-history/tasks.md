# Implementation Plan: Audit Journal and Inspection History

- [x] 1. `recordAudit` inside every mutation and the event catalog
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 2. Read-only `GET /api/audit` with zod-validated query
  - _Requirements: 2.1, 2.2, 3.7_

- [x] 3. `/audit` page with type filter, record links, inspection history table
  - _Requirements: 3.1, 3.2, 3.3, 4.1_

- [x] 4. Per-record journals on inspection and defect pages, dashboard feed
  - _Requirements: 3.4, 3.5, 3.6_

- [ ] 5. Tamper-evident hash chain
  - [ ] 5.1 Add `prevHash` / `hash`, compute in `recordAudit`, migrate existing events on load
    - _Requirements: 2.3_
  - [ ] 5.2 `verifyAuditChain` and status in the audit page header
    - _Requirements: 2.4_
  - [ ] 5.3 Unit test: tampered message is detected
    - _Requirements: 2.4_

- [ ] 6. Journal CSV export
  - _Requirements: 5.1_
