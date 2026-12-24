import { and, desc, eq, ilike, isNotNull, isNull, or, sql } from 'drizzle-orm';

import {
  artifacts,
  conversationAttachments,
  conversations,
  knowledgeSources,
  milestones,
  projects,
  tasks,
  workspaceMembers,
  type Db,
} from '@nexus/db';
import type { SearchResultType } from '@nexus/types';

const SEARCH_LIMIT = 8;

/** One raw hit per entity; `updatedAt` is kept for cross-type recency ordering. */
export type SearchHit = {
  type: SearchResultType['type'];
  id: string;
  title: string;
  snippet: string | null;
  projectId: string;
  projectName: string;
  /** For chats, the task the conversation belongs to; null otherwise. */
  taskId: string | null;
  /** For chat and attachment hits, the conversation to open; null otherwise. */
  conversationId: string | null;
  updatedAt: Date;
};

export type SearchScope =
  | { kind: 'workspace'; workspaceId: string; userId: string }
  | { kind: 'project'; projectId: string; userId: string };

export const SearchRepository = (db: Db) => {
  // Terms are user input, so escape LIKE wildcards to keep `%`/`_` literal.
  const pattern = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  // An empty q skips the text filter so the default state lists recent items in scope.
  const term = (q: string) => (q.length > 0 ? pattern(q) : undefined);

  const scopeCondition = (scope: SearchScope) =>
    scope.kind === 'workspace'
      ? and(
          eq(projects.workspaceId, scope.workspaceId),
          eq(projects.status, 'active'),
          isNull(projects.deletedAt),
        )
      : eq(projects.id, scope.projectId);

  return {
    async findWorkspaceForUser(userId: string) {
      const rows = await db
        .select({ workspaceId: workspaceMembers.workspaceId })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.userId, userId))
        .limit(1);
      return rows[0]?.workspaceId ?? null;
    },

    async projects(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: projects.id,
          title: projects.name,
          snippet: sql<string | null>`left(${projects.description}, 180)`,
          projectId: projects.id,
          projectName: projects.name,
          updatedAt: projects.updatedAt,
        })
        .from(projects)
        .where(
          and(
            scopeCondition(scope),
            match ? or(ilike(projects.name, match), ilike(projects.description, match)) : undefined,
          ),
        )
        .orderBy(desc(projects.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({
        ...row,
        type: 'project' as const,
        taskId: null,
        conversationId: null,
      }));
    },

    async artifacts(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: artifacts.id,
          title: artifacts.name,
          projectId: artifacts.projectId,
          projectName: projects.name,
          updatedAt: artifacts.updatedAt,
        })
        .from(artifacts)
        .innerJoin(projects, eq(projects.id, artifacts.projectId))
        .where(and(scopeCondition(scope), match ? ilike(artifacts.name, match) : undefined))
        .orderBy(desc(artifacts.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({
        ...row,
        snippet: null,
        type: 'artifact' as const,
        taskId: null,
        conversationId: null,
      }));
    },

    async attachments(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: conversationAttachments.id,
          title: conversationAttachments.name,
          snippet: conversations.title,
          conversationId: conversationAttachments.conversationId,
          projectId: conversations.projectId,
          projectName: projects.name,
          taskId: conversations.taskId,
          updatedAt: conversationAttachments.updatedAt,
        })
        .from(conversationAttachments)
        .innerJoin(conversations, eq(conversations.id, conversationAttachments.conversationId))
        .innerJoin(projects, eq(projects.id, conversations.projectId))
        .where(
          and(
            scopeCondition(scope),
            eq(conversations.userId, scope.userId),
            eq(conversationAttachments.userId, scope.userId),
            isNotNull(conversationAttachments.messageId),
            match ? ilike(conversationAttachments.name, match) : undefined,
          ),
        )
        .orderBy(desc(conversationAttachments.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({ ...row, type: 'attachment' as const }));
    },

    async chats(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: conversations.id,
          title: conversations.title,
          projectId: conversations.projectId,
          projectName: projects.name,
          taskId: conversations.taskId,
          updatedAt: conversations.updatedAt,
        })
        .from(conversations)
        .innerJoin(projects, eq(projects.id, conversations.projectId))
        .where(
          and(
            scopeCondition(scope),
            eq(conversations.userId, scope.userId),
            match ? ilike(conversations.title, match) : undefined,
          ),
        )
        .orderBy(desc(conversations.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({
        ...row,
        snippet: null,
        type: 'chat' as const,
        conversationId: row.id,
      }));
    },

    async tasks(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: tasks.id,
          title: tasks.title,
          snippet: sql<string | null>`left(${tasks.description}, 180)`,
          projectId: tasks.projectId,
          projectName: projects.name,
          updatedAt: tasks.updatedAt,
        })
        .from(tasks)
        .innerJoin(projects, eq(projects.id, tasks.projectId))
        .where(
          and(
            scopeCondition(scope),
            match ? or(ilike(tasks.title, match), ilike(tasks.description, match)) : undefined,
          ),
        )
        .orderBy(desc(tasks.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({
        ...row,
        type: 'task' as const,
        taskId: null,
        conversationId: null,
      }));
    },

    async milestones(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: milestones.id,
          title: milestones.title,
          snippet: sql<string | null>`left(${milestones.description}, 180)`,
          projectId: milestones.projectId,
          projectName: projects.name,
          updatedAt: milestones.updatedAt,
        })
        .from(milestones)
        .innerJoin(projects, eq(projects.id, milestones.projectId))
        .where(
          and(
            scopeCondition(scope),
            match
              ? or(ilike(milestones.title, match), ilike(milestones.description, match))
              : undefined,
          ),
        )
        .orderBy(desc(milestones.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({
        ...row,
        type: 'milestone' as const,
        taskId: null,
        conversationId: null,
      }));
    },

    async knowledge(scope: SearchScope, q: string): Promise<SearchHit[]> {
      const match = term(q);
      const rows = await db
        .select({
          id: knowledgeSources.id,
          title: knowledgeSources.name,
          projectId: knowledgeSources.projectId,
          projectName: projects.name,
          updatedAt: knowledgeSources.updatedAt,
        })
        .from(knowledgeSources)
        .innerJoin(projects, eq(projects.id, knowledgeSources.projectId))
        .where(and(scopeCondition(scope), match ? ilike(knowledgeSources.name, match) : undefined))
        .orderBy(desc(knowledgeSources.updatedAt))
        .limit(SEARCH_LIMIT);

      return rows.map((row) => ({
        ...row,
        snippet: null,
        type: 'knowledge' as const,
        taskId: null,
        conversationId: null,
      }));
    },
  };
};
