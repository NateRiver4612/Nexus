import type { SearchQueryType } from '@nexus/types';

export const projectKeys = {
  all: ['projects'] as const,
  detail: (id: string) => ['projects', id] as const,
};

export const onboardingKeys = {
  // Kept outside the `projects` prefix so project-list invalidation (key `['projects']`)
  // doesn't also refetch onboarding, including the completed row that the API filters out.
  all: ['onboarding'] as const,
  draft: ['onboarding', 'draft'] as const,
};

export const plannerKeys = {
  all: ['planner'] as const,
  list: (projectId: string) => ['planner', 'list', projectId] as const,
  detail: (id: string) => ['planner', id] as const,
};

export const milestoneKeys = {
  all: ['milestones'] as const,
  list: (projectId: string) => ['milestones', 'list', projectId] as const,
};

export const taskKeys = {
  all: ['tasks'] as const,
  detail: (id: string) => ['tasks', id] as const,
  notes: (taskId: string) => ['tasks', taskId, 'notes'] as const,
  note: (taskId: string, noteId: string) => ['tasks', taskId, 'notes', noteId] as const,
};

export const artifactKeys = {
  all: ['artifacts'] as const,
  list: (projectId?: string, conversationId?: string) =>
    ['artifacts', 'list', projectId ?? null, conversationId ?? null] as const,
  detail: (id: string) => ['artifacts', id] as const,
  content: (id: string, version?: number) => ['artifacts', 'content', id, version] as const,
  refinement: (id: string) => ['artifacts', 'refinement', id] as const,
};

export const artifactFolderKeys = {
  all: ['artifact-folders'] as const,
  list: (projectId: string) => ['artifact-folders', 'list', projectId] as const,
};

export const deliverableKeys = {
  all: ['deliverables'] as const,
  generated: (projectId: string) => ['deliverables', 'generated', projectId] as const,
  selected: (projectId: string) => ['deliverables', 'selected', projectId] as const,
};

export const knowledgeKeys = {
  all: ['knowledge'] as const,
  list: (projectId: string) => ['knowledge', 'list', projectId] as const,
  sources: (projectId: string) => ['knowledge', 'sources', projectId] as const,
  detail: (id: string) => ['knowledge', id] as const,
};

export const researchKeys = {
  all: ['research'] as const,
  project: (projectId: string) => ['research', 'project', projectId] as const,
  history: (projectId: string) => ['research', 'history', projectId] as const,
  active: (projectId: string) => ['research', 'active', projectId] as const,
};

export const notificationKeys = {
  all: ['notifications'] as const,
};

export const userKeys = {
  me: ['users', 'me'] as const,
};

export const searchKeys = {
  results: (query: SearchQueryType) => ['search', query] as const,
};

export const aiSuggestionKeys = {
  all: ['ai', 'suggestions'] as const,
  list: (projectId: string) => ['ai', 'suggestions', projectId] as const,
};

export const aiRunKeys = {
  all: ['ai', 'runs'] as const,
  list: (projectId: string) => ['ai', 'runs', projectId] as const,
  detail: (id: string) => ['ai', 'runs', id] as const,
};

export const conversationKeys = {
  all: ['ai', 'conversations'] as const,
  list: (projectId: string) => ['ai', 'conversations', projectId] as const,
  detail: (id: string) => ['ai', 'conversations', id] as const,
};

export const messageKeys = {
  all: ['ai', 'messages'] as const,
  list: (conversationId: string) => ['ai', 'messages', conversationId] as const,
};

export const attachmentKeys = {
  all: ['attachments'] as const,
  drafts: (conversationId: string) => ['attachments', 'drafts', conversationId] as const,
};

export const thumbnailKeys = {
  all: ['thumbnails'] as const,
  knowledge: (projectId: string, sourceId: string) =>
    ['thumbnails', 'knowledge', projectId, sourceId] as const,
  attachment: (conversationId: string, attachmentId: string) =>
    ['thumbnails', 'attachment', conversationId, attachmentId] as const,
  artifact: (artifactId: string, version?: number) =>
    ['thumbnails', 'artifact', artifactId, version ?? null] as const,
};

export const filePreviewKeys = {
  all: ['file-previews'] as const,
  attachment: (conversationId: string, attachmentId: string, mimeType: string) =>
    ['file-previews', 'attachment', conversationId, attachmentId, mimeType] as const,
  artifact: (artifactId: string, version: number | undefined, mimeType: string) =>
    ['file-previews', 'artifact', artifactId, version ?? null, mimeType] as const,
  knowledge: (projectId: string, sourceId: string, mimeType: string) =>
    ['file-previews', 'knowledge', projectId, sourceId, mimeType] as const,
};
