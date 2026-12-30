import { createHash } from 'node:crypto';

import type { Db } from '@nexus/db';

import { deletePdfPreview } from './documents/preview';
import { withRedisLease } from './redis-lock';
import { deleteObject, fetchStoredObject, getObjectSize, putObject } from './storage';
import { referencedStorageKeys } from './storage-references';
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

const LOCK_TTL_MS = 30_000;
const LOCK_ACQUIRE_TIMEOUT_MS = 2_000;
const LOCK_RETRY_MS = 50;
// Extend the TTL well before it runs out, but stop after a cap so a hung op still frees the lock.
const LOCK_MAX_HOLD_MS = 120_000;
// Cap each Redis call so a stalled connection can't hang a request.
const LOCK_OP_TIMEOUT_MS = 1_000;
const LOCK_KEY_PREFIX = 'lock:storage:';

type LockResult<T> = { acquired: boolean; value: T | undefined };

/**
 * Runs `fn` while holding a short-lived Redis lock for one storage key, so two operations on the
 * same file can't overlap — e.g. one pointing a row at the object while another deletes it.
 *
 * Example — the two operations that must take turns on the same key:
 *
 *   // Reuse: point the row at the shared object, writing it first if it isn't there yet.
 *   await withStorageKeyLock(key, async () => {
 *     if ((await getObjectSize(key)) === null) await putObject(key, body, mimeType);
 *     await persistKey(key);
 *   }, { requireLock: false });
 *
 *   // Delete: only remove the object once nothing else still references it.
 *   await withStorageKeyLock(key, async () => {
 *     if (!(await referencedStorageKeys({ db, keys: [key] })).has(key)) await discardObject(key);
 *   });
 *
 * Either order is safe: if reuse goes first, the delete re-reads and sees the new row (keeps the
 * file); if delete goes first, reuse finds the bytes gone and writes them again.
 *
 * The lock lives in Redis (not the database) so we never park a DB connection during the S3 calls.
 * It is best-effort: if Redis is slow or down it reports `acquired: false` instead of throwing.
 *
 * The lock is renewed while `fn` runs so a slow call can't outlive the TTL, but renewal stops after
 * a 2-minute cap so a hung operation still frees the lock instead of holding it forever.
 *
 * `requireLock: false` still runs `fn` when the lock can't be acquired, so uploads are never
 * dropped. `requireLock: true` (default) skips `fn`, so a delete never runs without its guard.
 */
export async function withStorageKeyLock<T>(
  key: string,
  fn: () => Promise<T>,
  { requireLock = true }: { requireLock?: boolean } = {},
): Promise<LockResult<T>> {
  // The shared helper owns the token, NX acquisition, renewal, and compare-and-delete release.
  return withRedisLease({
    key: `${LOCK_KEY_PREFIX}${key}`,
    ttlMs: LOCK_TTL_MS,
    maxHoldMs: LOCK_MAX_HOLD_MS,
    opTimeoutMs: LOCK_OP_TIMEOUT_MS,
    acquireTimeoutMs: LOCK_ACQUIRE_TIMEOUT_MS,
    retryMs: LOCK_RETRY_MS,
    requireLock,
    onError: (stage, error) => {
      if (stage === 'acquire') console.warn(`[storage] could not acquire lock for ${key}`, error);
      else if (stage === 'renew') console.warn(`[storage] could not renew lock for ${key}`, error);
      else console.warn(`[storage] could not release lock for ${key}`, error);
    },
    fn: () => fn(),
  });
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
  const unique = [...new Set(keys)];
  if (unique.length === 0) return;

  await Promise.all(
    unique.map(async (key) => {
      const { acquired } = await withStorageKeyLock(
        key,
        async () => {
          const referenced = await referencedStorageKeys({ db, keys: [key] });
          if (!referenced.has(key)) await discardObject(key);
        },
        {
          // If requireLock is true (default), then if we can't acquire the lock we return {acquired: false} withought running the async function.
          // This is safer than deleting while another operation is still using the object.
          requireLock: true,
        },
      );
      if (!acquired) {
        // Prefer leaking the object over deleting bytes a concurrent reuse just started using.
        console.warn(`[storage] skipped cleanup for ${key}: could not acquire lock`);
      }
    }),
  );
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

  // The key is still derived from the bytes: identical uploads in this project share one object.
  const canonical = contentStorageKey({ projectId, hash: contentHash(body) });
  if (canonical === storageKey) return { body, contentType, storageKey };

  try {
    await withStorageKeyLock(
      canonical,
      async () => {
        // Reuse the existing object when these exact bytes were uploaded before in this project.
        if ((await getObjectSize(canonical)) === null) {
          await putObject(canonical, body, mimeType ?? contentType);
        }
        await persistKey(canonical);
      },
      { requireLock: false },
    );
  } catch (error) {
    // Best-effort: on any storage error keep the original key so the file still works.
    console.warn(`[storage] could not dedupe ${storageKey} to ${canonical}`, error);
    return { body, contentType, storageKey };
  }

  // The old per-upload key is unique to this row; drop it once the row points at the new key.
  await discardUnreferencedObjects({ db, keys: [storageKey] });
  return { body, contentType, storageKey: canonical };
}
