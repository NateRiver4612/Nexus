# apps/api

Hono modular monolith. Domain modules live in `src/modules/*`; infrastructure clients (db/redis/queues/workers) sit in `src`.

## Wiring

- `src/app.ts` — `createApp()` builds the app: `new OpenAPIHono()`, global logging/cors/error handling, `/doc` + `/docs` (Swagger), better-auth at `/api/auth/*`, `/health`, then mounts modules as a chained `v1` router: `.route('/<module>', <module>Routes())`.
- `src/index.ts` — Bun bootstrap: `startWorkers()`, `Bun.serve({ port: Number(process.env.PORT ?? 3001), fetch: createApp().fetch })`, then a Redis ping.
- `src/client.ts` — `export type AppType = ReturnType<typeof createApp>`; consumed by the web app via `@nexus/api/client`.

## Module pattern

Each domain is `src/modules/<domain>/` with a service (`service.ts`), a repository
(`repository.ts`), and one route file per endpoint in `routes/`:

- **Repository** — `XRepository(db)` factory (e.g. `ProjectsRepository`). Takes the
  pooled `Db` as an argument; never calls `getDb()` itself. Groups raw DB reads/writes
  for that module's tables. Export row-input types with it (`export type NewProjectRow = typeof projects.$inferInsert`).
  Type the parameter as `Db | PgTransaction<…>` so multi-statement writes can run inside `db.transaction((tx) => XRepository(tx))`.
- **Service** — `XService(db)` factory (e.g. `ProjectService`). Instantiates the
  module's repositories, holds the business logic, maps DB rows to the `@nexus/types`
  DTOs, and throws `HttpError` for failures. Routes never touch the repository or `Db` directly.
- **Route files** — one per endpoint exporting `defineOpenAPIRoute({ route: createRoute({...}), handler })`.
  - Path params name the route's **own resource id** (`:artifactId`, `:folderId`), never a parent/foreign key. Project-scoped collections nest under the project (`/projects/:projectId/<resource>` — `milestones`, `research`, `conversations`, `suggestions`); other parent/foreign ids (`conversationId`, `milestoneId`, …) go in the query (GET) or body (POST/PATCH). The path names the resource; the id belongs to that resource's domain.
  - `createRoute` is self-contained: method, path, params/body/query schemas, and responses
    (200/201/400/401/404 with `errorResponseSchema`) are written **inline** — do not extract a `shared.ts`
    unless genuinely reused.
  - Handlers use the **shared service instance** pattern:
    ```
    const db = getDb();
    const projectService = ProjectService(db);
    const project = await projectService.get(id);
    ```
  - `getUser(c)` from `auth-middleware` for the current user; 404s via `throw HttpError.notFound(...)`.
  - No per-route `security: bearerSecurity` — auth is enforced by `requireAuth` in `routes/index.ts`.
- `routes/index.ts` does `const app = new OpenAPIHono(); app.use('*', requireAuth); return app.openapiRoutes([...] as const);` — `as const` is required to preserve the schema types.

## Reference model

The **DB schema is the target** (`packages/db/src/schema/*`). `@nexus/zod-schemas` placeholders lag the DB (e.g. `planner_item` vs `milestones`+`tasks`). When implementing a domain, follow the DB schema — not the zod-schemas placeholders.

## Environment

- `apps/api/.env` is the single source of backend credentials (Postgres/Redis/S3/Auth/AI). dev/start scripts run `bun --env-file=.env ...`; `drizzle.config.ts` loads it via `dotenv/config`; the root `docker-compose.yml` interpolates `POSTGRES_*` from it via `docker compose --env-file apps/api/.env`.
- `DATABASE_URL` is required (no fallback) — `getDb()` in `packages/db` and `drizzle.config.ts` both read it.
- Never hardcode secrets; read via `process.env` with sensible dev defaults.

## DB tooling

- Backend tooling lives here: `drizzle.config.ts`, `drizzle/` (migrations), `src/seed.ts`, `infra/postgres-init/` (init SQL mounted by docker-compose).
- Scripts: `db:generate` (`drizzle-kit generate`), `db:migrate`, `db:seed`. The root `db:generate|migrate|seed|reset` scripts tunnel here via `--filter=@nexus/api`.
- **One PR, one migration.** Squash all migrations generated on a branch into one `drizzle/NNNN_*.sql` before committing:
  1. Save any hand-written data fixups (e.g. `DELETE`/`UPDATE` needed before enum or `NOT NULL` changes).
  2. Delete the extra `drizzle/NNNN_*.sql` + `meta/NNNN_snapshot.json`, and trim `meta/_journal.json` back to the previous migration.
  3. `bun run generate` to produce one migration + snapshot for the net schema diff; resolve any column-rename prompt with "create column" for genuinely new columns.
  4. Re-insert the data fixups in the correct order, then verify with `bun run reset`.
     Never squash or edit a migration already merged to `main`.

## Infra files

- `src/db.ts` — `getDb()` re-export from `@nexus/db` (single pooled Postgres client).
- `src/redis.ts` — `getRedis()` ioredis client (`REDIS_URL`).
- `src/queues.ts` — `getQueue<T>(name)` BullMQ queue factory.
- `src/workers.ts` — `startWorkers()` BullMQ workers.
