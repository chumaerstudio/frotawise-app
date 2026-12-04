/**
 * Cache em memória isolado por sessão/empresa/usuário/permissões com
 * deduplicação de requisições concorrentes e invalidação seletiva por domínio.
 *
 * Segurança multi-tenant:
 * - Nunca persiste dados privados em localStorage/sessionStorage.
 * - Qualquer troca de tenant, usuário, permissões ou logout incrementa o epoch,
 *   aborta requisições em voo e limpa integralmente o cache.
 * - Respostas tardias de um epoch anterior são descartadas silenciosamente.
 */

export type CacheDomain =
  | 'vehicles'
  | 'tires'
  | 'chassis'
  | 'fuelings'
  | 'trips'
  | 'maintenances'
  | 'fines'
  | 'fixedCosts'
  | 'finance'
  | 'dashboard'
  | 'company'
  | 'users'
  | 'alerts';

export const ALL_CACHE_DOMAINS: readonly CacheDomain[] = [
  'vehicles',
  'tires',
  'chassis',
  'fuelings',
  'trips',
  'maintenances',
  'fines',
  'fixedCosts',
  'finance',
  'dashboard',
  'company',
  'users',
  'alerts',
] as const;

export const CACHE_TTL_MS = {
  catalog: 180_000, // 3 minutos: veículos, centros de custo, configurações operacionais
  operational: 30_000, // 30 segundos: listagens paginadas operacionais
  financial: 15_000, // 15 segundos: consultas financeiras (invalidadas imediatamente em mutações)
} as const;

export interface CacheSessionScope {
  tenantId: string;
  userId: string;
  permissionFingerprint: string;
}

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
  staleTimeMs: number;
  domains: readonly CacheDomain[];
  epoch: number;
}

interface InFlightRequest<T = unknown> {
  promise: Promise<T>;
  controller: AbortController;
  epoch: number;
  domains: readonly CacheDomain[];
}

export class StaleSessionError extends Error {
  constructor() {
    super('Resposta descartada por mudança de sessão.');
    this.name = 'StaleSessionError';
  }
}

const MAX_CACHE_ENTRIES = 250;

export function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map(stableSerialize).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '')
    .sort();
  return '{' + keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',') + '}';
}

export function buildPermissionFingerprint(
  role?: string | null,
  capabilities?: Record<string, boolean> | null
): string {
  const rolePart = role || 'ANON';
  if (!capabilities) return rolePart;
  const enabled = Object.keys(capabilities)
    .filter((k) => Boolean(capabilities[k]))
    .sort()
    .join(',');
  return `${rolePart}:${enabled}`;
}

export function domainsForMutation(method: string, path: string): CacheDomain[] {
  const clean = path.split('?')[0].toLowerCase();
  if (clean.startsWith('/veiculos')) {
    return ['vehicles', 'chassis', 'alerts', 'dashboard'];
  }
  if (clean.startsWith('/pneus')) {
    // Recapagem / exclusão / edição podem impactar reformas no Financeiro; montagem atualiza chassi e alertas.
    return ['tires', 'chassis', 'alerts', 'dashboard', 'vehicles', 'finance'];
  }
  if (clean.startsWith('/abastecimentos')) {
    return ['fuelings', 'vehicles', 'trips', 'finance', 'alerts', 'dashboard'];
  }
  if (clean.startsWith('/viagens')) {
    return ['trips', 'vehicles', 'finance', 'alerts', 'dashboard'];
  }
  if (clean.startsWith('/manutencoes')) {
    return ['maintenances', 'vehicles', 'finance', 'alerts', 'dashboard'];
  }
  if (clean.startsWith('/multas')) {
    return ['fines', 'finance', 'dashboard'];
  }
  if (clean.startsWith('/custos-fixos')) {
    return ['fixedCosts', 'finance', 'dashboard'];
  }
  if (clean.startsWith('/financeiro')) {
    return ['finance', 'dashboard', 'fines', 'fixedCosts'];
  }
  if (clean.startsWith('/usuarios')) {
    return ['users'];
  }
  if (
    clean.startsWith('/empresa') ||
    clean.startsWith('/centros-custo') ||
    clean.startsWith('/malha') ||
    clean.startsWith('/preventivas')
  ) {
    return ['company', 'tires', 'alerts', 'dashboard', 'vehicles'];
  }
  if (clean.startsWith('/onboarding')) {
    return [...ALL_CACHE_DOMAINS];
  }
  void method;
  return [...ALL_CACHE_DOMAINS];
}

type InvalidationListener = (domains: ReadonlySet<CacheDomain>) => void;

