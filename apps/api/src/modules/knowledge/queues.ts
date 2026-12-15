import { type JobsOptions } from 'bullmq';
import { getQueue } from '../../lib/getQueue';

export type KnowledgeProcessJob = { sourceId: string };

export const KNOWLEDGE_QUEUE = 'knowledge';
export const KNOWLEDGE_QUEUE_PROCESS = 'knowledge-process';

export function getKnowledgeQueue() {
  return getQueue<KnowledgeProcessJob>(KNOWLEDGE_QUEUE);
}

/** Enqueue the ingestion job keyed on the source so re-submits don't double-process. */
export async function enqueueKnowledge({
  name,
  data,
  jobId,
  options,
}: {
  name: string;
  data: KnowledgeProcessJob;
  jobId: string;
  options?: JobsOptions;
}) {
  const queue = getKnowledgeQueue();

  // Allow re-processing a previously failed/ready source: drop any prior run first.
  await queue.remove(jobId);
  await queue.add(name, data, {
    removeOnComplete: true,
    removeOnFail: {
      count: 5000,
    },
    ...options,
    jobId,
  });
}
