# Implementation Plan: Application Architecture and Database Design

- [x] 1. Project setup
  - Next.js 16, React 19, TypeScript strict, Tailwind v4, zod, lucide-react, committed `package-lock.json`
  - _Requirements: 1.1_

- [x] 2. Domain layer
  - [x] 2.1 Entity types and enums in `lib/domain/types.ts`
    - _Requirements: 3.1, 3.2_
  - [x] 2.2 zod schemas for API input and AI output in `lib/domain/schemas.ts`
    - _Requirements: 1.1_
  - [x] 2.3 Status rules in `lib/domain/status.ts`
    - _Requirements: 1.1_

- [x] 3. JSON store
  - [x] 3.1 `readDb` / `mutateDb` with serialized queue and atomic rename
    - _Requirements: 2.1, 2.4, 2.5, 2.6, 5.1_
  - [x] 3.2 Seed data on first run, `.data/` in `.gitignore`, uploads in `${DATA_DIR}/uploads/`
    - _Requirements: 2.2, 2.3, 2.7_

- [x] 4. Services and API routes for every resource, with `route()` error mapping
  - _Requirements: 1.2, 1.3, 1.4, 3.3, 3.4, 3.5_

- [x] 5. `AIProvider` interface with Gemini and Demo implementations in `lib/ai`
  - _Requirements: 1.5_

- [x] 6. Document the relational schema the JSON collections map to (design.md)
  - _Requirements: 5.2_

- [x] 7. Release the write lock during AI calls (two-phase mutation in analyze and verify)
  - _Requirements: 4.1, 4.2_

- [x] 8. Store tests (`tests/integration/store.test.ts`)
  - [x] 8.1 Concurrent mutations both persist
    - _Requirements: 2.4_
  - [x] 8.2 Throwing mutator leaves `db.json` unchanged
    - _Requirements: 2.5_

- [x] 9. Recover inspections stuck in `analyzing` after a server restart
  - Done differently: an in-process job registry (`src/lib/jobs.ts`) knows which analyses are really running, so an `analyzing` inspection with no running job can simply be analyzed again; the interruption is journaled (`tests/integration/analysis.test.ts`)
  - _Requirements: 4.2_

- [x] 10. Docker image, Render Blueprint, hosted-demo notice, upload-limit setting, proxy-safe same-origin check, and a CI job that tests the container under free-tier limits (`Dockerfile`, `render.yaml`, `scripts/deploy-check.mjs`, `.github/workflows/ci.yml`)
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [x] 11. Deploy the public demo with the repository owner's Render account (https://phantominspect.onrender.com), add its URL to the README, and check it daily from GitHub Actions (`.github/workflows/deploy-check.yml`)
  - _Requirements: 6.2_

