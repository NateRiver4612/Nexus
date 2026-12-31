import { Worker } from 'bullmq';
import { getRedis } from './redis';
import KnowledgeWorker from './modules/knowledge/worker';
import AIWorker, { handOffAiJobs } from './modules/ai/worker';
import { releaseHeldAiRunLeases } from './modules/ai/aiRunLease';
import AttachmentWorker from './modules/ai/attachments/worker';
import ResearchWorker from './modules/research/worker';
import ThumbnailWorker from './thumbnails/worker';

const globalForWorkers = globalThis as unknown as {
  nexusWorkers?: Worker[] & {
    startedAt: string;
  };
};

type PingJob = { message?: string };

export const onComplete = (job?: { id?: string }) =>
  console.log(`[worker] job ${job?.id} completed`);

export const onFailed = (job?: { id?: string }, err?: Error) =>
  console.error(`[worker] job ${job?.id} failed:`, err);

export function startWorkers() {
  // Avoid spawning duplicate workers across hot-reloading dev servers.
  if (globalForWorkers.nexusWorkers) {
    console.log(
      '[worker] already started, skipping — worker was created at:',
      globalForWorkers.nexusWorkers.startedAt,
    );
    return;
  }

  const pingWorker = new Worker<PingJob>(
    'ping',
    async (job) => {
      console.log(`[worker] ping job ${job.id}: ${job.data.message ?? 'pong'}`);
    },
    { connection: getRedis() },
  );

  const knowledgeWorkder = KnowledgeWorker();
  const aiWorker = AIWorker();
  const attachmentWorker = AttachmentWorker();
  const researchWorker = ResearchWorker();
  const thumbnailWorker = ThumbnailWorker();

  pingWorker.on('completed', onComplete);
  pingWorker.on('failed', onFailed);

  const shutdown = async (signal: string) => {
    console.log(`[worker] ${signal} received, handing off AI jobs.`);
    // Don't let an unreachable Redis block the exit; the locks expire on their own.
    setTimeout(() => process.exit(1), 5_000).unref();
    try {
      await handOffAiJobs(aiWorker);
      await releaseHeldAiRunLeases();
    } catch (error) {
      console.error('[worker] hand-off failed:', error);
    }
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  globalForWorkers.nexusWorkers = Object.assign(
    [pingWorker, knowledgeWorkder, aiWorker, attachmentWorker, researchWorker, thumbnailWorker],
    {
      startedAt: new Date().toISOString(),
    },
  );
}
