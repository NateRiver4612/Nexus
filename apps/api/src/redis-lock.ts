import { randomUUID } from 'node:crypto';

import { getRedis } from './redis';

const DEFAULT_OP_TIMEOUT_MS = 1_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('redis operation timed out')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function releaseLease(key: string, token: string, opTimeoutMs: number) {
  // Only the holder may release; compare-and-delete avoids dropping someone else's lock.
  await withTimeout(
    getRedis().eval(
      `
        if redis.call('get', KEYS[1]) == ARGV[1]
            then return redis.call('del', KEYS[1])
        else return 0
        end
      `,
      1,
      key,
      token,
    ),
    opTimeoutMs,
  );
}

async function renewLease(key: string, token: string, ttlMs: number, opTimeoutMs: number) {
  // Extend the TTL only while we still own the lock; false means it expired or was taken.
  const renewed = await withTimeout(
    getRedis().eval(
      `
        if redis.call('get', KEYS[1]) == ARGV[1]
            then return redis.call('pexpire', KEYS[1], ARGV[2])
        else return 0
        end
      `,
      1,
      key,
      token,
      String(ttlMs),
    ),
    opTimeoutMs,
  );
  return Number(renewed) === 1;
}

async function isLeaseHeld(key: string, token: string, opTimeoutMs: number) {
  const current = await withTimeout(getRedis().get(key), opTimeoutMs);
  // null = expired/released; another owner's token = taken; only our token means we still hold it.
  return current === token;
}

export type RedisLeaseErrorStage = 'renew' | 'release';

export type RedisLease = {
  acquired: boolean;
  /** True while the Redis key still carries this lease's token. */
  isHeld: () => Promise<boolean>;
  /** Compare-and-delete; safe to call more than once. */
  release: () => Promise<void>;
};

const notAcquiredLease: RedisLease = {
  acquired: false,
  isHeld: async () => false,
  release: async () => {},
};

/**
 * Tries once to take a Redis lease key (`SET NX PX` with a unique token), renewing the TTL
 * while it is held. Acquisition throws on Redis errors so the caller can choose whether to
 * retry or proceed; renewal and release errors only report via `onError`.
 *
 * Use `withRedisLease` unless the caller needs to own the acquire wait loop (e.g. stop waiting
 * when the protected row reaches a terminal state).
 */
export async function acquireRedisLease({
  key,
  ttlMs,
  maxHoldMs = Number.POSITIVE_INFINITY,
  renewIntervalMs = ttlMs / 3,
  opTimeoutMs = DEFAULT_OP_TIMEOUT_MS,
  onError,
}: {
  key: string;
  ttlMs: number;
  /** Renewal stops after this hold time so a hung operation still frees the key. */
  maxHoldMs?: number;
  renewIntervalMs?: number;
  opTimeoutMs?: number;
  onError?: (stage: RedisLeaseErrorStage, error: unknown) => void;
}): Promise<RedisLease> {
  const token = randomUUID();
  // NX returns 'OK' when this caller took the key; if another holder already has it,
  // Redis returns null and leaves the existing key alone.
  const result = await withTimeout(getRedis().set(key, token, 'PX', ttlMs, 'NX'), opTimeoutMs);
  if (result !== 'OK') return notAcquiredLease;

  const startedAt = Date.now();
  let released = false;
  let renewTimer: ReturnType<typeof setInterval> | undefined;

  renewTimer = setInterval(() => {
    if (released) return;
    if (Date.now() - startedAt >= maxHoldMs) {
      clearInterval(renewTimer);
      return;
    }
    void renewLease(key, token, ttlMs, opTimeoutMs)
      .then((renewed) => {
        // We lost the lease (expired or taken); stop trying to renew it.
        if (!renewed && renewTimer) clearInterval(renewTimer);
      })
      .catch((error) => onError?.('renew', error));
  }, renewIntervalMs);
  renewTimer.unref?.();

  const release = async () => {
    if (released) return;
    released = true;
    if (renewTimer) {
      clearInterval(renewTimer);
      renewTimer = undefined;
    }
    await releaseLease(key, token, opTimeoutMs).catch((error) => onError?.('release', error));
  };

  return {
    acquired: true,
    isHeld: async () => {
      if (released) return false;
      // Fail closed on a Redis error: an unverifiable owner must not assume it still holds the lease.
      try {
        return await isLeaseHeld(key, token, opTimeoutMs);
      } catch {
        return false;
      }
    },
    release,
  };
}

/**
 * Runs `fn` while holding a Redis lease, retrying acquisition until `acquireTimeoutMs`.
 * Returns `{ acquired, value }`; when the lease can't be taken and `requireLock` is true,
 * `fn` is skipped. `requireLock: false` still runs `fn` unguarded.
 */
export async function withRedisLease<T>({
  key,
  ttlMs,
  maxHoldMs,
  opTimeoutMs,
  acquireTimeoutMs,
  retryMs = 50,
  requireLock = true,
  onError,
  fn,
}: {
  key: string;
  ttlMs: number;
  maxHoldMs?: number;
  opTimeoutMs?: number;
  acquireTimeoutMs: number;
  retryMs?: number;
  requireLock?: boolean;
  onError?: (stage: 'acquire' | RedisLeaseErrorStage, error: unknown) => void;
  fn: (lease: RedisLease) => Promise<T>;
}): Promise<{ acquired: boolean; value: T | undefined }> {
  const deadline = Date.now() + acquireTimeoutMs;
  let lease: RedisLease | null = null;

  try {
    while (Date.now() < deadline) {
      const candidate = await acquireRedisLease({ key, ttlMs, maxHoldMs, opTimeoutMs, onError });
      if (candidate.acquired) {
        lease = candidate;
        break;
      }
      await sleep(retryMs);
    }
  } catch (error) {
    onError?.('acquire', error);
  }

  if (!lease) {
    if (requireLock) return { acquired: false, value: undefined };
    // Callers may still pass a lease handle so unguarded runs share the same signature.
    return { acquired: false, value: await fn(notAcquiredLease) };
  }

  try {
    return { acquired: true, value: await fn(lease) };
  } finally {
    await lease.release();
  }
}
