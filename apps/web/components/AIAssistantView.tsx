'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ArtifactRefType } from '@nexus/types';
import { Newspaper, PanelLeft } from 'lucide-react';
import { usePanelRef } from 'react-resizable-panels';

import { Button } from '@/components/ui/button';
import { ResizableGroup, ResizablePanel, ResizableSeparator } from '@/components/ui/resizable';
import { useCreateConversation, useGetConversations } from '@/hooks/useAi';
import { useArtifactPanel } from '@/hooks/useArtifactPanel';
import { useGetArtifacts } from '@/hooks/useArtifacts';

import { AIConversationList } from './AIConversationList';
import { ArtifactListPanel, ArtifactPanel } from './ArtifactPanel';
import { ChatPanel } from './ChatPanel';
import { toArtifactRefs } from '@/lib/artifact';

const LAYOUT_KEY = 'assistant-layout';

/** The selected thread lives in `?c=` so a reload or shared link lands on the same thread. */
export function AssistantView({ projectId }: { projectId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: conversations } = useGetConversations({ variables: projectId });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const sidebarRef = usePanelRef();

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
  // The list is newest-activity first, so the default is the most recent thread. A `?c=` that
  // isn't in this project's list falls back to the same default instead of showing a 404.
  const selectedId =
    conversations?.find((conversation) => conversation.id === requested)?.id ??
    conversations?.[0]?.id ??
    null;
  const selectedTitle = conversations?.find(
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

  const select = (id: string) => router.replace(`${pathname}?c=${id}`);

  const handleDeleted = (id: string) => {
    if (id !== selectedId) return;

    const nextId = conversations?.find((conversation) => conversation.id !== id)?.id ?? null;
    router.replace(nextId ? `${pathname}?c=${nextId}` : pathname);
  };

  const toggleSidebar = () => {
    const panel = sidebarRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) panel.expand();
    else panel.collapse();
  };

  const deliverable = searchParams.get('deliverable');
  const deliverableName = searchParams.get('name');
  const requestedArtifact = searchParams.get('artifact');

  const [initialMessage, setInitialMessage] = useState<{
    content: string;
    deliverableId: string;
  } | null>(null);
  const createConversation = useCreateConversation(projectId);
  // The list only reflects a new thread after its invalidated refetch lands, so the effect below
  // re-runs with an empty list in between. Guard so one deep-link never creates two threads.
  const createdConversationRef = useRef(false);

  // Resolve an `?artifact=` deep-link from any of the project's artifacts, not just this thread's.
  const { data: projectArtifacts } = useGetArtifacts({
    projectId,
    enabled: Boolean(requestedArtifact),
  });

  // Capture a "Generate …" deep-link once, then strip it so reloads/thread switches don't resend.
  useEffect(() => {
    if (!deliverable) return;
    setInitialMessage({
      content: deliverableName ? `Generate ${deliverableName}` : 'Generate this deliverable',
      deliverableId: deliverable,
    });
    const params = new URLSearchParams(searchParams.toString());
    params.delete('deliverable');
    params.delete('name');
    router.replace(`${pathname}${params.toString() ? `?${params.toString()}` : ''}`);
  }, [deliverable, deliverableName, pathname, router, searchParams]);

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

  // A "Generate …" deep-link needs a thread; create one if the project has none yet.
  useEffect(() => {
    if (!initialMessage || conversations === undefined) return;
    if (conversations.length > 0 || createdConversationRef.current) return;
    createdConversationRef.current = true;
    void createConversation
      .mutateAsync({ title: 'New conversation' })
      .then((created) => select(created.id))
      .catch(() => {
        // Let a later render retry if creation failed.
        createdConversationRef.current = false;
      });
  }, [initialMessage, conversations, createConversation, select]);

  return (
    <ResizableGroup
      orientation="horizontal"
      groupRef={groupRef}
      onLayoutChanged={onGroupLayoutChanged}
      className="h-full flex-1 min-h-full overflow-hidden rounded-xl border border-border bg-card"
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
        <aside className="h-full min-h-0 border-r border-border">
          <AIConversationList
            projectId={projectId}
            selectedId={selectedId}
            onSelect={select}
            onDeleted={handleDeleted}
          />
        </aside>
      </ResizablePanel>

      <ResizableSeparator />

      <ResizablePanel id="chat" minSize="30" className="min-h-0">
        <section className="flex h-full min-h-0 flex-col">
          <header className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Button
              variant="ghost"
              size="sm"
              aria-label={sidebarCollapsed ? 'Expand conversations' : 'Collapse conversations'}
              onClick={toggleSidebar}
            >
              <PanelLeft className="size-4" />
            </Button>
            {selectedTitle && (
              <p className="truncate flex-1 text-sm font-medium">{selectedTitle}</p>
            )}
            <Button
              variant="ghost"
              size="sm"
              aria-label={panelOpen ? 'Close artifacts' : 'Open artifacts'}
              aria-pressed={panelOpen}
              onClick={togglePanel}
              disabled={!selectedId}
            >
              <Newspaper className="size-4" />
            </Button>
          </header>
          <div className="min-h-0 flex-1">
            {selectedId ? (
              <ChatPanel
                key={selectedId}
                projectId={projectId}
                conversationId={selectedId}
                onOpenArtifact={openArtifact}
                initialMessage={initialMessage ?? undefined}
                onInitialMessageSent={() => setInitialMessage(null)}
              />
            ) : (
              <p className="pt-20 text-center text-sm text-muted-foreground">
                Start a new chat to ask about this project.
              </p>
            )}
          </div>
        </section>
      </ResizablePanel>

      <ResizableSeparator />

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
        <section className="h-full min-h-0 border-l border-border">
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
  );
}
