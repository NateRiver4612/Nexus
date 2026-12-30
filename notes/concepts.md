# System Design Concepts in Nexus

A human-facing map of the system-design ideas this project actually implements — where each one lives,
the code that backs it, and a plain-language example of the situation it handles.

Two audiences, two folders:

- `docs/` — the agent's reference model (architecture, schemas, product intent).
- `notes/` — human-facing explainers like this one and `troubleshooting/` (backend, frontend, AI).

Scope: **implemented code only**. Scaffolded-but-unwired areas (cross-module search, notifications
logic, Redis caching/rate limiting, the pgvector _query_ path) are deliberately left out.

Related docs: [`docs/system-design.md`](../docs/system-design.md),
[`docs/backend-architecture.md`](../docs/backend-architecture.md),
[`docs/ai-architecture.md`](../docs/ai-architecture.md),
[`docs/frontend-architecture.md`](../docs/frontend-architecture.md).

## Contents

**Architecture & contracts**

1. [Modular monolith with layered modules](#1-modular-monolith-with-layered-modules)
2. [Schema-first API contract + typed end-to-end RPC](#2-schema-first-api-contract--typed-end-to-end-rpc)
3. [Relational integrity and a normalized data model](#3-relational-integrity-and-a-normalized-data-model)

**Data & consistency** 4. [ACID transactions](#4-acid-transactions) 5. [Pessimistic locking (`SELECT … FOR UPDATE`)](#5-pessimistic-locking-select--for-update) 6. [Append-only versioning with immutable blob keys](#6-append-only-versioning-with-immutable-blob-keys) 7. [Idempotency, workflow steps, and job deduplication](#7-idempotency-workflow-steps-and-job-deduplication)

**Asynchronous processing** 8. [Queue-based asynchronous processing](#8-queue-based-asynchronous-processing) 9. [Worker concurrency and distributed job locks](#9-worker-concurrency-and-distributed-job-locks) 10. [Retry with backoff, jitter, and failure classification](#10-retry-with-backoff-jitter-and-failure-classification) 11. [Checkpointing and resumability](#11-checkpointing-and-resumability) 12. [Timeouts, deadlines, and cancellation](#12-timeouts-deadlines-and-cancellation)

**Storage, retrieval & AI context** 13. [Object storage offload with presigned URLs](#13-object-storage-offload-with-presigned-urls) 14. [Ingestion pipeline: chunking with overlap and embeddings](#14-ingestion-pipeline-chunking-with-overlap-and-embeddings) 15. [RAG context assembly with budgets](#15-rag-context-assembly-with-budgets)

**Realtime & resilience** 16. [Realtime updates: pub/sub, SSE, and polling fallback](#16-realtime-updates-pubsub-sse-and-polling-fallback) 17. [Resilience: graceful degradation, compensation, and error taxonomy](#17-resilience-graceful-degradation-compensation-and-error-taxonomy)

**Security, AI & frontend** 18. [Security and access control](#18-security-and-access-control) 19. [AI orchestration](#19-ai-orchestration) 20. [Frontend data layer](#20-frontend-data-layer) 21. [Structured output (constrained generation)](#21-structured-output-constrained-generation) 22. [Corrective retry (error-feedback retry)](#22-corrective-retry-error-feedback-retry) 23. [Human-in-the-loop (HITL) approval](#23-human-in-the-loop-hitl-approval) 24. [Optimistic concurrency control (stale-write rejection)](#24-optimistic-concurrency-control-stale-write-rejection)

**Storage lifecycle** 25. [Content-addressed storage with reference-aware deletion](#25-content-addressed-storage-with-reference-aware-deletion) 26. [Distributed locking for check-then-act on shared external state](#26-distributed-locking-for-check-then-act-on-shared-external-state)

**Database internals** 27. [Transaction isolation: READ COMMITTED and EvalPlanQual](#27-transaction-isolation-read-committed-and-evalplanqual)

**Worker coordination** 28. [Single-flight AI runs with a Redis lease](#28-single-flight-ai-runs-with-a-redis-lease)

---

## 1. Modular monolith with layered modules

**Concept** — One deployable API split into domain modules, each with a route layer (HTTP contract),
a service (business logic), and a repository (DB access). Dependencies are passed in explicitly through
factories, so services and repositories can run on a pooled client or a transaction.

**Where** — `apps/api/src/modules/*`, mounted centrally in `app.ts`; the pattern is documented in
`apps/api/AGENTS.md`.

**Maps to** — `docs/backend-architecture.md` §1 (Architecture Overview): "modular monolith", no
microservices.

**Example** — Adding "rename artifact" means a new route file that calls `ArtifactService(db).update()`,
which calls `ArtifactRepository.update()`. The route never imports `getDb()` logic or writes SQL, and the
same repository works inside a transaction by passing `tx` instead of `db`.

**Code**

```ts
// apps/api/src/app.ts
const v1 = new OpenAPIHono()
  .route('/ai', aiRoutes())
  .route('/projects', projectRoutes())
  .route('/planner', plannerRoutes())
  .route('/artifacts', artifactRoutes())
  .route('/artifact-folders', artifactFolderRoutes())
  .route('/knowledge', knowledgeRoutes())
  .route('/notifications', notificationRoutes())
  .route('/search', searchRoutes())
  .route('/tasks', taskRoutes())
  .route('/users', userRoutes());
```

_`apps/api/src/app.ts:55-65`_

```ts
// apps/api/src/modules/artifacts/repository.ts
export const ArtifactRepository = (db: Db) => {
  // ...
  insert(values: NewArtifact) {
    return db.insert(artifacts).values(values).returning();
  },
};
```

_`apps/api/src/modules/artifacts/repository.ts:19,176-178` — the service then does
`ArtifactRepository(tx)` inside a transaction (`service.ts:214-215,282-283`)._

**Why it matters** — Domain boundaries stay enforceable without network calls or distributed
transactions. The transaction-aware factory is what makes multi-write operations composable (see #4).

---

## 2. Schema-first API contract + typed end-to-end RPC

**Concept** — Request/response shapes are declared once as Zod/OpenAPI schemas at the route boundary.
The web app consumes the API through Hono's RPC client typed by `AppType`, so contract drift becomes a
compile error instead of a runtime surprise.

**Where** — Route files under `apps/api/src/modules/*/routes/`; shared schemas in
`packages/zod-schemas`; client in `apps/web/lib/client.ts`.

**Maps to** — `docs/backend-architecture.md` request architecture; `docs/system-design.md` functional
requirements (all user-facing operations run through this API).

**Example** — If a backend route stops returning `projectId`, the web call
`apiClient.api.v1.projects.$get()` fails typechecking. Request bodies are validated before the handler
runs, so services never receive arbitrary JSON.

**Code**

```ts
// apps/web/lib/client.ts
import type { AppType } from '@nexus/api/client';

export const apiClient = hc<AppType>(baseUrl, {
  fetch: (input, init) => fetch(input, { ...init, credentials: 'include' }),
});
```

_`apps/web/lib/client.ts:4-14`; `AppType` is defined in `apps/api/src/client.ts:1-3`._

```ts
// apps/api/src/validation.ts
export async function parseBody<T>(body: unknown, schema: z.ZodSchema<T>): Promise<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw ValidationError('Invalid request body', result.error.flatten().fieldErrors);
  }
  return result.data;
}
```

_`apps/api/src/validation.ts:7-13`_

**Why it matters** — A single source of truth for I/O removes hand-written client types and makes the
type system the first line of defense at every boundary.

---

## 3. Relational integrity and a normalized data model

**Concept** — PostgreSQL is the source of truth. Foreign keys, cascades, enums, and indexes encode
domain invariants in the schema rather than relying on application discipline.

**Where** — `packages/db/src/schema/*` (Drizzle).

**Maps to** — `docs/database-schemas.md`; `docs/backend-architecture.md` core infrastructure (Postgres).

**Example** — Deleting a project cascades to its artifacts and artifact versions. There is no cleanup
code path that can forget a child row; the database guarantees no orphans.

**Code**

```ts
// packages/db/src/schema/artifacts.ts
projectId: uuid('project_id')
  .notNull()
  .references(() => projects.id, { onDelete: 'cascade' }),
// artifacts.id is a uuid PK; artifact_versions.artifact_id cascades the same way
```

_`packages/db/src/schema/artifacts.ts:83-85,156-158`_

**Why it matters** — Invariants that the database can enforce are cheaper and safer than repeated
application checks, especially across async workers.

---

## 4. ACID transactions

**Concept** — Multi-step writes that must all succeed or all fail run inside `db.transaction()`. This
keeps related tables consistent under failure and concurrency.

**Where** — Artifacts, tasks, milestones, and the AI worker.

**Maps to** — `docs/backend-architecture.md` synchronous request path; `docs/system-design.md`
functional requirements around planner/artifact integrity.

**Example** — Completing a task must also advance the project's `currentTaskId`. If the second write
fails, the task stays incomplete; the user never sees a half-applied state.

**Code**

```ts
// apps/api/src/modules/tasks/service.ts
await db.transaction(async (tx) => {
  const txRepository = TaskRepository(tx);
  await txRepository.completeTask(id);
  // ...find the next task, then:
  await txRepository.setCurrentTask(projectId, nextTaskId);
});
```

_`apps/api/src/modules/tasks/service.ts:38-85`; other examples:
`apps/api/src/modules/artifacts/service.ts:214-240`,
`apps/api/src/modules/milestones/service.ts:30-40`, and
`apps/api/src/modules/deliverables/worker.ts:45-108`._

**Why it matters** — The transaction boundary is where "one logical operation" becomes real. It is also
what lets the code use a single repository layer everywhere (#1).

---

## 5. Pessimistic locking (`SELECT … FOR UPDATE`)

**Concept** — When a value is computed from the current maximum (`latest version + 1`), concurrent writers
must be serialized. A row lock on the parent artifact makes the read-compute-write sequence safe; there
is no unique constraint on `(artifact_id, version)` to catch a collision. The same lock-the-parent move
protects replacing all rows for a parent — a knowledge source's chunks: the lock makes overlapping runs
take turns, and a unique index backs it up if a future path forgets the lock.

**Where** — `apps/api/src/modules/artifacts/` (adding a new artifact version);
`apps/api/src/modules/knowledge/` (replacing a source's chunks during ingestion).

**Maps to** — Concurrency control in the artifact-editing flow from `docs/system-design.md`
("User can edit an artifact … manually or through an editor"); see #27 for the Postgres isolation
mechanics behind the chunk case.

**Example** — Two saves for the same artifact overlap:

```
A: BEGIN, lock artifact, read max(version)=1
B: BEGIN, tries to lock artifact → waits
A: INSERT version 2, COMMIT, release lock
B: acquires lock, reads max(version)=2
B: INSERT version 3, COMMIT
```

Without the lock both read `1` and both insert version `2`, corrupting history.

The same thing happens when a source's chunks are replaced:

```
A: BEGIN, lock source S, DELETE old chunks, INSERT new chunks
B: BEGIN, lock source S → waits
A: COMMIT, release lock
B: gets the lock, DELETE removes A's chunks, INSERT its own, COMMIT
```

Without the lock, B's `DELETE` starts with a snapshot from before A commits, misses A's new rows, and
inserts a second set — so every `chunk_index` appears twice. #27 walks through why.

**Code**

```ts
// apps/api/src/modules/artifacts/service.ts
const txRepository = ArtifactRepository(tx);
ensureExists(await txRepository.lockById(artifactId), NotFoundError('Artifact not found.'));
const next = (await txRepository.latestVersionNumber(artifactId)) + 1;
await txRepository.insertVersion({ id: versionId, artifactId, version: next, ... });
```

_`apps/api/src/modules/artifacts/service.ts:285-298`; the lock itself is
`SELECT … FOR UPDATE` in `apps/api/src/modules/artifacts/repository.ts:166-174`._

```ts
// apps/api/src/modules/knowledge/service.ts
await db.transaction(async (tx) => {
  const txRepository = KnowledgeRepository(tx);
  await txRepository.lockSourceForUpdate(sourceId); // SELECT … FOR UPDATE on knowledge_sources
  await txRepository.deleteChunksForSource(sourceId);
  await txRepository.insertChunks(rows);
  // ...
});
```

_`apps/api/src/modules/knowledge/service.ts:386-406`; lock at
`apps/api/src/modules/knowledge/repository.ts:27-35`; unique backstop
`knowledge_source_chunks_source_chunk_idx` in `packages/db/src/schema/knowledge.ts:114-117`._

**Why it matters** — Concurrent edits need not be simultaneous to the millisecond: double-clicks, two
tabs, retries, and AI writes easily overlap. The lock makes the invariant "version numbers are unique and
monotonic" hold across all writers, and for chunk replacement the lock serializes the runs while the
unique index turns a missed lock into a failed transaction instead of duplicate chunks.

---

## 6. Append-only versioning with immutable blob keys

**Concept** — Edits create new versions; old versions are never overwritten. Each version's bytes live
under a unique storage key, so history and downloads stay reproducible.

**Where** — `apps/api/src/modules/artifacts/service.ts`, `artifact_versions` table.

**Maps to** — `docs/system-design.md`: "User can manage … the artifacts"; artifact detail/history view.

**Example** — Editing an artifact from v1 to v2 uploads to a new S3 key (`…/artifactId/versionId`) and
inserts a new `artifact_versions` row. Downloading v1 later still returns the original bytes.

**Code**

```ts
// apps/api/src/modules/artifacts/service.ts
function buildStorageKey({ projectId, artifactId, versionId }) {
  return `artifacts/${projectId}/${artifactId}/${versionId}`;
}
```

_`apps/api/src/modules/artifacts/service.ts:744-755`; version inserts at `:229-238,289-298`._

**Why it matters** — Immutable keys remove the need for overwrite semantics or copy-on-write logic, and
make cleanup a straightforward "delete every version key" operation.

---

## 7. Idempotency, workflow steps, and job deduplication

**Concept** — Idempotency means repeating an operation leaves the same final state. Async workflows need it
at two levels: a deterministic job ID dedupes _queueing_, and derived-key upserts/replaces make _writes_
converge. Not every workflow step has this property — append-only steps don't.

**Where** — Knowledge ingestion, AI kickoff, research, deliverables, chat.

**Maps to** — `docs/backend-architecture.md` asynchronous operations (BullMQ); `docs/ai-architecture.md`
workflow principles.

**Example** — A user re-submits the same knowledge source. The producer removes the prior job and re-adds
it under `jobId: ingest-${source.id}`, so two workers never ingest the same source in parallel. The worker
then replaces that source's chunks in one transaction, so a retry overwrites instead of appending.

**Code**

```ts
// apps/api/src/modules/knowledge/queues.ts
await queue.remove(jobId);
await queue.add(name, data, {
  removeOnComplete: true,
  removeOnFail: { count: 5000 },
  ...options,
  jobId,
});
```

_`apps/api/src/modules/knowledge/queues.ts:28-36`; same pattern in
`apps/api/src/modules/ai/queues.ts:34-59` and `apps/api/src/modules/research/queues.ts:34-61`._

**Not every workflow step is idempotent.** Three levels, strongest to weakest:

- **Idempotent (repeat converges)** — derived key + upsert/replace, or an absolute status set. Knowledge
  chunk replace (`apps/api/src/modules/knowledge/service.ts:386-406`, serialized by the row lock and
  unique index from #5 / #27), inline storage cleanup
  (`apps/api/src/modules/knowledge/service.ts:139-147,152-163`, backed by
  `apps/api/src/storage-keys.ts:209-231`), thumbnail overwrite
  (`apps/api/src/thumbnails/index.ts:50-52`, `apps/api/src/thumbnails/queue.ts:33`), kickoff stage upsert
  (`apps/api/src/modules/kickoff/repository.ts:36`), kickoff finalize
  (`apps/api/src/modules/kickoff/worker.ts:108-122`), and same-reply artifact dedupe
  (`apps/api/src/modules/ai/tools/createArtifact.ts:160-176`).
- **Resume-safe, not idempotent (scoped to one `runId`)** — retrying the same run reuses saved work, but a
  new run is a new side effect. Research (`apps/api/src/modules/research/stage.ts:147-189,303`), kickoff
  checkpoints (`apps/api/src/modules/kickoff/generate/index.ts:85-106`), and the deliverable write
  (`apps/api/src/modules/deliverables/worker.ts:71-83`).
- **Not idempotent (append/insert per call)** —
  `apps/api/src/modules/projects/routes/completeOnboarding.ts:71-133` (duplicates milestones/tasks), the
  new-run POSTs (`apps/api/src/modules/projects/routes/submitOnboarding.ts:56-65`,
  `apps/api/src/modules/projects/routes/suggestDeliverables.ts:78-87`,
  `apps/api/src/modules/research/service.ts:107`), and
  `apps/api/src/modules/ai/routes/postMessage.ts:163,406`.

**Why it matters** — Retries and user impatience are normal. Job dedup gives at-most-once queueing;
idempotent writes give at-least-once convergence. Append-only steps need a guard of their own (see #24),
because a retry is not free.

---

## 8. Queue-based asynchronous processing

**Concept** — Expensive work (extraction, embeddings, LLM runs, research polling) is pushed to BullMQ and
handled by workers, keeping HTTP responses fast and failures retryable.

**Where** — `apps/api/src/startWorkers.ts`; knowledge, AI, research, and thumbnail workers (plus a dev ping worker).

**Maps to** — `docs/backend-architecture.md` §2 (Request Architecture): synchronous vs asynchronous
operations.

**Example** — Uploading a large PDF returns immediately with `pending`. The ingestion worker later
extracts text, chunks it, embeds the chunks, and flips the source to `ready`; the UI sees progress without
holding the request open.

**Code**

```ts
// apps/api/src/startWorkers.ts
const knowledgeWorkder = KnowledgeWorker();
const aiWorker = AIWorker();
const researchWorker = ResearchWorker();
const thumbnailWorker = ThumbnailWorker();
```

_`apps/api/src/startWorkers.ts:41-44`; the workers are collected in `globalForWorkers.nexusWorkers`
at `:49-54`. The singleton guard at `:22-30` avoids duplicate workers during dev hot reload._

**Why it matters** — Decoupling request latency from work duration is the core reason the system stays
responsive while doing AI-scale processing.

---

## 9. Worker concurrency and distributed job locks

**Concept** — Each worker declares how many jobs it runs at once, and BullMQ holds a per-job lock for
`lockDuration`. If a worker dies, the lock expires and the job is retried instead of lost. The lock only
controls who runs the job, though — when BullMQ gives up on a crashed or stalled job, it fails it
outside the processor, so the worker's `failed` listener has to set the final DB status.

The job lock is renewed from the worker's own event loop. If CPU work starves that loop past
`lockDuration`, renewal can be missed and BullMQ marks the job **stalled**, moves it back to waiting,
and another attempt can start it while the first callback is still running — see #28 for the per-run
lease that stops an AI run from double-running in that case.

**Where** — `apps/api/src/modules/knowledge/worker.ts`, `apps/api/src/modules/research/worker.ts`,
`apps/api/src/modules/ai/worker.ts`.

**Maps to** — `docs/backend-architecture.md` asynchronous processing (workers).

**Example** — Three knowledge sources arrive together; the worker processes three at a time. If a worker
crashes mid-ingestion, the lock expires and another worker resumes the job (see #11 for resume state).
Picture a source stuck on `processing` after the worker crashed: after the last stalled retry, BullMQ gives
up on the job, and nothing inside `processSource` ever runs to tell the row it's done. The worker's
`failed` listener catches that and switches the source to `failed`, so the page stops spinning. Earlier
retries leave it `processing` for the next try, and a late failure can't overwrite a source that already
made it to `ready`.

**Code**

```ts
new Worker(KNOWLEDGE_QUEUE, handler, {
  connection: getRedis(),
  concurrency: 3,
});
```

_`apps/api/src/modules/knowledge/worker.ts:30`; `lockDuration` for long AI jobs:
`apps/api/src/modules/research/worker.ts:81` (5 minutes) and `apps/api/src/modules/ai/worker.ts:108`
(60 seconds — the AI queue recovers via the run lease in #28 instead of a long lock)._

```ts
// apps/api/src/modules/knowledge/worker.ts
knowledgeWorker.on('failed', async (job, err) => {
  if (!job) return;
  const maxAttempts = job.opts.attempts ?? 1;
  const finalAttempt = job.attemptsMade >= maxAttempts || err instanceof UnrecoverableError;
  if (!finalAttempt) return;

  await knowledgeService.markSourceFailed({
    sourceId: job.data.sourceId,
    errorMessage: err.message,
  });
});
```

_`apps/api/src/modules/knowledge/worker.ts:34-46`; the failed handler calls `markSourceFailed`
(`apps/api/src/modules/knowledge/service.ts:433-441`), which updates only a still-`processing` row
(`apps/api/src/modules/knowledge/repository.ts:73-80`)._

**Why it matters** — Concurrency is a throughput knob, while the lock is a correctness guarantee. But the
lock only stops two workers from running the same job at once; the failed listener is what keeps the
database honest when BullMQ gives up on the job and no worker is running it anymore.

---

## 10. Retry with backoff, jitter, and failure classification

**Concept** — Transient failures are retried with exponential backoff plus jitter; permanent failures
fail fast so they don't burn retries. The classification is explicit, not a catch-all.

**Where** — BullMQ job options, the DeepSeek provider, the research loop, and `queue-errors.ts`.

**Maps to** — `docs/ai-architecture.md` provider reliability rules; `docs/backend-architecture.md`
worker retries.

**Example** — An embedding call returns `429`; the job retries after ~2s, then ~4s (plus jitter so parallel
jobs don't sync up). A `404` URL fails immediately and marks the source `failed` instead of retrying three
times.

**Code**

```ts
// apps/api/src/modules/ai/providers/deepseek/index.ts
await sleep(BASE_RETRY_DELAY_MS * 2 ** attempt + Math.random() * 100, signal);
```

_`apps/api/src/modules/ai/providers/deepseek/index.ts:167`._

```ts
// apps/api/src/queue-errors.ts
if (isUnrecoverable(error)) {
  const text =
    typeof message === 'function'
      ? message(error)
      : (message ?? (error instanceof Error ? error.message : String(error)));
  throw new UnrecoverableError(text);
}
throw error; // BullMQ retries the original error
```

_`apps/api/src/queue-errors.ts:18-39`; retryable-only predicate in `research/retry.ts:14-16`._

**Why it matters** — Retrying a permanent error wastes budget and delays the user-visible failure; not
retrying a transient error makes the system look flaky. The explicit predicate is the contract.

---

## 11. Checkpointing and resumability

**Concept** — Long multi-stage jobs persist each completed stage. On retry they reuse finished work
instead of re-calling (and re-paying for) the model.

**Where** — Kickoff plan generation, research runs.

**Maps to** — `docs/ai-architecture.md` workflow principles (multi-stage AI workflows).

**Example** — Milestones generate successfully, then the summary call fails. On the BullMQ retry, the
checkpoint supplies the milestones, so only the summary is regenerated. Research rows do the same with a
saved `requestId`: a restart re-polls the existing paid request instead of submitting a new one. Kickoff
also splits milestones and summary into separate stages, so each has its own checkpoint and budget
(`apps/api/src/modules/kickoff/generate/index.ts:81-112`).

**Code**

```ts
// apps/api/src/modules/kickoff/generate/index.ts
let milestones = checkpoint?.milestones;
if (!milestones) {
  milestones = (await generateMilestones(context)).milestones;
  await onMilestones?.(milestones, usage);
}
// ...
let summary = checkpoint?.milestones ? checkpoint.summary : undefined;
if (!summary) summary = (await generateSummary(context, milestones)).summary;
```

_`apps/api/src/modules/kickoff/generate/index.ts:85-106`; resume logic for research:
`apps/api/src/modules/research/stage.ts:147-189`._

**Why it matters** — A failure late in a multi-call workflow should cost one call, not the whole run.
Checkpointing turns "retry" into "continue".

---

## 12. Timeouts, deadlines, and cancellation

**Concept** — Every long operation has a bound: a research deadline, a whole-run timeout, an SSE idle
timeout, and abort signals that propagate into provider calls and sleeps.

**Where** — Research stage, AI worker, DeepSeek provider, server bootstrap, web SSE reader.

**Maps to** — `docs/backend-architecture.md` request lifecycle; `docs/ai-architecture.md` cost/latency
controls.

**Example** — A user closes the chat tab mid-answer. The request's `AbortSignal` aborts the LLM stream and
the pending backoff sleep, so the system stops generating (and billing) immediately.

**Code**

```ts
// apps/api/src/modules/research/stage.ts
const RESEARCH_TIMEOUT_MS = 3 * 60 * 1000;
const deadline = startedAt.getTime() + RESEARCH_TIMEOUT_MS;
while (Date.now() < deadline) {
  /* poll */
}
```

_`apps/api/src/modules/research/stage.ts:25-35,323-327`. Abort-aware provider retry and sleep:
`deepseek/index.ts:122-140,147-170,255-258`; SSE idle timeout: `apps/api/src/index.ts:9-11`._

**Why it matters** — Without deadlines, one stuck dependency can pin a worker forever. Cancellation also
stops work the user no longer wants.

---

## 13. Object storage offload with presigned URLs

**Concept** — File bytes live in S3/MinIO; PostgreSQL stores only metadata and keys. Clients upload and
download directly against short-lived presigned URLs, so the API never proxies large bodies. Storage
keys are project-scoped: knowledge uploads start under `knowledge/<projectId>/<uuid>` and relocate to
the content-addressed `files/<projectId>/<hash>` during ingestion, while chat attachments content-address
on confirm — so identical files share one object (see #25).

**Where** — `apps/api/src/storage.ts`, `apps/api/src/storage-keys.ts`, knowledge upload/download
routes, artifact content storage.

**Maps to** — `docs/backend-architecture.md` core infrastructure (S3/MinIO) and
`docs/system-design.md` knowledge/artifact management.

**Example** — The browser asks the API for an upload URL, then PUTs the file straight to S3. The API only
records `storageKey`, `mimeType`, and `size`, then enqueues ingestion. Download works the same way in
reverse.

**Code**

```ts
// apps/api/src/storage.ts
export async function presignPutUrl(key: string, contentType: string) {
  const command = new PutObjectCommand({
    Bucket: s3Bucket(),
    Key: key,
    ContentType: contentType,
  });

  const url = await getSignedUrl(getS3Client(), command, { expiresIn: 3600 });
  return { url, key, bucket: s3Bucket() };
}
```

_`apps/api/src/storage.ts:56-65`; download variant with a sanitized filename at `:68-77`._

**Why it matters** — Keeping bytes out of the API process avoids memory pressure and lets storage scale
independently. Presigned URLs keep credentials server-side.

---

## 14. Ingestion pipeline: chunking with overlap and embeddings

**Concept** — A document becomes retrieval-ready through a staged pipeline: extract → sanitize → chunk →
embed → persist. Chunks overlap so context isn't lost at boundaries, and the chunk replacement happens in
one transaction.

**Where** — `apps/api/src/modules/knowledge/` (`service.ts`, `chunk.ts`, `extract.ts`).

**Maps to** — `docs/knowledge-sources.md` (NotebookLM-style ingestion);
`docs/system-design.md` "User can add/delete their documents as AI will use it as knowledges".

**Example** — A PDF is extracted to text, null bytes are stripped, split into ~800-token chunks with ~10%
overlap, embedded when `OPENAI_API_KEY` is set, then all chunks for that source are replaced atomically.
If anything fails, the old chunks remain and the job retries. When a source is being moved to its
content-addressed key, ingestion extracts from the bytes it already fetched instead of reading S3 a
second time (`knowledge/service.ts:294-313,339-359`).

**Code**

```ts
// apps/api/src/modules/knowledge/chunk.ts
if (current.length + sentence.length > targetChars && current.length > 0) {
  chunks.push(current.trim());
  current = current.slice(-overlapChars) + '\n'; // carry context into the next chunk
}
current += sentence + '\n';
```

_`apps/api/src/modules/knowledge/chunk.ts:37-43`; the atomic replace + status flip:
`knowledge/service.ts:382-398`._

**Why it matters** — Chunking quality directly bounds retrieval quality. Overlap and atomic replacement
prevent "lost context" and "mixed old/new chunks" failure modes.

---

## 15. RAG context assembly with budgets

**Concept** — The model is given a small, always-on project context, and anything deeper is fetched by
tools. Every injected string is truncated to a budget so a single verbose field can't crowd out the rest.

**Where** — `apps/api/src/modules/ai/chat/contextBuilder.ts`, tool results in
`apps/api/src/modules/ai/chat/runChatLoop.ts`.

**Maps to** — `docs/ai-architecture.md` context/prompt principles; `docs/system-design.md` AI assistant.

**Example** — A chat turn gets project name, progress, current task, and up to 10 milestones, each
truncated (description 500 chars, titles 80). Deeper knowledge is pulled by a tool rather than stuffed
into the prompt up front.

**Code**

```ts
// apps/api/src/modules/ai/chat/contextBuilder.ts
export const truncate = ({ text, max }: { text: string; max: number }) =>
  text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;

lines.push(`Progress: ${project.progressPercentage}% (...)`);
// milestones.slice(0, MAX_MILESTONES) ...
```

_`apps/api/src/modules/ai/chat/contextBuilder.ts:10-17,28-69`; tool results capped at 6000 chars in
`apps/api/src/modules/ai/chat/runChatLoop.ts:17,249-255`._

**Coverage note — extra prompt sections.** Besides the general project card, the chat prompt adds a
bounded deliverable list, a compact block for the opened task, and attachment budgets (20k per file,
40k per turn): `contextBuilder.ts:79-163`, `attachmentContext.ts:4-5,22-71`.

**Coverage note** — Kickoff retrieval uses a floor-and-fill policy instead of one global top-K: every
source gets at least two chunks first, then the remaining budget is filled with the best chunks
project-wide. A single large document can't starve a short brief out of the context.
_`apps/api/src/modules/kickoff/context.ts:13-16,87-125`._

**Why it matters** — Context is a finite budget. Bounded assembly keeps prompts predictable in cost and
leaves room for the actual question.

---

## 16. Realtime updates: pub/sub, SSE, and polling fallback

**Concept** — Workers publish status changes to a Redis channel; an SSE route subscribes and forwards
them to the browser. Where SSE isn't needed, TanStack Query polls while work is in flight.

**Where** — Knowledge ingestion status → `knowledge:${projectId}` channel → SSE route; client polling in
`useKnowledge`.

**Maps to** — `docs/system-design.md` "User can manage AI knowledges, view/add/delete and search";
`docs/frontend-architecture.md` data fetching.

**Example** — A worker moves a source from `processing` to `ready`. The SSE stream pushes
`event: source` and the UI updates immediately. If the stream drops, the list hook polls every 3s while
any source is `pending`/`processing`, then stops.

**Code**

```ts
// apps/api/src/modules/knowledge/routes/index.ts
return streamSSE(c, async (stream) => {
  const subscriber = getRedis().duplicate();
  await subscriber.subscribe(channel);
  subscriber.on('message', (_channel, message) => {
    void stream.writeSSE({ event: 'source', data: message });
  });
  const ping = setInterval(() => {
    void stream.writeSSE({ event: 'ping', data: JSON.stringify({ at: Date.now() }) });
  }, 20_000);
  stream.onAbort(() => {
    clearInterval(ping);
    void subscriber.quit();
  });
  await new Promise<void>((resolve) => stream.onAbort(resolve));
});
```

_`apps/api/src/modules/knowledge/routes/index.ts:30-49`; publisher in `knowledge/helpers.ts:55-66`;
client parser in `apps/web/lib/Sse.ts:56-123`; polling fallback in `useKnowledge.ts:32-43`._

**Why it matters** — Push gives low latency; polling gives a simple, resilient baseline. Having both
means a dropped connection degrades UX instead of breaking it.

---

## 17. Resilience: graceful degradation, compensation, and error taxonomy

**Concept** — Optional dependencies degrade instead of failing the request; side effects that can't be
rolled back are cleaned up; non-critical writes are best-effort; errors share one taxonomy. Shared
storage is reference-aware: bytes are deleted only once nothing else points at them, an owner's new
key is persisted before the old copy is dropped, and each discard is best-effort — see #25.

**Where** — Research (optional), embeddings (optional), artifact upload/insert ordering, checkpoint
writes, `errors.ts`.

**Maps to** — `docs/ai-architecture.md` failure handling; `docs/backend-architecture.md` error model.

**Example** — With no Tavily key, kickoff still generates a plan without research. If the DB insert fails
after an S3 upload, the object is deleted so there's no orphan. A failed checkpoint save is logged and the
run continues, because the next retry can regenerate it.

**Code**

```ts
// apps/api/src/modules/artifacts/service.ts
await putObject(storageKey, body, mimeType);

try {
  const artifact = await db.transaction(async (tx) => {
    /* insert artifact + version */
  });
  return { artifact: toView(artifact), version: 1 };
} catch (error) {
  await discardObject(storageKey);
  throw error;
}
```

_`apps/api/src/modules/artifacts/service.ts:211-249`; best-effort cleanup in
`apps/api/src/storage-keys.ts:194-203` (also `artifacts/service.ts:242-244`); degrading research at
`research/stage.ts:113-114`; error taxonomy in `apps/api/src/errors.ts:4-80`._

**Why it matters** — Distributed steps can't be atomic. Deciding explicitly what is optional, what must
be compensated, and what is best-effort is what keeps partial failures from becoming corruption.

---

## 18. Security and access control

**Concept** — Authentication is session-based middleware; authorization is resource-level (workspace
membership), and unauthorized resources return `404` to avoid leaking existence. All external input is
validated at the boundary. Storage keys are project-scoped (`knowledge/<projectId>/…`,
`files/<projectId>/…`, `artifacts/<projectId>/…`, `thumbnails/…` derived from those keys) so shared
and derived objects — including content-addressed ones — never cross the tenant boundary (see #13, #25).

**Where** — `auth-middleware.ts`, per-module middlewares, route schemas, CORS, storage credentials.

**Maps to** — `docs/backend-architecture.md` and `docs/system-design.md` multi-user project model.

**Example** — A user who isn't a workspace member requests an artifact by ID. The access middleware loads
the artifact, resolves its project, checks membership, and returns `404 Artifact not found` — the same
response as a genuinely missing artifact.

**Code**

```ts
// apps/api/src/modules/artifacts/middlewares.ts
ensure(
  await ProjectsRepository(db).isWorkspaceMember(user.id, project.workspaceId),
  NotFoundError('Artifact not found.'),
);
```

_`apps/api/src/modules/artifacts/middlewares.ts:30-33`; auth middleware `auth-middleware.ts:13-29`;
CORS with credentials `app.ts:25-31`._

**Why it matters** — Distinguishing "forbidden" from "not found" tells an attacker a resource exists.
Treating them the same closes that information leak while keeping the same UX.

---

## 19. AI orchestration

**Concept** — A provider abstraction hides vendor SDKs behind one interface; a bounded tool loop lets the
model call tools, validates arguments, and feeds failures back as tool results so the model can recover.
Usage is captured and persisted.

**Where** — `apps/api/src/modules/ai/` (`providers/`, `chat/runChatLoop.ts`, `types.ts`).

**Maps to** — `docs/ai-architecture.md` provider abstraction, tool use, and streaming principles.

**Example** — The model asks for `searchKnowledge` with `{ query: 42 }`. The call is rejected by the
schema, the validation message is returned as the tool result, and the model retries with a string. The
loop is capped at 8 iterations, with the final pass tool-free so the turn always ends in text.

**Code**

```ts
// apps/api/src/modules/ai/chat/runChatLoop.ts
const parsed = validTool.parameters.safeParse(call.args);
if (!parsed.success) {
  const issues = z.prettifyError(parsed.error);
  content = `Invalid arguments: ${issues}${notSavedHint(call.name)}`;
  failed = true;
} else {
  const result = await runTool({ tool: validTool, ctx, args: parsed.data });
  content = result.content;
  failed = result.failed;
}
```

_`apps/api/src/modules/ai/chat/runChatLoop.ts:195-212`; iteration bound at `:15-16,99-101`; provider
instances in `ai/providers/index.ts:6-22`._

**Why it matters** — Models are unreliable in specific, recoverable ways. Validating at the tool boundary
and returning errors as data keeps a bad call from crashing the turn, while the iteration cap bounds cost.
DSML recovery (concept 19's provider path) is a defensive fallback for a provider streaming defect, not a
supported format: structured `delta.tool_calls` wins, and `streamChat` logs when it has to recover.

---

## 20. Frontend data layer

**Concept** — Server state lives in TanStack Query, keyed by a deliberate hierarchy; mutations invalidate
the right keys, the cache is updated optimistically where it helps, and only the onboarding draft is
persisted to localStorage.

**Where** — `apps/web/hooks/`, `apps/web/lib/providers.tsx`.

**Maps to** — `docs/frontend-architecture.md` data fetching/state split.

**Example** — Deleting a knowledge source immediately removes it from the cached list, then invalidates
the query to reconcile with the server. The onboarding draft survives a refresh because only its query
key is dehydrated; project/artifact lists are not written to storage.

**Code**

```ts
// apps/web/hooks/createMutation.ts
onSuccess: composeCallbacks(defaults.onSuccess, props?.onSuccess),
```

_`apps/web/hooks/createMutation.ts:43-61` (default invalidation + caller callback both run)._

```ts
// apps/web/lib/providers.tsx
dehydrateOptions: { shouldDehydrateQuery }, // only onboardingKeys.draft
```

_`apps/web/lib/providers.tsx:9-13,48-55`; key hierarchy in `hooks/queryKeys.ts`; optimistic list filter in
`hooks/useKnowledge.ts:93-108`._

**Why it matters** — A clear cache-key hierarchy makes invalidation precise and cheap. Persisting only
what must survive a reload avoids stale server data in localStorage.

---

## 21. Structured output (constrained generation)

**Concept** — The model is forced to answer through a typed schema instead of free prose. The schema both
defines the tool and validates the result, and validation is the trust boundary: JSON Schema guides
generation, Zod is what the application actually trusts.

**Where** — Kickoff milestones/summary, research brief, deliverable suggestions.

**Maps to** — `docs/ai-architecture.md` Structured Output (`:333-358`) and §27 principle 2
(`:1138-1140`).

**Example** — The model must call `generate_project_milestones`; its arguments are parsed (with
`jsonrepair` for near-valid JSON) and checked by `kickoffMilestonesSchema` before any row is written.
Positions are server-assigned from array order, so the model never has to emit derivable fields.

**Code**

```ts
// apps/api/src/modules/ai/generate/toolCall.ts
tool_choice: { type: 'function', function: { name: toolName } }, // forces the call
// ...
parsedArgs = JSON.parse(jsonrepair(toolCall.function.arguments));
// ...
const result = validateSchema.safeParse(parsedArgs);
```

_`apps/api/src/modules/ai/generate/toolCall.ts:92,128-131,151`; server-owned positions in
`apps/api/src/modules/kickoff/generate/index.ts:49-63`._

**Why it matters** — Prose parsing is brittle and lets malformed output reach the database. A forced schema
plus one validation gate turns "the model said something" into "the model returned usable data".

---

## 22. Corrective retry (error-feedback retry)

**Concept** — When output is structurally invalid, retry once with the exact failures fed back (field
paths, messages, missing keys) and a larger token budget. This is a semantic retry bounded to one attempt,
not the transient-infrastructure backoff in #10.

**Where** — Shared kickoff tool-call helper; research brief.

**Maps to** — `docs/ai-architecture.md` failure handling (`:900-921`): validate → retry if appropriate →
fall back.

**Example** — A response missing `dods` is retried with "missing required field(s):
milestones.0.tasks.1.dods" plus the granularity rules. If the retry hits `finish_reason: 'length'`, the run
fails with an actionable "split the scope" message; if the brief is merely over-length, it is clamped at a
sentence boundary.

**Code**

```ts
// apps/api/src/modules/ai/generate/toolCall.ts
const correction = buildCorrection(first);
const retry = await attemptToolCall({ messages: retryMessages, maxTokens: maxTokensRetry, ... });
if (retry.finishReason === 'length') throw new Error(/* actionable token-limit message */);
const recovered = recover?.(retry);
```

_`apps/api/src/modules/ai/generate/toolCall.ts:206-264`; salvage/clamp
`apps/api/src/modules/kickoff/generate/researchBriefSalvage.ts:11,34`._

**Why it matters** — Blind rerolls pay twice and often repeat the same mistake. Field-level feedback makes
the second attempt targeted, while the single-retry cap prevents endless repair loops.

---

## 23. Human-in-the-loop (HITL) approval

**Concept** — AI produces drafts; a human reviews and approves; only then does the application write
authoritative domain rows. The model never commits state.

**Where** — AI Project Kickoff draft → commit.

**Maps to** — `docs/ai-architecture.md` §27 principles 3–4 ("AI suggests, application executes";
"human-in-the-loop") and the kickoff implementation note (`:514`).

**Example** — Kickoff stores its plan on `ai_runs`/`project_onboarding`. Nothing creates `milestones` or
`tasks` until the user calls `completeOnboarding`, which is the single code path allowed to write them.

**Code**

```ts
// apps/api/src/modules/projects/routes/completeOnboarding.ts
await db.transaction(async (tx) => {
  const [createdMilestone] = await tx.insert(milestones).values(/* ... */).returning();
  // tasks, steps, dods ...
});
```

_`apps/api/src/modules/projects/routes/completeOnboarding.ts:67-133`; the draft-producing worker is
`apps/api/src/modules/kickoff/worker.ts:108-122`._

**Why it matters** — Model output is probabilistic; approval is the point where a suggestion becomes
durable state. Keeping one commit path makes that boundary auditable and prevents the AI from silently
mutating the project.

---

## 24. Optimistic concurrency control (stale-write rejection)

**Concept** — A writer records the version token it read and applies its write only if the stored token
still matches; otherwise the write is rejected. This is not BullMQ's `lockDuration` — that lock only
guarantees one worker owns the job while it can renew it (see #28). Here the concern is newer data, so
no DB row lock is held while the multi-minute LLM call runs.

**Where** — Deliverable-suggestion run writing back to onboarding.

**Maps to** — General concurrency-control concept; complements the pessimistic lock in #5.

**Example** — Each suggestion run is stored as `project_onboarding.deliverableRun`. A newer submit
overwrites that token. When an older run finishes, its transaction sees `deliverableRun !== runId`, marks
itself "Superseded by newer onboarding inputs", and skips deleting/replacing deliverables.

**Code**

```ts
// apps/api/src/modules/deliverables/worker.ts
if (!onboarding || onboarding.deliverableRun !== runId) {
  await tx
    .update(aiRuns)
    .set({ status: 'failed', errorMessage: 'Superseded by newer onboarding inputs.' })
    .where(eq(aiRuns.id, runId));
  return false;
}
```

_`apps/api/src/modules/deliverables/worker.ts:55-67`; token written at
`apps/api/src/modules/projects/routes/suggestDeliverables.ts:93`; job lock at
`apps/api/src/modules/ai/worker.ts:40-44`._

**Why it matters** — BullMQ's `lockDuration` only guards job ownership; it says nothing about newer data
superseding the run. The optimistic token check closes that write-time race without holding a DB row lock
across the LLM call.

---

## 25. Content-addressed storage with reference-aware deletion

**Concept** — Uploaded bytes are keyed by a SHA-256 of their content (`files/<projectId>/<hash>`),
so identical uploads within a project resolve to one S3 object instead of separate copies. Because
several rows can point at one object, deletes are reference-aware: the bytes are only removed once
no chat attachment or knowledge source still references the key, and a row's new key is persisted
before the old copy is dropped.

**Where** — `apps/api/src/storage-keys.ts` (hashing, relocation, shared-bytes reuse, refcounted
discard) and `apps/api/src/storage-references.ts` (which keys are still referenced).

**Maps to** — Extends #13 (object storage offload); relocation is idempotent via #7, and the delete
path carries the best-effort concern from #17. Concurrent reuse and deletion are serialized by the
distributed lock in #26.

**Example** — The same 2 MB PDF is uploaded to a chat and added as a knowledge source. Both hash to
one key, so the second upload finds the object via `getObjectSize` and skips writing. Later, deleting
the chat removes its attachment rows but keeps the object, because the knowledge source still
references it; only a genuinely orphaned object is discarded.

**Code**

```ts
// apps/api/src/storage-keys.ts
export function contentStorageKey({ projectId, hash }) {
  return `files/${projectId}/${hash}`; // project-scoped: shared bytes never cross tenants
}

// reuseSharedBytes: hash the bytes, persist the canonical key, then drop the old per-upload copy
const canonical = contentStorageKey({ projectId, hash: contentHash(body) });
await persistKey(canonical);
await discardUnreferencedObjects({ db, keys: [storageKey] });
```

_`apps/api/src/storage-keys.ts:21-29,238-279`; reference check in
`apps/api/src/storage-references.ts:10-44`; callers in
`ai/attachments/service.ts:134-140` and `knowledge/service.ts:304-313`._

**Why it matters** — Sharing one object across owners saves storage but makes per-owner deletion
dangerous: deleting it for one row would corrupt another, and skipping deletion leaks orphans.
Content-addressing plus a reference check keeps both the cost saving and correctness.

---

## 26. Distributed locking for check-then-act on shared external state

**Concept** — Sometimes two operations on the same file must not overlap. One points a row at a
shared S3 object (reusing it); the other checks "does anything still use this object?" and then
deletes it. The database can't wrap the S3 delete in a transaction, so we put a short-lived lock on
that file's key. While one side holds the lock the other waits, so the "is it used?" check can be
trusted.

**Where** — `apps/api/src/storage-keys.ts` (`withStorageKeyLock`, `reuseSharedBytes`,
`discardUnreferencedObjects`); used by the knowledge, attachments, and conversations modules.

**Maps to** — Protects #25; compares with #5 (row locks), #9 (job locks), and #24 (version checks) —
the same "don't let two writers overlap" goal, just with the lock kept in a different place.

**Example** — A user deletes the last knowledge source that uses `files/p/hash` while another uploads
the same file into a chat. With the lock: if the delete goes first, the upload finds the object gone
and writes it again; if the upload goes first, the delete sees the new row and keeps the file.
Without the lock, the upload could trust a file the delete then removes.

**Coverage note — the three options we compared.**

- **A. Postgres advisory lock (`pg_advisory_xact_lock`)** held during the S3 calls. Correct and no
  new dependency, but the lock ties up a database connection for the whole S3 wait, so many deletes
  at once (e.g. a chat with many attachments) can exhaust the connection pool.
- **B. Redis lock (chosen)** — a `SET … NX PX` key that is released safely. Same protection, but no
  database connection is held during S3. The lock's TTL is renewed every ~10s while the work runs
  (capped at 2 minutes), so a slow call can't outlive the lock. Costs: you may only release or renew
  a lock you still own (token check), and this path now depends on Redis — if Redis is down, deletes
  are skipped and files are left behind, which is safer than deleting something still in use. The gap
  can only reopen if an operation gets stuck past the 2-minute cap: renewal stops, the lock expires
  about 30s later, and the delete is then unguarded. For example: a delete decides "nothing uses this
  file" at t=0 but is still waiting on S3 at t=30, when its lock expires; an upload then takes the
  now-free lock, sees the file still there (the delete hasn't finished), and saves a row pointing at
  it; the delete finally finishes at t=35 and removes the file, so that row now points at a file that
  is gone. With renewal, this needs a >2-minute hung operation, not just a slow one.
- **C. Deferred cleanup** — queue a delayed job that re-checks usage before deleting. No lock and no
  held connection, and it repairs itself (a later upload re-creates a missing file). But deletes
  happen later, files linger for a while, a lost job leaves a file behind forever, and there is still
  a tiny gap between the check and the delete unless the job also locks.

**Why B** — deletes stay immediate and correct, no database connection is parked during S3, and there
is no queue or cleanup delay. Its only new risk (lock expiry/release) is covered by TTL renewal up to
a 2-minute cap and a release that only removes the lock it still owns.

**Code**

```ts
// apps/api/src/storage-keys.ts
await withStorageKeyLock(canonical, async () => {
  if ((await getObjectSize(canonical)) === null) await putObject(canonical, body, mimeType);
  await persistKey(canonical); // reference is written while the lock is held
});

await withStorageKeyLock(key, async () => {
  const referenced = await referencedStorageKeys({ db, keys: [key] });
  if (!referenced.has(key)) await discardObject(key); // check + delete under the same lock
});
```

_`apps/api/src/storage-keys.ts:124-191` (lock helper), `:209-231` and `:238-279` (the two critical
sections)._

**Why it matters** — When two steps touch both the database and an outside store, you must choose
where the lock lives, and each choice moves a cost: a held database connection (DB lock), lock
lifetime plus a Redis dependency (Redis lock), or slower cleanup plus jobs that can be lost (deferred
cleanup). The design decision is picking the cost you can live with.

---

## 27. Transaction isolation: READ COMMITTED and EvalPlanQual

**Concept** — PostgreSQL's default isolation level is `READ COMMITTED`. Each statement gets its own
**snapshot** of committed data, taken the moment that statement starts: it never sees uncommitted
changes, and it doesn't see commits that land while it's running. So two statements in the same
transaction can see different things. For `UPDATE`, `DELETE`, and `SELECT … FOR UPDATE` that touch a
row another transaction is changing, Postgres waits for that transaction to finish, then re-checks
just the rows it was already trying to change (`EvalPlanQual`) — it does not take a new snapshot for
the statement. (Repeatable Read instead uses one snapshot for the whole transaction and raises a
serialization error if a concurrent update conflicts; Serializable adds conflict detection on top.)

**Why the delete waits but the insert doesn't** — `DELETE` already picked specific rows and needs
row locks on them; if another transaction is changing those same rows, it waits. `INSERT` is adding
brand-new rows, so there's no existing row to lock and nothing to wait on (until a unique index gives
it something to collide with). When the other transaction commits, the waiting `DELETE` re-checks
only the rows it was already handling (`EvalPlanQual`): they're gone, so it skips them. The newly
inserted rows never enter that check — they weren't in the statement's snapshot. The next `INSERT`
runs as a new statement with a new snapshot, but it only adds rows; it doesn't remove the other set.

**Why Postgres does this** — It's a deliberate trade-off. `READ COMMITTED` avoids table-wide
predicate locks so reads and writes mostly don't block each other; it takes row locks only on
existing rows being updated or deleted, and after a wait it re-checks just those rows instead of
re-scanning the whole table. The cost is the SQL standard's **phantom**: rows inserted by another
transaction can appear — or be missed — between operations (a phantom read). That's exactly what
happened with the duplicate chunks.

**Where** — Every transaction in the app runs at this default; the chunk replacement in
`apps/api/src/modules/knowledge/` is where the distinction mattered.

**Maps to** — Complements #5 (row locks) and #7 (idempotent replace); see the sources below.

**Example** — Two chunk replacements for the same source overlap. Start with 3 old chunks:

```
A: BEGIN, DELETE old chunks (locks those rows), INSERT A0..A2
B: BEGIN, DELETE old chunks → snapshot was taken before A committed, so it blocks on A's row locks
A: COMMIT → old rows gone, A0..A2 now committed
B: wakes up, re-checks only the old rows it wanted to delete → already gone, so it deletes 0;
   A0..A2 weren't in its snapshot, so they are never considered
B: INSERT B0..B2 (new statement, new snapshot) → COMMIT
```

Result: `A0..A2` and `B0..B2` — every `chunk_index` twice. The row lock makes B wait before its
`DELETE` starts, so after A commits B's fresh `DELETE` statement sees and removes A's chunks; the
unique index fails B's insert if it ever gets that far.

**Code**

```ts
// apps/api/src/modules/knowledge/service.ts
await db.transaction(async (tx) => {
  const txRepository = KnowledgeRepository(tx);
  await txRepository.lockSourceForUpdate(sourceId); // SELECT … FOR UPDATE on knowledge_sources
  await txRepository.deleteChunksForSource(sourceId);
  await txRepository.insertChunks(rows);
  // ...
});
```

```ts
// packages/db/src/schema/knowledge.ts
uniqueIndex('knowledge_source_chunks_source_chunk_idx').on(
  table.knowledgeSourceId,
  table.chunkIndex,
),
```

_`apps/api/src/modules/knowledge/service.ts:386-406`; lock in
`apps/api/src/modules/knowledge/repository.ts:27-35`; unique index at
`packages/db/src/schema/knowledge.ts:114-117`; migration with pre-index dedupe in
`apps/api/drizzle/0037_dry_beyonder.sql`._

**Why it matters** — "Wrapped in a transaction" doesn't mean overlapping transactions behave as if
they ran one after another — the isolation level decides what each statement can see. Knowing the
`READ COMMITTED` rules tells you why a parent row lock and a unique constraint are both needed here.

**Sources** — [PostgreSQL 13.2 Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED)
(Read Committed snapshot, row wait and re-check rules); [PostgreSQL 13.3 Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html);
[PostgreSQL executor README — EvalPlanQual](https://github.com/postgres/postgres/blob/master/src/backend/executor/README#evalplanqual-read-committed-update-checking).

---

## 28. Single-flight AI runs with a Redis lease

**Concept** — BullMQ protects a job with a **job lock**: a Redis key with a TTL (`lockDuration`) that
the worker tries to renew while the job runs. The renewal is a timer in the same process, so if the
event loop is blocked past the TTL, the lock can expire. BullMQ then treats the job as **stalled**,
moves it back to waiting, and another attempt can start the same job while the first callback is still
running. A `jobId` doesn't stop this: job-id dedupe only runs when a job is added (`queue.add`), not
when a stalled job is re-queued.

For AI runs that cost real money, the AI queue adds a second, longer-lived **per-run lease** in Redis
(`lock:ai-run:<runId>`): only one attempt at a time may work on an `ai_runs` row. It's a lease, not a
plain mutex: `SET key token NX PX ttl` takes it atomically, the random token identifies the owner, and
renew/release are small Lua scripts that check the token first. The TTL is what frees the lease if the
holder dies. Redis's own lock docs warn not to trust a lease forever for a slow process and recommend a
**fencing** check at the resource — here that is `lease.transaction`, which verifies the token right
before the terminal DB write.

**Where** — `apps/api/src/redis-lock.ts` (generic lease primitive), `apps/api/src/modules/ai/aiRunLease.ts`
(`withAiRunLease`, `releaseHeldAiRunLeases`), `apps/api/src/modules/ai/worker.ts` (`handOffAiJobs`, the
60s job lock, and the `isAiRunTimedOut`/`aiRunTimeoutMessage` helpers); the SIGTERM/SIGINT shutdown
handler in `apps/api/src/startWorkers.ts`; the read-time deadline in `apps/api/src/modules/ai/service.ts`;
terminal writes in `apps/api/src/modules/kickoff/worker.ts` and `apps/api/src/modules/deliverables/worker.ts`.

**Maps to** — Builds on the BullMQ job lock in #9 and the Redis lock pattern in #26; protects the
`ai_runs` lifecycle in #19 and #24 (a lease fence is not optimistic versioning — it only says who may
write now).

**Example** — A is running a kickoff run for `R`; its BullMQ job lock expires while the event loop is
blocked. BullMQ marks the job stalled and gives it to B while A's callback is still alive.

```
A holds lock:ai-run:R (90s TTL, renewed), so B gets "busy".
B checks ai_runs: still processing → waits 1s and checks again.
A unblocks, finishes the LLM call, runs its final write inside lease.transaction:
the Redis token still belongs to A → writes ai_runs = completed → commits.
A's handler returns → the lease is released.
B takes the lease, re-checks ai_runs → completed → skips without calling the LLM.
```

If A really crashed: renewal stops, the lease expires after its 90s TTL, and B takes over. If A was
frozen past the TTL, B takes over; when A later wakes, `lease.transaction` finds the token is gone and
throws `AiRunLeaseLostError`, so A writes nothing. (A may still have paid for an LLM call in that
extreme case.)

**Recovering after the process dies** — both locks have to let go before B can finish `R`: the BullMQ
job lock *and* the run lease. Releasing only the lease doesn't help, because B can't even see the job
until the job lock is free. How fast B takes over depends on **how** the process died — and those causes
are real OS signals, not product terms:

- **Deploy** — you push new code ("add a prompt"). The host starts the new version and sends the old
  process SIGTERM ("please shut down"). Every platform does this on a release: Railway, Render, Fly,
  Heroku, ECS, K8s. This is the *most common* case — daily or weekly in practice.
- **Restart** — the process is restarted for a config change, an unhealthy check, or you re-run
  `bun run dev`. Same polite SIGTERM, so it behaves like a deploy.
- **Crash** — the process dies on its own: an uncaught exception, a bug, a host moving the instance, a
  node reboot, or the platform `kill -9`-ing a wedged process. No warning, so no handler.
- **OOM (out of memory)** — the process hits its RAM limit and the kernel kills it instantly. Common on
  small instances: a huge upload, a big PDF/image preview, a giant AI response, or a slow leak over
  uptime. Also no warning.

Each maps to a different recovery time:

- **Deploy or restart (SIGTERM/SIGINT)**: the handler in `startWorkers.ts` runs — it re-queues in-flight
  jobs with `job.moveToWait(token)`, releases the held run leases, and exits. B picks the job up in
  **seconds**. A's half-finished AI call is cut off by the exit, and its lease is already released, so
  if it tries to save a result the write-time token check rejects and rolls back — B wins cleanly.
- **Crash or OOM (SIGKILL)**: no handler runs. The 60s job lock and 90s lease just expire, so B takes
  over in **~1.5–2 minutes**. No double-spend — the original A is dead.
- **Nobody recovers it**: `AIService.get` (what the UI polls every 3s) sees the run is still
  `queued`/`processing` past `AI_RUN_TIMEOUT_MS` with **no live lease** and flips it to `failed` on the
  next poll, so the spinner ends instead of hanging. This is a read-time deadline, not the worker's
  failure handler — a worker that never runs can't emit a failure, so the read path is what closes the
  loop.

**Code**

```ts
// apps/api/src/redis-lock.ts
const result = await getRedis().set(key, token, 'PX', ttlMs, 'NX');
if (result !== 'OK') return notAcquiredLease;
// release and renew run only when the stored token is still ours:
if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end
```

```ts
// apps/api/src/modules/ai/aiRunLease.ts
const assertHeld = async () => {
  if (!(await lease.isHeld())) throw new AiRunLeaseLostError();
};
const session: AiRunLease = {
  transaction: (write) =>
    db.transaction(async (tx) => {
      await assertHeld();
      return write(tx);
    }),
};
// if the lease is busy, poll until it is free or ai_runs is terminal (completed/failed)
```

_`apps/api/src/redis-lock.ts:88-150` (acquire/renew/release/`isHeld`, Lua at `:21-55`);
`apps/api/src/modules/ai/aiRunLease.ts` (TTL 90s at `:9`, renewal cap at `:12`, `releaseHeldAiRunLeases` at
`:23`, lease-wrapped session at `:88-114`); `handOffAiJobs` at `apps/api/src/modules/ai/worker.ts:34` plus
`isAiRunTimedOut`/`aiRunTimeoutMessage` at `:22-28`; SIGTERM/SIGINT handler at
`apps/api/src/startWorkers.ts:51-64`; read-time deadline at `apps/api/src/modules/ai/service.ts:16-33`;
`failIfStillActive` at `apps/api/src/modules/ai/repository.ts:51`; terminal writes at
`apps/api/src/modules/kickoff/worker.ts:117` and `apps/api/src/modules/deliverables/worker.ts:46,153`._

**Trade-offs** — The lease TTL is 90s (renewed every 30s) — just long enough to outlive the AI worker's
60s job lock, yet short enough that a crashed run isn't blocked long. Renewal stops after 30 minutes.
Renewal uses the same event loop, so a freeze past the TTL can still expire the lease; the fence then
blocks the stale write, but a duplicate provider call may already have happened. A waiting attempt
occupies a worker slot while it polls. A longer TTL means slower takeover after a real crash; a shorter
one means overlap sooner. The read-time deadline in `service.ts` is gated on "no live lease", so it only
declares a run dead when nothing is actually working on it. Single-instance Redis has the usual failover
caveat noted in the Redis lock docs.

**Why it matters** — A job lock lets a healthy worker prove it still owns a job; it can't help a worker
that is too busy to renew it. A separate per-run lease plus a write-time token check makes the AI run
single-flight and stops the late, stale copy from winning.

**Sources** — [BullMQ — Stalled Jobs](https://docs.bullmq.io/guide/workers/stalled-jobs);
[BullMQ — Job IDs](https://docs.bullmq.io/guide/jobs/job-ids);
[Redis — Distributed Locks](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/).
