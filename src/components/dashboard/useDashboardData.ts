'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import { dashboardService } from '@/services/dashboardService';
import { buildPayables, formatDateShort, localToday } from '@/services/financeiroLocal';
import { totalItensViagem } from '@/services/viagensService';
import { formatCurrency, formatMaintenanceCategory, formatNumber } from '@/services/api';
import { friendlyError } from '@/lib/errors';
import { CACHE_TTL_MS, queryCache, StaleSessionError } from '@/lib/queryCache';
import type { CentrosCustoConsolidado } from '@/types/frotawise';
import type { WidgetId } from './types';

export type FinancialSummaryStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface PriorityItem {
  key: string;
  severity: 'critical' | 'warning';
  title: string;
  detail: string;
  group: number;
  kind: 'preventive' | 'tire' | 'overdue';
  href: string;
  preventivePrefill?: { veiculoId: string; categoria: string; peca: string };
  tireAlertIndex?: number;
}

export interface RecentEventItem {
  id: string;
  date: string;
  title: string;
  detail: string;
  href: string;
  kind: 'maintenance' | 'fuel' | 'fine';
}

export interface CentroCustoSummaryRow {
  id: string;
  nome: string;
  quantidade: number;
  faturamento: number;
  despesas: number;
  resultado: number;
  ativo: boolean;
}

const FINANCIAL_WIDGETS: ReadonlySet<WidgetId> = new Set([
  'monthly_operating_cost',
  'cost_center_financial',
]);

function buildPeriodOptions(
  currentYm: string,
  extraDates: (string | undefined | null)[]
): string[] {
  const set = new Set<string>([currentYm]);
  const [y, m] = currentYm.split('-').map(Number);
  // Últimos 12 meses sempre disponíveis no seletor de competência.
  for (let i = 1; i < 12; i += 1) {
    const dt = new Date(y, m - 1 - i, 1);
    const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    set.add(ym);
  }
  for (const raw of extraDates) {
    if (typeof raw === 'string' && /^\d{4}-\d{2}/.test(raw)) {
      set.add(raw.slice(0, 7));
    }
  }
  return Array.from(set).sort().reverse();
}

