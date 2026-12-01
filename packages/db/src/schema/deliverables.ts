import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { artifacts } from './artifacts';
import { idColumn, timestamps } from './columns';
import { projectCategory, projects } from './projects';

export const deliverableKind = pgEnum('deliverable_kind', [
  'report',
  'study_guide',
  'diagram',
  'code',
]);

/**
 * Project-scoped deliverables. Every row is generated for one project — either by the
 * deliverable-suggestion AI run or by its fallback when that run fails.
 */
export const deliverables = pgTable(
  'deliverables',
  {
    id: idColumn(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    category: projectCategory('category').notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description').notNull(),
    kind: deliverableKind('kind').notNull(),
    // The artifact this deliverable was generated into; null until first generation.
    artifactId: uuid('artifact_id').references(() => artifacts.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('deliverables_project_name_unique_idx').on(table.projectId, table.name),
    index('deliverables_project_idx').on(table.projectId),
  ],
);

export type Deliverable = typeof deliverables.$inferSelect;
export type NewDeliverable = typeof deliverables.$inferInsert;

export const deliverablesProjectsAssignment = pgTable(
  'deliverables_projects_assignment',
  {
    id: idColumn(),
    deliverableId: uuid('deliverable_id')
      .notNull()
      .references(() => deliverables.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('deliverables_projects_assignment_unique_idx').on(
      table.deliverableId,
      table.projectId,
    ),
    index('deliverables_projects_assignment_project_idx').on(table.projectId),
  ],
);

export type DeliverablesProjectAssignment = typeof deliverablesProjectsAssignment.$inferSelect;
export type NewDeliverablesProjectAssignment = typeof deliverablesProjectsAssignment.$inferInsert;
