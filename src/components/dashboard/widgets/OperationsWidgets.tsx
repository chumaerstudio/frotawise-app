'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Fuel,
  Route,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { Btn, Empty, SectionHead } from '@/components/ui';
import { formatNumber } from '@/services/api';
import { formatDateShort } from '@/services/financeiroLocal';
import type { DashboardWidgetProps } from './KpiWidgets';

export const OperationalPrioritiesWidget = React.memo<DashboardWidgetProps>(
  ({ data, capabilities, isEditing }) => {
    const router = useRouter();
    const {
      openTireOperationModal,
      setHistoryModalTire,
      setSelectedTireForActionId,
      setSelectedChassisVehicleId,
      setMaintenancePrefill,
      setShowMaintenanceModal,
    } = useEstoquePneus();

    const handlePriorityClick = (item: DashboardWidgetProps['data']['priorities'][number]) => {
      if (isEditing) return;
      if (item.kind === 'preventive') {
        if (capabilities.canManageMaintenances && item.preventivePrefill) {
          setMaintenancePrefill({
            veiculoId: item.preventivePrefill.veiculoId,
            categoria: item.preventivePrefill.categoria,
            peca: item.preventivePrefill.peca,
            tipo: 'Preventiva',
          });
          setShowMaintenanceModal(true);
        }
        router.push(item.href);
        return;
      }
      if (item.kind === 'tire' && item.tireAlertIndex !== undefined) {
        const alert = data.dashboardTireAlerts[item.tireAlertIndex];
        if (alert) {
          setSelectedTireForActionId(alert.tire.id);
          if (alert.tire.veiculoAtualId) setSelectedChassisVehicleId(alert.tire.veiculoAtualId);
          const tipo = alert.tipo.toLowerCase();
          if (
            capabilities.canManageTires &&
            (tipo === 'recapar' || tipo === 'sucatear' || tipo === 'estocar')
          ) {
            openTireOperationModal(
              alert.tire,
              tipo === 'recapar' ? 'Recapar' : tipo === 'sucatear' ? 'Sucatear' : 'Estocar'
            );
          } else {
            setHistoryModalTire(alert.tire);
          }
        }
        router.push(item.href);
        return;
      }
      router.push(item.href);
    };

    return (
      <div className="ef-widget-flex ef-priority-card-inner">
        <div className="ef-priority-head">
          <div>
            <span className="ef-overline">PARA AGIR AGORA</span>
            <h3>Prioridades da operação</h3>
            <p>Alertas operacionais e pagamentos vencidos.</p>
          </div>
          <span className={`ef-priority-count ${data.priorities.length ? 'has-alert' : ''}`}>
            {data.priorities.length} pendência{data.priorities.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="ef-widget-scroll">
          {!data.priorities.length ? (
            <div className="ef-priority-clear">
              <CheckCircle2 size={19} /> Nenhuma pendência encontrada nos registros atuais.
            </div>
          ) : (
            <div className="ef-priority-list">
              {data.priorities.slice(0, 6).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="ef-priority-row"
                  onClick={() => handlePriorityClick(item)}
                  disabled={isEditing}
                >
                  <span className={`ef-priority-marker ${item.severity}`}>
                    <AlertTriangle size={17} />
                  </span>
                  <span className="ef-priority-copy">
                    <b>{item.title}</b>
                    <small>{item.detail}</small>
                  </span>
                  <span className={`ef-priority-tag ${item.severity}`}>
                    {item.severity === 'critical' ? 'Crítico' : 'Atenção'}
                  </span>
                  <ArrowUpRight size={17} className="ef-priority-arrow" />
                </button>
              ))}
              {data.priorities.length > 6 && (
                <div className="ef-priority-more">
                  Mais {data.priorities.length - 6} pendências nos módulos de origem.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);
OperationalPrioritiesWidget.displayName = 'OperationalPrioritiesWidget';

export const RunningTripsWidget = React.memo<DashboardWidgetProps>(
  ({ data, capabilities, isEditing }) => {
    const router = useRouter();
    return (
      <div className="ef-widget-flex ef-running-trips-inner">
        <div className="ef-running-head">
          <div className="min-w-0">
            <span className="ef-overline">ACOMPANHAMENTO DE VIAGENS</span>
            <h3>
              <Route size={18} /> {data.runningTrips.length} viagem
              {data.runningTrips.length !== 1 ? 'ns' : ''} em andamento
            </h3>
            <p>
              {capabilities.canManageTrips
                ? 'O motorista retornou? Informe o KM final para encerrar o registro.'
                : 'Acompanhamento das viagens atualmente em rota.'}
            </p>
          </div>
          {!isEditing && (
            <Btn sm onClick={() => router.push('/viagens')}>
              Ver todas
            </Btn>
          )}
        </div>
        <div className="ef-widget-scroll">
          {data.runningTrips.length === 0 ? (
            <Empty
              icon={Route}
              title="Nenhuma viagem em andamento"
              text="Todas as viagens registradas neste filtro já foram concluídas."
            />
          ) : (
            <div className="ef-running-list">
              {data.runningTrips.slice(0, 5).map((trip) => (
                <div className="ef-running-row" key={trip.id}>
                  <div className="ef-running-identity">
                    <b>Viagem nº {trip.numero}</b>
                    <span>
                      {data.dashboardVehicles.find((v) => v.id === trip.veiculoId)?.placa ||
                        'Veículo não encontrado'}{' '}
                      · {formatDateShort(trip.data)}
                    </span>
                  </div>
                  <p>
                    {trip.origem || 'Origem'} → {trip.destino || 'Destino'}
                  </p>
                  <span className="mono ef-running-km">
                    Saída: {formatNumber(trip.kmInicial)} km
                  </span>
                  {capabilities.canManageTrips && !isEditing && (
                    <Btn
                      sm
                      v="primary"
                      icon={CheckCircle2}
                      onClick={() =>
                        router.push(`/viagens?concluir=${encodeURIComponent(trip.id)}`)
                      }
                    >
                      Concluir viagem
                    </Btn>
                  )}
                </div>
              ))}
              {data.runningTrips.length > 5 && (
                <div className="ef-running-more">
                  Mais {data.runningTrips.length - 5} viagens em andamento.{' '}
                  {!isEditing && (
                    <button type="button" onClick={() => router.push('/viagens')}>
                      Ver todas
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);
RunningTripsWidget.displayName = 'RunningTripsWidget';

export const RecentRecordsWidget = React.memo<DashboardWidgetProps>(({ data, isEditing }) => {
  const router = useRouter();
  const iconFor = (kind: 'maintenance' | 'fuel' | 'fine') =>
    kind === 'maintenance' ? Wrench : kind === 'fuel' ? Fuel : ShieldAlert;

  return (
    <div className="ef-widget-flex">
      <SectionHead
        title="Registros recentes"
        sub={`Últimos lançamentos operacionais em ${data.periodoLabel}.`}
      />
      <div className="ef-widget-scroll">
        {!data.recentEvents.length ? (
          <Empty
            icon={Activity}
            title="Sem registros no período"
            text="Os registros de manutenção, abastecimento e multas aparecerão aqui conforme lançados."
          />
        ) : (
          <div className="ef-activity-list">
            {data.recentEvents.map((item) => {
              const Icon = iconFor(item.kind);
              return (
                <button
                  type="button"
                  className="ef-activity-item"
                  key={item.id}
                  disabled={isEditing}
                  onClick={() => !isEditing && router.push(item.href)}
                >
                  <span className="ef-activity-icon">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b>{item.title}</b>
                    <small>{item.detail}</small>
                  </span>
                  <time dateTime={item.date}>{formatDateShort(item.date)}</time>
                  <ArrowUpRight size={16} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
RecentRecordsWidget.displayName = 'RecentRecordsWidget';
