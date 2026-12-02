# Design and product audit (final polish)

This audit looks at PhantomInspect from four sides: product design, construction practice, AI engineering, and how a hackathon judge would see it. It was checked with screenshots, the Playwright suite at 1440 and 360 px, and code review.

## What was wrong, and what changed

| Area | Finding | Change |
|---|---|---|
| Core story | Upload, detect, punch list, coordinate, and verify were spread across eight equal menu items. A new visitor could not see the order of the work. | The sidebar has a numbered **Workflow** section in that order: 1 Upload video, 2 Detected defects, 3 Punch list, 4 Coordinate repairs, 5 Verify fixes. Contractors moved to Records. |
| Dashboard clarity | The stat cards repeated counts that belong to workflow stages, and the stage where work was stuck did not stand out. | A **workflow pipeline** at the top shows the live count at each of the five stages, links to each one, and highlights the stage that needs attention. The stat cards now show risk instead: critical open (with the first item named), overdue repairs, decisions waiting on you, and verified repairs. |
| Visual hierarchy | Three header buttons wrapped onto two lines at 1440 px. | The header keeps the two main actions: Guided demo and New inspection. Coordinator is in the pipeline and the sidebar. |
| Ghost assistant | Phantom only gave page tips and a status summary after it was opened. | Phantom names **one next move**: the most urgent item in the repair coordinator's queue, with the reason and a direct link. The button shows how many items need the inspector, and that count refreshes on every page. Phantom still never acts on its own. |
| Accessibility | The four tab lists (evidence view, evidence type, finding filter, comparison view) could not be used with the arrow keys, and every tab was a separate Tab stop. | All four follow the WAI-ARIA tabs pattern: Left/Right, Up/Down, Home, and End move between tabs and select the focused one, and only the selected tab is in the Tab order. A Playwright test covers it. |
| Performance | Evidence, comparison, and gallery images all loaded straight away. | The 10 `<img>` elements use `loading="lazy"` and `decoding="async"`. The build needs no network (fonts are self-hosted). |
| Broken links | Not checked automatically. | A Playwright test opens every page, collects every internal link (more than 20), and fails if any link returns 400 or higher. |
| Responsive | `/demo` scrolled sideways at 360 px (found in the previous round). | Fixed. Every page is checked for sideways scrolling at 360 px and 1440 px. |
| Generic AI language | No marketing words (such as "AI-powered" or "seamless") and no exclamation marks in the UI copy. "AI pass rate" implied that AI passed work. | Renamed to "Verification pass rate". The dashboard description now states what the product does. |
| Placeholders | No `href="#"`, empty handlers, TODO, or "coming soon" in the UI. | Nothing to remove. |
| Loading and error states | There is a root loading skeleton, a Phantom error page with "Try again", a 404 page with a way back, and empty states on 10 pages. | Kept. The browser suite fails on any page error or unexpected console error. |
| Demo reliability | The guided demo runs without keys and can be reset. | Covered by integration and browser tests, including reset and a second run. |

## Not changed, deliberately

- **No new features.** The audit only reorganized and tightened what already exists.
- **The ghost's tone stays.** Lines like "Six still haunting this project" make Phantom memorable. The facts come in the next sentence.
- **Some checks were not automated.** axe-core rules, Safari, and 768 px layouts are still manual checks, as listed in `docs/testing-strategy.md`.
