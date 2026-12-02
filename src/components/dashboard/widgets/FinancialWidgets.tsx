'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Wrench } from 'lucide-react';
import { Btn, Empty, SectionHead } from '@/components/ui';
import {
  ExpensesByVehicleBarChart,
  MaintenanceByCategoryBarChart,
} from '@/components/charts';
import { formatCurrency, formatNumber } from '@/services/api';
import type { DashboardWidgetProps } from './KpiWidgets';

export const CostCenterFinancialWidget = React.memo<DashboardWidgetProps>(({ data }) => {
  const visibleRows = data.centroCustoResumo.filter(
    (row) => data.centroCustoFiltro === 'todos' || row.id === data.centroCustoFiltro
  );

  return (
    <div className="ef-widget-flex">
      <SectionHead
        title="Faturamento e despesas por Centro de Custo"
        sub={`Consolidado de ${data.periodoLabel}`}
      />
      <div className="ef-widget-scroll">
        {visibleRows.length === 0 && !data.showSemCentroRow ? (
          <Empty
            icon={Building2}
            title="Nenhum centro de custo consolidado"
            text="Não há movimentação consolidada para o período e filtro selecionados."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Centro de Custo</th>
                  <th className="ef-tr">Veículos</th>
                  <th className="ef-tr">Faturamento</th>
                  <th className="ef-tr">Despesas</th>
                  <th className="ef-tr">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id}>
                    <td className="font-semibold">
                      {row.nome}
                      {!row.ativo && (
                        <span className="ef-t11 ml-2" style={{ color: 'var(--mute)' }}>
                          Inativo
                        </span>
                      )}
                    </td>
                    <td className="mono text-right">{row.quantidade}</td>
                    <td className="mono text-right">{formatCurrency(row.faturamento)}</td>
                    <td className="mono text-right">{formatCurrency(row.despesas)}</td>
                    <td
                      className="mono text-right font-bold"
                      style={{ color: row.resultado >= 0 ? 'var(--teal-ink)' : 'var(--red-ink)' }}
                    >
                      {formatCurrency(row.resultado)}
                    </td>
                  </tr>
                ))}
                {data.showSemCentroRow && data.semCentroRow && (
                  <tr key="sem-centro">
                    <td className="font-semibold" style={{ color: 'var(--ink2)' }}>
                      Sem Centro de Custo
                    </td>
                    <td className="mono text-right">{data.semCentroRow.quantidade}</td>
                    <td className="mono text-right">
                      {formatCurrency(data.semCentroRow.faturamento)}
                    </td>
                    <td className="mono text-right">
                      {formatCurrency(data.semCentroRow.despesas)}
                    </td>
                    <td
                      className="mono text-right font-bold"
                      style={{
                        color:
                          data.semCentroRow.resultado >= 0
                            ? 'var(--teal-ink)'
                            : 'var(--red-ink)',
                      }}
                    >
                      {formatCurrency(data.semCentroRow.resultado)}
                    </td>
                  </tr>
                )}
              </tbody>
              {data.serverSummary && data.centroCustoFiltro === 'todos' && (
                <tfoot>
                  <tr style={{ borderTop: '2px solid var(--line)', fontWeight: 700 }}>
                    <td>Total consolidado da empresa</td>
                    <td className="mono text-right">{data.vehicles.length}</td>
                    <td className="mono text-right">
                      {formatCurrency(Number(data.serverSummary.totaisEmpresa.faturamento) || 0)}
                    </td>
                    <td className="mono text-right">
                      {formatCurrency(Number(data.serverSummary.totaisEmpresa.despesas) || 0)}
                    </td>
                    <td
                      className="mono text-right"
                      style={{
                        color:
                          (Number(data.serverSummary.totaisEmpresa.resultado) || 0) >= 0
                            ? 'var(--teal-ink)'
                            : 'var(--red-ink)',
                      }}
                    >
                      {formatCurrency(Number(data.serverSummary.totaisEmpresa.resultado) || 0)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
        <p className="px-5 py-3 ef-t12" style={{ color: 'var(--mute)' }}>
          {data.serverSummary?.descricaoCriterio ||
            'Faturamento considera os itens lançados nas viagens. Despesas incluem abastecimentos, manutenções, multas, despesas manuais das viagens e custos fixos ativos.'}
        </p>
      </div>
    </div>
  );
});
CostCenterFinancialWidget.displayName = 'CostCenterFinancialWidget';

export const MaintenanceCostsWidget = React.memo<DashboardWidgetProps>(({ data, isEditing }) => {
  const router = useRouter();
  const maintList = data.dashboardMaintenancesPeriod;
  const preventivas = maintList.filter((m) => m.tipo === 'Preventiva').length;
  const corretivas = maintList.filter((m) => m.tipo === 'Corretiva').length;

  return (
    <div className="ef-widget-flex">
      <SectionHead
        title="Custos de manutenção"
        sub={`Serviços registrados em ${data.periodoLabel}.`}
      >
        {!isEditing && (
          <Btn sm onClick={() => router.push('/custos-multas')}>
            Abrir manutenções
          </Btn>
        )}
      </SectionHead>
      <div className="ef-maint-mini-grid px-5 pt-4 pb-2">
        {(
          [
            ['Lançamentos', formatNumber(maintList.length)],
            ['Gasto total', formatCurrency(data.dashboardTotalMaintenanceCost)],
            ['Preventivas', formatNumber(preventivas)],
            ['Corretivas', formatNumber(corretivas)],
          ] as const
        ).map(([label, val]) => (
          <div
            key={label}
            className="p-2.5 rounded-xl"
            style={{ background: 'var(--card2)', border: '1px solid var(--line2)' }}
          >
            <div className="ef-t11_5" style={{ color: 'var(--mute)' }}>
              {label}
            </div>
            <div className="disp ef-t17 font-semibold mt-0.5 truncate">{val}</div>
          </div>
        ))}
      </div>
      <div className="px-5 pt-2 ef-t12_5 font-semibold">Gasto por categoria</div>
      {data.dashboardMaintByCategory.length === 0 ? (
        <Empty
          icon={Wrench}
          title="Sem manutenções no período"
          text="Nenhuma ordem de manutenção registrada para a competência e filtro ativos."
        />
      ) : (
        <MaintenanceByCategoryBarChart
          data={data.dashboardMaintByCategory}
          theme={data.theme}
          embedded
        />
      )}
    </div>
  );
});
MaintenanceCostsWidget.displayName = 'MaintenanceCostsWidget';

export const ExpensesByVehicleWidget = React.memo<DashboardWidgetProps>(({ data, isEditing }) => {
  const router = useRouter();
  return (
    <ExpensesByVehicleBarChart
      data={data.dashboardExpensesByVehicleData}
      theme={data.theme}
      embedded
      onOpenExpenses={() => {
        if (!isEditing) router.push('/custos-multas?aba=maintenances');
      }}
    />
  );
});
ExpensesByVehicleWidget.displayName = 'ExpensesByVehicleWidget';
