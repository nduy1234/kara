# Requirements Document: Product Requirements

## Introduction

PhantomInspect turns a construction walkthrough video into an evidence-backed punch list, coordinates repairs with contractors, and verifies each repair from a follow-up video. Tagline: **From Construction Video to Verified Repairs.**

This spec defines the product scope, personas, and the end-to-end user stories. Detailed behavior for each module lives in its own spec:

| Spec | Covers |
|------|--------|
| `architecture-and-data` | Application layers, storage, data model |
| `video-inspection-workflow` | Upload, analysis run, inspection lifecycle |
| `defect-detection-evidence` | AI findings, confidence, video evidence |
| `punch-list-coordination` | Punch list, status workflow, contractor assignment |
| `repair-verification` | Follow-up video, AI verdict, override |
| `audit-journal-history` | Audit events, inspection history |
| `ux-accessibility-responsive` | Design system, accessibility, responsive layout |
| `security-privacy-testing` | API security, data privacy, test strategy |

## Glossary

- **Inspection:** one uploaded walkthrough video plus its AI analysis.
- **Finding / Defect:** one visible problem the AI reported, tied to a video timestamp.
- **Punch list:** all non-dismissed defects at or above the confidence threshold.
- **Verification:** an AI check of a follow-up video against one defect.
- **Confidence threshold:** setting (default 0.6) that separates actionable findings and verdicts from those needing manual review.
- **Demo AI:** the built-in deterministic provider used when no Gemini key is configured.

## Personas

| Persona | Goal | Primary modules |
|---------|------|-----------------|
| Field inspector (primary) | Inspect faster and prove what was found | Inspection, Defects, Punch List, Verification |
| Project manager | Know what is open, who owns it, and what is late | Dashboard, Punch List, Contractors |
| Owner's representative / executive | See quality risk across projects | Dashboard, Audit |
| Contractor (represented in data, no login) | Know what to fix and by when | Contractors, Punch List export |

## Requirements

### Requirement 1: End-to-end inspection to verified repair

**User Story:** As a field inspector, I want to go from a walkthrough video to verified repairs in one tool, so that I stop re-typing notes and re-walking the site to check each fix.

#### Acceptance Criteria

1. WHEN an inspector uploads a walkthrough video and runs analysis THE SYSTEM SHALL produce a list of defects, each linked to a timestamp in that video.
2. WHEN an inspector assigns a defect to a contractor THE SYSTEM SHALL track it through the repair workflow until it is verified or dismissed.
3. WHEN an inspector uploads a follow-up video for a defect marked ready for verification THE SYSTEM SHALL return an AI verdict and update the defect status according to the verdict rules.
4. WHEN any of the above actions happen THE SYSTEM SHALL record an audit event that names the actor and the change.

### Requirement 2: Executive visibility

**User Story:** As a project manager, I want a one-screen summary of quality risk, so that I can see where to focus without opening every inspection.

#### Acceptance Criteria

1. WHEN a user opens the dashboard THE SYSTEM SHALL show the number of inspections, open defects, defects awaiting verification, verified repairs, and overdue defects.
2. WHEN a user opens the dashboard THE SYSTEM SHALL show open defects grouped by severity (critical, major, minor).
3. WHEN at least one verification exists THE SYSTEM SHALL show the verification pass rate, computed as verified verdicts divided by verified plus not-fixed verdicts, using overrides where present.
4. WHEN contractors exist THE SYSTEM SHALL show each contractor's open and overdue item counts, sorted by open count.
5. WHEN a user opens the dashboard THE SYSTEM SHALL show the 8 most recent audit events and the 4 most recent inspections.

### Requirement 3: Works without an API key

**User Story:** As a hackathon judge or new user, I want to try the full flow without configuring AI credentials, so that I can evaluate the product in minutes.

#### Acceptance Criteria

1. WHEN no `GEMINI_API_KEY` is set and the provider mode is `auto` THE SYSTEM SHALL use the Demo AI provider for analysis and verification.
2. WHEN the Demo AI provider is active THE SYSTEM SHALL label it as "Demo AI" in the navigation footer, on the inspection detail page, and on each verification verdict it produced.
3. WHEN the app starts with no existing data THE SYSTEM SHALL load sample projects, contractors, and one sample inspection with defects in several statuses.

### Requirement 4: Trustworthy AI output

**User Story:** As an inspector, I want to know how sure the AI is and to have the final word, so that I can stand behind the punch list I send.

#### Acceptance Criteria

1. THE SYSTEM SHALL show a confidence value (0–100%) on every finding and every verification verdict.
2. WHEN a finding's confidence is below the threshold THE SYSTEM SHALL exclude it from the punch list by default and mark it "below threshold" in the inspection review.
3. WHEN an inspector dismisses a finding, changes its severity, or overrides a verdict THE SYSTEM SHALL apply the change and record it in the audit journal.

### Requirement 5: Out of scope for the hackathon release

**User Story:** As the product owner, I want scope limits written down, so that the team does not build features that put the deadline at risk.

#### Acceptance Criteria

1. THE SYSTEM SHALL NOT require login, roles, or multi-tenant separation in the hackathon release.
2. THE SYSTEM SHALL NOT send email, SMS, or push notifications.
3. THE SYSTEM SHALL NOT require a database server, object storage, or job queue to run.

## Success Metrics (demo targets)

- Upload to first findings: under 2 minutes for a 60-second clip with Gemini, under 5 seconds with Demo AI.
- Inspector can complete the full flow (upload → verified) in under 5 minutes during the demo.
- Zero unhandled errors in the end-to-end smoke test.
