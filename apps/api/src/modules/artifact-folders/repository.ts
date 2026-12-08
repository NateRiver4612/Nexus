import { and, asc, eq } from 'drizzle-orm';

import { artifactFolders, type Db, type NewArtifactFolder } from '@nexus/db';

export const ArtifactFolderRepository = (db: Db) => {
  return {
    listByProject(projectId: string) {
      return db
        .select()
        .from(artifactFolders)
        .where(eq(artifactFolders.projectId, projectId))
        .orderBy(asc(artifactFolders.name));
    },

    async getById(id: string) {
      const rows = await db
        .select()
        .from(artifactFolders)
        .where(eq(artifactFolders.id, id))
        .limit(1);
      return rows[0];
    },

    async findBySlug({ projectId, slug }: { projectId: string; slug: string }) {
      const rows = await db
        .select()
        .from(artifactFolders)
        .where(and(eq(artifactFolders.projectId, projectId), eq(artifactFolders.slug, slug)))
        .limit(1);
      return rows[0];
    },

    insert(values: NewArtifactFolder) {
      return db.insert(artifactFolders).values(values).returning();
    },

    async update(id: string, patch: Partial<NewArtifactFolder>) {
      return (
        await db.update(artifactFolders).set(patch).where(eq(artifactFolders.id, id)).returning()
      )[0];
    },

    async delete(id: string) {
      return (await db.delete(artifactFolders).where(eq(artifactFolders.id, id)).returning())[0];
    },
  };
};

export type ArtifactFolderRepositoryType = ReturnType<typeof ArtifactFolderRepository>;
export type ArtifactFolderRow = Awaited<
  ReturnType<ArtifactFolderRepositoryType['listByProject']>
>[number];
