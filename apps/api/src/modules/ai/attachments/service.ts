import { randomUUID } from 'node:crypto';

import { UnrecoverableError } from 'bullmq';
import type { ConversationAttachment, Db } from '@nexus/db';
import type { AttachmentType } from '@nexus/types';
import { MAX_FILE_SIZE } from '@nexus/zod-schemas/constants';

import {
  ConflictError,
  ensure,
  ensureExists,
  NotFoundError,
  ValidationError,
} from '../../../errors';
import { getObject, getObjectSize, presignGetUrl, presignPutUrl } from '../../../storage';
import { discardObject, discardUnreferencedObjects, reuseSharedBytes } from '../../../storage-keys';
import { getPdfPreview, isPdfPreviewMime } from '../../../documents/preview';
import {
  ensureThumbnail,
  getThumbnailUrl as presignThumbnailUrl,
  isThumbnailableMime,
  type ThumbnailResult,
} from '../../../thumbnails';
import { enqueueThumbnail } from '../../../thumbnails/queue';
import { extractAudioFromBuffer, extractFromBuffer } from '../../knowledge/extract';
import { sanitizeExtractedText } from '../../knowledge/helpers';
import { ConversationService } from '../conversations/service';
import { enqueueAttachmentProcess } from './queue';
import { AttachmentRepository } from './repository';

/** Expected non-failure exits of `processAttachment`; genuine failures still throw. */
export type AttachmentProcessOutcome =
  | { status: 'ready' }
  | {
      status: 'skipped';
      reason: 'attachment_missing' | 'conversation_unavailable' | 'deleted_during_processing';
    };

type SkipReason = Extract<AttachmentProcessOutcome, { status: 'skipped' }>['reason'];

/**
 * Ends a run with its outcome, optionally dropping unreferenced objects it wrote.
 * Example: deleted mid-run → status 'skipped', reason 'deleted_during_processing'
 * → cleans [originalKey, canonicalKey], returns { status: 'skipped', reason }.
 */
async function endProcessing({
  db,
  keys = [],
  ...outcome
}: { db: Db; keys?: string[] } & (
  | { status: 'ready' }
  | { status: 'skipped'; reason: SkipReason }
)): Promise<AttachmentProcessOutcome> {
  if (keys.length > 0) await discardUnreferencedObjects({ db, keys });
  return outcome.status === 'ready'
    ? { status: 'ready' }
    : { status: 'skipped', reason: outcome.reason };
}

function toView(row: ConversationAttachment): AttachmentType {
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mimeType,
    size: row.size,
    status: row.status,
    errorMessage: row.errorMessage ?? null,
  };
}