export function formatPeriodLabel(ym: string): string {
  const [year, month] = ym.split('-').map(Number);
  if (!year || !month) return ym;
  const raw = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1));
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function useDashboardData(activeWidgets: WidgetId[]) {
  const store = useEstoquePneus();
  const { capabilities, usuario } = useAuth();
  const {
    company,
    theme,
    vehicles,
    tires,
    maintenances,
    tireAlerts,
    fines,
    fuelings,
    trips,
    pagamentos,
    contas,
    custosFixos,
    totalStockTires,
    fuelStats,
    preventiveList,
    preventiveAlerts,
    centrosCustoResumo: bootstrapSummary,
    liveMode,
    ensureFullDataLoaded,
  } = store;

  useEffect(() => {
    if (liveMode && capabilities.canAccessDashboard) {
      void ensureFullDataLoaded().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode, capabilities.canAccessDashboard, usuario?.id, usuario?.tenantId]);

  const today = localToday();
  const currentMonth = today.slice(0, 7);

  const [periodo, setPeriodo] = useState<string>(currentMonth);
  const [centroCustoFiltro, setCentroCustoFiltro] = useState<string>('todos');

  const needsFinancialSummary = useMemo(
    () => activeWidgets.some((id) => FINANCIAL_WIDGETS.has(id)),
    [activeWidgets]
  );

  // Estado dedicado da consolidação financeira server-side (nunca cai silenciosamente para cálculo incompleto no modo API).
  const queryKey = JSON.stringify([usuario?.tenantId, usuario?.id, periodo, centroCustoFiltro]);
  const enabled = liveMode && capabilities.canAccessDashboard && needsFinancialSummary;
  const bootstrap = enabled && centroCustoFiltro === 'todos' && periodo === currentMonth &&
    bootstrapSummary?.periodo === periodo ? bootstrapSummary : null;
  const [response, setResponse] = useState<{
    key: string;
    summary?: CentrosCustoConsolidado;
    error?: string;
  } | null>(null);
  const current = enabled && response?.key === queryKey ? response : null;
  const remoteSummary = bootstrap ?? current?.summary ?? null;
  const financialError = current?.error ?? null;
  const financialStatus: FinancialSummaryStatus = !liveMode ? 'ready' : !enabled ? 'idle'
    : remoteSummary ? 'ready' : financialError ? 'error' : 'loading';
  const summaryGen = useRef(0);
  const summaryAbort = useRef<AbortController | null>(null);

  const fetchFinancialSummary = useCallback(async (force = false) => {
    summaryAbort.current?.abort();
    const gen = ++summaryGen.current;
    if (!enabled || (bootstrap && !force)) return;

    const controller = new AbortController();
    summaryAbort.current = controller;
    setResponse({ key: queryKey });

    try {
      const data = await queryCache.fetch({
        resource: 'dashboard:centros-custo',
        params: { periodo, centroCustoId: centroCustoFiltro },
        domains: ['dashboard', 'finance'],
        staleTimeMs: CACHE_TTL_MS.financial,
        force,
        fetcher: (signal) =>
          dashboardService.getCentrosCustoConsolidado(
            { periodo, centroCustoId: centroCustoFiltro },
            signal
          ),
      });
      if (controller.signal.aborted || gen !== summaryGen.current) return;
      setResponse({ key: queryKey, summary: data });
    } catch (err: unknown) {
      if (err instanceof StaleSessionError) return;
      if (controller.signal.aborted || gen !== summaryGen.current) return;
      setResponse({ key: queryKey, error: friendlyError(err, 'Não foi possível carregar o consolidado financeiro do período.') });
    }
  }, [bootstrap, enabled, periodo, centroCustoFiltro, queryKey]);

  useEffect(() => {
    void fetchFinancialSummary();
    return () => {
      summaryAbort.current?.abort();
    };
  }, [fetchFinancialSummary, usuario?.id, usuario?.tenantId]);

  useEffect(() => {
    if (!enabled) return;
    return queryCache.subscribe((invalidated) => {
      if (invalidated.has('finance') || invalidated.has('dashboard')) {
        void fetchFinancialSummary(true);
      }
    });
  }, [enabled, fetchFinancialSummary]);

  useEffect(() => {
    const onRevoked = () => {
      summaryAbort.current?.abort();
      summaryGen.current += 1;
      setResponse(null);
    };
    window.addEventListener('frotawise:dashboard-revoked', onRevoked);
    return () => window.removeEventListener('frotawise:dashboard-revoked', onRevoked);
  }, []);

  const periodOptions = useMemo(
    () =>
      buildPeriodOptions(currentMonth, [
        ...maintenances.map((m) => m.data),
        ...fines.map((f) => f.data),
        ...fuelings.map((f) => f.data),
        ...trips.map((t) => t.data),
        ...contas.map((c) => c.data),
      ]),
    [currentMonth, maintenances, fines, fuelings, trips, contas]
  );

  // Filtragem por Centro de Custo
  const vehicleIdsDoCentro = useMemo(
    () =>
      new Set(
        vehicles
          .filter((v) =>
            centroCustoFiltro === 'todos'
              ? true
              : centroCustoFiltro === 'sem_centro'
                ? !v.centroCustoId
                : v.centroCustoId === centroCustoFiltro
          )
          .map((v) => v.id)
      ),
    [vehicles, centroCustoFiltro]
  );

  const dashboardVehicles = useMemo(
    () => vehicles.filter((v) => vehicleIdsDoCentro.has(v.id)),
    [vehicles, vehicleIdsDoCentro]
  );
  const dashboardMaintenancesAll = useMemo(
    () => maintenances.filter((m) => vehicleIdsDoCentro.has(m.veiculoId)),
    [maintenances, vehicleIdsDoCentro]
  );
  const dashboardMaintenancesPeriod = useMemo(
    () => dashboardMaintenancesAll.filter((m) => String(m.data || '').startsWith(periodo)),
    [dashboardMaintenancesAll, periodo]
  );
  const dashboardFinesAll = useMemo(
    () => fines.filter((f) => vehicleIdsDoCentro.has(f.veiculoId)),
    [fines, vehicleIdsDoCentro]
  );
  const dashboardFinesPeriod = useMemo(
    () => dashboardFinesAll.filter((f) => String(f.data || '').startsWith(periodo)),
    [dashboardFinesAll, periodo]
  );
  const dashboardFuelingsAll = useMemo(
    () => fuelings.filter((f) => vehicleIdsDoCentro.has(f.veiculoId)),
    [fuelings, vehicleIdsDoCentro]
  );
  const dashboardFuelingsPeriod = useMemo(
    () => dashboardFuelingsAll.filter((f) => String(f.data || '').startsWith(periodo)),
    [dashboardFuelingsAll, periodo]
  );
  const dashboardTripsAll = useMemo(
    () => trips.filter((trip) => vehicleIdsDoCentro.has(trip.veiculoId)),
    [trips, vehicleIdsDoCentro]
  );
  const dashboardTires = useMemo(
    () =>
      centroCustoFiltro === 'todos'
        ? tires
        : tires.filter((t) => vehicleIdsDoCentro.has(t.veiculoAtualId)),
    [tires, vehicleIdsDoCentro, centroCustoFiltro]
  );
  const dashboardTireAlerts = useMemo(
    () =>
      tireAlerts.filter(
        (alert) =>
          centroCustoFiltro === 'todos' || vehicleIdsDoCentro.has(alert.tire.veiculoAtualId)
      ),
    [tireAlerts, vehicleIdsDoCentro, centroCustoFiltro]
  );
  const dashboardPreventiveList = useMemo(
    () => preventiveList.filter((alert) => vehicleIdsDoCentro.has(alert.v.id)),
    [preventiveList, vehicleIdsDoCentro]
  );
  const dashboardPreventiveAlerts = useMemo(
    () => preventiveAlerts.filter((alert) => vehicleIdsDoCentro.has(alert.v.id)),
    [preventiveAlerts, vehicleIdsDoCentro]
  );
  const dashboardCustosFixos = useMemo(
    () => custosFixos.filter((item) => vehicleIdsDoCentro.has(item.veiculoId)),
    [custosFixos, vehicleIdsDoCentro]
  );
  const dashboardContas = useMemo(
    () =>
      contas.filter((item) =>
        centroCustoFiltro === 'todos'
          ? true
          : centroCustoFiltro === 'sem_centro'
            ? !item.veiculoId || vehicleIdsDoCentro.has(item.veiculoId)
            : Boolean(item.veiculoId) && vehicleIdsDoCentro.has(item.veiculoId)
      ),
    [contas, vehicleIdsDoCentro, centroCustoFiltro]
  );

  // Estoque de pneus é compartilhado pela empresa (pneus desmontados não pertencem a um centro).
  const dashboardStockTires = totalStockTires;

  const dashboardMaintByCategory = useMemo(() => {
    const values = new Map<string, { categoria: string; valor: number; qtd: number }>();
    dashboardMaintenancesPeriod.forEach((m) => {
      const categoria = formatMaintenanceCategory(m.categoria) || 'Sem categoria';
      const current = values.get(categoria) || { categoria, valor: 0, qtd: 0 };
      current.valor += Number(m.valor) || 0;
      current.qtd += 1;
      values.set(categoria, current);
    });
    return [...values.values()];
  }, [dashboardMaintenancesPeriod]);

  const dashboardTotalMaintenanceCost = useMemo(
    () => dashboardMaintenancesPeriod.reduce((sum, item) => sum + (Number(item.valor) || 0), 0),
    [dashboardMaintenancesPeriod]
  );

  const dashboardExpensesByVehicleData = useMemo(() => {
    const maintenance = new Map<string, number>();
    const fines = new Map<string, number>();
    for (const row of dashboardMaintenancesPeriod) {
      maintenance.set(row.veiculoId, (maintenance.get(row.veiculoId) ?? 0) + (Number(row.valor) || 0));
    }
    for (const row of dashboardFinesPeriod) {
      fines.set(row.veiculoId, (fines.get(row.veiculoId) ?? 0) + (Number(row.valor) || 0));
    }
    return dashboardVehicles.map(v => ({
      placa: v.placa, Manutencao: maintenance.get(v.id) ?? 0, Multas: fines.get(v.id) ?? 0,
    }));
  }, [dashboardVehicles, dashboardMaintenancesPeriod, dashboardFinesPeriod]);

  const dashboardFuelStats = useMemo(() => {
    const rows = fuelStats.porVeiculo.filter((row) => vehicleIdsDoCentro.has(row.v.id));
    const dist = rows.reduce((sum, row) => sum + row.dist, 0);
    const litros = rows.reduce((sum, row) => sum + row.litros, 0);
    return { porVeiculo: rows, frota: litros > 0 ? dist / litros : null };
  }, [fuelStats, vehicleIdsDoCentro]);

  const pendingBills = useMemo(
    () =>
      buildPayables({
        fuelings: dashboardFuelingsAll,
        maintenances: dashboardMaintenancesAll,
        fines: dashboardFinesAll,
        tires: dashboardTires,
        vehicles: dashboardVehicles,
        pagamentos,
        contas: dashboardContas,
        custosFixos: dashboardCustosFixos,
      }),
    [
      dashboardFuelingsAll,
      dashboardMaintenancesAll,
      dashboardFinesAll,
      dashboardTires,
      dashboardVehicles,
      pagamentos,
      dashboardContas,
      dashboardCustosFixos,
    ]
  );

  const overdueBills = useMemo(
    () => pendingBills.filter((item) => !item.pagoEm && item.vencimento && item.vencimento < today),
    [pendingBills, today]
  );

  const runningTrips = useMemo(
    () =>
      dashboardTripsAll
        .filter((trip) => trip.kmFinal === null)
        .sort((a, b) => b.data.localeCompare(a.data)),
    [dashboardTripsAll]
  );

  // Consolidação financeira oficial:
  // - Modo API: EXCLUSIVAMENTE proveniente do servidor (nunca usa fallback local incompleto!).
  // - Modo DEMO: cálculo local consistente para o período selecionado.
  const demoMonthOperatingCost = useMemo(() => {
    if (liveMode) return null;
    return (
      dashboardMaintenancesPeriod.reduce((s, m) => s + (Number(m.valor) || 0), 0) +
      dashboardFinesPeriod.reduce((s, f) => s + (Number(f.valor) || 0), 0) +
      dashboardFuelingsPeriod.reduce((s, f) => s + (Number(f.valorTotal) || 0), 0) +
      dashboardTripsAll.reduce(
        (sum, trip) =>
          sum +
          trip.despesas
            .filter((e) => e.origem === 'manual' && String(e.data || '').startsWith(periodo))
            .reduce((sub, e) => sub + (Number(e.valor) || 0), 0),
        0
      ) +
      dashboardCustosFixos
        .filter((c) => c.ativo && c.inicio <= periodo && (!c.fim || c.fim >= periodo))
        .reduce((sum, c) => sum + (Number(c.valorMensal) || 0), 0) +
      dashboardContas
        .filter((c) => String(c.data || '').startsWith(periodo))
        .reduce((sum, c) => sum + (Number(c.valor) || 0), 0)
    );
  }, [
    liveMode,
    dashboardMaintenancesPeriod,
    dashboardFinesPeriod,
    dashboardFuelingsPeriod,
    dashboardTripsAll,
    dashboardCustosFixos,
    dashboardContas,
    periodo,
  ]);

  const monthOperatingCost: number | null = useMemo(() => {
    if (liveMode) {
      if (financialStatus !== 'ready' || !remoteSummary) return null;
      return Number(remoteSummary.totais.despesas) || 0;
    }
    return demoMonthOperatingCost;
  }, [liveMode, financialStatus, remoteSummary, demoMonthOperatingCost]);

  const centroCustoResumo: CentroCustoSummaryRow[] = useMemo(() => {
    if (liveMode) {
      if (!remoteSummary) return [];
      return remoteSummary.centrosCusto.map((row) => ({
        id: row.id,
        nome: row.nome,
        quantidade: row.quantidadeVeiculos,
        faturamento: Number(row.faturamento) || 0,
        despesas: Number(row.despesas) || 0,
        resultado: Number(row.resultado) || 0,
        ativo: row.ativo,
      }));
    }
    return (company.centrosCusto || [])
      .map((centro) => {
        const ids = new Set(
          vehicles.filter((v) => v.centroCustoId === centro.id).map((v) => v.id)
        );
        const revenue = trips
          .filter((trip) => ids.has(trip.veiculoId) && trip.data.startsWith(periodo))
          .reduce((sum, trip) => sum + totalItensViagem(trip), 0);
        const expenses =
          maintenances
            .filter((item) => ids.has(item.veiculoId) && item.data.startsWith(periodo))
            .reduce((sum, item) => sum + (Number(item.valor) || 0), 0) +
          fines
            .filter((item) => ids.has(item.veiculoId) && item.data.startsWith(periodo))
            .reduce((sum, item) => sum + (Number(item.valor) || 0), 0) +
          fuelings
            .filter((item) => ids.has(item.veiculoId) && item.data.startsWith(periodo))
            .reduce((sum, item) => sum + (Number(item.valorTotal) || 0), 0) +
          trips
            .filter((trip) => ids.has(trip.veiculoId))
            .reduce(
              (sum, trip) =>
                sum +
                trip.despesas
                  .filter((e) => e.origem === 'manual' && e.data.startsWith(periodo))
                  .reduce((sub, e) => sub + (Number(e.valor) || 0), 0),
              0
            ) +
          custosFixos
            .filter((c) => ids.has(c.veiculoId) && c.ativo && c.inicio <= periodo && (!c.fim || c.fim >= periodo))
            .reduce((sum, c) => sum + (Number(c.valorMensal) || 0), 0);
        return {
          id: centro.id,
          nome: centro.nome,
          quantidade: ids.size,
          faturamento: revenue,
          despesas: expenses,
          resultado: revenue - expenses,
          ativo: centro.ativo,
        };
      })
      .filter((c) => c.ativo || c.quantidade > 0)
      .filter((c) => centroCustoFiltro === 'todos' || c.id === centroCustoFiltro);
  }, [
    liveMode,
    remoteSummary,
    company.centrosCusto,
    vehicles,
    trips,
    maintenances,
    fines,
    fuelings,
    custosFixos,
    periodo,
    centroCustoFiltro,
  ]);

  const semCentroRow = useMemo(() => {
    if (!liveMode || !remoteSummary) return null;
    return {
      quantidade: remoteSummary.semCentroCusto.quantidadeVeiculos,
      faturamento: Number(remoteSummary.semCentroCusto.faturamento) || 0,
      despesas: Number(remoteSummary.semCentroCusto.despesas) || 0,
      resultado: Number(remoteSummary.semCentroCusto.resultado) || 0,
    };
  }, [liveMode, remoteSummary]);

  const showSemCentroRow = Boolean(
    semCentroRow &&
      (centroCustoFiltro === 'sem_centro' ||
        (centroCustoFiltro === 'todos' &&
          (semCentroRow.quantidade > 0 ||
            semCentroRow.faturamento !== 0 ||
            semCentroRow.despesas !== 0)))
  );

  const filterableCentros = useMemo(
    () =>
      (company.centrosCusto || []).filter(
        (centro) =>
          centro.ativo ||
          vehicles.some((v) => v.centroCustoId === centro.id) ||
          Boolean(remoteSummary?.centrosCusto.some((row) => row.id === centro.id))
      ),
    [company.centrosCusto, vehicles, remoteSummary]
  );

  const priorities = useMemo<PriorityItem[]>(
    () =>
      [
        ...dashboardPreventiveAlerts.map<PriorityItem>((al) => ({
          key: `pm-${al.v.id}-${al.r.id}`,
          severity: al.status === 'vencida' ? 'critical' : 'warning',
          title: `${al.r.peca} · ${al.v.placa}`,
          detail:
            al.status === 'vencida'
              ? `Preventiva vencida há ${formatNumber(Math.abs(al.restante || 0))} km`
              : `Manutenção próxima · faltam ${formatNumber(al.restante || 0)} km`,
          group: 0,
          kind: 'preventive',
          href: '/custos-multas?aba=maintenances',
          preventivePrefill: {
            veiculoId: al.v.id,
            categoria: al.r.categoria,
            peca: al.r.peca,
          },
        })),
        ...dashboardTireAlerts.map<PriorityItem>((al, idx) => ({
          key: `pt-${al.tire.id}-${al.tipo}`,
          severity: al.tipo.toLowerCase() === 'sucatear' ? 'critical' : 'warning',
          title: `Pneu #${al.tire.fogo} · ${al.tipo}`,
          detail: `${al.localLabel} · ${al.motivo}`,
          group: 1,
          kind: 'tire',
          href: '/pneus',
          tireAlertIndex: idx,
        })),
        ...overdueBills.map<PriorityItem>((item) => ({
          key: `pf-${item.key}`,
          severity: 'critical',
          title: `${item.descricao} · ${formatCurrency(item.valor)}`,
          detail: `Pagamento vencido em ${formatDateShort(item.vencimento)}`,
          group: 2,
          kind: 'overdue',
          href: `/financeiro?pagamento=${encodeURIComponent(item.key)}`,
        })),
      ].sort(
        (a, b) =>
          (a.severity === 'critical' ? 0 : 1) - (b.severity === 'critical' ? 0 : 1) ||
          a.group - b.group
      ),
    [dashboardPreventiveAlerts, dashboardTireAlerts, overdueBills]
  );

  const recentEvents = useMemo<RecentEventItem[]>(
    () =>
      [
        ...dashboardMaintenancesPeriod.map<RecentEventItem>((m) => ({
          id: `m-${m.id}`,
          date: m.data,
          title: `Manutenção · ${dashboardVehicles.find((v) => v.id === m.veiculoId)?.placa || 'Veículo'}`,
          detail: m.descricao,
          href: '/custos-multas?aba=maintenances',
          kind: 'maintenance',
        })),
        ...dashboardFuelingsPeriod.map<RecentEventItem>((f) => ({
          id: `a-${f.id}`,
          date: f.data,
          title: `Abastecimento · ${dashboardVehicles.find((v) => v.id === f.veiculoId)?.placa || 'Veículo'}`,
          detail: `${formatCurrency(f.valorTotal)} · ${f.litros} L`,
          href: '/abastecimento',
          kind: 'fuel',
        })),
        ...dashboardFinesPeriod.map<RecentEventItem>((f) => ({
          id: `f-${f.id}`,
          date: f.data,
          title: `Multa · ${dashboardVehicles.find((v) => v.id === f.veiculoId)?.placa || 'Veículo'}`,
          detail: f.motivo,
          href: '/custos-multas?aba=fines',
          kind: 'fine',
        })),
      ]
        .filter((item) => item.date)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6),
    [dashboardMaintenancesPeriod, dashboardFuelingsPeriod, dashboardFinesPeriod, dashboardVehicles]
  );

  return useMemo(() => ({
    today,
    currentMonth,
    periodo,
    setPeriodo,
    periodOptions,
    periodoLabel: formatPeriodLabel(periodo),
    isHistoricalPeriod: periodo !== currentMonth,
    centroCustoFiltro,
    setCentroCustoFiltro,
    filterableCentros,
    company,
    theme,
    liveMode,
    vehicles,
    dashboardVehicles,
    dashboardTires,
    dashboardStockTires,
    dashboardTireAlerts,
    dashboardPreventiveList,
    dashboardPreventiveAlerts,
    dashboardMaintenancesPeriod,
    dashboardMaintByCategory,
    dashboardTotalMaintenanceCost,
    dashboardExpensesByVehicleData,
    dashboardFuelStats,
    overdueBills,
    runningTrips,
    priorities,
    recentEvents,
    monthOperatingCost,
    centroCustoResumo,
    semCentroRow,
    showSemCentroRow,
    serverSummary: liveMode ? remoteSummary : null,
    financialStatus,
    financialError,
    retryFinancialSummary: fetchFinancialSummary,
  }), [
    today, currentMonth, periodo, setPeriodo, periodOptions,
    centroCustoFiltro, setCentroCustoFiltro, filterableCentros, company, theme,
    liveMode, vehicles, dashboardVehicles, dashboardTires, dashboardStockTires,
    dashboardTireAlerts, dashboardPreventiveList, dashboardPreventiveAlerts, dashboardMaintenancesPeriod, dashboardMaintByCategory,
    dashboardTotalMaintenanceCost, dashboardExpensesByVehicleData, dashboardFuelStats, overdueBills, runningTrips,
    priorities, recentEvents, monthOperatingCost, centroCustoResumo, semCentroRow,
    showSemCentroRow, financialStatus, financialError, remoteSummary, fetchFinancialSummary,
  ]);
}

export type DashboardData = ReturnType<typeof useDashboardData>;
