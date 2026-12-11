'use client';

import { useState, type KeyboardEvent } from 'react';
import type { ConversationType } from '@nexus/types';
import { ChevronDown, Download, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { Popover } from 'radix-ui';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type TaskConversationSwitcherProps = {
  conversations: ConversationType[];
  activeId: string | null;
  activeTitle?: string;
  isLoading: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (conversation: ConversationType) => void;
  onDownload: (conversation: ConversationType) => void;
};

/** Header chat switcher with inline rename and per-chat download/delete actions. */
export const TaskConversationSwitcher = ({
  conversations,
  activeId,
  activeTitle,
  isLoading,
  onSelect,
  onRename,
  onDelete,
  onDownload,
}: TaskConversationSwitcherProps) => {
  const [open, setOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startRename = (conversation: ConversationType) => {
    setDraftTitle(conversation.title);
    setRenamingId(conversation.id);
  };

  const cancelRename = () => setRenamingId(null);

  const commitRename = () => {
    if (!renamingId) return;

    const title = draftTitle.trim();
    const currentTitle = conversations.find(
      (conversation) => conversation.id === renamingId,
    )?.title;

    setRenamingId(null);

    if (!title || title === currentTitle) return;

    onRename(renamingId, title);
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitRename();
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelRename();
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="sm" className="min-w-0 max-w-64 justify-start">
          <MessageSquare className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {isLoading ? 'Loading…' : (activeTitle ?? 'No chats yet')}
          </span>
          <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
        </Button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-80 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg outline-none"
        >
          {conversations.length > 0 ? (
            <div className="max-h-80 space-y-0.5 overflow-y-auto">
              {conversations.map((conversation) => {
                const isActive = conversation.id === activeId;
                const isRenaming = conversation.id === renamingId;

                return (
                  <div
                    key={conversation.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-lg pr-1 transition-colors',
                      isActive ? 'bg-accent' : 'hover:bg-muted',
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
                        className="min-w-0 flex-1 border-b border-border bg-transparent px-2.5 py-1.5 text-sm outline-none"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(conversation.id);
                            setOpen(false);
                          }}
                          className="min-w-0 flex-1 cursor-pointer px-2.5 py-1.5 text-left"
                        >
                          <span className="block truncate text-sm text-foreground">
                            {conversation.title}
                          </span>
                        </button>

                        <div
                          className={cn(
                            'flex shrink-0 items-center gap-0.5 transition-opacity focus-within:opacity-100',
                            isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                          )}
                        >
                          <button
                            type="button"
                            aria-label={`Download ${conversation.title}`}
                            onClick={() => onDownload(conversation)}
                            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <Download className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Rename ${conversation.title}`}
                            onClick={() => startRename(conversation)}
                            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${conversation.title}`}
                            onClick={() => onDelete(conversation)}
                            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="px-2.5 py-6 text-center text-xs text-muted-foreground">
              No conversations yet
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};
