'use client';

import type React from 'react';
import { WIDGET_BOUNDS } from './presets';
import type {
  WidgetBounds,
  WidgetCategory,
  WidgetFilterScope,
  WidgetId,
} from './types';
import {
  FleetOperatingWidget,
  MonthlyOperatingCostWidget,
  OperationalPendingWidget,
  OverduePaymentsWidget,
  type DashboardWidgetProps,
} from './widgets/KpiWidgets';
import {
  OperationalPrioritiesWidget,
  RecentRecordsWidget,
  RunningTripsWidget,
} from './widgets/OperationsWidgets';
import {
  CostCenterFinancialWidget,
  ExpensesByVehicleWidget,
  MaintenanceCostsWidget,
} from './widgets/FinancialWidgets';
import {
  FuelEfficiencyWidget,
  PreventiveMaintenanceWidget,
  ScheduledActionsWidget,
  TireDistributionWidget,
} from './widgets/FleetHealthWidgets';

export type WidgetPreviewKind = 'kpi' | 'list' | 'table' | 'bar' | 'donut' | 'bars-horizontal';

export interface WidgetRegistryEntry {
  id: WidgetId;
  name: string;
  description: string;
  category: WidgetCategory;
  sizeLabel: string;
  previewKind: WidgetPreviewKind;
  applicableFilters: WidgetFilterScope[];
  needsFinancialSummary: boolean;
  bounds: WidgetBounds;
  Component: React.ComponentType<DashboardWidgetProps>;
}

export const WIDGET_CATEGORIES: WidgetCategory[] = [
  'Financeiro',
  'Operação',
  'Pneus',
  'Manutenção',
  'Alertas e ocorrências',
];

