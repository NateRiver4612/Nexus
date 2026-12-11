import { inArray } from 'drizzle-orm';

import { conversationAttachments, knowledgeSources, type Db } from '@nexus/db';

/**
 * Subset of `keys` still referenced by a chat attachment or a knowledge source. Uploads are
 * content-addressed, so several rows can share one S3 object; a delete may only remove the
 * bytes once nothing else points at them.
 */
export async function referencedStorageKeys({
  db,
  keys,
}: {
  db: Db;
  keys: string[];
}): Promise<Set<string>> {
  if (keys.length === 0) return new Set();

  const [attachments, sources] = await Promise.all([
    db
      .select({ key: conversationAttachments.storageKey })
      .from(conversationAttachments)
      .where(inArray(conversationAttachments.storageKey, keys)),
    db
      .select({ key: knowledgeSources.storageKey })
      .from(knowledgeSources)
      .where(inArray(knowledgeSources.storageKey, keys)),
  ]);

  return new Set(
    [...attachments, ...sources].map((row) => row.key).filter((key): key is string => key !== null),
  );
}

/** Keys with no remaining reference, deduped. Callers may delete those objects. */
export function unreferencedStorageKeys({
  keys,
  referenced,
}: {
  keys: string[];
  referenced: Set<string>;
}): string[] {
  return [...new Set(keys)].filter((key) => !referenced.has(key));
}
