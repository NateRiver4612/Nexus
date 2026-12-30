import { UnrecoverableError, Worker } from 'bullmq';

import { getDb } from '@nexus/db';
import { getRedis } from '../../redis';
import { KnowledgeService } from './service';
import { KNOWLEDGE_QUEUE, KNOWLEDGE_QUEUE_PROCESS, type KnowledgeProcessJob } from './queues';
import { onComplete, onFailed } from '../../startWorkers';

const KnowledgeWorker = () => {
  const knowledgeService = KnowledgeService(getDb());

  const knowledgeWorker = new Worker<KnowledgeProcessJob>(
    KNOWLEDGE_QUEUE,
    async (job) => {
      switch (job.name) {
        case KNOWLEDGE_QUEUE_PROCESS: {
          const { sourceId } = job.data as KnowledgeProcessJob;
          const maxAttempts = job.opts.attempts ?? 1;
          // `attemptsMade` counts completed failures, so +1 is the attempt now running.
          // Only the last attempt is allowed to leave the source in `failed`.
          const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
          console.log(`[worker] knowledge-ingest ${job.id} source=${sourceId} start`);
          await knowledgeService.processSource({ sourceId, isFinalAttempt });
          return;
        }
        default:
          throw new Error(`Unknonw job type: ${job.name}`);
      }
    },
    { connection: getRedis(), concurrency: 3 },
  );

  knowledgeWorker.on('completed', onComplete);
  knowledgeWorker.on('failed', async (job, err) => {
    onFailed(job, err);
    if (!job) return;

    // BullMQ increments `attemptsMade` before emitting this event, and stalled-limit
    // failures arrive as UnrecoverableError. Only a terminal failure may end `processing`.
    const maxAttempts = job.opts.attempts ?? 1;
    const finalAttempt = job.attemptsMade >= maxAttempts || err instanceof UnrecoverableError;
    if (!finalAttempt) return;

    const { sourceId } = job.data;
    await knowledgeService.markSourceFailed({ sourceId, errorMessage: err.message });
  });

  return knowledgeWorker;
};

export default KnowledgeWorker;
