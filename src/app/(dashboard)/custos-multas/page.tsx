'use client';

import React, { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Wrench,
  FileWarning,
  Plus,
  Calendar,
  Eye,
  Pencil,
  Trash2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import {
  CATEGORIAS_MANUTENCAO,
  formatCurrency,
  formatMaintenanceCategory,
  formatNumber,
  sameMaintenanceCategory,
} from '@/services/api';
import { AppSelect, Btn, Chip, Empty, Modal, Pagination, Plate, PlateFilter } from '@/components/ui';
import { getMultaStatusTone } from '@/services/statusTones';
import { ehNic, multaOriginalDaNic, nicsDaMulta, normPlaca } from '@/services/multasService';
import { CustoFixoModal } from '@/components/custos/CustoFixoModal';
import {
  idCompetencia,
  situacaoDoCusto,
  totalMensalVigente,
  vencimentoDaCompetencia,
  vigenteNoMes,
} from '@/services/custosFixosService';
import { formatDateBR, localToday } from '@/services/financeiroLocal';
import { costPayload } from '@/services/operacional39Service';
import type { CustoFixo, Multa } from '@/types/frotawise';
import { RowActionsMenu } from '@/components/ui/RowActionsMenu';
import { httpClient } from '@/lib/http/client';
import { useQueryPrefetch } from '@/hooks/useQueryPrefetch';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { CACHE_TTL_MS } from '@/lib/queryCache';
import {
  fetchCustosFixosPaginado,
  fetchManutencoesPaginado,
  fetchMultasPaginado,
  type CustoFixoPaginadoItem,
  type ManutencaoPaginadaItem,
  type MultaPaginadaItem,
} from '@/services/paginatedApi';

const FINE_STATUS_OPTIONS = [
  { value: 'todos', label: 'Todas as situações' },
  { value: 'Pendente', label: 'Pendente' },
  { value: 'Em Recurso', label: 'Em Recurso' },
  { value: 'Paga', label: 'Paga' },
];

export default function CustosMultasPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    vehicles,
    maintenances,
    fines,
    totalMaintenanceCost,
    totalFinesCost,
    startEditMaint,
    handleDeleteMaintenance,
    startEditFine,
    handleDeleteFine,
    custosFixos,
    setCustosFixos,
    pagamentos,
    setPagamentos,
    showToast,
    setPendingConfirmation,
    liveMode,
    runLiveMutation,
  } = useEstoquePneus();

  const { capabilities } = useAuth();
  const canManageMaint = !liveMode || capabilities.canManageMaintenances;
  const canManageFines = !liveMode || capabilities.canManageFines;
  const canManageFixed = !liveMode || capabilities.canManageFixedCosts;

  const selectedTab = searchParams.get('aba');
  const expenseSubTab: 'maintenances' | 'fines' | 'fixed' =
    selectedTab === 'fines' || selectedTab === 'fixed' ? selectedTab : 'maintenances';
  const setExpenseSubTab = (tab: 'maintenances' | 'fines' | 'fixed') =>
    router.push(`/custos-multas?aba=${tab}`, { scroll: false });

  const [fixedModal, setFixedModal] = useState<{ custo: CustoFixo | null } | null>(null);
  const [newCostKey, setNewCostKey] = useState('');
  const hoje = localToday();
  const mesAtual = hoje.slice(0, 7);

  // Filtros e paginação independentes por aba
  const [maintPlate, setMaintPlate] = useState('');
  const debouncedMaintPlate = useDebouncedValue(maintPlate, 250);
  const [maintCategory, setMaintCategory] = useState('');
  const [maintPage, setMaintPage] = useState(1);
  const [maintPageSize, setMaintPageSize] = useState(25);

  const [finePlate, setFinePlate] = useState('');
  const debouncedFinePlate = useDebouncedValue(finePlate, 250);
  const [fineStatus, setFineStatus] = useState('todos');
  const [finePage, setFinePage] = useState(1);
  const [finePageSize, setFinePageSize] = useState(25);
  const [detailFine, setDetailFine] = useState<Multa | null>(null);

  const [fixedPlate, setFixedPlate] = useState('');
  const debouncedFixedPlate = useDebouncedValue(fixedPlate, 250);
  const [fixedPage, setFixedPage] = useState(1);
  const [fixedPageSize, setFixedPageSize] = useState(25);

  const maintPageFilters = JSON.stringify([debouncedMaintPlate, maintCategory, maintPageSize]);
  const [maintPageFilterKey, setmaintPageFilterKey] = useState(maintPageFilters);
  if (maintPageFilterKey !== maintPageFilters) { setmaintPageFilterKey(maintPageFilters); setMaintPage(1); }
  const finePageFilters = JSON.stringify([debouncedFinePlate, fineStatus, finePageSize]);
  const [finePageFilterKey, setfinePageFilterKey] = useState(finePageFilters);
  if (finePageFilterKey !== finePageFilters) { setfinePageFilterKey(finePageFilters); setFinePage(1); }
  const fixedPageFilters = JSON.stringify([debouncedFixedPlate, fixedPageSize]);
  const [fixedPageFilterKey, setfixedPageFilterKey] = useState(fixedPageFilters);
  if (fixedPageFilterKey !== fixedPageFilters) { setfixedPageFilterKey(fixedPageFilters); setFixedPage(1); }

  const fineLinks = useCachedQuery<Multa[]>({
    resource: 'multas:vinculos', params: { id: detailFine?.id }, domains: ['fines'],
    staleTimeMs: CACHE_TTL_MS.operational, enabled: liveMode && !!detailFine,
    fetcher: async signal => (await httpClient.get<Multa[]>(`/multas/${detailFine!.id}/vinculos`, { signal })).data,
  });

  // Consultas paginadas (somente a aba ativa dispara fetch; as demais são servidas do cache quando visitadas)
  const maintParams = useMemo(
    () => ({
      placa: debouncedMaintPlate.trim() || undefined,
      categoria: maintCategory || undefined,
      page: maintPage,
      pageSize: maintPageSize,
    }),
    [debouncedMaintPlate, maintCategory, maintPage, maintPageSize]
  );
  const maintQuery = useCachedQuery({
    resource: 'manutencoes:paginado',
    params: maintParams,
    domains: ['maintenances', 'vehicles'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode && expenseSubTab === 'maintenances',
    fetcher: (signal) => fetchManutencoesPaginado(maintParams, signal),
    errorFallback: 'Não foi possível carregar as manutenções.',
  });

  const finesParams = useMemo(
    () => ({
      placa: debouncedFinePlate.trim() || undefined,
      status: fineStatus !== 'todos' ? fineStatus : undefined,
      page: finePage,
      pageSize: finePageSize,
    }),
    [debouncedFinePlate, fineStatus, finePage, finePageSize]
  );
  const finesQuery = useCachedQuery({
    resource: 'multas:paginado',
    params: finesParams,
    domains: ['fines', 'vehicles'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode && expenseSubTab === 'fines',
    fetcher: (signal) => fetchMultasPaginado(finesParams, signal),
    errorFallback: 'Não foi possível carregar as multas.',
  });

  const fixedParams = useMemo(
    () => ({
      placa: debouncedFixedPlate.trim() || undefined,
      page: fixedPage,
      pageSize: fixedPageSize,
    }),
    [debouncedFixedPlate, fixedPage, fixedPageSize]
  );
  const fixedQuery = useCachedQuery({
    resource: 'custos-fixos:paginado',
    params: fixedParams,
    domains: ['fixedCosts', 'finance', 'vehicles'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode && expenseSubTab === 'fixed',
    fetcher: (signal) => fetchCustosFixosPaginado(fixedParams, signal),
    errorFallback: 'Não foi possível carregar os custos fixos.',
  });

  const activeQuery = expenseSubTab === 'maintenances' ? maintQuery : expenseSubTab === 'fines' ? finesQuery : fixedQuery;
  useQueryPrefetch(liveMode && !!activeQuery.data && !activeQuery.isFetching, [
    ...[{ resource: 'manutencoes:paginado', params: maintParams, domains: ['maintenances', 'vehicles'] as const, fetcher: fetchManutencoesPaginado, query: maintQuery, active: expenseSubTab === 'maintenances' },
      { resource: 'multas:paginado', params: finesParams, domains: ['fines', 'vehicles'] as const, fetcher: fetchMultasPaginado, query: finesQuery, active: expenseSubTab === 'fines' },
      { resource: 'custos-fixos:paginado', params: fixedParams, domains: ['fixedCosts', 'finance', 'vehicles'] as const, fetcher: fetchCustosFixosPaginado, query: fixedQuery, active: expenseSubTab === 'fixed' }]
      .filter(item => !item.active || item.query.data?.pagination.hasNext)
      .map(item => {
        const params = { ...item.params, page: item.active ? item.params.page + 1 : 1 };
        return { resource: item.resource, params, domains: item.domains, staleTimeMs: CACHE_TTL_MS.operational,
          fetcher: (signal: AbortSignal) => item.fetcher(params, signal) };
      }),
  ]);

  const plates = useMemo(() => vehicles.map((v) => v.placa).sort(), [vehicles]);
  const vehMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const plateOf = (veiculoId: string) => vehMap.get(veiculoId)?.placa;

  // Fallback local (DEMO) com paginação real em todas as 3 abas
  const demoMaint = useMemo(() => {
    if (liveMode) return null;
    const q = normPlaca(debouncedMaintPlate);
    const filtered = maintenances
      .filter(
        (m) =>
          (!q || normPlaca(vehMap.get(m.veiculoId)?.placa).includes(q)) &&
          (!maintCategory || sameMaintenanceCategory(m.categoria, maintCategory))
      )
      .sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.id.localeCompare(a.id));
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / maintPageSize));
    const safePage = Math.min(maintPage, totalPages);
    const items: ManutencaoPaginadaItem[] = filtered
      .slice((safePage - 1) * maintPageSize, safePage * maintPageSize)
      .map((m) => {
        const v = vehMap.get(m.veiculoId);
        return { ...m, veiculoPlaca: v?.placa || '', veiculoUf: v?.uf || 'BR' };
      });
    const extras: string[] = [];
    for (const m of maintenances) {
      const cat = formatMaintenanceCategory(m.categoria);
      if (
        cat &&
        !(CATEGORIAS_MANUTENCAO as readonly string[]).some((c) => sameMaintenanceCategory(c, cat)) &&
        !extras.some((c) => sameMaintenanceCategory(c, cat))
      ) {
        extras.push(cat);
      }
    }
    return {
      items,
      pagination: {
        page: safePage,
        pageSize: maintPageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary: {
        totalRegistros: maintenances.length,
        totalFiltrado: totalItems,
        valorTotal: filtered.reduce((s, m) => s + (Number(m.valor) || 0), 0),
        valorTotalGeral: totalMaintenanceCost,
        preventivas: filtered.filter((m) => m.tipo === 'Preventiva').length,
        corretivas: filtered.filter((m) => m.tipo === 'Corretiva').length,
      },
      facets: { categorias: [...CATEGORIAS_MANUTENCAO, ...extras] },
    };
  }, [liveMode, maintenances, vehMap, debouncedMaintPlate, maintCategory, maintPage, maintPageSize, totalMaintenanceCost]);

  const demoFines = useMemo(() => {
    if (liveMode) return null;
    const q = normPlaca(debouncedFinePlate);
    const filtered = fines
      .filter(
        (f) =>
          (!q || normPlaca(vehMap.get(f.veiculoId)?.placa).includes(q)) &&
          (fineStatus === 'todos' || f.status === fineStatus)
      )
      .sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.id.localeCompare(a.id));
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / finePageSize));
    const safePage = Math.min(finePage, totalPages);
    const items: MultaPaginadaItem[] = filtered
      .slice((safePage - 1) * finePageSize, safePage * finePageSize)
      .map((f) => {
        const v = vehMap.get(f.veiculoId);
        return {
          ...f,
          veiculoPlaca: v?.placa || '',
          veiculoUf: v?.uf || 'BR',
          nicsVinculadasCount: ehNic(f) ? 0 : nicsDaMulta(fines, f.id).length,
        };
      });
    return {
      items,
      pagination: {
        page: safePage,
        pageSize: finePageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary: {
        totalRegistros: fines.length,
        totalFiltrado: totalItems,
        valorTotal: filtered.reduce((s, f) => s + (Number(f.valor) || 0), 0),
        valorTotalGeral: totalFinesCost,
        pendentes: filtered.filter((f) => f.status === 'Pendente').length,
        pagas: filtered.filter((f) => f.status === 'Paga').length,
        emRecurso: filtered.filter((f) => f.status === 'Em Recurso').length,
      },
    };
  }, [liveMode, fines, vehMap, debouncedFinePlate, fineStatus, finePage, finePageSize, totalFinesCost]);

  const demoFixed = useMemo(() => {
    if (liveMode) return null;
    const q = normPlaca(debouncedFixedPlate);
    const filtered = custosFixos
      .filter((c) => !q || normPlaca(vehMap.get(c.veiculoId)?.placa).includes(q))
      .sort(
        (a, b) =>
          (vehMap.get(a.veiculoId)?.placa || '').localeCompare(vehMap.get(b.veiculoId)?.placa || '') ||
          a.descricao.localeCompare(b.descricao)
      );
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / fixedPageSize));
    const safePage = Math.min(fixedPage, totalPages);
    const items: CustoFixoPaginadoItem[] = filtered
      .slice((safePage - 1) * fixedPageSize, safePage * fixedPageSize)
      .map((c) => {
        const v = vehMap.get(c.veiculoId);
        let statusFinanceiroMes: CustoFixoPaginadoItem['statusFinanceiroMes'] = null;
        if (vigenteNoMes(c, mesAtual)) {
          const plan = pagamentos.find((p) => p.origem === 'custoFixo' && p.origemId === idCompetencia(c.id, mesAtual));
          const venc = vencimentoDaCompetencia(mesAtual, c.diaVencimento);
          if (plan?.pagas?.[0]) statusFinanceiroMes = { label: 'Pago', tone: 'teal', venc };
          else statusFinanceiroMes = venc < hoje ? { label: 'Vencido', tone: 'red', venc } : { label: 'A vencer', tone: 'blue', venc };
        }
        return {
          ...c,
          veiculoPlaca: v?.placa || '',
          veiculoUf: v?.uf || 'BR',
          statusFinanceiroMes,
        };
      });
    return {
      items,
      pagination: {
        page: safePage,
        pageSize: fixedPageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary: {
        totalRegistros: custosFixos.length,
        totalFiltrado: totalItems,
        totalMensalVigente: totalMensalVigente(custosFixos, mesAtual),
        porVeiculo: vehicles
          .map((v) => ({ veiculoId: v.id, placa: v.placa, uf: v.uf, total: totalMensalVigente(custosFixos, mesAtual, v.id) }))
          .filter((x) => x.total > 0),
      },
    };
  }, [liveMode, custosFixos, vehicles, vehMap, pagamentos, mesAtual, hoje, debouncedFixedPlate, fixedPage, fixedPageSize]);

  const activeMaint = liveMode ? maintQuery.data : demoMaint;
  const activeFines = liveMode ? finesQuery.data : demoFines;
  const activeFixed = liveMode ? fixedQuery.data : demoFixed;

  const maintCategoryOptions = useMemo(() => {
    const rawCats = activeMaint?.facets?.categorias ?? [...CATEGORIAS_MANUTENCAO];
    const merged: string[] = [...CATEGORIAS_MANUTENCAO];
    for (const c of rawCats) {
      const formatted = formatMaintenanceCategory(c);
      if (formatted && !merged.some((existing) => sameMaintenanceCategory(existing, formatted))) {
        merged.push(formatted);
      }
    }
    return [
      { value: '', label: 'Todas as categorias' },
      ...merged.map((cat) => ({ value: cat, label: cat })),
    ];
  }, [activeMaint?.facets?.categorias]);

  const saveFixed = (c: CustoFixo, onServerError?: (err: unknown) => void) => {
    const exists = Boolean(fixedModal?.custo);
    if (liveMode) {
      void runLiveMutation(
        exists ? 'put' : 'post',
        exists ? `/custos-fixos/${c.id}` : '/custos-fixos',
        costPayload(c),
        exists ? 'Custo fixo atualizado.' : 'Custo fixo cadastrado.',
        !exists,
        newCostKey,
        onServerError ? { onError: onServerError } : undefined
      ).then((ok) => {
        if (ok) setFixedModal(null);
      });
      return;
    }
    setCustosFixos((p) => (exists ? p.map((x) => (x.id === c.id ? c : x)) : [c, ...p]));
    setFixedModal(null);
    showToast(
      exists
        ? 'Custo fixo atualizado. O Financeiro já reflete a alteração.'
        : `Custo fixo lançado: ${formatCurrency(c.valorMensal)}/mês no Financeiro.`
    );
  };

  const deleteFixed = (c: CustoFixo & { veiculoPlaca?: string }) => {
    const plateText = c.veiculoPlaca || plateOf(c.veiculoId) || 'N/A';
    setPendingConfirmation({
      title: `Excluir custo fixo “${c.descricao}”?`,
      description: liveMode
        ? `Veículo ${plateText}. Custos com pagamentos registrados não podem ser excluídos; encerre a vigência para preservar o histórico.`
        : 'Todas as competências, inclusive pagas, sairão do Financeiro. Para manter o histórico, edite o mês final ou desative o custo.',
      confirmLabel: 'Excluir custo fixo',
      action: () => {
        if (liveMode) return runLiveMutation('delete', `/custos-fixos/${c.id}`, undefined, 'Custo fixo excluído.');
        setCustosFixos((p) => p.filter((x) => x.id !== c.id));
        setPagamentos((p) => p.filter((x) => !(x.origem === 'custoFixo' && x.origemId.startsWith(`${c.id}:`))));
        showToast('Custo fixo excluído.');
      },
    });
  };

  const maintCountBadge = activeMaint?.summary.totalRegistros ?? (!liveMode ? maintenances.length : null);
  const finesCountBadge = activeFines?.summary.totalRegistros ?? (!liveMode ? fines.length : null);
  const fixedCountBadge = activeFixed?.summary.totalRegistros ?? (!liveMode ? custosFixos.length : null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="seg" role="tablist">
          <button
            role="tab"
            aria-selected={expenseSubTab === 'maintenances'}
            className={expenseSubTab === 'maintenances' ? 'on' : ''}
            onClick={() => setExpenseSubTab('maintenances')}
          >
            <Wrench size={15} />
            Manutenções{maintCountBadge !== null ? ` (${formatNumber(maintCountBadge)})` : ''}
            {activeMaint?.summary && (
              <span className="ef-tab-extra"> · {formatCurrency(activeMaint.summary.valorTotalGeral)}</span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={expenseSubTab === 'fines'}
            className={expenseSubTab === 'fines' ? 'on' : ''}
            onClick={() => setExpenseSubTab('fines')}
          >
            <FileWarning size={15} />
            Multas{finesCountBadge !== null ? ` (${formatNumber(finesCountBadge)})` : ''}
            {activeFines?.summary && (
              <span className="ef-tab-extra"> · {formatCurrency(activeFines.summary.valorTotalGeral)}</span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={expenseSubTab === 'fixed'}
            className={expenseSubTab === 'fixed' ? 'on' : ''}
            onClick={() => setExpenseSubTab('fixed')}
          >
            <Calendar size={15} />
            Custos fixos{fixedCountBadge !== null ? ` (${formatNumber(fixedCountBadge)})` : ''}
            {activeFixed?.summary && (
              <span className="ef-tab-extra"> · {formatCurrency(activeFixed.summary.totalMensalVigente)}/mês</span>
            )}
          </button>
        </div>
        <div className="flex items-center gap-2 ef-expense-actions">
          {expenseSubTab === 'fixed' && canManageFixed && (
            <Btn
              v="primary"
              icon={Plus}
              onClick={() => {
                setNewCostKey(crypto.randomUUID());
                setFixedModal({ custo: null });
              }}
            >
              Cadastrar custo fixo
            </Btn>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {expenseSubTab === 'maintenances' ? (
          <>
            <PlateFilter id="plate-maint" value={maintPlate} onChange={setMaintPlate} plates={plates} />
            <AppSelect
              compact
              ariaLabel="Filtrar manutenções por categoria"
              value={maintCategory}
              onChange={(val) => setMaintCategory(val)}
              options={maintCategoryOptions}
              searchable={maintCategoryOptions.length > 8}
              searchPlaceholder="Buscar categoria..."
            />
            {(maintPlate.trim() || maintCategory) && (
              <>
                {activeMaint?.summary && (
                  <span className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                    {formatNumber(activeMaint.summary.totalFiltrado)} de{' '}
                    {formatNumber(activeMaint.summary.totalRegistros)} ·{' '}
                    <b className="mono">{formatCurrency(activeMaint.summary.valorTotal)}</b>
                  </span>
                )}
                <Btn
                  sm
                  onClick={() => {
                    setMaintPlate('');
                    setMaintCategory('');
                  }}
                >
                  Limpar filtros
                </Btn>
              </>
            )}
          </>
        ) : expenseSubTab === 'fines' ? (
          <>
            <PlateFilter id="plate-fines" value={finePlate} onChange={setFinePlate} plates={plates} />
            <AppSelect
              compact
              ariaLabel="Filtrar multas por situação"
              value={fineStatus}
              onChange={(val) => setFineStatus(val)}
              options={FINE_STATUS_OPTIONS}
            />
            {(finePlate.trim() || fineStatus !== 'todos') && (
              <>
                {activeFines?.summary && (
                  <span className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                    {formatNumber(activeFines.summary.totalFiltrado)} de{' '}
                    {formatNumber(activeFines.summary.totalRegistros)} ·{' '}
                    <b className="mono">{formatCurrency(activeFines.summary.valorTotal)}</b>
                  </span>
                )}
                <Btn
                  sm
                  onClick={() => {
                    setFinePlate('');
                    setFineStatus('todos');
                  }}
                >
                  Limpar filtros
                </Btn>
              </>
            )}
          </>
        ) : (
          <>
            <PlateFilter id="plate-fixed" value={fixedPlate} onChange={setFixedPlate} plates={plates} />
            {fixedPlate.trim() && (
              <Btn sm onClick={() => setFixedPlate('')}>
                Limpar filtro
              </Btn>
            )}
          </>
        )}
      </div>

      <div className="card overflow-hidden ef-rise" key={expenseSubTab}>
        {expenseSubTab === 'fixed' ? (
          <>
            {activeFixed?.summary && (
              <div
                className="px-5 py-3.5 flex flex-wrap items-center gap-2"
                style={{ borderBottom: '1px solid var(--line2)' }}
              >
                <span className="ef-t13 font-semibold mr-1">Fixo mensal por veículo:</span>
                {activeFixed.summary.porVeiculo.length === 0 ? (
                  <span className="ef-t13" style={{ color: 'var(--mute)' }}>
                    nenhum custo vigente neste mês
                  </span>
                ) : (
                  activeFixed.summary.porVeiculo.map((item) => (
                    <Chip key={item.veiculoId} tone="blue">
                      <span className="mono">{item.placa}</span> · {formatCurrency(item.total)}/mês
                    </Chip>
                  ))
                )}
                <span className="ef-t12_5 ml-auto" style={{ color: 'var(--mute)' }}>
                  Total do mês: <b className="mono">{formatCurrency(activeFixed.summary.totalMensalVigente)}</b> ·
                  lançado automaticamente no Financeiro
                </span>
              </div>
            )}

            {liveMode && fixedQuery.error ? (
              <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
                <span className="ef-t13 flex items-center gap-2">
                  <AlertTriangle size={16} style={{ color: 'var(--red)' }} />
                  {fixedQuery.error}
                </span>
                <Btn sm icon={RefreshCw} onClick={() => void fixedQuery.refetch(true)}>
                  Tentar novamente
                </Btn>
              </div>
            ) : liveMode && fixedQuery.isLoading && !activeFixed ? (
              <div className="p-5 space-y-3" role="status" aria-label="Carregando custos fixos…">
                {[0, 1, 2, 3].map(row => <div key={row} className="ef-skeleton h-10 w-full" />)}
              </div>
            ) : !activeFixed || activeFixed.items.length === 0 ? (
              <Empty
                icon={Calendar}
                title={fixedPlate.trim() ? 'Nenhum custo fixo para esta placa' : 'Nenhum custo fixo lançado'}
                text={
                  fixedPlate.trim()
                    ? 'Ajuste ou limpe o filtro de placa.'
                    : 'Lance seguro, IPVA, rastreador, financiamento… Cada mês entra sozinho no Financeiro.'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl ef-compact">
                  <thead>
                    <tr>
                      <th>Veículo</th>
                      <th>Custo</th>
                      <th className="ef-tr">Valor mensal</th>
                      <th className="ef-tc">Vencimento</th>
                      <th>Vigência</th>
                      <th className="ef-tc">Situação</th>
                      <th className="ef-tc">Mês atual (Financeiro)</th>
                      {canManageFixed && <th className="ef-tr">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {activeFixed.items.map((c) => {
                      const sit = situacaoDoCusto(c, mesAtual);
                      const fin = c.statusFinanceiroMes;
                      return (
                        <tr key={c.id}>
                          <td className="ef-cell-plate">
                            {c.veiculoPlaca ? <Plate code={c.veiculoPlaca} uf={c.veiculoUf} /> : 'N/A'}
                          </td>
                          <td>
                            <div className="font-semibold ef-cell-truncate" title={c.descricao}>
                              {c.descricao}
                            </div>
                            <div className="ef-t12 ef-cell-truncate" style={{ color: 'var(--mute)' }}>
                              {c.categoria}
                              {c.obs ? ` · ${c.obs}` : ''}
                            </div>
                          </td>
                          <td className="mono text-right font-bold whitespace-nowrap">{formatCurrency(c.valorMensal)}</td>
                          <td className="mono text-center whitespace-nowrap">dia {c.diaVencimento}</td>
                          <td className="mono whitespace-nowrap ef-t12_5">
                            {c.inicio.split('-').reverse().join('/')} → {c.fim ? c.fim.split('-').reverse().join('/') : 'sem fim'}
                          </td>
                          <td className="text-center whitespace-nowrap">
                            <Chip tone={sit === 'Ativo' ? 'teal' : sit === 'Futuro' ? 'blue' : 'gray'}>{sit}</Chip>
                          </td>
                          <td className="text-center whitespace-nowrap">
                            {fin ? (
                              <Chip tone={fin.tone}>
                                {fin.label} · {fin.venc.split('-').reverse().slice(0, 2).join('/')}
                              </Chip>
                            ) : (
                              <span style={{ color: 'var(--mute)' }}>—</span>
                            )}
                          </td>
                          {canManageFixed && (
                            <td className="text-right whitespace-nowrap">
                              <RowActionsMenu
                                label={`Ações do custo fixo ${c.descricao}`}
                                actions={[
                                  {
                                    label: 'Editar custo fixo',
                                    icon: Pencil,
                                    onClick: () => {
                                      setNewCostKey('');
                                      setFixedModal({ custo: c });
                                    },
                                  },
                                  {
                                    label: 'Excluir custo fixo',
                                    icon: Trash2,
                                    danger: true,
                                    onClick: () => deleteFixed(c),
                                  },
                                ]}
                              />
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <Pagination
              page={activeFixed?.pagination.page ?? fixedPage}
              pageSize={activeFixed?.pagination.pageSize ?? fixedPageSize}
              totalItems={activeFixed?.pagination.totalItems ?? 0}
              totalPages={activeFixed?.pagination.totalPages ?? 1}
              onPageChange={setFixedPage}
              onPageSizeChange={(next) => {
                setFixedPageSize(next);
                setFixedPage(1);
              }}
              isLoading={liveMode && fixedQuery.isFetching}
              itemLabel="custo fixo"
              itemLabelPlural="custos fixos"
            />
          </>
        ) : expenseSubTab === 'maintenances' ? (
          <>
            {liveMode && maintQuery.error ? (
              <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
                <span className="ef-t13 flex items-center gap-2">
                  <AlertTriangle size={16} style={{ color: 'var(--red)' }} />
                  {maintQuery.error}
                </span>
                <Btn sm icon={RefreshCw} onClick={() => void maintQuery.refetch(true)}>
                  Tentar novamente
                </Btn>
              </div>
            ) : liveMode && maintQuery.isLoading && !activeMaint ? (
              <div className="p-5 space-y-3" role="status" aria-label="Carregando manutenções…">
                {[0, 1, 2, 3].map(row => <div key={row} className="ef-skeleton h-10 w-full" />)}
              </div>
            ) : !activeMaint || activeMaint.items.length === 0 ? (
              <Empty
                icon={Wrench}
                title={
                  maintPlate.trim() || maintCategory
                    ? 'Nenhuma manutenção encontrada com os filtros atuais'
                    : 'Nenhuma manutenção lançada'
                }
                text={
                  maintPlate.trim() || maintCategory
                    ? 'Ajuste ou limpe o filtro de placa/categoria para ver os demais registros.'
                    : 'Registre a primeira ordem de serviço da frota.'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl ef-compact ef-maint-table">
                  <thead>
                    <tr>
                      <th>O.S. / data</th>
                      <th>Veículo</th>
                      <th>Tipo / categoria</th>
                      <th className="ef-tr">KM</th>
                      <th>Descrição</th>
                      <th className="ef-tr">Valor</th>
                      {canManageMaint && <th className="ef-tr">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {activeMaint.items.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap">
                          <div className="mono font-bold">{m.osNumero || '—'}</div>
                          <div className="ef-t12 mono" style={{ color: 'var(--mute)' }}>
                            {formatDateBR(m.data)}
                          </div>
                        </td>
                        <td className="ef-cell-plate">
                          {m.veiculoPlaca ? <Plate code={m.veiculoPlaca} uf={m.veiculoUf} /> : 'N/A'}
                        </td>
                        <td className="whitespace-nowrap">
                          <Chip
                            tone={
                              m.tipo === 'Corretiva' ? 'red' : m.tipo === 'Preventiva' ? 'teal' : 'amber'
                            }
                          >
                            {m.tipo}
                          </Chip>
                          {m.categoria && (
                            <div className="ef-t12 mt-1" style={{ color: 'var(--mute)' }}>
                              {formatMaintenanceCategory(m.categoria)}
                              {m.peca ? ` · ${m.peca}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="mono text-right whitespace-nowrap">
                          {m.km !== null && m.km !== undefined ? `${formatNumber(m.km)} km` : '—'}
                        </td>
                        <td>
                          <span className="ef-cell-truncate-wide" title={m.descricao}>
                            {m.descricao}
                          </span>
                          <div className="ef-t12" style={{ color: 'var(--mute)' }}>{m.fornecedor || 'Oficina não informada'}</div>
                        </td>

                        <td className="mono text-right font-bold whitespace-nowrap">{formatCurrency(m.valor)}</td>
                        {canManageMaint && (
                          <td className="text-right whitespace-nowrap">
                            <RowActionsMenu
                              label={`Ações da manutenção ${m.osNumero || m.descricao}`}
                              actions={[
                                { label: 'Editar manutenção', icon: Pencil, onClick: () => startEditMaint(m) },
                                {
                                  label: 'Excluir manutenção',
                                  icon: Trash2,
                                  danger: true,
                                  onClick: () => handleDeleteMaintenance(m),
                                },
                              ]}
                            />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <Pagination
              page={activeMaint?.pagination.page ?? maintPage}
              pageSize={activeMaint?.pagination.pageSize ?? maintPageSize}
              totalItems={activeMaint?.pagination.totalItems ?? 0}
              totalPages={activeMaint?.pagination.totalPages ?? 1}
              onPageChange={setMaintPage}
              onPageSizeChange={(next) => {
                setMaintPageSize(next);
                setMaintPage(1);
              }}
              isLoading={liveMode && maintQuery.isFetching}
              itemLabel="manutenção"
              itemLabelPlural="manutenções"
            />
          </>
        ) : (
          <>
            {liveMode && finesQuery.error ? (
              <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
                <span className="ef-t13 flex items-center gap-2">
                  <AlertTriangle size={16} style={{ color: 'var(--red)' }} />
                  {finesQuery.error}
                </span>
                <Btn sm icon={RefreshCw} onClick={() => void finesQuery.refetch(true)}>
                  Tentar novamente
                </Btn>
              </div>
            ) : liveMode && finesQuery.isLoading && !activeFines ? (
              <div className="p-5 space-y-3" role="status" aria-label="Carregando multas…">
                {[0, 1, 2, 3].map(row => <div key={row} className="ef-skeleton h-10 w-full" />)}
              </div>
            ) : !activeFines || activeFines.items.length === 0 ? (
              <Empty
                icon={FileWarning}
                title={
                  finePlate.trim() || fineStatus !== 'todos'
                    ? 'Nenhuma multa encontrada para este filtro'
                    : 'Nenhuma multa lançada'
                }
                text={
                  finePlate.trim() || fineStatus !== 'todos'
                    ? 'Ajuste ou limpe os filtros para ver os demais registros.'
                    : 'As multas lançadas entram automaticamente nas despesas do veículo.'
                }
              />
            ) : (
              <>
                <div className="ef-desktop-fines overflow-x-auto">
                  <table className="tbl ef-compact ef-fines-table ef-record-table">
                    <thead>
                      <tr>
                        <th>Multa / data</th>
                        <th>Veículo</th>
                        <th>Infração</th>
                        <th>Situação / valor</th>
                        <th className="ef-tr">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeFines.items.map((f) => {
                        const nic = ehNic(f);
                        return (
                          <tr key={f.id}>
                            <td className="whitespace-nowrap">
                              <button
                                className="ef-entity-link mono whitespace-nowrap"
                                type="button"
                                onClick={() => setDetailFine(f)}
                              >
                                {f.codigo || 'Multa'}
                              </button>
                              <div className="ef-record-secondary mono">
                                {formatDateBR(f.data)} · {f.pontos} pts
                              </div>
                            </td>
                            <td className="ef-cell-plate">
                              {f.veiculoPlaca ? <Plate code={f.veiculoPlaca} uf={f.veiculoUf} /> : 'N/A'}
                            </td>
                            <td>
                              <span className="ef-record-description" title={f.motivo}>
                                {nic && <Chip tone="red">NIC</Chip>} {f.motivo}
                              </span>
                              {f.nicsVinculadasCount > 0 && (
                                <div className="ef-record-secondary">
                                  {f.nicsVinculadasCount} NIC vinculada{f.nicsVinculadasCount > 1 ? 's' : ''}
                                </div>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              <Chip tone={getMultaStatusTone(f.status)}>{f.status}</Chip>
                              <div
                                className="ef-record-secondary mono"
                                style={{ color: 'var(--red-ink)', fontWeight: 700 }}
                              >
                                {formatCurrency(f.valor)}
                              </div>
                            </td>
                            <td className="ef-tr whitespace-nowrap">
                              <RowActionsMenu
                                label={`Ações da multa ${f.codigo || f.id}`}
                                actions={[
                                  { label: 'Ver detalhes', icon: Eye, onClick: () => setDetailFine(f) },
                                  ...(canManageFines
                                    ? [
                                        { label: 'Editar multa', icon: Pencil, onClick: () => startEditFine(f) },
                                        {
                                          label: 'Excluir multa',
                                          icon: Trash2,
                                          danger: true,
                                          onClick: () => handleDeleteFine(f),
                                        },
                                      ]
                                    : []),
                                ]}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="ef-mobile-fines">
                  {activeFines.items.map((f) => {
                    const nic = ehNic(f);
                    return (
                      <article key={f.id} className="ef-mobile-fine-card">
                        <div className="ef-mobile-fine-head">
                          <div className="min-w-0">
                            <button
                              type="button"
                              className="ef-entity-link mono"
                              onClick={() => setDetailFine(f)}
                            >
                              {f.codigo || 'Multa'}
                            </button>
                            <small>
                              {formatDateBR(f.data)} · {f.pontos} pontos
                            </small>
                          </div>
                          <Chip tone={getMultaStatusTone(f.status)}>{f.status}</Chip>
                        </div>
                        <div className="ef-mobile-fine-vehicle">
                          {f.veiculoPlaca ? <Plate code={f.veiculoPlaca} uf={f.veiculoUf} /> : 'Veículo não encontrado'}
                          <span className="mono ef-t11">{f.ait || 'Sem AIT'}</span>
                        </div>
                        <p className="ef-mobile-fine-reason">
                          {nic && <Chip tone="red">NIC</Chip>} {f.motivo}
                        </p>
                        <div className="ef-mobile-fine-bottom">
                          <div>
                            <small>Valor da multa</small>
                            <b className="mono">{formatCurrency(f.valor)}</b>
                          </div>
                          <div>
                            <small>Motorista</small>
                            <b>
                              {f.identificado === false && !nic
                                ? 'Não identificado'
                                : f.motorista || 'Não informado'}
                            </b>
                          </div>
                        </div>
                        <div className="ef-mobile-fine-actions">
                          <span className="ef-t12" style={{ color: 'var(--mute)' }}>
                            Toque no código para ver detalhes
                          </span>
                          <RowActionsMenu
                            label={`Ações da multa ${f.codigo || f.id}`}
                            actions={[
                              { label: 'Ver detalhes', icon: Eye, onClick: () => setDetailFine(f) },
                              ...(canManageFines
                                ? [
                                    { label: 'Editar multa', icon: Pencil, onClick: () => startEditFine(f) },
                                    {
                                      label: 'Excluir multa',
                                      icon: Trash2,
                                      danger: true,
                                      onClick: () => handleDeleteFine(f),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}

            <Pagination
              page={activeFines?.pagination.page ?? finePage}
              pageSize={activeFines?.pagination.pageSize ?? finePageSize}
              totalItems={activeFines?.pagination.totalItems ?? 0}
              totalPages={activeFines?.pagination.totalPages ?? 1}
              onPageChange={setFinePage}
              onPageSizeChange={(next) => {
                setFinePageSize(next);
                setFinePage(1);
              }}
              isLoading={liveMode && finesQuery.isFetching}
              itemLabel="multa"
              itemLabelPlural="multas"
            />
          </>
        )}
      </div>

      {fixedModal && (
        <CustoFixoModal
          vehicles={vehicles}
          custo={fixedModal.custo}
          defaultVeiculoId={
            fixedPlate ? vehicles.find((v) => normPlaca(v.placa) === normPlaca(fixedPlate))?.id : undefined
          }
          onSave={saveFixed}
          onClose={() => setFixedModal(null)}
          onError={(m) => showToast(m, 'error')}
        />
      )}

      {detailFine && (
        <FineDetailModal
          linksLoading={liveMode && fineLinks.isLoading}
          linksError={fineLinks.error}
          fine={detailFine}
          fines={liveMode ? fineLinks.data ?? [] : fines}
          plate={plateOf(detailFine.veiculoId)}
          onClose={() => setDetailFine(null)}
          onOpen={(id) => {
            const target = (liveMode ? fineLinks.data ?? [] : fines).find((x) => x.id === id) || null;
            if (target) setDetailFine(target);
          }}
          liveMode={liveMode}
        />
      )}
    </div>
  );
}

function FineDetailModal({
  linksLoading, linksError,
  fine,
  fines,
  plate,
  onClose,
  onOpen,
  liveMode,
}: {
  linksLoading?: boolean;
  linksError?: string | null;
  fine: Multa;
  fines: Multa[];
  plate?: string;
  onClose: () => void;
  onOpen: (id: string) => void;
  liveMode: boolean;
}) {
  const nic = ehNic(fine);
  const original = nic ? multaOriginalDaNic(fines, fine) : undefined;
  const nics = nic ? [] : nicsDaMulta(fines, fine.id);
  const rows: [string, React.ReactNode][] = [
    ['ID do registro', <span key="c" className="mono font-bold">{fine.codigo || '—'}</span>],
    ['Tipo de lançamento', nic ? <Chip tone="red">NIC</Chip> : <Chip tone="gray">Multa</Chip>],
    ['AIT', <span key="a" className="mono">{fine.ait}</span>],
    ['Placa', <span key="p" className="mono">{plate || 'N/A'}</span>],
    ['Data', formatDateBR(fine.data)],
    ['Infração', fine.motivo],
    ['Motorista', fine.identificado === false && !nic ? 'Não identificado' : fine.motorista],
    ['Status', <Chip key="s" tone={getMultaStatusTone(fine.status)}>{fine.status}</Chip>],
    ['Valor', <b key="v">{formatCurrency(fine.valor)}</b>],
  ];
  return (
    <Modal wide title={`Detalhes · ${fine.codigo || fine.ait}`} onClose={onClose}>
      <div className="space-y-4">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 ef-t13">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className="ef-t12" style={{ color: 'var(--mute)' }}>
                {k}
              </dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        {linksLoading && <p role="status">Carregando vínculos…</p>}
        {linksError && <p role="alert">{linksError}</p>}
        {nic && !linksLoading && !linksError && (
          <div className="card p-4">
            <div className="ef-t13 font-semibold mb-2">Multa original</div>
            {original ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="mono font-bold">{original.codigo}</span>{' '}
                  <span className="mono ef-t12_5">{original.ait}</span>
                  <div className="ef-t12_5 truncate" style={{ color: 'var(--mute)' }}>
                    {formatDateBR(original.data)} · {original.motivo}
                  </div>
                </div>
                <Btn sm onClick={() => onOpen(original.id)}>
                  Abrir multa original
                </Btn>
              </div>
            ) : (
              <div className="ef-t13" style={{ color: 'var(--mute)' }}>
                A multa original deste vínculo não foi localizada.
              </div>
            )}
          </div>
        )}

        {!linksLoading && !linksError && !nic && (
          <div className="card p-4">
            <div className="ef-t13 font-semibold mb-2">NIC vinculadas ({nics.length})</div>
            {nics.length === 0 ? (
              <div className="ef-t13" style={{ color: 'var(--mute)' }}>
                {liveMode
                  ? 'Nenhuma NIC vinculada a esta multa até o momento.'
                  : 'Nenhuma NIC lançada para esta multa. Use “Lançar multa / NIC” e escolha NIC para vincular a este ID.'}
              </div>
            ) : (
              nics.map((n) => (
                <div
                  key={n.id}
                  className="flex items-center justify-between gap-3 ef-py1_5"
                  style={{ borderTop: '1px solid var(--line2)' }}
                >
                  <div>
                    <span className="mono font-bold">{n.codigo}</span>{' '}
                    <Chip tone={getMultaStatusTone(n.status)}>{n.status}</Chip>
                    <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                      {formatDateBR(n.data)} · {n.motivo}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <b className="mono">{formatCurrency(n.valor)}</b>
                    <Btn sm onClick={() => onOpen(n.id)}>
                      Abrir
                    </Btn>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
