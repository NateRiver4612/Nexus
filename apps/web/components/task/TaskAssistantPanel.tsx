'use client';

import { memo, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ConversationType, SearchResultType } from '@nexus/types';
import { Newspaper, Plus, Search } from 'lucide-react';

import { ArtifactListPanel, ArtifactPanel } from '@/components/ArtifactPanel';
import { ChatPanel } from '@/components/ChatPanel';
import DeleteConfirmDialog from '@/components/DeleteConfirmDialog';
import { SearchDialog, type SearchAction } from '@/components/search/SearchDialog';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { ResizableGroup, ResizablePanel, ResizableSeparator } from '@/components/ui/resizable';
import { useArtifactPanel } from '@/hooks/useArtifactPanel';
import { useArtifactViewMode } from '@/hooks/useArtifactViewMode';
import { useGetArtifacts } from '@/hooks/useArtifacts';
import { useHotkey } from '@/hooks/useHotkey';
import { useTaskConversations } from '@/hooks/useTaskConversations';
import { findArtifactRef, toArtifactRefs } from '@/lib/artifact';
import { searchResultHref } from '@/lib/search';

import { TaskArtifactViewToggle } from './TaskArtifactViewToggle';
import { TaskConversationSwitcher } from './TaskConversationSwitcher';
import { TaskWorkbenchModeContext } from './TaskWorkbenchTabs';

type TaskAssistantPanelProps = {
  projectId: string;
  /** Task the chat is opened from; its artifacts inherit this task and milestone. */
  taskId: string;
  /** Deep-linked task chat to select when arriving from search. */
  initialConversationId?: string;
  /** Rendered at the end of the conversation header (e.g. the workbench tabs). */
  headerEnd?: ReactNode;
};

