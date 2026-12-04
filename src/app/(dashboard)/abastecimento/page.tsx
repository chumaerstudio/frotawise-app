'use client';

import React, { useMemo, useState } from 'react';
import {
  Fuel,
  DollarSign,
  FileWarning,
  Route,
  AlertTriangle,
  Search,
  Pencil,
  Trash2,
  X,
  RefreshCw,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency, formatDec, formatNumber, formatUnit } from '@/services/api';
import { AppSelect, Btn, Chip, Empty, Kpi, Pagination, Plate, SectionHead } from '@/components/ui';
import { RowActionsMenu } from '@/components/ui/RowActionsMenu';
import { formatDateBR, formatDateShort } from '@/services/financeiroLocal';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { CACHE_TTL_MS } from '@/lib/queryCache';
import {
  fetchAbastecimentosPaginado,
  type AbastecimentoPaginadoItem,
  type AbastecimentoPaginadoSummary,
} from '@/services/paginatedApi';

const FUEL_TONE: Record<string, 'teal' | 'amber' | 'blue' | 'gray'> = {
  Diesel: 'teal',
  Gasolina: 'amber',
  Arla: 'blue',
  Etanol: 'gray',
};

const FUEL_TYPE_OPTIONS = [
  { value: 'todos', label: 'Todos os combustíveis' },
  { value: 'Diesel', label: 'Diesel' },
  { value: 'Gasolina', label: 'Gasolina' },
  { value: 'Arla', label: 'Arla' },
  { value: 'Etanol', label: 'Etanol' },
];

