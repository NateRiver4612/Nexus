import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

const store = new Map<string, string>();
const state = { failGet: false };

const fakeRedis = {
  async set(key: string, value: string) {
    if (store.has(key)) return null;
    store.set(key, value);
    return 'OK';
  },
  async get(key: string) {
    if (state.failGet) throw new Error('redis down');
    return store.get(key) ?? null;
  },
  async eval(script: string, _numKeys: number, key: string, token: string) {
    if (script.includes('pexpire')) {
      return store.get(key) === token ? 1 : 0;
    }
    if (store.get(key) === token) {
      store.delete(key);
      return 1;
    }
    return 0;
  },
};

mock.module('../redis', () => ({ getRedis: () => fakeRedis }));

const { acquireRedisLease, withRedisLease } = await import('../redis-lock');

afterAll(() => {
  mock.restore();
});

beforeEach(() => {
  store.clear();
  state.failGet = false;
});

describe('redis lease', () => {
  test('holds the key until released, then reports it is no longer held', async () => {
    const lease = await acquireRedisLease({ key: 'lock:test:1', ttlMs: 30_000 });

    expect(lease.acquired).toBe(true);
    expect(await lease.isHeld()).toBe(true);

    await lease.release();
    expect(await lease.isHeld()).toBe(false);
    expect(store.has('lock:test:1')).toBe(false);
  });

  test('a second caller cannot take a held key and cannot release the holder’s lease', async () => {
    const first = await acquireRedisLease({ key: 'lock:test:2', ttlMs: 30_000 });
    const second = await acquireRedisLease({ key: 'lock:test:2', ttlMs: 30_000 });

    expect(second.acquired).toBe(false);
    await second.release();
    expect(await first.isHeld()).toBe(true);

    await first.release();
  });

  test('detects a lost lease and leaves someone else’s key intact on release', async () => {
    const lease = await acquireRedisLease({ key: 'lock:test:3', ttlMs: 30_000 });

    // Simulate expiry followed by another holder taking the key.
    store.set('lock:test:3', 'other-holder');
    expect(await lease.isHeld()).toBe(false);

    await lease.release();
    expect(store.get('lock:test:3')).toBe('other-holder');
  });

  test('fails closed when ownership cannot be checked', async () => {
    const lease = await acquireRedisLease({ key: 'lock:test:4', ttlMs: 30_000 });

    state.failGet = true;
    expect(await lease.isHeld()).toBe(false);

    state.failGet = false;
    await lease.release();
  });

  test('withRedisLease skips fn when busy and requireLock is true', async () => {
    const held = await acquireRedisLease({ key: 'lock:test:5', ttlMs: 30_000 });
    let calls = 0;

    const result = await withRedisLease({
      key: 'lock:test:5',
      ttlMs: 30_000,
      acquireTimeoutMs: 10,
      retryMs: 2,
      fn: async () => {
        calls += 1;
        return 'ran';
      },
    });

    expect(result).toEqual({ acquired: false, value: undefined });
    expect(calls).toBe(0);
    await held.release();
  });

  test('withRedisLease still runs fn unguarded when requireLock is false', async () => {
    const held = await acquireRedisLease({ key: 'lock:test:6', ttlMs: 30_000 });

    const result = await withRedisLease({
      key: 'lock:test:6',
      ttlMs: 30_000,
      acquireTimeoutMs: 10,
      retryMs: 2,
      requireLock: false,
      fn: async () => 'ran',
    });

    expect(result).toEqual({ acquired: false, value: 'ran' });
    await held.release();
  });

  test('withRedisLease runs with the lease and releases it afterwards', async () => {
    const result = await withRedisLease({
      key: 'lock:test:7',
      ttlMs: 30_000,
      acquireTimeoutMs: 50,
      fn: async (lease) => {
        expect(await lease.isHeld()).toBe(true);
        return 42;
      },
    });

    expect(result).toEqual({ acquired: true, value: 42 });
    expect(store.has('lock:test:7')).toBe(false);
  });
});
