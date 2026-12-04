'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  Abastecimento,
  AlertaPreventivaItem,
  AlertaRemold,
  CentrosCustoConsolidado,
  EmpresaConfig,
  KmAtualLancado,
  Manutencao,
  Multa,
  Pneu,
  PagamentoPlano,
  ContaPagar,
  TipoManutencao,
  TipoOperacaoPneu,
  Veiculo,
  Viagem,
  CustoFixo,
} from '@/types/frotawise';
import { INITIAL_COMPANY, INITIAL_TIRES, getTireLimits, normTxt } from '@/services/pneusService';
import {
  INITIAL_FINES,
  INITIAL_MAINTENANCES,
  INITIAL_VEHICLES,
  applyOdometer,
  cmpFuel,
  computeFuelKmDiffs,
  computeFuelMediaDetails,
  migrarPosicoesLegadasBitruck,
  odometerFrom,
  vehicleLaunchKms,
  type FuelKmDiff,
} from '@/services/veiculosService';
import { INITIAL_TRIPS, normalizarViagens, sincronizarDespesaAbastecimento } from '@/services/viagensService';
import { normalizarMultas } from '@/services/multasService';
import { normalizarCustosFixos } from '@/services/custosFixosService';
import {
  CATEGORIAS_MANUTENCAO,
  KM_AVISO_PREVENTIVA,
  STORAGE_KEYS,
  formatCurrency,
  formatDec,
  formatMaintenanceCategory,
  formatNumber,
  sameMaintenanceCategory,
  today,
} from '@/services/api';
import { normalizeStoredValue } from '@/lib/storage';
import { httpClient } from '@/lib/http/client';
import { readAllPages, mapAccounts, mapCosts, mapPlans, mapTrips } from '@/services/operacional39Service';
import { getClientEnv } from '@/config/env';
import { FrotaWiseApiError, friendlyError, normalizeApiError } from '@/lib/errors';
import {
  ALL_CACHE_DOMAINS,
  CACHE_TTL_MS,
  domainsForMutation,
  queryCache,
  StaleSessionError,
  type CacheDomain,
} from '@/lib/queryCache';
import { fetchBootstrapShell } from '@/services/paginatedApi';
import { useAuth } from '@/hooks/useAuth';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface LiveMutationOptions {
  onError?: (error: FrotaWiseApiError) => void;
  suppressToast?: boolean;
}

export interface TireDraftDetails {
  kmFinal: number | null;
  kmVeiculo: number | null;
  obs: string;
  localEstoque: string;
}
interface TireActionModalState {
  internalMove?: { from: string; to: string };
  onStage?: (details: TireDraftDetails) => void;
  initialDetails?: TireDraftDetails;
  tire: Pneu;
  targetAction: TipoOperacaoPneu;
  targetVehicleId: string;
  targetSlotCode: string;
}

export interface MaintenancePrefill {
  veiculoId?: string;
  categoria?: string;
  peca?: string;
  tipo?: TipoManutencao;
}

export interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  action: () => void | Promise<unknown>;
}

interface FrotaWiseContextValue {
  company: EmpresaConfig;
  setCompany: React.Dispatch<React.SetStateAction<EmpresaConfig>>;
  theme: 'light' | 'dark';
  setTheme: React.Dispatch<React.SetStateAction<'light' | 'dark'>>;
  vehicles: Veiculo[];
  setVehicles: React.Dispatch<React.SetStateAction<Veiculo[]>>;
  tires: Pneu[];
  setTires: React.Dispatch<React.SetStateAction<Pneu[]>>;
  maintenances: Manutencao[];
  setMaintenances: React.Dispatch<React.SetStateAction<Manutencao[]>>;
  fines: Multa[];
  setFines: React.Dispatch<React.SetStateAction<Multa[]>>;
  fuelings: Abastecimento[];
  setFuelings: React.Dispatch<React.SetStateAction<Abastecimento[]>>;
  trips: Viagem[];
  setTrips: React.Dispatch<React.SetStateAction<Viagem[]>>;
  custosFixos: CustoFixo[];
  setCustosFixos: React.Dispatch<React.SetStateAction<CustoFixo[]>>;
  pagamentos: PagamentoPlano[];
  setPagamentos: React.Dispatch<React.SetStateAction<PagamentoPlano[]>>;
  contas: ContaPagar[];
  setContas: React.Dispatch<React.SetStateAction<ContaPagar[]>>;
  toast: { message: string; type: ToastTone; k: number } | null;
  showToast: (message: string, type?: ToastTone) => void;
  dismissToast: (key?: number) => void;
  pendingConfirmation: PendingConfirmation | null;
  setPendingConfirmation: React.Dispatch<React.SetStateAction<PendingConfirmation | null>>;
  tireAlerts: AlertaRemold[];
  totalMaintenanceCost: number;
  totalFinesCost: number;
  totalStockTires: Pneu[];
  expensesByVehicleData: { placa: string; Manutencao: number; Multas: number }[];
  fuelMedias: Record<string, { media: number; dist: number; litros: number; kmAnterior: number }>;
  fuelKmDiffs: Record<string, FuelKmDiff>;
  fuelRows: Abastecimento[];
  fuelStats: {
    porVeiculo: {
      v: Veiculo;
      media: number;
      ultima: number | null;
      dist: number;
      litros: number;
      qtd: number;
    }[];
    frota: number | null;
    litrosTotal: number;
    gastoTotal: number;
  };
  maintByCategory: { categoria: string; valor: number; qtd: number }[];
  preventiveList: AlertaPreventivaItem[];
  preventiveAlerts: AlertaPreventivaItem[];
  centrosCustoResumo: CentrosCustoConsolidado | null;
  selectedChassisVehicleId: string;
  setSelectedChassisVehicleId: React.Dispatch<React.SetStateAction<string>>;
  selectedTireForActionId: string | null;
  setSelectedTireForActionId: React.Dispatch<React.SetStateAction<string | null>>;
  draggedTireId: string | null;
  setDraggedTireId: React.Dispatch<React.SetStateAction<string | null>>;
  tireActionModal: TireActionModalState | null;
  setTireActionModal: React.Dispatch<React.SetStateAction<TireActionModalState | null>>;
  openTireOperationModal: (
    tire: Pneu,
    targetAction: TipoOperacaoPneu,
    targetVehicleId?: string,
    targetSlotCode?: string
  ) => void;
  handleCompleteRecap: (tire: Pneu) => void;
  historyModalTire: Pneu | null;
  setHistoryModalTire: React.Dispatch<React.SetStateAction<Pneu | null>>;
  detailVehicleId: string | null;
  setDetailVehicleId: React.Dispatch<React.SetStateAction<string | null>>;
  showVehicleModal: boolean;
  setShowVehicleModal: React.Dispatch<React.SetStateAction<boolean>>;
  showTireModal: boolean;
  setShowTireModal: React.Dispatch<React.SetStateAction<boolean>>;
  editingTireId: string | null;
  setEditingTireId: React.Dispatch<React.SetStateAction<string | null>>;
  startEditTire: (t: Pneu) => void;
  handleDeleteTire: (t: Pneu) => void;
  showMaintenanceModal: boolean;
  setShowMaintenanceModal: React.Dispatch<React.SetStateAction<boolean>>;
  editingMaintId: string | null;
  setEditingMaintId: React.Dispatch<React.SetStateAction<string | null>>;
  startEditMaint: (m: Manutencao) => void;
  handleDeleteMaintenance: (m: Manutencao) => void;
  maintenancePrefill: MaintenancePrefill | null;
  setMaintenancePrefill: React.Dispatch<React.SetStateAction<MaintenancePrefill | null>>;
  showFineModal: boolean;
  setShowFineModal: React.Dispatch<React.SetStateAction<boolean>>;
  editingFineId: string | null;
  setEditingFineId: React.Dispatch<React.SetStateAction<string | null>>;
  startEditFine: (f: Multa) => void;
  handleDeleteFine: (f: Multa) => void;
  showFuelModal: boolean;
  setShowFuelModal: React.Dispatch<React.SetStateAction<boolean>>;
  editingFuelId: string | null;
  setEditingFuelId: React.Dispatch<React.SetStateAction<string | null>>;
  startEditFuel: (f: Abastecimento) => void;
  handleDeleteFuel: (f: Abastecimento) => void;
  syncOdometers: (
    vehIds: string[],
    nextFuelings: Abastecimento[],
    nextMaints: Manutencao[],
    label: string,
    nextTrips?: Viagem[],
    nextTires?: Pneu[]
  ) => string[];
  handleExportBackup: () => void;
  liveMode: boolean;
  isLoadingLiveData: boolean;
  hasLoadedLiveData: boolean;
  hasLoadedFullData: boolean;
  pendingMutationCount: number;
  liveError: string | null;
  refreshLiveData: () => Promise<void>;
  refreshShellData: (force?: boolean) => Promise<void>;
  ensureFullDataLoaded: (force?: boolean) => Promise<void>;
  invalidateCacheDomains: (domains: readonly CacheDomain[]) => void;
  runLiveMutation: (method: 'post'|'put'|'patch'|'delete', path: string, payload?: unknown, success?: string, idempotent?: boolean, retryKey?: string, options?: LiveMutationOptions) => Promise<boolean>;
  runLiveRequest: <T = unknown>(method: 'post'|'put'|'patch'|'delete', path: string, payload?: unknown, success?: string, idempotent?: boolean, retryKey?: string, options?: LiveMutationOptions) => Promise<T | null>;
}

