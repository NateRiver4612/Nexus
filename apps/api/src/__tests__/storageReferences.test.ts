import { describe, expect, test } from 'bun:test';

import { unreferencedStorageKeys } from '../storage-references';

describe('unreferencedStorageKeys', () => {
  test('keeps only keys with no remaining reference and dedupes', () => {
    expect(
      unreferencedStorageKeys({
        keys: ['a', 'b', 'a', 'c'],
        referenced: new Set(['b']),
      }),
    ).toEqual(['a', 'c']);
  });

  test('returns nothing when every key is still referenced', () => {
    expect(unreferencedStorageKeys({ keys: ['a'], referenced: new Set(['a']) })).toEqual([]);
  });
});
