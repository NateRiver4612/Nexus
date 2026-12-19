import { knowledgeSourceChunks, type Db } from '@nexus/db';
import { cosineDistance, eq, and, isNotNull, gt, sql, asc } from 'drizzle-orm';

export const KnowledgeChunkRepository = (db: Db) => ({
  search({
    projectId,
    queryEmbedding,
    limit,
  }: {
    projectId: string;
    queryEmbedding: number[];
    limit: number;
  }) {
    // pgvector only uses the HNSW index when ordering by the raw distance operator ascending,
    // not by `1 - distance` descending, so keep `distance` for the ORDER BY.
    const distance = cosineDistance(knowledgeSourceChunks.embedding, queryEmbedding);
    const similarity = sql<number>`1 - (${distance})`;

    return db
      .select({
        id: knowledgeSourceChunks.id,
        knowledgeSourceId: knowledgeSourceChunks.knowledgeSourceId,
        content: knowledgeSourceChunks.content,
        similarity,
      })
      .from(knowledgeSourceChunks)
      .where(
        and(
          gt(similarity, 0.5),
          eq(knowledgeSourceChunks.projectId, projectId),
          isNotNull(knowledgeSourceChunks.embedding),
        ),
      )
      .orderBy(asc(distance))
      .limit(limit);
  },

  list({ projectId }: { projectId: string }) {
    return db
      .select({
        id: knowledgeSourceChunks.id,
        knowledgeSourceId: knowledgeSourceChunks.knowledgeSourceId,
        content: knowledgeSourceChunks.content,
        chunkIndex: knowledgeSourceChunks.chunkIndex,
      })
      .from(knowledgeSourceChunks)
      .where(eq(knowledgeSourceChunks.projectId, projectId))
      .orderBy(knowledgeSourceChunks.knowledgeSourceId, knowledgeSourceChunks.chunkIndex);
  },

  searchBySource({
    sourceId,
    queryEmbedding,
    limit,
  }: {
    sourceId: string;
    queryEmbedding: number[];
    limit: number;
  }) {
    // Same raw-ascending distance ordering as `search` so this also uses the HNSW index.
    const distance = cosineDistance(knowledgeSourceChunks.embedding, queryEmbedding);
    const similarity = sql<number>`1 - (${distance})`;

    return db
      .select({
        id: knowledgeSourceChunks.id,
        knowledgeSourceId: knowledgeSourceChunks.knowledgeSourceId,
        content: knowledgeSourceChunks.content,
        similarity,
      })
      .from(knowledgeSourceChunks)
      .where(
        and(
          gt(similarity, 0.5),
          eq(knowledgeSourceChunks.knowledgeSourceId, sourceId),
          isNotNull(knowledgeSourceChunks.embedding),
        ),
      )
      .orderBy(asc(distance))
      .limit(limit);
  },
});
