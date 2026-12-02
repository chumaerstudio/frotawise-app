'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, DollarSign, Truck, type LucideIcon } from 'lucide-react';
import { useCount } from '@/components/ui';
import { formatCurrency, formatNumber } from '@/services/api';
import type { UserCapabilities } from '@/types/domain';
import type { DashboardData } from '../useDashboardData';

export interface DashboardWidgetProps {
  data: DashboardData;
  capabilities: UserCapabilities;
  isEditing: boolean;
}

const KpiWidgetBody: React.FC<{
  label: string;
  value: number | null;
  fmt?: (n: number) => string;
  suffix?: string;
  sub: string;
  icon: LucideIcon;
  tone: { bg: string; fg: string };
  action?: React.ReactNode;
}> = ({
  label,
  value,
  fmt = (n) => formatNumber(Math.round(n)),
  suffix,
  sub,
  icon: Icon,
  tone,
  action,
}) => {
  const animated = useCount(value);
  return (
    <div className="ef-kpi-widget-body">
      <div className="flex items-center justify-between gap-2">
        <span className="ef-t13 font-medium" style={{ color: 'var(--ink2)' }}>
          {label}
        </span>
        <div
          className="w-9 h-9 shrink-0 flex items-center justify-center"
          style={{ borderRadius: 10, background: tone.bg, color: tone.fg }}
        >
          <Icon size={18} />
        </div>
      </div>
      <div className="disp mt-2.5 ef-kpi-widget-val font-semibold leading-none">
        {animated === null ? '—' : fmt(animated)}
        {value !== null && suffix && (
          <span className="ef-t14 font-medium ef-ml1_5" style={{ color: 'var(--mute)' }}>
            {suffix}
          </span>
        )}
      </div>
      <div
        className="ef-kpi-foot mt-2.5 flex items-center justify-between gap-2 ef-t12"
        style={{ color: 'var(--mute)' }}
      >
        <span className="line-clamp-2">{sub}</span>
        {action && <span className="shrink-0">{action}</span>}
      </div>
    </div>
  );
};

export const FleetOperatingWidget = React.memo<DashboardWidgetProps>(({ data }) => {
  const operatingCount = data.dashboardVehicles.filter((v) => v.status === 'Operando').length;
  return (
    <KpiWidgetBody
      label="Veículos operando"
      value={operatingCount}
      suffix="veículos"
      icon={Truck}
      tone={{ bg: 'var(--soft)', fg: 'var(--ink)' }}
      sub={`De ${data.dashboardVehicles.length} veículos cadastrados`}
    />
  );
});
FleetOperatingWidget.displayName = 'FleetOperatingWidget';

export const OperationalPendingWidget = React.memo<DashboardWidgetProps>(({ data }) => {
  const pendingCount = data.dashboardTireAlerts.length + data.dashboardPreventiveAlerts.length;
  return (
    <KpiWidgetBody
      label="Pendências operacionais"
      value={pendingCount}
      suffix="avisos"
      icon={AlertTriangle}
      tone={{ bg: 'var(--amber-soft)', fg: 'var(--amber-ink)' }}
      sub="Pneus e manutenções preventivas"
    />
  );
});
OperationalPendingWidget.displayName = 'OperationalPendingWidget';

export const MonthlyOperatingCostWidget = React.memo<DashboardWidgetProps>(({ data }) => {
  return (
    <KpiWidgetBody
      key={`${data.periodo}/${data.centroCustoFiltro}`}
      label={data.isHistoricalPeriod ? 'Custos no período' : 'Custos operacionais no mês'}
      value={data.monthOperatingCost}
      fmt={formatCurrency}
      icon={DollarSign}
      tone={{ bg: 'var(--blue-soft)', fg: 'var(--blue-ink)' }}
      sub={`Competência ${data.periodoLabel}`}
    />
  );
});
MonthlyOperatingCostWidget.displayName = 'MonthlyOperatingCostWidget';

export const OverduePaymentsWidget = React.memo<DashboardWidgetProps>(({ data, isEditing }) => {
  const router = useRouter();
  const totalOverdue = data.overdueBills.reduce((sum, bill) => sum + bill.valor, 0);
  return (
    <KpiWidgetBody
      label="Pagamentos vencidos"
      value={totalOverdue}
      fmt={formatCurrency}
      icon={DollarSign}
      tone={{ bg: 'var(--red-soft)', fg: 'var(--red-ink)' }}
      sub={`${data.overdueBills.length} parcela${data.overdueBills.length === 1 ? '' : 's'} em atraso`}
      action={
        !isEditing ? (
          <button
            type="button"
            onClick={() => router.push('/financeiro')}
            className="font-semibold ef-hu"
            style={{ color: 'var(--teal)' }}
          >
            Abrir financeiro
          </button>
        ) : null
      }
    />
  );
});
OverduePaymentsWidget.displayName = 'OverduePaymentsWidget';
