'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Fuel, Settings, ShieldAlert, Wrench } from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { Btn, Chip, Empty, Plate, SectionHead } from '@/components/ui';
import { TiresPortfolioDonutChart } from '@/components/charts';
import { formatDec, formatMaintenanceCategory, formatNumber } from '@/services/api';
import { getClassificacaoTone } from '@/services/statusTones';
import type { DashboardWidgetProps } from './KpiWidgets';

export const ScheduledActionsWidget = React.memo<DashboardWidgetProps>(
  ({ data, capabilities, isEditing }) => {
    const router = useRouter();
    const { openTireOperationModal, handleCompleteRecap } = useEstoquePneus();
    const canConfigure = capabilities.canManageTireRules;
    const canExecute = capabilities.canManageTires;

    return (
      <div className="ef-widget-flex">
        <SectionHead
          title="Ordens de ação programadas"
          sub="Pneus que precisam ser sucateados, recapados ou estocados, segundo as regras de quilometragem"
        >
          {canConfigure && !isEditing && (
            <Btn sm icon={Settings} onClick={() => router.push('/malha-pneus')}>
              Configurar regras
            </Btn>
          )}
        </SectionHead>
        <div className="ef-widget-scroll">
          {data.dashboardTireAlerts.length === 0 ? (
            <Empty
              icon={ShieldAlert}
              title="Nenhum alerta pendente"
              text="Todos os pneus estão dentro dos parâmetros operacionais."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Ação</th>
                    <th>Pneu</th>
                    <th>Localização</th>
                    <th className="ef-tr">KM acumulado</th>
                    <th>Diagnóstico e procedimento</th>
                    {canExecute && <th className="ef-tr">Executar</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.dashboardTireAlerts.map((al, i) => (
                    <tr key={`${al.tire.id}-${al.tipo}-${i}`}>
                      <td>
                        <Chip tone={getClassificacaoTone(al.tipo)}>{al.tipo}</Chip>
                      </td>
                      <td>
                        <div className="mono font-bold">Fogo #{al.tire.fogo}</div>
                        <div className="ef-t12" style={{ color: 'var(--mute)' }}>
                          {al.tire.marca}
                        </div>
                      </td>
                      <td className="mono ef-t12_5">{al.localLabel}</td>
                      <td className="mono font-semibold text-right">
                        {formatNumber(al.tire.kmTotal)} km
                      </td>
                      <td style={{ maxWidth: 340 }}>
                        <div className="ef-t13 font-medium">{al.motivo}</div>
                        <div className="ef-t12" style={{ color: 'var(--mute)' }}>
                          {al.instrucao}
                        </div>
                      </td>
                      {canExecute && (
                        <td className="text-right">
                          {al.tipo.toLowerCase() === 'recapar' && !al.tire.veiculoAtualId ? (
                            <Btn
                              sm
                              v="primary"
                              icon={CheckCircle2}
                              disabled={isEditing}
                              onClick={() => handleCompleteRecap(al.tire)}
                            >
                              Concluir recapagem
                            </Btn>
                          ) : (
                            <Btn
                              sm
                              v="dark"
                              disabled={isEditing}
                              onClick={() => {
                                switch (al.tipo.toLowerCase()) {
                                  case 'estocar':
                                    openTireOperationModal(al.tire, 'Estocar');
                                    break;
                                  case 'recapar':
                                    openTireOperationModal(al.tire, 'Recapar');
                                    break;
                                  case 'sucatear':
                                    openTireOperationModal(al.tire, 'Sucatear');
                                    break;
                                  default:
                                    router.push('/pneus');
                                }
                              }}
                            >
                              {al.tipo.toLowerCase() === 'atencao'
                                ? 'Ver pneu'
                                : `Confirmar ${al.tipo.toLowerCase()}`}
                            </Btn>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }
);
ScheduledActionsWidget.displayName = 'ScheduledActionsWidget';

export const FuelEfficiencyWidget = React.memo<DashboardWidgetProps>(({ data, isEditing }) => {
  const router = useRouter();
  const maxMedia = data.dashboardFuelStats.porVeiculo.length
    ? Math.max(...data.dashboardFuelStats.porVeiculo.map((y) => y.media), 0.01)
    : 1;

  return (
    <div className="ef-widget-flex">
      <SectionHead
        title="Eficiência de combustível"
        sub="Comparação do consumo por veículo, com base nos abastecimentos registrados."
      >
        {!isEditing && (
          <Btn sm icon={Fuel} onClick={() => router.push('/abastecimento')}>
            Abastecimento
          </Btn>
        )}
      </SectionHead>
      <div className="ef-widget-scroll">
        {data.dashboardFuelStats.frota === null ? (
          <Empty
            icon={Fuel}
            title="Sem média ainda"
            text="São necessários ao menos dois abastecimentos de combustível do mesmo veículo."
          />
        ) : (
          <div className="p-5">
            <div className="flex items-end gap-2">
              <span className="disp ef-t40 font-semibold leading-none">
                {formatDec(data.dashboardFuelStats.frota)}
              </span>
              <span className="ef-t13 pb-1" style={{ color: 'var(--mute)' }}>
                km/l · média da frota
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {data.dashboardFuelStats.porVeiculo.map((x) => (
                <div key={x.v.id}>
                  <div className="flex items-center justify-between">
                    <Plate v={x.v} />
                    <span className="mono font-bold ef-t13">{formatDec(x.media)} km/l</span>
                  </div>
                  <div
                    className="ef-h1_5 rounded-full ef-mt1_5 overflow-hidden"
                    style={{ background: 'var(--line2)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, (x.media / maxMedia) * 100)}%`,
                        background: 'var(--brand)',
                      }}
                    />
                  </div>
                  <div className="ef-t12 mt-1" style={{ color: 'var(--mute)' }}>
                    Último: {x.ultima !== null ? `${formatDec(x.ultima)} km/l` : '—'} · {x.qtd}{' '}
                    abastecimento(s) com média
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
FuelEfficiencyWidget.displayName = 'FuelEfficiencyWidget';

export const TireDistributionWidget = React.memo<DashboardWidgetProps>(({ data }) => {
  return (
    <TiresPortfolioDonutChart
      tires={data.dashboardTires}
      stockCount={data.dashboardStockTires.length}
      theme={data.theme}
      embedded
    />
  );
});
TireDistributionWidget.displayName = 'TireDistributionWidget';

export const PreventiveMaintenanceWidget = React.memo<DashboardWidgetProps>(
  ({ data, capabilities, isEditing }) => {
    const router = useRouter();
    const { setMaintenancePrefill, setShowMaintenanceModal } = useEstoquePneus();
    const canConfigure = capabilities.canManagePreventiveRules;
    const canRegister = capabilities.canManageMaintenances;

    const totalRules =
      data.centroCustoFiltro === 'todos'
        ? (data.company.regrasManutencao || []).length +
          (data.company.centrosCusto || []).reduce(
            (sum, center) => sum + (center.regrasManutencao || []).length,
            0
          )
        : ((data.company.centrosCusto || []).find((c) => c.id === data.centroCustoFiltro)
            ?.regrasManutencao || []).length + (data.company.regrasManutencao || []).length;

    const semHistoricoCount = data.dashboardPreventiveList.filter((x) => x.status === 'sem').length;

    return (
      <div className="ef-widget-flex">
        <SectionHead
          title="Manutenção preventiva"
          sub="Avisos pelos limites de KM configurados por categoria e peça"
        >
          {canConfigure && !isEditing && (
            <Btn sm icon={Settings} onClick={() => router.push('/malha-pneus')}>
              Configurar limites
            </Btn>
          )}
        </SectionHead>
        <div className="ef-widget-scroll">
          {totalRules === 0 ? (
            <Empty
              icon={Wrench}
              title="Nenhum limite configurado"
              text="Em Configurações e malha, defina o KM da preventiva por categoria e peça."
            />
          ) : data.dashboardPreventiveAlerts.length === 0 ? (
            <Empty
              icon={CheckCircle2}
              title="Nenhum aviso de preventiva"
              text={`Todas as peças com histórico estão em dia${
                semHistoricoCount
                  ? ` (${semHistoricoCount} combinações veículo/peça ainda sem registro de manutenção)`
                  : ''
              }.`}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Situação</th>
                    <th>Veículo</th>
                    <th>Categoria / peça</th>
                    <th className="ef-tr">Última (km)</th>
                    <th className="ef-tr">Próxima (km)</th>
                    <th className="ef-tr">KM atual</th>
                    <th className="ef-tr">Restante</th>
                    {canRegister && <th className="ef-tr">Ação</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.dashboardPreventiveAlerts.map((al) => (
                    <tr key={al.v.id + al.r.id}>
                      <td>
                        <Chip tone={al.status === 'vencida' ? 'red' : 'amber'}>
                          {al.status === 'vencida' ? 'Vencida' : 'Próxima'}
                        </Chip>
                      </td>
                      <td>
                        <Plate v={al.v} />
                      </td>
                      <td>
                        <div className="font-semibold">{al.r.peca}</div>
                        <div className="ef-t12" style={{ color: 'var(--mute)' }}>
                          {formatMaintenanceCategory(al.r.categoria)} · a cada {formatNumber(al.r.km)} km
                        </div>
                      </td>
                      <td className="mono text-right">{formatNumber(al.ultimo?.km || 0)} km</td>
                      <td className="mono text-right">{formatNumber(al.proximo || 0)} km</td>
                      <td className="mono text-right">
                        {formatNumber(al.atual.km)} km
                        <div style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--mute)' }}>
                          {al.atual.origem}
                          {al.atual.data ? ` · ${al.atual.data}` : ''}
                        </div>
                      </td>
                      <td
                        className="mono text-right font-bold"
                        style={{ color: al.status === 'vencida' ? 'var(--red)' : 'var(--ink)' }}
                      >
                        {(al.restante || 0) <= 0
                          ? `Vencida há ${formatNumber(-(al.restante || 0))} km`
                          : `${formatNumber(al.restante || 0)} km`}
                      </td>
                      {canRegister && (
                        <td className="text-right">
                          <Btn
                            sm
                            v="dark"
                            disabled={isEditing}
                            onClick={() => {
                              setMaintenancePrefill({
                                veiculoId: al.v.id,
                                categoria: al.r.categoria,
                                peca: al.r.peca,
                                tipo: 'Preventiva',
                              });
                              setShowMaintenanceModal(true);
                            }}
                          >
                            Registrar
                          </Btn>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }
);
PreventiveMaintenanceWidget.displayName = 'PreventiveMaintenanceWidget';
