import { z } from '@hono/zod-openapi';

import { idSchema, timestampSchema } from './common';

// Mirrors `artifact_type` / `artifact_status` in packages/db/src/schema/artifacts.ts.
export const artifactTypes = [
  'report',
  'presentation',
  'spreadsheet',
  'proposal',
  'pdf',
  'document',
  'diagram',
  'study_guide',
  'code',
  // Files attached in chat are saved as artifacts too, keeping their real kind.
  'image',
  'audio',
  'video',
  'file',
] as const;

export const artifactStatuses = ['queued', 'generating', 'ready', 'failed'] as const;

export const artifactTypeSchema = z.enum(artifactTypes);
export const artifactStatusSchema = z.enum(artifactStatuses);

/**
 * The kinds a chat tool can write as plain text. Presentations, spreadsheets and PDFs need a
 * generator behind them, so they stay out until those exist.
 */
export const chatArtifactTypeSchema = artifactTypeSchema.extract([
  'report',
  'proposal',
  'document',
  'study_guide',
  'diagram',
  'code',
]);

export const artifactSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    // Null for deliverable artifacts, which are project-scoped and survive chat deletion.
    conversationId: idSchema.nullable(),
    // Set when this artifact is the generated output of a deliverable; null for plain chat files.
    deliverableId: idSchema.nullable(),
    // Optional organization/planning links; null until the user files or links the artifact.
    folderId: idSchema.nullable(),
    milestoneId: idSchema.nullable(),
    taskId: idSchema.nullable(),
    name: z.string().min(1).max(255).openapi({ example: 'Nexus architecture' }),
    type: artifactTypeSchema.openapi({ example: 'document' }),
    status: artifactStatusSchema.openapi({ example: 'ready' }),
    createdBy: idSchema,
    ...timestampSchema,
  })
  .openapi('Artifact');

// `status` and `createdBy` are server-controlled, so clients never send them.
// `projectId` scopes creation to a project; the artifact must belong to that project's conversation.
// Chat creation always targets a conversation, so `conversationId` stays required here even
// though the stored column is nullable (deliverable artifacts are created server-side).
export const createArtifactSchema = artifactSchema.pick({ name: true, type: true }).extend({
  projectId: idSchema,
  conversationId: idSchema,
});
// `projectId`/`conversationId` are excluded: moving an artifact between them would bypass access checks.
// `folderId`/`milestoneId`/`taskId` accept null to clear the link.
export const updateArtifactSchema = artifactSchema
  .pick({ name: true, type: true })
  .partial()
  .extend({
    folderId: idSchema.nullable().optional(),
    milestoneId: idSchema.nullable().optional(),
    taskId: idSchema.nullable().optional(),
  });

/** Optional filters; conversation limits to one chat, project/folder/milestone narrow the list. */
export const artifactListQuerySchema = z.object({
  conversationId: idSchema.optional(),
  projectId: idSchema.optional(),
  folderId: idSchema.optional(),
  milestoneId: idSchema.optional(),
});

/**
 * The list carries the newest version so cards can show `v2` without loading content,
 * plus joined folder/milestone/deliverable/project labels for the gallery cards.
 */
export const artifactListItemSchema = artifactSchema
  .extend({
    latestVersion: z
      .number()
      .int()
      .positive()
      .nullable()
      .openapi({ example: 2, description: 'Newest version, or null before content exists.' }),
    latestSize: z.number().int().nonnegative().nullable(),
    latestMimeType: z.string().nullable(),
    folderName: z.string().nullable(),
    folderSlug: z.string().nullable(),
    milestoneTitle: z.string().nullable(),
    taskTitle: z.string().nullable(),
    deliverableName: z.string().nullable(),
    deliverableDescription: z.string().nullable(),
    projectName: z.string().nullable(),
    /** The pending AI refinement for this artifact, if one is waiting for approval. */
    pendingRefinementId: idSchema.nullable(),
  })
  .openapi('ArtifactListItem');

export const artifactListSchema = z.array(artifactListItemSchema).openapi('Artifacts');

