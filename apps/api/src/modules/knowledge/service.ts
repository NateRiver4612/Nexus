import { randomUUID } from 'node:crypto';

import { UnrecoverableError } from 'bullmq';

import { getObject, presignGetUrl, presignPutUrl } from '../../storage';
import {
  discardUnreferencedObjects,
  reuseSharedBytes,
  withStorageKeyLock,
} from '../../storage-keys';
import { ensure, ensureExists, NotFoundError, ValidationError } from '../../errors';
import { deletePdfPreview, getPdfPreview, isPdfPreviewMime } from '../../documents/preview';
import { env } from '../../env';
import { getOpenAIProvider } from '../ai/providers';
import { chunkText } from './chunk';
import { extractAudioFromBuffer, extractFromBuffer, extractSourceText } from './extract';
import { extractFromYoutube } from './youtube';
import { KnowledgeRepository, type SourceRow } from './repository';
import type { Db } from '@nexus/db';
import type {
  CreateKnowledgeSourceItemType,
  CreateUploadUrlInputType,
  CreateUploadUrlResponseType,
  KnowledgeSourceType,
} from '@nexus/types';
import { mapInputToRow, publishStatus, sanitizeExtractedText, toSourceView } from './helpers';
import { enqueueKnowledge, KNOWLEDGE_QUEUE_PROCESS } from './queues';
import {
  getThumbnailUrl as presignThumbnailUrl,
  isThumbnailableMime,
  type ThumbnailResult,
} from '../../thumbnails';
import { enqueueThumbnail } from '../../thumbnails/queue';

type CreateSourceInput = {
  projectId: string;
  userId: string;
  inputs: CreateKnowledgeSourceItemType[];
};

/** A ready chat attachment being registered as a project knowledge source. */
type AttachmentSourceInput = {
  name: string;
  mimeType: string;
  size: number;
  storageKey: string;
  extractedText: string | null;
};

