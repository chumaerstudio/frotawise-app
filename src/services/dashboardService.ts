import type {
  DashboardResumoApiDTO,
  AlertaPreventivaApiDTO,
} from '@/types/domain';
import type { CentrosCustoConsolidado } from '@/types/frotawise';
import type {
  DashboardLayoutConfig,
  DashboardPreferenceResponse,
} from '@/components/dashboard/types';
import { httpClient } from '@/lib/http/client';
import { normalizeApiError } from '@/lib/errors';

export const dashboardService = {
  async getResumo(params?: {
    periodo?: string;
    dataInicio?: string;
    dataFim?: string;
  }): Promise<DashboardResumoApiDTO> {
    try {
      const response = await httpClient.get<DashboardResumoApiDTO>(
        '/dashboard/resumo',
        { params }
      );
      return response.data;
    } catch (error) {
      throw normalizeApiError(error);
    }
  },

  async getCentrosCustoConsolidado(
    params: { periodo: string; centroCustoId?: string },
    signal?: AbortSignal
  ): Promise<CentrosCustoConsolidado> {
    try {
      const response = await httpClient.get<CentrosCustoConsolidado>(
        '/dashboard/centros-custo',
        {
          params: {
            periodo: params.periodo,
            ...(params.centroCustoId && params.centroCustoId !== 'todos'
              ? { centroCustoId: params.centroCustoId }
              : {}),
          },
          signal,
        }
      );
      return response.data;
    } catch (error) {
      throw normalizeApiError(error);
    }
  },

  async getPreferencias(
    signal?: AbortSignal
  ): Promise<{ data: DashboardPreferenceResponse; etag: string | null }> {
    try {
      const response = await httpClient.get<DashboardPreferenceResponse>(
        '/dashboard/preferencias',
        { signal }
      );
      const rawEtag = response.headers?.['etag'];
      return {
        data: response.data,
        etag: typeof rawEtag === 'string' ? rawEtag : null,
      };
    } catch (error) {
      throw normalizeApiError(error);
    }
  },

  async savePreferencias(
    config: DashboardLayoutConfig,
    options?: { expectedRevision?: number; etag?: string | null }
  ): Promise<{ data: DashboardPreferenceResponse; etag: string | null }> {
    try {
      const headers: Record<string, string> = {};
      if (options?.etag) {
        headers['If-Match'] = options.etag;
      }
      const response = await httpClient.put<DashboardPreferenceResponse>(
        '/dashboard/preferencias',
        {
          config,
          ...(options?.expectedRevision !== undefined
            ? { expectedRevision: options.expectedRevision }
            : {}),
        },
        { headers }
      );
      const rawEtag = response.headers?.['etag'];
      return {
        data: response.data,
        etag: typeof rawEtag === 'string' ? rawEtag : null,
      };
    } catch (error) {
      throw error;
    }
  },

  async getAlertasPreventivas(): Promise<AlertaPreventivaApiDTO[]> {
    try {
      const response = await httpClient.get<{
        preventiveList: import('@/types/frotawise').AlertaPreventivaItem[];
      }>('/bootstrap');
      return response.data.preventiveList.map((x) => ({
        veiculoId: x.v.id,
        regraId: x.r.id,
        ultimaManutencaoId: x.ultimo?.id || null,
        ultimaManutencaoKm: x.ultimo?.km ?? null,
        ultimaManutencaoData: x.ultimo?.data || null,
        kmAtual: x.atual.km,
        kmAtualData: x.atual.data || '',
        kmAtualOrigem: 'kmBase' as const,
        proximoLimiteKm: x.proximo ?? 0,
        restanteKm: x.restante ?? 0,
        status: x.status,
      }));
    } catch (error) {
      throw normalizeApiError(error);
    }
  },
};
