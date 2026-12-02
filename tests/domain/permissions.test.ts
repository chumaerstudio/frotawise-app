import { describe, expect, it } from 'vitest';
import {
  DEMO_ADMIN_CAPABILITIES,
  EMPTY_CAPABILITIES,
  canAccessSettingsModule,
  getDefaultHomeRoute,
  isRouteAuthorized,
  resolveSafeRedirectTarget,
} from '@/lib/permissions';
import { mapUserFromBackend } from '@/lib/server/user';
import type { UserCapabilities } from '@/types/domain';

const OPERADOR_SEM_DASH: UserCapabilities = {
  ...EMPTY_CAPABILITIES,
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
  canImportData: true,
  canManageOwnAccount: true,
};

const OPERADOR_COM_DASH: UserCapabilities = {
  ...OPERADOR_SEM_DASH,
  canAccessDashboard: true,
  canCustomizeDashboard: true,
};

const DIRETOR_CAPS: UserCapabilities = {
  ...EMPTY_CAPABILITIES,
  canAccessDashboard: true,
  canCustomizeDashboard: true,
  canViewCompanySettings: true,
  canManageOwnAccount: true,
};

describe('permissions matrix and safe redirects', () => {
  it('routes operator without dashboard access to /veiculos', () => {
    expect(getDefaultHomeRoute(OPERADOR_SEM_DASH)).toBe('/veiculos');
    expect(isRouteAuthorized('/', OPERADOR_SEM_DASH)).toBe(false);
    expect(isRouteAuthorized('/usuarios', OPERADOR_SEM_DASH)).toBe(false);
    expect(isRouteAuthorized('/veiculos', OPERADOR_SEM_DASH)).toBe(true);
    expect(isRouteAuthorized('/financeiro', OPERADOR_SEM_DASH)).toBe(true);
    expect(isRouteAuthorized('/malha-pneus', OPERADOR_SEM_DASH)).toBe(true);
    expect(canAccessSettingsModule(OPERADOR_SEM_DASH)).toBe(true);
  });

  it('allows dashboard for operator with dashboard_access and for director/admin', () => {
    expect(getDefaultHomeRoute(OPERADOR_COM_DASH)).toBe('/');
    expect(isRouteAuthorized('/', OPERADOR_COM_DASH)).toBe(true);
    expect(getDefaultHomeRoute(DIRETOR_CAPS)).toBe('/');
    expect(isRouteAuthorized('/', DIRETOR_CAPS)).toBe(true);
    expect(isRouteAuthorized('/usuarios', DIRETOR_CAPS)).toBe(false);
    expect(isRouteAuthorized('/malha-pneus', DIRETOR_CAPS)).toBe(true);
    expect(isRouteAuthorized('/usuarios', DEMO_ADMIN_CAPABILITIES)).toBe(true);
  });

  it('rejects open redirects, protocol-relative URLs, backslashes and unauthorized routes', () => {
    const malicious = [
      'https://evil.example/phish',
      '//evil.example/phish',
      '/\\evil.example',
      'javascript:alert(1)',
      '/login',
      '/nao-existe',
      '///double-slash',
    ];
    for (const target of malicious) {
      expect(resolveSafeRedirectTarget(target, DEMO_ADMIN_CAPABILITIES)).toBe('/');
      expect(resolveSafeRedirectTarget(target, OPERADOR_SEM_DASH)).toBe('/veiculos');
    }

    // Operator without dashboard cannot follow redirect=/ or redirect=/usuarios
    expect(resolveSafeRedirectTarget('/', OPERADOR_SEM_DASH)).toBe('/veiculos');
    expect(resolveSafeRedirectTarget('/usuarios', OPERADOR_SEM_DASH)).toBe('/veiculos');
    expect(resolveSafeRedirectTarget('/financeiro?aba=pagar', OPERADOR_SEM_DASH)).toBe(
      '/financeiro?aba=pagar'
    );

    // Director cannot follow redirect=/usuarios
    expect(resolveSafeRedirectTarget('/usuarios', DIRETOR_CAPS)).toBe('/');
    expect(resolveSafeRedirectTarget('/custos-multas?aba=fines', DIRETOR_CAPS)).toBe(
      '/custos-multas?aba=fines'
    );
  });

  it('mapUserFromBackend is fail-closed when server capabilities are absent or inconsistent', () => {
    const noCaps = mapUserFromBackend({
      id: 'u1',
      nome: 'Admin sem caps',
      email: 'a@t.com',
      role: 'ADMIN',
      empresaId: 'e1',
      nomeEmpresa: 'Teste',
    });
    expect(noCaps.canAccessDashboard).toBe(false);
    expect(noCaps.capabilities.canManageUsers).toBe(false);
    expect(noCaps.capabilities.canCustomizeDashboard).toBe(false);

    // If canAccessDashboard flag is false, canCustomizeDashboard must also be false
    const inconsistent = mapUserFromBackend({
      id: 'u2',
      nome: 'Operador',
      email: 'o@t.com',
      role: 'OPERADOR',
      empresaId: 'e1',
      nomeEmpresa: 'Teste',
      dashboardAccess: false,
      canAccessDashboard: false,
      capabilities: { canAccessDashboard: true, canCustomizeDashboard: true },
    });
    expect(inconsistent.canAccessDashboard).toBe(false);
    expect(inconsistent.capabilities.canAccessDashboard).toBe(false);
    expect(inconsistent.capabilities.canCustomizeDashboard).toBe(false);
  });
});
