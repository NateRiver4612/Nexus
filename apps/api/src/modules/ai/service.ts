import { aiRuns, type Db } from '@nexus/db';

import { ensureExists, InternalError } from '../../errors';
import { AIRepository } from './repository';
import { isAiRunLeaseHeld } from './aiRunLease';
import { aiRunTimeoutMessage, isAiRunTimedOut } from './worker';
import type { Usage } from '@nexus/types';

type AIRunType = typeof aiRuns.$inferSelect;

export function AIService(db: Db) {
  const aiRepository = AIRepository(db);

  async function get(id: string): Promise<AIRunType | undefined> {
    const row = await aiRepository.getById(id);
    if (!row) return row;

    // A queued run past its clock ceiling with no live lease is dead — surface it as failed
    // instead of leaving the UI on "processing". `startedAt` is stamped on the first attempt,
    // so a job that never ran falls back to its creation time. Scoped to the tasks whose UI
    // polls this DTO; research and synchronous chat keep their own lifecycle.
    if (
      (row.aiTask === 'kickoff' || row.aiTask === 'deliverable-suggestion') &&
      (row.status === 'queued' || row.status === 'processing') &&
      isAiRunTimedOut(row.startedAt ?? row.createdAt) &&
      !(await isAiRunLeaseHeld(id))
    ) {
      await aiRepository.failIfStillActive(id, aiRunTimeoutMessage());
      return {
        ...row,
        status: 'failed',
        errorMessage: aiRunTimeoutMessage(),
        completedAt: new Date(),
      };
    }

    return row;
  }

  /** Opens a synchronous (non-queued) run for project chat; the caller closes it. */
  async function startChatRun({
    projectId,
    userId,
    model,
  }: {
    projectId: string;
    userId: string;
    model: string;
  }) {
    const [row] = await aiRepository.create({
      projectId,
      userId,
      aiTask: 'project-chat',
      status: 'processing',
      model,
      startedAt: new Date(),
    });

    return ensureExists(row, InternalError('Failed to start AI run'));
  }

  async function completeRun({ id, usage }: { id: string; usage: Usage }) {
    await aiRepository.update({
      id,
      patch: {
        status: 'completed',
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        completedAt: new Date(),
      },
    });
  }

  async function failRun({
    id,
    usage,
    errorMessage,
  }: {
    id: string;
    usage: Usage;
    errorMessage: string;
  }) {
    await aiRepository.update({
      id,
      patch: {
        status: 'failed',
        errorMessage,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        completedAt: new Date(),
      },
    });
  }

  return { get, startChatRun, completeRun, failRun };
}

export type AIServiceType = ReturnType<typeof AIService>;
