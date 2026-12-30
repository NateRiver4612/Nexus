import { and, asc, eq, inArray } from 'drizzle-orm';

import { knowledgeSourceChunks, knowledgeSources, type Db } from '@nexus/db';

export type SourceRow = typeof knowledgeSources.$inferSelect;
export type NewSourceRow = typeof knowledgeSources.$inferInsert;
export type NewChunkRow = typeof knowledgeSourceChunks.$inferInsert;

export const KnowledgeRepository = (db: Db) => ({
  insertSource(values: NewSourceRow) {
    return db.insert(knowledgeSources).values(values).returning();
  },

  async getSourceById(id: string) {
    const rows = await db
      .select()
      .from(knowledgeSources)
      .where(eq(knowledgeSources.id, id))
      .limit(1);
    return rows[0];
  },

  /**
   * Row-locks the source until the surrounding transaction ends, serializing chunk
   * replacement between concurrent ingestion attempts. Must be called inside a transaction.
   */
  async lockSourceForUpdate(id: string) {
    const rows = await db
      .select({ id: knowledgeSources.id })
      .from(knowledgeSources)
      .where(eq(knowledgeSources.id, id))
      .limit(1)
      .for('update');
    return rows[0];
  },

  async listSources(projectId: string) {
    return db
      .select()
      .from(knowledgeSources)
      .where(eq(knowledgeSources.projectId, projectId))
      .orderBy(asc(knowledgeSources.createdAt));
  },

  async deleteSource(id: string, projectId: string) {
    return (
      await db
        .delete(knowledgeSources)
        .where(and(eq(knowledgeSources.id, id), eq(knowledgeSources.projectId, projectId)))
        .returning()
    )[0];
  },

  async deleteSources({ projectId, sourceIds }: { projectId: string; sourceIds: string[] }) {
    return db
      .delete(knowledgeSources)
      .where(
        and(eq(knowledgeSources.projectId, projectId), inArray(knowledgeSources.id, sourceIds)),
      )
      .returning();
  },

  async updateSource(id: string, patch: Partial<NewSourceRow>) {
    return (
      await db.update(knowledgeSources).set(patch).where(eq(knowledgeSources.id, id)).returning()
    )[0];
  },

  /**
   * Marks a source failed only while it is still `processing`. A late failure handler must not
   * clobber another attempt that already made the source `ready` (or failed it).
   */
  async failSourceIfProcessing(sourceId: string, errorMessage: string) {
    const rows = await db
      .update(knowledgeSources)
      .set({ status: 'failed', errorMessage })
      .where(and(eq(knowledgeSources.id, sourceId), eq(knowledgeSources.status, 'processing')))
      .returning();
    return rows[0];
  },

  async deleteChunksForSource(sourceId: string) {
    return db
      .delete(knowledgeSourceChunks)
      .where(eq(knowledgeSourceChunks.knowledgeSourceId, sourceId));
  },

  async insertChunks(rows: NewChunkRow[]) {
    return await db.insert(knowledgeSourceChunks).values(rows);
  },
});
