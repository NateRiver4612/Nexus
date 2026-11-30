import { and, asc, eq, inArray } from 'drizzle-orm';

import {
  deliverables,
  deliverablesProjectsAssignment,
  type Db,
  type NewDeliverablesProjectAssignment,
} from '@nexus/db';

export const DeliverableRepository = (db: Db) => ({
  /** Every generated deliverable for one project. */
  listGeneratedByProject(projectId: string) {
    return db
      .select()
      .from(deliverables)
      .where(eq(deliverables.projectId, projectId))
      .orderBy(asc(deliverables.createdAt));
  },

  getByIds(deliverableIds: string[]) {
    return db.select().from(deliverables).where(inArray(deliverables.id, deliverableIds));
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
      .select({ deliverable: deliverables })
      .from(deliverablesProjectsAssignment)
      .innerJoin(deliverables, eq(deliverablesProjectsAssignment.deliverableId, deliverables.id))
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
