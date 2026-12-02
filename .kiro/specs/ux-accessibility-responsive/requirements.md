# Requirements Document: User Experience, Accessibility, and Responsive Design

## Introduction

PhantomInspect is used on job sites on phones and in offices on laptops. This spec sets the experience, accessibility (WCAG 2.2 AA target), and responsive layout rules. Requirements marked **(Phase 4)** are accepted but not yet implemented.

## Requirements

### Requirement 1: Navigation and layout

**User Story:** As a user, I want the same navigation on every screen, so that I can move between modules without thinking.

#### Acceptance Criteria

1. WHEN the viewport is 1024 px or wider THE SYSTEM SHALL show a fixed left sidebar with the eight modules and the active AI engine.
2. WHEN the viewport is narrower than 1024 px THE SYSTEM SHALL show a top bar with a menu button that opens the same navigation.
3. WHEN the route changes THE SYSTEM SHALL close the mobile menu.
4. THE SYSTEM SHALL mark the current module link with `aria-current="page"`.
5. EVERY page SHALL start with a page header: eyebrow (module name), title, optional description, optional actions.

### Requirement 2: Responsive content

**User Story:** As a field inspector on a phone, I want every screen to work at 360 px wide, so that I can use the app on site.

#### Acceptance Criteria

1. THE SYSTEM SHALL render every page without horizontal page scrolling from 360 px to 1920 px wide.
2. WHEN a data table is wider than the screen THE SYSTEM SHALL scroll the table inside its card instead of the page.
3. WHEN the viewport is narrow THE SYSTEM SHALL stack multi-column layouts into one column.
4. THE SYSTEM SHALL keep the video player at a 16:9 aspect ratio at every width.
5. Touch targets for primary actions SHALL be at least 32 px tall (`h-8` small buttons, `h-10` default).

### Requirement 3: Feedback and states

**User Story:** As a user, I want to know what the app is doing, so that I do not click twice or give up during long AI calls.

#### Acceptance Criteria

1. WHILE a request is running THE SYSTEM SHALL disable the triggering control and show a spinner with a verb label ("Uploading video…", "Analyzing…", "Verifying…").
2. WHEN a request fails THE SYSTEM SHALL show the server's message next to the control in an element with `role="alert"`.
3. WHEN a long AI step is running THE SYSTEM SHALL show an explanation in an `aria-live="polite"` region.
4. WHEN a list is empty THE SYSTEM SHALL show an empty state with an icon, a title, a short explanation, and a next action where one exists.
5. WHEN a route segment is loading THE SYSTEM SHALL show a skeleton placeholder.
6. WHEN a page throws THE SYSTEM SHALL show an error boundary with a "Try again" button instead of a blank screen.

### Requirement 4: Accessibility

**User Story:** As a user who relies on a keyboard or screen reader, I want full access to every feature.

#### Acceptance Criteria

1. EVERY interactive element SHALL be reachable and operable by keyboard and show a visible 2 px brand-colored focus outline.
2. EVERY form control SHALL have a visible `<label>` or an `aria-label`.
3. EVERY icon-only button SHALL have an `aria-label`; decorative icons SHALL have `aria-hidden`.
4. Body text and badge text SHALL meet a 4.5:1 contrast ratio against their background.
5. Severity and status SHALL never be conveyed by color alone; badges SHALL include the text label.
6. Tables SHALL use `<th scope="col">` headers.
7. THE SYSTEM SHALL provide a "Skip to content" link as the first focusable element.
8. WHEN the mobile menu is open THE SYSTEM SHALL close it on Escape and return focus to the menu button.
9. WHEN the user prefers reduced motion THE SYSTEM SHALL disable spinner and transition animations.
10. EVERY page SHALL have no serious or critical axe-core violations of WCAG 2.1 A and AA rules, checked in CI.
11. EVERY tab list SHALL support Left/Right, Home, and End, with only the selected tab in the Tab order.

### Requirement 5: Visual consistency

**User Story:** As a judge or buyer, I want a polished, consistent interface, so that the product feels trustworthy.

#### Acceptance Criteria

1. THE SYSTEM SHALL build pages only from the shared primitives in `src/components/ui`.
2. THE SYSTEM SHALL use the same color for a given severity, status, or verdict on every screen.
3. THE SYSTEM SHALL use the Inter font and the brand palette defined in `globals.css`.
