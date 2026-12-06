import { useRef, useState, useCallback } from 'react';
import { createInFlightLock, type GuardedRunResult } from '@/lib/actionGuard';

export function useInFlightLock() {
  const lockRef = useRef(createInFlightLock());
  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});

  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<T>): Promise<GuardedRunResult<T>> => {
      if (lockRef.current.isBusy(key)) {
        return { executed: false };
      }
      setBusyKeys((prev) => ({ ...prev, [key]: true }));
      try {
        return await lockRef.current.run(key, fn);
      } finally {
        setBusyKeys((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    []
  );

  const isBusy = useCallback((key: string) => !!busyKeys[key], [busyKeys]);

  return { run, isBusy, lock: lockRef.current };
}