export function KnowledgeService(db: Db) {
  const repository = KnowledgeRepository(db);

  /** Enqueues freshly inserted sources and returns their API views. */
  async function enqueueForIngestion(rows: SourceRow[]): Promise<KnowledgeSourceType[]> {
    const created: KnowledgeSourceType[] = [];

    for (const row of rows) {
      await enqueueKnowledge({
        name: KNOWLEDGE_QUEUE_PROCESS,
        jobId: `ingest-${row.id}`,
        data: {
          sourceId: row.id,
        },
        options: {
          attempts: 3,
          // Space the attempts out so transient extraction/embedding failures can clear.
          backoff: { type: 'exponential', delay: 2000 },
        },
      });
      created.push(toSourceView(row));
    }

    return created;
  }

  async function createSources(input: CreateSourceInput): Promise<KnowledgeSourceType[]> {
    const created: KnowledgeSourceType[] = [];

    for (const item of input.inputs) {
      // A retried submission can reuse the uploaded key, so drop any cached PDF preview from a
      // previous processing run before the bytes are ingested again.
      if ((item.sourceType === 'file' || item.sourceType === 'audio') && item.storageKey) {
        await deletePdfPreview(item.storageKey);
      }

      const sourceRow = await mapInputToRow(item, input.projectId, input.userId);
      const rows = await repository.insertSource(sourceRow);

      created.push(...(await enqueueForIngestion(rows)));
    }

    return created;
  }

  /**
   * Registers chat uploads as project knowledge. The attachment's S3 object is shared, not
   * copied, and its extracted text is seeded so ingestion doesn't read (or re-transcribe) the
   * file a second time. The chat attachment itself stays conversation-scoped.
   */
  async function createSourcesFromAttachments({
    projectId,
    userId,
    attachments,
  }: {
    projectId: string;
    userId: string;
    attachments: AttachmentSourceInput[];
  }): Promise<KnowledgeSourceType[]> {
    const created: KnowledgeSourceType[] = [];

    for (const attachment of attachments) {
      // This row points at an already-content-addressed key, so serialize the insert with any
      // concurrent delete of the same bytes. Uploads must not be dropped, so run without the lock
      // if it can't be acquired.
      const { value: rows } = await withStorageKeyLock(
        attachment.storageKey,
        () =>
          repository.insertSource({
            projectId,
            sourceType: attachment.mimeType.startsWith('audio/') ? 'audio' : 'file',
            name: attachment.name,
            mimeType: attachment.mimeType,
            sizeBytes: attachment.size,
            storageKey: attachment.storageKey,
            content: attachment.extractedText,
            status: 'pending',
            createdBy: userId,
          }),
        { requireLock: false },
      );

      created.push(...(await enqueueForIngestion(rows ?? [])));
    }

    return created;
  }

  async function listSources(projectId: string): Promise<KnowledgeSourceType[]> {
    const rows = await repository.listSources(projectId);
    return rows.map(toSourceView);
  }

  async function deleteSource(projectId: string, sourceId: string) {
    const deleted = await repository.deleteSource(sourceId, projectId);
    if (!deleted) return null;

    // The bytes can be shared with a chat attachment or another source, so remove the object
    // inline, and only once nothing else still points at it.
    if (deleted.storageKey) {
      await discardUnreferencedObjects({ db, keys: [deleted.storageKey] });
    }

    return toSourceView(deleted);
  }

  async function deleteSources(
    projectId: string,
    sourceIds: string[],
  ): Promise<KnowledgeSourceType[]> {
    const deleted = await repository.deleteSources({ projectId, sourceIds });

    // File sources still have an object in storage, but its bytes may be shared (content-addressed
    // uploads, or another source in this batch). Remove each object only once nothing references it.
    const storageKeys = deleted
      .map((row) => row.storageKey)
      .filter((key): key is string => key !== null);
    await discardUnreferencedObjects({ db, keys: storageKeys });

    return deleted.map(toSourceView);
  }

  async function getUploadUrl({
    projectId,
    ...input
  }: CreateUploadUrlInputType & { projectId: string }): Promise<CreateUploadUrlResponseType> {
    // Namespace by project and a random id: filename-only keys let two uploads of the same
    // name collide and overwrite each other's bytes.
    const key = `knowledge/${projectId}/${randomUUID()}`;
    const { url, bucket } = await presignPutUrl(key, input.mimeType);
    return { url, key, bucket };
  }

  /** Presigned thumbnail URL, or null while none has been generated (client falls back to an icon). */
  async function getThumbnailUrl({
    projectId,
    sourceId,
  }: {
    projectId: string;
    sourceId: string;
  }): Promise<ThumbnailResult> {
    const source = ensureExists(
      await repository.getSourceById(sourceId),
      NotFoundError('Knowledge source not found.'),
    );
    ensure(source.projectId === projectId, NotFoundError('Knowledge source not found.'));

    // URL sources render a favicon client-side; copied text/audio have no stored thumbnail.
    if (!source.storageKey || !isThumbnailableMime(source.mimeType)) {
      return { url: null, status: 'unavailable' };
    }

    return presignThumbnailUrl(source.storageKey);
  }

  async function getDownloadUrl({ projectId, sourceId }: { projectId: string; sourceId: string }) {
    const source = ensureExists(
      await repository.getSourceById(sourceId),
      NotFoundError('Knowledge source not found.'),
    );
    ensure(source.projectId === projectId, NotFoundError('Knowledge source not found.'));

    const storageKey = ensureExists(
      source.storageKey,
      NotFoundError('This source has no stored file.'),
    );

    return presignGetUrl({ key: storageKey, filename: source.name });
  }

  /**
   * Raw bytes for an in-app preview, mirroring the chat attachment file route. Previews fetch
   * through the authenticated API instead of a presigned URL, so they don't depend on S3 CORS
   * or URL expiry.
   */
  async function getFile({ projectId, sourceId }: { projectId: string; sourceId: string }) {
    const source = ensureExists(
      await repository.getSourceById(sourceId),
      NotFoundError('Knowledge source not found.'),
    );
    ensure(source.projectId === projectId, NotFoundError('Knowledge source not found.'));

    const storageKey = ensureExists(
      source.storageKey,
      NotFoundError('This source has no stored file.'),
    );

    const object = await getObject(storageKey);
    return {
      body: object.body,
      mimeType: source.mimeType ?? object.contentType,
      name: source.name,
    };
  }

  /** PDF preview for a Word document, converted with LibreOffice and cached by storage key. */
  async function getPreview({ projectId, sourceId }: { projectId: string; sourceId: string }) {
    const source = ensureExists(
      await repository.getSourceById(sourceId),
      NotFoundError('Knowledge source not found.'),
    );
    ensure(source.projectId === projectId, NotFoundError('Knowledge source not found.'));

    const storageKey = ensureExists(
      source.storageKey,
      NotFoundError('This source has no stored file.'),
    );
    ensure(
      isPdfPreviewMime(source.mimeType),
      ValidationError('This source cannot be previewed as a PDF.'),
    );

    const body = await getPdfPreview({
      storageKey,
      mimeType: source.mimeType ?? '',
      name: source.name,
    });
    return { body, name: source.name };
  }

  /**
   * Ingests one knowledge source end-to-end: mark it `processing`, extract text by
   * source type (YouTube transcript vs. file/url/copied text), sanitize, chunk, embed
   * when an OpenAI key is configured, then replace its chunks and mark it `ready` in a
   * single transaction so a partial run never leaves stale/mixed chunks behind.
   *
   * Failures rethrow so BullMQ can retry. The source is only marked `failed` on the
   * final attempt (`isFinalAttempt`) — marking it on every attempt made the UI flap
   * `failed` -> `processing` between retries.
   */
  async function processSource({
    sourceId,
    isFinalAttempt = true,
  }: {
    sourceId: string;
    /** False while BullMQ still has retries left, so the source keeps showing `processing`. */
    isFinalAttempt?: boolean;
  }) {
    const source = await repository.getSourceById(sourceId);
    if (!source) throw new Error('source not found');

    await repository.updateSource(sourceId, { status: 'processing', errorMessage: null });
    // Publish path: `publishStatus` writes to Redis channel `knowledge:${projectId}`, which
    // the SSE route `GET /:projectId/sources/events` (routes/index.ts) subscribes to and
    // forwards to the client as `event: source` — that's how ingestion progress reaches the UI.
    await publishStatus(source.projectId, sourceId, 'processing');

    try {
      // Direct uploads land under a random key. Hash the bytes while we have them and move the
      // object to the project's content-addressed key, so identical files share one object.
      // Chat-promoted sources already carry a `files/...` key, so this only touches real uploads.
      let stored: { body: Buffer; contentType: string } | null = null;
      const originalKey = source.storageKey;
      if (
        originalKey &&
        (source.sourceType === 'file' || source.sourceType === 'audio') &&
        !originalKey.startsWith(`files/${source.projectId}/`)
      ) {
        const { body, contentType, storageKey } = await reuseSharedBytes({
          db,
          projectId: source.projectId,
          storageKey: originalKey,
          mimeType: source.mimeType,
          persistKey: (key) => repository.updateSource(sourceId, { storageKey: key }),
        });
        stored = { body, contentType };
        source.storageKey = storageKey;
      }

      // Best-effort: a thumbnail is a nice-to-have and must never fail ingestion. Enqueued after
      // any relocation so it works from the final storage key.
      if (source.storageKey && isThumbnailableMime(source.mimeType)) {
        await enqueueThumbnail({
          storageKey: source.storageKey,
          mimeType: source.mimeType ?? '',
          name: source.name,
        }).catch((error) => {
          console.warn(`[knowledge] could not enqueue thumbnail for ${source.id}`, error);
        });
      }

      // YouTube: fetch transcript + title together; the title becomes the
      // source name once ingestion succeeds.
      const youtube =
        source.sourceType === 'youtube' ? await extractFromYoutube(source.sourceRef) : null;

      // A chat upload already extracted its text before becoming a source, so reuse it instead
      // of reading (and, for audio, transcribing) the bytes a second time.
      const seededText =
        (source.sourceType === 'file' || source.sourceType === 'audio') && source.content?.trim()
          ? source.content
          : null;

      // Reuse the bytes fetched for relocation instead of reading the object a second time.
      let rawText: string;
      if (seededText) {
        rawText = seededText;
      } else if (youtube) {
        rawText = youtube.content;
      } else if (stored) {
        rawText =
          source.sourceType === 'audio'
            ? await extractAudioFromBuffer({
                body: stored.body,
                name: source.name,
                mimeType: source.mimeType ?? stored.contentType,
              })
            : await extractFromBuffer({
                body: stored.body,
                mime: source.mimeType ?? stored.contentType,
              });
      } else {
        rawText = await extractSourceText(source);
      }
      const updatedName = youtube && youtube.title !== 'Untitled' ? youtube.title : undefined;

      const text = sanitizeExtractedText(rawText);
      const chunks = chunkText(text);
      if (chunks.length === 0) throw new UnrecoverableError('no text could be extracted');

      const canEmbed = Boolean(env.OPENAI_API_KEY);
      let vectors: number[][] = [];
      if (canEmbed) {
        // The provider classifies 400/401/403/404 as unrecoverable; 429/5xx/network retry.
        vectors = await getOpenAIProvider().embed(chunks);
      }

      const rows = chunks.map((content, index) => ({
        knowledgeSourceId: source.id,
        projectId: source.projectId,
        content,
        chunkIndex: index,
        metadata: {},
        embedding: canEmbed ? vectors[index] : null,
      }));

      await db.transaction(async (tx) => {
        const txRepository = KnowledgeRepository(tx);
        // Lock the source first so concurrent replacements run one after another. Without
        // this, two READ COMMITTED deletes can both miss the other's uncommitted chunks and
        // both insert, duplicating every chunk_index for the source.
        await txRepository.lockSourceForUpdate(sourceId);
        await txRepository.deleteChunksForSource(sourceId);

        if (rows.length > 0) {
          await txRepository.insertChunks(rows);
        }

        await txRepository.updateSource(sourceId, {
          status: 'ready',
          errorMessage: null,
          ...(updatedName ? { name: updatedName } : {}),
          // Persist the extracted text so the source preview can render it
          // without reconstructing (and re-overlapping) chunks.
          content: text,
        });
      });

      // Emit the terminal success status so the SSE stream can swap the row to `ready`.
      await publishStatus(source.projectId, sourceId, 'ready');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';

      // Unrecoverable errors (bad URL, missing file, unavailable source, invalid embedding
      // request, …) never succeed on retry — mark the source failed now and don't replay it.
      const permanent = error instanceof UnrecoverableError;

      if (permanent || isFinalAttempt) {
        await repository.updateSource(sourceId, { status: 'failed', errorMessage: message });
        // Emit the terminal failure (with message) so the UI can show the error.
        await publishStatus(source.projectId, sourceId, 'failed', message);
      }

      // Rethrow so BullMQ retries transient failures; permanent ones fail the job immediately.
      throw error;
    }
  }

  /**
   * Records a terminal job failure that happened outside `processSource`'s try/catch (crash,
   * stalled-limit deferred failure). Only transitions `processing`, so an attempt that already
   * finished wins.
   */
  async function markSourceFailed({
    sourceId,
    errorMessage,
  }: {
    sourceId: string;
    errorMessage: string;
  }) {
    await repository.failSourceIfProcessing(sourceId, errorMessage);
  }

  return {
    createSources,
    createSourcesFromAttachments,
    listSources,
    getUploadUrl,
    getDownloadUrl,
    getFile,
    getPreview,
    getThumbnailUrl,
    processSource,
    markSourceFailed,
    deleteSource,
    deleteSources,
  };
}

export type KnowledgeServiceType = ReturnType<typeof KnowledgeService>;
