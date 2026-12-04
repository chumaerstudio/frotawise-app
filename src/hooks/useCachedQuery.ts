'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  queryCache,
  StaleSessionError,
  type CacheDomain,
} from '@/lib/queryCache';
import { friendlyError } from '@/lib/errors';

export interface UseCachedQueryOptions<T> {
  resource: string;
  params?: Record<string, unknown>;
  domains: readonly CacheDomain[];
  staleTimeMs: number;
  enabled?: boolean;
  /**
   * Quando true, mantém os dados anteriores visíveis enquanto pagina/filtra para evitar flash.
   * Para telas financeiras sensíveis ao período/CC, mantenha false para nunca exibir valores de outro período.
   */
  keepPreviousData?: boolean;
  revalidateOnFocus?: boolean;
  fetcher: (signal: AbortSignal) => Promise<T>;
  errorFallback?: string;
}

export interface UseCachedQueryResult<T> {
  data: T | null;
  error: string | null;
  isLoading: boolean;
  isFetching: boolean;
  refetch: (force?: boolean) => Promise<void>;
}

export function useCachedQuery<T>({
  resource,
  params,
  domains,
  staleTimeMs,
  enabled = true,
  keepPreviousData = true,
  revalidateOnFocus = true,
  fetcher,
  errorFallback = 'Não foi possível carregar os dados.',
}: UseCachedQueryOptions<T>): UseCachedQueryResult<T> {
  const domainsKey = domains.join('|');
  const stableDomains = useMemo(() => domains, [domainsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const cacheKey = queryCache.buildKey(resource, params);
  const cachedInit = enabled ? queryCache.getAny<T>(cacheKey) : undefined;

  const [data, setData] = useState<T | null>(cachedInit ? cachedInit.data : null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled && !cachedInit);
  const [isFetching, setIsFetching] = useState<boolean>(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const requestSeq = useRef(0);
  const lastScopeKey = useRef(cacheKey);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(
    async (force = false) => {
      if (!enabled) {
        setIsLoading(false);
        setIsFetching(false);
        return;
      }

      const key = queryCache.buildKey(resource, paramsRef.current);
      const cached = queryCache.getAny<T>(key);

      if (!force && cached && !cached.isStale) {
        setData(cached.data);
        setError(null);
        setIsLoading(false);
        setIsFetching(false);
        return;
      }

      const seq = ++requestSeq.current;
      const epochAtStart = queryCache.getEpoch();

      if (cached) {
        setData(cached.data);
        setIsLoading(false);
      } else if (!keepPreviousData || lastScopeKey.current !== key) {
        if (!keepPreviousData) {
          setData(null);
          setIsLoading(true);
        } else {
          setIsLoading((prev) => prev);
        }
      }
      lastScopeKey.current = key;
      setIsFetching(true);
      setError(null);

      try {
        const result = await queryCache.fetch<T>({
          resource,
          params: paramsRef.current,
          domains: stableDomains,
          staleTimeMs,
          force,
          fetcher: (signal) => fetcherRef.current(signal),
        });
        if (!mountedRef.current || seq !== requestSeq.current || epochAtStart !== queryCache.getEpoch()) {
          return;
        }
        setData(result);
        setError(null);
      } catch (err: unknown) {
        if (err instanceof StaleSessionError) return;
        const isCanceled =
          (err as { name?: string; code?: string })?.name === 'AbortError' ||
          (err as { name?: string; code?: string })?.name === 'CanceledError' ||
          (err as { code?: string })?.code === 'ERR_CANCELED';
        if (isCanceled || !mountedRef.current || seq !== requestSeq.current || epochAtStart !== queryCache.getEpoch()) {
          return;
        }
        setError(friendlyError(err, errorFallback));
        if (!keepPreviousData) {
          setData(null);
        }
      } finally {
        if (mountedRef.current && seq === requestSeq.current) {
          setIsLoading(false);
          setIsFetching(false);
        }
      }
    },
    [enabled, resource, stableDomains, staleTimeMs, keepPreviousData, errorFallback]
  );

  // Dispara busca inicial e sempre que chave/enabled mudar
  useEffect(() => {
    if (!enabled) {
      setData(null);
      setError(null);
      setIsLoading(false);
      setIsFetching(false);
      return;
    }
    const cached = queryCache.getAny<T>(cacheKey);
    if (cached) {
      setData(cached.data);
      setError(null);
      setIsLoading(false);
      if (cached.isStale) {
        void execute(false);
      }
    } else {
      if (!keepPreviousData) {
        setData(null);
        setIsLoading(true);
      }
      void execute(false);
    }
  }, [cacheKey, enabled, execute, keepPreviousData]);

  // Revalida automaticamente quando algum domínio relevante é invalidado
  useEffect(() => {
    if (!enabled) return;
    return queryCache.subscribe((invalidated) => {
      if (stableDomains.some((d) => invalidated.has(d))) {
        void execute(true);
      }
    });
  }, [enabled, stableDomains, execute]);

  // Revalida ao recuperar foco da janela se o dado estiver vencido
  useEffect(() => {
    if (!enabled || !revalidateOnFocus || typeof window === 'undefined') return;
    const onFocus = () => {
      const key = queryCache.buildKey(resource, paramsRef.current);
      const cached = queryCache.getAny<T>(key);
      if (!cached || cached.isStale) {
        void execute(false);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [enabled, revalidateOnFocus, resource, execute]);

  const refetch = useCallback(async (force = true) => {
    await execute(force);
  }, [execute]);

  return { data, error, isLoading, isFetching, refetch };
}
