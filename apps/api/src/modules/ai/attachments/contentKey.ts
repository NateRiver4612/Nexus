import { createHash } from 'node:crypto';

/** Hex SHA-256 of the uploaded bytes; identical files hash to the same value. */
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
