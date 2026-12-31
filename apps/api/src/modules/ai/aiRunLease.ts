import { eq } from 'drizzle-orm';

import { aiRuns, type Db, type DbTransaction } from '@nexus/db';

import { acquireRedisLease } from '../../redis-lock';

// Longer than the AI worker's job lock, so a redelivered job waits for a live attempt instead of
// double-calling. Kept short because this is also how long a crashed run stays blocked.
const RUN_LEASE_TTL_MS = 90 * 1000;
// Long enough for the longest run (AI_RUN_TIMEOUT_MS ceiling is 5 minutes); renewal stops after
// this so a hung process eventually frees the run.
const RUN_LEASE_MAX_HOLD_MS = 30 * 60 * 1000;
const RUN_LEASE_RETRY_MS = 1_000;
const RUN_LEASE_KEY_PREFIX = 'lock:ai-run:';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const runLeaseKey = (runId: string) => `${RUN_LEASE_KEY_PREFIX}${runId}`;

// Leases this process is running work under, so shutdown can free them.
const heldLeases = new Set<Awaited<ReturnType<typeof acquireRedisLease>>>();

export async function releaseHeldAiRunLeases() {
  await Promise.all([...heldLeases].map((lease) => lease.release()));
}

/** Thrown by stale attempts that lost the lease; they must not write partial results. */
export class AiRunLeaseLostError extends Error {
  constructor() {
    super('AI run lease was lost; another attempt owns this run.');
    this.name = 'AiRunLeaseLostError';
  }
}

export type AiRunLease = {
  /** Opens a transaction and asserts ownership as its first statement. */
  transaction: <T>(write: (tx: DbTransaction) => Promise<T>) => Promise<T>;
};

function acquireRunLease(runId: string) {
  return acquireRedisLease({
    key: runLeaseKey(runId),
    ttlMs: RUN_LEASE_TTL_MS,
    maxHoldMs: RUN_LEASE_MAX_HOLD_MS,
  });
}

/** True while another live attempt holds the run's lease. */
export async function isAiRunLeaseHeld(runId: string): Promise<boolean> {
  try {
    const lease = await acquireRunLease(runId);
    if (!lease.acquired) return true;
    await lease.release();
    return false;
  } catch {
    // Can't prove another attempt owns it; let the normal failure path update the run.
    return false;
  }
}

type RunStatus = (typeof aiRuns.$inferSelect)['status'];

async function getRunStatus(db: Db, runId: string): Promise<RunStatus | undefined> {
  const rows = await db
    .select({ status: aiRuns.status })
    .from(aiRuns)
    .where(eq(aiRuns.id, runId))
    .limit(1);
  return rows[0]?.status;
}

// A missing run (undefined) counts as terminal too: there is nothing left to run or write.
const isTerminal = (status: RunStatus | undefined) =>
  !status || status === 'completed' || status === 'failed';

/**
 * Runs `fn` as the single active attempt for an AI run. A concurrent attempt waits until the
 * lease frees (or the run reaches a terminal status, in which case it skips the work) — so a
 * stall re-delivery doesn't call providers twice or overwrite the finished result.
 */
export async function withAiRunLease<T>({
  db,
  runId,
  fn,
}: {
  db: Db;
  runId: string;
  fn: (lease: AiRunLease) => Promise<T>;
}): Promise<{ ran: boolean; value?: T }> {
  for (;;) {
    const lease = await acquireRunLease(runId);

    if (lease.acquired) {
      heldLeases.add(lease);
      try {
        if (isTerminal(await getRunStatus(db, runId))) return { ran: false };

        const assertHeld = async () => {
          if (!(await lease.isHeld())) throw new AiRunLeaseLostError();
        };
        const session: AiRunLease = {
          transaction: (write) =>
            db.transaction(async (tx) => {
              // A token mismatch throws AiRunLeaseLostError, so write() never runs and the tx rolls back.
              await assertHeld();
              return write(tx);
            }),
        };

        return { ran: true, value: await fn(session) };
      } finally {
        heldLeases.delete(lease);
        await lease.release();
      }
    }

    // Lease busy: the holder may have finished while we waited, so re-check before sleeping again.
    if (isTerminal(await getRunStatus(db, runId))) return { ran: false };
    await sleep(RUN_LEASE_RETRY_MS);
  }
}
