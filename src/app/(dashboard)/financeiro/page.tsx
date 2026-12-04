'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { httpClient } from '@/lib/http/client';
import { accountPayload, api39Error, createAccount, planPayload, savePlan } from '@/services/operacional39Service';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Disc,
  DollarSign,
  Eye,
  Fuel,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Undo2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import { useRouter, useSearchParams } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatCurrency, formatDec, formatNumber } from '@/services/api';
import {
  addMonthsISO,
  buildPayables,
  daysBetween,
  formatDateBR,
  formatDateShort,
  localToday,
  splitInstallments,
  TIPOS_FINANCEIRO,
} from '@/services/financeiroLocal';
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
  SectionHead,
} from '@/components/ui';
import { useFormValidation } from '@/hooks/useFormValidation';
import {
  validateDecimal,
  validateOptionalMaxLength,
  validatePaymentPlanFields,
  validateRequiredText,
} from '@/lib/validation';
import type { ContaPagar, PagamentoPlano, TipoFinanceiro } from '@/types/frotawise';
import { totalItensViagem, totalDespesasViagem } from '@/services/viagensService';
import { RowActionsMenu } from '@/components/ui/RowActionsMenu';
import { useQueryPrefetch } from '@/hooks/useQueryPrefetch';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { CACHE_TTL_MS } from '@/lib/queryCache';
import {
  fetchFinanceiroLancamentos,
  fetchFinanceiroViagens,
  type FinanceiroResumoCategoria,
  type FinanceiroViagemItem,
  type LancamentoFinanceiroItem,
} from '@/services/paginatedApi';

type FinSituacao = 'a_vencer' | 'vencidos' | 'pagos' | 'todos';

const TONE: Record<TipoFinanceiro, 'teal' | 'blue' | 'red' | 'amber' | 'gray'> = {
  Abastecimento: 'teal',
  Manutenção: 'blue',
  Multa: 'red',
  Pneus: 'amber',
  'Custo Fixo': 'blue',
  Outros: 'gray',
};

const ICON: Record<TipoFinanceiro, React.ElementType> = {
  Abastecimento: Fuel,
  Manutenção: Wrench,
  Multa: AlertTriangle,
  Pneus: Disc,
  'Custo Fixo': Calendar,
  Outros: DollarSign,
};

const EMPTY_CONTA = () => ({
  tipo: 'Outros' as TipoFinanceiro,
  veiculoId: '',
  descricao: '',
  fornecedor: '',
  valor: '',
  forma: 'avista' as 'avista' | 'parcelado',
  meioPagamento: 'Boleto',
  parcelas: '2',
  vencimento: localToday(),
});

const monthLabel = (ym: string) => {
  const [year, month] = ym.split('-').map(Number);
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(year, month - 1, 1));
  return `${monthName.charAt(0).toUpperCase()}${monthName.slice(1)} / ${year}`;
};

type FinRow = LancamentoFinanceiroItem;

interface DeletingContaSummary {
  id: string;
  descricao: string;
  valor: number;
}

