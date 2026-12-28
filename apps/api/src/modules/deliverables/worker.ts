import { UnrecoverableError, type Job } from 'bullmq';
import type { CompletionUsage } from 'openai/resources/completions.mjs';
import { eq } from 'drizzle-orm';

import { aiRuns, deliverables, projectOnboarding, type Db } from '@nexus/db';
import type { ProjectCategoryType } from '@nexus/types';
import { DELIVERABLE_FALLBACKS } from '@nexus/zod-schemas/constants';

import { AIRepository } from '../ai/repository';
import type { AIKickoffJob } from '../ai/queues';
import { toProjectCategory } from '../../helpers';
import { buildKnowledgeContext, buildKnowledgeQuery } from '../kickoff/context';
import { generateDeliverableSuggestions, type DeliverableSuggestionItem } from './generate';
import { AiRunLeaseLostError, type AiRunLease } from '../ai/aiRunLease';

/**
 * Persists one deliverable-suggestion run: replaces the project's generated deliverables,
 * clears the now-dangling step-4 selection, and records the run result — all in one
 * transaction so a partial write can't leave the project without deliverables.
 *
 * The run is checked against `project_onboarding.deliverable_run` first: a save of steps
 * 1–3 (or a newer suggestion run) supersedes it mid-flight, and a stale result must never
 * overwrite the newer state.
 */
async function writeProjectDeliverables({
  runId,
  projectId,
  onboardingId,
  category,
  items,
  usage,
  status,
  errorMessage,
  lease,
}: {
  runId: string;
  projectId: string;
  onboardingId: string;
  category: ProjectCategoryType;
  items: DeliverableSuggestionItem[];
  usage?: CompletionUsage;
  status: 'completed' | 'failed';
  errorMessage?: string;
  lease: AiRunLease;
}) {
  return lease.transaction(async (tx) => {
    const [onboarding] = await tx
      .select({
        deliverableRun: projectOnboarding.deliverableRun,
        stepData: projectOnboarding.stepData,
      })
      .from(projectOnboarding)
      .where(eq(projectOnboarding.id, onboardingId))
      .limit(1);

    if (!onboarding || onboarding.deliverableRun !== runId) {
      // A step 1–3 save or a newer run cleared `deliverable_run` while this run was in
      // flight. Discard the result and mark this run superseded rather than clobber it.
      await tx
        .update(aiRuns)
        .set({
          status: 'failed',
          errorMessage: 'Superseded by newer onboarding inputs.',
          updatedAt: new Date(),
        })
        .where(eq(aiRuns.id, runId));
      return;
    }

    // Step 4 stores deliverable ids; replacing the rows makes those ids dangle, so the
    // selection is cleared below and the user re-picks from the new set.
    await tx.delete(deliverables).where(eq(deliverables.projectId, projectId));

    if (items.length > 0) {
      await tx.insert(deliverables).values(
        items.map((item) => ({
          projectId,
          category,
          name: item.name,
          description: item.description,
          kind: item.kind,
        })),
      );
    }

    // Drop the old selection so step 4 re-selects from the rows inserted above.
    const stepData = { ...(onboarding.stepData as Record<string, unknown>) };
    delete stepData.step4;

    await tx
      .update(projectOnboarding)
      .set({ stepData, updatedAt: new Date() })
      .where(eq(projectOnboarding.id, onboardingId));

    await tx
      .update(aiRuns)
      .set({
        status,
        data: { deliverables: items },
        errorMessage: errorMessage ?? null,
        inputTokens: usage?.prompt_tokens ?? 0,
        outputTokens: usage?.completion_tokens ?? 0,
        ...(status === 'completed' ? { completedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(aiRuns.id, runId));
  });
}

/** Suggests 4–6 project deliverables; falls back to a per-category set on failure. */
export async function handleDeliverableSuggestionJob({
  db,
  job,
  lease,
}: {
  db: Db;
  job: Job<AIKickoffJob>;
  lease: AiRunLease;
}) {
  const { jobId: runId, projectId, onboardingId, data: stepData } = job.data;

  const aiRepository = AIRepository(db);
  const category = toProjectCategory(stepData.step1.category);

  await aiRepository.startRun(runId, 'gathering_context');

  const knowledgeChunks = await buildKnowledgeContext({
    db,
    projectId,
    query: buildKnowledgeQuery(stepData),
  });

  await aiRepository.setStage(runId, 'suggesting_deliverables');

  try {
    const { deliverables: items, usage } = await generateDeliverableSuggestions({
      stepData,
      knowledgeChunks,
    });

    await writeProjectDeliverables({
      runId,
      projectId,
      onboardingId,
      category,
      items,
      usage,
      status: 'completed',
      lease,
    });
  } catch (error) {
    // A lost lease means another attempt owns the run; never write a fallback over it.
    if (error instanceof AiRunLeaseLostError) throw error;

    const message = error instanceof Error ? error.message : String(error);
    const items = DELIVERABLE_FALLBACKS.filter(
      (item) => item.category === category,
    ) as DeliverableSuggestionItem[];

    await writeProjectDeliverables({
      runId,
      projectId,
      onboardingId,
      category,
      items,
      status: 'failed',
      errorMessage: message,
      lease,
    });

    throw new UnrecoverableError(`Deliverable suggestion failed: ${message}`);
  }
}
