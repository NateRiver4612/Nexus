import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { conversationAttachments } from './attachments';
import { idColumn, timestamps } from './columns';
import { conversations } from './conversations';
import { deliverables } from './deliverables';
import { projects } from './projects';
import { users } from './users';

export const artifactType = pgEnum('artifact_type', [
  'report',
  'presentation',
  'spreadsheet',
  'proposal',
  'pdf',
  'document',
  'diagram',
  'study_guide',
  'code',
  // Non-generated files sent through chat and stored as artifacts.
  'image',
  'audio',
  'video',
  'file',
]);

export const artifactStatus = pgEnum('artifact_status', [
  'queued',
  'generating',
  'ready',
  'failed',
]);

/**
 * Artifacts are first-class project assets. Files are versioned rather than
 * overwritten; bytes live in S3 while Postgres stores metadata.
 */
export const artifacts = pgTable(
  'artifacts',
  {
    id: idColumn(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    // Null for deliverable artifacts, which are project-scoped and survive chat deletion.
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
    // The deliverable this artifact was generated for; null for ordinary chat files.
    // The unique index below enforces one artifact per deliverable.
    deliverableId: uuid('deliverable_id').references(() => deliverables.id, {
      onDelete: 'cascade',
    }),
    // Optional organization. Null means "workspace files" (no folder).
    folderId: uuid('folder_id').references(() => artifactFolders.id, { onDelete: 'set null' }),
    // Optional planning link so the artifacts page can group/filter by milestone or task.
    milestoneId: uuid('milestone_id').references(() => milestones.id, { onDelete: 'set null' }),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 255 }).notNull(),
    type: artifactType('type').notNull(),
    status: artifactStatus('status').notNull().default('queued'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('artifacts_project_idx').on(table.projectId),
    index('artifacts_conversation_name_idx').on(table.conversationId, table.name),
    index('artifacts_type_idx').on(table.type),
    uniqueIndex('artifacts_deliverable_id_unique_idx').on(table.deliverableId),
    // Every artifact belongs to either a conversation or a deliverable, never neither.
    check(
      'artifacts_conversation_or_deliverable_check',
      sql`${table.conversationId} is not null or ${table.deliverableId} is not null`,
    ),
  ],
);

export type Artifact = typeof artifacts.$inferSelect;
export type NewArtifact = typeof artifacts.$inferInsert;

export const artifactVersions = pgTable(
  'artifact_versions',
  {
    id: idColumn(),
    artifactId: uuid('artifact_id')
      .notNull()
      .references(() => artifacts.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    storageKey: text('storage_key').notNull(),
    // Set when the bytes are borrowed from a chat attachment instead of owned by the artifact.
    // Such objects are deleted with the conversation, never when the artifact alone is removed.
    sourceAttachmentId: uuid('source_attachment_id').references(() => conversationAttachments.id, {
      onDelete: 'set null',
    }),
    mimeType: varchar('mime_type', { length: 128 }).notNull(),
    size: bigint('size', { mode: 'number' }).notNull().default(0),
    sources: jsonb('sources').$type<ArtifactSource[]>().notNull().default([]),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('artifact_versions_artifact_idx').on(table.artifactId, table.version)],
);

export type ArtifactVersion = typeof artifactVersions.$inferSelect;
export type NewArtifactVersion = typeof artifactVersions.$inferInsert;

/** A web source an artifact drew on: URL plus a display name (matches the chat web citation shape). */
export type ArtifactSource = { url: string; name: string };
