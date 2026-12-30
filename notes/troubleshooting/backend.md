# Backend

## Knowledge ingestion → chunking

### Symptom

A source with no ASCII sentence punctuation (a Bengali-style transcript, or one long
whitespace-free blob) came back as a single oversized chunk instead of several — the input
could exceed the embedding model's cap.

### Root cause

`chunkText` only split paragraphs into sentences on `.!?`. Sentence punctuation is
language-specific, so non-Latin transcripts (words spaced, no ASCII `.`) and punctuation-free
runs returned from `sentenceSplit` as one giant "sentence" — no sentence boundary could bring
it under `targetChars`.

### Fix

After `sentenceSplit`, anything still over the cap goes through `hardSplit`: cut at the last
whitespace in the second half of the window, otherwise a hard cut at `maxChars`. The overlap
tail is still prepended to the next chunk.

### Verify

`bun test src/modules/knowledge/__tests__/chunk.test.ts` — unpunctuated non-Latin text, a
single whitespace-free run, overlap between chunks, and empty input returning `[]`.

## Knowledge ingestion → YouTube transcripts

### Symptom

Some videos failed ingestion with a generic transcript error, and retries kept failing.

### Root cause & fix

`YoutubeTranscript.fetchTranscript` was called with no language, so it depended on defaults and
failed ambiguously. It now requests English explicitly (`lang: 'en'`), and
`YoutubeTranscriptNotAvailableLanguageError` maps to "No English transcript is available for
this video."

### Tradeoff

A missing language can't be fixed by retrying, so it's classified unrecoverable via
`withUnrecoverable`; `YoutubeTranscriptTooManyRequestsError` stays retryable so rate limits
recover on backoff.

## Knowledge ingestion → source stuck in processing

### Symptom

A source stayed `processing` after a worker crash; the page kept polling and never showed `failed`.

### Root cause & fix

`processSource` only wrote `failed` in its own catch. When BullMQ gave up on a crashed or stalled
job, it failed the job outside `processSource`, and the worker's `failed` listener only logged — so
the row never changed. The listener now checks if this was the last try (out of attempts, or an
`UnrecoverableError`, which is how BullMQ reports a stalled job that ran out of retries) and calls
`markSourceFailed`. That update only touches rows still `processing`, so a late failure can't
overwrite `ready`, and earlier retries keep the row `processing` for the next try. No SSE needed —
the page's existing poll sees `failed`.

### Verify

`bun run typecheck` and `bun test src/modules/knowledge` pass. There is no worker-event test
harness, so the final/non-final and stalled-limit branches were checked by reading.

## Knowledge ingestion → duplicate chunks

### Symptom

After a stalled knowledge job was retried and both attempts ran, a source had every chunk twice —
same `chunk_index`, two rows — so search returned the same passage twice.

### Root cause

Two ingestion transactions overlapped. `jobId` stops a second enqueue, but a stalled job is re-queued
by BullMQ without going through `queue.add`, so the same job got a second concurrent run.

Each run replaced the source's chunks with `DELETE` + `INSERT` in one transaction. B's `DELETE`
started while A hadn't committed yet. Postgres is `READ COMMITTED` by default, so a statement works
from a **snapshot** of committed data taken when that statement starts: B's snapshot had the old
chunks and not A's new ones. B blocked on A's row locks. When A committed, B re-checked only the old
rows it was already trying to delete (`EvalPlanQual`), found them gone, and deleted 0. A's new rows
weren't in B's snapshot, so B never considered them. B's `INSERT` then ran as a new statement and
added its own set — with no unique constraint, both sets committed.

`INSERT` didn't wait because it's adding new rows; there's no existing row to lock. `DELETE` waited
because it had already picked the old rows and needed row locks on them. Postgres doesn't rescan the
whole table after a wait (it avoids table-wide locks so reads and writes mostly don't block each
other); the trade-off is that newly inserted rows can be missed — a phantom read. See §27 in
`notes/concepts.md` for the full mechanics.

### Fix

Two layers. The replace transaction now locks the source row first (`SELECT … FOR UPDATE`), so B
waits before its `DELETE` starts; once A commits, B's delete is a fresh statement whose snapshot
includes A's chunks, so it replaces them and one set remains. Migration `0037` also adds a unique
index on `(knowledge_source_id, chunk_index)` (after removing pre-existing duplicates), so even a
forgotten lock fails the insert instead of storing duplicates.

### Verify

`bun run typecheck` and `bun test`; migration applied with `bun run migrate`, and `bun run generate`
reports no pending schema changes. No concurrency test harness — the two-transaction timeline and
the lock/index guards were checked by reading and against the Postgres docs.

### Tradeoff

