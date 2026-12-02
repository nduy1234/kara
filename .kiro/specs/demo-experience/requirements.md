# Requirements Document: Guided Demo (Project Riverside)

## Introduction

A preloaded, repeatable demonstration that lets judges experience the whole workflow without API keys or an account. All data is sample data and every "AI" result is scripted and labeled simulated.

## Requirements

### Requirement 1: Preloaded sample project

**User Story:** As a judge, I want a ready-made project, so that I can try the app without setup.

#### Acceptance Criteria

1. THE SYSTEM SHALL provide the project "PhantomInspect Construction Demo: Project Riverside" at `/demo`, created on first visit, with no credentials or account required.
2. THE demo SHALL use the real services (tasks, approvals, status rules, verification outcomes, journal) and SHALL NOT call any AI provider.

### Requirement 2: Seven interactive steps

**User Story:** As a judge, I want to step through the workflow, so that I can see each stage.

#### Acceptance Criteria

1. WHEN step 1 runs THE SYSTEM SHALL load a sample walkthrough labeled "(sample)" with three sample frames of one room.
2. WHEN step 2 runs THE SYSTEM SHALL show three findings (wall crack, water damage, exposed wiring), each with evidence image, timestamp, description, severity, and confidence.
3. WHEN step 3 runs THE SYSTEM SHALL create three repair tasks with priority, suggested trade, contractor, and due date.
4. WHEN step 4 runs THE SYSTEM SHALL approve, assign, and move all three tasks to Repair submitted, noting that the contractor update is simulated.
5. WHEN step 5 runs THE SYSTEM SHALL load a sample follow-up walkthrough of the same room.
6. WHEN step 6 runs THE SYSTEM SHALL compare original and follow-up evidence side by side through the verification pipeline, giving Visually verified for the wall crack and water damage and Unresolved for the exposed wiring.
7. WHEN step 7 runs THE SYSTEM SHALL show and journal "2 of 3 defects visually verified. One issue still requires attention."
8. THE demo SHALL offer "Run all remaining steps", and SHALL respond 409 to a step while another runs or after the last step.

### Requirement 3: Reset and honesty

**User Story:** As a judge, I want to replay the demo and know what is real.

#### Acceptance Criteria

1. WHEN "Reset demo" is used THE SYSTEM SHALL restore step 0. Because the journal is append-only, the previous run SHALL be archived (inspection hidden from lists, tasks superseded) and kept in the journal.
2. THE demo SHALL label sample images "Sample illustration", findings and confidence "simulated", and results "Demo mode (simulated, not AI analysis)", and SHALL show the Demo notice.
3. THE journal SHALL stay verifiable after any number of runs and resets.
4. IF analysis is requested for a sample walkthrough THEN THE SYSTEM SHALL respond 409, and THE inspection page SHALL point to the guided demo instead of offering analysis.
5. Demo runs archived by a reset SHALL NOT count toward dashboard inspection totals or recent inspections.
