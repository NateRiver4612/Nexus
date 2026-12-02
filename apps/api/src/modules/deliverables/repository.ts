import { and, asc, eq, inArray } from 'drizzle-orm';

import {
  artifacts,
  deliverables,
  deliverablesProjectsAssignment,
  type Db,
  type NewDeliverablesProjectAssignment,
} from '@nexus/db';

export const DeliverableRepository = (db: Db) => ({
  /** Every generated deliverable for one project, with its linked artifact's status. */
  listGeneratedByProject(projectId: string) {
    return db
      .select({
        deliverable: deliverables,
        artifactId: artifacts.id,
        artifactStatus: artifacts.status,
      })
      .from(deliverables)
      .leftJoin(artifacts, eq(artifacts.deliverableId, deliverables.id))
      .where(eq(deliverables.projectId, projectId))
      .orderBy(asc(deliverables.createdAt));
  },

  getByIds(deliverableIds: string[]) {
    return db.select().from(deliverables).where(inArray(deliverables.id, deliverableIds));
  },

  async getById(deliverableId: string) {
    const rows = await db
      .select()
      .from(deliverables)
      .where(eq(deliverables.id, deliverableId))
      .limit(1);
    return rows[0];
  },

  /** The artifact generated for a deliverable, for the single-row `update` path that doesn't join. */
  async getArtifactByDeliverable(deliverableId: string) {
    const rows = await db
      .select({ id: artifacts.id, status: artifacts.status })
      .from(artifacts)
      .where(eq(artifacts.deliverableId, deliverableId))
      .limit(1);
    return rows[0];
  },

  async update({
    projectId,
    deliverableId,
    patch,
  }: {
    projectId: string;
    deliverableId: string;
    patch: { name?: string; description?: string };
  }) {
    return (
      await db
        .update(deliverables)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(deliverables.id, deliverableId), eq(deliverables.projectId, projectId)))
        .returning()
    )[0];
  },

  /** A project's selected deliverables, read through the assignment join table. */
  listSelectedByProject(projectId: string) {
    return db
      .select({
        deliverable: deliverables,
        artifactId: artifacts.id,
        artifactStatus: artifacts.status,
      })
      .from(deliverablesProjectsAssignment)
      .innerJoin(deliverables, eq(deliverablesProjectsAssignment.deliverableId, deliverables.id))
      .leftJoin(artifacts, eq(artifacts.deliverableId, deliverables.id))
      .where(eq(deliverablesProjectsAssignment.projectId, projectId))
      .orderBy(asc(deliverables.createdAt));
  },

  assignMany(projectId: string, deliverableIds: string[]) {
    if (deliverableIds.length === 0) return;

    const rows: NewDeliverablesProjectAssignment[] = deliverableIds.map((deliverableId) => ({
      deliverableId,
      projectId,
    }));

    return db
      .insert(deliverablesProjectsAssignment)
      .values(rows)
      .onConflictDoNothing({
        target: [
          deliverablesProjectsAssignment.deliverableId,
          deliverablesProjectsAssignment.projectId,
        ],
      });
  },

  async removeAssignment(projectId: string, deliverableId: string) {
    return (
      await db
        .delete(deliverablesProjectsAssignment)
        .where(
          and(
            eq(deliverablesProjectsAssignment.projectId, projectId),
            eq(deliverablesProjectsAssignment.deliverableId, deliverableId),
          ),
        )
        .returning()
    )[0];
  },
});
