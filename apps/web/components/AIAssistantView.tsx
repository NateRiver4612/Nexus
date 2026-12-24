'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ArtifactRefType, DeliverableType, SearchResultType } from '@nexus/types';
import { FileText, Newspaper, PanelLeft, Sparkles } from 'lucide-react';
import { usePanelRef } from 'react-resizable-panels';

import { SearchDialog, type SearchAction } from '@/components/search/SearchDialog';
import { Button } from '@/components/ui/button';
import { ResizableGroup, ResizablePanel, ResizableSeparator } from '@/components/ui/resizable';
import { useCreateConversation, useGetConversations } from '@/hooks/useAi';
import { useArtifactPanel } from '@/hooks/useArtifactPanel';
import { useGetArtifacts } from '@/hooks/useArtifacts';
import { useGetSelectedDeliverables } from '@/hooks/useDeliverables';
import { useHotkey } from '@/hooks/useHotkey';

import { AIConversationList } from './AIConversationList';
import { ArtifactListPanel, ArtifactPanel } from './ArtifactPanel';
import { ChatPanel } from './ChatPanel';
import { findArtifactRef, toArtifactRefs } from '@/lib/artifact';
import { searchResultHref } from '@/lib/search';

const LAYOUT_KEY = 'assistant-layout';

/** The selected thread lives in `?c=` so a reload or shared link lands on the same thread. */
export function AssistantView({ projectId }: { projectId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: conversations } = useGetConversations({ variables: projectId });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const sidebarRef = usePanelRef();

  useHotkey('mod+shift+k', () => setSearchOpen(true));

  const {
    artifact,
    panelOpen,
    groupRef,
    artifactRef,
    artifactElRef,
    openArtifact,
    closePanel,
    togglePanel,
    clearSelection,
    onArtifactResize,
    onGroupLayoutChanged,
  } = useArtifactPanel({ layoutKey: LAYOUT_KEY, animated: true });

  const requested = searchParams.get('c');
  // Task chats live in the task workbench, so the project Assistant only sees project-level chats.
  const projectConversations = conversations?.filter(
    (conversation) => conversation.taskId === null,
  );
  // The list is newest-activity first, so the default is the most recent thread. A `?c=` that
  // isn't in this project's list falls back to the same default instead of showing a 404.
  const selectedId =
    projectConversations?.find((conversation) => conversation.id === requested)?.id ??
    projectConversations?.[0]?.id ??
    null;
  const selectedTitle = projectConversations?.find(
    (conversation) => conversation.id === selectedId,
  )?.title;

  const { data: artifacts } = useGetArtifacts({
    projectId,
    conversationId: selectedId ?? undefined,
    enabled: Boolean(selectedId),
  });
  const chatArtifacts: ArtifactRefType[] = useMemo(
    () => toArtifactRefs(artifacts ?? []),
    [artifacts],
  );

  // The panel is conversation-scoped, so an artifact from the previous thread must not linger.
  useEffect(() => {
    clearSelection();
  }, [selectedId, clearSelection]);

  const select = (id: string) => {
    // Switching threads by hand ends the deliverable prompt context.
    setTargetDeliverable(null);
    router.replace(`${pathname}?c=${id}`);
  };

  const handleDeleted = (id: string) => {
    if (id !== selectedId) return;

    setTargetDeliverable(null);
    const nextId = conversations?.find((conversation) => conversation.id !== id)?.id ?? null;
    router.replace(nextId ? `${pathname}?c=${nextId}` : pathname);
  };

  const toggleSidebar = () => {
    const panel = sidebarRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) panel.expand();
    else panel.collapse();
  };

  const requestedArtifact = searchParams.get('artifact');
  const deliverableParam = searchParams.get('deliverable');

  const createConversation = useCreateConversation(projectId);
  const { data: selectedDeliverables } = useGetSelectedDeliverables({ variables: projectId });

  // The deliverable a deep-link asked to generate; shown as a prompt picker on the new thread.
  const [targetDeliverable, setTargetDeliverable] = useState<DeliverableType | null>(null);
  // The effect below re-runs while the queries settle; guard so one deep-link makes one thread.
  const createdForDeliverableRef = useRef(false);

  // Resolve an `?artifact=` deep-link from any of the project's artifacts, not just this thread's.
  const { data: projectArtifacts } = useGetArtifacts({
    projectId,
    enabled: Boolean(requestedArtifact) || searchOpen,
  });

  const handleSearchResult = (result: SearchResultType) => {
    // Project chats stay in the Assistant; task chats belong to the task workbench.
    if (result.type === 'chat' && !result.taskId) {
      select(result.id);
      return;
    }

    // An artifact in this project can open in the side panel instead of leaving the page.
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
    if (action !== 'new-chat') return;
    void createConversation
      .mutateAsync({ title: 'New conversation' })
      .then((created) => select(created.id));
  };

  // A "Generate …" deep-link opens a fresh thread and shows its suggested prompts instead of
  // sending a message straight away.
  useEffect(() => {
    if (!deliverableParam) return;
    if (selectedDeliverables === undefined || conversations === undefined) return;
    if (createdForDeliverableRef.current) return;
    createdForDeliverableRef.current = true;

    const match = selectedDeliverables.find((item) => item.id === deliverableParam) ?? null;
    setTargetDeliverable(match);

    const params = new URLSearchParams(searchParams.toString());
    params.delete('deliverable');
    params.delete('name');

    void createConversation
      .mutateAsync({ title: match?.name ?? 'New conversation' })
      .then((created) => router.replace(`${pathname}?c=${created.id}`))
      .catch(() => {
        createdForDeliverableRef.current = false;
        router.replace(`${pathname}${params.toString() ? `?${params.toString()}` : ''}`);
      });
  }, [
    deliverableParam,
    selectedDeliverables,
    conversations,
    createConversation,
    pathname,
    router,
    searchParams,
  ]);

  // Open a deep-linked artifact once it's in the project list.
  useEffect(() => {
    if (!requestedArtifact) return;
    const match = (projectArtifacts ?? []).find((item) => item.id === requestedArtifact);
    if (!match) return;
    const ref = toArtifactRefs([match])[0];
    if (ref) openArtifact(ref);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('artifact');
    router.replace(`${pathname}${params.toString() ? `?${params.toString()}` : ''}`);
  }, [requestedArtifact, projectArtifacts, openArtifact, pathname, router, searchParams]);

  return (
    <>
      <ResizableGroup
        orientation="horizontal"
        groupRef={groupRef}
        onLayoutChanged={onGroupLayoutChanged}
        className="h-full flex-1 min-h-full overflow-hidden"
      >
        <ResizablePanel
          id="sidebar"
          defaultSize="20"
          minSize={100}
          maxSize="35"
          collapsedThreshold={50}
          collapsible
          collapsedSize="0"
          panelRef={sidebarRef}
          onResize={(size) => setSidebarCollapsed(size.asPercentage < 1)}
          className="min-h-0"
        >
          <aside className="h-full min-h-0 overflow-hidden rounded-card border border-border bg-card">
            <AIConversationList
              projectId={projectId}
              selectedId={selectedId}
              onSelect={select}
              onDeleted={handleDeleted}
              onOpenSearch={() => setSearchOpen(true)}
            />
          </aside>
        </ResizablePanel>

        <ResizableSeparator className="w-3 bg-transparent hover:bg-transparent">
          <div className="h-6 w-1 rounded-full bg-border" />
        </ResizableSeparator>

        <ResizablePanel id="chat" minSize="30" className="min-h-0">
          <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-card border border-border bg-card">
            <header className="flex items-center gap-2 border-b border-border px-3 py-2">
              <Button
                variant="ghost"
                size="sm"
                aria-label={sidebarCollapsed ? 'Expand conversations' : 'Collapse conversations'}
                onClick={toggleSidebar}
              >
                <PanelLeft className="size-4" />
              </Button>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-foreground">
                <FileText className="size-3.5" aria-hidden="true" />
              </span>
              <p className="truncate text-sm font-semibold">{selectedTitle ?? 'AI Assistant'}</p>
              <span className="hidden shrink-0 items-center gap-1 rounded-pill bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-primary-foreground sm:inline-flex">
                <Sparkles className="size-3" aria-hidden="true" />
                AI Assistant
              </span>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto shrink-0 gap-1.5"
                aria-label={panelOpen ? 'Hide document' : 'Show document'}
                aria-pressed={panelOpen}
                onClick={togglePanel}
                disabled={!selectedId}
              >
                <Newspaper className="size-3.5" aria-hidden="true" />
                {panelOpen ? 'Hide Doc' : 'Show Doc'}
              </Button>
            </header>
            <div className="min-h-0 flex-1">
              {selectedId ? (
                <ChatPanel
                  key={selectedId}
                  projectId={projectId}
                  conversationId={selectedId}
                  onOpenArtifact={openArtifact}
                  deliverable={targetDeliverable}
                />
              ) : (
                <p className="pt-20 text-center text-sm text-muted-foreground">
                  Start a new chat to ask about this project.
                </p>
              )}
            </div>
          </section>
        </ResizablePanel>

        <ResizableSeparator className="w-3 bg-transparent hover:bg-transparent">
          <div className="h-6 w-1 rounded-full bg-border" />
        </ResizableSeparator>

        <ResizablePanel
          id="artifact"
          defaultSize="0"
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
          <section className="h-full min-h-0 overflow-hidden rounded-card border border-border bg-card">
            {panelOpen &&
              (artifact ? (
                <ArtifactPanel
                  key={artifact.id}
                  artifact={artifact}
                  onClose={closePanel}
                  onBack={clearSelection}
                />
              ) : (
                <ArtifactListPanel
                  artifacts={chatArtifacts}
                  onOpen={openArtifact}
                  onClose={closePanel}
                />
              ))}
          </section>
        </ResizablePanel>
      </ResizableGroup>

      <SearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        mode="project"
        projectId={projectId}
        onSelect={handleSearchResult}
        onAction={handleSearchAction}
      />
    </>
  );
}
