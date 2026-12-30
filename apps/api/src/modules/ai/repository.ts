import { and, eq, inArray, sql } from 'drizzle-orm';

import { aiRuns, type Db, type NewAiRun } from '@nexus/db';
import type { RunStageType } from '@nexus/types';

export const AIRepository = (db: Db) => ({
  /** Moves a run into `processing` and stamps its start once across all retries. */
  startRun(runId: string, stage: RunStageType) {
    return db
      .update(aiRuns)
      .set({
        status: 'processing',
        stage,
        stageUpdatedAt: new Date(),
        // Set once on the first attempt; the timeout ceiling spans BullMQ retries.
        startedAt: sql`coalesce(${aiRuns.startedAt}, now())`,
        updatedAt: new Date(),
      })
      .where(eq(aiRuns.id, runId));
  },

  setStage(runId: string, stage: RunStageType) {
    return db
      .update(aiRuns)
      .set({ stage, stageUpdatedAt: new Date(), updatedAt: new Date() })
      .where(eq(aiRuns.id, runId));
  },

  async getById(id: string) {
    const rows = await db
      .select()
      .from(aiRuns)
      .where(and(eq(aiRuns.id, id)))
      .limit(1);
    return rows[0];
  },

  create(values: NewAiRun) {
    return db.insert(aiRuns).values(values).returning();
  },

  update({ id, patch }: { id: string; patch: Partial<NewAiRun> }) {
    return db
      .update(aiRuns)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(aiRuns.id, id))
      .returning();
  },

  /** Flips a still-active run to failed (timeout). No-op once it has completed or failed. */
  failIfStillActive(runId: string, errorMessage: string) {
    return db
      .update(aiRuns)
      .set({ status: 'failed', errorMessage, completedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(aiRuns.id, runId), inArray(aiRuns.status, ['queued', 'processing'])));
  },
});
