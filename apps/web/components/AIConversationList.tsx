'use client';

import { Plus, Search, Sparkles } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';

import type { ConversationType, DeliverableType, KnowledgeSourceType } from '@nexus/types';

import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useCreateConversation,
  useDeleteConversation,
  useGetConversations,
  useUpdateConversation,
} from '@/hooks/useAi';
import { useGetSelectedDeliverables } from '@/hooks/useDeliverables';
import { useGetKnowledgeSources } from '@/hooks/useKnowledge';
import { downloadConversationTranscript } from '@/lib/conversation';
import { cn } from '@/lib/utils';

import { AIConversationActionsMenu } from './AIConversationActionsMenu';
import DeleteConfirmDialog from './DeleteConfirmDialog';

/** One headline status for the selected deliverables: generated, drafting, or still planned. */
const summarizeDeliverables = (deliverables: DeliverableType[]): string => {
  if (deliverables.length === 0) return 'None';
  if (deliverables.every((deliverable) => deliverable.artifactId)) return 'Generated';
  if (
    deliverables.some(
      (deliverable) =>
        deliverable.artifactStatus === 'queued' || deliverable.artifactStatus === 'generating',
    )
  ) {
    return 'Drafting';
  }
  return 'Planned';
};

/** A short noun for the kind of material a project holds, e.g. "Notes", "Docs", "Links". */
const summarizeSources = (sources: KnowledgeSourceType[]): string => {
  if (sources.length === 0) return 'None';

  const types = new Set(sources.map((source) => source.sourceType));
  if (types.size > 1) return 'Sources';

  const [type] = types;
  if (type === 'audio') return 'Audio';
  if (type === 'video') return 'Video';
  if (type === 'copied_text') return 'Notes';
  if (type === 'url' || type === 'youtube') return 'Links';
  return 'Docs';
};

/** One KPI-style tile in the Workspace Context card. */
const ContextTile = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0 rounded-xl border border-border/60 bg-surface px-2.5 py-2">
    <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
      {label}
    </p>
    <p className="mt-0.5 truncate text-xs font-bold text-foreground">{value}</p>
  </div>
);

