import { createHash } from 'node:crypto';

import type { Db } from '@nexus/db';

import { deletePdfPreview } from './documents/preview';
import { deleteObject, fetchStoredObject, getObjectSize, putObject } from './storage';
import { referencedStorageKeys, unreferencedStorageKeys } from './storage-references';
import { deleteThumbnail } from './thumbnails';

/** Hex SHA-256 of uploaded bytes; identical files hash to the same value. */
export function contentHash(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

/**
 * Canonical, content-addressed object key. Identical uploads within one project share it, so a
 * chat attachment and a knowledge source (or a re-upload) can point at the same S3 object.
 * Project-scoped on purpose: shared bytes must never cross tenant boundaries.
 */
export function contentStorageKey({
  projectId,
  hash,
}: {
  projectId: string;
  hash: string;
}): string {
  return `files/${projectId}/${hash}`;
}

/**
 * Moves an upload to its content-addressed key so identical bytes in the same project share one
 * object. Returns the key to use and, when the move succeeded, the now-redundant per-upload key.
 * Best-effort: on any storage error the caller keeps the original key and the file still works.
 */
export async function relocateToContentKey({
  projectId,
  storageKey,
  mimeType,
  body,
}: {
  projectId: string;
  storageKey: string;
  mimeType: string;
  body: Buffer;
}): Promise<{ key: string; redundantKey?: string }> {
  const canonical = contentStorageKey({ projectId, hash: contentHash(body) });
  if (canonical === storageKey) return { key: storageKey };

  try {
    // Reuse the existing object when the same bytes were uploaded before in this project.
    if ((await getObjectSize(canonical)) === null) await putObject(canonical, body, mimeType);
    return { key: canonical, redundantKey: storageKey };
  } catch (error) {
    console.warn(`[storage] could not dedupe ${storageKey} to ${canonical}`, error);
    return { key: storageKey };
  }
}

/** Best-effort delete of an object plus its derived thumbnail and PDF preview. */
export async function discardObject(key: string): Promise<void> {
  try {
    await deleteObject(key);
    await deleteThumbnail(key);
    await deletePdfPreview(key);
  } catch (error) {
    // Best-effort: a leftover object costs storage only, and must not mask the real outcome.
    console.warn(`[storage] could not delete S3 object ${key}`, error);
  }
}

/**
 * Deletes the given objects only while no attachment or knowledge source still references them.
 * Content-addressed uploads can be shared by several rows, so shared bytes are kept.
 */
export async function discardUnreferencedObjects({
  db,
  keys,
}: {
  db: Db;
  keys: string[];
}): Promise<void> {
  if (keys.length === 0) return;

  const referenced = await referencedStorageKeys({ db, keys });
  const unreferenced = unreferencedStorageKeys({ keys, referenced });
  await Promise.all(unreferenced.map((key) => discardObject(key)));
}

/**
 * Fetches an upload, moves it to its content-addressed key, persists that key on the owning row,
 * then drops the old per-upload copy once nothing else references it. Returns the bytes so the
 * caller can extract without reading the object a second time.
 */
export async function reuseSharedBytes({
  db,
  projectId,
  storageKey,
  mimeType,
  persistKey,
}: {
  db: Db;
  projectId: string;
  storageKey: string;
  mimeType?: string | null;
  /** Persists the canonical key on the owning row before the old copy is dropped. */
  persistKey: (key: string) => Promise<unknown>;
}): Promise<{ body: Buffer; contentType: string; storageKey: string }> {
  const { body, contentType } = await fetchStoredObject(storageKey);
  const { key, redundantKey } = await relocateToContentKey({
    projectId,
    storageKey,
    mimeType: mimeType ?? contentType,
    body,
  });

  if (redundantKey) {
    await persistKey(key);
    await discardUnreferencedObjects({ db, keys: [redundantKey] });
  }

  return { body, contentType, storageKey: key };
}
