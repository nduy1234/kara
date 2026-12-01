---
inclusion: fileMatch
fileMatchPattern: ["src/components/**/*.tsx", "src/app/**/*.tsx", "src/app/globals.css"]
---

# UI Design System and Visual Consistency

Spec: #[[file:.kiro/specs/ux-accessibility-responsive/requirements.md]]

## Look and feel

Clean B2B SaaS. Dark indigo sidebar (`bg-brand-950`), light canvas (`bg-canvas`), white cards. Calm, dense, information-first. No gradients except the logo mark. No emoji in UI.

## Use the primitives

Build every screen from `src/components/ui`. Do not hand-roll buttons, cards, badges, or inputs.

| Need | Use |
|------|-----|
| Action | `Button` / `ButtonLink` (`primary` once per area, `secondary` for others, `ghost` for low emphasis, `danger` for destructive) |
| Plain `<a>` styled as button (downloads) | `buttonClass(variant, size)` |
| Section | `Card` + `CardHeader` (title, description, action) + `CardBody` |
| Page top | `PageHeader` with eyebrow = module name |
| KPI | `StatCard` |
| Empty list | `EmptyState` with icon, title, description, optional action |
| Form | `Field` (label + hint) wrapping `Input` / `Select` / `Textarea`; `FormError` under the form |
| Severity / status / verdict | `SeverityBadge`, `StatusBadge`, `InspectionStatusBadge`, `VerdictBadge` only |

If a new primitive is needed, add it to `src/components/ui` and use it everywhere.

## Tokens

- Colors: `brand-50…950` (primary), slate (neutrals), semantic tones only via badges. Never hard-code hex in components.
- Text: page title `text-2xl font-semibold tracking-tight`, card title `text-sm font-semibold`, body `text-sm`, meta `text-xs text-slate-500`.
- Radius: cards `rounded-xl`, controls `rounded-lg`, badges `rounded-full`.
- Spacing: page sections `gap-6`/`mt-6`; card padding `px-5 py-4`; lists `divide-y divide-slate-100`.
- Icons: lucide-react, `size-4` inline, `size-5`–`6` in headers and empty states, always `aria-hidden` when decorative.
- Numbers in tables and stats: `tabular-nums`. Timestamps: `font-mono` `m:ss`.

## Semantic color map (do not change per screen)

- Severity: critical red, major amber, minor sky.
- Defect status: open slate, assigned brand, in progress violet, ready for verification amber, verified green, dismissed slate.
- Verdict: verified green, not fixed red, inconclusive amber.
- Overdue dates: `text-red-600 font-medium`.

## Responsive rules

- Mobile first. Must work at 360 px with no horizontal page scroll.
- Grids: `grid-cols-1` then add `sm:`/`lg:`/`xl:` columns.
- Tables: wrap in `overflow-x-auto` with a `min-w-[...]` on the table.
- Header action rows: `flex flex-wrap gap-2`.
- Video: `aspect-video w-full rounded-lg|xl bg-black`.

## Accessibility rules

- Every control has a visible label or `aria-label`. Icon-only buttons need `aria-label`.
- Never convey meaning by color alone; badges always contain text.
- Busy controls: `disabled` + spinner (`LoaderCircle animate-spin`) + verb label ("Verifying…").
- Errors: `FormError` (`role="alert"`). Long-running explanations: `aria-live="polite"`.
- Keep the global `:focus-visible` outline; do not remove outlines.
- Tables use `<th scope="col">`. Current nav item uses `aria-current="page"`.

## Copy

Sentence case. Short labels with verbs ("Upload and analyze", "Verify repair"). Label AI output with its source: "Demo AI" or "Gemini (<model>)".
