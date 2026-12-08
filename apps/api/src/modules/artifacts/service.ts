import { randomUUID } from 'node:crypto';

import type { Artifact, ArtifactRefinement, ArtifactVersion, Db } from '@nexus/db';
import type {
  ArtifactListItemType,
  ArtifactRefinementType,
  ArtifactSourceType,
  ArtifactType,
  ArtifactVersionType,
  CreateArtifactInputType,
  UpdateArtifactInputType,
} from '@nexus/types';

import { ensure, ensureExists, NotFoundError, ValidationError } from '../../errors';
import { modelForTask } from '../../lib/client';
import { deleteObject, getObject, presignGetUrl, putObject } from '../../storage';
import { deletePdfPreview, getPdfPreview, isPdfPreviewMime } from '../../documents/preview';
import { getDeepSeekProvider } from '../ai/providers';
import {
  ARTIFACT_REFINE_MAX_TOKENS,
  ARTIFACT_REFINE_SYSTEM_PROMPT,
} from '../ai/prompts/artifactRefine';
import {
  deleteThumbnail,
  getThumbnailUrl as presignThumbnailUrl,
  isThumbnailableMime,
  type ThumbnailResult,
} from '../../thumbnails';
import { enqueueThumbnail } from '../../thumbnails/queue';
import { ArtifactFolderRepository } from '../artifact-folders/repository';
import { ArtifactRepository } from './repository';
import type { ArtifactListItemRow } from './repository';

/** Generated text is held in memory and sent to S3 in one piece, so it needs a ceiling. */
export const MAX_ARTIFACT_CONTENT_BYTES = 1024 * 1024;

export type ArtifactWriteResult = { artifact: ArtifactType; version: number };

/**
 * The client sends the conversation; the route supplies the project from its path.
 * `conversationId` is null for deliverable artifacts, which are not tied to a chat.
 */
type ArtifactCreateInput = Omit<CreateArtifactInputType, 'conversationId'> & {
  conversationId: string | null;
  projectId: string;
  // Set when the artifact is generated for a deliverable; null for plain chat files.
  deliverableId?: string | null;
  // Set when the file was created in a task chat, so it can be filtered by task/milestone.
  taskId?: string | null;
  milestoneId?: string | null;
};

/**
 * Storage keys that may be deleted together with a conversation: only versions of artifacts the
 * chat solely owns. A deliverable's artifact is project-scoped and outlives any one chat, so its
 * keys must never be swept up when a conversation is deleted.
 */
export function selectConversationDeletionKeys(
  rows: { storageKey: string; deliverableId: string | null }[],
): string[] {
  return rows.filter((row) => row.deliverableId === null).map((row) => row.storageKey);
}

