import type { SearchResultType } from '@nexus/types';

/**
 * Where a search hit goes in the workspace. Task chats open in the task workbench,
 * project chats in the project Assistant; everything else has one canonical page.
 */
export function searchResultHref(result: SearchResultType): string | null {
  switch (result.type) {
    case 'project':
      return `/projects/${result.id}`;
    case 'chat':
      if (result.taskId) return `/tasks/${result.taskId}?tab=assistant&c=${result.id}`;
      return result.projectId ? `/projects/${result.projectId}/assistant?c=${result.id}` : null;
    case 'artifact':
      return result.projectId
        ? `/projects/${result.projectId}/artifacts?artifactId=${encodeURIComponent(result.id)}`
        : null;
    case 'attachment':
      if (!result.conversationId) return null;
      if (result.taskId) {
        return `/tasks/${result.taskId}?tab=assistant&c=${result.conversationId}`;
      }
      return result.projectId
        ? `/projects/${result.projectId}/assistant?c=${result.conversationId}`
        : null;
    case 'knowledge':
      return result.projectId
        ? `/projects/${result.projectId}/knowledge?sourceId=${encodeURIComponent(result.id)}`
        : null;
    case 'task':
      return `/tasks/${result.id}`;
    case 'milestone':
      return result.projectId ? `/projects/${result.projectId}/overview` : null;
  }
}
