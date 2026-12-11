import { and, desc, eq, getTableColumns, isNotNull, isNull, max, sql } from 'drizzle-orm';

import {
  artifacts,
  artifactFolders,
  artifactRefinements,
  artifactVersions,
  deliverables,
  milestones,
  projects,
  tasks,
  workspaceMembers,
  type Db,
  type NewArtifact,
  type NewArtifactRefinement,
  type NewArtifactVersion,
} from '@nexus/db';

export const ArtifactRepository = (db: Db) => {
  /**
   * Artifacts plus the labels the gallery cards need: newest version size/MIME and the
   * folder, milestone, task, deliverable and project names. One query, joined once.
   */
  function listQuery() {
    const latestVersions = db
      .select({
        artifactId: artifactVersions.artifactId,
        latestVersion: max(artifactVersions.version).as('latest_version'),
      })
      .from(artifactVersions)
      .groupBy(artifactVersions.artifactId)
      .as('latest_versions');

    return db
      .select({
        ...getTableColumns(artifacts),
        latestVersion: latestVersions.latestVersion,
        latestSize: artifactVersions.size,
        latestMimeType: artifactVersions.mimeType,
        folderName: artifactFolders.name,
        folderSlug: artifactFolders.slug,
        milestoneTitle: milestones.title,
        taskTitle: tasks.title,
        deliverableName: deliverables.name,
        deliverableDescription: deliverables.description,
        projectName: projects.name,
        pendingRefinementId: artifactRefinements.id,
      })
      .from(artifacts)
      .innerJoin(projects, eq(projects.id, artifacts.projectId))
      .leftJoin(latestVersions, eq(latestVersions.artifactId, artifacts.id))
      .leftJoin(
        artifactVersions,
        and(
          eq(artifactVersions.artifactId, artifacts.id),
          eq(artifactVersions.version, latestVersions.latestVersion),
        ),
      )
      .leftJoin(artifactFolders, eq(artifactFolders.id, artifacts.folderId))
      .leftJoin(milestones, eq(milestones.id, artifacts.milestoneId))
      .leftJoin(tasks, eq(tasks.id, artifacts.taskId))
      .leftJoin(deliverables, eq(deliverables.id, artifacts.deliverableId))
      .leftJoin(artifactRefinements, eq(artifactRefinements.artifactId, artifacts.id));
  }

  return {
    listByProject({ projectId, conversationId }: { projectId: string; conversationId?: string }) {
      return listQuery()
        .where(
          and(
            eq(artifacts.projectId, projectId),
            conversationId ? eq(artifacts.conversationId, conversationId) : undefined,
          ),
        )
        .orderBy(desc(artifacts.updatedAt));
    },

    /** Workspace-wide listing for the global page, optionally narrowed by project/folder/milestone. */
    listForWorkspace({
      userId,
      projectId,
      folderId,
      milestoneId,
    }: {
      userId: string;
      projectId?: string;
      folderId?: string;
      milestoneId?: string;
    }) {
      return listQuery()
        .innerJoin(
          workspaceMembers,
          and(
            eq(workspaceMembers.workspaceId, projects.workspaceId),
            eq(workspaceMembers.userId, userId),
          ),
        )
        .where(
          and(
            projectId ? eq(artifacts.projectId, projectId) : undefined,
            folderId ? eq(artifacts.folderId, folderId) : undefined,
            milestoneId ? eq(artifacts.milestoneId, milestoneId) : undefined,
          ),
        )
        .orderBy(desc(artifacts.updatedAt));
    },

    async getById(id: string) {
      const rows = await db.select().from(artifacts).where(eq(artifacts.id, id)).limit(1);
      return rows[0];
    },

    /** Newest match; older duplicates within a conversation can exist until cleaned up. */
    async findByConversationAndName({
      conversationId,
      name,
    }: {
      conversationId: string;
      name: string;
    }) {
      const rows = await db
        .select()
        .from(artifacts)
        .where(
          and(
            eq(artifacts.conversationId, conversationId),
            sql`lower(${artifacts.name}) = lower(${name})`,
          ),
        )
        .orderBy(desc(artifacts.createdAt))
        .limit(1);
      return rows[0];
    },

    /** The single artifact generated for a deliverable (unique per deliverable), if any. */
    async findByDeliverable(deliverableId: string) {
      const rows = await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.deliverableId, deliverableId))
        .limit(1);
      return rows[0];
    },

    /** The artifact generated for the project deliverable with this name, if any. */
    async findByDeliverableName({ projectId, name }: { projectId: string; name: string }) {
      const rows = await db
        .select({ artifact: artifacts })
        .from(artifacts)
        .innerJoin(deliverables, eq(artifacts.deliverableId, deliverables.id))
        .where(
          and(
            eq(deliverables.projectId, projectId),
            sql`lower(${deliverables.name}) = lower(${name})`,
          ),
        )
        .limit(1);
      return rows[0]?.artifact;
    },

    /**
     * Row-locks the artifact until the surrounding transaction ends. Version numbers are
     * max + 1 and the table has no unique constraint, so concurrent writers must queue here.
     * Important: MUST be called inside a transaction
     */
    async lockById(id: string) {
      const rows = await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.id, id))
        .limit(1)
        .for('update');
      return rows[0];
    },

    insert(values: NewArtifact) {
      return db.insert(artifacts).values(values).returning();
    },

    async update(id: string, patch: Partial<NewArtifact>) {
      return (await db.update(artifacts).set(patch).where(eq(artifacts.id, id)).returning())[0];
    },

    async delete(id: string) {
      return (await db.delete(artifacts).where(eq(artifacts.id, id)).returning())[0];
    },

    async latestVersionNumber(artifactId: string) {
      const rows = await db
        .select({ latest: max(artifactVersions.version) })
        .from(artifactVersions)
        .where(eq(artifactVersions.artifactId, artifactId));
      return rows[0]?.latest ?? 0;
    },

    insertVersion(values: NewArtifactVersion) {
      return db.insert(artifactVersions).values(values).returning();
    },

    async updateVersion(id: string, patch: Partial<NewArtifactVersion>) {
      return (
        await db.update(artifactVersions).set(patch).where(eq(artifactVersions.id, id)).returning()
      )[0];
    },

    /** A specific version, or the newest one when `version` is omitted. */
    async getVersion({ artifactId, version }: { artifactId: string; version?: number }) {
      const rows = await db
        .select()
        .from(artifactVersions)
        .where(
          version === undefined
            ? eq(artifactVersions.artifactId, artifactId)
            : and(
                eq(artifactVersions.artifactId, artifactId),
                eq(artifactVersions.version, version),
              ),
        )
        .orderBy(desc(artifactVersions.version))
        .limit(1);
      return rows[0];
    },

    listVersions(artifactId: string) {
      return db
        .select()
        .from(artifactVersions)
        .where(eq(artifactVersions.artifactId, artifactId))
        .orderBy(desc(artifactVersions.version));
    },

    /** Version objects the artifact owns. Attachment-backed versions are deleted elsewhere. */
    async listOwnedVersionStorageKeys(artifactId: string) {
      const rows = await db
        .select({ storageKey: artifactVersions.storageKey })
        .from(artifactVersions)
        .where(
          and(
            eq(artifactVersions.artifactId, artifactId),
            isNull(artifactVersions.sourceAttachmentId),
          ),
        );
      return rows.map((row) => row.storageKey);
    },

    async listVersionStorageKeysByConversation(conversationId: string) {
      return db
        .select({
          storageKey: artifactVersions.storageKey,
          deliverableId: artifacts.deliverableId,
        })
        .from(artifactVersions)
        .innerJoin(artifacts, eq(artifactVersions.artifactId, artifacts.id))
        .where(eq(artifacts.conversationId, conversationId));
    },

    /** Nulls `conversation_id` on this conversation's deliverable artifacts so deleting the chat
     *  (and its cascade) leaves them intact. */
    async detachDeliverableArtifactsFromConversation(conversationId: string) {
      await db
        .update(artifacts)
        .set({ conversationId: null })
        .where(
          and(eq(artifacts.conversationId, conversationId), isNotNull(artifacts.deliverableId)),
        );
    },

    /** The artifact's pending AI refinement (one per artifact, enforced by a unique index). */
    async getRefinement(artifactId: string) {
      const rows = await db
        .select()
        .from(artifactRefinements)
        .where(eq(artifactRefinements.artifactId, artifactId))
        .limit(1);
      return rows[0];
    },

    /** One pending refinement per artifact: a new refine replaces the previous proposal. */
    upsertRefinement(values: NewArtifactRefinement) {
      return db
        .insert(artifactRefinements)
        .values(values)
        .onConflictDoUpdate({
          target: artifactRefinements.artifactId,
          set: {
            baseVersion: values.baseVersion,
            instruction: values.instruction,
            content: values.content,
            mimeType: values.mimeType,
            createdBy: values.createdBy,
            updatedAt: new Date(),
          },
        })
        .returning();
    },

    async deleteRefinement(artifactId: string) {
      return (
        await db
          .delete(artifactRefinements)
          .where(eq(artifactRefinements.artifactId, artifactId))
          .returning()
      )[0];
    },

    /** Project guarding for cross-project milestone/task links. */
    async getMilestoneProjectId(id: string) {
      const rows = await db
        .select({ projectId: milestones.projectId })
        .from(milestones)
        .where(eq(milestones.id, id))
        .limit(1);
      return rows[0]?.projectId;
    },

    async getTaskProjectId(id: string) {
      const rows = await db
        .select({ projectId: tasks.projectId })
        .from(tasks)
        .where(eq(tasks.id, id))
        .limit(1);
      return rows[0]?.projectId;
    },
  };
};

export type ArtifactRepositoryType = ReturnType<typeof ArtifactRepository>;
/** Row shape returned by the enriched list queries. */
export type ArtifactListItemRow = Awaited<
  ReturnType<ArtifactRepositoryType['listByProject']>
>[number];
