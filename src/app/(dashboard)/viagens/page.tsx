'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { tripPayload } from '@/services/operacional39Service';
import {
  Route,
  Plus,
  Fuel,
  DollarSign,
  Gauge,
  CheckCircle2,
  Eye,
  Pencil,
  Trash2,
  ReceiptText,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency, formatNumber, today } from '@/services/api';
import {
  AppSelect,
  Btn,
  Chip,
  Empty,
  Field,
  FormActions,
  FormErrorBanner,
  Kpi,
  Modal,
  Pagination,
  Plate,
  PlateFilter,
  SectionHead,
  cx,
} from '@/components/ui';
import { useFormValidation } from '@/hooks/useFormValidation';
import {
  validateDecimal,
  validateInteger,
  validateIsoDate,
  validateOptionalMaxLength,
} from '@/lib/validation';
import { normPlaca } from '@/services/multasService';
import {
  distanciaViagem,
  proximoNumeroViagem,
  sortTripsOperational,
  totalAbastecimentoViagem,
  totalDespesasViagem,
  totalItensViagem,
  validarViagem,
} from '@/services/viagensService';
import { formatDateBR } from '@/services/financeiroLocal';
import type { DespesaViagem, ItemViagem, Viagem } from '@/types/frotawise';
import { RowActionsMenu } from '@/components/ui/RowActionsMenu';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { CACHE_TTL_MS } from '@/lib/queryCache';
import { fetchViagensPaginado, type ViagemPaginadaItem, type ViagemPaginadaSummary } from '@/services/paginatedApi';

interface TripForm {
  numero: string;
  veiculoId: string;
  data: string;
  origem: string;
  destino: string;
  kmInicial: string;
  kmFinal: string;
  obs: string;
  itens: ItemViagem[];
  despesas: DespesaViagem[];
}

const TRIP_STATUS_OPTIONS = [
  { value: 'todas', label: 'Todas as viagens' },
  { value: 'andamento', label: 'Em andamento' },
  { value: 'concluidas', label: 'Concluídas' },
];

