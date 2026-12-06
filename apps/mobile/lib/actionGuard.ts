export type GuardedRunResult<T> =
  | { executed: true; value: T }
  | { executed: false };

export interface InFlightLock {
  isBusy: (key?: string) => boolean;
  run: <T>(key: string, fn: () => Promise<T>) => Promise<GuardedRunResult<T>>;
}

/**
 * Synchronous in-flight mutex keyed by action identifier so rapid double-taps
 * cannot launch duplicate mutations before React re-renders.
 */
export function createInFlightLock(): InFlightLock {
  const active = new Set<string>();
  return {
    isBusy(key = 'default') {
      return active.has(key);
    },
    async run<T>(key: string, fn: () => Promise<T>): Promise<GuardedRunResult<T>> {
      if (active.has(key)) {
        return { executed: false };
      }
      active.add(key);
      try {
        const value = await fn();
        return { executed: true, value };
      } finally {
        active.delete(key);
      }
    },
  };
}

export const OFFLINE_WRITE_ERROR =
  'You appear to be offline. Your input has been kept — reconnect and tap Retry.';

export interface WriteExecutionOptions<T> {
  key: string;
  lock: InFlightLock;
  isConnected: boolean;
  refreshNetwork?: () => Promise<void>;
  execute: () => Promise<{ data: T | null; error: string | null }>;
}

export type SafeWriteOutcome<T> =
  | { status: 'ignored_in_flight' }
  | { status: 'offline'; error: string }
  | { status: 'error'; error: string }
  | { status: 'success'; data: T | null };

/**
 * Executes a write mutation with synchronous duplicate-tap protection and
 * explicit offline handling so form inputs stay intact and callers can offer retry.
 */
export async function executeSafeWrite<T>(
  opts: WriteExecutionOptions<T>
): Promise<SafeWriteOutcome<T>> {
  const runResult = await opts.lock.run(opts.key, async () => {
    if (!opts.isConnected) {
      if (opts.refreshNetwork) {
        await opts.refreshNetwork().catch(() => {});
      }
      return { status: 'offline' as const, error: OFFLINE_WRITE_ERROR };
    }
    const res = await opts.execute();
    if (res.error) {
      return { status: 'error' as const, error: res.error };
    }
    return { status: 'success' as const, data: res.data };
  });

  if (!runResult.executed) {
    return { status: 'ignored_in_flight' };
  }
  return runResult.value;
}
