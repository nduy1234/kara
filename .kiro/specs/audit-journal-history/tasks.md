# Implementation Plan: Living Inspection Record and Journal

- [x] 1. Event model with categories, links, media, and hash chain; `appendEvent` as the only writer
  - _Requirements: 1.1, 1.2, 1.3, 1.8, 2.3_

- [x] 2. Evidence and upload hashing; original evidence events; categorized task changes; unresolved events
  - _Requirements: 1.4, 1.5, 1.6, 1.7_

- [x] 3. Store-level append-only guard applied before every save
  - _Requirements: 2.1, 2.2_

- [x] 4. Integrity check in the UI and independent `scripts/verify-journal.mjs`; CI tamper test
  - _Requirements: 2.4, 2.5_

- [x] 5. v4 → v5 migration: chain legacy events, convert overrides to decisions, record `system.migrated`
  - _Requirements: 2.6, 3.5_

- [x] 6. Append-only verification decisions and effective outcome; history shown in results and reports
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 7. Analysis history and superseding instead of deleting
  - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 8. Final status derivation, closed and reopened events, shared status badge
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 9. Journal timeline, combined URL filters, category counts, paging, API filters, CSV export
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 10. Project record pages
  - _Requirements: 6.5_

- [x] 11. PDF reports for projects and inspections, journaled with SHA-256; rasterized sample images
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

- [x] 12. Unit tests for `assertAppendOnly`, `recordStatus`, `kindFor`, and `pdfSafe` (`tests/unit/integrity.test.ts`, `journal.test.ts`, `pdf.test.ts`)
  - _Requirements: 2.2, 5.1, 1.6_

- [x] 14. Refuse a corrupt database file instead of reseeding over it (`tests/integration/journal-report.test.ts`)
  - _Requirements: 2.7_

- [ ] 13. Anchor the head hash outside the database (for example, a signed daily digest) so a full rewrite of the file is also detectable
  - _Requirements: 2.3_
