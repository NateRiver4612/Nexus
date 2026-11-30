import { asc, eq, and, sql } from 'drizzle-orm';

import {
  artifacts,
  deliverablesProjectsAssignment,
  knowledgeSources,
  milestones,
  projectMembers,
  projectProgress,
  projects,
  tasks,
  workspaceMembers,
  workspaces,
  type Db,
} from '@nexus/db';
import type { TaskType } from '@nexus/types';

import { taskJsonObject } from '../../lib/toJson';

export type NewProjectRow = typeof projects.$inferInsert;

/** Project fields + live aggregates, shared by the list and detail queries. */
const projectDetailsFields = {
  id: projects.id,
  workspaceId: projects.workspaceId,
  name: projects.name,
  slug: projects.slug,
  description: projects.description,
  summary: projects.summary,
  category: projects.category,
  status: projects.status,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,

  // progress
  lastOpenedAt: projectProgress.lastOpenedAt,
  // Live-computed from task statuses (not the stored column) so it's always
  // correct after any task completes/reopens — no write-time coupling.
  progressPercentage: sql<number>`(
    case when (select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id}) = 0 then 0
    else round(
      100.0
      * (select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} = 'completed')
      / (select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id})
    )
    end
  )::int`,

  // full current task as a nested object, not flattened columns
  currentTask: sql<TaskType | null>`(
    select ${taskJsonObject} from ${tasks} where ${tasks.id} = ${projectProgress.currentTaskId}
  )`,

  // The milestone the current task belongs to; with no active task, fall back to
  // the plan's first milestone so the card always has a meaningful stage to show.
  currentMilestone: sql<{
    id: string;
    title: string;
    position: number;
    numOfTasks: number;
    numOfCompletedTasks: number;
  } | null>`(
    select jsonb_build_object(
      'id', ${milestones.id},
      'title', ${milestones.title},
      'position', ${milestones.position},
      'numOfTasks', (
        select count(*)::int from ${tasks} where ${tasks.milestoneId} = ${milestones.id}
      ),
      'numOfCompletedTasks', (
        select count(*)::int from ${tasks}
        where ${tasks.milestoneId} = ${milestones.id} and ${tasks.status} = 'completed'
      )
    )
    from ${milestones}
    where ${milestones.projectId} = ${projects.id}
    order by
      case
        when ${milestones.id} = (
          select ${tasks.milestoneId} from ${tasks}
          where ${tasks.id} = ${projectProgress.currentTaskId}
        ) then 0
        else 1
      end,
      ${milestones.position} asc
    limit 1
  )`,

  // counts — correlated subqueries too, but scalar instead of row
  numOfTasks: sql<number>`(select count(*)::int from ${tasks} where ${tasks.projectId} = ${projects.id})`,
  numOfCompletedTasks: sql<number>`(select count(*)::int from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} = 'completed')`,
  numOfMilestones: sql<number>`(select count(*)::int from ${milestones} where ${milestones.projectId} = ${projects.id})`,
  numOfArtifacts: sql<number>`(select count(*)::int from ${artifacts} where ${artifacts.projectId} = ${projects.id})`,
  numOfDeliverables: sql<number>`(select count(*)::int from ${deliverablesProjectsAssignment} where ${deliverablesProjectsAssignment.projectId} = ${projects.id})`,
  numOfKnowledgeSources: sql<number>`(select count(*)::int from ${knowledgeSources} where ${knowledgeSources.projectId} = ${projects.id})`,
};

export const ProjectsRepository = (db: Db) => ({
  create(values: NewProjectRow) {
    return db.insert(projects).values(values).returning();
  },

  async getById(id: string) {
    const rows = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), eq(projects.status, 'active')))
      .limit(1);
    return rows[0];
  },

  async getByIdRaw(id: string) {
    const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
    return rows[0];
  },

  /** Active project + live aggregates (progress, current task, counts). */
  async getByIdWithDetails(id: string) {
    const rows = await db
      .select(projectDetailsFields)
      .from(projects)
      .leftJoin(projectProgress, eq(projectProgress.projectId, projects.id))
      .where(and(eq(projects.id, id), eq(projects.status, 'active')))
      .limit(1);
    return rows[0];
  },

  listByWorkspace(workspaceId: string) {
    return db
      .select(projectDetailsFields)
      .from(projects)
      .leftJoin(projectProgress, eq(projectProgress.projectId, projects.id))
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.status, 'active')))
      .orderBy(asc(projects.createdAt));
  },

  update(id: string, patch: Partial<NewProjectRow>) {
    return db.update(projects).set(patch).where(eq(projects.id, id)).returning();
  },

  remove(id: string) {
    return db.delete(projects).where(eq(projects.id, id)).returning();
  },

  async findWorkspaceForUser(userId: string) {
    const rows = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))
      .limit(1);
    return rows[0];
  },

  /** Strict ownership check: is the user a member of this workspace? */
  async isWorkspaceMember(userId: string, workspaceId: string) {
    const rows = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)),
      )
      .limit(1);
    return rows.length > 0;
  },

  createWorkspace(values: typeof workspaces.$inferInsert) {
    return db.insert(workspaces).values(values).returning();
  },

  addWorkspaceMember(values: typeof workspaceMembers.$inferInsert) {
    return db.insert(workspaceMembers).values(values);
  },

  addProjectMember(values: typeof projectMembers.$inferInsert) {
    return db.insert(projectMembers).values(values);
  },
});

/** Resolved row shape of the projects-with-details queries (list + detail). */
export type ProjectDetailsRow = Awaited<
  ReturnType<ReturnType<typeof ProjectsRepository>['listByWorkspace']>
>[number];