A stalled duplicate can still re-run extraction/embeddings; the row lock and unique index protect the
stored chunks, not duplicate provider work.

### Sources

[PostgreSQL 13.2 Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED);
[PostgreSQL executor README — EvalPlanQual](https://github.com/postgres/postgres/blob/master/src/backend/executor/README#evalplanqual-read-committed-update-checking).

## AI runs → duplicate delivery after a stall

### Symptom

A stalled AI run sometimes ran twice: two LLM calls, so double token spend, and both attempts wrote
`ai_runs` — last write wins, so one result vanished. A stale failure could also flip a finished run
back to `failed`, or a skipped duplicate could advance onboarding.

### Root cause

BullMQ's job lock is a Redis key with a TTL (`lockDuration`, 5 minutes for the AI worker) that the
worker renews while the job runs. The renewal timer lives in the worker's own event loop, so if that
loop is starved past the TTL, the lock expires and BullMQ marks the job **stalled** — it moves the job
back to waiting, and another attempt can start it while the first callback is still running. `jobId`
doesn't help here because dedupe only applies to `queue.add`, not to a re-queued stalled job.

With no per-run guard, both attempts set `ai_runs` to `processing`, both call the LLM, and both write
the final result; whichever finishes last wins.

### Fix

A second, longer-lived Redis lease per run (`lock:ai-run:<runId>`, 15-minute TTL, 30-minute max hold)
in `modules/ai/aiRunLease.ts`, built on the generic lease in `redis-lock.ts` (`SET token NX PX ttl`,
token-checked renew/release). A second attempt waits while the lease is held (or takes over after the
TTL if the holder died), re-checks `ai_runs`, and skips if the run is already `completed`/`failed`.

Before terminal writes, `lease.transaction` opens the DB transaction and first checks the Redis token
is still ours; if not it throws `AiRunLeaseLostError` and writes nothing. Kickoff's final update and the
deliverable write/fallback go through it (deliverables rethrows the lease error so fallback can't
overwrite the new owner). Failed/completed event handlers also ignore stale attempts: a failure handler
skips when another attempt holds the lease or the run is already `completed`, and onboarding only
advances when the run is `completed`.

### Verify

`bun run typecheck` and `bun test` pass (includes the 7 `redisLock` tests for acquire/release/loss
ownership). No forced-stall integration harness — the lease wait/skip and fence flow was checked by
reading and against the BullMQ/Redis docs. See §28 in `notes/concepts.md` for the full mechanics.

### Tradeoff

Lease renewal also runs on the same event loop, so a freeze past the 15-minute TTL can still expire the
lease and allow a duplicate provider call; the fence stops the stale write, not the extra spend.
Waiters occupy a worker slot. The research queue isn't wrapped yet, and there's no periodic reconciler.

### Sources

[BullMQ — Stalled Jobs](https://docs.bullmq.io/guide/workers/stalled-jobs);
[BullMQ — Job IDs](https://docs.bullmq.io/guide/jobs/job-ids);
[Redis — Distributed Locks](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/).

## Thumbnails → spreadsheets

### Symptom

Spreadsheet thumbnails (XLSX/CSV) came back as a failure icon — or never appeared — even for
valid files, and it was worse on wide sheets with many columns.

### Root cause

Office thumbnails went `file → Gotenberg (LibreOffice) → PDF → page 1 via pdf-to-img → WebP`.
LibreOffice's PDF export of some wide spreadsheets yields content that `pdf-to-img` (PDF.js on a
canvas) rejects — the "clip without a `Path2D`" case — so the render threw and failed the whole
thumbnail. Even when it worked, page 1 was a bad preview: wide sheets split and clip across
pages, so the result wasn't recognizable at thumbnail size.

### Fix

Route spreadsheet MIME types to `spreadsheetToWebp` _before_ the generic office branch. It parses
the first sheet with the same `xlsx` library the web preview uses and draws a small 8×5 grid card
(SVG → WebP), skipping the PDF→canvas step entirely. A corrupt workbook logs and falls back to the
generic card instead of failing. Word documents still go through Gotenberg → PDF → page 1.

### Tradeoff

Only the first sheet and a bounded slice (8 rows × 5 columns) are drawn, with cell text truncated —
enough to read as a spreadsheet at 480px, but not a faithful full-sheet render. It draws from cell
values only, so charts, cell colors, and formatting are lost.

## Knowledge retrieval → pgvector index usage

The embedding column has an HNSW index, but pgvector only uses it when you `ORDER BY` the raw
distance operator ascending. We sorted by `1 - distance` descending instead — same ranking, but
the planner can't match the index, so it fell back to a scan + sort. Fix: keep `1 - distance` for
the similarity filter/score, but `ORDER BY cosineDistance(...) ASC`.
