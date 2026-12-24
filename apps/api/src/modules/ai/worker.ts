import { UnrecoverableError, Worker } from 'bullmq';
import { eq } from 'drizzle-orm';

import { aiRuns, getDb } from '@nexus/db';

import { getRedis } from '../../redis';
import { env } from '../../env';
import { onComplete } from '../../startWorkers';
import {
  AI_QUEUE,
  AI_QUEUE_DELIVERABLE_SUGGESTIONS,
  AI_QUEUE_KICKOFF,
  type AIKickoffJob,
} from './queues';
import { advanceKickoffOnComplete, handleKickoffJob } from '../kickoff/worker';
import { handleDeliverableSuggestionJob } from '../deliverables/worker';

/**
 * Dispatches the single `ai-generation` queue by job name. Each domain owns its own
 * handler so this file stays a thin router; they share the `ai_runs` lifecycle via
 * `AIRepository`.
 */
const AIWorker = () => {
  const db = getDb();

  const worker = new Worker<AIKickoffJob>(
    AI_QUEUE,
    async (job) => {
      switch (job.name) {
        case AI_QUEUE_KICKOFF:
          console.log(`[worker] ${AI_QUEUE_KICKOFF} ${job.id} processing.`);
          await handleKickoffJob({ db, job });
          return;
        case AI_QUEUE_DELIVERABLE_SUGGESTIONS:
          console.log(`[worker] ${AI_QUEUE_DELIVERABLE_SUGGESTIONS} ${job.id} processing.`);
          await handleDeliverableSuggestionJob({ db, job });
          return;
        default:
          throw new Error(`Unknown job type: ${job.name}`);
      }
    },
    {
      connection: getRedis(),
      concurrency: 3,
      lockDuration: 5 * 60 * 1000,
    },
  );

  worker.on('completed', async (job) => {
    // Only kickoff advances onboarding; the deliverable-suggestion job is a
    // side workflow that writes its own rows.
    if (job.name === AI_QUEUE_KICKOFF) {
      await advanceKickoffOnComplete({ db, job });
    }

    onComplete(job);
  });
  worker.on('failed', async (job, err) => {
    if (!job) return;

    const runId = job.data.jobId;

    // BullMQ increments `attemptsMade` before emitting this event, so the final
    // attempt has `attemptsMade === attempts` (the old `+ 1` overshot and left the
    // run stuck on `retrying` after the last failure).
    const maxAttempts = job.opts.attempts ?? 1;
    const finalAttempt = job.attemptsMade >= maxAttempts || err instanceof UnrecoverableError;

    // `startedAt` is set on the run's first attempt (coalesce), so this is a
    // wall-clock ceiling across all retries, independent of attempt count.
    const [run] = await db
      .select({ startedAt: aiRuns.startedAt })
      .from(aiRuns)
      .where(eq(aiRuns.id, runId))
      .limit(1);

    const startedAt = run?.startedAt;
    const timedOut =
      startedAt !== null &&
      startedAt !== undefined &&
      Date.now() - startedAt.getTime() >= env.AI_RUN_TIMEOUT_MS;

    await db
      .update(aiRuns)
      .set(
        finalAttempt || timedOut
          ? {
              status: 'failed',
              errorMessage: timedOut
                ? `Run timed out after ${Math.round(env.AI_RUN_TIMEOUT_MS / 60_000)} minutes.`
                : String(err),
              updatedAt: new Date(),
            }
          : { stage: 'retrying', stageUpdatedAt: new Date(), updatedAt: new Date() },
      )
      .where(eq(aiRuns.id, runId));
  });

  return worker;
};

export default AIWorker;
