import type { JobsOptions } from 'bullmq';

import { getQueue } from '../../../lib/getQueue';

export type AttachmentProcessJob = { attachmentId: string };

export const ATTACHMENT_QUEUE = 'attachment';
export const ATTACHMENT_QUEUE_PROCESS = 'attachment-process';

export function getAttachmentQueue() {
  return getQueue<AttachmentProcessJob>(ATTACHMENT_QUEUE);
}

/** Enqueue extraction for one draft; deduped so re-confirming never overlaps runs. */
export async function enqueueAttachmentProcess({
  attachmentId,
  options,
}: {
  attachmentId: string;
  options?: JobsOptions;
}) {
  const queue = getAttachmentQueue();
  const jobId = `attachment-process-${attachmentId}`;
  const existing = await queue.getJob(jobId);

  if (existing) {
    const state = await existing.getState();
    // An active run owns this attachment; a waiting/finished one can be replaced.
    if (state === 'active') return;
    await existing.remove().catch(() => undefined);
  }

  await queue.add(
    ATTACHMENT_QUEUE_PROCESS,
    { attachmentId },
    {
      removeOnComplete: true,
      removeOnFail: { count: 1000 },
      attempts: 2,
      backoff: { type: 'exponential', delay: 2000 },
      ...options,
      jobId,
    },
  );
}