export class ScopedQueryCache {
  private scope: CacheSessionScope | null = null;
  private epoch = 0;
  private entries = new Map<string, CacheEntry>();
  private inFlight = new Map<string, InFlightRequest>();
  private listeners = new Set<InvalidationListener>();

  getEpoch(): number {
    return this.epoch;
  }

  getScope(): CacheSessionScope | null {
    return this.scope;
  }

  setSessionScope(next: CacheSessionScope | null): void {
    if (
      next &&
      this.scope &&
      next.tenantId === this.scope.tenantId &&
      next.userId === this.scope.userId &&
      next.permissionFingerprint === this.scope.permissionFingerprint
    ) {
      return;
    }
    this.clearAll();
    this.scope = next ? { ...next } : null;
  }

  buildKey(resource: string, params?: Record<string, unknown>): string {
    const tenant = this.scope?.tenantId ?? 'anon';
    const user = this.scope?.userId ?? 'anon';
    const perms = this.scope?.permissionFingerprint ?? 'none';
    return `${tenant}::${user}::${perms}::${resource}::${stableSerialize(params ?? {})}`;
  }

  getFresh<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry || entry.epoch !== this.epoch) return undefined;
    if (Date.now() - entry.updatedAt > entry.staleTimeMs) return undefined;
    return entry.data as T;
  }

  getAny<T>(key: string): { data: T; isStale: boolean; updatedAt: number } | undefined {
    const entry = this.entries.get(key);
    if (!entry || entry.epoch !== this.epoch) return undefined;
    return {
      data: entry.data as T,
      isStale: Date.now() - entry.updatedAt > entry.staleTimeMs,
      updatedAt: entry.updatedAt,
    };
  }

  set<T>(
    key: string,
    data: T,
    domains: readonly CacheDomain[],
    staleTimeMs: number,
    expectedEpoch?: number
  ): boolean {
    if (expectedEpoch !== undefined && expectedEpoch !== this.epoch) {
      return false;
    }
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) this.entries.delete(oldestKey);
    }
    this.entries.set(key, {
      data,
      updatedAt: Date.now(),
      staleTimeMs,
      domains,
      epoch: this.epoch,
    });
    return true;
  }

  async fetch<T>(options: {
    resource: string;
    params?: Record<string, unknown>;
    domains: readonly CacheDomain[];
    staleTimeMs: number;
    force?: boolean;
    fetcher: (signal: AbortSignal) => Promise<T>;
  }): Promise<T> {
    const key = this.buildKey(options.resource, options.params);
    const capturedEpoch = this.epoch;

    if (!options.force) {
      const fresh = this.getFresh<T>(key);
      if (fresh !== undefined) {
        return fresh;
      }
    }

    const existing = this.inFlight.get(key);
    if (existing && existing.epoch === capturedEpoch && !options.force) {
      return existing.promise as Promise<T>;
    }

    const controller = new AbortController();
    const promise = (async () => {
      try {
        const result = await options.fetcher(controller.signal);
        if (capturedEpoch !== this.epoch || controller.signal.aborted) {
          throw new StaleSessionError();
        }
        this.set(key, result, options.domains, options.staleTimeMs, capturedEpoch);
        return result;
      } finally {
        const current = this.inFlight.get(key);
        if (current && current.controller === controller) {
          this.inFlight.delete(key);
        }
      }
    })();

    this.inFlight.set(key, {
      promise,
      controller,
      epoch: capturedEpoch,
      domains: options.domains,
    });
    return promise;
  }

  invalidateDomains(domains: readonly CacheDomain[]): void {
    const target = new Set<CacheDomain>(domains);
    if (target.size === 0) return;

    for (const [key, entry] of this.entries.entries()) {
      if (entry.domains.some((d) => target.has(d))) {
        this.entries.delete(key);
      }
    }
    for (const [key, req] of this.inFlight.entries()) {
      if (req.domains.some((d) => target.has(d))) {
        req.controller.abort();
        this.inFlight.delete(key);
      }
    }
    for (const listener of this.listeners) {
      listener(target);
    }
  }

  clearAll(): void {
    this.epoch += 1;
    for (const req of this.inFlight.values()) {
      req.controller.abort();
    }
    this.inFlight.clear();
    this.entries.clear();
    const allSet = new Set<CacheDomain>(ALL_CACHE_DOMAINS);
    for (const listener of this.listeners) {
      listener(allSet);
    }
  }

  subscribe(listener: InvalidationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  size(): number {
    return this.entries.size;
  }
}

export const queryCache = new ScopedQueryCache();
