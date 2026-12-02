import { describe, expect, test } from 'bun:test';
import { selectConversationDeletionKeys } from '../service';

describe('selectConversationDeletionKeys', () => {
  test('keeps chat-owned artifacts and drops deliverable artifacts', () => {
    const rows = [
      { storageKey: 'chat-v1', deliverableId: null },
      { storageKey: 'deliverable-v1', deliverableId: 'deliverable-1' },
      { storageKey: 'chat-v2', deliverableId: null },
    ];

    expect(selectConversationDeletionKeys(rows)).toEqual(['chat-v1', 'chat-v2']);
  });

  test('returns nothing when every artifact belongs to a deliverable', () => {
    expect(
      selectConversationDeletionKeys([{ storageKey: 'deliverable-v1', deliverableId: 'd1' }]),
    ).toEqual([]);
  });

  test('returns an empty list when there are no artifacts', () => {
    expect(selectConversationDeletionKeys([])).toEqual([]);
  });
});
