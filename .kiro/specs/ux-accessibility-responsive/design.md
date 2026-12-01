# Design Document: User Experience, Accessibility, and Responsive Design

## Overview

A premium dark construction-tech look: navy and charcoal surfaces, white text, electric-blue ("volt") accents, a faint blueprint grid, and Phantom the ghost inspector as a guide. Tailwind v4 tokens in `src/app/globals.css`, primitives in `src/components/ui`, Phantom in `src/components/phantom`. The full rule set for contributors is in `.kiro/steering/design-system.md`.

## Layout

```
≥1024 px (lg)                          <1024 px
┌────────┬──────────────────────┐      ┌──────────────────────┐
│ Logo   │ PageHeader           │      │ Logo          [☰]    │ sticky top bar
│ Nav ×8 │ ┌────┐┌────┐┌────┐   │      ├──────────────────────┤
│        │ │Card││Card││Card│   │      │ PageHeader           │
│        │ └────┘└────┘└────┘   │      │ Card                 │
│ AI     │                      │      │ Card                 │
│ engine │                      │      │ Card                 │
└────────┴──────────────────────┘      └──────────────────────┘
 w-64 fixed   max-w-7xl, px-4/6/8
```

Breakpoints follow Tailwind defaults: `sm` 640, `lg` 1024, `xl` 1280. Grids: stats `1 → sm:2 → xl:4`; content `1 → lg:3` or `lg:5` splits.

## Tokens

| Token | Value | Use |
|-------|-------|-----|
| `ink-950…600` | `#05080f` … `#2e3b5a` | Page, sidebar, cards, raised surfaces |
| `line`, `line-strong` | `#1a2440`, `#26324f` | Borders |
| `volt-100…700` | `#e0f1ff` … `#0a59b0` | Accent, primary actions, focus |
| Fonts | Inter, Space Grotesk (display), JetBrains Mono | Body, headings and numbers, timestamps |

## Semantic Colors

| Meaning | Badge tone |
|---------|------------|
| Severity critical / major / minor | rose / amber / indigo (with P1 / P2 / P3) |
| Status open / assigned / in_progress / ready_for_verification / verified / dismissed | slate / volt / violet / amber / emerald / slate (struck through) |
| Inspection uploaded / analyzing / completed / failed | slate / volt / emerald / rose |
| Verdict verified / not_fixed / inconclusive | emerald / rose / amber |

Defined once in `components/ui/badge.tsx`.

## Primitives

| Component | Notes |
|-----------|-------|
| `Button`, `ButtonLink`, `buttonClass` | variants primary / secondary / ghost / danger; sizes sm (h-8) / md (h-10) |
| `Card`, `CardHeader`, `CardBody` | rounded-xl, slate-200 border, shadow-sm |
| `Badge` + semantic badges | text label always present |
| `PageHeader` | eyebrow, title, description, actions |
| `StatCard` | label, value, hint, icon chip |
| `EmptyState` | icon, title, description, action |
| `Field`, `Input`, `Select`, `Textarea`, `FormError` | label wiring via `htmlFor`; `FormError` has `role="alert"` |

## Accessibility Implementation

- Global `:focus-visible` outline in `globals.css` (2 px, `brand-500`, offset 2).
- Mobile menu button: `aria-expanded`, `aria-controls="mobile-nav"`, label toggles "Open menu" / "Close menu".
- Evidence timestamp buttons: `aria-label="Play evidence at m:ss"`.
- Skip link to `#main` is the first focusable element in `AppShell`.
- Mobile drawer and Phantom dock close on Escape and return focus to their trigger.
- A global `prefers-reduced-motion` rule disables animations and transitions.
- `app/loading.tsx` skeleton and `app/error.tsx` boundary with Phantom.
- Charts are SVG with an equivalent visually hidden data table.

## Testing Strategy

- Manual checklist per release: keyboard-only pass through the demo script; VoiceOver or NVDA pass on the inspection and defect pages; 360 px, 768 px, 1280 px screenshots of every page.
- Automated: `scripts/screenshots.mjs` (Playwright, CI) captures every screen at 1440, 820, and 390 px, fails on uncaught page errors, horizontal overflow, Escape not closing the dock or menu, and broken punch-list sorting.
- Planned: axe-core scan of every route in CI, failing on serious or critical violations.
