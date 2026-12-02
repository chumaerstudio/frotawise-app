import type {
  BreakpointKey,
  DashboardLayoutConfig,
  PresetDefinition,
  PresetKey,
  WidgetBounds,
  WidgetId,
} from './types';

export const BREAKPOINT_COLS: Record<BreakpointKey, number> = {
  lg: 12,
  md: 10,
  sm: 6,
  xs: 4,
};

export const BREAKPOINT_WIDTHS: Record<BreakpointKey, number> = {
  lg: 920,
  md: 680,
  sm: 500,
  xs: 0,
};

export const WIDGET_BOUNDS: Record<WidgetId, WidgetBounds> = {
  fleet_operating: { minW: 2, maxW: 6, minH: 2, maxH: 4, defaultW: 3, defaultH: 2 },
  operational_pending: { minW: 2, maxW: 6, minH: 2, maxH: 4, defaultW: 3, defaultH: 2 },
  monthly_operating_cost: { minW: 2, maxW: 6, minH: 2, maxH: 4, defaultW: 3, defaultH: 2 },
  overdue_payments: { minW: 2, maxW: 6, minH: 2, maxH: 4, defaultW: 3, defaultH: 2 },
  operational_priorities: { minW: 4, maxW: 12, minH: 3, maxH: 8, defaultW: 6, defaultH: 5 },
  running_trips: { minW: 4, maxW: 12, minH: 3, maxH: 8, defaultW: 6, defaultH: 5 },
  cost_center_financial: { minW: 6, maxW: 12, minH: 4, maxH: 10, defaultW: 12, defaultH: 5 },
  scheduled_actions: { minW: 6, maxW: 12, minH: 4, maxH: 10, defaultW: 12, defaultH: 5 },
  maintenance_costs: { minW: 5, maxW: 12, minH: 5, maxH: 9, defaultW: 6, defaultH: 6 },
  fuel_efficiency: { minW: 4, maxW: 12, minH: 4, maxH: 9, defaultW: 6, defaultH: 6 },
  expenses_by_vehicle: { minW: 6, maxW: 12, minH: 4, maxH: 9, defaultW: 8, defaultH: 5 },
  tire_distribution: { minW: 4, maxW: 12, minH: 4, maxH: 8, defaultW: 4, defaultH: 5 },
  recent_records: { minW: 4, maxW: 12, minH: 3, maxH: 8, defaultW: 6, defaultH: 5 },
  preventive_maintenance: { minW: 6, maxW: 12, minH: 4, maxH: 10, defaultW: 12, defaultH: 5 },
};

export const DASHBOARD_PRESETS: Record<PresetKey, PresetDefinition> = {
  padrao: {
    id: 'padrao',
    name: 'Padrão',
    description: 'Visão equilibrada com os quatro indicadores principais, prioridades e resultado por Centro de Custo.',
    config: {
      schemaVersion: 1,
      preset: 'padrao',
      widgets: [
        'fleet_operating',
        'operational_pending',
        'monthly_operating_cost',
        'overdue_payments',
        'operational_priorities',
        'cost_center_financial',
      ],
      layouts: {
        lg: [
          { i: 'fleet_operating', x: 0, y: 0, w: 3, h: 2 },
          { i: 'operational_pending', x: 3, y: 0, w: 3, h: 2 },
          { i: 'monthly_operating_cost', x: 6, y: 0, w: 3, h: 2 },
          { i: 'overdue_payments', x: 9, y: 0, w: 3, h: 2 },
          { i: 'operational_priorities', x: 0, y: 2, w: 12, h: 4 },
          { i: 'cost_center_financial', x: 0, y: 6, w: 12, h: 5 },
        ],
      },
    },
  },
  visao_executiva: {
    id: 'visao_executiva',
    name: 'Visão executiva',
    description: 'Foco financeiro e gerencial: custos do mês, vencidos, Centros de Custo, despesas por veículo e manutenção.',
    config: {
      schemaVersion: 1,
      preset: 'visao_executiva',
      widgets: [
        'monthly_operating_cost',
        'overdue_payments',
        'fleet_operating',
        'cost_center_financial',
        'expenses_by_vehicle',
        'maintenance_costs',
      ],
      layouts: {
        lg: [
          { i: 'monthly_operating_cost', x: 0, y: 0, w: 4, h: 2 },
          { i: 'overdue_payments', x: 4, y: 0, w: 4, h: 2 },
          { i: 'fleet_operating', x: 8, y: 0, w: 4, h: 2 },
          { i: 'cost_center_financial', x: 0, y: 2, w: 12, h: 5 },
          { i: 'expenses_by_vehicle', x: 0, y: 7, w: 6, h: 5 },
          { i: 'maintenance_costs', x: 6, y: 7, w: 6, h: 6 },
        ],
      },
    },
  },
  gestao_operacional: {
    id: 'gestao_operacional',
    name: 'Gestão operacional',
    description: 'Acompanhamento diário de veículos operando, prioridades, viagens em andamento, combustível e registros recentes.',
    config: {
      schemaVersion: 1,
      preset: 'gestao_operacional',
      widgets: [
        'fleet_operating',
        'operational_pending',
        'operational_priorities',
        'running_trips',
        'fuel_efficiency',
        'recent_records',
      ],
      layouts: {
        lg: [
          { i: 'fleet_operating', x: 0, y: 0, w: 6, h: 2 },
          { i: 'operational_pending', x: 6, y: 0, w: 6, h: 2 },
          { i: 'operational_priorities', x: 0, y: 2, w: 6, h: 5 },
          { i: 'running_trips', x: 6, y: 2, w: 6, h: 5 },
          { i: 'fuel_efficiency', x: 0, y: 7, w: 6, h: 5 },
          { i: 'recent_records', x: 6, y: 7, w: 6, h: 5 },
        ],
      },
    },
  },
  pneus_manutencao: {
    id: 'pneus_manutencao',
    name: 'Pneus e manutenção',
    description: 'Controle técnico de pendências, carteira de pneus, ordens programadas, manutenção preventiva e custos.',
    config: {
      schemaVersion: 1,
      preset: 'pneus_manutencao',
      widgets: [
        'operational_pending',
        'tire_distribution',
        'maintenance_costs',
        'scheduled_actions',
        'preventive_maintenance',
      ],
      layouts: {
        lg: [
          { i: 'operational_pending', x: 0, y: 0, w: 4, h: 2 },
          { i: 'tire_distribution', x: 0, y: 2, w: 4, h: 5 },
          { i: 'maintenance_costs', x: 4, y: 0, w: 8, h: 7 },
          { i: 'scheduled_actions', x: 0, y: 7, w: 12, h: 5 },
          { i: 'preventive_maintenance', x: 0, y: 12, w: 12, h: 5 },
        ],
      },
    },
  },
};

export const PRESET_LIST: PresetDefinition[] = [
  DASHBOARD_PRESETS.padrao,
  DASHBOARD_PRESETS.visao_executiva,
  DASHBOARD_PRESETS.gestao_operacional,
  DASHBOARD_PRESETS.pneus_manutencao,
];

export const DEFAULT_DASHBOARD_CONFIG: DashboardLayoutConfig = DASHBOARD_PRESETS.padrao.config;
