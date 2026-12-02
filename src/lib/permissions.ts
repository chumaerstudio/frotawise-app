import type { UserCapabilities } from '@/types/domain';

export const EMPTY_CAPABILITIES: UserCapabilities = Object.freeze({
  canAccessDashboard: false,
  canCustomizeDashboard: false,
  canManageVehicles: false,
  canManageTires: false,
  canManageMalha: false,
  canManageTireRules: false,
  canManagePreventiveRules: false,
  canManageFuelings: false,
  canManageMaintenances: false,
  canManageFines: false,
  canManageTrips: false,
  canManageFixedCosts: false,
  canManageFinance: false,
  canManageCostCenters: false,
  canViewCompanySettings: false,
  canManageCompanySettings: false,
  canManageUsers: false,
  canManagePermissions: false,
  canImportData: false,
  canExportData: false,
  canManageOwnAccount: false,
});

export const DEMO_ADMIN_CAPABILITIES: UserCapabilities = Object.freeze({
  canAccessDashboard: true,
  canCustomizeDashboard: true,
  canManageVehicles: true,
  canManageTires: true,
  canManageMalha: true,
  canManageTireRules: true,
  canManagePreventiveRules: true,
  canManageFuelings: true,
  canManageMaintenances: true,
  canManageFines: true,
  canManageTrips: true,
  canManageFixedCosts: true,
  canManageFinance: true,
  canManageCostCenters: true,
  canViewCompanySettings: true,
  canManageCompanySettings: true,
  canManageUsers: true,
  canManagePermissions: true,
  canImportData: true,
  canExportData: true,
  canManageOwnAccount: true,
});

const ALLOWED_APP_ROUTES = new Set([
  '/',
  '/veiculos',
  '/pneus',
  '/abastecimento',
  '/viagens',
  '/custos-multas',
  '/financeiro',
  '/malha-pneus',
  '/usuarios',
  '/minha-conta',
]);

export function canAccessSettingsModule(capabilities: UserCapabilities): boolean {
  return (
    capabilities.canViewCompanySettings ||
    capabilities.canManageCompanySettings ||
    capabilities.canManageTireRules ||
    capabilities.canManageMalha ||
    capabilities.canManagePreventiveRules ||
    capabilities.canManageCostCenters ||
    capabilities.canImportData ||
    capabilities.canExportData
  );
}

export function getDefaultHomeRoute(capabilities: UserCapabilities): string {
  return capabilities.canAccessDashboard ? '/' : '/veiculos';
}

export function isRouteAuthorized(pathname: string, capabilities: UserCapabilities): boolean {
  const clean = pathname.split('?')[0].split('#')[0] || '/';
  if (clean === '/') return capabilities.canAccessDashboard;
  if (clean === '/usuarios') return capabilities.canManageUsers;
  if (clean === '/malha-pneus') return canAccessSettingsModule(capabilities);
  if (clean === '/minha-conta') return capabilities.canManageOwnAccount;
  return ALLOWED_APP_ROUTES.has(clean);
}

/**
 * Valida destinos internos por allowlist estrita de rotas e capacidades efetivas.
 * Rejeita open redirects, URLs externas, barras invertidas e caminhos não autorizados.
 */
export function resolveSafeRedirectTarget(
  rawTarget: string | null | undefined,
  capabilities: UserCapabilities
): string {
  const fallback = getDefaultHomeRoute(capabilities);
  if (!rawTarget || typeof rawTarget !== 'string') return fallback;
  const trimmed = rawTarget.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\r\n\t\0]/.test(trimmed) ||
    /%2f|%5c|%0d|%0a/i.test(trimmed)
  ) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://managerwise.local');
  } catch {
    return fallback;
  }
  if (parsed.origin !== 'https://managerwise.local') return fallback;

  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (!ALLOWED_APP_ROUTES.has(pathname)) return fallback;
  if (!isRouteAuthorized(pathname, capabilities)) return fallback;

  return `${pathname}${parsed.search}`;
}
