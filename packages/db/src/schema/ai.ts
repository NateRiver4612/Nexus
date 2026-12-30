import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { idColumn, timestamps } from './columns';
import { projects } from './projects';
import { users } from './users';
import type { AITaskResultMap } from '@nexus/types';

export const suggestionStatus = pgEnum('suggestion_status', [
  'pending',
  'accepted',
  'dismissed',
  'expired',
]);

export const runStatus = pgEnum('ai_run_status', ['queued', 'processing', 'completed', 'failed']);

export const aiTask = pgEnum('ai_task', [
  'rewrite',
  'summarize',
  'classify',
  'project-chat',
  'kickoff',
  'research',
  'project-health',
  'deliverable-suggestion',
]);

/**
 * Coarse progress within a run, so the UI can show what's happening instead of a
 * blanket "processing". Kickoff uses researching → drafting_milestones →
 * drafting_summary; artifact/project-health values are reserved for later.
 */
export const runStage = pgEnum('ai_run_stage', [
  'researching',
  'drafting_milestones',
  'drafting_summary',
  'suggesting_deliverables',
  'gathering_context',
  'analyzing_project',
  'retrying',
]);

/**
 * AI creates suggestions, not mutations — the user decides whether they happen.
 */
export const aiSuggestions = pgTable(
  'ai_suggestions',
  {
    id: idColumn(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 48 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    status: suggestionStatus('status').notNull().default('pending'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index('ai_suggestions_project_idx').on(table.projectId, table.status)],
);

export type AiSuggestion = typeof aiSuggestions.$inferSelect;
export type NewAiSuggestion = typeof aiSuggestions.$inferInsert;

/**
 * Tracks AI operations for debugging, usage and cost.
 */
export const aiRuns = pgTable(
  'ai_runs',
  {
    id: idColumn(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: runStatus('status').notNull().default('queued'),
    aiTask: aiTask('ai_task').notNull(),
    errorMessage: text('error_message'),
    data: jsonb('data').$type<AITaskResultMap[keyof AITaskResultMap]>(),
    model: varchar('model', { length: 128 }),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    stage: runStage('stage'),
    stageUpdatedAt: timestamp('stage_updated_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('ai_runs_project_idx').on(table.projectId, table.createdAt),
    index('ai_runs_active_idx')
      .on(table.updatedAt)
      .where(sql`${table.status} in ('queued', 'processing')`),
  ],
);

export type AiRun = typeof aiRuns.$inferSelect;
export type NewAiRun = typeof aiRuns.$inferInsert;
export type AiTask = typeof aiTask.enumValues;
export type AiRunStage = (typeof runStage.enumValues)[number];

/**
 * Durable checkpoints for the expensive stages of a multi-call AI workflow, keyed by
 * run so a BullMQ retry can skip work that already succeeded instead of re-paying for it.
 *
 * Kept out of `ai_runs` so the run row stays the DTO (no extra column leaking through the
 * `getAiRun` response) and out of `project_research`, which owns the research task's own
 * resume state and user-facing record. `data` is loosely typed because jsonb can't enforce
 * a shape — validate with Zod on the way in and again on the way out.
 */
export const aiRunStages = pgTable(
  'ai_run_stages',
  {
    id: idColumn(),
    aiRunId: uuid('ai_run_id')
      .notNull()
      .references(() => aiRuns.id, { onDelete: 'cascade' }),
    /** The `runStage` value that produced this result, e.g. `drafting_milestones`. */
    stage: runStage('stage').notNull(),
    data: jsonb('data').$type<unknown>().notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    ...timestamps,
  },
  (table) => [uniqueIndex('ai_run_stages_run_stage_idx').on(table.aiRunId, table.stage)],
);

export type AiRunStageResult = typeof aiRunStages.$inferSelect;
export type NewAiRunStageResult = typeof aiRunStages.$inferInsert;

/**
 * Offline LLM-judge results. Several rows per run so judges, providers, and rubric
 * versions can be compared.
 */
export const aiRunEvaluations = pgTable(
  'ai_run_evaluations',
  {
    id: idColumn(),
    aiRunId: uuid('ai_run_id')
      .notNull()
      .references(() => aiRuns.id, { onDelete: 'cascade' }),
    judgeProvider: varchar('judge_provider', { length: 32 }).notNull(),
    judgeModel: varchar('judge_model', { length: 128 }).notNull(),
    rubricVersion: varchar('rubric_version', { length: 32 }).notNull(),
    /** What the judge was shown; the project brief can be edited later. */
    brief: jsonb('brief').$type<unknown>().notNull(),
    findings: jsonb('findings').$type<unknown>().notNull(),
    /** Criteria with a `pass` verdict. */
    passed: integer('passed').notNull(),
    /** Problems marked `blocker`. */
    blockers: integer('blockers').notNull(),
    /** Your own verdict on the judge's findings, filled in by hand. */
    humanReview: jsonb('human_review').$type<unknown>(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('ai_run_evaluations_run_judge_rubric_idx').on(
      table.aiRunId,
      table.judgeProvider,
      table.judgeModel,
      table.rubricVersion,
    ),
  ],
);

export type AiRunEvaluation = typeof aiRunEvaluations.$inferSelect;
export type NewAiRunEvaluation = typeof aiRunEvaluations.$inferInsert;
