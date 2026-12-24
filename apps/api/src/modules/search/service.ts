import type { Db } from '@nexus/db';
import type { SearchQueryType, SearchResultType } from '@nexus/types';

import { assertProjectAccess } from '../projects/service';
import { SearchRepository, type SearchHit, type SearchScope } from './repository';

export function SearchService(db: Db) {
  const repository = SearchRepository(db);

  async function resolveScope(userId: string, projectId?: string): Promise<SearchScope | null> {
    if (projectId) {
      await assertProjectAccess(db, userId, projectId);
      return { kind: 'project', projectId, userId };
    }

    // Search is read-only: never create a workspace just to run a query.
    const workspaceId = await repository.findWorkspaceForUser(userId);
    return workspaceId ? { kind: 'workspace', workspaceId, userId } : null;
  }

  async function search({
    userId,
    q,
    projectId,
    types,
  }: {
    userId: string;
    q: string;
    projectId?: string;
    types: SearchQueryType['types'];
  }): Promise<SearchResultType[]> {
    const scope = await resolveScope(userId, projectId);
    if (!scope) return [];

    // An empty `types` means every type; a project-scoped search never returns the project itself.
    const requested = new Set<string>(
      types.length > 0
        ? types
        : ['artifact', 'attachment', 'chat', 'task', 'milestone', 'knowledge', 'project'],
    );
    const lookups: Array<Promise<SearchHit[]>> = [];

    if (requested.has('project') && scope.kind === 'workspace') {
      lookups.push(repository.projects(scope, q));
    }
    if (requested.has('artifact')) lookups.push(repository.artifacts(scope, q));
    if (requested.has('attachment')) lookups.push(repository.attachments(scope, q));
    if (requested.has('chat')) lookups.push(repository.chats(scope, q));
    if (requested.has('task')) lookups.push(repository.tasks(scope, q));
    if (requested.has('milestone')) lookups.push(repository.milestones(scope, q));
    if (requested.has('knowledge')) lookups.push(repository.knowledge(scope, q));

    const hits = (await Promise.all(lookups)).flat();
    hits.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

    return hits.map(
      ({
        type,
        id,
        title,
        snippet,
        projectId: hitProjectId,
        projectName,
        taskId,
        conversationId,
      }) => ({
        type,
        id,
        title,
        snippet,
        projectId: hitProjectId,
        projectName,
        taskId,
        conversationId,
      }),
    );
  }

  return { search };
}