export default function AbastecimentoPage() {
  const {
    vehicles,
    fuelings,
    fuelRows,
    fuelMedias,
    fuelKmDiffs,
    fuelStats,
    trips,
    liveMode,
    startEditFuel,
    handleDeleteFuel,
  } = useEstoquePneus();

  const { capabilities } = useAuth();
  const canWriteFuel = !liveMode || capabilities.canManageFuelings;

  const [month, setMonth] = useState('');
  const [plateQuery, setPlateQuery] = useState('');
  const debouncedPlate = useDebouncedValue(plateQuery, 250);
  const [fuelType, setFuelType] = useState('todos');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const setPageFilters = JSON.stringify([month, debouncedPlate, fuelType, pageSize]);
  const [currentPageFiltersKey, setPageFiltersKey] = useState(setPageFilters);
  if (currentPageFiltersKey !== setPageFilters) { setPageFiltersKey(setPageFilters); setPage(1); }

  const queryParams = useMemo(
    () => ({
      mes: month || undefined,
      placa: debouncedPlate.trim() || undefined,
      tipo: fuelType !== 'todos' ? fuelType : undefined,
      page,
      pageSize,
    }),
    [month, debouncedPlate, fuelType, page, pageSize]
  );

  const fuelQuery = useCachedQuery({
    resource: 'abastecimentos:paginado',
    params: queryParams,
    domains: ['fuelings', 'vehicles', 'trips'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode,
    fetcher: (signal) => fetchAbastecimentosPaginado(queryParams, signal),
    prefetchPage: (next, signal) => fetchAbastecimentosPaginado({ ...queryParams, page: Number(next.page) }, signal),
    errorFallback: 'Não foi possível carregar os abastecimentos.',
  });

  // Fallback local para modo demonstrativo com a mesma ordenação (mais recente primeiro) e paginação real
  const demoComputed = useMemo(() => {
    if (liveMode) return null;
    const vehMap = new Map(vehicles.map((v) => [v.id, v]));
    const tripMap = new Map(trips.map((t) => [t.id, t]));
    const plateNeedle = debouncedPlate.trim().toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g, '');

    const filtered = [...fuelRows]
      .filter((f) => {
        if (month && String(f.data).slice(0, 7) !== month) return false;
        if (fuelType !== 'todos' && f.tipo !== fuelType) return false;
        if (plateNeedle) {
          const p = (vehMap.get(f.veiculoId)?.placa || '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g, '');
          if (!p.includes(plateNeedle)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.km - a.km || b.id.localeCompare(a.id));

    const litros = filtered.reduce((a, f) => a + (Number(f.litros) || 0), 0);
    const gasto = filtered.reduce((a, f) => a + (Number(f.valorTotal) || 0), 0);
    const comMedia = filtered.filter((f) => fuelMedias[f.id]);
    const dist = comMedia.reduce((a, f) => a + fuelMedias[f.id].dist, 0);
    const litrosMedia = comMedia.reduce((a, f) => a + fuelMedias[f.id].litros, 0);
    const diffs = filtered
      .map((f) => fuelKmDiffs[f.id]?.diff)
      .filter((d): d is number => d !== null && d !== undefined);
    const ultimoRow = filtered.find((f) => fuelKmDiffs[f.id]?.diff != null) || null;

    const anomalies = vehicles
      .flatMap((vehicle) => {
        const readings = fuelings
          .filter((f) => f.veiculoId === vehicle.id && f.tipo !== 'Arla' && !!fuelMedias[f.id])
          .sort((a, b) => a.data.localeCompare(b.data) || a.km - b.km);
        if (readings.length < 3) return [];
        const recent = readings[readings.length - 1];
        const older = readings.slice(0, -1);
        const previousLiters = older.reduce((sum, f) => sum + fuelMedias[f.id].litros, 0);
        const baseline =
          previousLiters > 0 ? older.reduce((sum, f) => sum + fuelMedias[f.id].dist, 0) / previousLiters : 0;
        const latest = fuelMedias[recent.id].media;
        if (!baseline || !Number.isFinite(latest) || latest >= baseline * 0.8 || (month && !recent.data.startsWith(month)))
          return [];
        return [
          {
            veiculoId: vehicle.id,
            placa: vehicle.placa,
            uf: vehicle.uf,
            latest,
            baseline,
            difference: Math.round((1 - latest / baseline) * 100),
          },
        ];
      })
      .sort((a, b) => b.difference - a.difference)
      .slice(0, 4);

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const items: AbastecimentoPaginadoItem[] = filtered
      .slice((safePage - 1) * pageSize, safePage * pageSize)
      .map((f) => {
        const veh = vehMap.get(f.veiculoId);
        const trip = f.viagemId ? tripMap.get(f.viagemId) : undefined;
        const med = fuelMedias[f.id];
        const kmd = fuelKmDiffs[f.id];
        return {
          ...f,
          veiculoPlaca: veh?.placa || '',
          veiculoUf: veh?.uf || 'BR',
          viagemNumero: trip?.numero ?? null,
          mediaKmLitro: med ? med.media : null,
          kmDiff: kmd?.diff ?? null,
          kmAnterior: kmd?.kmAnterior ?? null,
          kmDivergente: Boolean(kmd?.divergente),
        };
      });

    const summary: AbastecimentoPaginadoSummary = {
      totalRegistros: fuelRows.length,
      totalFiltrado: totalItems,
      litrosTotal: litros,
      gastoTotal: gasto,
      mediaKmLitro: litrosMedia > 0 ? dist / litrosMedia : null,
      mediaFrota: fuelStats.frota,
      veiculosComMedia: fuelStats.porVeiculo.length,
      kmEntreMedia: diffs.length ? diffs.reduce((a, d) => a + d, 0) / diffs.length : null,
      kmTotalEntre: diffs.reduce((a, d) => a + d, 0),
      ultimoComComparacao: ultimoRow
        ? {
            id: ultimoRow.id,
            placa: vehMap.get(ultimoRow.veiculoId)?.placa || '',
            diff: fuelKmDiffs[ultimoRow.id]?.diff ?? 0,
          }
        : null,
      anomalias: anomalies,
    };

    return {
      items,
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary,
    };
  }, [liveMode, vehicles, trips, fuelRows, fuelings, fuelMedias, fuelKmDiffs, fuelStats, month, debouncedPlate, fuelType, page, pageSize]);

  const activeData = liveMode ? fuelQuery.data : demoComputed;
  const rows = activeData?.items ?? [];
  const summary = activeData?.summary ?? null;
  const pagination = activeData?.pagination ?? {
    page,
    pageSize,
    totalItems: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  };

  const hasFilters = Boolean(month || plateQuery.trim() || fuelType !== 'todos');
  const clearFilters = () => {
    setMonth('');
    setPlateQuery('');
    setFuelType('todos');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {summary && summary.anomalias.length > 0 && (
        <section className="ef-fuel-alert card" aria-label="Variações de consumo para revisão">
          <div className="ef-fuel-alert-head">
            <AlertTriangle size={19} />
            <div>
              <b>Consumos para conferir</b>
              <p>As últimas médias ficaram abaixo do histórico de cada veículo. Verifique os lançamentos antes de tirar conclusões.</p>
            </div>
          </div>
          <div className="ef-fuel-alert-list">
            {summary.anomalias.map((item) => (
              <div className="ef-fuel-alert-row" key={item.veiculoId}>
                <Plate code={item.placa} uf={item.uf} />
                <span>
                  Última média <b>{formatDec(item.latest)} km/l</b> · referência <b>{formatDec(item.baseline)} km/l</b>
                </span>
                <Chip tone="amber">{item.difference}% abaixo</Chip>
              </div>
            ))}
          </div>
        </section>
      )}

      {summary ? (
        <div className="ef-g-kpi">
          <Kpi
            label={hasFilters ? 'Média no filtro' : 'Média da frota'}
            value={(hasFilters ? summary.mediaKmLitro : summary.mediaFrota) || 0}
            fmt={(n) => formatDec(n)}
            suffix="km/l"
            icon={Fuel}
            tone={{ bg: 'var(--teal-soft)', fg: 'var(--teal)' }}
            sub={
              hasFilters
                ? 'Calculada nos registros filtrados'
                : summary.mediaFrota
                  ? `${summary.veiculosComMedia} veículo(s) com média`
                  : 'Faltam abastecimentos para calcular'
            }
            delay={0}
          />
          <Kpi
            label="Litros abastecidos"
            value={summary.litrosTotal}
            fmt={(n) => formatNumber(Math.round(n))}
            suffix="L"
            icon={Fuel}
            tone={{ bg: 'var(--soft)', fg: 'var(--ink)' }}
            sub={hasFilters ? 'Total do filtro aplicado' : 'Todos os combustíveis e Arla'}
            delay={60}
          />
          <Kpi
            label="Gasto com combustível"
            value={summary.gastoTotal}
            fmt={formatCurrency}
            icon={DollarSign}
            tone={{ bg: 'var(--blue-soft)', fg: 'var(--blue-ink)' }}
            sub={hasFilters ? 'Total do filtro aplicado' : 'Soma dos valores totais'}
            delay={120}
          />
          <Kpi
            label="Lançamentos"
            value={summary.totalFiltrado}
            fmt={(n) => formatNumber(Math.round(n))}
            suffix="registros"
            icon={FileWarning}
            tone={{ bg: 'var(--amber-soft)', fg: 'var(--amber-ink)' }}
            sub={hasFilters ? `de ${formatNumber(summary.totalRegistros)} no total` : 'Registros na base'}
            delay={180}
          />
        </div>
      ) : null}

      <div className="card overflow-hidden ef-rise">
        <SectionHead
          title="Abastecimentos"
          sub="Consulte registros, custos e eficiência ordenados do mais recente ao mais antigo."
        />
        <div className="ef-filter-bar">
          <label className="flex items-center gap-2 ef-t13">
            <span className="font-semibold">Mês</span>
            <input
              type="month"
              aria-label="Filtrar abastecimentos por mês"
              className="inp mono"
              style={{ width: 168 }}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
          <label className="ef-list-search ef-fuel-plate-search">
            <Search size={15} aria-hidden="true" />
            <span className="sr-only">Filtrar por placa</span>
            <input
              type="search"
              placeholder="Filtrar por placa…"
              value={plateQuery}
              onChange={(e) => setPlateQuery(e.target.value)}
            />
            {plateQuery && (
              <button type="button" onClick={() => setPlateQuery('')} aria-label="Limpar busca por placa">
                <X size={14} />
              </button>
            )}
          </label>
          <AppSelect
            compact
            ariaLabel="Filtrar por tipo de combustível"
            value={fuelType}
            onChange={(val) => setFuelType(val)}
            options={FUEL_TYPE_OPTIONS}
          />
          {hasFilters && (
            <Btn sm onClick={clearFilters}>
              Limpar filtros
            </Btn>
          )}
          {summary && (
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <Chip tone="gray">{formatNumber(Math.round(summary.litrosTotal))} L</Chip>
              <Chip tone="blue">{formatCurrency(summary.gastoTotal)}</Chip>
              <Chip tone="teal">{summary.mediaKmLitro ? `${formatDec(summary.mediaKmLitro)} km/l` : 'km/l —'}</Chip>
              <Chip tone="amber">
                {summary.kmEntreMedia !== null
                  ? `Média: ${formatNumber(Math.round(summary.kmEntreMedia))} km/abast.`
                  : 'Média de Km —'}
              </Chip>
            </div>
          )}
          {summary?.ultimoComComparacao && (
            <div className="w-full ef-t12" style={{ color: 'var(--ink2)' }}>
              Último abastecimento com comparação
              {summary.ultimoComComparacao.placa ? ` (${summary.ultimoComComparacao.placa})` : ''}:{' '}
              <b className="mono">+{formatNumber(summary.ultimoComComparacao.diff)} km</b> desde o anterior · KM total
              entre abastecimentos no filtro: <b className="mono">{formatNumber(summary.kmTotalEntre)} km</b>
            </div>
          )}
        </div>

        {liveMode && fuelQuery.error ? (
          <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={17} style={{ color: 'var(--red)' }} />
              <span className="ef-t13">{fuelQuery.error}</span>
            </div>
            <Btn sm icon={RefreshCw} onClick={() => void fuelQuery.refetch(true)}>
              Tentar novamente
            </Btn>
          </div>
        ) : liveMode && fuelQuery.isLoading && !activeData ? (
          <div className="p-8 text-center ef-t13" style={{ color: 'var(--mute)' }}>
            Carregando abastecimentos…
          </div>
        ) : rows.length === 0 ? (
          <Empty
            icon={Fuel}
            title={
              hasFilters ? 'Nenhum abastecimento encontrado para estes filtros' : 'Nenhum abastecimento lançado'
            }
            text={
              hasFilters
                ? 'Escolha outro período, placa ou tipo de combustível para visualizar os demais registros.'
                : 'Lance o primeiro abastecimento. A média aparece a partir do segundo lançamento do mesmo veículo.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl ef-compact ef-desktop-fuel-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Veículo</th>
                    <th>Combustível</th>
                    <th className="ef-tr">Litros</th>
                    <th className="ef-tr">Valor unit.</th>
                    <th className="ef-tr">Valor total</th>
                    <th className="ef-tr">KM</th>
                    <th className="ef-tr" title="KM deste abastecimento − KM do abastecimento anterior do mesmo veículo">
                      KM rodado
                    </th>
                    <th className="ef-tr">Média</th>
                    {!liveMode && <th>Viagem</th>}
                    <th>Fornecedor</th>
                    {canWriteFuel && <th className="ef-tr">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f) => (
                    <tr key={f.id}>
                      <td className="mono whitespace-nowrap">{formatDateBR(f.data)}</td>
                      <td className="ef-cell-plate">
                        {f.veiculoPlaca ? <Plate code={f.veiculoPlaca} uf={f.veiculoUf} /> : 'N/A'}
                      </td>
                      <td className="whitespace-nowrap">
                        <Chip tone={FUEL_TONE[f.tipo] || 'gray'}>{f.tipo}</Chip>
                      </td>
                      <td className="mono text-right whitespace-nowrap">{formatDec(f.litros)} L</td>
                      <td className="mono text-right whitespace-nowrap">{formatUnit(f.valorUnit)}</td>
                      <td className="mono text-right font-bold whitespace-nowrap">{formatCurrency(f.valorTotal)}</td>
                      <td className="mono text-right whitespace-nowrap">{formatNumber(f.km)} km</td>
                      <td
                        className="mono text-right font-bold whitespace-nowrap"
                        title={
                          f.tipo === 'Arla'
                            ? 'Arla não entra na comparação entre abastecimentos'
                            : f.kmDivergente
                              ? `Divergência: KM menor que o abastecimento anterior (${formatNumber(f.kmAnterior ?? 0)} km)`
                              : f.kmDiff == null
                                ? 'Primeiro abastecimento do veículo: sem anterior para comparar'
                                : `${formatNumber(f.km)} − ${formatNumber(f.kmAnterior ?? 0)}`
                        }
                      >
                        {f.kmDiff != null ? `${formatNumber(f.kmDiff)} km` : '—'}
                        {f.kmDivergente && (
                          <div className="ef-t11_5 font-normal" style={{ color: 'var(--amber-ink)' }}>
                            KM divergente
                          </div>
                        )}
                      </td>
                      <td
                        className="mono text-right font-bold whitespace-nowrap"
                        title={f.tipo === 'Arla' ? 'Arla não entra no cálculo de média' : undefined}
                      >
                        {f.mediaKmLitro != null ? `${formatDec(f.mediaKmLitro)} km/l` : '—'}
                      </td>
                      {!liveMode && (
                        <td className="whitespace-nowrap">
                          {f.viagemNumero != null ? (
                            <Chip tone="blue">
                              <Route size={12} /> nº {f.viagemNumero}
                            </Chip>
                          ) : (
                            <span style={{ color: 'var(--mute)' }}>—</span>
                          )}
                        </td>
                      )}
                      <td style={{ color: 'var(--ink2)' }}>
                        <span className="ef-cell-truncate" title={f.fornecedor || 'Não informado'}>
                          {f.fornecedor || '—'}
                        </span>
                      </td>
                      {canWriteFuel && (
                        <td className="text-right whitespace-nowrap">
                          <RowActionsMenu
                            label={`Ações do abastecimento de ${formatDateBR(f.data)}`}
                            actions={[
                              { label: 'Editar abastecimento', icon: Pencil, onClick: () => startEditFuel(f) },
                              { label: 'Excluir abastecimento', icon: Trash2, danger: true, onClick: () => handleDeleteFuel(f) },
                            ]}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ef-mobile-fuel-list">
              {rows.map((f) => (
                <article key={f.id} className="ef-mobile-fuel-card">
                  <div className="ef-mobile-fuel-card-top">
                    <span>{f.veiculoPlaca ? <Plate code={f.veiculoPlaca} uf={f.veiculoUf} /> : 'Veículo indisponível'}</span>
                    <time dateTime={f.data}>{formatDateShort(f.data)}</time>
                  </div>
                  <div className="ef-mobile-fuel-values">
                    <div>
                      <small>Combustível</small>
                      <b>{f.tipo}</b>
                    </div>
                    <div>
                      <small>Volume</small>
                      <b>{formatDec(f.litros)} L</b>
                    </div>
                    <div>
                      <small>Valor</small>
                      <b>{formatCurrency(f.valorTotal)}</b>
                    </div>
                    <div>
                      <small>Consumo</small>
                      <b>{f.mediaKmLitro != null ? `${formatDec(f.mediaKmLitro)} km/l` : '—'}</b>
                    </div>
                  </div>
                  <div className="ef-mobile-fuel-footer">
                    <span className="truncate" title={f.fornecedor}>
                      {f.fornecedor || 'Fornecedor não informado'}
                    </span>
                    {canWriteFuel && (
                      <RowActionsMenu
                        label={`Ações do abastecimento de ${formatDateBR(f.data)}`}
                        actions={[
                          { label: 'Editar', icon: Pencil, onClick: () => startEditFuel(f) },
                          { label: 'Excluir', icon: Trash2, danger: true, onClick: () => handleDeleteFuel(f) },
                        ]}
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        <Pagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          totalItems={pagination.totalItems}
          totalPages={pagination.totalPages}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          isLoading={liveMode && fuelQuery.isFetching}
          itemLabel="abastecimento"
          itemLabelPlural="abastecimentos"
        />
      </div>
    </div>
  );
}
