'use client';

import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import type {
  ArtifactRefType,
  ChatAttachmentType,
  DeliverableType,
} from '@nexus/types';
import { Paperclip, Send, Square } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useChatAttachments } from '@/hooks/useChatAttachments';
import { useGetMessages, useSendMessage } from '@/hooks/useAi';
import { cn } from '@/lib/utils';
import { ChatMessage, artifactsOf, attachmentsOf, citationsOf, questionsOf } from './ChatMessage';
import { ChatAttachmentDialog, type ChatAttachmentTarget } from './ChatAttachmentDialog';
import { ChatDraftAttachments } from './ChatDraftAttachments';
import { ChatSendContext } from './ChatSendContext';
import { DeliverablePromptStarter, buildDeliverableQuickActions } from './DeliverablePromptStarter';

const ACCEPTED_EXTENSIONS =
  '.pdf,.docx,.xlsx,.csv,.json,.txt,.md,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.wav,.webm,.ogg,.flac';

/** Mount with `key={conversationId}` so streaming state never leaks between threads. */
function ChatPanelImpl({
  projectId,
  conversationId,
  onOpenArtifact,
  initialMessage,
  onInitialMessageSent,
  deliverable,
}: {
  projectId: string;
  conversationId: string;
  /** Opens the artifact panel (both on card click and when the assistant saves one). */
  onOpenArtifact?: (artifact: ArtifactRefType) => void;
  /** A message to send once on mount, e.g. "Generate X" from a deliverable card. */
  initialMessage?: { content: string; deliverableId?: string };
  onInitialMessageSent?: () => void;
  /** When set, the empty state offers its suggested prompts and quick actions. */
  deliverable?: DeliverableType | null;
}) {
  const { data, isLoading } = useGetMessages({
    variables: { conversationId },
  });
  const { send, stop, pending, error, isStreaming } = useSendMessage({
    projectId,
    conversationId,
    onArtifactCreated: onOpenArtifact,
  });
  const { attachments, isUploading, readyAttachments, addFiles, removeAttachment, clear } =
    useChatAttachments(conversationId);

  const [draft, setDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachmentTarget | null>(null);

  // Follow the stream, but only while the user is already at the bottom.
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messages = data?.messages ?? [];

  const quickActions = deliverable ? buildDeliverableQuickActions(deliverable) : [];

  const chatSend = useMemo(
    () => ({
      send: (content: string, deliverableId?: string) => void send(content, [], deliverableId),
      disabled: isStreaming,
    }),
    [send, isStreaming],
  );

  // Send a deep-linked message ("Generate X") exactly once for this thread.
  const sentInitialRef = useRef(false);
  useEffect(() => {
    if (!initialMessage || sentInitialRef.current) return;
    sentInitialRef.current = true;
    void send(initialMessage.content, [], initialMessage.deliverableId);
    onInitialMessageSent?.();
  }, [initialMessage, send, onInitialMessageSent]);

  // A question card is answered once a later user message exists. `pending` is always newer
  // than the saved messages, so it counts as a later message for every saved card.
  const questionStates = useMemo(() => {
    const states = new Map<string, { answered: boolean; answer?: string }>();
    let laterUser: string | undefined;

    for (let index = messages.length - 1; index >= 0; index--) {
      const message = messages[index];
      if (!message) continue;

      if (message.role === 'user') {
        laterUser = message.content;
        continue;
      }
      if (message.role !== 'assistant') continue;

      const questions = questionsOf(message.metadata);
      if (questions.length === 0) continue;

      states.set(message.id, {
        answered: laterUser !== undefined || pending !== null,
        answer: laterUser ?? pending?.content,
      });
    }

    return states;
  }, [messages, pending]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending?.text, error]);

  // The dialog needs the thread id, which sent-message metadata doesn't carry.
  const openSentAttachment = (attachment: ChatAttachmentType) =>
    setPreviewAttachment({ conversationId, ...attachment });

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0) addFiles(event.dataTransfer.files);
  };

  const submit = () => {
    const content = draft.trim();
    if (!content || isStreaming || isUploading) return;

    setDraft('');
    clear();
    stickToBottom.current = true;
    void send(content, readyAttachments);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  // A suggested prompt fills the composer instead of sending, so it can be edited first.
  const choosePrompt = (prompt: string) => {
    setDraft(prompt);
    textareaRef.current?.focus();
  };

  return (
    <div
      className="relative flex h-full min-h-0 flex-col"
      onDragOver={(event) => {
        event.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false);
      }}
      onDrop={onDrop}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/5">
          <p className="text-sm font-medium text-primary-foreground">Drop files to attach</p>
        </div>
      )}

      <ChatSendContext.Provider value={chatSend}>
        <div
          ref={scrollRef}
          onScroll={(event) => {
            const el = event.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="min-h-0 flex-1 h-[50%] space-y-8 overflow-y-auto px-4 py-4"
        >
          {isLoading ? (
            <>
              <Skeleton className="ml-auto h-9 w-1/3 rounded-2xl" />
              <Skeleton className="h-16 w-2/3" />
            </>
          ) : messages.length === 0 && !pending ? (
            deliverable ? (
              <DeliverablePromptStarter deliverable={deliverable} onSelectPrompt={choosePrompt} />
            ) : (
              <p className="pt-10 text-center text-sm text-muted-foreground">
                Ask anything about this project.
              </p>
            )
          ) : (
            messages.map((message) => {
              const questionState = questionStates.get(message.id);

              return (
                <ChatMessage
                  key={message.id}
                  role={message.role}
                  content={message.content}
                  conversationId={conversationId}
                  partial={message.metadata?.partial === true}
                  attachments={attachmentsOf(message.metadata)}
                  sources={citationsOf(message.metadata)}
                  artifacts={artifactsOf(message.metadata)}
                  questions={questionsOf(message.metadata)}
                  answered={questionState?.answered}
                  answer={questionState?.answer}
                  onOpenArtifact={onOpenArtifact}
                  onOpenAttachment={openSentAttachment}
                />
              );
            })
          )}

          {pending && (
            <>
              <ChatMessage
                role="user"
                content={pending.content}
                conversationId={conversationId}
                attachments={pending.attachments}
                onOpenAttachment={openSentAttachment}
              />
              <ChatMessage
                role="assistant"
                content={pending.text}
                conversationId={conversationId}
                sources={pending.sources}
                artifacts={pending.artifacts}
                questions={pending.questions}
                answered={false}
                creatingArtifact={pending.creatingArtifact}
                activity={pending.activity}
                isStreaming
                onOpenArtifact={onOpenArtifact}
              />
            </>
          )}

          {error && (
            <p role="alert" className="text-sm text-error">
              {error}
            </p>
          )}
        </div>
      </ChatSendContext.Provider>

      <div className="border-t border-border p-3">
        <ChatDraftAttachments
          conversationId={conversationId}
          attachments={attachments}
          onOpen={(attachment) => {
            if (!attachment.attachmentId) return;
            setPreviewAttachment({
              conversationId,
              id: attachment.attachmentId,
              name: attachment.name,
              mimeType: attachment.mimeType,
              size: attachment.size,
            });
          }}
          onRemove={removeAttachment}
        />

        {quickActions.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {quickActions.map((action, index) => (
              <button
                key={action.label}
                type="button"
                onClick={() => choosePrompt(action.prompt)}
                disabled={isStreaming}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  index === 0
                    ? 'border-transparent bg-action text-action-foreground hover:bg-action-hover'
                    : 'border-border bg-surface text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-1 rounded-full border border-border bg-surface-secondary p-1.5 transition-colors focus-within:border-foreground/20">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach files"
            className="rounded-full"
          >
            <Paperclip className="size-4" />
          </Button>
          <Textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (files.length > 0) {
                event.preventDefault();
                addFiles(files);
              }
            }}
            placeholder="Message the assistant… (Shift+Enter for a new line)"
            maxLength={20_000}
            rows={1}
            className="min-h-6 max-h-40 flex-1 resize-none border-0 bg-transparent px-1 py-2 shadow-none focus-visible:outline-none focus-visible:ring-0"
          />
          {isStreaming ? (
            <Button
              onClick={stop}
              variant="outline"
              size="icon"
              aria-label="Stop generating"
              className="rounded-full"
            >
              <Square className="size-4" />
            </Button>
          ) : (
            <Button
              onClick={submit}
              disabled={!draft.trim() || isUploading}
              size="icon"
              aria-label="Send message"
              className="rounded-full"
            >
              <Send className="size-4" />
            </Button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_EXTENSIONS}
          className="hidden"
          onChange={onFileChange}
        />
      </div>

      <ChatAttachmentDialog
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
}

// Props are stable per conversation, so layout/artifact state changes don't re-render messages.
export const ChatPanel = memo(ChatPanelImpl);
