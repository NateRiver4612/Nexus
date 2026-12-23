'use client';

import type { DraftAttachment } from '@/hooks/useChatAttachments';

import { ChatAttachmentCardSkeleton, ChatAttachmentChip } from './ChatAttachmentChip';

type ChatDraftAttachmentsProps = {
  conversationId: string;
  attachments: DraftAttachment[];
  /** Opens the detail dialog for a ready draft. */
  onOpen: (attachment: DraftAttachment) => void;
  onRemove: (attachment: DraftAttachment) => void;
};

/** Unsent files in the composer, shown as upload/processing/ready/failed chips. */
export const ChatDraftAttachments = ({
  conversationId,
  attachments,
  onOpen,
  onRemove,
}: ChatDraftAttachmentsProps) => {
  if (attachments.length === 0) return null;

  return (
    <div className="mb-2 flex flex-wrap gap-2">
      {attachments.map((attachment) => {
        if (attachment.status === 'uploading') {
          return <ChatAttachmentCardSkeleton key={attachment.key} />;
        }

        const attachmentId = attachment.attachmentId;
        const canPreview = attachment.status === 'ready' && attachmentId !== undefined;

        return (
          <ChatAttachmentChip
            key={attachment.key}
            conversationId={conversationId}
            attachmentId={attachmentId}
            file={attachment.file}
            name={attachment.name}
            mimeType={attachment.mimeType}
            size={attachment.size}
            status={attachment.status === 'processing' ? 'uploading' : attachment.status}
            errorMessage={attachment.errorMessage}
            onOpen={canPreview ? () => onOpen(attachment) : undefined}
            onRemove={() => onRemove(attachment)}
          />
        );
      })}
    </div>
  );
};