export const WIDGET_REGISTRY: Record<WidgetId, WidgetRegistryEntry> = {
  fleet_operating: {
    id: 'fleet_operating',
    name: 'Veículos operando',
    description: 'Total de veículos ativos em operação sobre a frota cadastrada.',
    category: 'Operação',
    sizeLabel: 'Compacto (3×2)',
    previewKind: 'kpi',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.fleet_operating,
    Component: FleetOperatingWidget,
  },
  operational_pending: {
    id: 'operational_pending',
    name: 'Pendências operacionais',
    description: 'Contagem consolidada de alertas ativos de pneus e manutenção preventiva.',
    category: 'Alertas e ocorrências',
    sizeLabel: 'Compacto (3×2)',
    previewKind: 'kpi',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.operational_pending,
    Component: OperationalPendingWidget,
  },
  monthly_operating_cost: {
    id: 'monthly_operating_cost',
    name: 'Custos operacionais no mês',
    description: 'Despesas consolidadas pelo servidor na competência selecionada.',
    category: 'Financeiro',
    sizeLabel: 'Compacto (3×2)',
    previewKind: 'kpi',
    applicableFilters: ['periodo', 'centroCusto'],
    needsFinancialSummary: true,
    bounds: WIDGET_BOUNDS.monthly_operating_cost,
    Component: MonthlyOperatingCostWidget,
  },
  overdue_payments: {
    id: 'overdue_payments',
    name: 'Pagamentos vencidos',
    description: 'Valor total e quantidade de contas/parcelas atualmente em atraso.',
    category: 'Financeiro',
    sizeLabel: 'Compacto (3×2)',
    previewKind: 'kpi',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.overdue_payments,
    Component: OverduePaymentsWidget,
  },
  operational_priorities: {
    id: 'operational_priorities',
    name: 'Prioridades da operação',
    description: 'Fila priorizada de preventivas vencidas, ordens de pneus e contas em atraso.',
    category: 'Alertas e ocorrências',
    sizeLabel: 'Médio / Largo (6×5)',
    previewKind: 'list',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.operational_priorities,
    Component: OperationalPrioritiesWidget,
  },
  running_trips: {
    id: 'running_trips',
    name: 'Viagens em andamento',
    description: 'Acompanhamento de viagens abertas com acesso rápido para conclusão.',
    category: 'Operação',
    sizeLabel: 'Médio / Largo (6×5)',
    previewKind: 'list',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.running_trips,
    Component: RunningTripsWidget,
  },
  cost_center_financial: {
    id: 'cost_center_financial',
    name: 'Faturamento e despesas por Centro de Custo',
    description: 'Tabela consolidada no servidor de receita, despesa e resultado por centro.',
    category: 'Financeiro',
    sizeLabel: 'Largo (12×5)',
    previewKind: 'table',
    applicableFilters: ['periodo', 'centroCusto'],
    needsFinancialSummary: true,
    bounds: WIDGET_BOUNDS.cost_center_financial,
    Component: CostCenterFinancialWidget,
  },
  scheduled_actions: {
    id: 'scheduled_actions',
    name: 'Ordens de ação programadas',
    description: 'Pneus elegíveis para estocar, recapar ou sucatear conforme regras de KM.',
    category: 'Pneus',
    sizeLabel: 'Largo (12×5)',
    previewKind: 'table',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.scheduled_actions,
    Component: ScheduledActionsWidget,
  },
  maintenance_costs: {
    id: 'maintenance_costs',
    name: 'Custos de manutenção',
    description: 'Indicadores de preventivas/corretivas e gráfico de gastos por categoria.',
    category: 'Manutenção',
    sizeLabel: 'Médio / Grande (6×6)',
    previewKind: 'bars-horizontal',
    applicableFilters: ['periodo', 'centroCusto'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.maintenance_costs,
    Component: MaintenanceCostsWidget,
  },
  fuel_efficiency: {
    id: 'fuel_efficiency',
    name: 'Eficiência de combustível',
    description: 'Média histórica da frota e comparativo de consumo (km/l) por veículo.',
    category: 'Operação',
    sizeLabel: 'Médio (6×6)',
    previewKind: 'bars-horizontal',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.fuel_efficiency,
    Component: FuelEfficiencyWidget,
  },
  expenses_by_vehicle: {
    id: 'expenses_by_vehicle',
    name: 'Despesas por veículo',
    description: 'Gráfico comparativo de manutenções e multas por placa no período.',
    category: 'Financeiro',
    sizeLabel: 'Grande (8×5)',
    previewKind: 'bar',
    applicableFilters: ['periodo', 'centroCusto'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.expenses_by_vehicle,
    Component: ExpensesByVehicleWidget,
  },
  tire_distribution: {
    id: 'tire_distribution',
    name: 'Distribuição dos pneus',
    description: 'Gráfico de rosca com situação da carteira (rodando, estoque, recapar, sucatear).',
    category: 'Pneus',
    sizeLabel: 'Compacto / Médio (4×5)',
    previewKind: 'donut',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.tire_distribution,
    Component: TireDistributionWidget,
  },
  recent_records: {
    id: 'recent_records',
    name: 'Registros recentes',
    description: 'Linha do tempo dos últimos lançamentos de manutenção, abastecimento e multas.',
    category: 'Alertas e ocorrências',
    sizeLabel: 'Médio (6×5)',
    previewKind: 'list',
    applicableFilters: ['periodo', 'centroCusto'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.recent_records,
    Component: RecentRecordsWidget,
  },
  preventive_maintenance: {
    id: 'preventive_maintenance',
    name: 'Manutenção preventiva',
    description: 'Alertas de peças vencidas ou próximas da troca com base nos limites de KM.',
    category: 'Manutenção',
    sizeLabel: 'Largo (12×5)',
    previewKind: 'table',
    applicableFilters: ['centroCusto', 'estadoAtual'],
    needsFinancialSummary: false,
    bounds: WIDGET_BOUNDS.preventive_maintenance,
    Component: PreventiveMaintenanceWidget,
  },
};

export const ALL_WIDGET_ENTRIES: WidgetRegistryEntry[] = Object.values(WIDGET_REGISTRY);

/**
 * Informa discretamente quando o usuário filtra um período histórico mas o widget
 * representa o estado atual da operação (ex.: veículos operando, viagens abertas, carteira de pneus).
 */
export function getWidgetScopeBadge(
  entry: WidgetRegistryEntry,
  isHistoricalPeriod: boolean
): string | null {
  if (!isHistoricalPeriod) return null;
  if (!entry.applicableFilters.includes('periodo') && entry.applicableFilters.includes('estadoAtual')) {
    return 'Estado atual (não filtrado por período)';
  }
  return null;
}
