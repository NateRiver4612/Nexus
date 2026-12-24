import { z } from '@hono/zod-openapi';

import { idSchema } from './common';

/** Every searchable entity. `chat` is a conversation, `knowledge` a source. */
export const searchResultTypeSchema = z.enum([
  'project',
  'artifact',
  'attachment',
  'chat',
  'task',
  'milestone',
  'knowledge',
]);

export const searchResultSchema = z
  .object({
    type: searchResultTypeSchema,
    id: idSchema,
    title: z.string(),
    snippet: z.string().nullable(),
    // Context for global results. For a project row this is its own id/name.
    projectId: idSchema.nullable(),
    projectName: z.string().nullable(),
    // For chats, the task the conversation belongs to; null for every other type.
    taskId: idSchema.nullable(),
    // The chat to open for chat and attachment hits; null for every other type.
    conversationId: idSchema.nullable(),
  })
  .openapi('SearchResult');

export const searchResultsSchema = z.array(searchResultSchema).openapi('SearchResults');

export const searchTypesSchema = z.array(searchResultTypeSchema);

export const searchQuerySchema = z.object({
  // Empty q is the dialog's default state: return recent items in scope.
  q: z.string().max(200).default(''),
  projectId: idSchema.optional(),
  // An empty list means "every type"; the server decides the meaningful default.
  types: searchTypesSchema.default([]),
});
