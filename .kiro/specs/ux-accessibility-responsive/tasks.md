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

- [ ] 6. Accessibility completion
  - [ ] 6.1 Skip-to-content link
    - _Requirements: 4.7_
  - [ ] 6.2 Escape closes mobile menu and restores focus
    - _Requirements: 4.8_
  - [ ] 6.3 Reduced-motion variants
    - _Requirements: 4.9_
  - [ ] 6.4 Contrast check of all badge tones and `slate-400` text; replace any below 4.5:1
    - _Requirements: 4.4_

- [ ] 7. `app/loading.tsx` skeleton and `app/error.tsx` boundary
  - _Requirements: 3.5, 3.6_

- [ ] 8. Responsive verification
  - Screenshot every route at 360, 768, and 1280 px and fix any horizontal page scroll
  - _Requirements: 2.1_

- [ ] 9. axe-core scan of every route in CI
  - _Requirements: 4.1, 4.2, 4.4_
