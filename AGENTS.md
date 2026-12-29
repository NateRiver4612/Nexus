# Nexus

Nexus is an AI-powered personal workspace organized around projects — the unit of work holding knowledge, planning, conversations, artifacts, and activity. AI suggests, Nexus executes through its normal service/validation layer after user approval. Artifacts persist; conversations are temporary.

## Stack

Bun + Turborepo, TypeScript. Hono API (`apps/api`, typed end-to-end via `AppType`). Drizzle ORM + pgvector. Better Auth. Redis + BullMQ. Next.js 15 + React 19 + Tailwind v4 + TanStack Query. shadcn primitives in `@nexus/ui`.

## Repo layout

- `apps/api` — Hono modular monolith: `src/modules/*` (domains), infra (db/redis/queues/workers) in `src`
- `apps/web` — Next.js: `app/` routes, `components/shell/`, `features/<domain>/`, `hooks/`
- `packages/db` — Drizzle schema (`src/schema/*`), migrations in `drizzle/`
- `packages/zod-schemas` — shared API I/O schemas
- `packages/types` — `z.infer` types, suffixed `Type` (e.g. `ProjectType`) so they never collide with `@nexus/db` row types
- `packages/ui` — shadcn primitives

## Current-state caveat

`docs/` and the DB schema in `packages/db` are the reference model. The API/zod-schemas layer is in-progress scaffolding that lags behind — when implementing a domain, follow the DB schema and the relevant `docs/*.md`, not the existing zod-schemas placeholders.

## Development workflow

- Work incrementally: one logical step, verify, then stop. No end-to-end passes unless explicitly asked.
- Understand before implementing: read the relevant code, surface assumptions before writing any.
- Fix without collateral damage: before removing or weakening an existing guard, flag, check, or shortcut, establish why it exists (git blame, callers, comments, docs) and what depends on it. Prefer a fix that preserves that intent over deleting it.
- Verify both sides: confirm the reported case is fixed **and** the behavior the original code protected still holds (extra requests, status transitions, cache/invalidation, idempotency, call sites).
- Ask before deciding when multiple reasonable approaches exist, or the change touches schema, public API, auth, deps, or architecture.
- Report what changed and what was verified, then stop — don't auto-continue to the next phase.
- Minimize assumptions: never silently invent fields, endpoints, behavior, or naming.
- No code for code's sake: justify any new abstraction/refactor against a concrete stated problem, or leave it as-is.
- Reuse existing schemas/types/utilities before creating new ones.
- Keep changes to 1-3 files per step.
- **One PR, one migration.** A branch/PR ships at most one Drizzle migration — if development generated several, squash them into the latest one before committing. Never rewrite a migration already merged to `main`.
- Never commit without approval — draft the message, show it, wait for the go-ahead.
- Commit and PR titles describe the big picture in simple, casual words — any dev skimming should get the whole change from the title alone. They can be a bit long when needed. Keep real technical terms accurate (e.g. `zod-openapi`), just write them plainly instead of piling on jargon. Keep the `<TICKET>` prefix.
- After a commit, suggest 2–3 candidates for `notes/troubleshooting/` (`backend.md`,
  `frontend.md`, or `ai.md`): the non-obvious
  logic, tricky tradeoffs, or hardest parts of the change — not trivial code bugs. Give
  short titles only; the user decides what to write up later. Don't write the entries
  unless asked.

## File naming

- UI primitives: kebab-case (`button.tsx`)
- Feature/app-shell components: PascalCase (`ProjectCard.tsx`)

## Code style

- Params: destructured object (`({ id, status }: Params) => ...`), never positional (`(id, status) => ...`).
- Types: `type`, never `interface`.
- Components: `const Foo = () => {}`, never `function Foo() {}`. Keep `function` for actual (non-component) functions — this rule is components-only.

```typescript
// ✅
type TaskCardProps = { title: string; status: TaskStatus };

const TaskCard = ({ title, status }: TaskCardProps) => {
  return <div>{title}</div>;
};

// ❌
interface TaskCardProps {
  title: string;
  status: TaskStatus;
}

function TaskCard(title: string, status: TaskStatus) {
  return <div>{title}</div>;
}
```

### Comments

- Explain **why**, not what. Put the comment on the line where the non-obvious
  decision happens (e.g. the `.catch` that swallows an error), not on the helper
  or declaration above it.
- Keep inline comments short and plain — one idea, 1–3 lines, written the way
  you'd explain it to a teammate.
- Don't comment a self-describing name or restate the code. Add a comment only
  when the reasoning, tradeoff, or consequence isn't obvious from the code.
- Use JSDoc for exported/shared functions and types whose contract matters;
  use `//` for local reasoning.

```typescript
// ❌ States the rule, placed away from the decision it explains.
// Best-effort: a failed write must never turn a successful stage into a failed run.
const checkpointStage = (...) => saveStage(...).catch(...);

// ✅ Explains the consequence at the decision point.
saveStage(...).catch((error) => {
  // Best-effort: this stage already succeeded and cost tokens. If saving it
  // fails, log and continue — a missing checkpoint only costs a regeneration
  // on retry, never the whole run.
  console.warn(...);
});
```

## Agent tool/script output

If writing a custom script or skill whose output is read back by the agent itself (not by the app) — a dev-tooling helper, a skill's bash script — prefer [TOON] (https://toonformat.dev) format over JSON (`name[count]{fields}:` header + comma rows); ~40% fewer tokens for the same information, per the [AXI](https://axi.md) principles. `git status --short`'s terse style is the same idea in spirit. This does **not** apply to Nexus's own API responses — those stay structured JSON per the zod-schemas contract; this rule is agent-tooling only.

## Reference docs

`docs/product-blueprint.md`, `product-identity.md`, `ai-architecture.md`, `backend-architecture.md`, `system-design.md`, `database-schemas.md`, `frontend-architecture.md`, `tech-stack.md`, `development-plan.md`, `knowledge-sources.md`

Human-facing notes live in `notes/`: `concepts.md` (system-design concept catalog with code examples) and `troubleshooting/` (post-commit writeups split into `backend.md`, `frontend.md`, and `ai.md`).

### Notes (`notes/`)

Notes are for humans — write them like you're telling a teammate what happened, not writing a spec.

- Technical terms are fine when defining the **Concept** — keep that part accurate, and keep the
  real terms (e.g. snapshot, row lock, `READ COMMITTED`). Explain what they mean instead of
  replacing them with softer words.
- Explain the mechanism behind the outcome, not just the outcome. When the behaviour comes from the
  engine (Postgres isolation/locking, BullMQ job lifecycle), name the real concept, spell out how
  it works in plain words, and link the primary doc/source.
- When explaining, use conversational, casual language: short sentences, everyday words, like
  you're talking it through with someone. No jargon dump, no lecture.
- The **Example** should be a small real-world scenario that shows why the idea matters — not a
  code walkthrough or a restatement of the implementation.
- Troubleshooting entries tell the story simply: what someone noticed, what was actually going
  on, what changed, and how it was checked.
