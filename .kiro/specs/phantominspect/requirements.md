# PhantomInspect — Requirements

**Tagline:** From Construction Video to Verified Repairs.
**Deadline:** December 4, 2026, 2:00 PM PT (Kiro hackathon).

## Problem

Construction inspectors walk a site, take notes and photos, then spend hours writing punch lists. Contractors fix items, and someone has to walk the site again to confirm each repair. Evidence is scattered, and nobody can easily prove what was found, who fixed it, and how it was confirmed.

## Goal

An inspector uploads a walkthrough video. Multimodal AI finds visible defects and ties each one to a timestamp in the video. The inspector reviews the findings, turns them into a punch list, and assigns items to contractors. When a contractor reports a fix, the inspector uploads a short follow-up video and AI judges whether the repair is complete. Every step is written to an audit journal.

## Users

| Role | Needs |
|------|-------|
| Inspector (primary demo user) | Upload video, review AI findings, manage punch list, verify repairs |
| Project manager / executive | See open risk, progress, and contractor performance at a glance |
| Contractor (represented, not logged in) | Receive assignments, mark items ready for verification |

## Scope for the hackathon demo

In scope: single workspace, no login, local persistence, one real AI provider (Gemini) plus a deterministic demo provider that works offline without a key.

Out of scope: authentication and roles, multi-tenant data, contractor portal, email/SMS notifications, cloud object storage, background job queues, mobile apps.

## Functional requirements

Each requirement uses EARS phrasing. IDs are referenced from `design.md` and `tasks.md`.

### R1. Executive Dashboard
- R1.1 The system shall show counts of inspections, open defects, defects awaiting verification, and verified repairs.
- R1.2 The system shall show open defects broken down by severity (critical, major, minor).
- R1.3 The system shall show the verification pass rate and per-contractor open workload.
- R1.4 The system shall show the most recent audit events.

### R2. AI Video Inspection
- R2.1 When the inspector submits a video (MP4, MOV, or WebM, up to the configured size limit) with a title, project, and location, the system shall store it and create an inspection with status `uploaded`.
- R2.2 When the inspector starts analysis, the system shall send the video to the configured AI provider and set status `analyzing`.
- R2.3 When analysis succeeds, the system shall store each finding as a defect and set status `completed`.
- R2.4 If analysis fails, the system shall set status `failed`, store the error message, and allow a retry.
- R2.5 If the upload has an unsupported type or exceeds the size limit, the system shall reject it with a clear message and store nothing.

### R3. Defect Detection and Evidence
- R3.1 Each defect shall include title, description, category, severity, location, video timestamp, AI confidence (0–1), and a recommended fix.
- R3.2 When the inspector opens a defect's evidence, the system shall play the source video starting at the defect timestamp.
- R3.3 The system shall hide findings below the configured confidence threshold from the punch list by default, while keeping them visible in the inspection review marked as low confidence.
- R3.4 The inspector shall be able to edit severity and dismiss a finding as a false positive.

### R4. Punch List Management
- R4.1 The system shall list all non-dismissed defects with filters for status, severity, and project.
- R4.2 Defect status shall follow: `open → assigned → in_progress → ready_for_verification → verified`, with `ready_for_verification → assigned` when a verification fails. The system shall reject other transitions.
- R4.3 The system shall export the filtered punch list as CSV.

### R5. Contractor and Repair Coordination
- R5.1 The inspector shall be able to add contractors with name, company, trade, and email.
- R5.2 The inspector shall be able to assign a defect to a contractor with a due date, which moves it to `assigned`.
- R5.3 The system shall show each contractor's assigned items and flag overdue items.

### R6. AI Repair Verification
- R6.1 For a defect in `ready_for_verification`, the inspector shall be able to upload a follow-up video.
- R6.2 The system shall send the original defect description, original evidence timestamp, and follow-up video to the AI provider and store a verdict of `verified`, `not_fixed`, or `inconclusive` with confidence and reasoning.
- R6.3 When the verdict is `verified` with confidence at or above the threshold, the defect shall move to `verified`. When the verdict is `not_fixed`, the defect shall move back to `assigned`. Otherwise it shall stay in `ready_for_verification` for manual review.
- R6.4 The inspector shall be able to override an AI verdict, and the override shall be recorded.

### R7. Inspection History and Audit Journal
- R7.1 The system shall record an audit event for every create, analysis, status change, assignment, verification, override, and settings change.
- R7.2 Each audit event shall include timestamp, actor, action, entity type, entity id, and a human-readable message.
- R7.3 Audit events shall be append-only. No API shall edit or delete them.
- R7.4 The system shall list past inspections with status, defect count, and date.

### R8. Settings and AI Configuration
- R8.1 The system shall show which AI provider is active and whether a provider API key is configured, without revealing the key.
- R8.2 The inspector shall be able to change the AI provider mode (`auto`, `gemini`, `mock`), model name, confidence threshold, and the inspection focus prompt.
- R8.3 In `auto` mode the system shall use Gemini when `GEMINI_API_KEY` is set and the demo provider otherwise.

## Non-functional requirements

- N1 Security: API keys only in server environment variables, never sent to the browser, logged, or committed. All API inputs validated with zod. Media served only from the uploads directory with strict filename validation.
- N2 Reliability: AI output is schema-validated. Invalid output fails the analysis cleanly instead of storing partial data.
- N3 Usability: responsive from 360 px phones to desktop. Keyboard reachable controls, visible focus states, WCAG AA color contrast.
- N4 Performance: pages render server-side from local data in under 300 ms. AI calls may take up to 2 minutes and show progress state.
- N5 Maintainability: TypeScript strict mode, domain logic separated from UI and from storage, AI provider behind an interface.
- N6 Demo-ability: the full flow works with no API key using the demo provider, clearly labeled in the UI.
