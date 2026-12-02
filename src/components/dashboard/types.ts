export type WidgetId =
  | 'fleet_operating'
  | 'operational_pending'
  | 'monthly_operating_cost'
  | 'overdue_payments'
  | 'operational_priorities'
  | 'running_trips'
  | 'cost_center_financial'
  | 'scheduled_actions'
  | 'maintenance_costs'
  | 'fuel_efficiency'
  | 'expenses_by_vehicle'
  | 'tire_distribution'
  | 'recent_records'
  | 'preventive_maintenance';

export type WidgetCategory =
  | 'Financeiro'
  | 'Operação'
  | 'Pneus'
  | 'Manutenção'
  | 'Alertas e ocorrências';

export type PresetKey =
  | 'padrao'
  | 'visao_executiva'
  | 'gestao_operacional'
  | 'pneus_manutencao';

export type PresetId = PresetKey | 'personalizado';

export type BreakpointKey = 'lg' | 'md' | 'sm' | 'xs';

export type WidgetFilterScope = 'periodo' | 'centroCusto' | 'estadoAtual';

export interface DashboardGridItem {
  i: WidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DashboardLayoutConfig {
  schemaVersion: 1;
  preset: PresetId;
  widgets: WidgetId[];
  layouts: Partial<Record<BreakpointKey, DashboardGridItem[]>>;
}

export interface DashboardPreferenceResponse {
  config: DashboardLayoutConfig;
  schemaVersion: number;
  revision: number;
  isDefault: boolean;
  updatedAt: string | null;
}

export interface DashboardConflictState {
  message: string;
  currentRevision: number;
  currentConfig: DashboardLayoutConfig;
}

export interface WidgetBounds {
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
  defaultW: number;
  defaultH: number;
}

export interface PresetDefinition {
  id: PresetKey;
  name: string;
  description: string;
  config: DashboardLayoutConfig;
}
