# PhantomInspect project conventions

PhantomInspect turns construction walkthrough videos into evidence-backed punch lists and AI-verified repairs. The spec lives in `.kiro/specs/phantominspect/`:

#[[file:.kiro/specs/phantominspect/requirements.md]]
#[[file:.kiro/specs/phantominspect/design.md]]

## Stack
- Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4, zod, lucide-react.
- AI: Gemini via `@google/genai` behind `src/lib/ai/provider.ts`. A deterministic demo provider is used when no key is set.
- Persistence: JSON file under `DATA_DIR` (default `.data/`, gitignored).

## Layering rules
- `src/lib/domain`: pure types, schemas, and rules. No I/O.
- `src/lib/store`: the only code that touches `db.json`.
- `src/lib/services`: use cases. Every mutation writes an audit event.
- `src/app/api`: validate with zod, call a service, return `{ data }` or `{ error }`.
- Pages are Server Components that read through services. Interactive pieces are small client components that call the API and then `router.refresh()`.

## Next.js 16 notes
- `params` and `searchParams` are Promises in pages and route handlers. Always `await` them.
- Routes that touch the file system export `runtime = "nodejs"`.

## Security
- Never commit secrets. Keys come from env vars and are read only in `src/lib/env.ts`.
- Never return or log the API key. Settings expose only `apiKeyConfigured`.
- Media is served only by validated `<uuid>.<ext>` file names.

## Repository
- Keep the MIT `LICENSE` and keep `.kiro/` tracked in Git.
- Verify with `npm run typecheck` and `npm run build` before pushing.