export function ArtifactService(db: Db) {
  const repository = ArtifactRepository(db);

  async function list({
    projectId,
    conversationId,
  }: {
    projectId: string;
    conversationId?: string;
  }): Promise<ArtifactListItemType[]> {
    const rows = await repository.listByProject({ projectId, conversationId });
    return rows.map(toListView);
  }

  /** Workspace-wide listing for the global artifacts page. */
  async function listWorkspace({
    userId,
    projectId,
    folderId,
    milestoneId,
  }: {
    userId: string;
    projectId?: string;
    folderId?: string;
    milestoneId?: string;
  }): Promise<ArtifactListItemType[]> {
    const rows = await repository.listForWorkspace({
      userId,
      projectId,
      folderId,
      milestoneId,
    });
    return rows.map(toListView);
  }

  async function create(input: ArtifactCreateInput, userId: string): Promise<ArtifactType> {
    // `status` is left to the DB default; only the generation flow marks an artifact `ready`.
    const rows = await repository.insert({
      projectId: input.projectId,
      conversationId: input.conversationId,
      deliverableId: input.deliverableId ?? null,
      taskId: input.taskId ?? null,
      milestoneId: input.milestoneId ?? null,
      name: input.name,
      type: input.type,
      createdBy: userId,
    });
    return toView(rows[0]!);
  }

  /** Chat artifact lookup; a same-name file in another conversation is a separate artifact. */
  async function findByName({
    conversationId,
    name,
  }: {
    conversationId: string;
    name: string;
  }): Promise<ArtifactType | undefined> {
    const row = await repository.findByConversationAndName({ conversationId, name });
    return row ? toView(row) : undefined;
  }

  /** The artifact generated for a deliverable, if one exists (unique per deliverable). */
  async function findByDeliverable(deliverableId: string): Promise<ArtifactType | undefined> {
    const row = await repository.findByDeliverable(deliverableId);
    return row ? toView(row) : undefined;
  }

  /** The artifact generated for a project deliverable with this name, if any. */
  async function findByDeliverableName({
    projectId,
    name,
  }: {
    projectId: string;
    name: string;
  }): Promise<ArtifactType | undefined> {
    const row = await repository.findByDeliverableName({ projectId, name });
    return row ? toView(row) : undefined;
  }

  async function update(id: string, input: UpdateArtifactInputType): Promise<ArtifactType> {
    const existing = ensureExists(
      await repository.getById(id),
      NotFoundError('Artifact not found.'),
    );

    // Links must stay inside the artifact's own project; null clears them.
    if (input.folderId) {
      const folder = ensureExists(
        await ArtifactFolderRepository(db).getById(input.folderId),
        NotFoundError('Folder not found.'),
      );
      ensure(
        folder.projectId === existing.projectId,
        ValidationError('Folder belongs to another project.'),
      );
    }
    if (input.milestoneId) {
      ensure(
        (await repository.getMilestoneProjectId(input.milestoneId)) === existing.projectId,
        ValidationError('Milestone belongs to another project.'),
      );
    }
    if (input.taskId) {
      ensure(
        (await repository.getTaskProjectId(input.taskId)) === existing.projectId,
        ValidationError('Task belongs to another project.'),
      );
    }

    // Only set what was sent: drizzle throws on an empty `.set({})`.
    const patch = {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.type !== undefined && { type: input.type }),
      ...(input.folderId !== undefined && { folderId: input.folderId }),
      ...(input.milestoneId !== undefined && { milestoneId: input.milestoneId }),
      ...(input.taskId !== undefined && { taskId: input.taskId }),
    };

    const row = Object.keys(patch).length === 0 ? existing : await repository.update(id, patch);

    return toView(ensureExists(row, NotFoundError('Artifact not found.')));
  }

  /**
   * Creates an artifact together with its first version. The bytes go to S3 before the
   * rows are written, so there is never an artifact row without content: a failed upload
   * leaves nothing behind, and a failed insert only leaves an object we clean up.
   */
  async function createWithContent({
    input,
    content,
    mimeType,
    sources,
    userId,
  }: {
    input: ArtifactCreateInput;
    content: string;
    mimeType: string;
    sources: ArtifactSourceType[];
    userId: string;
  }): Promise<ArtifactWriteResult> {
    const body = toBody(content);
    const artifactId = randomUUID();
    const versionId = randomUUID();
    const storageKey = buildStorageKey({ projectId: input.projectId, artifactId, versionId });

    await putObject(storageKey, body, mimeType);

    try {
      const artifact = await db.transaction(async (tx) => {
        const txRepository = ArtifactRepository(tx);

        const rows = await txRepository.insert({
          id: artifactId,
          projectId: input.projectId,
          conversationId: input.conversationId,
          deliverableId: input.deliverableId ?? null,
          taskId: input.taskId ?? null,
          milestoneId: input.milestoneId ?? null,
          name: input.name,
          type: input.type,
          status: 'ready',
          createdBy: userId,
        });
        await txRepository.insertVersion({
          id: versionId,
          artifactId,
          version: 1,
          storageKey,
          mimeType,
          size: body.length,
          sources,
          createdBy: userId,
        });
        return rows[0]!;
      });

      void enqueueThumbnail({ storageKey, mimeType, name: input.name }).catch((error) => {
        console.warn(`[artifacts] could not enqueue thumbnail for ${storageKey}`, error);
      });
      return { artifact: toView(artifact), version: 1 };
    } catch (error) {
      await discardObject(storageKey);
      throw error;
    }
  }

  /** Saves new content as the next version (v2, v3, …) of an existing artifact. */
  async function addVersion({
    artifactId,
    content,
    mimeType,
    sources,
    userId,
  }: {
    artifactId: string;
    content: string;
    mimeType: string;
    sources: ArtifactSourceType[];
    userId: string;
  }): Promise<ArtifactWriteResult> {
    const existing = ensureExists(
      await repository.getById(artifactId),
      NotFoundError('Artifact not found.'),
    );

    const body = toBody(content);
    const versionId = randomUUID();
    const storageKey = buildStorageKey({
      projectId: existing.projectId,
      artifactId,
      versionId,
    });

    await putObject(storageKey, body, mimeType);

    try {
      const { artifact, version } = await db.transaction(async (tx) => {
        const txRepository = ArtifactRepository(tx);

        // The lock makes "latest + 1" safe when two edits land at the same time.
        ensureExists(await txRepository.lockById(artifactId), NotFoundError('Artifact not found.'));
        const next = (await txRepository.latestVersionNumber(artifactId)) + 1;

        await txRepository.insertVersion({
          id: versionId,
          artifactId,
          version: next,
          storageKey,
          mimeType,
          size: body.length,
          sources,
          createdBy: userId,
        });
        // Re-saving `ready` also bumps `updatedAt`, so the list reflects the edit.
        const updated = await txRepository.update(artifactId, { status: 'ready' });

        // A new version invalidates any proposal based on an older one (apply does this too).
        await txRepository.deleteRefinement(artifactId);

        return {
          artifact: ensureExists(updated, NotFoundError('Artifact not found.')),
          version: next,
        };
      });

      void enqueueThumbnail({ storageKey, mimeType, name: existing.name }).catch((error) => {
        console.warn(`[artifacts] could not enqueue thumbnail for ${storageKey}`, error);
      });
      return { artifact: toView(artifact), version };
    } catch (error) {
      await discardObject(storageKey);
      throw error;
    }
  }

  /**
   * Saves a manual text edit as the next version, keeping the current version's MIME type and
   * sources. The client sends only the text, so a manual edit can't change the file's format or
   * its citations.
   */
  async function saveTextVersion({
    artifactId,
    content,
    userId,
  }: {
    artifactId: string;
    content: string;
    userId: string;
  }): Promise<ArtifactWriteResult> {
    const current = ensureExists(
      await repository.getVersion({ artifactId }),
      NotFoundError('Artifact version not found.'),
    );
    ensure(isTextLikeMime(current.mimeType), ValidationError('Only text artifacts can be edited.'));

    return addVersion({
      artifactId,
      content,
      mimeType: current.mimeType,
      sources: current.sources,
      userId,
    });
  }

  /**
   * Proposes an AI rewrite of one text version. Returns the proposal only — nothing is saved until
   * the user approves it through `saveTextVersion`. The model sees the file's current text and the
   * user's instruction; the result is size-checked but not schema-validated (it is free text).
   */
  async function refineWithAi({
    artifactId,
    version,
    instruction,
  }: {
    artifactId: string;
    version?: number;
    instruction: string;
  }): Promise<{ content: string; mimeType: string; version: number }> {
    const artifact = ensureExists(
      await repository.getById(artifactId),
      NotFoundError('Artifact not found.'),
    );
    const current = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );
    ensure(
      isTextLikeMime(current.mimeType),
      ValidationError('Only text artifacts can be refined.'),
    );

    const object = await getObject(current.storageKey);
    const currentText = object.body.toString('utf8');

    const generated = await getDeepSeekProvider().generateText({
      model: modelForTask('rewrite'),
      messages: [
        { role: 'system', content: ARTIFACT_REFINE_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `File: ${artifact.name}\n\nInstruction:\n${instruction}\n\nCurrent content:\n${currentText}`,
        },
      ],
      maxTokens: ARTIFACT_REFINE_MAX_TOKENS,
      retries: 1,
    });

    const refined = generated.text.trim();
    ensure(refined.length > 0, ValidationError('The AI returned no content. Try again.'));
    ensure(
      Buffer.byteLength(refined, 'utf8') <= MAX_ARTIFACT_CONTENT_BYTES,
      ValidationError(
        `The refined artifact is too large (max ${MAX_ARTIFACT_CONTENT_BYTES / 1024 / 1024} MB).`,
      ),
    );

    return { content: refined, mimeType: current.mimeType, version: current.version };
  }

  /** The artifact's pending refinement, if one is waiting for approval. */
  async function getRefinement(artifactId: string): Promise<ArtifactRefinementType | undefined> {
    const row = await repository.getRefinement(artifactId);
    return row ? toRefinementView(row) : undefined;
  }

  async function saveRefinement({
    artifactId,
    baseVersion,
    instruction,
    content,
    mimeType,
    userId,
  }: {
    artifactId: string;
    baseVersion: number;
    instruction: string;
    content: string;
    mimeType: string;
    userId: string;
  }): Promise<ArtifactRefinementType> {
    const rows = await repository.upsertRefinement({
      artifactId,
      baseVersion,
      instruction,
      content,
      mimeType,
      createdBy: userId,
    });
    return toRefinementView(ensureExists(rows[0], NotFoundError('Refinement not found.')));
  }

  async function discardRefinement(artifactId: string) {
    await repository.deleteRefinement(artifactId);
  }

  /**
   * Saves the pending proposal as a new version. `addVersion` deletes the refinement in the
   * same transaction, so applying twice can't duplicate the version.
   */
  async function applyRefinement({
    artifactId,
    userId,
    content,
  }: {
    artifactId: string;
    userId: string;
    /** Edited proposal text; omit to apply the stored AI text unchanged. */
    content?: string;
  }): Promise<ArtifactWriteResult> {
    const refinement = ensureExists(
      await repository.getRefinement(artifactId),
      NotFoundError('Refinement not found.'),
    );
    const base = ensureExists(
      await repository.getVersion({ artifactId, version: refinement.baseVersion }),
      NotFoundError('Artifact version not found.'),
    );

    if (content !== undefined) {
      ensure(content.length > 0, ValidationError('The edited artifact is empty.'));
      ensure(
        Buffer.byteLength(content, 'utf8') <= MAX_ARTIFACT_CONTENT_BYTES,
        ValidationError(
          `The edited artifact is too large (max ${MAX_ARTIFACT_CONTENT_BYTES / 1024 / 1024} MB).`,
        ),
      );
    }

    return addVersion({
      artifactId,
      content: content ?? refinement.content,
      mimeType: refinement.mimeType,
      sources: base.sources,
      userId,
    });
  }

  /**
   * Rewrites one version in place. Only for a later `create_artifact` call in the same
   * assistant reply: the reply gets one version, and the last content wins.
   */
  async function replaceVersionContent({
    artifactId,
    version,
    content,
    mimeType,
    sources,
  }: {
    artifactId: string;
    version: number;
    content: string;
    mimeType: string;
    sources: ArtifactSourceType[];
  }): Promise<ArtifactWriteResult> {
    const existing = ensureExists(
      await repository.getById(artifactId),
      NotFoundError('Artifact not found.'),
    );
    const current = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );

    const body = toBody(content);
    const storageKey = buildStorageKey({
      projectId: existing.projectId,
      artifactId,
      versionId: randomUUID(),
    });

    await putObject(storageKey, body, mimeType);

    try {
      const artifact = await db.transaction(async (tx) => {
        const txRepository = ArtifactRepository(tx);

        ensureExists(await txRepository.lockById(artifactId), NotFoundError('Artifact not found.'));
        await txRepository.updateVersion(current.id, {
          storageKey,
          mimeType,
          size: body.length,
          sources,
          // The version now owns a freshly written object rather than borrowing the attachment's.
          sourceAttachmentId: null,
        });

        // Rewriting the content invalidates any proposal based on the old text.
        await txRepository.deleteRefinement(artifactId);

        return ensureExists(
          await txRepository.update(artifactId, { status: 'ready' }),
          NotFoundError('Artifact not found.'),
        );
      });

      // Shared attachment objects belong to the attachment and must survive an artifact edit.
      if (current.sourceAttachmentId === null) await discardObject(current.storageKey);
      void enqueueThumbnail({ storageKey, mimeType, name: existing.name }).catch((error) => {
        console.warn(`[artifacts] could not enqueue thumbnail for ${storageKey}`, error);
      });
      return { artifact: toView(artifact), version };
    } catch (error) {
      await discardObject(storageKey);
      throw error;
    }
  }

  /** Reads an artifact's text; the newest version unless `version` is given. */
  async function getContent({ artifactId, version }: { artifactId: string; version?: number }) {
    const row = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );

    // Binary versions (PDF, images, audio, office files) have no text body; the preview
    // fetches their bytes from `getFile` instead of decoding them as UTF-8 here.
    if (!isTextLikeMime(row.mimeType)) {
      return {
        content: '',
        mimeType: row.mimeType,
        version: row.version,
        sources: row.sources,
      };
    }

    const object = await getObject(row.storageKey);
    return {
      content: object.body.toString('utf8'),
      mimeType: row.mimeType,
      version: row.version,
      sources: row.sources,
    };
  }

  /** Raw bytes for an in-app preview, mirroring the chat attachment file route. */
  async function getFile({ artifactId, version }: { artifactId: string; version?: number }) {
    const row = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );

    const object = await getObject(row.storageKey);
    return { body: object.body, mimeType: row.mimeType };
  }

  /** PDF preview for a Word artifact version, converted with LibreOffice and cached by key. */
  async function getPreview({ artifactId, version }: { artifactId: string; version?: number }) {
    const artifact = ensureExists(
      await repository.getById(artifactId),
      NotFoundError('Artifact not found.'),
    );
    const row = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );
    ensure(
      isPdfPreviewMime(row.mimeType),
      ValidationError('This artifact cannot be previewed as a PDF.'),
    );

    const body = await getPdfPreview({
      storageKey: row.storageKey,
      mimeType: row.mimeType,
      name: artifact.name,
    });
    return { body, name: artifact.name };
  }

  /** Presigned thumbnail URL + generation status for a version's backing object. */
  async function getThumbnailUrl({
    artifactId,
    version,
  }: {
    artifactId: string;
    version?: number;
  }): Promise<ThumbnailResult> {
    const row = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );

    if (!isThumbnailableMime(row.mimeType)) return { url: null, status: 'unavailable' };
    return presignThumbnailUrl(row.storageKey);
  }

  /** Presigned download URL; keeps the artifact's real extension when it has one. */
  async function getDownloadUrl({ artifactId, version }: { artifactId: string; version?: number }) {
    const artifact = ensureExists(
      await repository.getById(artifactId),
      NotFoundError('Artifact not found.'),
    );
    const row = ensureExists(
      await repository.getVersion({ artifactId, version }),
      NotFoundError('Artifact version not found.'),
    );

    return presignGetUrl({
      key: row.storageKey,
      filename: withExtension(artifact.name, row.mimeType),
    });
  }

  /** Newest first. `storageKey` is internal and never leaves the service. */
  async function listVersions(artifactId: string): Promise<ArtifactVersionType[]> {
    const rows = await repository.listVersions(artifactId);
    return rows.map(toVersionView);
  }

  async function remove(id: string) {
    // Only objects this artifact owns. Versions backed by a chat attachment share that
    // attachment's object, which is removed with the conversation instead.
    const storageKeys = await repository.listOwnedVersionStorageKeys(id);

    // Row first: if S3 cleanup fails we only leak bytes, instead of leaving a row that
    // points at objects that are gone.
    await repository.delete(id);
    await Promise.all(storageKeys.map((key) => discardObject(key)));
  }

  /** Fetched before conversation deletion, while the artifact rows still exist. Deliverable
   *  artifacts are excluded so deleting a chat never removes them. */
  async function listStorageKeysByConversation(conversationId: string) {
    const rows = await repository.listVersionStorageKeysByConversation(conversationId);
    return selectConversationDeletionKeys(rows);
  }

  /** Detaches this conversation's deliverable artifacts so the delete cascade spares them. */
  async function detachDeliverableArtifacts(conversationId: string) {
    await repository.detachDeliverableArtifactsFromConversation(conversationId);
  }

  /** Best-effort; a failed S3 delete must not block the conversation deletion. */
  async function removeStorageObjects(storageKeys: string[]) {
    await Promise.all(storageKeys.map((key) => discardObject(key)));
  }

  return {
    list,
    listWorkspace,
    create,
    findByName,
    findByDeliverable,
    findByDeliverableName,
    update,
    createWithContent,
    addVersion,
    saveTextVersion,
    refineWithAi,
    getRefinement,
    saveRefinement,
    discardRefinement,
    applyRefinement,
    replaceVersionContent,
    getContent,
    getFile,
    getPreview,
    getThumbnailUrl,
    getDownloadUrl,
    listVersions,
    remove,
    listStorageKeysByConversation,
    detachDeliverableArtifacts,
    removeStorageObjects,
  };
}

