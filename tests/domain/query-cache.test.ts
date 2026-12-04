import { describe, expect, it, vi } from 'vitest';
import {
  buildPermissionFingerprint,
  domainsForMutation,
  ScopedQueryCache,
  StaleSessionError,
} from '@/lib/queryCache';

describe('ScopedQueryCache — performance, deduplicação e isolamento multi-tenant', () => {
  it('reutiliza resposta dentro do TTL e evita requisições repetidas', async () => {
    const cache = new ScopedQueryCache();
    cache.setSessionScope({
      tenantId: 'tenant-a',
      userId: 'user-1',
      permissionFingerprint: buildPermissionFingerprint('ADMIN', { canAccessDashboard: true }),
    });

    const fetcher = vi.fn(async () => ({ items: [1, 2, 3] }));
    const first = await cache.fetch({
      resource: 'veiculos:paginado',
      params: { page: 1, pageSize: 25 },
      domains: ['vehicles'],
      staleTimeMs: 30_000,
      fetcher,
    });
    const second = await cache.fetch({
      resource: 'veiculos:paginado',
      params: { pageSize: 25, page: 1 }, // ordem diferente de chaves deve gerar mesma cache key
      domains: ['vehicles'],
      staleTimeMs: 30_000,
      fetcher,
    });

    expect(first).toEqual({ items: [1, 2, 3] });
    expect(second).toEqual({ items: [1, 2, 3] });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('deduplica requisições idênticas em voo concorrentes', async () => {
    const cache = new ScopedQueryCache();
    cache.setSessionScope({
      tenantId: 'tenant-a',
      userId: 'user-1',
      permissionFingerprint: 'OPERADOR',
    });

    let resolveFetch!: (val: string) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const p1 = cache.fetch({
      resource: 'pneus:todos',
      params: { page: 1 },
      domains: ['tires'],
      staleTimeMs: 30_000,
      fetcher,
    });
    const p2 = cache.fetch({
      resource: 'pneus:todos',
      params: { page: 1 },
      domains: ['tires'],
      staleTimeMs: 30_000,
      fetcher,
    });

    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveFetch('ok-lote');
    expect(await Promise.all([p1, p2])).toEqual(['ok-lote', 'ok-lote']);
  });

  it('invalida seletivamente apenas os domínios afetados', async () => {
    const cache = new ScopedQueryCache();
    cache.setSessionScope({
      tenantId: 'tenant-a',
      userId: 'user-1',
      permissionFingerprint: 'ADMIN',
    });

    const fetchTires = vi.fn(async () => 'tires-v1');
    const fetchVehicles = vi.fn(async () => 'vehicles-v1');

    await cache.fetch({
      resource: 'pneus:todos',
      domains: ['tires'],
      staleTimeMs: 60_000,
      fetcher: fetchTires,
    });
    await cache.fetch({
      resource: 'veiculos:paginado',
      domains: ['vehicles'],
      staleTimeMs: 60_000,
      fetcher: fetchVehicles,
    });

    const listener = vi.fn();
    const unsub = cache.subscribe(listener);
    cache.invalidateDomains(['tires']);
    unsub();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].has('tires')).toBe(true);

    // Veículos permanece em cache (sem refetch)
    await cache.fetch({
      resource: 'veiculos:paginado',
      domains: ['vehicles'],
      staleTimeMs: 60_000,
      fetcher: fetchVehicles,
    });
    expect(fetchVehicles).toHaveBeenCalledTimes(1);

    // Pneus foi invalidado e recarrega
    await cache.fetch({
      resource: 'pneus:todos',
      domains: ['tires'],
      staleTimeMs: 60_000,
      fetcher: fetchTires,
    });
    expect(fetchTires).toHaveBeenCalledTimes(2);
  });

  it('isola cache entre empresas/usuários/permissões e descarta respostas tardias de epoch antigo', async () => {
    const cache = new ScopedQueryCache();
    cache.setSessionScope({
      tenantId: 'tenant-A',
      userId: 'user-A',
      permissionFingerprint: buildPermissionFingerprint('ADMIN', { canAccessDashboard: true }),
    });

    let resolveTenantA!: (v: { secret: string }) => void;
    let aborted = false;
    const slowFetchA = vi.fn(
      (signal: AbortSignal) =>
        new Promise<{ secret: string }>((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
          resolveTenantA = resolve;
        })
    );

    const pendingA = cache.fetch({
      resource: 'financeiro:lancamentos',
      params: { periodo: '2026-04' },
      domains: ['finance'],
      staleTimeMs: 15_000,
      fetcher: slowFetchA,
    });

    // Troca de empresa (ou logout + login de outro tenant) antes da resposta A chegar
    cache.setSessionScope({
      tenantId: 'tenant-B',
      userId: 'user-B',
      permissionFingerprint: buildPermissionFingerprint('OPERADOR', { canAccessDashboard: false }),
    });

    expect(aborted).toBe(true);
    // Mesmo que a promessa anterior resolva tardiamente, deve rejeitar com StaleSessionError e NÃO poluir tenant B
    resolveTenantA({ secret: 'DADO-EMPRESA-A' });
    await expect(pendingA).rejects.toBeInstanceOf(StaleSessionError);

    const keyB = cache.buildKey('financeiro:lancamentos', { periodo: '2026-04' });
    expect(cache.getAny(keyB)).toBeUndefined();
  });

  it('limpa tudo ao revogar permissão do mesmo usuário', async () => {
    const cache = new ScopedQueryCache();
    cache.setSessionScope({
      tenantId: 'tenant-A',
      userId: 'user-op',
      permissionFingerprint: buildPermissionFingerprint('OPERADOR', { canAccessDashboard: true }),
    });

    await cache.fetch({
      resource: 'dashboard:centros-custo',
      domains: ['dashboard'],
      staleTimeMs: 60_000,
      fetcher: async () => ({ total: 5000 }),
    });

    // Admin revoga acesso ao Dashboard deste operador
    cache.setSessionScope({
      tenantId: 'tenant-A',
      userId: 'user-op',
      permissionFingerprint: buildPermissionFingerprint('OPERADOR', { canAccessDashboard: false }),
    });

    const keyAfterRevoke = cache.buildKey('dashboard:centros-custo');
    expect(cache.getAny(keyAfterRevoke)).toBeUndefined();
  });

  it('mapeia domínios corretos por mutação sem invalidação global indiscriminada', () => {
    expect(domainsForMutation('post', '/pneus/montagem-lote')).toEqual(
      expect.arrayContaining(['tires', 'chassis', 'alerts', 'dashboard'])
    );
    expect(domainsForMutation('put', '/financeiro/pagamentos')).toEqual(
      expect.arrayContaining(['finance', 'dashboard'])
    );
    expect(domainsForMutation('put', '/financeiro/pagamentos')).not.toContain('tires');
    expect(domainsForMutation('patch', '/usuarios/123')).toEqual(['users']);
  });
  it('deduplicates forced refreshes while an identical request is in flight', async () => {
    const cache = new ScopedQueryCache();
    cache.setSessionScope({ tenantId: 'a', userId: 'u', permissionFingerprint: 'p' });
    let release!: (value: number) => void;
    const fetcher = vi.fn(() => new Promise<number>(resolve => { release = resolve; }));
    const options = { resource: 'x', domains: ['tires'] as const, staleTimeMs: 1000, force: true, fetcher };
    const a = cache.fetch(options);
    const b = cache.fetch(options);
    release(12);
    expect(await Promise.all([a, b])).toEqual([12, 12]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

});
