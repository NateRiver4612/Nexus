'use client';

import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AttachmentType, ChatAttachmentType } from '@nexus/types';
import { fileSchema } from '@nexus/zod-schemas';

import {
  confirmAttachment,
  createAttachmentUploadUrl,
  deleteAttachment,
  getConversationAttachments,
} from '@/api/attachments';

import { createDetailQueryHook } from './createQuery';
import { attachmentKeys } from './queryKeys';

// Poll quickly right after an upload, then back off while a slow file is still processing.
const DRAFT_POLL_FAST_MS = 500;
const DRAFT_POLL_FAST_COUNT = 10;
const DRAFT_POLL_MS = 2000;

/** A file being attached to the next message, before it is sent. */
export type DraftAttachment = {
  key: string;
  /** Present only for a local upload; restored drafts preview from the server thumbnail. */
  file?: File;
  name: string;
  mimeType: string;
  size: number;
  status: 'uploading' | 'processing' | 'ready' | 'failed';
  attachmentId?: string;
  errorMessage?: string;
};

/** Server draft → composer chip. `uploaded` never got confirmed, so it's treated as failed. */
const toDraftAttachment = (attachment: AttachmentType): DraftAttachment => ({
  key: attachment.id,
  name: attachment.name,
  mimeType: attachment.mimeType,
  size: attachment.size,
  status:
    attachment.status === 'ready'
      ? 'ready'
      : attachment.status === 'processing'
        ? 'processing'
        : 'failed',
  attachmentId: attachment.id,
  errorMessage:
    attachment.status === 'failed'
      ? (attachment.errorMessage ?? 'Could not read the file.')
      : attachment.status === 'uploaded'
        ? 'Upload did not finish. Remove it and try again.'
        : undefined,
});

export const useGetConversationAttachments = createDetailQueryHook(
  getConversationAttachments,
  (conversationId) => attachmentKeys.drafts(conversationId),
);

/**
 * Uploads one file to chat: request a presigned URL, PUT the file straight to S3, then confirm so
 * the server queues extraction. Only metadata crosses our API — the bytes never touch the API.
 * `onCreated` fires as soon as the server row exists, so the caller can clean up even if a later
 * step fails. Returns the confirmed attachment (status `processing`, `ready`, or `failed`).
 */
export function useUploadAttachment(conversationId: string) {
  return useCallback(
    async (file: File, onCreated?: (attachmentId: string) => void): Promise<AttachmentType> => {
      const { attachmentId, url } = await createAttachmentUploadUrl(conversationId, {
        name: file.name,
        mimeType: file.type,
        size: file.size,
      });

      onCreated?.(attachmentId);

      try {
        const response = await fetch(url, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type },
        });
        if (!response.ok) throw new Error(`Upload failed (${response.status})`);

        return await confirmAttachment(conversationId, attachmentId);
      } catch (error) {
        // Upload/confirm never landed as a usable draft; drop the row (and any object) now
        // instead of leaving it for the 24h TTL cleanup.
        await deleteAttachment(conversationId, attachmentId).catch(() => undefined);
        throw error;
      }
    },
    [conversationId],
  );
}

/**
 * Composer draft attachments for one conversation: restores unsent drafts from the server,
 * uploads new files, polls while the server is still processing, and removes drafts server-side.
 * Mount `ChatPanel` with `key={conversationId}` so local state never leaks between threads.
 */