/** Text artifacts go through the JSON content route; everything else is fetched as bytes. */
function isTextLikeMime(mime: string) {
  return /^text\//i.test(mime) || mime === 'application/json';
}

const EXTENSION_BY_MIME: Record<string, string> = {
  'text/markdown': '.md',
  'text/vnd.mermaid': '.mmd',
  'text/plain': '.txt',
  'application/json': '.json',
  'application/pdf': '.pdf',
};

/** Text artifacts are named like "Nexus architecture"; downloads need a real extension. */
function withExtension(name: string, mimeType: string) {
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name;
  return `${name}${EXTENSION_BY_MIME[mimeType] ?? ''}`;
}

function toBody(content: string) {
  const body = Buffer.from(content, 'utf8');

  ensure(body.length > 0, ValidationError('Artifact content cannot be empty.'));
  ensure(
    body.length <= MAX_ARTIFACT_CONTENT_BYTES,
    ValidationError(
      `Artifact content is too large (max ${MAX_ARTIFACT_CONTENT_BYTES / 1024 / 1024} MB).`,
    ),
  );
  return body;
}

// One key per version, never overwritten, so history stays intact.
function buildStorageKey({
  projectId,
  artifactId,
  versionId,
}: {
  projectId: string;
  artifactId: string;
  versionId: string;
}) {
  return `artifacts/${projectId}/${artifactId}/${versionId}`;
}