export function AttachmentService(db: Db) {
  const repository = AttachmentRepository(db);
  const conversations = ConversationService(db);

  /**
   * The attachment must belong to a conversation the user owns and can access. Missing or
   * foreign rows and inaccessible projects all 404, matching `ConversationService.requireOwned`.
   */
  async function requireOwned({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }) {
    const conversation = await conversations.get({ id: conversationId, userId });

    const attachment = ensureExists(
      await repository.getById(attachmentId),
      NotFoundError('Attachment not found.'),
    );
    ensure(attachment.conversationId === conversationId, NotFoundError('Attachment not found.'));
    ensure(attachment.userId === userId, NotFoundError('Attachment not found.'));

    return { attachment, projectId: conversation.projectId };
  }

  async function createUploadUrl({
    conversationId,
    userId,
    name,
    mimeType,
    size,
  }: {
    conversationId: string;
    userId: string;
    name: string;
    mimeType: string;
    size: number;
  }): Promise<{ attachmentId: string; url: string }> {
    const conversation = await conversations.get({ id: conversationId, userId });

    // Server-generated, conversation-scoped key: chat attachments live in their own namespace
    // (not the project knowledge one) so access stays tied to the conversation that owns them.
    const storageKey = `chat/${conversation.projectId}/${conversationId}/${randomUUID()}`;
    const { url } = await presignPutUrl(storageKey, mimeType);

    const [row] = await repository.insert({
      conversationId,
      userId,
      name,
      mimeType,
      size,
      storageKey,
      status: 'uploaded',
    });

    return {
      attachmentId: ensureExists(row, NotFoundError('Attachment not found.')).id,
      url,
    };
  }

  /**
   * Verifies the uploaded object and queues extraction. Runs right after the browser's presigned
   * PUT; the worker keeps going if the user navigates away, and the client polls `status`.
   */
  async function confirm({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }): Promise<AttachmentType> {
    const { attachment } = await requireOwned({ conversationId, attachmentId, userId });

    await repository.update(attachmentId, { status: 'processing', errorMessage: null });

    try {
      const realSize = await getObjectSize(attachment.storageKey);
      if (realSize === null) throw new Error('The uploaded file could not be found.');
      if (realSize > MAX_FILE_SIZE) {
        // Presigned PUT does not enforce the declared size, so an oversize object is dropped.
        await discardObject(attachment.storageKey);
        throw new Error('File exceeds the 25 MB limit.');
      }

      await enqueueAttachmentProcess({ attachmentId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not read the file.';
      await repository.update(attachmentId, { status: 'failed', errorMessage: message });
    }

    return toView(
      ensureExists(await repository.getById(attachmentId), NotFoundError('Attachment not found.')),
    );
  }

  /**
   * Worker half of confirm: dedupes bytes, generates a thumbnail, extracts text, and marks the row
   * ready/failed. Re-checks the row around storage work so a draft deleted mid-run (conversation
   * delete or TTL cleanup) can't be resurrected or leave unreferenced bytes behind.
   *
   * Return = intentional completion: `ready`, or `skipped` when the draft/conversation is gone
   * (e.g. deleted mid-run → finish quietly, no retry). Throw = real failure: BullMQ retries it
   * (e.g. transient S3/network error), except `UnrecoverableError` which fails immediately.
   */
  async function processAttachment({
    attachmentId,
    isFinalAttempt = true,
  }: {
    attachmentId: string;
    isFinalAttempt?: boolean;
  }): Promise<AttachmentProcessOutcome> {
    const attachment = await repository.getById(attachmentId);
    // Draft is gone — returning completes the job without retry or failure noise.
    if (!attachment) return endProcessing({ db, status: 'skipped', reason: 'attachment_missing' });

    let projectId: string;
    try {
      projectId = (
        await conversations.get({
          id: attachment.conversationId,
          userId: attachment.userId,
        })
      ).projectId;
    } catch (error) {
      if (error instanceof NotFoundError) {
        return endProcessing({ db, status: 'skipped', reason: 'conversation_unavailable' });
      }
      throw error;
    }

    let storageKey = attachment.storageKey;

    try {
      // Identical bytes in this project resolve to one object, so the knowledge source created on
      // send (and any later re-upload) can share this file instead of storing another copy.
      const reused = await reuseSharedBytes({
        db,
        projectId,
        storageKey,
        mimeType: attachment.mimeType,
        persistKey: (key) => repository.update(attachmentId, { storageKey: key }),
      });
      storageKey = reused.storageKey;
      const { body } = reused;

      if (!(await repository.getById(attachmentId))) {
        return endProcessing({
          db,
          status: 'skipped',
          reason: 'deleted_during_processing',
          keys: [attachment.storageKey, storageKey],
        });
      }

      // Images are cheap to render from the bytes we already hold; Office/CSV go to the queue
      // so a LibreOffice conversion never blocks this job.
      if (isThumbnailableMime(attachment.mimeType)) {
        const work = attachment.mimeType.startsWith('image/')
          ? ensureThumbnail({
              storageKey,
              mimeType: attachment.mimeType,
              name: attachment.name,
              body,
            })
          : enqueueThumbnail({
              storageKey,
              mimeType: attachment.mimeType,
              name: attachment.name,
            });
        await work.catch((error) => {
          console.warn(`[attachments] could not create thumbnail for ${attachmentId}`, error);
        });
      }

      const isAudio = attachment.mimeType.startsWith('audio/');
      const rawText = isAudio
        ? await extractAudioFromBuffer({
            body,
            name: attachment.name,
            mimeType: attachment.mimeType,
          })
        : await extractFromBuffer({ body, mime: attachment.mimeType });
      const text = sanitizeExtractedText(rawText);

      if (!text.trim()) {
        // Empty extraction is deterministic — retrying the same bytes won't find text.
        throw new UnrecoverableError(
          isAudio ? 'No speech was detected in the audio.' : 'No text could be extracted.',
        );
      }

      const updated = await repository.update(attachmentId, {
        status: 'ready',
        extractedText: text,
        errorMessage: null,
      });
      if (!updated) {
        return endProcessing({
          db,
          status: 'skipped',
          reason: 'deleted_during_processing',
          keys: [attachment.storageKey, storageKey],
        });
      }

      return endProcessing({ db, status: 'ready' });
    } catch (error) {
      // Deletion wins: clean up anything this run wrote once the row is gone, without failing
      // the job. Shared content-addressed bytes survive via the reference check.
      if (!(await repository.getById(attachmentId))) {
        return endProcessing({
          db,
          status: 'skipped',
          reason: 'deleted_during_processing',
          keys: [attachment.storageKey, storageKey],
        });
      }

      const message = error instanceof Error ? error.message : 'Could not read the file.';
      // Deterministic failures (e.g. provider 4xx, no text) won't improve on retry, so BullMQ
      // stops immediately — mark them failed on this attempt, not only on the last one.
      if (isFinalAttempt || error instanceof UnrecoverableError) {
        await repository.update(attachmentId, { status: 'failed', errorMessage: message });
      }
      // Mark failed before throwing: a return would complete the job silently, while a throw
      // lets BullMQ record the failure and retry (or stop now for UnrecoverableError).
      throw error;
    }
  }

  async function remove({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }) {
    const { attachment } = await requireOwned({ conversationId, attachmentId, userId });

    // Once attached to a message it's part of the thread; only the conversation delete cascades it.
    ensure(
      attachment.messageId === null,
      ConflictError('This attachment is already part of a message.'),
    );

    await repository.delete(attachmentId);

    // The upload may share a content-addressed object with another attachment or a knowledge
    // source; only remove the bytes once nothing else references them.
    await discardUnreferencedObjects({ db, keys: [attachment.storageKey] });
  }

  /** Unsent attachments for the composer, so returning to the conversation restores them. */
  async function listDrafts({
    conversationId,
    userId,
  }: {
    conversationId: string;
    userId: string;
  }): Promise<AttachmentType[]> {
    await conversations.get({ id: conversationId, userId });

    const rows = await repository.listDraftsByConversation({ conversationId, userId });
    return rows.map(toView);
  }

  async function getDownloadUrl({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }) {
    const { attachment } = await requireOwned({ conversationId, attachmentId, userId });

    return presignGetUrl({ key: attachment.storageKey, filename: attachment.name });
  }

  /**
   * Raw bytes for an in-app preview. Kept separate from `getDownloadUrl`: previews fetch through
   * the authenticated API (no S3 CORS), while downloads use a presigned URL.
   */
  async function getFile({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }) {
    const { attachment } = await requireOwned({ conversationId, attachmentId, userId });
    const object = await getObject(attachment.storageKey);

    return { body: object.body, mimeType: attachment.mimeType, name: attachment.name };
  }

  /** PDF preview for a Word attachment, converted with LibreOffice and cached by storage key. */
  async function getPreview({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }) {
    const { attachment } = await requireOwned({ conversationId, attachmentId, userId });
    ensure(
      isPdfPreviewMime(attachment.mimeType),
      ValidationError('This attachment cannot be previewed as a PDF.'),
    );

    const body = await getPdfPreview({
      storageKey: attachment.storageKey,
      mimeType: attachment.mimeType,
      name: attachment.name,
    });
    return { body, name: attachment.name };
  }

  /** Presigned thumbnail URL, or null while none has been generated (client falls back to an icon). */
  async function getThumbnailUrl({
    conversationId,
    attachmentId,
    userId,
  }: {
    conversationId: string;
    attachmentId: string;
    userId: string;
  }): Promise<ThumbnailResult> {
    const { attachment } = await requireOwned({ conversationId, attachmentId, userId });
    if (!isThumbnailableMime(attachment.mimeType)) {
      return { url: null, status: 'unavailable' };
    }

    return presignThumbnailUrl(attachment.storageKey);
  }

  /**
   * Loads the attachments for a send and rejects anything that isn't ready, isn't in this
   * conversation/user's scope, or is already attached to a message. Returns the full rows so
   * the caller can build the inline context from `extractedText`.
   */
  async function listReadyForSend({
    conversationId,
    userId,
    attachmentIds,
  }: {
    conversationId: string;
    userId: string;
    attachmentIds: string[];
  }): Promise<ConversationAttachment[]> {
    await conversations.get({ id: conversationId, userId });

    if (attachmentIds.length === 0) return [];

    const rows = await repository.listByIds(attachmentIds);
    ensure(rows.length === attachmentIds.length, NotFoundError('Attachment not found.'));

    for (const row of rows) {
      ensure(
        row.conversationId === conversationId && row.userId === userId,
        NotFoundError('Attachment not found.'),
      );
      ensure(row.status === 'ready', ValidationError(`"${row.name}" is not ready yet.`));
      ensure(
        row.messageId === null,
        ConflictError(`"${row.name}" is already attached to a message.`),
      );
    }

    return rows;
  }

  /** Character counts of already-sent attachments, used to stub them in later turns. */
  async function getCharCounts({
    conversationId,
    userId,
    ids,
  }: {
    conversationId: string;
    userId: string;
    ids: string[];
  }): Promise<Map<string, number>> {
    await conversations.get({ id: conversationId, userId });

    if (ids.length === 0) return new Map();

    const rows = await repository.listByIds(ids);
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.conversationId === conversationId) {
        counts.set(row.id, row.extractedText?.length ?? 0);
      }
    }
    return counts;
  }

  /** Chat lookup by filename, scoped to the conversation the caller already verified. */
  async function findByName({ conversationId, name }: { conversationId: string; name: string }) {
    return repository.findByConversationAndName({ conversationId, name });
  }

  /** Fetched before conversation deletion, while the attachment rows still exist. */
  async function listStorageKeysByConversation(conversationId: string) {
    return repository.listStorageKeysByConversation(conversationId);
  }

  return {
    createUploadUrl,
    confirm,
    processAttachment,
    remove,
    listDrafts,
    getDownloadUrl,
    getFile,
    getPreview,
    getThumbnailUrl,
    listReadyForSend,
    getCharCounts,
    findByName,
    listStorageKeysByConversation,
  };
}

export type AttachmentServiceType = ReturnType<typeof AttachmentService>;