const FrotaWiseContext = createContext<FrotaWiseContextValue | null>(null);

function useLocalState<T>(
  key: string,
  initial: T,
  normalize?: (val: unknown) => T
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [state, setState] = useState<T>(initial);
  const [hydrated, setHydrated] = useState(false);
  const isLive = getClientEnv().appMode === 'API' && key !== 'ecofrota_v3_theme';

  useEffect(() => {
    if (isLive) { setHydrated(true); return; }
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        setState(normalizeStoredValue(parsed, initial, normalize));
      }
    } catch {
      // ignore
    }
    setHydrated(true);
  }, [key, isLive]);

  useEffect(() => {
    if (hydrated && !isLive) {
      try {
        if (key === 'ecofrota_v3_theme') document.documentElement.dataset.theme = state === 'dark' ? 'dark' : 'light';
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        // ignore
      }
    }
  }, [key, state, hydrated, isLive]);

  return [state, setState];
}

export function FrotaWiseProvider({ children }: { children: React.ReactNode }) {
  const liveMode = getClientEnv().appMode === 'API';
  const { autenticado: isAuthenticated, usuario: authUser } = useAuth();
  const authScopeKey = authUser ? `${authUser.tenantId}:${authUser.id}` : '';
  const [isLoadingLiveData, setIsLoadingLiveData] = useState(liveMode);
  const [hasLoadedLiveData, setHasLoadedLiveData] = useState(!liveMode);
  const [hasLoadedFullData, setHasLoadedFullData] = useState(!liveMode);
  const [pendingMutationCount, setPendingMutationCount] = useState(0);
  const [liveError, setLiveError] = useState<string | null>(null);
  const liveMutationInFlight = useRef(new Set<string>());
  // Descarta respostas iniciadas antes de uma troca/encerramento de sessão.
  const liveRefreshGeneration = useRef(0);
  const fullDataLoadedRef = useRef(!liveMode);
  const fullDataStaleRef = useRef(false);
  const fullLoadInFlight = useRef<Promise<void> | null>(null);
  const [remotePreventiveList, setRemotePreventiveList] = useState<AlertaPreventivaItem[]>([]);
  const [remoteTireAlerts, setRemoteTireAlerts] = useState<AlertaRemold[]>([]);
  const [remoteCentrosCustoResumo, setRemoteCentrosCustoResumo] = useState<CentrosCustoConsolidado | null>(null);

  const normalizeCompanyConfig = (value: unknown): EmpresaConfig => {
    const config = value && typeof value === 'object' && !Array.isArray(value)
      ? value as Partial<EmpresaConfig>
      : {};
    return {
      ...INITIAL_COMPANY,
      ...config,
      regrasPneus: { ...INITIAL_COMPANY.regrasPneus, ...(config.regrasPneus || {}) },
      regrasModelos: Array.isArray(config.regrasModelos) ? config.regrasModelos : [],
      regrasManutencao: Array.isArray(config.regrasManutencao) ? config.regrasManutencao : [],
      centrosCusto: Array.isArray(config.centrosCusto)
        ? config.centrosCusto.map((centro) => ({
            ...centro,
            ativo: centro?.ativo !== false,
            regrasPneus: { ...INITIAL_COMPANY.regrasPneus, ...(centro?.regrasPneus || {}) },
            regrasModelos: Array.isArray(centro?.regrasModelos) ? centro.regrasModelos : [],
            regrasManutencao: Array.isArray(centro?.regrasManutencao) ? centro.regrasManutencao : [],
            kmAlertaPreventiva: centro?.kmAlertaPreventiva == null || !Number.isFinite(Number(centro.kmAlertaPreventiva))
              ? KM_AVISO_PREVENTIVA
              : Math.max(0, Number(centro.kmAlertaPreventiva)),
          }))
        : [],
    };
  };

  const [company, setCompany] = useLocalState<EmpresaConfig>(
    'ecofrota_v3_company',
    liveMode ? {...INITIAL_COMPANY, nomeEmpresa: 'Carregando empresa...', cnpj: ''} : INITIAL_COMPANY,
    normalizeCompanyConfig
  );
  const [theme, setTheme] = useLocalState<'light' | 'dark'>('ecofrota_v3_theme', 'light');
  const [vehicles, setVehicles] = useLocalState<Veiculo[]>('ecofrota_v3_vehicles', liveMode ? [] : INITIAL_VEHICLES);
  const [tires, setTires] = useLocalState<Pneu[]>('ecofrota_v3_tires', liveMode ? [] : INITIAL_TIRES);
  const [maintenances, setMaintenances] = useLocalState<Manutencao[]>(
    'ecofrota_v3_maintenances',
    liveMode ? [] : INITIAL_MAINTENANCES,
    (arr) =>
      Array.isArray(arr)
        ? arr.map((m) => ({ categoria: '', peca: '', km: null, ...m }))
        : INITIAL_MAINTENANCES
  );
  const [fines, setFines] = useLocalState<Multa[]>(
    'ecofrota_v3_fines',
    liveMode ? [] : INITIAL_FINES,
    // Multas antigas recebem o ID único (codigo) sem perder nenhum outro dado.
    (arr) => (Array.isArray(arr) ? normalizarMultas(arr) : INITIAL_FINES)
  );
  const [fuelings, setFuelings] = useLocalState<Abastecimento[]>(
    'ecofrota_v3_fuelings',
    [],
    (arr) =>
      Array.isArray(arr)
        ? arr.map((f) => ({ tipo: 'Diesel', fornecedor: '', viagemId: null, ...f }))
        : []
  );
  // Custos fixos: no modo API o estado vem exclusivamente do servidor.
  const [custosFixos, setCustosFixos] = useLocalState<CustoFixo[]>(
    STORAGE_KEYS.CUSTOS_FIXOS,
    [],
    (arr) => normalizarCustosFixos(arr)
  );
  // Viagens: no modo API são recuperadas do banco; DEMO mantém dados locais.
  const [trips, setTrips] = useLocalState<Viagem[]>(
    STORAGE_KEYS.TRIPS,
    INITIAL_TRIPS,
    (arr) => normalizarViagens(arr)
  );
  // Planos financeiros em API são persistidos no Postgres, sem fallback para localStorage.
  const [pagamentos, setPagamentos] = useLocalState<PagamentoPlano[]>(
    STORAGE_KEYS.PAGAMENTOS, [],
    (arr) => Array.isArray(arr) ? arr.map((p) => ({ forma: 'avista', parcelas: 1, vencimento: '', pagas: {}, ...p })) : []
  );
  const [contas, setContas] = useLocalState<ContaPagar[]>(
    STORAGE_KEYS.CONTAS, [],
    (arr) => Array.isArray(arr) ? arr.map((c) => ({ tipo: 'Outros', fornecedor: '', veiculoId: '', ...c })) : []
  );

  const applyFullBootstrap = (
    d: {
      company: EmpresaConfig; vehicles: Veiculo[]; tires: Pneu[];
      maintenances: Manutencao[]; fines: Multa[]; fuelings: Abastecimento[];
      preventiveList: AlertaPreventivaItem[]; tireAlerts: AlertaRemold[];
      centrosCustoResumo?: CentrosCustoConsolidado | null;
    },
    nextTrips: Viagem[],
    nextCosts: CustoFixo[],
    nextAccounts: ContaPagar[],
    nextPlans: PagamentoPlano[]
  ) => {
    setCompany(normalizeCompanyConfig(d.company)); setVehicles(d.vehicles); setTires(d.tires);
    setMaintenances(d.maintenances); setFines(d.fines); setFuelings(d.fuelings);
    setTrips(nextTrips); setCustosFixos(nextCosts);
    setContas(nextAccounts); setPagamentos(nextPlans);
    setRemotePreventiveList(d.preventiveList || []);
    setRemoteTireAlerts(d.tireAlerts || []);
    setRemoteCentrosCustoResumo(d.centrosCustoResumo ?? null);
    setSelectedChassisVehicleId(prev => d.vehicles.some(v => v.id === prev) ? prev : (d.vehicles[0]?.id || ''));
    fullDataLoadedRef.current = true;
    fullDataStaleRef.current = false;
    setHasLoadedFullData(true);
    setHasLoadedLiveData(true);
    setLiveError(null);
  };

  const refreshLiveData = async () => {
    if (!liveMode) return;
    if (fullLoadInFlight.current) return fullLoadInFlight.current;
    const generation = ++liveRefreshGeneration.current;
    setIsLoadingLiveData(true);
    const task = (async () => {
      try {
        // Todas as listas são consultadas antes da publicação do estado. Se uma
        // falhar, não exibimos dados locais/antigos fingindo que vieram da API.
        const [bootstrap, tripsResp, costsResp, accountsResp, plansResp] = await Promise.all([
          httpClient.get<{
            company: EmpresaConfig; vehicles: Veiculo[]; tires: Pneu[];
            maintenances: Manutencao[]; fines: Multa[]; fuelings: Abastecimento[];
            preventiveList: AlertaPreventivaItem[]; tireAlerts: AlertaRemold[];
            centrosCustoResumo?: CentrosCustoConsolidado | null;
          }>('/bootstrap', { timeout: 30000 }),
          readAllPages('/viagens', 500),
          readAllPages('/custos-fixos', 500),
          readAllPages('/financeiro/contas', 500),
          readAllPages('/financeiro/pagamentos', 1000),
        ]);
        const d = bootstrap.data;
        const nextTrips = mapTrips(tripsResp);
        const nextCosts = mapCosts(costsResp);
        const nextAccounts = mapAccounts(accountsResp);
        const nextPlans = mapPlans(plansResp);
        // Resposta de uma sessão anterior nunca pode sobrescrever dados da atual.
        if (generation !== liveRefreshGeneration.current) return;
        applyFullBootstrap(d, nextTrips, nextCosts, nextAccounts, nextPlans);
      } catch (error) {
        if (generation !== liveRefreshGeneration.current) return;
        setLiveError(friendlyError(error, 'Não foi possível carregar as informações. Tente novamente.'));
        throw error;
      } finally {
        fullLoadInFlight.current = null;
        if (generation === liveRefreshGeneration.current) setIsLoadingLiveData(false);
      }
    })();
    fullLoadInFlight.current = task;
    return task;
  };

  const refreshShellData = async (force = false) => {
    if (!liveMode) return;
    const generation = ++liveRefreshGeneration.current;
    try {
      const shell = await queryCache.fetch({
        resource: 'bootstrap:shell',
        domains: ['company', 'vehicles', 'alerts'],
        staleTimeMs: CACHE_TTL_MS.catalog,
        force,
        fetcher: (signal) => fetchBootstrapShell(signal),
      });
      if (generation !== liveRefreshGeneration.current) return;
      // Compatibilidade com fixtures/backends antigos que não expõem /bootstrap/shell:
      if (!shell || typeof shell !== 'object' || !('company' in shell) || !Array.isArray(shell.vehicles)) {
        await refreshLiveData();
        return;
      }
      setCompany(normalizeCompanyConfig(shell.company));
      setVehicles(shell.vehicles);
      setRemoteTireAlerts(Array.isArray(shell.tireAlerts) ? shell.tireAlerts : []);
      setSelectedChassisVehicleId((prev) =>
        shell.vehicles.some((v) => v.id === prev) ? prev : (shell.vehicles[0]?.id || '')
      );
      setHasLoadedLiveData(true);
      setLiveError(null);
      setIsLoadingLiveData(false);
    } catch (error) {
      if (generation !== liveRefreshGeneration.current) return;
      const isCanceled =
        error instanceof StaleSessionError ||
        (error as { name?: string; code?: string })?.name === 'AbortError' ||
        (error as { name?: string; code?: string })?.name === 'CanceledError' ||
        (error as { code?: string })?.code === 'ERR_CANCELED';
      if (isCanceled) {
        setIsLoadingLiveData(false);
        return;
      }
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 405) {
        await refreshLiveData();
        return;
      }
      setLiveError(friendlyError(error, 'Não foi possível carregar as informações. Tente novamente.'));
      setIsLoadingLiveData(false);
    }
  };

  const ensureFullDataLoaded = async (force = false) => {
    if (!liveMode) return;
    if (!force && fullDataLoadedRef.current && !fullDataStaleRef.current) return;
    await refreshLiveData();
  };

  const invalidateCacheDomains = (domains: readonly CacheDomain[]) => {
    queryCache.invalidateDomains(domains);
    fullDataStaleRef.current = true;
  };

  const refreshSelectiveAfterMutation = async (domains: readonly CacheDomain[]) => {
    const set = new Set<CacheDomain>(domains);
    queryCache.invalidateDomains(domains);
    fullDataStaleRef.current = true;

    const needsShell = set.has('vehicles') || set.has('company') || set.has('alerts') || set.has('tires');
    if (needsShell) {
      await refreshShellData(true);
    }

    // Atualiza seletivamente slices já carregados (ex.: Dashboard/Financeiro/Modais) sem disparar 5 requests redundantes.
    if (!fullDataLoadedRef.current) return;
    const generation = liveRefreshGeneration.current;
    const tasks: Promise<void>[] = [];
    if (set.has('trips')) {
      tasks.push(
        readAllPages('/viagens', 500).then((rows) => {
          if (generation === liveRefreshGeneration.current) setTrips(mapTrips(rows));
        })
      );
    }
    if (set.has('fixedCosts')) {
      tasks.push(
        readAllPages('/custos-fixos', 500).then((rows) => {
          if (generation === liveRefreshGeneration.current) setCustosFixos(mapCosts(rows));
        })
      );
    }
    if (set.has('finance')) {
      tasks.push(
        readAllPages('/financeiro/contas', 500).then((rows) => {
          if (generation === liveRefreshGeneration.current) setContas(mapAccounts(rows));
        }),
        readAllPages('/financeiro/pagamentos', 1000).then((rows) => {
          if (generation === liveRefreshGeneration.current) setPagamentos(mapPlans(rows));
        })
      );
    }
    if (set.has('tires')) {
      tasks.push(
        httpClient.get<Pneu[]>('/pneus', { timeout: 25000 }).then((r) => {
          if (generation === liveRefreshGeneration.current && Array.isArray(r.data)) setTires(r.data);
        })
      );
    }
    if (set.has('fuelings')) {
      tasks.push(
        httpClient.get<Abastecimento[]>('/abastecimentos', { timeout: 25000 }).then((r) => {
          if (generation === liveRefreshGeneration.current && Array.isArray(r.data)) setFuelings(r.data);
        })
      );
    }
    if (set.has('maintenances')) {
      tasks.push(
        httpClient.get<Manutencao[]>('/manutencoes', { timeout: 25000 }).then((r) => {
          if (generation === liveRefreshGeneration.current && Array.isArray(r.data)) setMaintenances(r.data);
        })
      );
    }
    if (set.has('fines')) {
      tasks.push(
        httpClient.get<Multa[]>('/multas', { timeout: 25000 }).then((r) => {
          if (generation === liveRefreshGeneration.current && Array.isArray(r.data)) setFines(r.data);
        })
      );
    }
    if (tasks.length) {
      await Promise.all(tasks);
      if (generation === liveRefreshGeneration.current) {
        fullDataStaleRef.current = false;
      }
    }
  };

  useEffect(() => {
    if (!liveMode) return;
    // Carregamento progressivo: inicia com shell leve (empresa, veículos e alertas) sem bloquear abas paginadas.
    const reload = () => {
      setIsLoadingLiveData(true);
      void refreshShellData(true).catch(() => {});
    };
    const clear = () => {
      liveRefreshGeneration.current += 1;
      fullDataLoadedRef.current = false;
      fullDataStaleRef.current = false;
      fullLoadInFlight.current = null;
      queryCache.clearAll();
      setCompany({ ...INITIAL_COMPANY, nomeEmpresa: 'Sem sessão', cnpj: '' });
      setVehicles([]); setTires([]); setMaintenances([]); setFuelings([]);
      setFines([]); setTrips([]); setCustosFixos([]); setPagamentos([]); setContas([]);
      setRemotePreventiveList([]); setRemoteTireAlerts([]); setRemoteCentrosCustoResumo(null); setLiveError(null);
      setHasLoadedLiveData(false);
      setHasLoadedFullData(false);
    };
    const onDashboardRevoked = () => {
      queryCache.invalidateDomains(['dashboard']);
      setRemoteCentrosCustoResumo(null);
    };
    const sessionChanged = () => { clear(); reload(); };
    window.addEventListener('frotawise:session-changed', sessionChanged);
    window.addEventListener('frotawise:session-ended', clear);
    window.addEventListener('frotawise:dashboard-revoked', onDashboardRevoked);
    if (isAuthenticated && authScopeKey) {
      reload();
    }
    return () => {
      window.removeEventListener('frotawise:session-changed', sessionChanged);
      window.removeEventListener('frotawise:session-ended', clear);
      window.removeEventListener('frotawise:dashboard-revoked', onDashboardRevoked);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode, isAuthenticated, authScopeKey]);

  const runLiveRequest = async <T = unknown>(
    method: 'post'|'put'|'patch'|'delete',
    path: string,
    payload?: unknown,
    success?: string,
    idempotent = false,
    retryKey?: string,
    options?: LiveMutationOptions
  ): Promise<T | null> => {
    // Bloqueia duplo clique concorrente na mesma operação.
    const flightId = `${method}:${path}`;
    if (liveMutationInFlight.current.has(flightId)) return null;
    liveMutationInFlight.current.add(flightId);
    setPendingMutationCount(count => count + 1);
    try {
      const headers = idempotent ? {'Idempotency-Key': retryKey || crypto.randomUUID()} : undefined;
      const resp = await httpClient.request<T>({method, url: path, data: payload, headers, timeout: 30000});
      try {
        const affected = domainsForMutation(method, path);
        if (affected.length === ALL_CACHE_DOMAINS.length) {
          queryCache.invalidateDomains(affected);
          await refreshLiveData();
        } else {
          await refreshSelectiveAfterMutation(affected);
        }
      } catch {
        // O write já foi confirmado: nunca sugerir repetir cegamente uma operação financeira.
        showToast('Operação salva, mas a atualização dos dados falhou. Recarregue para conferir.', 'error');
        return (resp.data ?? ({} as T));
      }
      if (success) showToast(success);
      return (resp.data ?? ({} as T));
    } catch (e: unknown) {
      const apiError = normalizeApiError(e);
      options?.onError?.(apiError);
      if (!options?.suppressToast) {
        showToast(friendlyError(apiError), 'error');
      }
      return null;
    } finally {
      liveMutationInFlight.current.delete(flightId);
      setPendingMutationCount(count => Math.max(0, count - 1));
    }
  };

  const runLiveMutation = async (method: 'post'|'put'|'patch'|'delete', path: string, payload?: unknown, success?: string, idempotent=false, retryKey?: string, options?: LiveMutationOptions): Promise<boolean> => {
    const res = await runLiveRequest(method, path, payload, success, idempotent, retryKey, options);
    return res !== null;
  };

  const [toast, setToast] = useState<{ message: string; type: ToastTone; k: number } | null>(
    null
  );
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastKey = useRef<number | null>(null);
  const lastToast = useRef<{ message: string; type: ToastTone; timestamp: number } | null>(null);

  const dismissToast = (key?: number) => {
    if (key !== undefined && toastKey.current !== key) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastKey.current = null;
    setToast(null);
  };

  const showToast = (message: string, type: ToastTone = 'success') => {
    const now = Date.now();
    if (lastToast.current?.message === message && lastToast.current.type === type && now - lastToast.current.timestamp < 1000) return;
    lastToast.current = { message, type, timestamp: now };
    if (toastTimer.current) clearTimeout(toastTimer.current);
    const k = now;
    toastKey.current = k;
    setToast({ message, type, k });
    toastTimer.current = setTimeout(() => { if (toastKey.current === k) { toastKey.current = null; setToast(null); } }, type === 'error' ? 7500 : 4800);
  };

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const [selectedChassisVehicleId, setSelectedChassisVehicleId] = useState<string>('v1');
  const [selectedTireForActionId, setSelectedTireForActionId] = useState<string | null>(null);
  const [draggedTireId, setDraggedTireId] = useState<string | null>(null);
  const [tireActionModal, setTireActionModal] = useState<TireActionModalState | null>(null);
  const [historyModalTire, setHistoryModalTire] = useState<Pneu | null>(null);
  const [detailVehicleId, setDetailVehicleId] = useState<string | null>(null);

  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showTireModal, setShowTireModal] = useState(false);
  const [editingTireId, setEditingTireId] = useState<string | null>(null);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [editingMaintId, setEditingMaintId] = useState<string | null>(null);
  const [maintenancePrefill, setMaintenancePrefill] = useState<MaintenancePrefill | null>(null);
  const [showFineModal, setShowFineModal] = useState(false);
  const [editingFineId, setEditingFineId] = useState<string | null>(null);
  const [showFuelModal, setShowFuelModal] = useState(false);
  const [editingFuelId, setEditingFuelId] = useState<string | null>(null);

  const locallyComputedTireAlerts = useMemo<AlertaRemold[]>(() => {
    const alerts: AlertaRemold[] = [];
    if (!company || !company.regrasPneus || !Array.isArray(tires)) {
      return alerts;
    }
    tires.forEach((t) => {
      const veh = (vehicles ?? []).find((v) => v.id === t.veiculoAtualId);
      const lim = getTireLimits(t, company, veh?.centroCustoId);
      const r = lim.regras || company.regrasPneus;
      const localLabel = veh
        ? `${veh.placa} (${t.posicaoAtual || 'Montado'})`
        : t.localEstoque || 'Almoxarifado';
      if (t.classificacao === 'Sucatear' || t.kmTotal >= lim.kmSucatear) {
        alerts.push({
          tire: t,
          tipo: 'Sucatear',
          localLabel,
          instrucao: r.msgSucatear,
          motivo:
            t.classificacao === 'Sucatear'
              ? 'Classificado para Sucateamento'
              : `Atingiu ${formatNumber(t.kmTotal)} km (Limite${
                  lim.rule ? ' do modelo' : ''
                }: ${formatNumber(lim.kmSucatear)} km)`,
        });
      } else if (t.classificacao === 'Recapar' || t.kmTotal >= lim.kmRecapar) {
        alerts.push({
          tire: t,
          tipo: 'Recapar',
          localLabel,
          instrucao: r.msgRecapar,
          motivo:
            t.classificacao === 'Recapar'
              ? 'Marcado para envio à Recapagem'
              : `Atingiu ${formatNumber(t.kmTotal)} km (Meta${
                  lim.etapa && lim.rule ? ` da ${lim.etapa}ª recapagem` : ''
                }: ${formatNumber(lim.kmRecapar)} km)`,
        });
      } else if (t.classificacao === 'Estocar' && t.veiculoAtualId) {
        alerts.push({
          tire: t,
          tipo: 'Estocar',
          localLabel,
          instrucao: r.msgEstocar,
          motivo: 'Classificado para retirada e estocagem no almoxarifado',
        });
      } else if (lim.kmAlerta > 0) {
        const kmAtual = Number(t.kmTotal) || 0;
        const proximoAlvo = Number.isFinite(lim.kmRecapar) && kmAtual < lim.kmRecapar
          ? lim.kmRecapar
          : lim.kmSucatear;
        const distancia = proximoAlvo - kmAtual;
        if (Number.isFinite(proximoAlvo) && distancia > 0 && distancia <= lim.kmAlerta) {
          alerts.push({
            tire: t,
            tipo: 'Atencao',
            localLabel,
            instrucao: `Antecedência de alerta configurada: ${formatNumber(lim.kmAlerta)} km.`,
            motivo: `Faltam ${formatNumber(distancia)} km para ${proximoAlvo === lim.kmRecapar ? 'a próxima recapagem' : 'o limite de sucateamento'} (${formatNumber(proximoAlvo)} km).`,
          });
        }
      }
    });
    return alerts;
  }, [tires, vehicles, company]);

  const totalMaintenanceCost = useMemo(
  () => (maintenances ?? []).reduce((a, m) => a + (Number(m.valor) || 0), 0),    [maintenances]
  );

  const totalFinesCost = useMemo(
  () => (fines ?? []).reduce((a, f) => a + (Number(f.valor) || 0), 0),    [fines]
  );

  const totalStockTires = useMemo(
  () => (tires ?? []).filter((t) => !t.veiculoAtualId && t.classificacao !== 'Sucatear'),    [tires]
  );

  const expensesByVehicleData = useMemo(
    () =>
      (Array.isArray(vehicles) ? vehicles : []).map((v) => ({
        placa: v.placa,
        Manutencao: maintenances
          .filter((m) => m.veiculoId === v.id)
          .reduce((s, m) => s + Number(m.valor || 0), 0),
        Multas: fines
          .filter((f) => f.veiculoId === v.id)
          .reduce((s, f) => s + Number(f.valor || 0), 0),
      })),
    [vehicles, maintenances, fines]
  );

  const fuelMedias = useMemo(() => computeFuelMediaDetails(fuelings), [fuelings]);
  const fuelKmDiffs = useMemo(() => computeFuelKmDiffs(fuelings), [fuelings]);

  const fuelRows = useMemo(
    () =>
      [...(Array.isArray(fuelings) ? fuelings : [])].sort((a, b) =>
        a.data < b.data ? 1 : a.data > b.data ? -1 : Number(b.km) - Number(a.km)
      ),
    [fuelings]
  );

  const fuelStats = useMemo(() => {
    const porVeiculo = (Array.isArray(vehicles) ? vehicles : [])
      .map((v) => {
        const comMedia = fuelings
          .filter((f) => f.veiculoId === v.id && f.tipo !== 'Arla' && fuelMedias[f.id])
          .sort(cmpFuel);
        const dist = comMedia.reduce((a, f) => a + fuelMedias[f.id].dist, 0);
        const litros = comMedia.reduce((a, f) => a + fuelMedias[f.id].litros, 0);
        return {
          v,
          media: litros > 0 ? dist / litros : null,
          ultima: comMedia.length ? fuelMedias[comMedia[comMedia.length - 1].id].media : null,
          dist,
          litros,
          qtd: comMedia.length,
        };
      })
      .filter((x): x is typeof x & { media: number } => x.media !== null);

    const dist = porVeiculo.reduce((a, x) => a + x.dist, 0);
    const litros = porVeiculo.reduce((a, x) => a + x.litros, 0);
    return {
      porVeiculo,
      frota: litros > 0 ? dist / litros : null,
      litrosTotal: fuelings.reduce((a, f) => a + (Number(f.litros) || 0), 0),
      gastoTotal: fuelings.reduce((a, f) => a + (Number(f.valorTotal) || 0), 0),
    };
  }, [fuelings, fuelMedias, vehicles]);

  const maintByCategory = useMemo(() => {
    const base: { categoria: string; valor: number; qtd: number }[] = CATEGORIAS_MANUTENCAO.map((k) => ({ categoria: k, valor: 0, qtd: 0 }));
    const extras = new Map<string, { categoria: string; valor: number; qtd: number }>();
    let sem: { categoria: string; valor: number; qtd: number } | null = null;
    maintenances.forEach((m) => {
      const formatted = formatMaintenanceCategory(m.categoria);
      let alvo = formatted ? base.find((b) => sameMaintenanceCategory(b.categoria, formatted)) : undefined;
      if (!alvo && formatted) {
        alvo = extras.get(formatted);
        if (!alvo) {
          alvo = { categoria: formatted, valor: 0, qtd: 0 };
          extras.set(formatted, alvo);
        }
      }
      if (!alvo) {
        sem = sem || { categoria: 'Sem categoria', valor: 0, qtd: 0 };
        alvo = sem;
      }
      if (alvo) {
        alvo.valor += Number(m.valor) || 0;
        alvo.qtd += 1;
      }
    });
    return [...base, ...extras.values(), ...(sem ? [sem] : [])];
  }, [maintenances]);

  const locallyComputedPreventiveList = useMemo<AlertaPreventivaItem[]>(() => {
    const out: AlertaPreventivaItem[] = [];
    const kmAtualLancado = (v: Veiculo): KmAtualLancado => {
      const regs = [
        ...fuelings
          .filter((f) => f.veiculoId === v.id && Number.isFinite(Number(f.km)))
          .map((f) => ({ km: Number(f.km), data: f.data, origem: 'Abastecimento' as const })),
        ...maintenances
          .filter(
            (m) =>
              m.veiculoId === v.id &&
              m.km !== null &&
              m.km !== undefined &&
              Number.isFinite(Number(m.km))
          )
          .map((m) => ({ km: Number(m.km), data: m.data, origem: 'Manutenção' as const })),
        ...trips
          .filter((t) => t.veiculoId === v.id && t.kmFinal !== null && Number.isFinite(Number(t.kmFinal)))
          .map((t) => ({ km: Number(t.kmFinal), data: t.data, origem: 'Viagem' as const })),
      ];
      const ult = regs.reduce<KmAtualLancado | null>(
        (a, x) => (!a || (x.data || '') > (a.data || '') || (x.data === a.data && x.km > a.km) ? x : a),
        null
      );
      return ult || { km: Number(v.kmAtual) || 0, data: null, origem: 'Cadastro do veículo' as const };
    };

    (Array.isArray(vehicles) ? vehicles : []).forEach((v) => {
      const centro = (company?.centrosCusto || []).find((item) => item.id === v.centroCustoId && item.ativo);
      const globalRules = company?.regrasManutencao || [];
      const ccRules = centro?.regrasManutencao || [];
      const mergedRules = new Map<string, (typeof globalRules)[number]>();
      for (const r of globalRules) {
        if (r.modelo && !normTxt(v.modelo).includes(normTxt(r.modelo))) continue;
        mergedRules.set(`${normTxt(formatMaintenanceCategory(r.categoria))}::${normTxt(r.peca)}`, r);
      }
      for (const r of ccRules) {
        if (r.modelo && !normTxt(v.modelo).includes(normTxt(r.modelo))) continue;
        mergedRules.set(`${normTxt(formatMaintenanceCategory(r.categoria))}::${normTxt(r.peca)}`, r);
      }
      const regrasPreventivas = [...mergedRules.values()];
      const valorAlerta = Number(centro?.kmAlertaPreventiva);
      const limiteAlerta = centro && Number.isFinite(valorAlerta)
        ? Math.max(0, valorAlerta)
        : KM_AVISO_PREVENTIVA;
      regrasPreventivas.forEach((r) => {
        const alvoPeca = normTxt(r.peca);
        const feitos = maintenances.filter((m) => {
          if (
            m.veiculoId !== v.id ||
            m.tipo !== 'Preventiva' ||
            m.km === null ||
            m.km === undefined ||
            !Number.isFinite(Number(m.km)) ||
            !sameMaintenanceCategory(m.categoria, r.categoria)
          ) return false;
          if (!alvoPeca) return true;
          const peca = normTxt(m.peca);
          const descricao = normTxt(m.descricao);
          return peca === alvoPeca || peca.includes(alvoPeca) || descricao.includes(alvoPeca);
        });
        const ultimo = feitos.reduce<Manutencao | null>(
          (a, m) => (!a || Number(m.km) > Number(a.km) ? m : a),
          null
        );
        const atual = kmAtualLancado(v);
        if (!ultimo) {
          out.push({ v, r, ultimo: null, proximo: null, restante: null, atual, status: 'sem' });
          return;
        }
        const proximo = Number(ultimo.km) + Number(r.km);
        const restante = proximo - atual.km;
        out.push({
          v,
          r,
          ultimo,
          proximo,
          restante,
          atual,
          status:
            restante <= 0 ? 'vencida' : restante <= limiteAlerta ? 'proxima' : 'ok',
        });
      })
    });
    return out;
  }, [vehicles, maintenances, fuelings, trips, company.regrasManutencao, company.centrosCusto]);

  const tireAlerts = liveMode ? remoteTireAlerts : locallyComputedTireAlerts;
  const preventiveList = liveMode ? remotePreventiveList : locallyComputedPreventiveList;
  const preventiveAlerts = useMemo(
    () =>
      preventiveList
        .filter((x) => x.status === 'vencida' || x.status === 'proxima')
        .sort((a, b) => (a.restante || 0) - (b.restante || 0)),
    [preventiveList]
  );

  // Dados antigos: o 2º eixo do Bitruck (4 eixos) passou a ser simples. Ajusta as posições uma vez.
  useEffect(() => {
    if (liveMode) return;
    const r = migrarPosicoesLegadasBitruck(vehicles, tires);
    if (r.tires === tires) return;
    setTires(r.tires);
    showToast(
      `Chassi do Bitruck corrigido: ${r.remapeados.length} pneu(s) reposicionado(s)` +
        (r.estocados.length ? `, ${r.estocados.length} pneu(s) internos do 2º eixo voltaram ao estoque.` : '.')
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicles, tires, liveMode]);

  const syncOdometers = (
    vehIds: string[],
    nextFuelings: Abastecimento[],
    nextMaints: Manutencao[],
    label: string,
    nextTrips: Viagem[] = trips,
    nextTires: Pneu[] = tires
  ) => {
    let vs = vehicles;
    let ts = tires;
    const mudancas: string[] = [];
    Array.from(new Set(vehIds)).forEach((id) => {
      const v = vs.find((x) => x.id === id);
      if (!v) return;
      const antes = Number(v.kmAtual) || 0;
      const novo = odometerFrom(v, vehicleLaunchKms(id, nextFuelings, nextMaints, nextTrips, nextTires));
      if (novo === antes) return;
      const r = applyOdometer(
        vs,
        ts,
        id,
        novo,
        `Sincronizado com o hodômetro (${label})`,
        today()
      );
      vs = r.vehs;
      ts = r.tirs;
      mudancas.push(`${v.placa}: ${formatNumber(antes)} → ${formatNumber(novo)} km`);
    });
    if (mudancas.length) {
      // Só o hodômetro do veículo muda; o KM de cada pneu vem das suas movimentações.
      setVehicles(vs);
      if (ts !== tires) setTires(ts);
    }
    return mudancas;
  };

  const sufixoKm = (mud: string[]) =>
    mud.length ? ` Hodômetro ajustado (${mud.join('; ')}).` : '';

  const startEditFuel = (f: Abastecimento) => {
    setFuelings((prev) => (prev.some((x) => x.id === f.id) ? prev : [f, ...prev]));
    setEditingFuelId(f.id);
    setShowFuelModal(true);
  };

  const handleDeleteFuel = (f: Abastecimento) => {
    setPendingConfirmation({
      title: 'Excluir abastecimento?',
      description: `${f.data} · ${formatDec(f.litros)} L · ${formatCurrency(f.valorTotal)}. O hodômetro será recalculado e a despesa vinculada à viagem, se houver, será removida.`,
      confirmLabel: 'Excluir abastecimento',
      action: () => {
        if (liveMode) return runLiveMutation('delete', `/abastecimentos/${f.id}`, undefined, 'Abastecimento excluído.');
        const next = fuelings.filter(x => x.id !== f.id);
        setFuelings(next);
        // Despesas manuais da viagem são preservadas.
        const nextTrips = sincronizarDespesaAbastecimento(trips, null, f.id);
        setTrips(nextTrips);
        const mud = syncOdometers([f.veiculoId], next, maintenances, 'exclusão de abastecimento', nextTrips);
        showToast('Abastecimento excluído.' + sufixoKm(mud));
      },
    });
  };

  const startEditMaint = (m: Manutencao) => {
    setMaintenances((prev) => (prev.some((x) => x.id === m.id) ? prev : [m, ...prev]));
    setEditingMaintId(m.id);
    setShowMaintenanceModal(true);
  };

  const handleDeleteMaintenance = (m: Manutencao) => {
    setPendingConfirmation({
      title: `Excluir manutenção ${m.osNumero}?`,
      description: `${m.descricao}. Os registros financeiros vinculados poderão ser afetados e o hodômetro será recalculado.`,
      confirmLabel: 'Excluir manutenção',
      action: () => {
        if (liveMode) return runLiveMutation('delete', `/manutencoes/${m.id}`, undefined, 'Manutenção excluída.');
        const next = maintenances.filter(x => x.id !== m.id);
        setMaintenances(next);
        setPagamentos(p => p.filter(x => !(x.origem === 'manutencao' && x.origemId === m.id)));
        const mud = syncOdometers([m.veiculoId], fuelings, next, 'exclusão de manutenção');
        showToast('Manutenção excluída.' + sufixoKm(mud));
      },
    });
  };

  const startEditFine = (f: Multa) => {
    setFines((prev) => (prev.some((x) => x.id === f.id) ? prev : [f, ...prev]));
    setEditingFineId(f.id);
    setShowFineModal(true);
  };

  const handleDeleteFine = (f: Multa) => {
    setPendingConfirmation({
      title: `Excluir multa ${f.ait}?`,
      description: `Valor: ${formatCurrency(f.valor)}. Multas com NIC vinculada não podem ser removidas antes de resolver o vínculo.`,
      confirmLabel: 'Excluir multa',
      action: () => {
        if (liveMode) return runLiveMutation('delete', `/multas/${f.id}`, undefined, 'Multa excluída.');
        const nicsVinculadas = fines.filter(x => x.tipoLancamento === 'NIC' && x.multaOrigemId === f.id);
        if (nicsVinculadas.length) {
          showToast(`A multa ${f.codigo || f.ait} possui ${nicsVinculadas.length} NIC vinculada(s). Exclua a(s) NIC antes de excluir a multa original.`, 'error');
          return;
        }
        setFines(p => p.filter(x => x.id !== f.id));
        setPagamentos(p => p.filter(x => !(x.origem === 'multa' && x.origemId === f.id)));
        showToast('Multa excluída.');
      },
    });
  };

  const startEditTire = (t: Pneu) => {
    setTires((prev) => (prev.some((x) => x.id === t.id) ? prev : [t, ...prev]));
    setEditingTireId(t.id);
    setShowTireModal(true);
  };

  const handleDeleteTire = (t: Pneu) => {
    setPendingConfirmation({
      title: `Excluir pneu #${t.fogo}?`,
      description: `${t.marca} · ${t.medida}. O histórico de movimentações também será removido, se a exclusão for permitida.`,
      confirmLabel: 'Excluir pneu',
      action: () => {
        if (liveMode) return runLiveMutation('delete', `/pneus/${t.id}`, undefined, 'Pneu excluído.');
        setTires(p => p.filter(x => x.id !== t.id));
        if (selectedTireForActionId === t.id) setSelectedTireForActionId(null);
        showToast(`Pneu Fogo #${t.fogo} excluído.`);
      },
    });
  };

  const openTireOperationModal = (
    tire: Pneu,
    targetAction: TipoOperacaoPneu,
    targetVehicleId = '',
    targetSlotCode = ''
  ) => {
    setTireActionModal({ tire, targetAction, targetVehicleId, targetSlotCode });
  };

  const handleCompleteRecap = (tire: Pneu) => {
    if (liveMode) return runLiveMutation('post', `/pneus/${tire.id}/concluir-recapagem`, undefined, 'Recapagem concluída.', true);
    setTires((prev) =>
      prev.map((t) =>
        t.id === tire.id
          ? {
              ...t,
              recapagens: Math.max(
                Number(t.recapagens) || 0,
                Math.max(0, ...(t.reformas || []).map((r) => Number(r.ciclo) || 0))
              ),
              sulcoMm: 14.0,
              classificacao: 'Estocar',
              veiculoAtualId: '',
              posicaoAtual: '',
              localEstoque: 'Prateleira Recapados',
            }
          : t
      )
    );
    showToast(`Pneu #${tire.fogo} retornou da recapagem para o estoque!`);
  };

  const handleExportBackup = () => {
    if (liveMode) {
      return httpClient.get('/onboarding/exportar-backup').then(({data}) => {
        const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url;
        a.download = `FrotaWise_Export_${today()}.json`; a.click(); URL.revokeObjectURL(url);
        showToast('Exportação realizada! Guarde uma cópia em local seguro.');
      }).catch(() => showToast('Não foi possível exportar. Verifique sua permissão ou tente novamente mais tarde.', 'error'));
    }
    const payload = {
      sistema: 'FrotaWise Enterprise Offline',
      versao: '3.9.0',
      schema: 1,
      dataExportacao: new Date().toISOString(),
      company,
      vehicles,
      tires,
      maintenances,
      fines,
      fuelings,
      trips,
      custosFixos,
      pagamentos,
      contas,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FrotaWise_Backup_${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Arquivo de backup baixado. Guarde uma cópia em local seguro.');
  };

  return (
    <FrotaWiseContext.Provider
      value={{
        company,
        setCompany,
        theme,
        setTheme,
        vehicles,
        setVehicles,
        tires,
        setTires,
        maintenances,
        setMaintenances,
        fines,
        setFines,
        fuelings,
        setFuelings,
        trips,
        setTrips,
        custosFixos,
        setCustosFixos,
        pagamentos,
        setPagamentos,
        contas,
        setContas,
        toast,
        showToast,
        dismissToast,
        pendingConfirmation,
        setPendingConfirmation,
        tireAlerts,
        totalMaintenanceCost,
        totalFinesCost,
        totalStockTires,
        expensesByVehicleData,
        fuelMedias,
        fuelKmDiffs,
        fuelRows,
        fuelStats,
        maintByCategory,
        preventiveList,
        preventiveAlerts,
        centrosCustoResumo: liveMode ? remoteCentrosCustoResumo : null,
        selectedChassisVehicleId,
        setSelectedChassisVehicleId,
        selectedTireForActionId,
        setSelectedTireForActionId,
        draggedTireId,
        setDraggedTireId,
        tireActionModal,
        setTireActionModal,
        openTireOperationModal,
        handleCompleteRecap,
        historyModalTire,
        setHistoryModalTire,
        detailVehicleId,
        setDetailVehicleId,
        showVehicleModal,
        setShowVehicleModal,
        showTireModal,
        setShowTireModal,
        editingTireId,
        setEditingTireId,
        startEditTire,
        handleDeleteTire,
        showMaintenanceModal,
        setShowMaintenanceModal,
        editingMaintId,
        setEditingMaintId,
        startEditMaint,
        handleDeleteMaintenance,
        maintenancePrefill,
        setMaintenancePrefill,
        showFineModal,
        setShowFineModal,
        editingFineId,
        setEditingFineId,
        startEditFine,
        handleDeleteFine,
        showFuelModal,
        setShowFuelModal,
        editingFuelId,
        setEditingFuelId,
        startEditFuel,
        handleDeleteFuel,
        syncOdometers,
        handleExportBackup,
        liveMode, isLoadingLiveData, hasLoadedLiveData, hasLoadedFullData, pendingMutationCount, liveError,
        refreshLiveData, refreshShellData, ensureFullDataLoaded, invalidateCacheDomains, runLiveMutation, runLiveRequest,
      }}
    >
      {children}
    </FrotaWiseContext.Provider>
  );
}

export function useEstoquePneus() {
  const ctx = useContext(FrotaWiseContext);
  if (!ctx) {
    throw new Error('useEstoquePneus deve ser usado dentro de FrotaWiseProvider');
  }
  return ctx;
}

/** Alias legado mantido para evitar quebra de imports entre versões do frontend. */
export const useFrotaWiseStore = useEstoquePneus;