async function discardObject(key: string) {
  try {
    await deleteObject(key);
    await deleteThumbnail(key);
    await deletePdfPreview(key);
  } catch (error) {
    // Best-effort: a leftover object costs storage only, and must not mask the real outcome.
    console.warn(`[artifacts] could not delete S3 object ${key}`, error);
  }
}

function toView(row: Artifact): ArtifactType {
  return {
    id: row.id,
    projectId: row.projectId,
    conversationId: row.conversationId,
    deliverableId: row.deliverableId,
    folderId: row.folderId,
    milestoneId: row.milestoneId,
    taskId: row.taskId,
    name: row.name,
    type: row.type,
    status: row.status,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toListView(row: ArtifactListItemRow): ArtifactListItemType {
  return {
    ...toView(row),
    latestVersion: row.latestVersion,
    latestSize: row.latestSize,
    latestMimeType: row.latestMimeType,
    folderName: row.folderName,
    folderSlug: row.folderSlug,
    milestoneTitle: row.milestoneTitle,
    taskTitle: row.taskTitle,
    deliverableName: row.deliverableName,
    deliverableDescription: row.deliverableDescription,
    projectName: row.projectName,
    pendingRefinementId: row.pendingRefinementId,
  };
}

function toRefinementView(row: ArtifactRefinement): ArtifactRefinementType {
  return {
    id: row.id,
    artifactId: row.artifactId,
    baseVersion: row.baseVersion,
    instruction: row.instruction,
    content: row.content,
    mimeType: row.mimeType,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toVersionView(row: ArtifactVersion): ArtifactVersionType {
  return {
    id: row.id,
    artifactId: row.artifactId,
    version: row.version,
    mimeType: row.mimeType,
    size: row.size,
    sources: row.sources,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export type ArtifactServiceType = ReturnType<typeof ArtifactService>;