export default function ViagensPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    vehicles,
    trips,
    setTrips,
    fuelings,
    setVehicles,
    syncOdometers,
    maintenances,
    setFuelings,
    showToast,
    setPendingConfirmation,
    liveMode,
    runLiveMutation,
  } = useEstoquePneus();

  const { capabilities } = useAuth();
  const canWriteTrips = !liveMode || capabilities.canManageTrips;

  const [plate, setPlate] = useState('');
  const debouncedPlate = useDebouncedValue(plate, 250);
  const [statusFilter, setStatusFilter] = useState<'todas' | 'andamento' | 'concluidas'>('todas');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginTrip, setEditingOriginTrip] = useState<Viagem | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<TripForm | null>(null);
  const [createKey, setCreateKey] = useState('');
  const [completing, setCompleting] = useState<Viagem | null>(null);
  const [completionKm, setCompletionKm] = useState('');
  const [detailTrip, setDetailTrip] = useState<ViagemPaginadaItem | null>(null);
  const handledDeepLink = useRef('');

  const setPageFilters = JSON.stringify([debouncedPlate, statusFilter, pageSize]);
  const [currentPageFiltersKey, setPageFiltersKey] = useState(setPageFilters);
  if (currentPageFiltersKey !== setPageFilters) { setPageFiltersKey(setPageFilters); setPage(1); }

  const queryParams = useMemo(
    () => ({
      placa: debouncedPlate.trim() || undefined,
      situacao: statusFilter,
      page,
      pageSize,
    }),
    [debouncedPlate, statusFilter, page, pageSize]
  );

  const tripsQuery = useCachedQuery({
    resource: 'viagens:paginado',
    params: queryParams,
    domains: ['trips', 'fuelings', 'vehicles'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode,
    fetcher: (signal) => fetchViagensPaginado(queryParams, signal),
    prefetchPage: (next, signal) => fetchViagensPaginado({ ...queryParams, page: Number(next.page) }, signal),
    errorFallback: 'Não foi possível carregar as viagens.',
  });

  const demoComputed = useMemo(() => {
    if (liveMode) return null;
    const vehMap = new Map(vehicles.map((v) => [v.id, v]));
    const q = normPlaca(debouncedPlate);
    const filtered = sortTripsOperational(
      trips
        .filter((t) => !q || normPlaca(vehMap.get(t.veiculoId)?.placa).includes(q))
        .filter((t) => statusFilter === 'todas' || (statusFilter === 'andamento' ? t.kmFinal === null : t.kmFinal !== null))
    );

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const items: ViagemPaginadaItem[] = filtered
      .slice((safePage - 1) * pageSize, safePage * pageSize)
      .map((t) => {
        const v = vehMap.get(t.veiculoId);
        return { ...t, veiculoPlaca: v?.placa || '', veiculoUf: v?.uf || 'BR' };
      });

    const summary: ViagemPaginadaSummary = {
      totalViagens: totalItems,
      emAndamento: filtered.filter((t) => t.kmFinal === null).length,
      concluidas: filtered.filter((t) => t.kmFinal !== null).length,
      totalKm: filtered.reduce((a, t) => a + (distanciaViagem(t) ?? 0), 0),
      totalReceita: filtered.reduce((a, t) => a + totalItensViagem(t), 0),
      totalDespesa: filtered.reduce((a, t) => a + totalDespesasViagem(t), 0),
      totalAbastecimento: filtered.reduce((a, t) => a + totalAbastecimentoViagem(t), 0),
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
  }, [liveMode, vehicles, trips, debouncedPlate, statusFilter, page, pageSize]);

  const activeData = liveMode ? tripsQuery.data : demoComputed;
  const rows: ViagemPaginadaItem[] = activeData?.items ?? [];
  const summary = activeData?.summary ?? null;
  const pagination = activeData?.pagination ?? {
    page,
    pageSize,
    totalItems: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  };

  const tripValidation = useFormValidation<TripForm>(
    (draft) => {
      const errs: Record<string, string> = {};
      const numErr = validateInteger(draft.numero, {
        required: true,
        min: 1,
        label: 'Nº da viagem',
        requiredMessage: 'Informe o número da viagem.',
      });
      if (numErr) {
        errs.numero = numErr;
      } else if (
        !liveMode &&
        trips.some((t) => t.id !== editingId && Number(t.numero) === Number(draft.numero))
      ) {
        errs.numero = `Já existe uma viagem cadastrada com o número ${draft.numero}.`;
      }
      if (!draft.veiculoId) errs.veiculoId = 'Selecione um veículo.';
      const dataErr = validateIsoDate(draft.data, { required: true });
      if (dataErr) errs.data = dataErr;
      const origErr = validateOptionalMaxLength(draft.origem, 255, 'Origem');
      if (origErr) errs.origem = origErr;
      const destErr = validateOptionalMaxLength(draft.destino, 255, 'Destino');
      if (destErr) errs.destino = destErr;
      const kmIniErr = validateInteger(draft.kmInicial, {
        required: true,
        min: 0,
        label: 'KM inicial',
        requiredMessage: 'Informe o KM inicial da viagem.',
      });
      if (kmIniErr) errs.kmInicial = kmIniErr;
      if (draft.kmFinal !== '') {
        const kmFimErr = validateInteger(draft.kmFinal, { min: 0, label: 'KM final' });
        if (kmFimErr) errs.kmFinal = kmFimErr;
        else if (!kmIniErr && Number(draft.kmFinal) < Number(draft.kmInicial)) {
          errs.kmFinal = 'O KM final não pode ser menor que o KM inicial.';
        }
      }
      draft.itens.forEach((it, idx) => {
        const hasAny = it.descricao.trim() !== '' || Number(it.valor) > 0;
        if (hasAny && !it.descricao.trim()) {
          errs[`itens.${idx}.descricao`] = 'Informe a descrição do item.';
        }
        const qtdErr = validateDecimal(String(it.quantidade ?? ''), {
          required: true,
          gt: 0,
          label: `Quantidade do item ${idx + 1}`,
        });
        if (qtdErr) errs[`itens.${idx}.quantidade`] = qtdErr;
        if (Number(it.valor) < 0 || !Number.isFinite(Number(it.valor))) {
          errs[`itens.${idx}.valor`] = 'Informe um valor válido (maior ou igual a zero).';
        }
      });
      draft.despesas.forEach((d, idx) => {
        if (d.origem === 'abastecimento') return;
        if (Number(d.valor) > 0 && !d.descricao.trim()) {
          errs[`despesas.${idx}.descricao`] = 'Informe a descrição da despesa.';
        }
        if (Number(d.valor) < 0 || !Number.isFinite(Number(d.valor))) {
          errs[`despesas.${idx}.valor`] = 'Informe um valor válido (maior ou igual a zero).';
        }
      });
      const obsErr = validateOptionalMaxLength(draft.obs, 5000, 'Observações');
      if (obsErr) errs.obs = obsErr;
      return errs;
    },
    {
      fieldOrder: ['numero', 'veiculoId', 'data', 'origem', 'destino', 'kmInicial', 'kmFinal', 'obs'],
    }
  );

  const completionValidation = useFormValidation<{ completionKm: string }>(
    (draft) => {
      const errs: Record<string, string> = {};
      const kmErr = validateInteger(draft.completionKm, {
        required: true,
        min: 0,
        label: 'KM final',
        requiredMessage: 'Informe o KM final registrado no veículo.',
      });
      if (kmErr) {
        errs.completionKm = kmErr;
      } else if (completing && Number(draft.completionKm) < completing.kmInicial) {
        errs.completionKm = `O KM final não pode ser menor que o KM inicial (${formatNumber(completing.kmInicial)} km).`;
      }
      return errs;
    },
    {
      fieldOrder: ['completionKm'],
      fieldAliases: { kmFinal: 'completionKm' },
    }
  );

  const startCompletion = (trip: Viagem) => {
    completionValidation.resetValidation();
    setCompleting(trip);
    setCompletionKm('');
  };
  const closeCompletion = () => {
    setCompleting(null);
    completionValidation.resetValidation();
    if (searchParams.has('concluir')) router.replace('/viagens', { scroll: false });
  };

  // Deep link vindo da home: ?concluir=<id>. Como viagens em andamento aparecem primeiro, já está na página 1.
  const completionTarget = searchParams.get('concluir');
  useEffect(() => {
    if (!canWriteTrips || !completionTarget || completionTarget === handledDeepLink.current) return;
    const trip =
      rows.find((t) => t.id === completionTarget && t.kmFinal === null) ||
      trips.find((t) => t.id === completionTarget && t.kmFinal === null);
    if (!trip) return;
    handledDeepLink.current = completionTarget;
    startCompletion(trip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canWriteTrips, completionTarget, rows, trips]);

  const plates = useMemo(() => vehicles.map((v) => v.placa).sort(), [vehicles]);

  const nextSuggestedNumber = () => {
    const maxFromRows = rows.reduce((m, t) => Math.max(m, Number(t.numero) || 0), 0);
    const maxFromStore = proximoNumeroViagem(trips) - 1;
    const minFromTotal = summary?.totalViagens ?? 0;
    return Math.max(maxFromRows, maxFromStore, minFromTotal) + 1;
  };

  const blank = (veiculoId = ''): TripForm => ({
    numero: String(nextSuggestedNumber()),
    veiculoId,
    data: today(),
    origem: '',
    destino: '',
    kmInicial: veiculoId ? String(vehicles.find((v) => v.id === veiculoId)?.kmAtual ?? '') : '',
    kmFinal: '',
    obs: '',
    itens: [],
    despesas: [],
  });

  const openNew = () => {
    tripValidation.resetValidation();
    setEditingId(null);
    setEditingOriginTrip(null);
    setCreateKey(crypto.randomUUID());
    setForm(blank());
    setOpen(true);
  };
  const openEdit = (t: Viagem) => {
    tripValidation.resetValidation();
    setEditingId(t.id);
    setEditingOriginTrip(t);
    setCreateKey('');
    setForm({
      numero: String(t.numero),
      veiculoId: t.veiculoId,
      data: t.data,
      origem: t.origem || '',
      destino: t.destino || '',
      kmInicial: String(t.kmInicial),
      kmFinal: t.kmFinal === null ? '' : String(t.kmFinal),
      obs: t.obs || '',
      itens: t.itens || [],
      despesas: t.despesas || [],
    });
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setEditingId(null);
    setEditingOriginTrip(null);
    setForm(null);
    tripValidation.resetValidation();
  };

  const persistTrip = (
    trip: Viagem,
    old: Viagem | undefined,
    onSuccess: () => void,
    onServerError?: (err: unknown) => void
  ) => {
    if (liveMode) {
      const payload = tripPayload(trip);
      const changes = {
        data: payload.data,
        origem: payload.origem,
        destino: payload.destino,
        kmInicial: payload.kmInicial,
        kmFinal: payload.kmFinal,
        obs: payload.obs,
        itens: payload.itens,
        despesas: payload.despesas,
      };
      void runLiveMutation(
        old ? 'patch' : 'post',
        old ? `/viagens/${old.id}` : '/viagens',
        old ? changes : payload,
        old ? 'Viagem atualizada.' : 'Viagem cadastrada.',
        !old,
        createKey,
        onServerError ? { onError: onServerError } : undefined
      ).then((ok) => {
        if (ok) onSuccess();
      });
      return;
    }
    const next = old ? trips.map((t) => (t.id === old.id ? trip : t)) : [trip, ...trips];
    setTrips(next);
    syncOdometers([trip.veiculoId, old?.veiculoId ?? trip.veiculoId], fuelings, maintenances, 'viagem', next);
    const veh = vehicles.find((v) => v.id === trip.veiculoId);
    const maxKm = Math.max(trip.kmInicial, trip.kmFinal ?? 0);
    if (veh && maxKm > (Number(veh.kmAtual) || 0)) {
      setVehicles((p) => p.map((v) => (v.id === veh.id ? { ...v, kmAtual: maxKm } : v)));
    }
    showToast(old ? `Viagem nº ${trip.numero} atualizada!` : `Viagem nº ${trip.numero} registrada!`);
    onSuccess();
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!tripValidation.validateAll(form)) {
      showToast('Corrija os campos destacados antes de salvar a viagem.', 'error');
      return;
    }
    const draft = {
      numero: Number(form.numero),
      veiculoId: form.veiculoId,
      data: form.data,
      kmInicial: Number(form.kmInicial),
      kmFinal: form.kmFinal === '' ? null : Number(form.kmFinal),
    };
    if (!liveMode) {
      const erro = validarViagem(draft, trips, editingId);
      if (erro) {
        tripValidation.setFormError(erro);
        showToast(erro, 'error');
        return;
      }
    }
    const old = editingOriginTrip ?? (editingId ? trips.find((t) => t.id === editingId) : undefined);
    const trip: Viagem = {
      id: old?.id ?? `vg-${Date.now()}`,
      ...draft,
      origem: form.origem.trim(),
      destino: form.destino.trim(),
      obs: form.obs.trim(),
      itens: form.itens.filter((i) => i.descricao.trim() || Number(i.valor)),
      despesas: [
        ...(old?.despesas || []).filter((d) => d.origem === 'abastecimento'),
        ...form.despesas.filter((d) => d.origem === 'manual' && (d.descricao.trim() || Number(d.valor))),
      ],
    };
    persistTrip(trip, old, close, (err) => {
      tripValidation.applyServerError(err);
    });
  };

  const finishTrip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completing) return;
    if (!completionValidation.validateAll({ completionKm })) {
      showToast('Informe um KM final válido para concluir a viagem.', 'error');
      return;
    }
    const updated = { ...completing, kmFinal: Number(completionKm) };
    if (!liveMode) {
      const erro = validarViagem(updated, trips, completing.id);
      if (erro) {
        completionValidation.setFieldError('completionKm', erro);
        showToast(erro, 'error');
        return;
      }
    }
    persistTrip(updated, completing, closeCompletion, (err) => {
      completionValidation.applyServerError(err);
    });
  };

  const remove = (t: Viagem) => {
    const vinc = t.despesas.filter((d) => d.origem === 'abastecimento').length || fuelings.filter((f) => f.viagemId === t.id).length;
    if (liveMode && vinc) {
      showToast('Esta viagem tem abastecimentos vinculados. Desvincule-os primeiro.', 'error');
      return;
    }
    setPendingConfirmation({
      title: `Excluir viagem nº ${t.numero}?`,
      description: vinc
        ? `${vinc} abastecimento(s) vinculado(s) serão preservados, mas perderão o vínculo com esta viagem no modo demonstrativo.`
        : 'Esta viagem será removida dos registros da empresa.',
      confirmLabel: 'Excluir viagem',
      action: () => {
        if (liveMode) return runLiveMutation('delete', `/viagens/${t.id}`, undefined, 'Viagem excluída.');
        setFuelings((p) => p.map((f) => (f.viagemId === t.id ? { ...f, viagemId: null } : f)));
        setTrips((p) => p.filter((x) => x.id !== t.id));
        showToast(`Viagem nº ${t.numero} excluída.`);
      },
    });
  };

  const hasFilters = Boolean(plate.trim() || statusFilter !== 'todas');

  return (
    <div className="space-y-5">
      {summary && (
        <div className="ef-g-kpi">
          <Kpi
            label="Viagens"
            value={summary.totalViagens}
            fmt={(n) => formatNumber(Math.round(n))}
            suffix="registros"
            icon={Route}
            tone={{ bg: 'var(--teal-soft)', fg: 'var(--teal)' }}
            sub={`${formatNumber(summary.emAndamento)} em andamento · ${formatNumber(summary.concluidas)} concluída(s)`}
            delay={0}
          />
          <Kpi
            label="KM percorridos"
            value={summary.totalKm}
            fmt={(n) => formatNumber(Math.round(n))}
            suffix="km"
            icon={Gauge}
            tone={{ bg: 'var(--soft)', fg: 'var(--ink)' }}
            sub="KM final − KM inicial"
            delay={60}
          />
          <Kpi
            label="Valor transportado"
            value={summary.totalReceita}
            fmt={formatCurrency}
            icon={DollarSign}
            tone={{ bg: 'var(--blue-soft)', fg: 'var(--blue-ink)' }}
            sub="Soma dos itens das viagens"
            delay={120}
          />
          <Kpi
            label="Despesas das viagens"
            value={summary.totalDespesa}
            fmt={formatCurrency}
            icon={ReceiptText}
            tone={{ bg: 'var(--amber-soft)', fg: 'var(--amber-ink)' }}
            sub={`Abastecimento: ${formatCurrency(summary.totalAbastecimento)}`}
            delay={180}
          />
        </div>
      )}

      <div className="card overflow-hidden ef-rise">
        <SectionHead
          title="Viagens"
          sub="Viagens em andamento aparecem primeiro; concluídas são ordenadas da mais recente para a mais antiga."
        >
          {canWriteTrips && (
            <Btn v="primary" icon={Plus} onClick={openNew}>
              Registrar viagem
            </Btn>
          )}
        </SectionHead>

        <div className="ef-filter-bar">
          <PlateFilter id="plate-trips" value={plate} onChange={setPlate} plates={plates} />
          <AppSelect
            compact
            ariaLabel="Filtrar por situação da viagem"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as typeof statusFilter)}
            options={TRIP_STATUS_OPTIONS}
          />
          {hasFilters && (
            <Btn
              sm
              onClick={() => {
                setPlate('');
                setStatusFilter('todas');
              }}
            >
              Limpar filtros
            </Btn>
          )}
        </div>

        {liveMode && tripsQuery.error ? (
          <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={17} style={{ color: 'var(--red)' }} />
              <span className="ef-t13">{tripsQuery.error}</span>
            </div>
            <Btn sm icon={RefreshCw} onClick={() => void tripsQuery.refetch(true)}>
              Tentar novamente
            </Btn>
          </div>
        ) : liveMode && tripsQuery.isLoading && !activeData ? (
          <div className="p-8 text-center ef-t13" style={{ color: 'var(--mute)' }}>
            Carregando viagens…
          </div>
        ) : rows.length === 0 ? (
          <Empty
            icon={Route}
            title={hasFilters ? 'Nenhuma viagem encontrada para este filtro' : 'Nenhuma viagem registrada'}
            text={
              hasFilters
                ? 'Ajuste ou limpe o filtro de placa e situação.'
                : 'Registre a primeira viagem para poder vincular abastecimentos e acompanhar as despesas.'
            }
          />
        ) : (
          <>
            <div className="ef-desktop-trips overflow-x-auto">
              <table className="tbl ef-compact ef-trips-table ef-record-table">
                <thead>
                  <tr>
                    <th>Viagem / data</th>
                    <th>Veículo</th>
                    <th>Trecho</th>
                    <th>Situação</th>
                    <th className="ef-tr">Saldo</th>
                    <th className="ef-tr">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => {
                    const dist = distanciaViagem(t);
                    const saldo = totalItensViagem(t) - totalDespesasViagem(t);
                    return (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap">
                          <button
                            type="button"
                            className="ef-entity-link mono whitespace-nowrap"
                            onClick={() => setDetailTrip(t)}
                          >
                            Viagem nº {t.numero}
                          </button>
                          <div className="ef-record-secondary mono">{formatDateBR(t.data)}</div>
                        </td>
                        <td className="ef-cell-plate">
                          {t.veiculoPlaca ? <Plate code={t.veiculoPlaca} uf={t.veiculoUf} /> : 'N/A'}
                        </td>
                        <td style={{ color: 'var(--ink2)' }}>
                          <span
                            className="ef-record-description"
                            title={`${t.origem || '—'} → ${t.destino || '—'}`}
                          >
                            {t.origem || t.destino ? `${t.origem || '—'} → ${t.destino || '—'}` : 'Trecho não informado'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap">
                          <Chip tone={t.kmFinal === null ? 'amber' : 'teal'}>
                            {t.kmFinal === null ? 'Em andamento' : 'Concluída'}
                          </Chip>
                          <div className="ef-record-secondary mono">
                            {dist === null
                              ? `${formatNumber(t.kmInicial)} km iniciais`
                              : `${formatNumber(dist)} km percorridos`}
                          </div>
                        </td>
                        <td
                          className="mono ef-tr ef-record-amount whitespace-nowrap"
                          style={{ color: saldo >= 0 ? 'var(--teal-ink)' : 'var(--red-ink)' }}
                          title="Itens registrados menos despesas; não é lucro líquido"
                        >
                          {formatCurrency(saldo)}
                        </td>
                        <td className="ef-tr whitespace-nowrap">
                          <div className="ef-record-actions">
                            {canWriteTrips && t.kmFinal === null && (
                              <Btn sm v="primary" icon={CheckCircle2} onClick={() => startCompletion(t)}>
                                Concluir
                              </Btn>
                            )}
                            <RowActionsMenu
                              label={`Ações da viagem nº ${t.numero}`}
                              actions={[
                                { label: 'Ver detalhes', icon: Eye, onClick: () => setDetailTrip(t) },
                                ...(canWriteTrips
                                  ? [
                                      { label: 'Editar viagem', icon: Pencil, onClick: () => openEdit(t) },
                                      { label: 'Excluir viagem', icon: Trash2, danger: true, onClick: () => remove(t) },
                                    ]
                                  : []),
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="ef-mobile-trip-list">
              {rows.map((t) => {
                const amount = totalItensViagem(t) - totalDespesasViagem(t);
                return (
                  <article key={t.id} className="ef-mobile-trip-card">
                    <div className="ef-mobile-trip-top">
                      <button type="button" className="ef-entity-link" onClick={() => setDetailTrip(t)}>
                        Viagem nº {t.numero}
                      </button>
                      <Chip tone={t.kmFinal === null ? 'amber' : 'teal'}>
                        {t.kmFinal === null ? 'Em andamento' : 'Concluída'}
                      </Chip>
                    </div>
                    <p className="ef-mobile-trip-route">
                      {t.origem || 'Origem não informada'} → {t.destino || 'Destino não informado'}
                    </p>
                    <div className="ef-mobile-trip-meta">
                      {t.veiculoPlaca ? <Plate code={t.veiculoPlaca} uf={t.veiculoUf} /> : 'Veículo indisponível'}
                      <time dateTime={t.data}>{formatDateBR(t.data)}</time>
                    </div>
                    <div className="ef-mobile-trip-facts">
                      <span>
                        <small>Distância</small>
                        <b>{distanciaViagem(t) === null ? '—' : `${formatNumber(distanciaViagem(t) || 0)} km`}</b>
                      </span>
                      <span>
                        <small>Despesas</small>
                        <b>{formatCurrency(totalDespesasViagem(t))}</b>
                      </span>
                      <span>
                        <small>Saldo registrado</small>
                        <b style={{ color: amount >= 0 ? 'var(--teal-ink)' : 'var(--red-ink)' }}>
                          {formatCurrency(amount)}
                        </b>
                      </span>
                    </div>
                    <div className="ef-mobile-trip-actions">
                      {canWriteTrips && t.kmFinal === null && (
                        <Btn sm v="primary" icon={CheckCircle2} onClick={() => startCompletion(t)}>
                          Concluir
                        </Btn>
                      )}
                      <RowActionsMenu
                        label={`Ações da viagem nº ${t.numero}`}
                        actions={[
                          { label: 'Ver detalhes', icon: Eye, onClick: () => setDetailTrip(t) },
                          ...(canWriteTrips
                            ? [
                                { label: 'Editar viagem', icon: Pencil, onClick: () => openEdit(t) },
                                { label: 'Excluir viagem', icon: Trash2, danger: true, onClick: () => remove(t) },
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
          page={pagination.page}
          pageSize={pagination.pageSize}
          totalItems={pagination.totalItems}
          totalPages={pagination.totalPages}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          isLoading={liveMode && tripsQuery.isFetching}
          itemLabel="viagem"
          itemLabelPlural="viagens"
        />
      </div>

      {detailTrip && (
        <Modal wide title={`Viagem nº ${detailTrip.numero}`} onClose={() => setDetailTrip(null)}>
          <div className="space-y-4">
            <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
              {detailTrip.origem || 'Origem não informada'} → {detailTrip.destino || 'Destino não informado'}
            </p>
            <div className="ef-trip-details-grid">
              <div>
                <small>Veículo</small>
                <b>{detailTrip.veiculoPlaca || vehicles.find((v) => v.id === detailTrip.veiculoId)?.placa || 'Não encontrado'}</b>
              </div>
              <div>
                <small>Data da viagem</small>
                <b className="mono">{formatDateBR(detailTrip.data)}</b>
              </div>
              <div>
                <small>KM inicial</small>
                <b className="mono">{formatNumber(detailTrip.kmInicial)} km</b>
              </div>
              <div>
                <small>KM final</small>
                <b className="mono">
                  {detailTrip.kmFinal === null ? 'Em andamento' : `${formatNumber(detailTrip.kmFinal)} km`}
                </b>
              </div>
              <div>
                <small>Percurso</small>
                <b className="mono">
                  {distanciaViagem(detailTrip) === null
                    ? 'Aguardando conclusão'
                    : `${formatNumber(distanciaViagem(detailTrip) || 0)} km`}
                </b>
              </div>
              <div>
                <small>Saldo registrado</small>
                <b
                  className="mono"
                  style={{
                    color:
                      totalItensViagem(detailTrip) - totalDespesasViagem(detailTrip) >= 0
                        ? 'var(--teal-ink)'
                        : 'var(--red-ink)',
                  }}
                >
                  {formatCurrency(totalItensViagem(detailTrip) - totalDespesasViagem(detailTrip))}
                </b>
              </div>
              <div>
                <small>Resultado por KM rodado</small>
                <b className="mono">
                  {distanciaViagem(detailTrip) && distanciaViagem(detailTrip)! > 0
                    ? `${formatCurrency((totalItensViagem(detailTrip) - totalDespesasViagem(detailTrip)) / (distanciaViagem(detailTrip) as number))}/km`
                    : '—'}
                </b>
              </div>
            </div>
            <div className="ef-trip-details-list">
              <h4>Itens transportados · {formatCurrency(totalItensViagem(detailTrip))}</h4>
              {detailTrip.itens?.length ? (
                <ul>
                  {detailTrip.itens.map((item) => (
                    <li key={item.id}>
                      <span>
                        {item.descricao}{' '}
                        <small style={{ color: 'var(--mute)' }}>· Qtd. {item.quantidade ?? 1}</small>
                      </span>
                      <b className="mono">{formatCurrency(item.valor)}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ef-t12" style={{ color: 'var(--mute)' }}>
                  Nenhum item informado.
                </p>
              )}
            </div>
            <div className="ef-trip-details-list">
              <h4>Despesas · {formatCurrency(totalDespesasViagem(detailTrip))}</h4>
              {detailTrip.despesas?.length ? (
                <ul>
                  {detailTrip.despesas.map((item) => (
                    <li key={item.id}>
                      <span>
                        {item.descricao} · {formatDateBR(item.data)}
                      </span>
                      <b className="mono">{formatCurrency(item.valor)}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ef-t12" style={{ color: 'var(--mute)' }}>
                  Nenhuma despesa vinculada.
                </p>
              )}
            </div>
            {detailTrip.obs && (
              <p className="ef-t12" style={{ color: 'var(--mute)' }}>
                Observações: {detailTrip.obs}
              </p>
            )}
            <div className="flex justify-end">
              <Btn onClick={() => setDetailTrip(null)}>Fechar detalhes</Btn>
            </div>
          </div>
        </Modal>
      )}

      {completing && (
        <Modal title={`Concluir viagem nº ${completing.numero}`} onClose={closeCompletion}>
          <form ref={completionValidation.formRef} noValidate onSubmit={finishTrip} className="space-y-4">
            <FormErrorBanner message={completionValidation.formError} />
            <div className="ef-trip-complete-summary">
              <div>
                <span>Veículo</span>
                <b>{vehicles.find((v) => v.id === completing.veiculoId)?.placa || 'Não encontrado'}</b>
              </div>
              <div>
                <span>KM inicial</span>
                <b className="mono">{formatNumber(completing.kmInicial)} km</b>
              </div>
              <p>
                {completing.origem || 'Origem'} → {completing.destino || 'Destino'}
              </p>
            </div>
            <Field label="KM final do veículo" error={completionValidation.errorFor('completionKm')}>
              <input
                name="completionKm"
                data-field="completionKm"
                autoFocus
                required
                type="number"
                min={completing.kmInicial}
                step="1"
                inputMode="numeric"
                className="inp mono"
                value={completionKm}
                onBlur={() => completionValidation.handleFieldBlur('completionKm', { completionKm })}
                onChange={(e) => {
                  setCompletionKm(e.target.value);
                  completionValidation.handleFieldChange('completionKm', { completionKm: e.target.value });
                }}
                placeholder={`A partir de ${formatNumber(completing.kmInicial)} km`}
              />
            </Field>
            <div className="ef-trip-complete-distance">
              <span>Distância percorrida</span>
              <b className="mono">
                {completionKm.trim() && Number(completionKm) >= completing.kmInicial
                  ? `${formatNumber(Number(completionKm) - completing.kmInicial)} km`
                  : '—'}
              </b>
            </div>
            <p className="ef-t12" style={{ color: 'var(--mute)' }}>
              A conclusão registra o KM final e atualiza o hodômetro quando necessário. Os itens e despesas da viagem são preservados.
            </p>
            <FormActions onCancel={closeCompletion} label="Concluir viagem" v="primary" />
          </form>
        </Modal>
      )}

      {open && form && (
        <Modal wide title={editingId ? `Editar viagem nº ${form.numero}` : 'Registrar viagem'} onClose={close}>
          <form ref={tripValidation.formRef} noValidate onSubmit={save} className="space-y-3">
            <FormErrorBanner message={tripValidation.formError} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Nº da viagem" error={tripValidation.errorFor('numero')}>
                <input
                  name="numero"
                  data-field="numero"
                  type="number"
                  min="1"
                  required
                  disabled={liveMode && !!editingId}
                  className="inp mono"
                  value={form.numero}
                  onBlur={() => tripValidation.handleFieldBlur('numero', form)}
                  onChange={(e) => {
                    const next = { ...form, numero: e.target.value };
                    setForm(next);
                    tripValidation.handleFieldChange('numero', next);
                  }}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Veículo" error={tripValidation.errorFor('veiculoId')}>
                  <select
                    name="veiculoId"
                    data-field="veiculoId"
                    required
                    disabled={liveMode && !!editingId}
                    className="inp"
                    value={form.veiculoId}
                    onBlur={() => tripValidation.handleFieldBlur('veiculoId', form)}
                    onChange={(e) => {
                      const id = e.target.value;
                      const v = vehicles.find((x) => x.id === id);
                      const next = {
                        ...form,
                        veiculoId: id,
                        kmInicial: !editingId && v ? String(v.kmAtual) : form.kmInicial,
                      };
                      setForm(next);
                      tripValidation.handleFieldChange('veiculoId', next, ['kmInicial', 'kmFinal']);
                    }}
                  >
                    <option value="">Selecione o veículo...</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.placa} — {v.modelo}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Data" error={tripValidation.errorFor('data')}>
                <input
                  name="data"
                  data-field="data"
                  type="date"
                  required
                  className="inp"
                  value={form.data}
                  onBlur={() => tripValidation.handleFieldBlur('data', form)}
                  onChange={(e) => {
                    const next = { ...form, data: e.target.value };
                    setForm(next);
                    tripValidation.handleFieldChange('data', next);
                  }}
                />
              </Field>
              <Field label="Origem" error={tripValidation.errorFor('origem')}>
                <input
                  name="origem"
                  data-field="origem"
                  className="inp"
                  value={form.origem}
                  onBlur={() => tripValidation.handleFieldBlur('origem', form)}
                  onChange={(e) => {
                    const next = { ...form, origem: e.target.value };
                    setForm(next);
                    tripValidation.handleFieldChange('origem', next);
                  }}
                />
              </Field>
              <Field label="Destino" error={tripValidation.errorFor('destino')}>
                <input
                  name="destino"
                  data-field="destino"
                  className="inp"
                  value={form.destino}
                  onBlur={() => tripValidation.handleFieldBlur('destino', form)}
                  onChange={(e) => {
                    const next = { ...form, destino: e.target.value };
                    setForm(next);
                    tripValidation.handleFieldChange('destino', next);
                  }}
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="KM inicial" error={tripValidation.errorFor('kmInicial')}>
                <input
                  name="kmInicial"
                  data-field="kmInicial"
                  type="number"
                  min="0"
                  required
                  className="inp mono"
                  value={form.kmInicial}
                  onBlur={() => tripValidation.handleFieldBlur('kmInicial', form)}
                  onChange={(e) => {
                    const next = { ...form, kmInicial: e.target.value };
                    setForm(next);
                    tripValidation.handleFieldChange('kmInicial', next, ['kmFinal']);
                  }}
                />
              </Field>
              <Field label="KM final (vazio = em andamento)" error={tripValidation.errorFor('kmFinal')}>
                <input
                  name="kmFinal"
                  data-field="kmFinal"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={form.kmFinal}
                  onBlur={() => tripValidation.handleFieldBlur('kmFinal', form)}
                  onChange={(e) => {
                    const next = { ...form, kmFinal: e.target.value };
                    setForm(next);
                    tripValidation.handleFieldChange('kmFinal', next);
                  }}
                />
              </Field>
              <Field label="KM percorrido">
                <input
                  readOnly
                  tabIndex={-1}
                  className="inp mono"
                  value={
                    form.kmFinal !== '' && Number(form.kmFinal) >= Number(form.kmInicial)
                      ? `${formatNumber(Number(form.kmFinal) - Number(form.kmInicial))} km`
                      : '—'
                  }
                />
              </Field>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="lbl">Itens transportados e valores</span>
                <Btn
                  sm
                  type="button"
                  icon={Plus}
                  onClick={() =>
                    setForm({
                      ...form,
                      itens: [...form.itens, { id: `it-${Date.now()}`, descricao: '', quantidade: 1, valor: 0 }],
                    })
                  }
                >
                  Item
                </Btn>
              </div>
              {form.itens.map((it, i) => {
                const descErr = tripValidation.errorFor(`itens.${i}.descricao`);
                const qtdErr = tripValidation.errorFor(`itens.${i}.quantidade`);
                const valErr = tripValidation.errorFor(`itens.${i}.valor`);
                const rowErr = descErr || qtdErr || valErr;
                return (
                  <div key={it.id} className="mt-2">
                    <div className="grid grid-cols-[minmax(0,1fr)_90px_140px_auto] gap-2">
                      <input
                        name={`itens.${i}.descricao`}
                        data-field={`itens.${i}.descricao`}
                        aria-invalid={descErr ? true : undefined}
                        className={cx('inp', descErr && 'inp-invalid')}
                        placeholder="Descrição do produto transportado"
                        value={it.descricao}
                        onBlur={() => tripValidation.handleFieldBlur(`itens.${i}.descricao`, form)}
                        onChange={(e) => {
                          const next = {
                            ...form,
                            itens: form.itens.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)),
                          };
                          setForm(next);
                          tripValidation.handleFieldChange(`itens.${i}.descricao`, next);
                        }}
                      />
                      <input
                        name={`itens.${i}.quantidade`}
                        data-field={`itens.${i}.quantidade`}
                        aria-invalid={qtdErr ? true : undefined}
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        className={cx('inp mono', qtdErr && 'inp-invalid')}
                        placeholder="Qtd."
                        aria-label={`Quantidade do item ${i + 1}`}
                        value={it.quantidade ?? 1}
                        onBlur={() => tripValidation.handleFieldBlur(`itens.${i}.quantidade`, form)}
                        onChange={(e) => {
                          const next = {
                            ...form,
                            itens: form.itens.map((x, j) =>
                              j === i ? { ...x, quantidade: Number(e.target.value) } : x
                            ),
                          };
                          setForm(next);
                          tripValidation.handleFieldChange(`itens.${i}.quantidade`, next);
                        }}
                      />
                      <input
                        name={`itens.${i}.valor`}
                        data-field={`itens.${i}.valor`}
                        aria-invalid={valErr ? true : undefined}
                        type="number"
                        min="0"
                        step="0.01"
                        className={cx('inp mono', valErr && 'inp-invalid')}
                        placeholder="Valor total (R$)"
                        value={it.valor || ''}
                        onBlur={() => tripValidation.handleFieldBlur(`itens.${i}.valor`, form)}
                        onChange={(e) => {
                          const next = {
                            ...form,
                            itens: form.itens.map((x, j) => (j === i ? { ...x, valor: Number(e.target.value) } : x)),
                          };
                          setForm(next);
                          tripValidation.handleFieldChange(`itens.${i}.valor`, next, [`itens.${i}.descricao`]);
                        }}
                      />
                      <Btn
                        sm
                        type="button"
                        className="ef-del"
                        onClick={() => setForm({ ...form, itens: form.itens.filter((_, j) => j !== i) })}
                      >
                        ×
                      </Btn>
                    </div>
                    {rowErr && (
                      <span role="alert" className="ef-field-error">
                        {rowErr}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="lbl">Despesas da viagem</span>
                <Btn
                  sm
                  type="button"
                  icon={Plus}
                  onClick={() =>
                    setForm({
                      ...form,
                      despesas: [
                        ...form.despesas,
                        { id: `dp-${Date.now()}`, descricao: '', valor: 0, data: form.data, origem: 'manual' },
                      ],
                    })
                  }
                >
                  Despesa
                </Btn>
              </div>
              {form.despesas.map((d, i) =>
                d.origem === 'abastecimento' ? (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 mt-2 px-3 ef-py2_5 rounded-lg"
                    style={{ background: 'var(--teal-wash)' }}
                  >
                    <span className="ef-t13">
                      <Fuel size={13} className="inline mr-1" />
                      {d.descricao} · {formatDateBR(d.data)}
                      <span className="ef-t12" style={{ color: 'var(--mute)' }}>
                        {' '}
                        (vinculada ao abastecimento)
                      </span>
                    </span>
                    <b className="mono ef-t13">{formatCurrency(d.valor)}</b>
                  </div>
                ) : (
                  (() => {
                    const descErr = tripValidation.errorFor(`despesas.${i}.descricao`);
                    const valErr = tripValidation.errorFor(`despesas.${i}.valor`);
                    const rowErr = descErr || valErr;
                    return (
                      <div key={d.id} className="mt-2">
                        <div className="grid grid-cols-[1fr_140px_auto] gap-2">
                          <input
                            name={`despesas.${i}.descricao`}
                            data-field={`despesas.${i}.descricao`}
                            aria-invalid={descErr ? true : undefined}
                            className={cx('inp', descErr && 'inp-invalid')}
                            placeholder="Ex.: pedágio, diária"
                            value={d.descricao}
                            onBlur={() => tripValidation.handleFieldBlur(`despesas.${i}.descricao`, form)}
                            onChange={(e) => {
                              const next = {
                                ...form,
                                despesas: form.despesas.map((x, j) =>
                                  j === i ? { ...x, descricao: e.target.value } : x
                                ),
                              };
                              setForm(next);
                              tripValidation.handleFieldChange(`despesas.${i}.descricao`, next);
                            }}
                          />
                          <input
                            name={`despesas.${i}.valor`}
                            data-field={`despesas.${i}.valor`}
                            aria-invalid={valErr ? true : undefined}
                            type="number"
                            min="0"
                            step="0.01"
                            className={cx('inp mono', valErr && 'inp-invalid')}
                            placeholder="Valor (R$)"
                            value={d.valor || ''}
                            onBlur={() => tripValidation.handleFieldBlur(`despesas.${i}.valor`, form)}
                            onChange={(e) => {
                              const next = {
                                ...form,
                                despesas: form.despesas.map((x, j) =>
                                  j === i ? { ...x, valor: Number(e.target.value) } : x
                                ),
                              };
                              setForm(next);
                              tripValidation.handleFieldChange(`despesas.${i}.valor`, next, [
                                `despesas.${i}.descricao`,
                              ]);
                            }}
                          />
                          <Btn
                            sm
                            type="button"
                            className="ef-del"
                            onClick={() => setForm({ ...form, despesas: form.despesas.filter((_, j) => j !== i) })}
                          >
                            ×
                          </Btn>
                        </div>
                        {rowErr && (
                          <span role="alert" className="ef-field-error">
                            {rowErr}
                          </span>
                        )}
                      </div>
                    );
                  })()
                )
              )}
            </div>
            <Field label="Observações" error={tripValidation.errorFor('obs')}>
              <input
                name="obs"
                data-field="obs"
                className="inp"
                value={form.obs}
                onBlur={() => tripValidation.handleFieldBlur('obs', form)}
                onChange={(e) => {
                  const next = { ...form, obs: e.target.value };
                  setForm(next);
                  tripValidation.handleFieldChange('obs', next);
                }}
              />
            </Field>
            <FormActions onCancel={close} label={editingId ? 'Salvar alterações' : 'Salvar viagem'} v="primary" />
          </form>
        </Modal>
      )}
    </div>
  );
}