export function useChatAttachments(conversationId: string) {
  const queryClient = useQueryClient();
  const uploadAttachment = useUploadAttachment(conversationId);
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);

  const draftsQuery = useGetConversationAttachments({
    variables: conversationId,
    options: {
      refetchInterval: (query) => {
        if (!query.state.data?.some((attachment) => attachment.status === 'processing')) {
          return false;
        }
        return query.state.dataUpdateCount < DRAFT_POLL_FAST_COUNT
          ? DRAFT_POLL_FAST_MS
          : DRAFT_POLL_MS;
      },
    },
  });
  const drafts = draftsQuery.data;

  const updateAttachment = (key: string, patch: Partial<DraftAttachment>) =>
    setAttachments((current) =>
      current.map((attachment) =>
        attachment.key === key ? { ...attachment, ...patch } : attachment,
      ),
    );

  // Restore unsent drafts from the server and keep processing chips updating as polling runs.
  useEffect(() => {
    if (!drafts) return;

    setAttachments((current) => {
      const serverById = new Map(drafts.map((attachment) => [attachment.id, attachment]));
      let changed = false;

      const merged = current.map((attachment) => {
        // A local upload still in flight: the server may only have its pre-confirm row.
        if (attachment.status === 'uploading' || !attachment.attachmentId) return attachment;

        const server = serverById.get(attachment.attachmentId);
        if (!server) return attachment;

        const next = toDraftAttachment(server);
        if (next.status === attachment.status && next.errorMessage === attachment.errorMessage) {
          return attachment;
        }
        changed = true;
        return { ...attachment, status: next.status, errorMessage: next.errorMessage };
      });

      const knownIds = new Set(
        merged.map((attachment) => attachment.attachmentId).filter(Boolean),
      );
      const incoming = drafts
        .filter((attachment) => !knownIds.has(attachment.id))
        .map(toDraftAttachment);

      if (!changed && incoming.length === 0) return current;
      return [...incoming, ...merged];
    });
  }, [drafts]);

  const removeAttachment = (attachment: DraftAttachment) => {
    setAttachments((current) => current.filter((entry) => entry.key !== attachment.key));

    // A ready/failed upload already has a server row (and maybe an S3 object); clean it up.
    if (attachment.attachmentId) {
      void deleteAttachment(conversationId, attachment.attachmentId)
        .catch(() => undefined)
        .finally(() => {
          void queryClient.invalidateQueries({
            queryKey: attachmentKeys.drafts(conversationId),
          });
        });
    }
  };

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    const entries: DraftAttachment[] = incoming.map((file) => {
      const base = {
        key: crypto.randomUUID(),
        file,
        name: file.name,
        mimeType: file.type,
        size: file.size,
      };

      const parsed = fileSchema.safeParse(file);
      if (!parsed.success) {
        return {
          ...base,
          status: 'failed',
          errorMessage: parsed.error.issues[0]?.message ?? 'Unsupported file.',
        };
      }
      return { ...base, status: 'uploading' };
    });

    setAttachments((current) => [...current, ...entries]);

    // Valid files upload immediately; the chip flips to processing/ready/failed as we learn more.
    for (const entry of entries) {
      if (entry.status !== 'uploading' || !entry.file) continue;

      const refreshDrafts = () =>
        queryClient.invalidateQueries({ queryKey: attachmentKeys.drafts(conversationId) });

      uploadAttachment(entry.file, (attachmentId) => updateAttachment(entry.key, { attachmentId }))
        .then((result) => {
          if (result.status === 'ready') {
            updateAttachment(entry.key, { status: 'ready', attachmentId: result.id });
          } else if (result.status === 'processing') {
            updateAttachment(entry.key, { status: 'processing', attachmentId: result.id });
          } else {
            updateAttachment(entry.key, {
              status: 'failed',
              attachmentId: result.id,
              errorMessage: result.errorMessage ?? 'Could not read the file.',
            });
          }
          void refreshDrafts();
        })
        .catch((uploadError) => {
          updateAttachment(entry.key, {
            status: 'failed',
            errorMessage: uploadError instanceof Error ? uploadError.message : 'Upload failed.',
          });
          void refreshDrafts();
        });
    }
  };

  const clear = () => setAttachments([]);

  const isUploading = attachments.some(
    (attachment) => attachment.status === 'uploading' || attachment.status === 'processing',
  );

  const readyAttachments: ChatAttachmentType[] = attachments
    .filter(
      (attachment): attachment is DraftAttachment & { attachmentId: string } =>
        attachment.status === 'ready' && attachment.attachmentId !== undefined,
    )
    .map((attachment) => ({
      id: attachment.attachmentId,
      name: attachment.name,
      mimeType: attachment.mimeType,
      size: attachment.size,
    }));

  return { attachments, isUploading, readyAttachments, addFiles, removeAttachment, clear };
}
