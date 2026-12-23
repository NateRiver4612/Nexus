import { Worker } from 'bullmq';

import { getDb } from '@nexus/db';

import { onComplete, onFailed } from '../../../startWorkers';
import { getRedis } from '../../../redis';
import { AttachmentService } from './service';
import {
  ATTACHMENT_QUEUE,
  ATTACHMENT_QUEUE_PROCESS,
  type AttachmentProcessJob,
} from './queue';

const AttachmentWorker = () => {
  const attachmentService = AttachmentService(getDb());

  const attachmentWorker = new Worker<AttachmentProcessJob>(
    ATTACHMENT_QUEUE,
    async (job) => {
      switch (job.name) {
        case ATTACHMENT_QUEUE_PROCESS: {
          const { attachmentId } = job.data;
          const maxAttempts = job.opts.attempts ?? 1;
          // `attemptsMade` counts completed failures, so +1 is the attempt now running.
          const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
          console.log(`[worker] attachment-process ${job.id} attachment=${attachmentId} start`);
          const outcome = await attachmentService.processAttachment({
            attachmentId,
            isFinalAttempt,
          });
          console.log(
            `[worker] attachment-process ${job.id} attachment=${attachmentId} outcome=${outcome.status}${
              outcome.status === 'skipped' ? `:${outcome.reason}` : ''
            }`,
          );
          return;
        }
        default:
          throw new Error(`Unknown job type: ${job.name}`);
      }
    },
    { connection: getRedis(), concurrency: 2 },
  );

  attachmentWorker.on('completed', onComplete);
  attachmentWorker.on('failed', onFailed);

  return attachmentWorker;
};

export default AttachmentWorker;
