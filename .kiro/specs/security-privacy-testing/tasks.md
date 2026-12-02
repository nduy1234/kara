# Implementation Plan: Security, Privacy, and Testing

- [x] 1. Secrets handling: `env.ts` server-only, `.env.example`, `.gitignore`, boolean key status
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. zod validation on every route, UUID IDs, model-name pattern, 400 issue list
  - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 3. Upload naming and media file-name validation
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 4. Security headers, no `X-Powered-By`, generic 500, CSV formula protection
  - _Requirements: 4.1, 4.2, 4.3, 4.5_

- [x] 5. Only frames leave the server, from the server; Demo mode sends nothing externally; prompt limited to defects
  - _Requirements: 5.1, 5.2, 5.3, 5.5_

- [x] 6. README limitations section (no auth, local storage)
  - _Requirements: 6.1, 6.2_

- [x] 7. CI with build, typecheck, and end-to-end smoke test
  - _Requirements: 7.1, 7.2, 7.3, 7.5_

- [x] 8. README note on AI provider data-use terms
  - _Requirements: 5.4_

- [x] 9. Video magic-byte check (`hasVideoSignature` in `src/lib/files.ts`; `tests/unit/http.test.ts`, `tests/integration/upload.test.ts`)
  - _Requirements: 2.5_

- [x] 10. Content-Security-Policy header (`next.config.ts`; checked in `tests/e2e/pages.spec.ts`, and every browser test fails on CSP violations)
  - _Requirements: 4.4_

- [x] 11. Decide inspection deletion: not supported, because the record is permanent (README Limitations)
  - _Requirements: 5.6_

- [x] 12. Unit tests in CI
  - [x] 12.1 `node:test` runner (`tsconfig.test.json`, `scripts/run-tests.mjs`, `npm run test:unit`), CI step
  - [x] 12.2 Tests listed in the design's unit test layout (store queue and rollback still to add)
  - _Requirements: 7.4_

- [x] 13. Integration and browser test suites, coverage in CI, related-test hooks (`tests/integration/`, `tests/e2e/`, `scripts/test-related.mjs`, `.kiro/hooks/test-on-save.json`)
  - _Requirements: 7.6, 7.7_

- [x] 14. Same-origin check for writes, JSON body handling, model-name paths, provider error redaction (`src/lib/http.ts`, `tests/unit/http.test.ts`, `tests/integration/api-security.test.ts`)
  - _Requirements: 1.5, 2.4, 2.6, 2.7_

- [x] 15. ESLint (`eslint.config.mjs`, `npm run lint`) and `npm audit --omit=dev` in CI
  - _Requirements: 7.8_
