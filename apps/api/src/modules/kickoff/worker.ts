import type { Job } from 'bullmq';
import type { CompletionUsage } from 'openai/resources/completions.mjs';
import { eq } from 'drizzle-orm';

import { aiRuns, projectOnboarding, type AiRunStageResult, type Db } from '@nexus/db';
import { kickoffMilestonesSchema, kickoffSummarySchema } from '@nexus/zod-schemas';

import { AIRepository } from '../ai/repository';
import type { AiRunLease } from '../ai/aiRunLease';
import { getTavilyProvider } from '../ai/providers';
import type { AIKickoffJob } from '../ai/queues';
import { runResearch } from '../research/stage';
import { buildKnowledgeContext, buildKnowledgeQuery } from './context';
import { generateKickoffPlan, type KickoffCheckpoint } from './generate';
import { mergeUsage } from '../ai/generate/toolCall';
import { KickoffStageRepository, type KickoffStageKey } from './repository';

/**
 * Rebuilds the kickoff checkpoint from persisted stage rows. jsonb can't enforce a shape,
 * so validate on the way out (same rule as `project_research`): an unreadable row is
 * treated as absent and the stage is simply regenerated.
 */
export function readCheckpoint(rows: AiRunStageResult[]): KickoffCheckpoint {
  const milestonesRow = rows.find((row) => row.stage === 'drafting_milestones');
  const summaryRow = rows.find((row) => row.stage === 'drafting_summary');

  const milestones = milestonesRow
    ? kickoffMilestonesSchema.safeParse({ milestones: milestonesRow.data })
    : null;
  const summary = summaryRow ? kickoffSummarySchema.safeParse(summaryRow.data) : null;

  return {
    milestones: milestones?.success ? milestones.data.milestones : undefined,
    summary: summary?.success ? summary.data : undefined,
    // Every persisted stage's tokens were paid for, even one whose saved shape no
    // longer validates and gets regenerated — so count them all.
    usage: mergeUsage(
      ...rows.map((row): CompletionUsage => ({
        prompt_tokens: row.inputTokens,
        completion_tokens: row.outputTokens,
        total_tokens: row.inputTokens + row.outputTokens,
      })),
    ),
  };
}

/** Runs the research → milestones → summary pipeline and persists the final plan. */
export async function handleKickoffJob({
  db,
  job,
  lease,
}: {
  db: Db;
  job: Job<AIKickoffJob>;
  lease: AiRunLease;
}) {
  const { jobId: runId, projectId, data: stepData } = job.data;

  const aiRepository = AIRepository(db);
  await aiRepository.startRun(runId, 'researching');

  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const kickoffStageRepository = KickoffStageRepository(db);

  const [knowledgeChunks, research, stageRows] = await Promise.all([
    buildKnowledgeContext({ db, projectId, query: buildKnowledgeQuery(stepData) }),
    runResearch({
      db,
      provider: getTavilyProvider(),
      projectId,
      runId,
      stepData,
      today,
      model: 'pro',
    }),
    kickoffStageRepository.listByRunId(runId),
  ]);

  const checkpoint = readCheckpoint(stageRows);

  const checkpointStage = (stage: KickoffStageKey, data: unknown, usage?: CompletionUsage) =>
    kickoffStageRepository
      .saveStage({
        aiRunId: runId,
        stage,
        data,
        inputTokens: usage?.prompt_tokens ?? 0,
        outputTokens: usage?.completion_tokens ?? 0,
      })
      // Best-effort: this stage already succeeded and cost tokens. If saving it
      // fails, log and continue — a missing checkpoint only costs a regeneration
      // on retry, never the whole run.
      .catch((error) => {
        console.warn(`[worker] could not checkpoint ${stage} for run ${runId}:`, error);
      });

  const plan = await generateKickoffPlan(
    {
      stepData,
      knowledgeChunks,
      research: research.result?.digest ?? null,
    },
    {
      onStage: (stage) => aiRepository.setStage(runId, stage),
      checkpoint,
      onMilestones: (milestones, usage) =>
        checkpointStage('drafting_milestones', milestones, usage),
      onSummary: (summary, usage) => checkpointStage('drafting_summary', summary, usage),
    },
  );

  const usage = mergeUsage(research.usage, plan.usage);

  // Clearing the stage rows in the same transaction means a failed final write
  // rolls both back, keeping the checkpoint available for the queue's retry.
  await lease.transaction(async (tx) => {
    await tx
      .update(aiRuns)
      .set({
        status: 'completed',
        completedAt: new Date(),
        updatedAt: new Date(),
        inputTokens: usage?.prompt_tokens,
        data: plan.data,
        outputTokens: usage?.completion_tokens,
      })
      .where(eq(aiRuns.id, runId));

    await KickoffStageRepository(tx).deleteByRunId(runId);
  });
}

/** Kickoff completion is what advances onboarding; other AI jobs don't touch it. */
export async function advanceKickoffOnComplete({ db, job }: { db: Db; job: Job<AIKickoffJob> }) {
  await db
    .update(projectOnboarding)
    .set({
      aiRun: job.data.jobId,
      status: 'submitted',
      updatedAt: new Date(),
    })
    .where(eq(projectOnboarding.id, job.data.onboardingId));
}