/** Project-scoped folder for organizing artifacts. `slug` is the path prefix (`docs/`). */
export const artifactFolderSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    name: z.string().min(1).max(255).openapi({ example: 'Product Specs & Contracts' }),
    slug: z.string().min(1).max(120).openapi({ example: 'docs' }),
    color: z.string().max(32).nullable(),
    ...timestampSchema,
  })
  .openapi('ArtifactFolder');

export const artifactFolderListSchema = z.array(artifactFolderSchema).openapi('ArtifactFolders');

/** `slug` is derived from `name` server-side when omitted. `projectId` scopes the folder. */
export const createArtifactFolderSchema = z.object({
  projectId: idSchema,
  name: z.string().trim().min(1).max(255),
  slug: z.string().trim().min(1).max(120).optional(),
  color: z.string().trim().max(32).nullable().optional(),
});

// Project is fixed at creation; folders never move between projects.
export const updateArtifactFolderSchema = createArtifactFolderSchema
  .omit({ projectId: true })
  .partial();

/** Folder listing is project-scoped; the project id travels as a query param. */
export const artifactFolderListQuerySchema = z.object({
  projectId: idSchema,
});

/**
 * A web source an artifact drew on. URL + display name only: the model can reliably produce
 * URLs from `web_search`/`read_url`, but it never sees knowledge `sourceId`s.
 */
export const artifactSourceSchema = z
  .object({
    url: z.url(),
    name: z.string().min(1).max(255),
  })
  .openapi('ArtifactSource');

export const artifactSourcesSchema = z.array(artifactSourceSchema);

// `storageKey` is left out on purpose: it is an internal S3 path, not something the client needs.
export const artifactVersionSchema = z
  .object({
    id: idSchema,
    artifactId: idSchema,
    version: z.number().int().positive().openapi({ example: 1 }),
    mimeType: z.string().min(1).max(128).openapi({ example: 'text/markdown' }),
    size: z.number().int().nonnegative().openapi({ example: 2048 }),
    sources: artifactSourcesSchema,
    createdBy: idSchema,
    createdAt: timestampSchema.createdAt,
  })
  .openapi('ArtifactVersion');

export const artifactVersionListSchema = z.array(artifactVersionSchema).openapi('ArtifactVersions');

/** `version` is optional; leaving it out reads the newest one. */
export const artifactContentQuerySchema = z.object({
  version: z.coerce.number().int().positive().optional(),
});

/** Presigned download URL for one artifact version. */
export const artifactDownloadUrlSchema = z.object({
  url: z.url({ error: 'Enter a valid URL' }),
});

/** One version's text, plus every version so the client can offer a switcher. */
export const artifactContentSchema = z
  .object({
    content: z.string(),
    mimeType: z.string().openapi({ example: 'text/markdown' }),
    version: z.number().int().positive().openapi({ example: 1 }),
    sources: artifactSourcesSchema,
    versions: artifactVersionListSchema,
  })
  .openapi('ArtifactContent');

/** Save manual edits as a new version (v2, v3, …); the previous versions stay intact. */
export const saveArtifactVersionSchema = z.object({
  content: z.string().min(1),
});

export const artifactWriteResultSchema = z
  .object({
    artifact: artifactSchema,
    version: z.number().int().positive().openapi({ example: 2 }),
  })
  .openapi('ArtifactWriteResult');

/**
 * Ask AI to refine the current text. The server stores the result as a pending refinement;
 * nothing becomes a version until the user applies it.
 */
export const refineArtifactSchema = z.object({
  instruction: z.string().trim().min(1).max(2000),
  version: z.coerce.number().int().positive().optional(),
});

/** Apply the pending proposal; an optional `content` writes an edited draft instead of the stored text. */
export const applyArtifactRefinementSchema = z.object({
  content: z.string().min(1).optional(),
});

/** A stored, not-yet-applied AI refinement of one artifact version (one per artifact). */
export const artifactRefinementSchema = z
  .object({
    id: idSchema,
    artifactId: idSchema,
    /** The version the proposal was generated from. */
    baseVersion: z.number().int().positive().openapi({ example: 2 }),
    instruction: z.string(),
    content: z.string(),
    mimeType: z.string().openapi({ example: 'text/markdown' }),
    createdBy: idSchema,
    ...timestampSchema,
  })
  .openapi('ArtifactRefinement');
