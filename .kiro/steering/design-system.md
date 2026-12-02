---
inclusion: fileMatch
fileMatchPattern: ["src/components/**/*.tsx", "src/app/**/*.tsx", "src/app/globals.css"]
---

# UI Design System and Visual Consistency

Spec: #[[file:.kiro/specs/ux-accessibility-responsive/requirements.md]]

## Look and feel

Premium dark construction-tech SaaS with a friendly ghost inspector. Dark navy and charcoal surfaces, white text, subtle electric-blue accents, a faint blueprint grid on the page background. Calm and information-dense. No emoji in UI. Gradients only for glows, chart fills, and the Phantom callout tint.

## Phantom, the ghost assistant

- Mascot: `Ghost` (`src/components/phantom/ghost.tsx`), moods `idle`, `scanning`, `alert`, `happy`, `concerned`.
- Messages come only from `src/lib/phantom.ts` (pure functions). Do not write Phantom copy inline in pages.
- Show Phantom with `PhantomCallout` near the top of a screen, at most one per screen, plus the global `PhantomDock`.
- Voice: short, helpful, lightly humorous, never at the user's expense. The joke never replaces the fact. Every message states what happened and what to do next.
- Canonical lines: "I spotted something hiding in this wall." · "This defect hasn't ghosted us. It is still here." · "Repair detected. Verification required." · "Two problems resolved. One still haunting this project."

## Use the primitives

Build every screen from `src/components/ui`. Do not hand-roll buttons, cards, badges, or inputs.

| Need | Use |
|------|-----|
| Action | `Button` / `ButtonLink` (`primary` once per area, `secondary` for others, `ghost` for low emphasis, `danger` for destructive) |
| Plain `<a>` styled as button (downloads) | `buttonClass(variant, size)` |
| Section | `Card` (`glow` for the one active area) + `CardHeader` + `CardBody`; `CardLink` for header links |
| Page top | `PageHeader` with eyebrow = module name |
| KPI | `StatCard` (pass `href` so it drills in) |
| Charts | `ProgressRing`, `DonutChart`, `TrendChart`, `SegmentBar`, `MiniBar` in `ui/charts.tsx` (server-rendered SVG, include a screen-reader table) |
| AI confidence | `ConfidenceMeter` (band: High ≥ 85%, Medium, Low < threshold) |
| Multi-step work | `Stepper` |
| Empty list | `EmptyState` (shows Phantom) with title, description, action |
| Loading | `Skeleton`; route-level `app/loading.tsx` |
| Feedback after a mutation | `useToast()` success/error toast, plus `FormError` next to the control |
| Form | `Field` wrapping `Input` / `Select` / `Textarea` |
| Severity / priority / status / verdict | `SeverityBadge`, `PriorityBadge`, `StatusBadge`, `InspectionStatusBadge`, `VerdictBadge` only |
| Approve bulk changes | `ApplySuggestions` (select → review → confirm) |
| History | `ActivityFeed` (`components/audit/activity.tsx`) |

## Tokens (`src/app/globals.css`)

- Surfaces: `ink-950` page, `ink-900` sidebar and inputs, `ink-850` cards, `ink-800` raised, borders `line` / `line-strong`.
- Accent: `volt-100…700` (electric blue). Primary buttons `volt-500`, focus ring `volt-400`.
- Text: `white` headings, `slate-200/300` body, `slate-400` secondary, `slate-500` tertiary (overridden to `#7a8ba5` in `globals.css`, 4.5:1 or better on `ink-750` and darker; do not use it on lighter surfaces).
- Fonts: `font-display` (Space Grotesk) for page titles, KPI numbers, Phantom headlines; `font-sans` (Inter) everywhere else; `font-mono` (JetBrains Mono) for timestamps.
- Radius: cards `rounded-2xl`, controls `rounded-lg`, badges and chips `rounded-full`.
- Motion: `animate-fade-up` for entering content, `animate-float` for Phantom, `animate-scan` for processing, `skeleton` for loading. All motion is disabled under `prefers-reduced-motion`.
- Never hard-code hex in components except chart strokes that mirror the semantic colors below.

## Semantic color map (do not change per screen)

- Severity: critical rose, major amber, minor indigo. Priority: critical P1, major P2, minor P3.
- Task status: detected slate, awaiting review indigo, assigned volt, in progress violet, repair submitted cyan, verification pending amber, visually verified emerald, unresolved rose, requires human review orange, dismissed slate with strike-through. Use `StatusBadge` / `STATUS_COLOR`.
- Priority: P1 rose, P2 amber, P3 volt, P4 slate (`PriorityBadge`).
- Verdict: verified emerald, not fixed rose, inconclusive amber.
- Overdue: `text-rose-300 font-semibold`; due within 2 days: `text-amber-300`.

## Responsive rules

- Mobile first. Must work at 360 px with no horizontal page scroll (CI checks 390, 820, and 1440 px).
- Grids: always start with `grid-cols-1`, then add `sm:`/`lg:`/`xl:` columns. Grid and flex children that hold tables or long text need `min-w-0` (`Card` has it).
- Tables: wrap in `relative overflow-x-auto` with a `min-w-[...]` on the table. `relative` stops absolutely positioned children (e.g. `sr-only`) from escaping the scroller.
- Never put `sr-only` directly on a `<table>`; wrap the table in a `div.sr-only`.
- Header action rows: `flex flex-wrap gap-2`.
- Video: `aspect-video w-full bg-black` inside a rounded, bordered wrapper.

## Accessibility rules

- Every control has a visible label or `aria-label`. Icon-only buttons need `aria-label`.
- Never convey meaning by color alone; badges always contain text.
- Busy controls: `disabled` + spinner (`LoaderCircle animate-spin`) + verb label ("Verifying…").
- Sortable table headers are buttons inside `<th aria-sort>`.
- Dialogs and drawers close on Escape and return focus to their trigger.
- Errors: `FormError` (`role="alert"`). Long-running explanations: `aria-live="polite"`.
- Keep the global `:focus-visible` outline; do not remove outlines.
- Tables use `<th scope="col">`. Current nav item uses `aria-current="page"`.

## Copy

Sentence case. Short labels with verbs ("Upload and let Phantom inspect", "Verify repair with Phantom"). Label AI output with its source: "Demo AI" or "Gemini (<model>)". Every visible button and link must do something; never ship placeholder controls.
