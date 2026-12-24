import { useEffect, useMemo, useState } from 'react';
import type { ConversationType } from '@nexus/types';

import { downloadConversationTranscript } from '@/lib/conversation';

import {
  useCreateConversation,
  useDeleteConversation,
  useGetConversations,
  useUpdateConversation,
} from './useAi';

type UseTaskConversationsParams = {
  projectId: string;
  taskId: string;
  /** Chat to select when deep-linked from search. */
  initialConversationId?: string;
};

/** Task-scoped conversation list plus selection and chat actions. */
export function useTaskConversations({
  projectId,
  taskId,
  initialConversationId,
}: UseTaskConversationsParams) {
  const { data: conversations = [], isLoading } = useGetConversations({ variables: projectId });
  const createConversation = useCreateConversation(projectId);
  const updateConversation = useUpdateConversation(projectId);
  const deleteConversation = useDeleteConversation(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(initialConversationId ?? null);

  // A task panel only shows chats opened from this task, never project-level ones.
  const taskConversations = useMemo(
    () => conversations.filter((conversation) => conversation.taskId === taskId),
    [conversations, taskId],
  );

  // A different project or a new deep-linked chat replaces the current selection.
  // This also owns the initial selection, so keep it in sync with the URL.
  useEffect(() => {
    setSelectedId(initialConversationId ?? null);
  }, [projectId, initialConversationId]);

  const activeId =
    (taskConversations.some((conversation) => conversation.id === selectedId)
      ? selectedId
      : null) ??
    taskConversations[0]?.id ??
    null;
  const activeTitle = taskConversations.find((conversation) => conversation.id === activeId)?.title;

  const selectChat = (id: string) => setSelectedId(id);

  const createChat = () => {
    createConversation.mutate(
      { title: 'New conversation', taskId },
      { onSuccess: (conversation) => setSelectedId(conversation.id) },
    );
  };

  const renameChat = (id: string, title: string) => {
    updateConversation.mutate({ id, input: { title } });
  };

  const deleteChat = async (id: string) => {
    await deleteConversation.mutateAsync(id);
    if (id === activeId) setSelectedId(null);
  };

  const downloadChat = async (conversation: ConversationType) => {
    try {
      await downloadConversationTranscript(conversation);
    } catch (err) {
      console.error('[conversation] download failed', err);
    }
  };

  return {
    conversations: taskConversations,
    isLoading,
    activeId,
    activeTitle,
    isCreating: createConversation.isPending,
    isDeleting: deleteConversation.isPending,
    createChat,
    selectChat,
    renameChat,
    deleteChat,
    downloadChat,
  };
}
