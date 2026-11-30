import { deliverables, type Db } from '@nexus/db';
import type {
  AssignDeliverablesInputType,
  DeliverableType,
  UpdateDeliverableInputType,
} from '@nexus/types';

import { ensure, ensureExists, NotFoundError } from '../../errors';
import { DeliverableRepository } from './repository';

type DeliverableRow = typeof deliverables.$inferSelect;

export function DeliverableService(db: Db) {
  const repository = DeliverableRepository(db);

  /** Every generated deliverable for one project. */
  async function listGenerated(projectId: string): Promise<DeliverableType[]> {
    const rows = await repository.listGeneratedByProject(projectId);
    return rows.map(toView);
  }

  /** A project's selected deliverables, via the assignment join. */
  async function listSelected(projectId: string): Promise<DeliverableType[]> {
    const rows = await repository.listSelectedByProject(projectId);
    return rows.map((row) => toView(row.deliverable));
  }

  /** Every requested deliverable must exist and belong to this project. */
  async function ensureAssignable(projectId: string, deliverableIds: string[]) {
    const unique = [...new Set(deliverableIds)];
    if (unique.length === 0) return;

    const rows = await repository.getByIds(unique);
    const found = new Map(rows.map((row) => [row.id, row]));

    for (const deliverableId of unique) {
      const row = found.get(deliverableId);
      ensure(
        row != null && row.projectId === projectId,
        NotFoundError(`Deliverable ${deliverableId} not found for this project.`),
      );
    }
  }

  async function assign(
    projectId: string,
    deliverableIds: AssignDeliverablesInputType['deliverableIds'],
  ) {
    await repository.assignMany(projectId, deliverableIds);
  }

  async function remove(projectId: string, deliverableId: string) {
    await repository.removeAssignment(projectId, deliverableId);
  }

  async function update(
    projectId: string,
    deliverableId: string,
    input: UpdateDeliverableInputType,
  ): Promise<DeliverableType> {
    const row = ensureExists(
      await repository.update({ projectId, deliverableId, patch: input }),
      NotFoundError('Deliverable not found for this project.'),
    );
    return toView(row);
  }

  return { listGenerated, listSelected, assign, remove, update, ensureAssignable };
}

function toView(row: DeliverableRow): DeliverableType {
  return {
    id: row.id,
    projectId: row.projectId,
    category: row.category,
    name: row.name,
    description: row.description,
    kind: row.kind,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type DeliverableServiceType = ReturnType<typeof DeliverableService>;
