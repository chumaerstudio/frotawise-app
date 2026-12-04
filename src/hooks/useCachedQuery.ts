'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { queryCache, StaleSessionError, type CacheDomain } from '@/lib/queryCache';
import { useQueryPrefetch } from './useQueryPrefetch';
import { friendlyError } from '@/lib/errors';

export interface UseCachedQueryOptions<T> {
  resource: string;
  params?: Record<string, unknown>;
  domains: readonly CacheDomain[];
  staleTimeMs: number;
  enabled?: boolean;
  keepPreviousData?: boolean;
  revalidateOnFocus?: boolean;
  fetcher: (signal: AbortSignal) => Promise<T>;
  errorFallback?: string;
  prefetchPage?: (params: Record<string, unknown>, signal: AbortSignal) => Promise<T>;
}
export interface UseCachedQueryResult<T> {
  data: T | null;
  error: string | null;
  isLoading: boolean;
  isFetching: boolean;
  refetch: (force?: boolean) => Promise<void>;
  setData: (data: T) => void;
}

export function useCachedQuery<T>(options: UseCachedQueryOptions<T>): UseCachedQueryResult<T> {
  const { resource, params, enabled = true, revalidateOnFocus = true } = options;
  const key = queryCache.buildKey(resource, params);
  const epoch = queryCache.getEpoch();
  const current = useRef({ options, key, epoch, enabled });
  current.current = { options, key, epoch, enabled };
  const sequence = useRef(0);
  const [state, setState] = useState<{ key: string; epoch: number; data: T | null; error: string | null; fetching: boolean } | null>(null);
  const execute = useCallback(async (force = false) => {
    const snapshot = current.current;
    const seq = ++sequence.current;
    if (!snapshot.enabled || !queryCache.getScope() || snapshot.epoch !== queryCache.getEpoch()) return;
    const cached = queryCache.getAny<T>(snapshot.key);
    const valid = () => seq === sequence.current && current.current.key === snapshot.key &&
      current.current.enabled && queryCache.getEpoch() === snapshot.epoch;
    setState({ key: snapshot.key, epoch: snapshot.epoch, data: cached?.data ?? null, error: null, fetching: !cached || cached.isStale || force });
    if (!force && cached && !cached.isStale) return;
    try {
      const data = await queryCache.fetch({ ...snapshot.options, fetcher: snapshot.options.fetcher, force });
      if (valid()) setState({ key: snapshot.key, epoch: snapshot.epoch, data, error: null, fetching: false });
    } catch (err) {
      if (!valid() || err instanceof StaleSessionError) return;
      setState({ key: snapshot.key, epoch: snapshot.epoch, data: cached?.data ?? null,
        error: friendlyError(err, snapshot.options.errorFallback), fetching: false });
    }
  }, []);
  useEffect(() => {
    void execute();
    const invalidate = () => { sequence.current++; };
    return invalidate;
  }, [key, epoch, enabled, execute]);
  const domainsKey = options.domains.join('|');
  useEffect(() => queryCache.subscribe(domains => {
    if (current.current.options.domains.some(d => domains.has(d))) void execute(true);
  }), [domainsKey, execute]);
  useEffect(() => {
    if (!enabled || !revalidateOnFocus) return;
    const focus = () => { void execute(); };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [enabled, revalidateOnFocus, execute]);
  const setData = useCallback((data: T) => {
    sequence.current++;
    const snapshot = current.current;
    queryCache.set(snapshot.key, data, snapshot.options.domains, snapshot.options.staleTimeMs, snapshot.epoch);
    setState({ key: snapshot.key, epoch: snapshot.epoch, data, error: null, fetching: false });
  }, []);
  const matching = state?.key === key && state.epoch === epoch ? state : null;
  const cached = enabled ? queryCache.getAny<T>(key) : undefined;
  const data = enabled ? matching?.data ?? cached?.data ?? null : null;
  const error = enabled ? matching?.error ?? null : null;
  const pagination = (data as { pagination?: { hasNext: boolean } } | null)?.pagination;
  const nextParams = params && typeof params.page === 'number' ? { ...params, page: params.page + 1 } : null;
  useQueryPrefetch(enabled && !!data && !matching?.fetching && !!pagination?.hasNext && !!nextParams, nextParams && options.prefetchPage ? [{
    resource, params: nextParams, domains: options.domains, staleTimeMs: options.staleTimeMs,
    fetcher: (signal: AbortSignal) => options.prefetchPage!(nextParams, signal),
  }] : []);
  return { data, error, isLoading: enabled && data === null && !error,
    isFetching: enabled && (matching?.fetching ?? !cached), refetch: execute, setData };
}
