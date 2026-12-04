'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Disc,
  Gauge,
  History,
  MapPin,
  Package,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import { formatNumber, today } from '@/services/api';
import { registrarMovimentacao } from '@/services/pneuKmService';
import { getTireLimits, getTireRecapStyle, getTireRecapLegend } from '@/services/pneusService';
import { getVehicleChassisSlots, normalizeChassisSlotCode } from '@/services/veiculosService';
import {
  AppSelect,
  Btn,
  Chip,
  Empty,
  Field,
  FormActions,
  FormErrorBanner,
  Modal,
  Pagination,
  Plate,
  SectionHead,
  TireChip,
  cx,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RowActionsMenu, type RowAction } from '@/components/ui/RowActionsMenu';
import { ChassisView } from '@/components/chassis/ChassisView';
import { useFormValidation } from '@/hooks/useFormValidation';
import { validateInteger } from '@/lib/validation';
import { useQueryPrefetch } from '@/hooks/useQueryPrefetch';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { queryCache, CACHE_TTL_MS } from '@/lib/queryCache';
import {
  fetchChassiVeiculo,
  fetchPneusPaginado,
  submitChassiLote,
  type PneuPaginadoItem,
} from '@/services/paginatedApi';
import {
  groupAvailableTiresByLife,
  isTireEligibleForMounting,
  naturalCompareFogo,
  sortAvailableTiresForMounting,
  tireLifeGroupLabel,
} from '@/services/pneusAvailability';
import {
  buildChassisBatchPayload,
  computeChassisDraftView,
  extractBatchConflicts,
  stageMountInDraft,
  stageUnmountInDraft,
  undoDraftOp,
  type ChassisDraftOp,
  type ParsedBatchConflict,
} from '@/components/chassis/useChassisBatchDraft';
import type { Pneu } from '@/types/frotawise';

const CHASSIS_FILTER_BY_OPTIONS = [
  { value: 'fogo', label: 'Nº fogo' },
  { value: 'marca', label: 'Marca / modelo' },
  { value: 'medida', label: 'Medida' },
];

const TIRE_STATUS_OPTIONS = [
  { value: 'todos', label: 'Todos os status' },
  { value: 'Rodando', label: 'Rodando' },
  { value: 'Estocar', label: 'Em estoque' },
  { value: 'Recapar', label: 'Em recapagem' },
  { value: 'Sucatear', label: 'Sucateado' },
];

const STATUS_CHIP_TONE: Record<string, 'teal' | 'blue' | 'amber' | 'red' | 'gray'> = {
  Rodando: 'teal',
  Estocar: 'blue',
  Recapar: 'amber',
  Sucatear: 'red',
};

