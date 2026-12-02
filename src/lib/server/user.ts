import type { AuthenticatedUserDTO, UserCapabilities } from '@/types/domain';
import type { PapelUsuario } from '@/types/frotawise';

const CAPABILITY_KEYS: readonly (keyof UserCapabilities)[] = [
  'canAccessDashboard',
  'canCustomizeDashboard',
  'canManageVehicles',
  'canManageTires',
  'canManageMalha',
  'canManageTireRules',
  'canManagePreventiveRules',
  'canManageFuelings',
  'canManageMaintenances',
  'canManageFines',
  'canManageTrips',
  'canManageFixedCosts',
  'canManageFinance',
  'canManageCostCenters',
  'canViewCompanySettings',
  'canManageCompanySettings',
  'canManageUsers',
  'canManagePermissions',
  'canImportData',
  'canExportData',
  'canManageOwnAccount',
] as const;

function sanitizeCapabilities(raw: unknown): UserCapabilities {
  const src =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;

  // Negação por padrão: uma resposta incompleta ou malformada jamais concede poderes adicionais.
  const out = {} as UserCapabilities;
  for (const key of CAPABILITY_KEYS) {
    out[key] = src?.[key] === true;
  }
  return out;
}

/**
 * Normaliza as respostas reais do FastAPI utilizando exclusivamente o contrato de capacidades
 * calculado pelo servidor, sem deduzir poderes elevados localmente.
 */
export function mapUserFromBackend(data: {
  id: string;
  nome: string;
  email: string;
  role: string;
  empresaId: string;
  nomeEmpresa: string;
  dashboardAccess?: boolean;
  canAccessDashboard?: boolean;
  capabilities?: Partial<Record<keyof UserCapabilities, unknown>> | null;
  limiteVeiculos?: number | null;
  limiteVeiculosEmpresa?: number | null;
  veiculosCadastrados?: number;
  veiculosEmpresa?: number;
}): AuthenticatedUserDTO {
  const role: PapelUsuario =
    data.role === 'ADMIN' || data.role === 'DIRETOR' || data.role === 'OPERADOR'
      ? data.role
      : 'OPERADOR';
  const capabilities = sanitizeCapabilities(data.capabilities);
  const effectiveDashboard =
    data.canAccessDashboard === true && capabilities.canAccessDashboard === true;

  return {
    id: data.id,
    nome: data.nome,
    email: data.email,
    papel: role,
    tenantId: data.empresaId,
    nomeEmpresa: data.nomeEmpresa,
    dashboardAccess: data.dashboardAccess === true,
    canAccessDashboard: effectiveDashboard,
    limiteVeiculos: data.limiteVeiculos ?? null,
    limiteVeiculosEmpresa: data.limiteVeiculosEmpresa ?? null,
    veiculosCadastrados: data.veiculosCadastrados ?? 0,
    veiculosEmpresa: data.veiculosEmpresa ?? 0,
    capabilities: {
      ...capabilities,
      canAccessDashboard: effectiveDashboard,
      canCustomizeDashboard:
        effectiveDashboard && capabilities.canCustomizeDashboard === true,
    },
  };
}
