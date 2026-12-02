---
inclusion: always
---

# Technical Architecture and Coding Standards

Full design: #[[file:.kiro/specs/architecture-and-data/design.md]]

## Stack

- Next.js 16 App Router, React 19, TypeScript `strict`, Tailwind CSS v4, zod 4, lucide-react.
- AI: Gemini via `@google/genai` (default `gemini-3.8-flash`, see `src/lib/ai/models.ts`) or any OpenAI-compatible endpoint via `fetch`, behind `AIProvider` (`src/lib/ai/provider.ts`). Demo AI when no key.
- Persistence: JSON file at `${DATA_DIR}/db.json` (default `.data/`), uploads in `${DATA_DIR}/uploads/`. Data migrations live in `src/lib/store/migrate.ts` and are saved on load.
- Fonts: self-hosted latin subsets in `src/app/fonts/` via `next/font/local` (SIL OFL licenses alongside), so `next build` needs no network.
- Reports: `pdf-lib` (pure JS, standard fonts). Sample SVGs need JPEG twins in `public/samples` (`node scripts/rasterize-samples.mjs`).
- Node 20.9+ (CI uses 22). Package manager: npm with committed `package-lock.json`.
- Deployment: `Dockerfile` (Next.js standalone server, data in `/data`) and `render.yaml` (Render free plan). Run a single instance only: the JSON store and job registry are per process. CI tests the image with 512 MB and 0.1 CPU; keep it passing when adding dependencies or memory-heavy work.
- Quality tools: Prettier, ESLint 9 with `eslint-config-next` (core-web-vitals + TypeScript, `eslint.config.mjs`), `tsc` strict, `node:test`, Playwright Test with `@axe-core/playwright`. Keep `npm run lint` at zero problems; fix the code instead of disabling a rule, and explain any rule that is turned off in the config.
- Do not add a dependency when a few lines of code will do. Ask before adding a database, ORM, auth library, UI kit, or state library.

## Layers (strict)

| Layer | Path | May import | Must not |
|-------|------|-----------|----------|
| Domain | `src/lib/domain` | nothing outside domain (zod allowed) | I/O, Next.js, React |
| Store | `src/lib/store` | domain, env | be imported by pages or routes |
| Services | `src/lib/services` | domain, store, ai, files | import React |
| AI | `src/lib/ai` | domain, files (types) | write to the store |
| API routes | `src/app/api/**/route.ts` | services, schemas, http | touch the store directly |
| Pages | `src/app/**/page.tsx` | services, components | mutate data |
| Client components | `src/components/**` with `"use client"` | domain types/rules, `api-client`, utils | import `server-only` modules |

Every mutation goes: client → API route → zod parse → service inside `mutateDb` → `recordAudit` in the same mutation → `assertAppendOnly` before save.

## Next.js 16 rules

- `params` and `searchParams` are Promises. Always `await` them.
- Data pages export `dynamic = "force-dynamic"`.
- API routes export `runtime = "nodejs"` and `dynamic = "force-dynamic"`. Long AI routes set `maxDuration = 300`.
- Wrap handlers with `route()` from `src/lib/http.ts`; return `ok(data, status)` or throw `HttpError(status, message)`.
- Response shape: `{ data }` on success, `{ error: { message, issues? } }` on failure.
- After a client mutation, call `router.refresh()` to re-render server data.
- Mark runtime-only file paths with `/* turbopackIgnore: true */` so the build does not trace the whole project.

## Coding standards

- TypeScript strict; no `any` (use `unknown` and narrow). Prefer `type`-only imports for types.
- Server-only modules start with `import "server-only";`.
- Enums are `as const` tuples in `domain/types.ts` with a derived union type. Add new values there first.
- IDs: `crypto.randomUUID()` on the server only. Times: ISO 8601 UTC strings. Dates: `YYYY-MM-DD`.
- Never hold the store lock across an AI call. Use a mutation before and a mutation after.
- Errors shown to users are plain sentences ending with a period.
- Naming: files `kebab-case.ts(x)`, components `PascalCase`, functions `camelCase`, audit actions `<entity>.<past_tense>`.
- Imports use the `@/` alias. No relative imports that climb more than one level.
- Comments explain why, not what. Reference requirement IDs where a rule comes from a spec as `[spec-name N.M]` (e.g. `[repair-verification 3.3]`).
- Keep components small. Server Components by default; add `"use client"` only for state, effects, or event handlers.

## Verify before pushing

`npm run build && npm run typecheck`, then `npm start` and `npm run smoke` (CI runs all of these).