export default function PneusHubPage() {
  const {
    setTireActionModal,
    company,
    vehicles,
    tires,
    totalStockTires,
    selectedChassisVehicleId,
    setSelectedChassisVehicleId,
    selectedTireForActionId,
    setSelectedTireForActionId,
    draggedTireId,
    setDraggedTireId,
    openTireOperationModal,
    handleCompleteRecap,
    setHistoryModalTire,
    startEditTire,
    handleDeleteTire,
    setTires,
    setVehicles,
    fuelings,
    maintenances,
    trips,
    syncOdometers,
    showToast,
    liveMode,
    runLiveMutation,
    invalidateCacheDomains,
  } = useEstoquePneus();

  const { capabilities } = useAuth();
  const canWriteTires = !liveMode || capabilities.canManageTires;

  const [tireHubSubTab, setTireHubSubTab] = useState<'chassis' | 'stock' | 'all'>('chassis');
  const [chassisTireSearch, setChassisTireSearch] = useState('');
  const [chassisFilterBy, setChassisFilterBy] = useState<'fogo' | 'marca' | 'medida'>('fogo');
  const [zoomed, setZoomed] = useState(false);
  const [slotPickerOpen, setSlotPickerOpen] = useState(false);
  const [selectedSlotCode, setSelectedSlotCode] = useState('');
  const [swapDraft, setSwapDraft] = useState<{
    key: string;
    sourceId: string;
    targetId: string;
    kmSource: string;
    kmTarget: string;
    kmVehicle: string;
  } | null>(null);

  // Estado do rascunho de montagem em lote no chassi
  const baseRevision = useRef<string | null>(null);
  const saveAttempt = useRef<{ body: string; key: string } | null>(null);
  const kmEdited = useRef(false);
  const [draftOps, setDraftOps] = useState<ChassisDraftOp[]>([]);
  const [batchKmVeiculo, setBatchKmVeiculo] = useState('');
  const [batchIdempotencyKey, setBatchIdempotencyKey] = useState('');
  const [savingBatch, setSavingBatch] = useState(false);
  const [batchConflict, setBatchConflict] = useState<ParsedBatchConflict | null>(null);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<{ label: string; run: () => void } | null>(null);

  // Filtros e paginação — Aba Estoque
  const [stockFogo, setStockFogo] = useState('');
  const debouncedStockFogo = useDebouncedValue(stockFogo, 250);
  const [stockMarca, setStockMarca] = useState('');
  const [stockMedida, setStockMedida] = useState('');
  const [stockVida, setStockVida] = useState('');
  const [stockLocal, setStockLocal] = useState('');
  const [stockPage, setStockPage] = useState(1);
  const [stockPageSize, setStockPageSize] = useState(25);

  // Filtros e paginação — Aba Todos os pneus
  const [allFogo, setAllFogo] = useState('');
  const debouncedAllFogo = useDebouncedValue(allFogo, 250);
  const [allMarca, setAllMarca] = useState('');
  const [allMedida, setAllMedida] = useState('');
  const [allPlaca, setAllPlaca] = useState('');
  const [allStatus, setAllStatus] = useState('todos');
  const [allVida, setAllVida] = useState('');
  const [allPage, setAllPage] = useState(1);
  const [allPageSize, setAllPageSize] = useState(25);

  const setStockPageFilters = JSON.stringify([debouncedStockFogo, stockMarca, stockMedida, stockVida, stockLocal, stockPageSize]);
  const [currentStockPageFiltersKey, setStockPageFiltersKey] = useState(setStockPageFilters);
  if (currentStockPageFiltersKey !== setStockPageFilters) { setStockPageFiltersKey(setStockPageFilters); setStockPage(1); }

  const setAllPageFilters = JSON.stringify([debouncedAllFogo, allMarca, allMedida, allPlaca, allStatus, allVida, allPageSize]);
  const [currentAllPageFiltersKey, setAllPageFiltersKey] = useState(setAllPageFilters);
  if (currentAllPageFiltersKey !== setAllPageFilters) { setAllPageFiltersKey(setAllPageFilters); setAllPage(1); }

  const activeVehicle = vehicles.find((v) => v.id === selectedChassisVehicleId) || vehicles[0];

  // Aviso ao fechar aba/recarregar com alterações pendentes no chassi
  useEffect(() => {
    if (draftOps.length === 0) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [draftOps.length]);

  // Atualiza KM sugerido quando o veículo ativo muda
  const activeVehicleId = activeVehicle?.id;
  const activeVehicleKm = activeVehicle?.kmAtual;
  useEffect(() => {
    if (!kmEdited.current) setBatchKmVeiculo(activeVehicleId ? String(activeVehicleKm ?? '') : '');
  }, [activeVehicleId, activeVehicleKm]);

  useEffect(() => { kmEdited.current = false; setBatchKmVeiculo(String(activeVehicleKm ?? '')); }, [activeVehicleId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nova chave de idempotência sempre que o lote muda
  useEffect(() => {
    if (draftOps.length > 0) {
      setBatchIdempotencyKey(crypto.randomUUID());
    } else {
      baseRevision.current = null;
      setBatchIdempotencyKey('');
      setBatchConflict(null);
    }
  }, [draftOps]);

  // Consulta autoritativa do chassi (modo API)
  const chassisQuery = useCachedQuery({
    resource: `pneus:chassi:${activeVehicle?.id ?? ''}`,
    params: { veiculoId: activeVehicle?.id ?? '' },
    domains: ['chassis', 'tires', 'vehicles'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: Boolean(liveMode && tireHubSubTab === 'chassis' && activeVehicle?.id),
    fetcher: (signal) => fetchChassiVeiculo(activeVehicle!.id, signal),
    errorFallback: 'Não foi possível carregar a configuração do chassi.',
  });

  // Consulta paginada — Aba Estoque (modo API)
  const stockParams = useMemo(
    () => ({
      escopo: 'estoque' as const,
      fogo: debouncedStockFogo.trim() || undefined,
      marca: stockMarca || undefined,
      medida: stockMedida || undefined,
      vida: stockVida !== '' ? Number(stockVida) : undefined,
      localEstoque: stockLocal || undefined,
      sortBy: 'vida' as const,
      page: stockPage,
      pageSize: stockPageSize,
    }),
    [debouncedStockFogo, stockMarca, stockMedida, stockVida, stockLocal, stockPage, stockPageSize]
  );

  const stockQuery = useCachedQuery({
    resource: 'pneus:estoque',
    params: stockParams,
    domains: ['tires', 'chassis'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode && tireHubSubTab === 'stock',
    fetcher: (signal) => fetchPneusPaginado(stockParams, signal),
    prefetchPage: (next, signal) => fetchPneusPaginado({ ...stockParams, page: Number(next.page) }, signal),
    errorFallback: 'Não foi possível carregar os pneus em estoque.',
  });

  // Consulta paginada — Aba Todos os pneus (modo API)
  const allParams = useMemo(
    () => ({
      escopo: 'todos' as const,
      fogo: debouncedAllFogo.trim() || undefined,
      marca: allMarca || undefined,
      medida: allMedida || undefined,
      placa: allPlaca || undefined,
      status: allStatus !== 'todos' ? allStatus : undefined,
      vida: allVida !== '' ? Number(allVida) : undefined,
      page: allPage,
      pageSize: allPageSize,
    }),
    [debouncedAllFogo, allMarca, allMedida, allPlaca, allStatus, allVida, allPage, allPageSize]
  );

  const allQuery = useCachedQuery({
    resource: 'pneus:todos',
    params: allParams,
    domains: ['tires', 'chassis', 'vehicles'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode && tireHubSubTab === 'all',
    fetcher: (signal) => fetchPneusPaginado(allParams, signal),
    prefetchPage: (next, signal) => fetchPneusPaginado({ ...allParams, page: Number(next.page) }, signal),
    errorFallback: 'Não foi possível carregar os pneus cadastrados.',
  });

  const activeListQuery = tireHubSubTab === 'stock' ? stockQuery : allQuery;
  useQueryPrefetch(liveMode && (tireHubSubTab === 'chassis' ? !!chassisQuery.data && !chassisQuery.isFetching : !!activeListQuery.data && !activeListQuery.isFetching), [
    ...[{ resource: 'pneus:estoque', params: stockParams, domains: ['tires', 'chassis'] as const },
      { resource: 'pneus:todos', params: allParams, domains: ['tires', 'chassis', 'vehicles'] as const }]
      .filter(item => tireHubSubTab === 'chassis' || item.resource !== (tireHubSubTab === 'stock' ? 'pneus:estoque' : 'pneus:todos'))
      .map(item => ({ ...item, params: { ...item.params, page: 1 }, staleTimeMs: CACHE_TTL_MS.operational,
        fetcher: (signal: AbortSignal) => fetchPneusPaginado({ ...item.params, page: 1 }, signal) })),
  ]);

  // Dados persistidos do chassi (API ou DEMO)
  const persistedMounted = useMemo<Pneu[]>(() => {
    if (!activeVehicle) return [];
    if (liveMode) return chassisQuery.data?.montados ?? [];
    return tires.filter((t) => t.veiculoAtualId === activeVehicle.id);
  }, [activeVehicle, liveMode, chassisQuery.data, tires]);

  const persistedAvailable = useMemo<Pneu[]>(() => {
    if (liveMode) return chassisQuery.data?.disponiveis ?? [];
    return sortAvailableTiresForMounting(tires.filter(isTireEligibleForMounting));
  }, [liveMode, chassisQuery.data, tires]);

  // Visão efetiva (persistido + rascunho de lote)
  const draftView = useMemo(
    () =>
      computeChassisDraftView(
        persistedMounted,
        persistedAvailable,
        draftOps,
        activeVehicle?.id ?? '',
        activeVehicle?.categoria
      ),
    [persistedMounted, persistedAvailable, draftOps, activeVehicle?.id, activeVehicle?.categoria]
  );

  const mounted = draftView.effectiveMounted;
  const allKnownChassisTires = useMemo(() => {
    const map = new Map<string, Pneu>();
    for (const t of persistedMounted) map.set(t.id, t);
    for (const t of persistedAvailable) map.set(t.id, t);
    for (const t of mounted) map.set(t.id, t);
    for (const t of tires) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return map;
  }, [persistedMounted, persistedAvailable, mounted, tires]);

  // Filtro de busca na bandeja mantendo SEMPRE a ordenação determinística por vida + fogo natural
  const filteredAvailable = useMemo(() => {
    const q = chassisTireSearch.trim().toLowerCase();
    const list = draftView.effectiveAvailable.filter((t) => {
      if (!q) return true;
      if (chassisFilterBy === 'fogo') return t.fogo.toLowerCase().includes(q);
      if (chassisFilterBy === 'marca') return t.marca.toLowerCase().includes(q);
      return t.medida.toLowerCase().includes(q);
    });
    return sortAvailableTiresForMounting(list);
  }, [draftView.effectiveAvailable, chassisTireSearch, chassisFilterBy]);

  const availableGroups = useMemo(() => groupAvailableTiresByLife(filteredAvailable), [filteredAvailable]);

  const layout = activeVehicle ? getVehicleChassisSlots(activeVehicle.eixos, activeVehicle.categoria) : null;
  const sel = selectedTireForActionId ? allKnownChassisTires.get(selectedTireForActionId) ?? null : null;
  const selIsMountedEffective = Boolean(sel && mounted.some((t) => t.id === sel.id));
  const selIsDraftMount = Boolean(sel && draftOps.some((op) => op.tipo === 'Mount' && op.pneuId === sel.id));

  const freeSlots = useMemo(() => {
    if (!layout) return [];
    return [
      ...layout.axles.flatMap((axle) => [...axle.leftSlots, ...axle.rightSlots]),
      layout.spareSlot,
    ].filter(
      (slot) =>
        !mounted.some((t) => normalizeChassisSlotCode(t.posicaoAtual, activeVehicle?.categoria) === slot.code)
    );
  }, [layout, mounted, activeVehicle?.categoria]);

  const armed = Boolean(sel || draggedTireId);
  const dropTire = () => (draggedTireId ? allKnownChassisTires.get(draggedTireId) ?? null : null);

  // Guard para troca de veículo / troca de aba quando há alterações pendentes no rascunho
  const guardPendingDraft = (label: string, run: () => void) => {
    if (savingBatch || saveAttempt.current) return;
    if (draftOps.length === 0) {
      run();
      return;
    }
    setPendingLeaveAction({ label, run });
  };

  const handleSelectVehicle = (nextVehicleId: string) => {
    if (savingBatch || saveAttempt.current) return;
    if (nextVehicleId === activeVehicle?.id) return;
    guardPendingDraft('Trocar de veículo', () => {
      setDraftOps([]);
      setBatchConflict(null);
      setSelectedChassisVehicleId(nextVehicleId);
      setSelectedTireForActionId(null);
    });
  };

  const handleSwitchSubTab = (nextTab: 'chassis' | 'stock' | 'all') => {
    if (savingBatch || saveAttempt.current) return;
    if (nextTab === tireHubSubTab) return;
    if (tireHubSubTab === 'chassis' && draftOps.length > 0) {
      guardPendingDraft('Mudar de aba', () => {
        setDraftOps([]);
        setBatchConflict(null);
        setTireHubSubTab(nextTab);
      });
      return;
    }
    setTireHubSubTab(nextTab);
  };

  const reviewOperations = (ops: ChassisDraftOp[], pending = ops.filter(op => !draftOps.some(old => old.id === op.id)), revalidatedRevision?: string) => {
    if (savingBatch || saveAttempt.current) return;
    const op = pending[0];
    if (!op || !activeVehicle) return;
    const revision = revalidatedRevision ?? baseRevision.current ?? chassisQuery.data?.chassisRevision ?? null;
    setTireActionModal({
      tire: op.pneu, targetAction: op.tipo, targetVehicleId: activeVehicle.id,
      targetSlotCode: op.tipo === 'Mount' ? op.posicao : '',
      initialDetails: { kmFinal: op.kmFinal ?? null, kmVeiculo: op.kmVeiculo ?? (batchKmVeiculo === '' ? null : Number(batchKmVeiculo)), obs: op.obs ?? '', localEstoque: op.localEstoque ?? 'Prateleira A-01' },
      onStage: details => {
        const next = ops.map(item => item.id === op.id ? { ...item, ...details } : item);
        if (pending.length > 1) { reviewOperations(next, pending.slice(1), revision ?? undefined); return; }
        baseRevision.current = revision;
        setDraftOps(next);
        if (details.kmVeiculo !== null) {
          kmEdited.current = true;
          setBatchKmVeiculo(String(Math.max(Number(batchKmVeiculo) || 0, details.kmVeiculo)));
        }
        setBatchConflict(null);
        setSelectedTireForActionId(null);
        setDraggedTireId(null);
      },
    });
  };

  const handleStageMount = (tire: Pneu, slotCode: string) => {
    if (!canWriteTires || !activeVehicle || savingBatch || saveAttempt.current) return;
    const result = stageMountInDraft(draftOps, persistedMounted, tire, slotCode, activeVehicle.categoria);
    if (result.error) { showToast(result.error, 'warning'); return; }
    reviewOperations(result.nextOps);
  };

  const handleStageUnmount = (tire: Pneu) => {
    if (!canWriteTires || !activeVehicle || savingBatch || saveAttempt.current) return;
    const next = stageUnmountInDraft(draftOps, persistedMounted, tire, activeVehicle.categoria);
    if (next.length < draftOps.length) setDraftOps(next);
    else reviewOperations(next);
  };

  // Salvar lote de montagem/retirada em uma única transação
  const handleSaveBatch = async () => {
    if (!activeVehicle || draftOps.length === 0 || savingBatch) return;
    const kmNum = batchKmVeiculo.trim() === '' ? null : Number(batchKmVeiculo);
    if (kmNum !== null && (!Number.isSafeInteger(kmNum) || kmNum < (Number(activeVehicle.kmAtual) || 0))) {
      showToast(
        `O hodômetro não pode ser inferior ao último valor registrado (${formatNumber(activeVehicle.kmAtual)} km).`,
        'error'
      );
      return;
    }

    if (liveMode) {
      const epoch = queryCache.getEpoch();
      setSavingBatch(true);
      setBatchConflict(null);
      try {
        const payload = buildChassisBatchPayload(
          activeVehicle.id,
          baseRevision.current,
          kmNum,
          draftOps
        );
        const body = JSON.stringify(payload);
        if (saveAttempt.current && saveAttempt.current.body !== body) throw new Error('Repita o lote original antes de editar uma tentativa sem confirmação.');
        const attempt = saveAttempt.current ?? { body, key: batchIdempotencyKey || crypto.randomUUID() };
        saveAttempt.current = attempt;
        const res = await submitChassiLote(payload, attempt.key);
        if (epoch !== queryCache.getEpoch()) return;
        invalidateCacheDomains(['chassis', 'tires', 'vehicles', 'alerts', 'dashboard']);
        setVehicles(prev => prev.map(v => v.id === res.veiculo.id ? res.veiculo : v));
        setTires(prev => [...prev.filter(t => !res.pneusAtualizados.some(next => next.id === t.id)), ...res.pneusAtualizados]);
        const previous = chassisQuery.data;
        if (previous) {
          const updated = new Map([...previous.montados, ...previous.disponiveis, ...res.pneusAtualizados].map(t => [t.id, t]));
          chassisQuery.setData({ ...previous, veiculo: res.veiculo, chassisRevision: res.chassisRevision,
            montados: [...updated.values()].filter(t => t.veiculoAtualId === res.veiculo.id),
            disponiveis: [...updated.values()].filter(isTireEligibleForMounting) });
        }
        saveAttempt.current = null;
        setDraftOps([]);
        setBatchConflict(null);
        setSelectedTireForActionId(null);
        showToast(
          `Configuração do chassi salva (${res.totalOperacoes} movimentaç${res.totalOperacoes === 1 ? 'ão' : 'ões'}).`
        );
      } catch (err) {
        const status = (err as { response?: { status?: number }; status?: number }).response?.status ?? (err as { status?: number }).status;
        if (status && status >= 400 && status < 500) saveAttempt.current = null;
        const parsed = extractBatchConflicts(err);
        setBatchConflict(parsed);
        showToast(parsed.summary, 'error');
      } finally {
        setSavingBatch(false);
      }
      return;
    }

    // Modo DEMO: aplica todas as operações atomicamente no store local
    const date = today();
    const nextTires = tires.map(t => {
      const op = draftOps.find(item => item.pneuId === t.id);
      if (!op) return t;
      const result = registrarMovimentacao(t, { movId: op.id, tipo: op.tipo, data: date,
        kmFinal: op.kmFinal ?? null, kmVeiculo: kmNum, placa: activeVehicle.placa, modelo: activeVehicle.modelo,
        veiculoId: activeVehicle.id, obs: op.obs ?? '' });
      if (result.erro) throw new Error(result.erro);
      return { ...result.tire,
        classificacao: op.tipo === 'Mount' ? 'Rodando' as const : 'Estocar' as const,
        veiculoAtualId: op.tipo === 'Mount' ? activeVehicle.id : '',
        posicaoAtual: op.tipo === 'Mount' ? op.posicao : '', localEstoque: op.tipo === 'Mount' ? '' : op.localEstoque };
    });
    setTires(nextTires);
    if (kmNum !== null && kmNum > (Number(activeVehicle.kmAtual) || 0)) {
      setVehicles((prev) => prev.map((v) => (v.id === activeVehicle.id ? { ...v, kmAtual: kmNum } : v)));
    }
    setDraftOps([]);
    setBatchConflict(null);
    setSelectedTireForActionId(null);
    showToast(`Configuração do chassi salva (${draftOps.length} movimentações).`);
  };

  // Troca de posição entre dois pneus já montados (mantida intacta!)
  const swapValidation = useFormValidation<{ kmSource: string; kmTarget: string; kmVehicle: string }>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (!swapDraft || !activeVehicle) return errs;
      const source = allKnownChassisTires.get(swapDraft.sourceId);
      const target = allKnownChassisTires.get(swapDraft.targetId);
      const srcMin = Number(source?.kmTotal || 0);
      const tgtMin = Number(target?.kmTotal || 0);
      const srcErr = validateInteger(draft.kmSource, {
        required: true,
        min: 0,
        label: source ? `KM final do pneu #${source.fogo}` : 'KM final do pneu de origem',
      });
      if (srcErr) errs.kmSource = srcErr;
      else if (Number(draft.kmSource) < srcMin) {
        errs.kmSource = `O KM final do pneu #${source?.fogo || ''} não pode ser menor que o KM acumulado atual (${formatNumber(srcMin)} km).`;
      }
      const tgtErr = validateInteger(draft.kmTarget, {
        required: true,
        min: 0,
        label: target ? `KM final do pneu #${target.fogo}` : 'KM final do pneu de destino',
      });
      if (tgtErr) errs.kmTarget = tgtErr;
      else if (Number(draft.kmTarget) < tgtMin) {
        errs.kmTarget = `O KM final do pneu #${target?.fogo || ''} não pode ser menor que o KM acumulado atual (${formatNumber(tgtMin)} km).`;
      }
      if (draft.kmVehicle !== '') {
        const vehErr = validateInteger(draft.kmVehicle, { min: 0, label: 'KM do veículo' });
        if (vehErr) errs.kmVehicle = vehErr;
        else if (Number(draft.kmVehicle) < Number(activeVehicle.kmAtual || 0)) {
          errs.kmVehicle = `O hodômetro não pode ser inferior ao último valor registrado (${formatNumber(activeVehicle.kmAtual)} km).`;
        }
      }
      return errs;
    },
    {
      fieldOrder: ['kmSource', 'kmTarget', 'kmVehicle'],
      fieldAliases: {
        kmRodadosOrigem: 'kmSource',
        kmRodadosDestino: 'kmTarget',
        kmVeiculo: 'kmVehicle',
      },
    }
  );

  const closeSwapModal = () => {
    setSwapDraft(null);
    swapValidation.resetValidation();
  };

  const handleDropOnMountedTire = (sourceId: string, targetId: string) => {
    if (!canWriteTires || !activeVehicle || sourceId === targetId) return;
    const source = allKnownChassisTires.get(sourceId);
    const target = allKnownChassisTires.get(targetId);
    if (!source || !target) return;

    // Se o pneu arrastado veio dos disponíveis -> substitui o pneu daquela posição no rascunho!
    if (draftView.effectiveAvailable.some((t) => t.id === source.id)) {
      const targetSlot = normalizeChassisSlotCode(target.posicaoAtual, activeVehicle.categoria);
      if (targetSlot) {
        handleStageMount(source, targetSlot);
      }
      return;
    }

    // Troca de posição entre dois pneus já montados (somente sem rascunho pendente)
    if (draftOps.length > 0) {
      showToast('Salve ou cancele as alterações pendentes no chassi antes de trocar dois pneus de posição.', 'warning');
      return;
    }
    if (source.veiculoAtualId !== activeVehicle.id || target.veiculoAtualId !== activeVehicle.id) {
      showToast('Para trocar posições, arraste um pneu montado sobre outro pneu do mesmo chassi.', 'warning');
      return;
    }
    const kmVehicle = Number(activeVehicle.kmAtual) || 0;
    const projectedKm = (tire: Pneu) => {
      const lastReading = [...(tire.historicoVeiculos || [])]
        .reverse()
        .find(
          (movement) =>
            !movement.cancelada &&
            movement.veiculoId === activeVehicle.id &&
            movement.kmVeiculo != null &&
            Number.isFinite(Number(movement.kmVeiculo))
        )?.kmVeiculo;
      return (
        Math.max(0, Number(tire.kmTotal) || 0) +
        (lastReading == null ? 0 : Math.max(0, kmVehicle - Number(lastReading)))
      );
    };
    swapValidation.resetValidation();
    setSwapDraft({
      key: crypto.randomUUID(),
      sourceId,
      targetId,
      kmSource: String(projectedKm(source)),
      kmTarget: String(projectedKm(target)),
      kmVehicle: String(kmVehicle),
    });
  };

  const confirmTireSwap = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!swapDraft || !activeVehicle) return;
    const source = allKnownChassisTires.get(swapDraft.sourceId);
    const target = allKnownChassisTires.get(swapDraft.targetId);
    if (!source || !target || source.veiculoAtualId !== activeVehicle.id || target.veiculoAtualId !== activeVehicle.id) {
      showToast('A posição dos pneus mudou. Atualize a tela e tente novamente.', 'error');
      closeSwapModal();
      return;
    }
    if (
      !swapValidation.validateAll({
        kmSource: swapDraft.kmSource,
        kmTarget: swapDraft.kmTarget,
        kmVehicle: swapDraft.kmVehicle,
      })
    ) {
      showToast('Corrija os campos destacados antes de confirmar a troca.', 'error');
      return;
    }
    const kmSource = Number(swapDraft.kmSource);
    const kmTarget = Number(swapDraft.kmTarget);
    const kmVehicle = swapDraft.kmVehicle === '' ? null : Number(swapDraft.kmVehicle);
    const sourcePos = normalizeChassisSlotCode(source.posicaoAtual, activeVehicle.categoria);
    const targetPos = normalizeChassisSlotCode(target.posicaoAtual, activeVehicle.categoria);
    const sourceDelta = kmSource - Number(source.kmTotal || 0);
    const targetDelta = kmTarget - Number(target.kmTotal || 0);
    if (liveMode) {
      const saved = await runLiveMutation(
        'post',
        '/pneus/trocar-posicoes',
        {
          pneuOrigemId: source.id,
          pneuDestinoId: target.id,
          kmRodadosOrigem: sourceDelta,
          kmRodadosDestino: targetDelta,
          kmVeiculo: kmVehicle,
          obs: `Troca de posição ${sourcePos} ↔ ${targetPos}`,
        },
        `Posições dos pneus #${source.fogo} e #${target.fogo} trocadas. KM atualizado.`,
        true,
        swapDraft.key,
        {
          onError: (err) => {
            swapValidation.applyServerError(err);
          },
        }
      );
      if (saved) {
        closeSwapModal();
        setDraggedTireId(null);
      }
      return;
    }
    const date = today();
    const sourceMove = registrarMovimentacao(source, {
      movId: `swap-${Date.now()}-a`,
      tipo: 'AddKm',
      data: date,
      kmFinal: kmSource,
      placa: activeVehicle.placa,
      modelo: activeVehicle.modelo,
      veiculoId: activeVehicle.id,
      kmVeiculo: kmVehicle,
      obs: `Troca de posição ${sourcePos} → ${targetPos} com pneu #${target.fogo}`,
    });
    const targetMove = registrarMovimentacao(target, {
      movId: `swap-${Date.now()}-b`,
      tipo: 'AddKm',
      data: date,
      kmFinal: kmTarget,
      placa: activeVehicle.placa,
      modelo: activeVehicle.modelo,
      veiculoId: activeVehicle.id,
      kmVeiculo: kmVehicle,
      obs: `Troca de posição ${targetPos} → ${sourcePos} com pneu #${source.fogo}`,
    });
    if (sourceMove.erro || targetMove.erro) {
      showToast(sourceMove.erro || targetMove.erro || 'Não foi possível registrar a troca.', 'error');
      return;
    }
    const nextTires = tires.map((t) => {
      if (t.id === source.id)
        return { ...sourceMove.tire, classificacao: 'Rodando' as const, veiculoAtualId: activeVehicle.id, posicaoAtual: targetPos, localEstoque: '' };
      if (t.id === target.id)
        return { ...targetMove.tire, classificacao: 'Rodando' as const, veiculoAtualId: activeVehicle.id, posicaoAtual: sourcePos, localEstoque: '' };
      return t;
    });
    setTires(nextTires);
    const changes =
      kmVehicle == null
        ? []
        : syncOdometers([activeVehicle.id], fuelings, maintenances, 'troca de posição dos pneus', trips, nextTires);
    showToast(
      `Posições dos pneus #${source.fogo} e #${target.fogo} trocadas. KM atualizado no histórico.` +
        (changes.length ? ` ${changes.join(' · ')}` : '')
    );
    setSwapDraft(null);
    setDraggedTireId(null);
  };

  const openSlotPicker = () => {
    setSelectedSlotCode(freeSlots[0]?.code || '');
    setSlotPickerOpen(true);
  };

  const renderSlot = (slot: { code: string; label: string }) => {
    const mt = mounted.find(
      (t) => normalizeChassisSlotCode(t.posicaoAtual, activeVehicle?.categoria) === slot.code
    );
    const slotConflictMsg = batchConflict?.bySlot[slot.code];
    if (mt) {
      const tireConflictMsg = batchConflict?.byTireId[mt.id] || slotConflictMsg;
      const isDraftSlot = draftView.draftSlotCodes.has(slot.code);
      return (
        <TireChip
          key={slot.code}
          variant="chassis"
          t={mt}
          isDraft={isDraftSlot}
          hasConflict={Boolean(tireConflictMsg)}
          conflictMessage={tireConflictMsg}
          selected={canWriteTires && selectedTireForActionId === mt.id}
          onSelect={(id) => {
            if (!canWriteTires) {
              setHistoryModalTire(mt);
              return;
            }
            // Se usuário está com um pneu disponível selecionado e clicou em um slot ocupado, substitui no rascunho
            if (sel && sel.id !== mt.id && draftView.effectiveAvailable.some((a) => a.id === sel.id)) {
              handleStageMount(sel, slot.code);
              return;
            }
            setSelectedTireForActionId((p) => (p === id ? null : id));
          }}
          onDragStartTire={(id) => {
            if (!canWriteTires) return;
            setDraggedTireId(id);
            setSelectedTireForActionId(id);
          }}
          onDragEndTire={() => setDraggedTireId(null)}
          onDropTire={canWriteTires ? handleDropOnMountedTire : undefined}
          draggedTireId={canWriteTires ? draggedTireId : null}
        />
      );
    }
    return (
      <button
        type="button"
        key={slot.code}
        className={cx(
          'slot',
          canWriteTires && armed && 'slot-armed',
          slotConflictMsg && 'ef-slot-conflict'
        )}
        disabled={!canWriteTires}
        title={
          slotConflictMsg
            ? `Conflito em ${slot.code}: ${slotConflictMsg}`
            : `Posição vaga: ${slot.label}${canWriteTires && sel ? '. Clique para montar o pneu selecionado no lote.' : ''}`
        }
        aria-label={`Posição vaga: ${slot.label}${canWriteTires && sel ? '. Montar pneu selecionado.' : ''}`}
        onDragOver={(e) => {
          if (canWriteTires) e.preventDefault();
        }}
        onDrop={() => {
          if (!canWriteTires || !activeVehicle) return;
          const d = dropTire();
          if (d) handleStageMount(d, slot.code);
        }}
        onClick={() => {
          if (canWriteTires && sel && activeVehicle) {
            if (draftView.effectiveAvailable.some((a) => a.id === sel.id)) {
              handleStageMount(sel, slot.code);
            } else {
              showToast('Para mover um pneu já montado, retire-o primeiro ou arraste sobre outro pneu.', 'info');
            }
          }
        }}
      >
        <span className="mono">{slot.code}</span>
      </button>
    );
  };

  // Fallback local (DEMO) para Aba Estoque e Aba Todos os pneus com paginação + facets reais
  const vehMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const demoStock = useMemo(() => {
    if (liveMode) return null;
    const base = totalStockTires;
    const filtered = base
      .filter((t) => {
        if (debouncedStockFogo.trim() && !t.fogo.toLowerCase().includes(debouncedStockFogo.trim().toLowerCase()))
          return false;
        if (stockMarca && t.marca !== stockMarca) return false;
        if (stockMedida && t.medida !== stockMedida) return false;
        if (stockVida !== '' && Number(t.recapagens || 0) !== Number(stockVida)) return false;
        if (stockLocal && (t.localEstoque || 'Almoxarifado') !== stockLocal) return false;
        return true;
      })
      .sort((a, b) => Number(a.recapagens || 0) - Number(b.recapagens || 0) || naturalCompareFogo(a.fogo, b.fogo));
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / stockPageSize));
    const safePage = Math.min(stockPage, totalPages);
    const items: PneuPaginadoItem[] = filtered
      .slice((safePage - 1) * stockPageSize, safePage * stockPageSize)
      .map((t) => ({
        ...t,
        veiculoPlaca: '',
        veiculoUf: 'BR',
        elegivelMontagem: isTireEligibleForMounting(t),
      }));
    return {
      items,
      pagination: {
        page: safePage,
        pageSize: stockPageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary: {
        totalTodos: tires.length,
        totalEstoque: base.length,
        totalDisponiveis: base.filter(isTireEligibleForMounting).length,
        totalMontados: tires.filter((t) => t.veiculoAtualId).length,
        totalRecapar: tires.filter((t) => t.classificacao === 'Recapar').length,
        totalSucatear: tires.filter((t) => t.classificacao === 'Sucatear').length,
        totalFiltrado: totalItems,
      },
      facets: {
        marcas: [...new Set(base.map((t) => t.marca).filter(Boolean))].sort(),
        medidas: [...new Set(base.map((t) => t.medida).filter(Boolean))].sort(),
        vidas: [...new Set(base.map((t) => Number(t.recapagens || 0)))].sort((a, b) => a - b),
        locaisEstoque: [...new Set(base.map((t) => t.localEstoque || 'Almoxarifado'))].sort(),
        placas: [],
      },
    };
  }, [liveMode, totalStockTires, tires, debouncedStockFogo, stockMarca, stockMedida, stockVida, stockLocal, stockPage, stockPageSize]);

  const demoAll = useMemo(() => {
    if (liveMode) return null;
    const filtered = tires
      .filter((t) => {
        if (debouncedAllFogo.trim() && !t.fogo.toLowerCase().includes(debouncedAllFogo.trim().toLowerCase()))
          return false;
        if (allMarca && t.marca !== allMarca) return false;
        if (allMedida && t.medida !== allMedida) return false;
        if (allStatus !== 'todos' && t.classificacao !== allStatus) return false;
        if (allVida !== '' && Number(t.recapagens || 0) !== Number(allVida)) return false;
        if (allPlaca) {
          const p = vehMap.get(t.veiculoAtualId)?.placa || '';
          if (p !== allPlaca) return false;
        }
        return true;
      })
      .sort((a, b) => naturalCompareFogo(a.fogo, b.fogo));
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / allPageSize));
    const safePage = Math.min(allPage, totalPages);
    const items: PneuPaginadoItem[] = filtered
      .slice((safePage - 1) * allPageSize, safePage * allPageSize)
      .map((t) => {
        const v = t.veiculoAtualId ? vehMap.get(t.veiculoAtualId) : undefined;
        return {
          ...t,
          veiculoPlaca: v?.placa || '',
          veiculoUf: v?.uf || 'BR',
          elegivelMontagem: isTireEligibleForMounting(t),
        };
      });
    return {
      items,
      pagination: {
        page: safePage,
        pageSize: allPageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary: {
        totalTodos: tires.length,
        totalEstoque: totalStockTires.length,
        totalDisponiveis: totalStockTires.filter(isTireEligibleForMounting).length,
        totalMontados: tires.filter((t) => t.veiculoAtualId).length,
        totalRecapar: tires.filter((t) => t.classificacao === 'Recapar').length,
        totalSucatear: tires.filter((t) => t.classificacao === 'Sucatear').length,
        totalFiltrado: totalItems,
      },
      facets: {
        marcas: [...new Set(tires.map((t) => t.marca).filter(Boolean))].sort(),
        medidas: [...new Set(tires.map((t) => t.medida).filter(Boolean))].sort(),
        vidas: [...new Set(tires.map((t) => Number(t.recapagens || 0)))].sort((a, b) => a - b),
        locaisEstoque: [...new Set(tires.map((t) => t.localEstoque).filter(Boolean))].sort(),
        placas: vehicles.map((v) => v.placa).sort(),
      },
    };
  }, [liveMode, tires, totalStockTires, vehicles, vehMap, debouncedAllFogo, allMarca, allMedida, allPlaca, allStatus, allVida, allPage, allPageSize]);

  const activeStock = liveMode ? stockQuery.data : demoStock;
  const activeAll = liveMode ? allQuery.data : demoAll;

  const vehicleSelectOptions = useMemo(
    () =>
      vehicles.map((v) => ({
        value: v.id,
        label: `${v.placa}/${v.uf || 'MG'} — ${v.categoria}`,
        description: `${v.modelo} · ${v.eixos} eixos · ${formatNumber(v.kmAtual)} km`,
      })),
    [vehicles]
  );

  const stockCountLabel =
    activeStock?.summary.totalEstoque ??
    activeAll?.summary.totalEstoque ??
    (!liveMode ? totalStockTires.length : null);
  const allCountLabel =
    activeAll?.summary.totalTodos ??
    activeStock?.summary.totalTodos ??
    (!liveMode ? tires.length : null);

  const hasStockFilters = Boolean(stockFogo.trim() || stockMarca || stockMedida || stockVida !== '' || stockLocal);
  const hasAllFilters = Boolean(
    allFogo.trim() || allMarca || allMedida || allPlaca || allStatus !== 'todos' || allVida !== ''
  );

  // Construção limpa e consistente das ações secundárias por estado do pneu (Part IV, Seção 13)
  const buildStockRowActions = (t: PneuPaginadoItem): RowAction[] => {
    const isRecaping = t.classificacao === 'Recapar';
    const isScrapped = t.classificacao === 'Sucatear';
    return [
      { label: 'Ver movimentações', icon: History, onClick: () => setHistoryModalTire(t) },
      ...(canWriteTires
        ? [
            { label: 'Editar pneu', icon: Pencil, onClick: () => startEditTire(t) },
            ...(!isRecaping && !isScrapped
              ? [{ label: 'Enviar para recapagem', icon: Disc, onClick: () => openTireOperationModal(t, 'Recapar') }]
              : []),
            ...(!isScrapped
              ? [{ label: 'Sucatear pneu', icon: AlertTriangle, onClick: () => openTireOperationModal(t, 'Sucatear') }]
              : []),
            { label: 'Excluir pneu', icon: Trash2, danger: true, onClick: () => handleDeleteTire(t) },
          ]
        : []),
    ];
  };

  const buildAllRowActions = (t: PneuPaginadoItem): RowAction[] => {
    const isMounted = Boolean(t.veiculoAtualId);
    const isRecaping = t.classificacao === 'Recapar' && !isMounted;
    const isScrapped = t.classificacao === 'Sucatear';
    const canMount = isTireEligibleForMounting(t);
    return [
      { label: 'Ver movimentações', icon: History, onClick: () => setHistoryModalTire(t) },
      ...(canWriteTires
        ? [
            { label: 'Editar pneu', icon: Pencil, onClick: () => startEditTire(t) },
            ...(canMount
              ? [
                  {
                    label: 'Montar no chassi',
                    icon: MapPin,
                    onClick: () => {
                      setSelectedTireForActionId(t.id);
                      setTireHubSubTab('chassis');
                    },
                  },
                ]
              : []),
            ...(isMounted
              ? [{ label: 'Estocar (retirar do veículo)', icon: Package, onClick: () => openTireOperationModal(t, 'Estocar') }]
              : []),
            ...(isRecaping
              ? [{ label: 'Concluir recapagem', icon: CheckCircle2, onClick: () => handleCompleteRecap(t) }]
              : !isScrapped
                ? [{ label: 'Enviar para recapagem', icon: Disc, onClick: () => openTireOperationModal(t, 'Recapar') }]
                : []),
            ...(!isScrapped
              ? [{ label: 'Sucatear pneu', icon: AlertTriangle, onClick: () => openTireOperationModal(t, 'Sucatear') }]
              : []),
            { label: 'Excluir pneu', icon: Trash2, danger: true, onClick: () => handleDeleteTire(t) },
          ]
        : []),
    ];
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="seg" role="tablist">
          <button
            role="tab"
            aria-selected={tireHubSubTab === 'chassis'}
            className={tireHubSubTab === 'chassis' ? 'on' : ''}
            onClick={() => handleSwitchSubTab('chassis')}
          >
            <ArrowRightLeft size={15} />
            Movimentação no chassi
            {draftOps.length > 0 && (
              <span className="ef-fin-tab-count" style={{ background: 'var(--amber-soft)', color: 'var(--amber-ink)' }}>
                {draftOps.length}
              </span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={tireHubSubTab === 'stock'}
            className={tireHubSubTab === 'stock' ? 'on' : ''}
            onClick={() => handleSwitchSubTab('stock')}
          >
            <Package size={15} />
            Estoque{stockCountLabel !== null ? ` (${formatNumber(stockCountLabel)})` : ''}
          </button>
          <button
            role="tab"
            aria-selected={tireHubSubTab === 'all'}
            className={tireHubSubTab === 'all' ? 'on' : ''}
            onClick={() => handleSwitchSubTab('all')}
          >
            <Disc size={15} />
            Todos os pneus{allCountLabel !== null ? ` (${formatNumber(allCountLabel)})` : ''}
          </button>
        </div>
        <span className="ef-hub-caption">
          Monte ou substitua vários pneus no chassi e salve tudo em uma única confirmação.
        </span>
      </div>

      {/* ABA 1 — MOVIMENTAÇÃO NO CHASSI (COM MONTAGEM EM LOTE) */}
      {tireHubSubTab === 'chassis' &&
        (!activeVehicle || !layout ? (
          <div className="card">
            <Empty
              icon={Truck}
              title="Cadastre um veículo"
              text="O chassi aparece quando houver ao menos um veículo na frota."
            />
          </div>
        ) : (
          <div className="card overflow-hidden ef-rise">
            <div className="p-4 sm:p-5 flex flex-wrap items-end gap-3" style={{ borderBottom: '1px solid var(--line)' }}>
              <div style={{ minWidth: 260, flex: '1 1 280px', maxWidth: 420 }}>
                <Field label="Equipamento">
                  <AppSelect
                    ariaLabel="Selecionar veículo no chassi"
                    value={activeVehicle.id}
                    onChange={handleSelectVehicle}
                    options={vehicleSelectOptions}
                    searchable={vehicleSelectOptions.length > 6}
                    searchPlaceholder="Buscar placa ou categoria…"
                    icon={Truck}
                  />
                </Field>
              </div>
              <div style={{ minWidth: 210, flex: '1 1 210px', maxWidth: 300 }}>
                <Field label="Buscar pneu disponível">
                  <label className="ef-list-search" style={{ width: '100%' }}>
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      placeholder="Nº fogo, marca ou medida…"
                      value={chassisTireSearch}
                      onChange={(e) => setChassisTireSearch(e.target.value)}
                    />
                    {chassisTireSearch && (
                      <button type="button" onClick={() => setChassisTireSearch('')} aria-label="Limpar busca">
                        <X size={14} />
                      </button>
                    )}
                  </label>
                </Field>
              </div>
              <div style={{ minWidth: 160 }}>
                <Field label="Filtrar por">
                  <AppSelect
                    ariaLabel="Campo de busca nos pneus disponíveis"
                    value={chassisFilterBy}
                    onChange={(val) => setChassisFilterBy(val as 'fogo' | 'marca' | 'medida')}
                    options={CHASSIS_FILTER_BY_OPTIONS}
                  />
                </Field>
              </div>
            </div>

            {/* Barra de lote pendente / conflitos */}
            {draftOps.length > 0 && baseRevision.current !== chassisQuery.data?.chassisRevision && liveMode && (
              <p role="status" className="ef-t13">O chassi ou hodômetro foi atualizado durante a edição. Seus valores foram preservados. Revalide as movimentações antes de salvar.</p>
            )}
            {(draftOps.length > 0 || batchConflict) && canWriteTires && (
              <>
                <div className={cx('ef-batch-bar', batchConflict && 'has-conflict')} role="region" aria-live="polite">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {batchConflict ? (
                        <AlertTriangle size={16} style={{ color: 'var(--red)', flexShrink: 0 }} />
                      ) : (
                        <CheckCircle2 size={16} style={{ color: 'var(--teal)', flexShrink: 0 }} />
                      )}
                      <b className="ef-t13_5">
                        {draftOps.length} alteraç{draftOps.length === 1 ? 'ão' : 'ões'} pendente
                        {draftOps.length === 1 ? '' : 's'} no chassi ({activeVehicle.placa})
                      </b>
                    </div>
                    <p className="ef-t12 mt-0.5" style={{ color: batchConflict ? 'var(--red-ink)' : 'var(--ink2)' }}>
                      {batchConflict
                        ? batchConflict.summary
                        : 'Continue montando ou retirando pneus e clique em Salvar configuração para gravar tudo de uma vez.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="flex items-center gap-1.5 ef-t12">
                      <span style={{ color: 'var(--ink2)', fontWeight: 600 }}>KM veículo:</span>
                      <input
                        type="number"
                        disabled={savingBatch || !!saveAttempt.current}
                        min={activeVehicle.kmAtual}
                        className="inp mono"
                        style={{ width: 118, minHeight: 34, padding: '4px 8px' }}
                        value={batchKmVeiculo}
                        onChange={(e) => { kmEdited.current = true; setBatchKmVeiculo(e.target.value); }}
                        aria-label="Hodômetro do veículo ao salvar lote"
                      />
                    </label>
                    {batchConflict && (
                      <Btn
                        sm
                        icon={RefreshCw}
                        disabled={savingBatch || !!saveAttempt.current}
                        onClick={async () => {
                          const fresh = await fetchChassiVeiculo(activeVehicle.id);
                          chassisQuery.setData(fresh);
                          const known = [...fresh.montados, ...fresh.disponiveis];
                          const updated = draftOps.map(op => ({ ...op, pneu: known.find(t => t.id === op.pneuId) ?? op.pneu }));
                          reviewOperations(updated, updated, fresh.chassisRevision);
                        }}
                      >
                        Revalidar configuração
                      </Btn>
                    )}
                    <Btn
                      sm
                      icon={RotateCcw}
                      disabled={savingBatch || !!saveAttempt.current}
                      onClick={() => {
                        setDraftOps([]);
                        setBatchConflict(null);
                        setSelectedTireForActionId(null);
                      }}
                    >
                      Cancelar alterações
                    </Btn>
                    <Btn
                      sm
                      v="primary"
                      icon={Save}
                      loading={savingBatch}
                      loadingLabel="Salvando…"
                      onClick={() => void handleSaveBatch()}
                    >
                      Salvar configuração
                    </Btn>
                  </div>
                </div>

                {/* Lista de operações pendentes com desfazer individual */}
                <div className="ef-batch-list" aria-label="Alterações pendentes no lote">
                  {draftOps.map((op) => {
                    const opConflict =
                      batchConflict?.byTireId[op.pneuId] ||
                      (op.tipo === 'Mount' ? batchConflict?.bySlot[op.posicao] : batchConflict?.bySlot[op.fromPosicao]);
                    return (
                      <span
                        key={op.id}
                        className={cx('ef-batch-item-pill', opConflict && 'is-conflict')}
                        title={opConflict || undefined}
                      >
                        <span className="mono font-bold">#{op.pneu.fogo}</span>
                        <span>
                          {op.tipo === 'Mount' ? `Montar → ${op.posicao}` : `Retirar de ${op.fromPosicao} → Estoque`}
                        </span>
                        <button type="button" className="ef-batch-undo-btn" aria-label={`Editar movimentação do pneu #${op.pneu.fogo}`}
                          disabled={savingBatch || !!saveAttempt.current} onClick={() => reviewOperations(draftOps, [op])}><Pencil size={12} /></button>
                        <button
                          type="button"
                          className="ef-batch-undo-btn"
                          aria-label={`Desfazer operação do pneu #${op.pneu.fogo}`}
                          title="Desfazer esta alteração"
                          disabled={savingBatch || !!saveAttempt.current}
                          onClick={() => {
                            setDraftOps((prev) => undoDraftOp(prev, op.id, activeVehicle.categoria));
                            setBatchConflict(null);
                          }}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </>
            )}

            {/* Barra do pneu selecionado */}
            {canWriteTires && sel && (
              <div className="ef-tire-active-bar" aria-live="polite">
                <div className="min-w-0">
                  <b>Pneu #{sel.fogo} selecionado</b>
                  <span>
                    {selIsMountedEffective
                      ? selIsDraftMount
                        ? 'Pneu montado em rascunho. Você pode removê-lo do lote ou continuar montando outros pneus.'
                        : 'Retire este pneu para o estoque no lote ou use uma ação individual no menu.'
                      : 'Clique em qualquer posição no chassi (vaga ou ocupada para substituir) ou arraste até ela.'}
                  </span>
                </div>
                <div className="ef-tire-active-actions">
                  {!selIsMountedEffective ? (
                    <Btn sm v="primary" icon={MapPin} disabled={!freeSlots.length} onClick={openSlotPicker}>
                      Escolher posição
                    </Btn>
                  ) : (
                    <Btn sm v="soft" icon={Package} onClick={() => handleStageUnmount(sel)}>
                      {selIsDraftMount ? 'Desfazer montagem' : 'Retirar pneu (lote)'}
                    </Btn>
                  )}
                  <RowActionsMenu
                    label={`Outras ações do pneu ${sel.fogo}`}
                    actions={[
                      { label: 'Ver movimentações', icon: History, onClick: () => setHistoryModalTire(sel) },
                      ...(!selIsDraftMount && draftOps.length === 0
                        ? [
                            ...(sel.classificacao !== 'Sucatear' && !(sel.classificacao === 'Recapar' && !sel.veiculoAtualId)
                              ? [{ label: 'Registrar KM (+ KM)', icon: Gauge, onClick: () => openTireOperationModal(sel, 'AddKm') }]
                              : []),
                            ...(sel.veiculoAtualId
                              ? [{ label: 'Estocar individualmente', icon: Package, onClick: () => openTireOperationModal(sel, 'Estocar') }]
                              : []),
                            ...(sel.classificacao === 'Recapar'
                              ? [{ label: 'Concluir recapagem', icon: CheckCircle2, onClick: () => handleCompleteRecap(sel) }]
                              : sel.classificacao !== 'Sucatear'
                                ? [{ label: 'Enviar para recapagem', icon: Disc, onClick: () => openTireOperationModal(sel, 'Recapar') }]
                                : []),
                            ...(sel.classificacao !== 'Sucatear'
                              ? [{ label: 'Sucatear', icon: Trash2, danger: true, onClick: () => openTireOperationModal(sel, 'Sucatear') }]
                              : []),
                          ]
                        : []),
                    ]}
                  />
                  <button className="ef-tire-clear" onClick={() => setSelectedTireForActionId(null)} type="button">
                    Limpar
                  </button>
                </div>
              </div>
            )}

            {liveMode && chassisQuery.error ? (
              <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
                <span className="ef-t13 flex items-center gap-2">
                  <AlertTriangle size={16} style={{ color: 'var(--red)' }} />
                  {chassisQuery.error}
                </span>
                <Btn sm icon={RefreshCw} onClick={() => void chassisQuery.refetch(true)}>
                  Tentar novamente
                </Btn>
              </div>
            ) : (
              <div className={cx('p-5 ef-g-chassis', layout.axles.length >= 3 && 'ef-g-chassis-wide')}>
                <div className="py-2 ef-chassis-preview">
                  <div className="ef-chassis-preview-toolbar">
                    <span>
                      Chassi · <b className="mono">{activeVehicle.placa}</b> ({mounted.length} montado
                      {mounted.length !== 1 ? 's' : ''})
                    </span>
                    <Btn sm icon={zoomed ? ZoomOut : ZoomIn} onClick={() => setZoomed((value) => !value)}>
                      {zoomed ? 'Ajustar à tela' : 'Ampliar'}
                    </Btn>
                  </div>
                  <ChassisView
                    layout={layout}
                    eixos={activeVehicle.eixos}
                    categoria={activeVehicle.categoria}
                    renderSlot={renderSlot}
                    zoomed={zoomed}
                  />
                </div>

                {/* Bandeja de pneus elegíveis ordenados por vida (Novos -> 1ª -> 2ª -> 3ª -> 4ª+) + fogo natural */}
                <div className="ef-chassis-side">
                  <div className="ef-tire-stock-tray">
                    <div className="ef-tire-stock-title">
                      <div>
                        <b>Pneus disponíveis para montagem</b>
                        <p>
                          {canWriteTires
                            ? 'Ordenados por vida (Novos → 1ª → 2ª → 3ª+). Clique ou arraste quantos pneus quiser antes de salvar.'
                            : 'Somente pneus elegíveis no almoxarifado. Toque para ver o histórico.'}
                        </p>
                      </div>
                      <Chip tone="gray">{formatNumber(filteredAvailable.length)} disponíveis</Chip>
                    </div>

                    {liveMode && chassisQuery.isLoading && !chassisQuery.data ? (
                      <div className="p-4 ef-t12_5" style={{ color: 'var(--mute)' }}>
                        Carregando pneus elegíveis…
                      </div>
                    ) : availableGroups.length === 0 ? (
                      <div className="p-4 ef-t12_5" style={{ color: 'var(--mute)' }}>
                        Nenhum pneu elegível disponível com os filtros atuais.
                      </div>
                    ) : (
                      <div className="ef-stock-groups">
                        {availableGroups.map((group) => (
                          <div key={group.life}>
                            <div className="ef-stock-group-head">
                              <span className="ef-tire-life-dot" style={{ background: group.color }} />
                              <span>{group.label}</span>
                              <span className="mono">({group.tires.length})</span>
                            </div>
                            <div className="ef-stock-group-items">
                              {group.tires.map((t) => (
                                <TireChip
                                  key={t.id}
                                  t={t}
                                  selected={canWriteTires && selectedTireForActionId === t.id}
                                  onSelect={(id) => {
                                    if (!canWriteTires) {
                                      setHistoryModalTire(t);
                                      return;
                                    }
                                    setSelectedTireForActionId((previous) => (previous === id ? null : id));
                                  }}
                                  onDragStartTire={(id) => {
                                    if (!canWriteTires) return;
                                    setDraggedTireId(id);
                                    setSelectedTireForActionId(id);
                                  }}
                                  onDragEndTire={() => setDraggedTireId(null)}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="px-5 pb-5 space-y-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 ef-t12_5" style={{ color: 'var(--ink2)' }}>
                {getTireRecapLegend([...persistedMounted, ...persistedAvailable, ...tires]).map((cycle) => (
                  <span key={cycle.label} className="flex items-center gap-2">
                    <i className="ef-w3_5 ef-h3_5 rounded inline-block" style={{ background: cycle.c }} />
                    {cycle.label}
                  </span>
                ))}
              </div>
              {canWriteTires && (
                <div
                  className="drop p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    const d = dropTire();
                    if (d && mounted.some((m) => m.id === d.id)) {
                      handleStageUnmount(d);
                    }
                  }}
                  onClick={() => {
                    if (sel && selIsMountedEffective) handleStageUnmount(sel);
                  }}
                >
                  <span className="ef-t13">
                    <b>Solte aqui para retirar para o estoque (lote).</b> Arraste um pneu do chassi para incluí-lo nas
                    retiradas pendentes.
                  </span>
                  <span className="ef-t13 font-semibold" style={{ color: 'var(--teal)' }}>
                    Enviar ao almoxarifado
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}

      {/* Modal escolher posição (adiciona direto no rascunho em lote!) */}
      {slotPickerOpen && sel && activeVehicle && (
        <Modal title={`Montar pneu #${sel.fogo} no lote`} onClose={() => setSlotPickerOpen(false)}>
          <div className="space-y-4">
            <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
              Escolha a posição livre no veículo <b className="mono">{activeVehicle.placa}</b>. O pneu será incluído
              no rascunho atual para confirmação em lote.
            </p>
            <Field label="Posição no chassi">
              <AppSelect
                ariaLabel="Posição livre no chassi"
                value={selectedSlotCode}
                onChange={setSelectedSlotCode}
                options={freeSlots.map((slot) => ({
                  value: slot.code,
                  label: `${slot.label} (${slot.code})`,
                }))}
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <Btn onClick={() => setSlotPickerOpen(false)}>Cancelar</Btn>
              <Btn
                v="primary"
                disabled={!selectedSlotCode || !freeSlots.some((slot) => slot.code === selectedSlotCode)}
                onClick={() => {
                  setSlotPickerOpen(false);
                  handleStageMount(sel, selectedSlotCode);
                }}
              >
                Adicionar ao chassi
              </Btn>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal de troca de posições entre 2 pneus montados */}
      {swapDraft &&
        activeVehicle &&
        (() => {
          const source = allKnownChassisTires.get(swapDraft.sourceId);
          const target = allKnownChassisTires.get(swapDraft.targetId);
          if (!source || !target) return null;
          return (
            <Modal title={`Trocar pneus #${source.fogo} e #${target.fogo}`} onClose={closeSwapModal}>
              <form ref={swapValidation.formRef} noValidate onSubmit={confirmTireSwap} className="space-y-4">
                <FormErrorBanner message={swapValidation.formError} />
                <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
                  As posições <b>{source.posicaoAtual}</b> e <b>{target.posicaoAtual}</b> serão invertidas no veículo{' '}
                  {activeVehicle.placa}. Confira os KM antes de confirmar.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`KM final do pneu #${source.fogo}`} error={swapValidation.errorFor('kmSource')}>
                    <input
                      name="kmSource"
                      data-field="kmSource"
                      required
                      type="number"
                      min={source.kmTotal}
                      className="inp mono"
                      value={swapDraft.kmSource}
                      onBlur={() => swapValidation.handleFieldBlur('kmSource', swapDraft)}
                      onChange={(e) => {
                        const next = { ...swapDraft, kmSource: e.target.value };
                        setSwapDraft(next);
                        swapValidation.handleFieldChange('kmSource', next);
                      }}
                    />
                  </Field>
                  <Field label={`KM final do pneu #${target.fogo}`} error={swapValidation.errorFor('kmTarget')}>
                    <input
                      name="kmTarget"
                      data-field="kmTarget"
                      required
                      type="number"
                      min={target.kmTotal}
                      className="inp mono"
                      value={swapDraft.kmTarget}
                      onBlur={() => swapValidation.handleFieldBlur('kmTarget', swapDraft)}
                      onChange={(e) => {
                        const next = { ...swapDraft, kmTarget: e.target.value };
                        setSwapDraft(next);
                        swapValidation.handleFieldChange('kmTarget', next);
                      }}
                    />
                  </Field>
                </div>
                <Field label={`KM atual do veículo ${activeVehicle.placa}`} error={swapValidation.errorFor('kmVehicle')}>
                  <input
                    name="kmVehicle"
                    data-field="kmVehicle"
                    type="number"
                    min={activeVehicle.kmAtual}
                    className="inp mono"
                    value={swapDraft.kmVehicle}
                    onBlur={() => swapValidation.handleFieldBlur('kmVehicle', swapDraft)}
                    onChange={(e) => {
                      const next = { ...swapDraft, kmVehicle: e.target.value };
                      setSwapDraft(next);
                      swapValidation.handleFieldChange('kmVehicle', next);
                    }}
                  />
                </Field>
                <FormActions onCancel={closeSwapModal} label="Confirmar troca de posições" v="primary" />
              </form>
            </Modal>
          );
        })()}

      {/* Confirmação ao sair com alterações pendentes no chassi */}
      {pendingLeaveAction && (
        <ConfirmDialog
          title="Descartar alterações pendentes no chassi?"
          description={`Você tem ${draftOps.length} alteração(ões) pendente(s) no chassi de ${activeVehicle?.placa || 'veículo'}. Se continuar (${pendingLeaveAction.label.toLowerCase()}), o rascunho atual será perdido.`}
          confirmLabel="Descartar e continuar"
          onCancel={() => setPendingLeaveAction(null)}
          onConfirm={() => {
            const act = pendingLeaveAction;
            setPendingLeaveAction(null);
            act.run();
          }}
        />
      )}

      {/* ABA 2 — ESTOQUE (FILTROS COMPACTOS + AÇÕES SIMPLIFICADAS + PAGINAÇÃO REAL) */}
      {tireHubSubTab === 'stock' && (
        <div className="card overflow-hidden ef-rise">
          <SectionHead
            title="Pneus em estoque"
            sub="Pneus fora dos veículos (almoxarifado e em recapagem), ordenados por vida e nº fogo."
          >
            {activeStock?.summary && (
              <div className="flex items-center gap-2 flex-wrap">
                <Chip tone="teal">{formatNumber(activeStock.summary.totalDisponiveis)} prontos para montar</Chip>
                <Chip tone="gray">{formatNumber(activeStock.summary.totalEstoque)} no estoque</Chip>
              </div>
            )}
          </SectionHead>

          <div className="ef-filter-bar">
            <label className="ef-list-search" style={{ minWidth: 165, maxWidth: 210 }}>
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                placeholder="Nº fogo…"
                value={stockFogo}
                onChange={(e) => setStockFogo(e.target.value)}
                aria-label="Filtrar estoque por número de fogo"
              />
              {stockFogo && (
                <button type="button" onClick={() => setStockFogo('')} aria-label="Limpar nº fogo">
                  <X size={14} />
                </button>
              )}
            </label>

            <AppSelect
              compact
              ariaLabel="Filtrar estoque por marca"
              value={stockMarca}
              onChange={setStockMarca}
              searchable={(activeStock?.facets?.marcas.length ?? 0) > 8}
              options={[
                { value: '', label: 'Todas as marcas' },
                ...(activeStock?.facets?.marcas ?? []).map((m) => ({ value: m, label: m })),
              ]}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar estoque por medida"
              value={stockMedida}
              onChange={setStockMedida}
              options={[
                { value: '', label: 'Todas as medidas' },
                ...(activeStock?.facets?.medidas ?? []).map((m) => ({ value: m, label: m })),
              ]}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar estoque por vida"
              value={stockVida}
              onChange={setStockVida}
              options={[
                { value: '', label: 'Todas as vidas' },
                ...(activeStock?.facets?.vidas ?? [0, 1, 2, 3]).map((v) => ({
                  value: String(v),
                  label: tireLifeGroupLabel(v),
                })),
              ]}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar estoque por local"
              value={stockLocal}
              onChange={setStockLocal}
              options={[
                { value: '', label: 'Todos os locais' },
                ...(activeStock?.facets?.locaisEstoque ?? []).map((l) => ({ value: l, label: l })),
              ]}
            />

            {hasStockFilters && (
              <Btn
                sm
                onClick={() => {
                  setStockFogo('');
                  setStockMarca('');
                  setStockMedida('');
                  setStockVida('');
                  setStockLocal('');
                }}
              >
                Limpar filtros
              </Btn>
            )}

            {activeStock && (
              <span className="ef-t12_5 ml-auto" style={{ color: 'var(--mute)' }}>
                {formatNumber(activeStock.pagination.totalItems)} resultado
                {activeStock.pagination.totalItems !== 1 ? 's' : ''}
              </span>
            )}
          </div>

          {liveMode && stockQuery.error ? (
            <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
              <span className="ef-t13 flex items-center gap-2">
                <AlertTriangle size={16} style={{ color: 'var(--red)' }} />
                {stockQuery.error}
              </span>
              <Btn sm icon={RefreshCw} onClick={() => void stockQuery.refetch(true)}>
                Tentar novamente
              </Btn>
            </div>
          ) : liveMode && stockQuery.isLoading && !activeStock ? (
            <div className="p-8 text-center ef-t13" style={{ color: 'var(--mute)' }}>
              Carregando estoque de pneus…
            </div>
          ) : !activeStock || activeStock.items.length === 0 ? (
            <Empty
              icon={Package}
              title={hasStockFilters ? 'Nenhum pneu encontrado neste filtro' : 'Estoque vazio'}
              text={
                hasStockFilters
                  ? 'Ajuste ou limpe os filtros para visualizar os demais pneus do estoque.'
                  : 'Cadastre um pneu ou envie um pneu do chassi ao almoxarifado.'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl ef-compact">
                <thead>
                  <tr>
                    <th>Nº fogo</th>
                    <th>Marca / medida</th>
                    <th>Situação / vida</th>
                    <th className="ef-tc">Sulco</th>
                    <th>Local</th>
                    <th className="ef-tr">KM</th>
                    <th className="ef-tr">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {activeStock.items.map((t) => {
                    const st = getTireRecapStyle(t.recapagens);
                    const canMount = isTireEligibleForMounting(t);
                    const isRecaping = t.classificacao === 'Recapar';
                    return (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap">
                          <span className="ef-tire-fogo-pill">
                            <span className="ef-tire-life-dot" style={{ background: st.c }} />
                            #{t.fogo}
                          </span>
                        </td>
                        <td>
                          <div className="font-semibold ef-cell-truncate" title={t.marca}>
                            {t.marca}
                          </div>
                          <div className="mono ef-t12" style={{ color: 'var(--mute)' }}>
                            {t.medida}
                          </div>
                        </td>
                        <td className="whitespace-nowrap">
                          <Chip tone={STATUS_CHIP_TONE[t.classificacao] || 'gray'}>
                            {t.classificacao === 'Estocar' ? 'Disponível' : t.classificacao}
                          </Chip>
                          <div className="ef-t11_5 mt-0.5" style={{ color: 'var(--mute)' }}>
                            {st.label}
                          </div>
                        </td>
                        <td className="mono text-center whitespace-nowrap">{t.sulcoMm} mm</td>
                        <td className="ef-t12_5" style={{ color: 'var(--ink2)' }}>
                          <span className="ef-cell-truncate" title={t.localEstoque || 'Almoxarifado'}>
                            {t.localEstoque || 'Almoxarifado'}
                          </span>
                        </td>
                        <td className="mono text-right font-bold whitespace-nowrap">{formatNumber(t.kmTotal)} km</td>
                        <td className="text-right whitespace-nowrap">
                          <div className="ef-record-actions">
                            {canWriteTires && canMount && (
                              <Btn
                                sm
                                v="primary"
                                onClick={() => {
                                  setSelectedTireForActionId(t.id);
                                  setTireHubSubTab('chassis');
                                }}
                              >
                                Montar
                              </Btn>
                            )}
                            {canWriteTires && isRecaping && (
                              <Btn sm v="soft" onClick={() => handleCompleteRecap(t)}>
                                Concluir recape
                              </Btn>
                            )}
                            <RowActionsMenu
                              label={`Ações do pneu #${t.fogo}`}
                              actions={buildStockRowActions(t)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            page={activeStock?.pagination.page ?? stockPage}
            pageSize={activeStock?.pagination.pageSize ?? stockPageSize}
            totalItems={activeStock?.pagination.totalItems ?? 0}
            totalPages={activeStock?.pagination.totalPages ?? 1}
            onPageChange={setStockPage}
            onPageSizeChange={(next) => {
              setStockPageSize(next);
              setStockPage(1);
            }}
            isLoading={liveMode && stockQuery.isFetching}
            itemLabel="pneu"
            itemLabelPlural="pneus"
          />
        </div>
      )}

      {/* ABA 3 — TODOS OS PNEUS (FILTROS COMPACTOS + VISUAL LIMPO + AÇÕES SIMPLIFICADAS + PAGINAÇÃO REAL) */}
      {tireHubSubTab === 'all' && (
        <div className="card overflow-hidden ef-rise">
          <SectionHead
            title="Controle geral de pneus"
            sub="Todos os pneus da frota, com posição atual, vida útil e histórico acumulado."
          >
            {activeAll?.summary && (
              <div className="flex items-center gap-2 flex-wrap">
                <Chip tone="teal">{formatNumber(activeAll.summary.totalMontados)} rodando</Chip>
                <Chip tone="blue">{formatNumber(activeAll.summary.totalDisponiveis)} em estoque</Chip>
                {activeAll.summary.totalRecapar > 0 && (
                  <Chip tone="amber">{formatNumber(activeAll.summary.totalRecapar)} recape</Chip>
                )}
              </div>
            )}
          </SectionHead>

          <div className="ef-filter-bar">
            <label className="ef-list-search" style={{ minWidth: 155, maxWidth: 200 }}>
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                placeholder="Nº fogo…"
                value={allFogo}
                onChange={(e) => setAllFogo(e.target.value)}
                aria-label="Filtrar todos os pneus por número de fogo"
              />
              {allFogo && (
                <button type="button" onClick={() => setAllFogo('')} aria-label="Limpar nº fogo">
                  <X size={14} />
                </button>
              )}
            </label>

            <AppSelect
              compact
              ariaLabel="Filtrar por status"
              value={allStatus}
              onChange={setAllStatus}
              options={TIRE_STATUS_OPTIONS}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar por placa"
              value={allPlaca}
              onChange={setAllPlaca}
              searchable={(activeAll?.facets?.placas.length ?? 0) > 6}
              searchPlaceholder="Buscar placa…"
              options={[
                { value: '', label: 'Todas as placas' },
                ...(activeAll?.facets?.placas ?? vehicles.map((v) => v.placa).sort()).map((p) => ({
                  value: p,
                  label: p,
                })),
              ]}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar por vida"
              value={allVida}
              onChange={setAllVida}
              options={[
                { value: '', label: 'Todas as vidas' },
                ...(activeAll?.facets?.vidas ?? [0, 1, 2, 3]).map((v) => ({
                  value: String(v),
                  label: tireLifeGroupLabel(v),
                })),
              ]}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar por marca"
              value={allMarca}
              onChange={setAllMarca}
              searchable={(activeAll?.facets?.marcas.length ?? 0) > 8}
              options={[
                { value: '', label: 'Todas as marcas' },
                ...(activeAll?.facets?.marcas ?? []).map((m) => ({ value: m, label: m })),
              ]}
            />

            <AppSelect
              compact
              ariaLabel="Filtrar por medida"
              value={allMedida}
              onChange={setAllMedida}
              options={[
                { value: '', label: 'Todas as medidas' },
                ...(activeAll?.facets?.medidas ?? []).map((m) => ({ value: m, label: m })),
              ]}
            />

            {hasAllFilters && (
              <Btn
                sm
                onClick={() => {
                  setAllFogo('');
                  setAllMarca('');
                  setAllMedida('');
                  setAllPlaca('');
                  setAllStatus('todos');
                  setAllVida('');
                }}
              >
                Limpar filtros
              </Btn>
            )}

            {activeAll && (
              <span className="ef-t12_5 ml-auto" style={{ color: 'var(--mute)' }}>
                {formatNumber(activeAll.pagination.totalItems)} de {formatNumber(activeAll.summary.totalTodos)}
              </span>
            )}
          </div>

          {liveMode && allQuery.error ? (
            <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
              <span className="ef-t13 flex items-center gap-2">
                <AlertTriangle size={16} style={{ color: 'var(--red)' }} />
                {allQuery.error}
              </span>
              <Btn sm icon={RefreshCw} onClick={() => void allQuery.refetch(true)}>
                Tentar novamente
              </Btn>
            </div>
          ) : liveMode && allQuery.isLoading && !activeAll ? (
            <div className="p-8 text-center ef-t13" style={{ color: 'var(--mute)' }}>
              Carregando controle geral de pneus…
            </div>
          ) : !activeAll || activeAll.items.length === 0 ? (
            <Empty
              icon={Disc}
              title={hasAllFilters ? 'Nenhum pneu encontrado neste filtro' : 'Nenhum pneu cadastrado'}
              text={
                hasAllFilters
                  ? 'Ajuste ou limpe os filtros para visualizar outros pneus.'
                  : 'Cadastre o primeiro pneu para iniciar o controle de vida útil.'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl ef-compact">
                <thead>
                  <tr>
                    <th>Nº fogo</th>
                    <th>Marca / medida</th>
                    <th>Status / vida</th>
                    <th>Localização</th>
                    <th style={{ minWidth: 185 }}>KM acumulado</th>
                    <th className="ef-tr">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {activeAll.items.map((t) => {
                    const veh = t.veiculoAtualId ? vehMap.get(t.veiculoAtualId) : undefined;
                    const st = getTireRecapStyle(t.recapagens);
                    const lim = getTireLimits(t, company, veh?.centroCustoId);
                    const pct = Math.min(100, ((Number(t.kmTotal) || 0) / (lim.kmSucatear || 1)) * 100);
                    const barC =
                      t.kmTotal >= lim.kmSucatear
                        ? 'var(--red)'
                        : t.kmTotal >= lim.kmRecapar
                          ? 'var(--amber)'
                          : 'var(--teal)';
                    const canAddKm =
                      canWriteTires && t.classificacao !== 'Sucatear' && !(t.classificacao === 'Recapar' && !t.veiculoAtualId);
                    return (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap">
                          <span className="ef-tire-fogo-pill">
                            <span className="ef-tire-life-dot" style={{ background: st.c }} />
                            #{t.fogo}
                          </span>
                        </td>
                        <td>
                          <div className="font-semibold ef-cell-truncate" title={t.marca}>
                            {t.marca}
                          </div>
                          <div className="mono ef-t12" style={{ color: 'var(--mute)' }}>
                            {t.medida}
                          </div>
                        </td>
                        <td className="whitespace-nowrap">
                          <Chip tone={STATUS_CHIP_TONE[t.classificacao] || 'gray'}>
                            {t.classificacao === 'Estocar' ? 'Em estoque' : t.classificacao}
                          </Chip>
                          <div className="ef-t11_5 mt-0.5" style={{ color: 'var(--mute)' }}>
                            {st.label}
                          </div>
                        </td>
                        <td className="ef-cell-plate">
                          {t.veiculoPlaca ? (
                            <div className="inline-flex items-center gap-2">
                              <Plate code={t.veiculoPlaca} uf={t.veiculoUf} />
                              {t.posicaoAtual && <span className="ef-tire-slot-badge">{t.posicaoAtual}</span>}
                            </div>
                          ) : (
                            <span className="ef-t12_5 ef-cell-truncate" style={{ color: 'var(--ink2)' }}>
                              {t.localEstoque || 'Almoxarifado'}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="mono font-bold ef-t12_5 whitespace-nowrap">
                              {formatNumber(t.kmTotal)} km
                            </span>
                            <span className="mono ef-t11" style={{ color: 'var(--mute)' }}>
                              {Math.round(pct)}%
                            </span>
                          </div>
                          <div
                            className="ef-h1_5 rounded-full ef-mt1_5 overflow-hidden"
                            style={{ background: 'var(--line2)' }}
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${pct}%`,
                                background: barC,
                                transition: 'width .45s cubic-bezier(.2,.7,.2,1)',
                              }}
                            />
                          </div>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="ef-record-actions">
                            {canAddKm && (
                              <Btn sm v="dark" onClick={() => openTireOperationModal(t, 'AddKm')}>
                                + KM
                              </Btn>
                            )}
                            <RowActionsMenu
                              label={`Ações do pneu #${t.fogo}`}
                              actions={buildAllRowActions(t)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            page={activeAll?.pagination.page ?? allPage}
            pageSize={activeAll?.pagination.pageSize ?? allPageSize}
            totalItems={activeAll?.pagination.totalItems ?? 0}
            totalPages={activeAll?.pagination.totalPages ?? 1}
            onPageChange={setAllPage}
            onPageSizeChange={(next) => {
              setAllPageSize(next);
              setAllPage(1);
            }}
            isLoading={liveMode && allQuery.isFetching}
            itemLabel="pneu"
            itemLabelPlural="pneus"
          />
        </div>
      )}
    </div>
  );
}
