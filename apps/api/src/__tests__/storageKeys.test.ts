import { describe, expect, test } from 'bun:test';

import { contentHash, contentStorageKey } from '../storage-keys';

describe('content-addressed keys', () => {
  test('hashes identical bytes the same and different bytes differently', () => {
    expect(contentHash(Buffer.from('hello'))).toBe(contentHash(Buffer.from('hello')));
    expect(contentHash(Buffer.from('hello'))).not.toBe(contentHash(Buffer.from('world')));
  });

  test('scopes the canonical key to the project and hash', () => {
    const hash = contentHash(Buffer.from('hello'));

    expect(contentStorageKey({ projectId: 'p1', hash })).toBe(`files/p1/${hash}`);
  });
});