export function AIConversationList({
  projectId,
  selectedId,
  onSelect,
  onDeleted,
  onOpenSearch,
}: {
  projectId: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDeleted: (id: string) => void;
  onOpenSearch: () => void;
}) {
  const { data: conversations, isLoading } = useGetConversations({ variables: projectId });
  // Task chats belong to the task workbench; the project Assistant hides them.
  const projectConversations = conversations?.filter(
    (conversation) => conversation.taskId === null,
  );
  const createConversation = useCreateConversation(projectId);
  const updateConversation = useUpdateConversation(projectId);

  // The footer summarizes the whole project, so it stays independent of the open thread.
  const { data: deliverables, isLoading: deliverablesLoading } = useGetSelectedDeliverables({
    variables: projectId,
  });
  const { data: sources, isLoading: sourcesLoading } = useGetKnowledgeSources({
    variables: projectId,
  });

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [target, setTarget] = useState<ConversationType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deleteConversation = useDeleteConversation(projectId);

  const startThread = async () => {
    const created = await createConversation.mutateAsync({ title: 'New conversation' });
    onSelect(created.id);
  };

  const startRename = (conversation: ConversationType) => {
    setDraftTitle(conversation.title);
    setRenamingId(conversation.id);
  };

  const cancelRename = () => {
    setRenamingId(null);
  };

  const commitRename = () => {
    if (!renamingId) return;

    const title = draftTitle.trim();
    const currentTitle = projectConversations?.find(
      (conversation) => conversation.id === renamingId,
    )?.title;

    setRenamingId(null);

    if (!title || title === currentTitle) return;

    updateConversation.mutate({ id: renamingId, input: { title } });
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRename();
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      cancelRename();
    }
  };

  const downloadConversation = async (conversation: ConversationType) => {
    try {
      await downloadConversationTranscript(conversation);
    } catch (err) {
      console.error('[conversation] download failed', err);
    }
  };

  const confirmDelete = async () => {
    if (!target) return;

    const id = target.id;
    setError(null);

    try {
      await deleteConversation.mutateAsync(id);
      setTarget(null);
      onDeleted(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete chat.');
    }
  };

  const deliverableCount = deliverables?.length ?? 0;
  const sourceCount = sources?.length ?? 0;
  const contextLoading = deliverablesLoading || sourcesLoading;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <Button
        onClick={startThread}
        size="sm"
        variant="ghost"
        isLoading={createConversation.isPending}
        className="w-full justify-start"
      >
        <Plus className="size-4" /> New chat
      </Button>

      <Button
        type="button"
        onClick={onOpenSearch}
        size="sm"
        variant="ghost"
        aria-label="Search this project"
        className="w-full justify-start"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search</span>
        <Kbd className="rounded-control border border-border bg-surface-secondary px-1.5 text-[10px] font-bold text-muted-foreground">
          ⌘⇧K
        </Kbd>
      </Button>

      <div className="flex items-center justify-between px-1 pt-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Conversations
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {isLoading ? (
          <>
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-16 w-full rounded-2xl" />
          </>
        ) : (
          projectConversations?.map((conversation) => {
            const isRenaming = conversation.id === renamingId;
            const isActive = conversation.id === selectedId;

            return (
              <div
                key={conversation.id}
                className={cn(
                  'group flex items-center gap-1 rounded-lg pr-1 hover:bg-secondary transition-colors',
                  isActive && 'bg-accent hover:bg-accent',
                )}
              >
                {isRenaming ? (
                  <input
                    autoFocus
                    value={draftTitle}
                    onChange={(event) => setDraftTitle(event.target.value)}
                    onFocus={(event) => event.currentTarget.select()}
                    onBlur={commitRename}
                    onKeyDown={handleRenameKeyDown}
                    maxLength={255}
                    aria-label="Chat title"
                    className="min-w-0 flex-1 border-b border-border bg-transparent px-3 py-2 text-sm outline-none"
                  />
                ) : (
                  <>
                    <button
                      onClick={() => onSelect(conversation.id)}
                      className="min-w-0 flex-1 cursor-pointer px-3 py-2 text-left"
                    >
                      <p
                        className={cn(
                          'truncate text-sm',
                          isActive ? 'font-medium text-foreground' : ' text-foreground',
                        )}
                      >
                        {conversation.title}
                      </p>
                    </button>
                    <AIConversationActionsMenu
                      onDownload={() => downloadConversation(conversation)}
                      onRename={() => startRename(conversation)}
                      onDelete={() => {
                        setError(null);
                        setTarget(conversation);
                      }}
                    />
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="shrink-0 rounded-2xl border border-primary/40 bg-primary-subtle p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
            <Sparkles className="size-3.5 text-primary-foreground" aria-hidden="true" />
            Workspace Context
          </span>
          <span
            className={cn(
              'rounded-pill px-2 py-0.5 text-[10px] font-bold',
              contextLoading
                ? 'bg-muted text-muted-foreground'
                : 'bg-success-soft text-success-foreground',
            )}
          >
            {contextLoading ? 'Syncing' : 'Synced'}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <ContextTile
            label="Deliverable"
            value={`${deliverableCount} · ${summarizeDeliverables(deliverables ?? [])}`}
          />
          <ContextTile
            label="Sources"
            value={`${sourceCount} · ${summarizeSources(sources ?? [])}`}
          />
        </div>
      </div>

      <DeleteConfirmDialog
        open={target !== null}
        close={() => setTarget(null)}
        confirmDelete={confirmDelete}
        error={error}
        isDeleting={deleteConversation.isPending}
        content="Are you sure you want to delete this chat?"
      />
    </div>
  );
}
