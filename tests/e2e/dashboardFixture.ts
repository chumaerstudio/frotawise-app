import type { Page } from '@playwright/test';
import { DEFAULT_DASHBOARD_CONFIG } from '../../src/components/dashboard/presets';
import { DEMO_ADMIN_CAPABILITIES, EMPTY_CAPABILITIES } from '../../src/lib/permissions';

export async function dashboardFixture(page: Page, baseURL: string, papel = 'ADMIN', access = true) {
  const origin = new URL(baseURL).origin;
  if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) throw new Error('Use um servidor local.');
  await page.context().addCookies([{ name: 'fw_session', value: 'fixture', url: origin }]);
  let config = DEFAULT_DASHBOARD_CONFIG;
  let revision = 1;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    let json: unknown = [];
    if (url.pathname.endsWith('/auth/me')) {
      const capabilities = papel === 'ADMIN' ? DEMO_ADMIN_CAPABILITIES : {
        ...(papel === 'DIRETOR' ? EMPTY_CAPABILITIES : DEMO_ADMIN_CAPABILITIES),
        canAccessDashboard: access, canCustomizeDashboard: access, canManageOwnAccount: true,
        canViewCompanySettings: papel === 'DIRETOR', canManageCompanySettings: false,
        canManageUsers: false, canManagePermissions: false, canExportData: false,
      };
      json = { user: { id: 'usuario-local', nome: 'Marina Silva', papel, tenantId: 'teste', nomeEmpresa: 'Frota de teste', capabilities } };
    } else if (url.pathname.endsWith('/bootstrap')) {
      json = { company: { nomeEmpresa: 'Frota de teste', centrosCusto: [{ id: 'sul', nome: 'Regional Sul', ativo: true }] },
        vehicles: [], tires: [], maintenances: [], fines: [], fuelings: [], preventiveList: [], tireAlerts: [] };
    } else if (url.pathname.endsWith('/dashboard/preferencias')) {
      if (route.request().method() === 'PUT') {
        config = route.request().postDataJSON().config;
        revision++;
      }
      return route.fulfill({ json: { config, revision, isDefault: revision === 1 }, headers: { etag: `W/"rev-${revision}"` } });
    } else if (url.pathname.endsWith('/dashboard/centros-custo')) {
      const totals = { despesas: '1500.50', faturamento: '2300', resultado: '799.50', quantidadeVeiculos: 0 };
      json = { periodo: url.searchParams.get('periodo'), centrosCusto: [], semCentroCusto: { ...totals, despesas: 0, faturamento: 0 },
        totais: totals, totaisEmpresa: totals, descricaoCriterio: 'Consolidado de teste' };
    }
    await route.fulfill({ json });
  });
}
