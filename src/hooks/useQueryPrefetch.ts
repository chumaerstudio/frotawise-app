'use client';

import { useEffect, useRef } from 'react';
import { queryCache, stableSerialize, type CacheDomain } from '@/lib/queryCache';

export interface PrefetchQuery {
  resource: string;
  params: Record<string, unknown>;
  domains: readonly CacheDomain[];
  staleTimeMs: number;
  fetcher: (signal: AbortSignal) => Promise<unknown>;
}

/** One background request at a time, after the active query settles and filters stabilize. */
export function useQueryPrefetch(ready: boolean, queries: PrefetchQuery[]) {
  const latest = useRef(queries);
  latest.current = queries;
  const identity = stableSerialize(queries.map(({ resource, params }) => ({ resource, params })));
  const epoch = queryCache.getEpoch();
  useEffect(() => {
    if (!ready || !queryCache.getScope()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        for (const query of latest.current) {
          if (cancelled || epoch !== queryCache.getEpoch() || !queryCache.getScope()) return;
          try { await queryCache.fetch(query); } catch { /* Foreground queries report their own errors. */ }
        }
      })();
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [ready, identity, epoch]);
}
