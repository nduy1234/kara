# Design Document: User Experience, Accessibility, and Responsive Design

## Overview

A light B2B SaaS look: dark "phantom" indigo sidebar, light slate canvas, white cards. Tailwind v4 tokens in `src/app/globals.css`, primitives in `src/components/ui`. The full rule set for contributors is in `.kiro/steering/design-system.md`.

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
| `brand-50…950` | `#f1f0ff` … `#150b38` | Primary actions, focus, nav background (`brand-950`) |
| `canvas` | `#f6f7fb` | Page background |
| `ink` | `#0f172a` | Default text |
| slate scale | Tailwind | Borders `slate-200`, secondary text `slate-500` |

## Semantic Colors

| Meaning | Badge tone |
|---------|------------|
| Severity critical / major / minor | red / amber / sky |
| Status open / assigned / in_progress / ready_for_verification / verified / dismissed | slate / brand / violet / amber / green / slate |
| Inspection uploaded / analyzing / completed / failed | slate / brand / green / red |
| Verdict verified / not_fixed / inconclusive | green / red / amber |

Defined once in `components/ui/badge.tsx` (`SeverityBadge`, `StatusBadge`, `InspectionStatusBadge`, `VerdictBadge`).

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
- Phase 4 additions:
  - Skip link: `<a href="#main" class="sr-only focus:not-sr-only …">Skip to content</a>` in `AppShell`, `id="main"` on `<main>`.
  - Escape handler on the mobile drawer, focus returned via a ref.
  - `motion-reduce:animate-none` on spinners, `motion-reduce:transition-none` on cards.
  - `app/loading.tsx` skeleton and `app/error.tsx` boundary.

## Testing Strategy

- Manual checklist per release: keyboard-only pass through the demo script; VoiceOver or NVDA pass on the inspection and defect pages; 360 px, 768 px, 1280 px screenshots of every page.
- Automated (Phase 4): axe-core scan of every route in CI via Playwright, failing on serious or critical violations.