export default function FinanceiroPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    vehicles,
    trips,
    tires,
    maintenances,
    fines,
    setFines,
    fuelings,
    pagamentos,
    setPagamentos,
    contas,
    setContas,
    custosFixos,
    showToast,
    liveMode,
    runLiveMutation,
    invalidateCacheDomains,
  } = useEstoquePneus();

  const { capabilities } = useAuth();
  const canWriteFinance = !liveMode || capabilities.canManageFinance;

  // Filtros e paginação do Nível 2 (Operação)
  const [periodo, setPeriodo] = useState('todos');
  const [situacao, setSituacao] = useState<FinSituacao>('a_vencer');
  const [categoriaFiltro, setCategoriaFiltro] = useState('todos');
  const [busca, setBusca] = useState('');
  const debouncedBusca = useDebouncedValue(busca, 250);
  const [proximosDias, setProximosDias] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Paginação do Nível 3 (Resultado por viagem)
  const [tripsPage, setTripsPage] = useState(1);
  const [tripsPageSize, setTripsPageSize] = useState(15);

  // Modais e estados operacionais
  const [payEdit, setPayEdit] = useState<
    Pick<FinRow, 'origem' | 'origemId' | 'tipo' | 'descricao' | 'total' | 'pagas'> | null
  >(null);
  const [payForm, setPayForm] = useState({
    forma: 'avista' as 'avista' | 'parcelado',
    meioPagamento: 'Boleto',
    parcelas: '2',
    vencimento: '',
  });
  const [contaAberta, setContaAberta] = useState(false);
  const [editingContaId, setEditingContaId] = useState<string | null>(null);
  const [contaForm, setContaForm] = useState(EMPTY_CONTA());
  const [contaCreateKey, setContaCreateKey] = useState('');
  const [savingConta, setSavingConta] = useState(false);
  const [deletingConta, setDeletingConta] = useState<DeletingContaSummary | null>(null);
  const [confirmPayment, setConfirmPayment] = useState<FinRow | null>(null);
  const [detailPayment, setDetailPayment] = useState<FinRow | null>(null);
  const handledPayment = useRef('');
  const workspaceRef = useRef<HTMLDivElement>(null);

  const paymentKey = searchParams.get('pagamento') || '';

  // Reset de página quando filtros mudam
  const pageFilters = JSON.stringify([periodo, situacao, categoriaFiltro, debouncedBusca, proximosDias, pageSize]);
  const [pageFilterKey, setpageFilterKey] = useState(pageFilters);
  if (pageFilterKey !== pageFilters) { setpageFilterKey(pageFilters); setPage(1); }

  const tripsPageFilters = JSON.stringify([periodo, tripsPageSize]);
  const [tripsPageFilterKey, settripsPageFilterKey] = useState(tripsPageFilters);
  if (tripsPageFilterKey !== tripsPageFilters) { settripsPageFilterKey(tripsPageFilters); setTripsPage(1); }

  const payEditValidation = useFormValidation<typeof payForm>(
    (draft) => {
      const pg = validatePaymentPlanFields({
        integrarFinanceiro: true,
        pgForma: draft.forma,
        pgParcelas: draft.parcelas,
        pgVenc: draft.vencimento,
      });
      const errs: Record<string, string> = {};
      if (pg.pgParcelas) errs.parcelas = pg.pgParcelas;
      if (pg.pgVenc) errs.vencimento = pg.pgVenc;
      return errs;
    },
    { fieldOrder: ['forma', 'meioPagamento', 'parcelas', 'vencimento'] }
  );

  const contaValidation = useFormValidation<ReturnType<typeof EMPTY_CONTA>>(
    (draft) => {
      const errs: Record<string, string> = {};
      const descErr = validateRequiredText(draft.descricao, 'Informe a descrição da conta.', {
        maxLength: 255,
        label: 'Descrição da conta',
      });
      if (descErr) errs.descricao = descErr;
      const fornErr = validateOptionalMaxLength(draft.fornecedor, 255, 'Fornecedor');
      if (fornErr) errs.fornecedor = fornErr;
      const valErr = validateDecimal(draft.valor, {
        required: true,
        gt: 0,
        label: 'Valor total',
        requiredMessage: 'Informe um valor maior que zero.',
      });
      if (valErr) errs.valor = valErr;
      const pgErrs = validatePaymentPlanFields({
        integrarFinanceiro: true,
        pgForma: draft.forma,
        pgParcelas: draft.parcelas,
        pgVenc: draft.vencimento,
      });
      if (pgErrs.pgParcelas) errs.parcelas = pgErrs.pgParcelas;
      if (pgErrs.pgVenc) errs.vencimento = pgErrs.pgVenc;
      return errs;
    },
    {
      fieldOrder: ['tipo', 'veiculoId', 'descricao', 'fornecedor', 'valor', 'forma', 'meioPagamento', 'parcelas', 'vencimento'],
    }
  );

  const closePayEdit = () => {
    setPayEdit(null);
    payEditValidation.resetValidation();
  };

  const closeContaModal = () => {
    if (savingConta) return;
    setContaAberta(false);
    setEditingContaId(null);
    setContaForm(EMPTY_CONTA());
    contaValidation.resetValidation();
  };

  // Consultas paginadas no backend (modo API)
  const ledgerParams = useMemo(
    () => ({
      periodo,
      situacao,
      tipo: categoriaFiltro !== 'todos' ? categoriaFiltro : undefined,
      q: debouncedBusca.trim() || undefined,
      proximosDias: situacao === 'a_vencer' && proximosDias !== null ? proximosDias : undefined,
      focusKey: paymentKey && paymentKey !== handledPayment.current ? paymentKey : undefined,
      page,
      pageSize,
    }),
    [periodo, situacao, categoriaFiltro, debouncedBusca, proximosDias, paymentKey, page, pageSize]
  );

  const ledgerQuery = useCachedQuery({
    resource: 'financeiro:lancamentos',
    params: ledgerParams,
    domains: ['finance', 'fixedCosts', 'fuelings', 'maintenances', 'fines', 'tires', 'trips'],
    staleTimeMs: CACHE_TTL_MS.financial,
    enabled: liveMode,
    // Crítico para integridade: ao trocar período, nunca exibir totais do período anterior.
    keepPreviousData: false,
    fetcher: (signal) => fetchFinanceiroLancamentos(ledgerParams, signal),
    errorFallback: 'Não foi possível carregar os lançamentos financeiros.',
  });

  const tripsParams = useMemo(
    () => ({ periodo, page: tripsPage, pageSize: tripsPageSize }),
    [periodo, tripsPage, tripsPageSize]
  );

  const tripsQuery = useCachedQuery({
    resource: 'financeiro:viagens',
    params: tripsParams,
    domains: ['trips', 'finance', 'fuelings'],
    staleTimeMs: CACHE_TTL_MS.financial,
    enabled: liveMode,
    keepPreviousData: false,
    fetcher: (signal) => fetchFinanceiroViagens(tripsParams, signal),
    errorFallback: 'Não foi possível carregar o faturamento das viagens.',
  });

  useQueryPrefetch(liveMode && !!ledgerQuery.data && !ledgerQuery.isFetching, [
    ...(ledgerQuery.data?.pagination.hasNext ? [{ resource: 'financeiro:lancamentos', params: { ...ledgerParams, page: page + 1 },
      domains: ['finance', 'fixedCosts', 'fuelings', 'maintenances', 'fines', 'tires', 'trips'] as const,
      staleTimeMs: CACHE_TTL_MS.financial, fetcher: (signal: AbortSignal) => fetchFinanceiroLancamentos({ ...ledgerParams, page: page + 1 }, signal) }] : []),
    ...(['a_vencer', 'vencidos', 'pagos', 'todos'] as const).filter(value => value !== situacao).map(value => {
      const params = { ...ledgerParams, situacao: value, page: 1, focusKey: undefined,
        proximosDias: value === 'a_vencer' ? proximosDias ?? undefined : undefined };
      return { resource: 'financeiro:lancamentos', params,
        domains: ['finance', 'fixedCosts', 'fuelings', 'maintenances', 'fines', 'tires', 'trips'] as const,
        staleTimeMs: CACHE_TTL_MS.financial, fetcher: (signal: AbortSignal) => fetchFinanceiroLancamentos(params, signal) };
    }),
  ]);

  // Fallback local (modo DEMO) com rigorosa paridade de regras e paginação
  const hoje = localToday();
  const demoComputed = useMemo(() => {
    if (liveMode) return null;
    const finItems = buildPayables({
      fuelings,
      maintenances,
      fines,
      tires,
      vehicles,
      pagamentos,
      contas,
      custosFixos,
    });
    const planMap = new Map(pagamentos.map((p) => [`${p.origem}:${p.origemId}`, p]));
    const enriched: FinRow[] = finItems.map((it) => {
      const plan = planMap.get(`${it.origem}:${it.origemId}`);
      return {
        ...it,
        meioPagamento: plan?.meioPagamento || 'Boleto',
        hasPlan: !!plan,
        pagas: plan?.pagas || {},
      };
    });

    const isYM = (ym: string) => /^\d{4}-\d{2}$/.test(ym);
    const periodosDisponiveis = [
      ...new Set([
        hoje.slice(0, 7),
        ...enriched.map((item) => String(item.vencimento || '').slice(0, 7)).filter(isYM),
        ...enriched.filter((item) => item.pagoEm).map((item) => String(item.pagoEm || '').slice(0, 7)).filter(isYM),
        ...trips.flatMap((trip) => trip.despesas.filter((d) => d.origem === 'manual').map((d) => d.data.slice(0, 7))).filter(isYM),
        ...trips.map((trip) => String(trip.data || '').slice(0, 7)).filter(isYM),
      ]),
    ]
      .sort()
      .reverse();

    const noPeriodo = (iso: string) => periodo === 'todos' || String(iso).slice(0, 7) === periodo;
    const itens = enriched.filter((item) => (item.pagoEm ? noPeriodo(item.pagoEm) : noPeriodo(item.vencimento)));
    const ordenar = (a: FinRow, b: FinRow) =>
      a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : a.tipo.localeCompare(b.tipo);

    const aVencer = itens.filter((item) => !item.pagoEm && item.vencimento >= hoje).sort(ordenar);
    const venceHoje = aVencer.filter((item) => item.vencimento === hoje);
    const proximos7 = aVencer.filter((item) => daysBetween(hoje, item.vencimento) <= 7);
    const vencidos = itens.filter((item) => !item.pagoEm && item.vencimento < hoje).sort(ordenar);
    const pagos = itens
      .filter((item) => item.pagoEm)
      .sort((a, b) =>
        (a.pagoEm as string) < (b.pagoEm as string) ? 1 : (a.pagoEm as string) > (b.pagoEm as string) ? -1 : b.valor - a.valor
      );
    const todos = [...itens].sort((a, b) => {
      const rank = (x: FinRow) => (!x.pagoEm && x.vencimento < hoje ? 0 : !x.pagoEm ? 1 : 2);
      const dr = rank(a) - rank(b);
      if (dr !== 0) return dr;
      return ordenar(a, b);
    });

    const soma = (list: FinRow[]) => list.reduce((sum, item) => sum + item.valor, 0);
    const vehMap = new Map(vehicles.map((v) => [v.id, v]));
    const viagensPeriodo = trips
      .filter((trip) => noPeriodo(trip.data))
      .sort((a, b) => b.data.localeCompare(a.data) || b.numero - a.numero);

    const faturamentoViagens = viagensPeriodo.reduce((sum, trip) => sum + totalItensViagem(trip), 0);
    const despesasManuaisViagens = trips.reduce(
      (sum, trip) =>
        sum +
        trip.despesas
          .filter((expense) => expense.origem === 'manual' && noPeriodo(expense.data))
          .reduce((partial, expense) => partial + (Number(expense.valor) || 0), 0),
      0
    );
    const despesasFinanceiras = soma(itens) + despesasManuaisViagens;
    const resultadoFinanceiro = faturamentoViagens - despesasFinanceiras;

    const resumoPorCategoria: FinanceiroResumoCategoria[] = TIPOS_FINANCEIRO.map((tipo) => {
      const lista = itens.filter((item) => item.tipo === tipo);
      const av = lista.filter((item) => !item.pagoEm && item.vencimento >= hoje);
      const vc = lista.filter((item) => !item.pagoEm && item.vencimento < hoje);
      const pg = lista.filter((item) => !!item.pagoEm);
      return { tipo, aVencer: soma(av), vencido: soma(vc), pago: soma(pg), total: soma(lista), qtd: lista.length };
    }).filter((row) => (row.tipo !== 'Outros' && row.tipo !== 'Custo Fixo') || row.qtd > 0);

    const bucket = { a_vencer: aVencer, vencidos, pagos, todos }[situacao];
    let filtered = bucket;
    if (situacao === 'a_vencer' && proximosDias !== null) {
      filtered = filtered.filter((item) => {
        const d = daysBetween(hoje, item.vencimento);
        return d >= 0 && d <= proximosDias;
      });
    }
    if (categoriaFiltro !== 'todos') {
      filtered = filtered.filter((item) => item.tipo === categoriaFiltro);
    }
    const needle = debouncedBusca
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (needle) {
      filtered = filtered.filter((item) =>
        `${item.descricao} ${item.sub} ${item.tipo}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .includes(needle)
      );
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    const tripRows: FinanceiroViagemItem[] = viagensPeriodo.map((trip) => {
      const receita = totalItensViagem(trip);
      const despesas = totalDespesasViagem(trip);
      const v = vehMap.get(trip.veiculoId);
      return {
        id: trip.id,
        numero: trip.numero,
        data: trip.data,
        veiculoId: trip.veiculoId,
        placa: v?.placa || '',
        uf: v?.uf || 'BR',
        origem: trip.origem || '',
        destino: trip.destino || '',
        faturamento: receita,
        despesas,
        saldo: receita - despesas,
        emAndamento: trip.kmFinal == null,
      };
    });
    const tripTotalPages = Math.max(1, Math.ceil(tripRows.length / tripsPageSize));
    const safeTripsPage = Math.min(tripsPage, tripTotalPages);
    const tripPageItems = tripRows.slice((safeTripsPage - 1) * tripsPageSize, safeTripsPage * tripsPageSize);

    return {
      allItems: enriched,
      items: pageItems,
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      summary: {
        periodo,
        periodosDisponiveis,
        totalAPagar: soma(aVencer) + soma(vencidos),
        totalAVencer: soma(aVencer),
        totalVencido: soma(vencidos),
        totalPago: soma(pagos),
        totalLancamentos: itens.length,
        qtdAVencer: aVencer.length,
        qtdVencidos: vencidos.length,
        qtdPagos: pagos.length,
        qtdVenceHoje: venceHoje.length,
        totalVenceHoje: soma(venceHoje),
        qtdProximos7Dias: proximos7.length,
        totalProximos7Dias: soma(proximos7),
        faturamentoViagens,
        qtdViagensPeriodo: viagensPeriodo.length,
        despesasManuaisViagens,
        despesasFinanceiras,
        resultadoFinanceiro,
        valorFiltrado: soma(filtered),
        resumoPorCategoria,
      },
      trips: {
        items: tripPageItems,
        pagination: {
          page: safeTripsPage,
          pageSize: tripsPageSize,
          totalItems: tripRows.length,
          totalPages: tripTotalPages,
          hasNext: safeTripsPage < tripTotalPages,
          hasPrev: safeTripsPage > 1,
        },
        summary: {
          totalViagens: tripRows.length,
          faturamentoTotal: faturamentoViagens,
          despesasTotal: tripRows.reduce((s, r) => s + r.despesas, 0),
          saldoTotal: tripRows.reduce((s, r) => s + r.saldo, 0),
        },
      },
    };
  }, [
    liveMode,
    fuelings,
    maintenances,
    fines,
    tires,
    vehicles,
    pagamentos,
    contas,
    custosFixos,
    trips,
    hoje,
    periodo,
    situacao,
    proximosDias,
    categoriaFiltro,
    debouncedBusca,
    page,
    pageSize,
    tripsPage,
    tripsPageSize,
  ]);

  const activeLedger = liveMode ? ledgerQuery.data : demoComputed;
  const activeTrips = liveMode ? tripsQuery.data : demoComputed?.trips ?? null;
  const summary = activeLedger?.summary ?? null;
  const rows: FinRow[] = useMemo(() => activeLedger?.items ?? [], [activeLedger]);
  const pagination = activeLedger?.pagination ?? {
    page,
    pageSize,
    totalItems: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  };

  // Deep link vindo da tela inicial: ?pagamento=<key>
  useEffect(() => {
    if (!paymentKey || paymentKey === handledPayment.current) return;
    const matched = liveMode
      ? ledgerQuery.data?.focusItem ?? rows.find((r) => r.key === paymentKey)
      : demoComputed?.allItems.find((record) => record.key === paymentKey && !record.pagoEm);
    if (!matched || matched.pagoEm) return;
    handledPayment.current = paymentKey;
    setPeriodo('todos');
    if (canWriteFinance) {
      setConfirmPayment(matched);
    } else {
      setDetailPayment(matched);
    }
  }, [paymentKey, liveMode, ledgerQuery.data, rows, demoComputed, canWriteFinance]);

  const closePayment = () => {
    setConfirmPayment(null);
    if (paymentKey) router.replace('/financeiro', { scroll: false });
  };

  const upsertPlan = (
    origem: PagamentoPlano['origem'],
    origemId: string,
    patch: Partial<Omit<PagamentoPlano, 'id' | 'origem' | 'origemId'>>
  ) => {
    setPagamentos((prev) => {
      const index = prev.findIndex((p) => p.origem === origem && p.origemId === origemId);
      if (index < 0) {
        const item: PagamentoPlano = {
          id: `pg-${Date.now()}`,
          origem,
          origemId,
          forma: 'avista',
          parcelas: 1,
          vencimento: '',
          pagas: {},
          ...patch,
        };
        return [...prev, item];
      }
      return prev.map((p, i) => (i === index ? { ...p, ...patch } : p));
    });
  };

  const planOf = (item: Pick<FinRow, 'origem' | 'origemId'>) =>
    pagamentos.find((p) => p.origem === item.origem && p.origemId === item.origemId);

  const payItem = (item: FinRow) => {
    const plan = planOf(item);
    const currentPagas = item.pagas ?? plan?.pagas ?? {};
    if (liveMode) {
      const next = {
        origem: item.origem,
        origemId: item.origemId,
        forma: plan?.forma ?? item.forma,
        meioPagamento: plan?.meioPagamento ?? item.meioPagamento ?? 'Boleto',
        parcelas: plan?.parcelas ?? item.parcelas,
        vencimento: plan?.vencimento || item.primeiroVenc,
        pagas: { ...currentPagas, [String(item.idx)]: localToday() },
      };
      return runLiveMutation('put', '/financeiro/pagamentos', planPayload(next), 'Pagamento confirmado.');
    }
    upsertPlan(item.origem, item.origemId, {
      pagas: { ...currentPagas, [item.idx]: localToday() },
    });
    if (item.origem === 'multa' && demoComputed) {
      const related = demoComputed.allItems.filter((x) => x.origem === 'multa' && x.origemId === item.origemId);
      const allOtherPaid = related.every((x) => x.idx === item.idx || !!x.pagoEm);
      if (allOtherPaid) {
        setFines((prev) => prev.map((f) => (f.id === item.origemId ? { ...f, status: 'Paga' } : f)));
      }
    }
    showToast(`Baixa registrada: ${item.tipo} · ${formatCurrency(item.valor)}.`);
  };

  const undoPayItem = (item: FinRow) => {
    const plan = planOf(item);
    const hasPlan = liveMode ? (item.hasPlan ?? !!plan) : true;
    if (liveMode && !hasPlan) {
      showToast('Este lançamento foi marcado como pago fora do Financeiro. Regularize o status na origem.', 'error');
      return;
    }
    const paid = { ...(item.pagas ?? plan?.pagas ?? {}) };
    delete paid[String(item.idx)];
    if (liveMode) {
      return runLiveMutation(
        'put',
        '/financeiro/pagamentos',
        planPayload({
          origem: item.origem,
          origemId: item.origemId,
          forma: plan?.forma ?? item.forma,
          meioPagamento: plan?.meioPagamento ?? item.meioPagamento ?? 'Boleto',
          parcelas: plan?.parcelas ?? item.parcelas,
          vencimento: plan?.vencimento || item.primeiroVenc,
          pagas: paid,
        }),
        'Pagamento desfeito.'
      );
    }
    upsertPlan(item.origem, item.origemId, { pagas: paid });
    if (item.origem === 'multa') {
      setFines((prev) => prev.map((f) => (f.id === item.origemId && f.status === 'Paga' ? { ...f, status: 'Pendente' } : f)));
    }
    showToast('Baixa desfeita: o pagamento voltou a ficar pendente.');
  };

  const openPayEdit = (item: FinRow) => {
    const current = planOf(item);
    payEditValidation.resetValidation();
    setPayEdit({
      origem: item.origem,
      origemId: item.origemId,
      tipo: item.tipo,
      descricao: item.descricao,
      total: item.total,
      pagas: item.pagas ?? current?.pagas ?? {},
    });
    setPayForm({
      forma: item.forma,
      meioPagamento: current?.meioPagamento || item.meioPagamento || 'Boleto',
      parcelas: item.forma === 'parcelado' ? String(item.parcelas) : '2',
      vencimento: item.primeiroVenc,
    });
  };

  const openContaModal = (id?: string) => {
    contaValidation.resetValidation();
    if (!id) {
      setEditingContaId(null);
      setContaCreateKey(crypto.randomUUID());
      setContaForm(EMPTY_CONTA());
      setContaAberta(true);
      return;
    }
    const conta = contas.find((c) => c.id === id);
    if (!conta) return;
    const plan = pagamentos.find((p) => p.origem === 'conta' && p.origemId === id);
    setEditingContaId(id);
    setContaForm({
      tipo: conta.tipo || 'Outros',
      veiculoId: conta.veiculoId || '',
      descricao: conta.descricao,
      fornecedor: conta.fornecedor || '',
      valor: String(conta.valor),
      forma: plan?.forma === 'parcelado' ? 'parcelado' : 'avista',
      meioPagamento: plan?.meioPagamento || 'Boleto',
      parcelas: String(plan?.forma === 'parcelado' ? plan.parcelas : 2),
      vencimento: plan?.vencimento || conta.data,
    });
    setContaAberta(true);
  };

  const saveConta = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!contaValidation.validateAll(contaForm)) {
      showToast('Corrija os campos destacados antes de salvar a conta.', 'error');
      return;
    }
    const valor = Number(contaForm.valor);
    const parcelado = contaForm.forma === 'parcelado';
    const parcelas = parcelado ? Math.round(Number(contaForm.parcelas)) : 1;

    const dados = {
      tipo: contaForm.tipo,
      veiculoId: contaForm.veiculoId,
      descricao: contaForm.descricao.trim(),
      fornecedor: contaForm.fornecedor.trim(),
      valor,
    };
    const plano = {
      forma: parcelado ? ('parcelado' as const) : ('avista' as const),
      meioPagamento: contaForm.meioPagamento || 'Boleto',
      parcelas,
      vencimento: contaForm.vencimento,
    };

    if (liveMode) {
      if (savingConta) return;
      setSavingConta(true);
      let contaConfirmada = false;
      let planoConfirmado = false;
      try {
        const existing = editingContaId ? contas.find((c) => c.id === editingContaId) : null;
        const accountData = { ...dados, data: existing?.data || localToday() };
        let id = editingContaId;
        if (id) {
          await httpClient.put(`/financeiro/contas/${id}`, accountPayload(accountData));
        } else {
          const created = await createAccount(accountData, contaCreateKey);
          id = created.id;
          setEditingContaId(id);
        }
        contaConfirmada = true;
        const current = pagamentos.find((p) => p.origem === 'conta' && p.origemId === id);
        await savePlan({
          origem: 'conta',
          origemId: id!,
          ...plano,
          pagas: Object.fromEntries(Object.entries(current?.pagas || {}).filter(([index]) => Number(index) < parcelas)),
        });
        planoConfirmado = true;
        invalidateCacheDomains(['finance', 'dashboard']);
        showToast('Conta e plano de pagamento salvos com sucesso.');
        setContaAberta(false);
        setEditingContaId(null);
        setContaForm(EMPTY_CONTA());
        contaValidation.resetValidation();
      } catch (err) {
        if (planoConfirmado) {
          const msg = 'Conta e plano salvos, mas a atualização da tela falhou. Recarregue a página.';
          contaValidation.setFormError(msg);
          showToast(msg, 'error');
        } else if (contaConfirmada) {
          const applied = contaValidation.applyServerError(err);
          const msg = 'A conta foi salva, porém o plano falhou: ' + api39Error(err);
          if (!applied.formError && Object.keys(applied.fieldErrors).length === 0) {
            contaValidation.setFormError(msg);
          }
          showToast(msg, 'error');
        } else {
          contaValidation.applyServerError(err);
          showToast(api39Error(err), 'error');
        }
      } finally {
        setSavingConta(false);
      }
      return;
    }

    if (editingContaId) {
      setContas((prev) => prev.map((c) => (c.id === editingContaId ? { ...c, ...dados } : c)));
      const current = pagamentos.find((p) => p.origem === 'conta' && p.origemId === editingContaId);
      upsertPlan('conta', editingContaId, {
        ...plano,
        pagas: Object.fromEntries(Object.entries(current?.pagas || {}).filter(([index]) => Number(index) < parcelas)),
      });
      showToast('Conta a pagar atualizada!');
    } else {
      const id = `ct-${Date.now()}`;
      const item: ContaPagar = { id, ...dados, data: localToday() };
      setContas((prev) => [...prev, item]);
      upsertPlan('conta', id, { ...plano, pagas: {} });
      showToast(parcelado ? `Conta lançada em ${parcelas} parcelas.` : 'Conta a pagar lançada!');
    }
    setContaAberta(false);
    setEditingContaId(null);
    setContaForm(EMPTY_CONTA());
    contaValidation.resetValidation();
  };

  const deleteConta = (id: string) => {
    if (liveMode) {
      return runLiveMutation('delete', `/financeiro/contas/${id}`, undefined, 'Conta excluída.');
    }
    setContas((prev) => prev.filter((c) => c.id !== id));
    setPagamentos((prev) => prev.filter((p) => !(p.origem === 'conta' && p.origemId === id)));
    showToast('Conta excluída.');
  };

  const savePayEdit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!payEdit) return;
    if (!payEditValidation.validateAll(payForm)) {
      showToast('Corrija os campos destacados antes de salvar o plano.', 'error');
      return;
    }
    const parcelado = payForm.forma === 'parcelado';
    const parcelas = parcelado ? Math.round(Number(payForm.parcelas)) : 1;
    const current = pagamentos.find((p) => p.origem === payEdit.origem && p.origemId === payEdit.origemId);
    const existingPagas = payEdit.pagas ?? current?.pagas ?? {};
    const filteredPagas = Object.fromEntries(
      Object.entries(existingPagas).filter(([index]) => Number(index) < parcelas)
    );
    if (liveMode) {
      void runLiveMutation(
        'put',
        '/financeiro/pagamentos',
        planPayload({
          origem: payEdit.origem,
          origemId: payEdit.origemId,
          forma: parcelado ? 'parcelado' : 'avista',
          meioPagamento: payForm.meioPagamento || 'Boleto',
          parcelas,
          vencimento: payForm.vencimento,
          pagas: filteredPagas,
        }),
        'Plano atualizado.',
        undefined,
        undefined,
        {
          onError: (err) => {
            payEditValidation.applyServerError(err);
          },
        }
      ).then((ok) => {
        if (ok) closePayEdit();
      });
      return;
    }
    upsertPlan(payEdit.origem, payEdit.origemId, {
      forma: parcelado ? 'parcelado' : 'avista',
      meioPagamento: payForm.meioPagamento || 'Boleto',
      parcelas,
      vencimento: payForm.vencimento,
      pagas: filteredPagas,
    });
    closePayEdit();
    showToast('Pagamento atualizado!');
  };

  const jumpToWorkspace = (nextTab: FinSituacao, nextDays: number | null = null) => {
    setSituacao(nextTab);
    setProximosDias(nextDays);
    setPage(1);
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const hasActiveFilters =
    categoriaFiltro !== 'todos' || busca.trim().length > 0 || (situacao === 'a_vencer' && proximosDias !== null);

  const clearFilters = () => {
    setCategoriaFiltro('todos');
    setBusca('');
    setProximosDias(null);
    setPage(1);
  };

  const periodOptions = useMemo(() => {
    const available = summary?.periodosDisponiveis ?? [hoje.slice(0, 7)];
    return [
      { value: 'todos', label: 'Todos os períodos' },
      ...available.map((ym) => ({ value: ym, label: monthLabel(ym) })),
    ];
  }, [summary?.periodosDisponiveis, hoje]);

  const categoryOptions = useMemo(
    () => [
      { value: 'todos', label: 'Todas as categorias' },
      ...TIPOS_FINANCEIRO.map((t) => ({ value: t, label: t })),
    ],
    []
  );

  const resumo = useMemo(() => summary?.resumoPorCategoria ?? [], [summary]);
  const totalResumo = useMemo(
    () =>
      resumo.reduce(
        (acc, row) => ({
          av: acc.av + row.aVencer,
          vc: acc.vc + row.vencido,
          pg: acc.pg + row.pago,
          geral: acc.geral + row.total,
          qtd: acc.qtd + row.qtd,
        }),
        { av: 0, vc: 0, pg: 0, geral: 0, qtd: 0 }
      ),
    [resumo]
  );

  // Ações de linha sem botão Excluir duplicado fora do menu contextual
  const actionsFor = (item: FinRow) => {
    const isPaid = Boolean(item.pagoEm);
    return (
      <div className="ef-fin-actions flex items-center justify-end gap-2 whitespace-nowrap">
        {isPaid ? (
          <Chip tone="teal">Pago</Chip>
        ) : canWriteFinance ? (
          <Btn sm v="primary" className="btn-pill" onClick={() => setConfirmPayment(item)}>
            Baixar
          </Btn>
        ) : (
          <Chip tone="amber">Pendente</Chip>
        )}
        <RowActionsMenu
          label={`Ações do pagamento ${item.descricao}`}
          actions={[
            { label: 'Ver detalhes', icon: Eye, onClick: () => setDetailPayment(item) },
            ...(canWriteFinance && !isPaid ? [{ label: 'Editar pagamento', icon: Pencil, onClick: () => openPayEdit(item) }] : []),
            ...(canWriteFinance && isPaid ? [{ label: 'Desfazer pagamento', icon: Undo2, onClick: () => undoPayItem(item) }] : []),
            ...(canWriteFinance && item.origem === 'conta'
              ? [
                  {
                    label: 'Excluir conta',
                    icon: Trash2,
                    danger: true,
                    onClick: () =>
                      setDeletingConta({
                        id: item.origemId,
                        descricao: item.descricao,
                        valor: item.total,
                      }),
                  },
                ]
              : []),
          ]}
        />
      </div>
    );
  };

  const renderDeadlineCell = (item: FinRow) => {
    if (item.pagoEm) {
      return (
        <td className="mono whitespace-nowrap">
          <div>{formatDateBR(item.pagoEm)}</div>
          <div className="ef-sans ef-t11_5" style={{ color: 'var(--mute)' }}>
            venc. {formatDateShort(item.vencimento)}
          </div>
        </td>
      );
    }
    const isOverdue = item.vencimento < hoje;
    if (isOverdue) {
      const atraso = daysBetween(item.vencimento, hoje);
      return (
        <td className="mono whitespace-nowrap">
          <div>{formatDateBR(item.vencimento)}</div>
          <div className="ef-sans ef-t11_5 font-semibold" style={{ color: 'var(--red)' }}>
            há {atraso} dia{atraso !== 1 ? 's' : ''}
          </div>
        </td>
      );
    }
    const dias = daysBetween(hoje, item.vencimento);
    return (
      <td className="mono whitespace-nowrap">
        <div>{formatDateBR(item.vencimento)}</div>
        <div className={`ef-sans ef-t11_5 ef-fin-deadline ${dias === 0 ? 'ef-fin-deadline-today' : ''}`}>
          {dias === 0 ? 'Vence hoje' : dias === 1 ? 'Amanhã' : `em ${dias} dias`}
        </div>
      </td>
    );
  };

  return (
    <div className="ef-financeiro space-y-5">
      {/* Cabeçalho corporativo enxuto */}
      <div className="ef-fin-header-bar">
        <div className="ef-fin-header-title">
          <span
            className="ef-ticon"
            style={{ background: 'var(--blue-soft)', color: 'var(--blue-ink)', width: 38, height: 38, borderRadius: 10 }}
          >
            <Wallet size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="disp">Central financeira</h2>
            <p>Contas a pagar, baixas e resultado operacional por período</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <AppSelect
            variant="pill"
            icon={Calendar}
            ariaLabel="Filtrar período financeiro"
            value={periodo}
            onChange={(val) => setPeriodo(val)}
            options={periodOptions}
            searchable={periodOptions.length > 10}
            searchPlaceholder="Buscar mês/ano..."
          />
          {canWriteFinance && (
            <Btn v="primary" icon={Plus} onClick={() => openContaModal()}>
              Lançar conta a pagar
            </Btn>
          )}
        </div>
      </div>

      {/* Estado explícito de erro: nunca substituir valores ausentes por zero */}
      {liveMode && ledgerQuery.error && (
        <div className="card p-4 flex items-center justify-between gap-3 flex-wrap" role="alert">
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle size={18} style={{ color: 'var(--red)', flexShrink: 0 }} />
            <div className="min-w-0">
              <div className="font-semibold ef-t13_5">Erro ao consultar dados financeiros</div>
              <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                {ledgerQuery.error}
              </div>
            </div>
          </div>
          <Btn sm icon={RefreshCw} onClick={() => void ledgerQuery.refetch(true)}>
            Tentar novamente
          </Btn>
        </div>
      )}

      {/* NÍVEL 1 — Resumo financeiro (indicadores essenciais, sem duplicação) */}
      {summary ? (
        <>
          <div className="ef-g-kpi ef-fin-kpis">
            <Kpi
              label="Total a pagar"
              value={summary.totalAPagar}
              fmt={formatCurrency}
              icon={DollarSign}
              tone={{ bg: 'var(--blue-soft)', fg: 'var(--blue-ink)' }}
              sub={`${formatNumber(summary.qtdAVencer)} a vencer · ${formatNumber(summary.qtdVencidos)} vencido(s)`}
              delay={0}
            />
            <Kpi
              label="Total pago"
              value={summary.totalPago}
              fmt={formatCurrency}
              icon={CheckCircle2}
              tone={{ bg: 'var(--teal-soft)', fg: 'var(--teal-ink)' }}
              sub={`${formatNumber(summary.qtdPagos)} baixa(s) no período`}
              delay={50}
            />
            <Kpi
              label="Total vencido"
              value={summary.totalVencido}
              fmt={formatCurrency}
              icon={AlertTriangle}
              tone={{ bg: 'var(--red-soft)', fg: 'var(--red-ink)' }}
              sub={`${formatNumber(summary.qtdVencidos)} parcela(s) em atraso`}
              delay={100}
            />
            <Kpi
              label="Resultado financeiro"
              value={summary.resultadoFinanceiro}
              fmt={formatCurrency}
              icon={TrendingUp}
              tone={{
                bg: summary.resultadoFinanceiro >= 0 ? 'var(--teal-soft)' : 'var(--red-soft)',
                fg: summary.resultadoFinanceiro >= 0 ? 'var(--teal-ink)' : 'var(--red-ink)',
              }}
              sub={`Receita ${formatCurrency(summary.faturamentoViagens)} − Despesas ${formatCurrency(summary.despesasFinanceiras)}`}
              delay={150}
            />
          </div>

          {/* Faixa compacta de avisos prioritários de vencimento */}
          <div className="ef-fin-alert-strip" aria-label="Avisos prioritários de vencimento">
            <button
              type="button"
              className={`ef-fin-alert-pill ${summary.qtdVencidos > 0 ? 'is-red' : ''} ${situacao === 'vencidos' ? 'is-active' : ''}`}
              onClick={() => jumpToWorkspace('vencidos', null)}
            >
              <AlertTriangle size={14} />
              <span>Vencidos:</span>
              <span className="mono">{summary.qtdVencidos}</span>
              <span className="mono opacity-80">· {formatCurrency(summary.totalVencido)}</span>
            </button>
            <button
              type="button"
              className={`ef-fin-alert-pill ${summary.qtdVenceHoje > 0 ? 'is-amber' : ''} ${situacao === 'a_vencer' && proximosDias === 0 ? 'is-active' : ''}`}
              onClick={() => jumpToWorkspace('a_vencer', proximosDias === 0 ? null : 0)}
            >
              <Calendar size={14} />
              <span>Vencem hoje:</span>
              <span className="mono">{summary.qtdVenceHoje}</span>
              <span className="mono opacity-80">· {formatCurrency(summary.totalVenceHoje)}</span>
            </button>
            <button
              type="button"
              className={`ef-fin-alert-pill ${situacao === 'a_vencer' && proximosDias === 7 ? 'is-active' : ''}`}
              onClick={() => jumpToWorkspace('a_vencer', proximosDias === 7 ? null : 7)}
            >
              <Calendar size={14} />
              <span>Próximos 7 dias:</span>
              <span className="mono">{summary.qtdProximos7Dias}</span>
              <span className="mono opacity-80">· {formatCurrency(summary.totalProximos7Dias)}</span>
            </button>
          </div>
        </>
      ) : !ledgerQuery.error ? (
        <div className="ef-g-kpi ef-fin-kpis">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="card p-4 space-y-2 animate-pulse">
              <div className="h-3 w-24 rounded" style={{ background: 'var(--soft)' }} />
              <div className="h-7 w-32 rounded" style={{ background: 'var(--soft)' }} />
              <div className="h-3 w-28 rounded" style={{ background: 'var(--soft)' }} />
            </div>
          ))}
        </div>
      ) : null}

      {/* NÍVEL 2 — Operação financeira (abas segmentadas + filtros + tabela com altura limitada + paginação real) */}
      <div ref={workspaceRef} id="financeiro-operacao" className="card overflow-hidden ef-rise ef-scroll-anchor">
        <div className="ef-fin-workspace-head">
          <div className="ef-fin-tabs" role="tablist" aria-label="Situação dos lançamentos financeiros">
            {(
              [
                { id: 'a_vencer', label: 'A vencer', count: summary?.qtdAVencer ?? 0, danger: false },
                { id: 'vencidos', label: 'Vencidos', count: summary?.qtdVencidos ?? 0, danger: (summary?.qtdVencidos ?? 0) > 0 },
                { id: 'pagos', label: 'Pagos', count: summary?.qtdPagos ?? 0, danger: false },
                { id: 'todos', label: 'Todos os lançamentos', count: summary?.totalLancamentos ?? 0, danger: false },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={situacao === tab.id}
                className={`ef-fin-tab ${situacao === tab.id ? 'is-active' : ''} ${tab.danger ? 'is-danger' : ''}`}
                onClick={() => {
                  setSituacao(tab.id);
                  if (tab.id !== 'a_vencer') setProximosDias(null);
                }}
              >
                <span>{tab.label}</span>
                <span className="ef-fin-tab-count">{formatNumber(tab.count)}</span>
              </button>
            ))}
          </div>

          {summary && (
            <div className="flex items-center gap-2 flex-wrap">
              <Chip tone={situacao === 'vencidos' ? 'red' : situacao === 'pagos' ? 'teal' : 'blue'}>
                {formatNumber(pagination.totalItems)} registro{pagination.totalItems !== 1 ? 's' : ''} ·{' '}
                {formatCurrency(summary.valorFiltrado)}
              </Chip>
            </div>
          )}
        </div>

        {/* Barra de filtros compacta */}
        <div className="ef-fin-filter-bar">
          <label className="ef-list-search" style={{ minWidth: 230, flex: '1 1 240px', maxWidth: 360 }}>
            <Search size={15} />
            <input
              type="search"
              placeholder="Buscar por descrição, placa, fornecedor ou AIT..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar lançamentos financeiros"
            />
            {busca && (
              <button type="button" onClick={() => setBusca('')} aria-label="Limpar busca">
                <X size={14} />
              </button>
            )}
          </label>

          <AppSelect
            compact
            ariaLabel="Filtrar por categoria"
            value={categoriaFiltro}
            onChange={(val) => setCategoriaFiltro(val)}
            options={categoryOptions}
          />

          {situacao === 'a_vencer' && proximosDias !== null && (
            <Chip tone="amber">
              {proximosDias === 0 ? 'Vence hoje' : `Próximos ${proximosDias} dias`}
            </Chip>
          )}

          {hasActiveFilters && (
            <Btn sm onClick={clearFilters}>
              Limpar filtros
            </Btn>
          )}
        </div>

        {/* Tabela com altura máxima controlada (auto quando poucos registros) e header sticky */}
        {liveMode && ledgerQuery.isLoading && !activeLedger ? (
          <div className="p-8 text-center ef-t13" style={{ color: 'var(--mute)' }}>
            Carregando lançamentos financeiros...
          </div>
        ) : rows.length === 0 ? (
          <Empty
            icon={CheckCircle2}
            title={
              hasActiveFilters
                ? 'Nenhum lançamento encontrado para os filtros aplicados'
                : situacao === 'vencidos'
                  ? 'Nenhum pagamento vencido neste período'
                  : situacao === 'pagos'
                    ? 'Nenhum pagamento baixado neste período'
                    : 'Nenhum pagamento encontrado neste período'
            }
            text={
              hasActiveFilters
                ? 'Ajuste a busca, a categoria ou o período para visualizar outros lançamentos.'
                : 'Lançamentos integrados e contas avulsas aparecem aqui automaticamente.'
            }
          />
        ) : (
          <div className="ef-scroll-table">
            <table className="tbl ef-compact">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th>Descrição</th>
                  <th className="ef-tr">Valor</th>
                  <th>{situacao === 'pagos' ? 'Pago em' : 'Vencimento'}</th>
                  <th>Condição</th>
                  <th className="ef-tr">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const Icon = ICON[item.tipo];
                  const isTodayDue = !item.pagoEm && item.vencimento === hoje;
                  return (
                    <tr
                      key={item.key}
                      style={isTodayDue ? { background: 'rgba(242,176,30,.10)' } : undefined}
                    >
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="ef-ticon"
                            style={{ background: 'var(--soft)', color: 'var(--ink2)', width: 30, height: 30, borderRadius: 8 }}
                          >
                            <Icon size={15} />
                          </span>
                          <span className="font-semibold ef-t13">{item.tipo}</span>
                        </span>
                      </td>
                      <td style={{ minWidth: 200, maxWidth: 360 }}>
                        <div className="font-semibold ef-cell-truncate-wide" title={item.descricao}>
                          {item.descricao}
                        </div>
                        {item.sub && (
                          <div className="ef-t12 ef-cell-truncate-wide" style={{ color: 'var(--mute)' }} title={item.sub}>
                            {item.sub}
                          </div>
                        )}
                      </td>
                      <td className="mono text-right font-bold whitespace-nowrap">
                        {formatCurrency(item.valor)}
                        {item.forma === 'parcelado' && (
                          <div className="ef-t11_5 font-normal" style={{ color: 'var(--mute)' }}>
                            Total {formatCurrency(item.total)}
                          </div>
                        )}
                      </td>
                      {renderDeadlineCell(item)}
                      <td className="whitespace-nowrap ef-t12_5" style={{ color: 'var(--ink2)' }}>
                        {item.forma === 'parcelado' ? (
                          <span className="mono">
                            {item.numParcela}/{item.parcelas}
                          </span>
                        ) : (
                          'À vista'
                        )}
                      </td>
                      <td>{actionsFor(item)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
          isLoading={liveMode && ledgerQuery.isFetching}
          itemLabel="lançamento"
          itemLabelPlural="lançamentos"
        />
      </div>

      {/* NÍVEL 3 — Análise financeira (Resumo por categoria limpo + Faturamento por viagem paginado) */}
      <div className="ef-fin-analytics-grid">
        {/* Resumo por categoria — cabeçalho discreto sem gradiente nem onda SVG */}
        <div className="card overflow-hidden ef-rise">
          <SectionHead
            title="Resumo por categoria"
            sub="Consolidação de todo o período selecionado por situação (valores em R$)"
          >
            <Chip tone="gray">{formatNumber(totalResumo.qtd)} parcela(s)</Chip>
          </SectionHead>
          <div className="ef-scroll-table is-compact">
            <table className="tbl ef-compact">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th className="ef-tr">A vencer</th>
                  <th className="ef-tr">Vencido</th>
                  <th className="ef-tr">Pago</th>
                  <th className="ef-tr">Total</th>
                </tr>
              </thead>
              <tbody>
                {resumo.map((row) => {
                  const Icon = ICON[row.tipo];
                  return (
                    <tr key={row.tipo}>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="ef-ticon"
                            style={{ background: 'var(--soft)', color: 'var(--ink2)', width: 28, height: 28, borderRadius: 8 }}
                          >
                            <Icon size={14} />
                          </span>
                          <span>
                            <b className="ef-t13">{row.tipo}</b>
                            <span className="block ef-t11_5" style={{ color: 'var(--mute)' }}>
                              {formatNumber(row.qtd)} lanc.
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="mono text-right whitespace-nowrap">{row.aVencer > 0 ? formatDec(row.aVencer) : '—'}</td>
                      <td
                        className="mono text-right whitespace-nowrap"
                        style={{ color: row.vencido > 0 ? 'var(--red)' : undefined, fontWeight: row.vencido > 0 ? 700 : undefined }}
                      >
                        {row.vencido > 0 ? formatDec(row.vencido) : '—'}
                      </td>
                      <td
                        className="mono text-right whitespace-nowrap"
                        style={{ color: row.pago > 0 ? 'var(--teal)' : undefined, fontWeight: row.pago > 0 ? 700 : undefined }}
                      >
                        {row.pago > 0 ? formatDec(row.pago) : '—'}
                      </td>
                      <td className="mono text-right font-bold whitespace-nowrap">
                        {row.total > 0 ? formatDec(row.total) : '—'}
                      </td>
                    </tr>
                  );
                })}
                <tr className="ef-total">
                  <td>
                    <b>Total geral</b>
                    <span className="block ef-t11_5" style={{ color: 'var(--mute)' }}>
                      {formatNumber(totalResumo.qtd)} parcela(s)
                    </span>
                  </td>
                  <td className="mono text-right font-bold whitespace-nowrap">{formatDec(totalResumo.av)}</td>
                  <td className="mono text-right font-bold whitespace-nowrap" style={{ color: totalResumo.vc > 0 ? 'var(--red)' : undefined }}>
                    {formatDec(totalResumo.vc)}
                  </td>
                  <td className="mono text-right font-bold whitespace-nowrap">{formatDec(totalResumo.pg)}</td>
                  <td className="mono text-right font-bold whitespace-nowrap">{formatDec(totalResumo.geral)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Faturamento e resultado por viagem — altura controlada e paginação real */}
        <div className="card overflow-hidden ef-rise">
          <SectionHead
            title="Faturamento e saldo por viagem"
            sub={
              activeTrips
                ? `${formatNumber(activeTrips.summary.totalViagens)} viagem(ns) · Receita ${formatCurrency(activeTrips.summary.faturamentoTotal)} · Saldo ${formatCurrency(activeTrips.summary.saldoTotal)}`
                : 'Receita de fretes menos despesas vinculadas à viagem'
            }
          />
          {liveMode && tripsQuery.error ? (
            <div className="p-5 flex items-center justify-between gap-3">
              <span className="ef-t13" style={{ color: 'var(--red)' }}>
                {tripsQuery.error}
              </span>
              <Btn sm icon={RefreshCw} onClick={() => void tripsQuery.refetch(true)}>
                Recarregar
              </Btn>
            </div>
          ) : liveMode && tripsQuery.isLoading && !activeTrips ? (
            <div className="p-6 text-center ef-t13" style={{ color: 'var(--mute)' }}>
              Carregando viagens do período...
            </div>
          ) : !activeTrips || activeTrips.items.length === 0 ? (
            <Empty
              icon={TrendingUp}
              title="Nenhuma viagem neste período"
              text="O faturamento e o saldo das viagens registradas aparecem aqui."
            />
          ) : (
            <>
              <div className="ef-scroll-table is-compact">
                <table className="tbl ef-compact">
                  <thead>
                    <tr>
                      <th>Viagem</th>
                      <th>Data</th>
                      <th>Placa</th>
                      <th>Trajeto</th>
                      <th className="ef-tr">Faturamento</th>
                      <th className="ef-tr">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTrips.items.map((trip) => (
                      <tr key={trip.id}>
                        <td className="font-semibold mono whitespace-nowrap">Nº {trip.numero}</td>
                        <td className="mono whitespace-nowrap">{formatDateBR(trip.data)}</td>
                        <td className="ef-cell-plate">
                          {trip.placa ? <Plate code={trip.placa} uf={trip.uf} /> : '—'}
                        </td>
                        <td>
                          <span
                            className="ef-cell-truncate"
                            title={`${trip.origem || '—'} → ${trip.destino || '—'}`}
                          >
                            {trip.origem || '—'} → {trip.destino || '—'}
                          </span>
                        </td>
                        <td className="mono text-right font-semibold whitespace-nowrap">
                          {formatCurrency(trip.faturamento)}
                        </td>
                        <td
                          className="mono text-right font-semibold whitespace-nowrap"
                          style={{ color: trip.saldo >= 0 ? 'var(--teal-ink)' : 'var(--red-ink)' }}
                        >
                          {formatCurrency(trip.saldo)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                compact
                page={activeTrips.pagination.page}
                pageSize={activeTrips.pagination.pageSize}
                totalItems={activeTrips.pagination.totalItems}
                totalPages={activeTrips.pagination.totalPages}
                pageSizeOptions={[15, 25, 50]}
                onPageChange={setTripsPage}
                onPageSizeChange={(next) => {
                  setTripsPageSize(next);
                  setTripsPage(1);
                }}
                isLoading={liveMode && tripsQuery.isFetching}
                itemLabel="viagem"
                itemLabelPlural="viagens"
              />
            </>
          )}
        </div>
      </div>

      {/* Atalho discreto para Custos Fixos */}
      <div className="ef-fin-management">
        <span>Custos mensais recorrentes por veículo também compõem esta central financeira.</span>
        <Btn sm onClick={() => router.push('/custos-multas?aba=fixed')}>
          Gerenciar custos fixos <ChevronRight size={14} />
        </Btn>
      </div>

      {/* Modal de Detalhes */}
      {detailPayment && (
        <Modal title="Detalhes do pagamento" onClose={() => setDetailPayment(null)}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={TONE[detailPayment.tipo]}>{detailPayment.tipo}</Chip>
              <Chip tone={detailPayment.pagoEm ? 'teal' : detailPayment.vencimento < localToday() ? 'red' : 'amber'}>
                {detailPayment.pagoEm ? 'Pago' : detailPayment.vencimento < localToday() ? 'Vencido' : 'Pendente'}
              </Chip>
            </div>
            <h4 className="ef-t16 font-semibold">{detailPayment.descricao}</h4>
            {detailPayment.sub && (
              <p className="ef-t13" style={{ color: 'var(--mute)' }}>
                {detailPayment.sub}
              </p>
            )}
            <div className="ef-trip-details-grid">
              <div>
                <small>Valor desta parcela</small>
                <b className="mono">{formatCurrency(detailPayment.valor)}</b>
              </div>
              <div>
                <small>Valor total</small>
                <b className="mono">{formatCurrency(detailPayment.total)}</b>
              </div>
              <div>
                <small>Vencimento</small>
                <b>{formatDateBR(detailPayment.vencimento)}</b>
              </div>
              <div>
                <small>Forma de pagamento</small>
                <b>
                  {detailPayment.forma === 'parcelado'
                    ? `Parcela ${detailPayment.numParcela} de ${detailPayment.parcelas}`
                    : 'À vista'}
                </b>
              </div>
              {detailPayment.pagoEm && (
                <div>
                  <small>Pago em</small>
                  <b>{formatDateBR(detailPayment.pagoEm)}</b>
                </div>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Btn onClick={() => setDetailPayment(null)}>Fechar</Btn>
              {canWriteFinance && !detailPayment.pagoEm && (
                <Btn
                  v="primary"
                  onClick={() => {
                    setDetailPayment(null);
                    setConfirmPayment(detailPayment);
                  }}
                >
                  Marcar como pago
                </Btn>
              )}
            </div>
          </div>
        </Modal>
      )}

      {deletingConta && (
        <ConfirmDialog
          title="Excluir conta a pagar?"
          description={`A conta “${deletingConta.descricao}”, de ${formatCurrency(deletingConta.valor)}, e todas as suas parcelas serão removidas. Se já houver pagamentos registrados, a exclusão poderá ser impedida.`}
          confirmLabel="Excluir conta"
          onCancel={() => setDeletingConta(null)}
          onConfirm={() => deleteConta(deletingConta.id)}
        />
      )}

      {confirmPayment && (
        <ConfirmDialog
          title="Confirmar pagamento?"
          description={`Registrar ${formatCurrency(confirmPayment.valor)} como pago para “${confirmPayment.descricao}”? A data da baixa será a de hoje.`}
          variant="primary"
          confirmLabel="Confirmar pagamento"
          onCancel={closePayment}
          onConfirm={() => payItem(confirmPayment)}
        />
      )}

      {/* Modal Editar plano de pagamento */}
      {payEdit && (
        <Modal title="Editar plano de pagamento" onClose={closePayEdit} wide>
          <form ref={payEditValidation.formRef} noValidate onSubmit={savePayEdit} className="space-y-3">
            <FormErrorBanner message={payEditValidation.formError} />
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={TONE[payEdit.tipo]}>{payEdit.tipo}</Chip>
              <b>{payEdit.descricao}</b>
            </div>
            <div className="ef-t13" style={{ color: 'var(--mute)' }}>
              Valor total: <b className="mono">{formatCurrency(payEdit.total)}</b>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Condição de pagamento" error={payEditValidation.errorFor('forma')}>
                <select
                  name="forma"
                  data-field="forma"
                  className="inp"
                  value={payForm.forma}
                  onChange={(e) => {
                    const next = { ...payForm, forma: e.target.value as 'avista' | 'parcelado' };
                    setPayForm(next);
                    payEditValidation.handleFieldChange('forma', next, ['parcelas']);
                  }}
                >
                  <option value="avista">À vista</option>
                  <option value="parcelado">Parcelado</option>
                </select>
              </Field>
              <Field label="Meio de pagamento" error={payEditValidation.errorFor('meioPagamento')}>
                <select
                  name="meioPagamento"
                  data-field="meioPagamento"
                  className="inp"
                  value={payForm.meioPagamento}
                  onChange={(e) => {
                    const next = { ...payForm, meioPagamento: e.target.value };
                    setPayForm(next);
                    payEditValidation.handleFieldChange('meioPagamento', next);
                  }}
                >
                  <option>Boleto</option>
                  <option>Pix</option>
                  <option>Transferência</option>
                  <option>Débito automático</option>
                  <option>Cartão</option>
                  <option>Dinheiro</option>
                  <option>Outro</option>
                </select>
              </Field>
              <Field label="Quantidade de parcelas" error={payEditValidation.errorFor('parcelas')}>
                <input
                  name="parcelas"
                  data-field="parcelas"
                  type="number"
                  min="2"
                  max="48"
                  disabled={payForm.forma !== 'parcelado'}
                  className="inp mono"
                  value={payForm.forma === 'parcelado' ? payForm.parcelas : 1}
                  onBlur={() => payEditValidation.handleFieldBlur('parcelas', payForm)}
                  onChange={(e) => {
                    const next = { ...payForm, parcelas: e.target.value };
                    setPayForm(next);
                    payEditValidation.handleFieldChange('parcelas', next);
                  }}
                />
              </Field>
            </div>
            <Field
              label={payForm.forma === 'parcelado' ? 'Vencimento da 1ª parcela' : 'Vencimento'}
              error={payEditValidation.errorFor('vencimento')}
            >
              <input
                name="vencimento"
                data-field="vencimento"
                type="date"
                required
                className="inp"
                value={payForm.vencimento}
                onBlur={() => payEditValidation.handleFieldBlur('vencimento', payForm)}
                onChange={(e) => {
                  const next = { ...payForm, vencimento: e.target.value };
                  setPayForm(next);
                  payEditValidation.handleFieldChange('vencimento', next);
                }}
              />
            </Field>
            {payForm.vencimento && Number(payEdit.total) > 0 && (
              <div className="rounded-lg p-3 ef-t12_5 space-y-1" style={{ background: 'var(--card2)', color: 'var(--ink2)' }}>
                {splitInstallments(
                  payEdit.total,
                  payForm.forma === 'parcelado' ? Math.max(2, Math.min(48, Number(payForm.parcelas) || 2)) : 1
                )
                  .slice(0, 6)
                  .map((value, index, values) => (
                    <div key={index} className="flex justify-between">
                      <span>
                        {values.length > 1
                          ? `Parcela ${index + 1}/${payForm.parcelas} · ${formatDateBR(addMonthsISO(payForm.vencimento, index))}`
                          : `À vista · ${formatDateBR(payForm.vencimento)}`}
                      </span>
                      <b className="mono">{formatCurrency(value)}</b>
                    </div>
                  ))}
              </div>
            )}
            <FormActions onCancel={closePayEdit} label="Salvar plano" v="primary" />
          </form>
        </Modal>
      )}

      {/* Modal Lançar / Editar conta a pagar */}
      {contaAberta && (
        <Modal title={editingContaId ? 'Editar conta a pagar' : 'Lançar conta a pagar'} onClose={closeContaModal} wide>
          <form ref={contaValidation.formRef} noValidate onSubmit={saveConta} className="space-y-3">
            <fieldset disabled={savingConta} className="space-y-3">
              <FormErrorBanner message={contaValidation.formError} />
              <Field label="Categoria" error={contaValidation.errorFor('tipo')}>
                <select
                  name="tipo"
                  data-field="tipo"
                  className="inp"
                  value={contaForm.tipo}
                  onChange={(e) => {
                    const next = { ...contaForm, tipo: e.target.value as TipoFinanceiro };
                    setContaForm(next);
                    contaValidation.handleFieldChange('tipo', next);
                  }}
                >
                  {TIPOS_FINANCEIRO.filter((tipo) => tipo !== 'Custo Fixo').map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {tipo}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Veículo (opcional)" error={contaValidation.errorFor('veiculoId')}>
                <select
                  name="veiculoId"
                  data-field="veiculoId"
                  className="inp"
                  value={contaForm.veiculoId}
                  onChange={(e) => {
                    const next = { ...contaForm, veiculoId: e.target.value };
                    setContaForm(next);
                    contaValidation.handleFieldChange('veiculoId', next);
                  }}
                >
                  <option value="">Sem vínculo com veículo</option>
                  {vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.placa} — {vehicle.modelo}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Descrição da conta" error={contaValidation.errorFor('descricao')}>
                <input
                  name="descricao"
                  data-field="descricao"
                  required
                  className="inp"
                  value={contaForm.descricao}
                  onBlur={() => contaValidation.handleFieldBlur('descricao', contaForm)}
                  onChange={(e) => {
                    const next = { ...contaForm, descricao: e.target.value };
                    setContaForm(next);
                    contaValidation.handleFieldChange('descricao', next);
                  }}
                />
              </Field>
              <Field label="Fornecedor / favorecido (opcional)" error={contaValidation.errorFor('fornecedor')}>
                <input
                  name="fornecedor"
                  data-field="fornecedor"
                  className="inp"
                  value={contaForm.fornecedor}
                  onBlur={() => contaValidation.handleFieldBlur('fornecedor', contaForm)}
                  onChange={(e) => {
                    const next = { ...contaForm, fornecedor: e.target.value };
                    setContaForm(next);
                    contaValidation.handleFieldChange('fornecedor', next);
                  }}
                />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Valor total (R$)" error={contaValidation.errorFor('valor')}>
                  <input
                    name="valor"
                    data-field="valor"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    className="inp mono"
                    value={contaForm.valor}
                    onBlur={() => contaValidation.handleFieldBlur('valor', contaForm)}
                    onChange={(e) => {
                      const next = { ...contaForm, valor: e.target.value };
                      setContaForm(next);
                      contaValidation.handleFieldChange('valor', next);
                    }}
                  />
                </Field>
                <Field label="Condição" error={contaValidation.errorFor('forma')}>
                  <select
                    name="forma"
                    data-field="forma"
                    className="inp"
                    value={contaForm.forma}
                    onChange={(e) => {
                      const next = { ...contaForm, forma: e.target.value as 'avista' | 'parcelado' };
                      setContaForm(next);
                      contaValidation.handleFieldChange('forma', next, ['parcelas']);
                    }}
                  >
                    <option value="avista">À vista</option>
                    <option value="parcelado">Parcelado</option>
                  </select>
                </Field>
                <Field label="Meio de pagamento" error={contaValidation.errorFor('meioPagamento')}>
                  <select
                    name="meioPagamento"
                    data-field="meioPagamento"
                    className="inp"
                    value={contaForm.meioPagamento}
                    onChange={(e) => {
                      const next = { ...contaForm, meioPagamento: e.target.value };
                      setContaForm(next);
                      contaValidation.handleFieldChange('meioPagamento', next);
                    }}
                  >
                    <option>Boleto</option>
                    <option>Pix</option>
                    <option>Transferência</option>
                    <option>Débito automático</option>
                    <option>Cartão</option>
                    <option>Dinheiro</option>
                    <option>Outro</option>
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Quantidade de parcelas" error={contaValidation.errorFor('parcelas')}>
                  <input
                    name="parcelas"
                    data-field="parcelas"
                    type="number"
                    min="2"
                    max="48"
                    disabled={contaForm.forma !== 'parcelado'}
                    className="inp mono"
                    value={contaForm.forma === 'parcelado' ? contaForm.parcelas : 1}
                    onBlur={() => contaValidation.handleFieldBlur('parcelas', contaForm)}
                    onChange={(e) => {
                      const next = { ...contaForm, parcelas: e.target.value };
                      setContaForm(next);
                      contaValidation.handleFieldChange('parcelas', next);
                    }}
                  />
                </Field>
                <Field
                  label={contaForm.forma === 'parcelado' ? 'Vencimento da 1ª parcela' : 'Vencimento'}
                  error={contaValidation.errorFor('vencimento')}
                >
                  <input
                    name="vencimento"
                    data-field="vencimento"
                    type="date"
                    required
                    className="inp"
                    value={contaForm.vencimento}
                    onBlur={() => contaValidation.handleFieldBlur('vencimento', contaForm)}
                    onChange={(e) => {
                      const next = { ...contaForm, vencimento: e.target.value };
                      setContaForm(next);
                      contaValidation.handleFieldChange('vencimento', next);
                    }}
                  />
                </Field>
              </div>
              {contaForm.vencimento && Number(contaForm.valor) > 0 && (
                <div className="rounded-lg p-3 ef-t12_5 space-y-1" style={{ background: 'var(--card2)', color: 'var(--ink2)' }}>
                  {splitInstallments(
                    Number(contaForm.valor),
                    contaForm.forma === 'parcelado' ? Math.max(2, Math.min(48, Number(contaForm.parcelas) || 2)) : 1
                  )
                    .slice(0, 6)
                    .map((value, index, values) => (
                      <div key={index} className="flex justify-between">
                        <span>
                          {values.length > 1
                            ? `Parcela ${index + 1}/${contaForm.parcelas} · ${formatDateBR(addMonthsISO(contaForm.vencimento, index))}`
                            : `À vista · ${formatDateBR(contaForm.vencimento)}`}
                        </span>
                        <b className="mono">{formatCurrency(value)}</b>
                      </div>
                    ))}
                </div>
              )}
              <FormActions
                loading={savingConta}
                onCancel={closeContaModal}
                label={editingContaId ? 'Salvar alterações' : 'Salvar conta'}
                v="primary"
              />
            </fieldset>
          </form>
        </Modal>
      )}
    </div>
  );
}