/** Task-scoped AI chat embedded in the task workbench. */
const TaskAssistantPanel = ({
  projectId,
  taskId,
  initialConversationId,
  headerEnd,
}: TaskAssistantPanelProps) => {
  const {
    conversations,
    isLoading,
    activeId,
    activeTitle,
    isCreating,
    isDeleting,
    createChat,
    selectChat,
    renameChat,
    deleteChat,
    downloadChat,
  } = useTaskConversations({ projectId, taskId, initialConversationId });

  const router = useRouter();
  const workbench = useContext(TaskWorkbenchModeContext);
  const [searchOpen, setSearchOpen] = useState(false);

  useHotkey('mod+shift+k', () => setSearchOpen(true));

  const { is2xl, viewMode, chooseMode, effectiveMode } = useArtifactViewMode();

  const [deleteTarget, setDeleteTarget] = useState<ConversationType | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const {
    artifact,
    panelOpen,
    groupRef,
    artifactRef,
    artifactElRef,
    lastArtifactSize,
    openArtifact,
    closePanel,
    togglePanel,
    clearSelection,
    resetArtifact,
    onArtifactResize,
  } = useArtifactPanel({ animated: effectiveMode === 'split' });

  const { data: artifactRows } = useGetArtifacts({
    projectId,
    conversationId: activeId ?? undefined,
    enabled: Boolean(activeId),
  });
  const artifacts = useMemo(() => toArtifactRefs(artifactRows ?? []), [artifactRows]);

  // Search is project-wide, so an artifact result can live in any of the project's chats.
  const { data: projectArtifacts } = useGetArtifacts({ projectId, enabled: searchOpen });

  const handleSearchResult = (result: SearchResultType) => {
    // This task's own chats select in place; other chats open wherever they live.
    if (result.type === 'chat' && result.taskId === taskId) {
      selectChat(result.id);
      // The hotkey can open search while the note tab is showing; bring the chat forward.
      workbench?.onSelect('assistant');
      return;
    }

    if (result.type === 'artifact') {
      const ref = findArtifactRef(projectArtifacts ?? [], result.id);
      if (ref) {
        openArtifact(ref);
        return;
      }
    }

    const href = searchResultHref(result);
    if (href) router.push(href);
  };

  const handleSearchAction = (action: SearchAction) => {
    if (action === 'new-chat') createChat();
  };

  // The artifact panel is conversation-scoped; closing on thread change also prevents the
  // replace overlay from hiding a freshly created conversation.
  useEffect(() => {
    resetArtifact();
  }, [activeId, resetArtifact]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setDeleteError(null);

    try {
      await deleteChat(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete chat.');
    }
  };

  const emptyState = (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm text-muted-foreground">Ask the assistant about this task or project.</p>
      <Button type="button" size="sm" onClick={createChat} isLoading={isCreating}>
        <Plus className="size-3.5" aria-hidden="true" />
        Start a chat
      </Button>
    </div>
  );

  const chat = activeId ? (
    <ChatPanel
      key={activeId}
      projectId={projectId}
      conversationId={activeId}
      onOpenArtifact={openArtifact}
    />
  ) : (
    emptyState
  );

  const artifactsView = artifact ? (
    <ArtifactPanel
      key={artifact.id}
      artifact={artifact}
      onClose={closePanel}
      onBack={clearSelection}
    />
  ) : (
    <ArtifactListPanel artifacts={artifacts} onOpen={openArtifact} onClose={closePanel} />
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <TaskConversationSwitcher
            conversations={conversations}
            activeId={activeId}
            activeTitle={activeTitle}
            isLoading={isLoading}
            onSelect={selectChat}
            onRename={renameChat}
            onDelete={(conversation) => {
              setDeleteError(null);
              setDeleteTarget(conversation);
            }}
            onDownload={downloadChat}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={createChat}
            isLoading={isCreating}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            New chat
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => setSearchOpen(true)}
            aria-label="Search this project"
          >
            <Search className="size-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Search</span>
            <Kbd className="hidden h-5 rounded-control border border-border bg-surface-secondary px-1.5 text-[10px] font-bold text-muted-foreground lg:inline-flex">
              ⌘⇧K
            </Kbd>
          </Button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <TaskArtifactViewToggle visible={is2xl} value={viewMode} onChange={chooseMode} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={panelOpen ? 'Close artifacts' : 'Open artifacts'}
            aria-pressed={panelOpen}
            onClick={togglePanel}
            disabled={!activeId}
          >
            <Newspaper className="size-4" aria-hidden="true" />
          </Button>
          {headerEnd}
        </div>
      </div>

      {/* The chat always lives in the same tree (first resizable panel); replace/split only
          add the artifact panel or overlay. Moving the chat between trees would remount
          ChatPanel and drop the stream, scroll position, and message state. */}
      <div className="relative min-h-0 flex-1">
        <ResizableGroup orientation="horizontal" groupRef={groupRef} className="h-full min-h-0">
          <ResizablePanel id="chat" minSize="30" className="min-h-0">
            <div className="h-full min-h-0">{chat}</div>
          </ResizablePanel>

          {effectiveMode === 'split' && (
            <>
              <ResizableSeparator />

              <ResizablePanel
                id="artifact"
                // Read at registration: entering split mounts the panel already open, so no
                // effect-driven resize is needed during the mode transition.
                defaultSize={panelOpen ? lastArtifactSize.current : '0'}
                minSize={100}
                collapsedThreshold={50}
                collapsible
                collapsedSize="0"
                panelRef={artifactRef}
                elementRef={artifactElRef}
                onResize={onArtifactResize}
                style={{ overflow: 'hidden' }}
                className="min-h-0"
              >
                <section className="h-full min-h-0 border-l border-border">
                  {panelOpen && artifactsView}
                </section>
              </ResizablePanel>
            </>
          )}
        </ResizableGroup>

        {effectiveMode === 'replace' && panelOpen && (
          // Keep the chat mounted underneath so an in-flight reply keeps streaming.
          <div className="absolute inset-0 z-10 bg-card">{artifactsView}</div>
        )}
      </div>

      <SearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        mode="project"
        projectId={projectId}
        onSelect={handleSearchResult}
        onAction={handleSearchAction}
      />

      <DeleteConfirmDialog
        open={deleteTarget !== null}
        close={() => setDeleteTarget(null)}
        confirmDelete={confirmDelete}
        error={deleteError}
        isDeleting={isDeleting}
        content="Are you sure you want to delete this chat?"
      />
    </div>
  );
};

// Props are stable (see TaskWorkbench), so hide/show tab switches skip re-rendering the chat.
export default memo(TaskAssistantPanel);
