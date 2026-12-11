import type { ConversationType, MessageType } from '@nexus/types';

import { getMessages } from '@/api/ai';

import { downloadTextFile, slugify } from './utils';

/** Pages through the whole transcript; the API returns it newest-page first. */
async function getAllMessages(conversationId: string): Promise<MessageType[]> {
  const all: MessageType[] = [];
  let cursor: number | undefined;

  for (;;) {
    const page = await getMessages(conversationId, {
      limit: 100,
      ...(cursor !== undefined ? { cursor } : {}),
    });
    all.push(...page.messages);

    if (!page.hasMore || page.nextCursor === null || page.nextCursor === cursor) break;
    cursor = page.nextCursor;
  }

  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Downloads one conversation's transcript as a plain-text file. */
export async function downloadConversationTranscript(
  conversation: Pick<ConversationType, 'id' | 'title'>,
) {
  const messages = await getAllMessages(conversation.id);
  const body = messages
    .filter((message) => message.role !== 'system')
    .map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.content}`)
    .join('\n\n');

  downloadTextFile({
    filename: `${slugify(conversation.title) || 'conversation'}.txt`,
    content: `${conversation.title}\n\n${body}\n`,
  });
}
