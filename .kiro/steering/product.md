---
inclusion: always
---

# Product: PhantomInspect

**Tagline:** From Construction Video to Verified Repairs.
**Hackathon deadline:** December 4, 2026, 2:00 PM PT.

## Vision

An inspector records one walkthrough video and leaves with an evidence-backed punch list. Each repair is closed by a short follow-up video and an AI verdict, and every step is in an audit journal. The product replaces handwritten notes, photo dumps, re-typed punch lists, and repeat site walks.

## Target customers

| Segment | Buyer | Why they care |
|---------|-------|---------------|
| General contractors (mid-size, multifamily and commercial) | VP Operations, Quality Manager | Faster closeout, fewer re-inspections, proof for owner disputes |
| Third-party inspection firms | Firm principal | More inspections per inspector per day |
| Owner's representatives and developers | Development manager | Independent view of quality risk across projects |

Primary user: the field inspector, on a phone at the site and a laptop afterwards.

## Product principles

1. **Traceable record.** Every step is in an append-only, hash-chained journal. History, especially verification results, is never overwritten.
1. **Evidence first.** Every finding links to the moment in the video where it is visible. No finding without a timestamp.
2. **The inspector decides.** AI and the coordinator propose; the inspector approves, edits, assigns, dismisses, or overrides, and every decision is recorded. Automation never assigns a contractor, sends a message, or makes a commitment on its own.
3. **Honest confidence.** Show the AI's confidence and limitations. Anything uncertain goes to a person. Visual verification is never a code, safety, or inspection certification.
4. **Works on stage.** The full flow must run with no API key using Demo AI, clearly labeled.
5. **Small and complete beats large and partial.** Finish the end-to-end flow before adding modules.

## Modules (fixed set)

Executive Dashboard · AI Video Inspection · Defect Detection & Evidence · Repair Coordinator · Punch List Management · Contractor & Repair Coordination · AI Repair Verification · Project Records & Inspection Journal (with PDF reports) · Settings & AI Configuration.

## Repair task statuses

Detected → Awaiting review → Assigned → In progress → Repair submitted → Verification pending → Visually verified, with Unresolved, Requires human review, and Dismissed as side states. The allow-list is in `src/lib/domain/status.ts`; the spec is `repair-coordination`.

## Out of scope for the hackathon

Authentication and roles, multi-tenant data, contractor portal, sending notifications or messages of any kind, cloud storage, background job queues, native mobile apps. Do not add these without the user's explicit request.

## Specs

Each feature has a spec in `.kiro/specs/<name>/` with `requirements.md`, `design.md`, and `tasks.md`:
`product-requirements`, `architecture-and-data`, `video-inspection-workflow`, `defect-detection-evidence`, `repair-coordination`, `punch-list-coordination`, `repair-verification`, `audit-journal-history`, `ux-accessibility-responsive`, `security-privacy-testing`.

Before implementing a feature, read its spec, implement against its acceptance criteria, and tick the matching task in `tasks.md`. If behavior must change, update the spec in the same commit.
