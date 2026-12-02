# Implementation Plan: User Experience, Accessibility, and Responsive Design

- [x] 1. Design tokens and UI primitives
  - _Requirements: 5.1, 5.2, 5.3_

- [x] 2. App shell: desktop sidebar, mobile top bar and drawer, active link state
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 3. Page headers, responsive grids, scrollable tables, 16:9 video
  - _Requirements: 1.5, 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 4. Busy, error, live-region, and empty states on all forms and lists
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 5. Labels, aria attributes, focus outline, text-labeled badges, table headers
  - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.6_

- [x] 6. Accessibility completion
  - [x] 6.1 Skip-to-content link
    - _Requirements: 4.7_
  - [x] 6.2 Escape closes mobile menu and restores focus
    - _Requirements: 4.8_
  - [x] 6.3 Reduced-motion variants
    - _Requirements: 4.9_
  - [x] 6.4 Contrast check of all badge tones and `slate-400` text; replace any below 4.5:1
    - _Requirements: 4.4_

- [x] 7. `app/loading.tsx` skeleton and `app/error.tsx` boundary
  - _Requirements: 3.5, 3.6_

- [x] 8. Responsive verification
  - CI screenshots every screen at 390, 820, and 1440 px and fails on horizontal page scroll
  - _Requirements: 2.1_

- [x] 9. axe-core scan of every route in CI (`tests/e2e/a11y.spec.ts`); brand fills darkened to 6.1:1, label-in-name fixes
  - _Requirements: 4.1, 4.2, 4.4, 4.10_

- [x] 10. Arrow-key tab lists (`src/lib/a11y.ts`) and a tablet viewport (820 px) in the page checks
  - _Requirements: 4.11, 2.1_
