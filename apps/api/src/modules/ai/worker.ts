import { UnrecoverableError, Worker, type Job } from 'bullmq';
import { eq } from 'drizzle-orm';

import { aiRuns, getDb } from '@nexus/db';

import { getRedis } from '../../redis';
import { env } from '../../env';
import { onComplete } from '../../startWorkers';
import {
  AI_QUEUE,
  AI_QUEUE_DELIVERABLE_SUGGESTIONS,
  AI_QUEUE_KICKOFF,
  getAiQueue,
  type AIKickoffJob,
} from './queues';
import { handleKickoffJob } from '../kickoff/worker';
import { handleDeliverableSuggestionJob } from '../deliverables/worker';
import { isAiRunLeaseHeld, withAiRunLease } from './aiRunLease';

// Wall-clock timeout shared by the failure handler and the read path, so both agree on
// when a run is dead and on the message the UI shows.
export const isAiRunTimedOut = (startedAt: Date | null | undefined, now = Date.now()) =>
  startedAt !== null &&
  startedAt !== undefined &&
  now - startedAt.getTime() >= env.AI_RUN_TIMEOUT_MS;

export const aiRunTimeoutMessage = () =>
  `Run timed out after ${Math.round(env.AI_RUN_TIMEOUT_MS / 60_000)} minutes.`;

// Job id -> lock token for jobs this process is running; the token is needed to requeue them.
const activeJobs = new Map<string, string>();

/** Stops the AI worker and puts its running jobs back in the queue. The process must exit after. */
export async function handOffAiJobs(worker: Worker) {
  // Close before requeueing, otherwise this worker could pick the same job straight back up.
  await worker.close(true);

  const queue = getAiQueue();
  await Promise.allSettled(
    [...activeJobs].map(async ([jobId, token]) => {
      const job = await queue.getJob(jobId);
      await job?.moveToWait(token);
    }),
  );
}

/**
 * Dispatches the single `ai-generation` queue by job name. Each domain owns its own
 * handler so this file stays a thin router; they share the `ai_runs` lifecycle via
 * `AIRepository`.
 */
const AIWorker = () => {
  const db = getDb();

  const processJob = async (job: Job<AIKickoffJob>) => {
    switch (job.name) {
      case AI_QUEUE_KICKOFF: {
        const { ran } = await withAiRunLease({
          db,
          runId: job.data.jobId,
          fn: async (lease) => {
            console.log(`[worker] ${AI_QUEUE_KICKOFF} ${job.id} processing.`);
            await handleKickoffJob({ db, job, lease });
          },
        });
        if (!ran) {
          console.log(
            `[worker] ${AI_QUEUE_KICKOFF} ${job.id} skipped: run ${job.data.jobId} already terminal.`,
          );
        }
        return;
      }
      case AI_QUEUE_DELIVERABLE_SUGGESTIONS: {
        const { ran } = await withAiRunLease({
          db,
          runId: job.data.jobId,
          fn: async (lease) => {
            console.log(`[worker] ${AI_QUEUE_DELIVERABLE_SUGGESTIONS} ${job.id} processing.`);
            await handleDeliverableSuggestionJob({ db, job, lease });
          },
        });
        if (!ran) {
          console.log(
            `[worker] ${AI_QUEUE_DELIVERABLE_SUGGESTIONS} ${job.id} skipped: run ${job.data.jobId} already terminal.`,
          );
        }
        return;
      }
      default:
        throw new Error(`Unknown job type: ${job.name}`);
    }
  };

  const worker = new Worker<AIKickoffJob>(
    AI_QUEUE,
    async (job, token) => {
      if (job.id && token) activeJobs.set(job.id, token);
      try {
        await processJob(job);
      } finally {
        if (job.id) activeJobs.delete(job.id);
      }
    },
    {
      connection: getRedis(),
      concurrency: 3,
      // Short so a crashed worker's job is redelivered quickly; live jobs keep renewing it.
      lockDuration: 60 * 1000,
      maxStalledCount: 2,
    },
  );

  worker.on('completed', (job) => onComplete(job));
  worker.on('failed', async (job, err) => {
    if (!job) return;

    const runId = job.data.jobId;

    // A live duplicate attempt owns the run; this failed attempt must not overwrite it.
    if (await isAiRunLeaseHeld(runId)) return;

    // BullMQ increments `attemptsMade` before emitting this event, so the final
    // attempt has `attemptsMade === attempts` (the old `+ 1` overshot and left the
    // run stuck on `retrying` after the last failure).
    const maxAttempts = job.opts.attempts ?? 1;
    const finalAttempt = job.attemptsMade >= maxAttempts || err instanceof UnrecoverableError;

    // `startedAt` is set on the run's first attempt (coalesce), so this is a
    // wall-clock ceiling across all retries, independent of attempt count.
    const [run] = await db
      .select({ startedAt: aiRuns.startedAt, status: aiRuns.status })
      .from(aiRuns)
      .where(eq(aiRuns.id, runId))
      .limit(1);

    // A stale failed attempt must not flip an already-completed run back to failed.
    if (run?.status === 'completed') return;

    const timedOut = isAiRunTimedOut(run?.startedAt);

    await db
      .update(aiRuns)
      .set(
        finalAttempt || timedOut
          ? {
              status: 'failed',
              errorMessage: timedOut ? aiRunTimeoutMessage() : String(err),
              updatedAt: new Date(),
            }
          : { stage: 'retrying', stageUpdatedAt: new Date(), updatedAt: new Date() },
      )
      .where(eq(aiRuns.id, runId));
  });

  return worker;
};

export default AIWorker;
