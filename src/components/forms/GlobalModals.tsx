'use client';

import { usePresence } from '@/components/ui/usePresence';
import React, { useState, useEffect, useRef } from 'react';
import { Disc, History, X } from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import {
  BANDAS_PNEU,
  CATEGORIAS_MANUTENCAO,
  NIC_MULTIPLICADOR,
  TIPOS_COMBUSTIVEL,
  formatCurrency,
  formatDec,
  formatMaintenanceCategory,
  formatNumber,
  sameMaintenanceCategory,
  today,
} from '@/services/api';
import { getTireLimits, getTireRecapStyle } from '@/services/pneusService';
import {
  aplicarAjusteKm,
  calcularKmMovimentacao,
  calcularMovimentacaoComRodagem,
  rodagemDaInstalacao,
  cancelarMovimentacao,
  editarKmFinalMovimentacao,
  kmInicialDaProximaMovimentacao,
  registrarMovimentacao,
  ultimaMovimentacaoEditavel,
} from '@/services/pneuKmService';
import { getVeiculoStatusTone } from '@/services/statusTones';
import { sincronizarDespesaAbastecimento } from '@/services/viagensService';
import { formatDateBR } from '@/services/financeiroLocal';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL_MS } from '@/lib/queryCache';
import { fetchVeiculoHistorico } from '@/services/paginatedApi';
import {
  ehNic,
  gerarCodigoMulta,
  multasVinculaveis,
  normPlaca,
} from '@/services/multasService';
import {
  cmpFuel,
  computeFuelMedias,
  getVehicleChassisSlots,
  odometerFrom,
  vehicleLaunchKms,
} from '@/services/veiculosService';
import {
  Btn,
  Chip,
  Drawer,
  Empty,
  Field,
  FormActions,
  FormErrorBanner,
  Modal,
  Pagination,
  Plate,
  SectionHead,
} from '@/components/ui';
import { useFormValidation } from '@/hooks/useFormValidation';
import {
  normalizeMaintenanceCategory,
  validateChassi,
  validateDecimal,
  validateEixos,
  validateInteger,
  validateIsoDate,
  validateMaintenanceCategory,
  validatePaymentPlanFields,
  validatePlaca,
  validateRenavam,
  validateRequiredText,
  validateUf,
} from '@/lib/validation';
import { useRouter } from 'next/navigation';
import type {
  Multa,
  Pneu,
  PagamentoPlano,
  StatusMulta,
  TipoCombustivel,
  TipoManutencao,
  TipoOperacaoPneu,
} from '@/types/frotawise';

export const GlobalModals: React.FC = () => {
  const router = useRouter();
  const { usuario, capabilities, revalidarSessao } = useAuth();
  const {
    company,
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
    pagamentos,
    setPagamentos,
    showToast,
    setPendingConfirmation,
    tireAlerts,
    selectedChassisVehicleId,
    setSelectedChassisVehicleId,
    setSelectedTireForActionId,
    tireActionModal,
    setTireActionModal,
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
    showMaintenanceModal,
    setShowMaintenanceModal,
    editingMaintId,
    setEditingMaintId,
    maintenancePrefill,
    setMaintenancePrefill,
    showFineModal,
    setShowFineModal,
    editingFineId,
    setEditingFineId,
    showFuelModal,
    setShowFuelModal,
    editingFuelId,
    setEditingFuelId,
    syncOdometers,
    liveMode, ensureFullDataLoaded, runLiveMutation,
  } = useEstoquePneus();

  useEffect(() => {
    if (liveMode && (showFuelModal || showFineModal || showMaintenanceModal)) {
      void ensureFullDataLoaded().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode, showFuelModal, showFineModal, showMaintenanceModal]);
  const presentVehicle = usePresence(showVehicleModal, 160);
  const presentTire = usePresence(showTireModal, 160);
  const presentMaintenance = usePresence(showMaintenanceModal, 160);
  const presentFuel = usePresence(showFuelModal, 160);
  const presentFine = usePresence(showFineModal, 160);


  // Helper único; dados só são atualizados após confirmação do FastAPI.
  const companyVehicleCount = liveMode && usuario?.veiculosEmpresa != null ? Math.max(usuario.veiculosEmpresa, vehicles.length) : vehicles.length;
  const companyVehicleLimit = liveMode ? (usuario?.limiteVeiculosEmpresa ?? null) : null;
  const companyLimitReached = companyVehicleLimit !== null && companyVehicleCount >= companyVehicleLimit;
  const awaitLive = runLiveMutation;
  const [actionKmInput, setActionKmInput] = useState('');
  const [actionObsInput, setActionObsInput] = useState('');
  const [actionStockLocInput, setActionStockLocInput] = useState('Prateleira A-01');
  const [actionBandaInput, setActionBandaInput] = useState('');
  const [actionFornecedorInput, setActionFornecedorInput] = useState('');
  const [actionValorInput, setActionValorInput] = useState('');
  const [actionKmVeiculoInput, setActionKmVeiculoInput] = useState('');
  const [actionKmVeiculoEdited, setActionKmVeiculoEdited] = useState(false);
  // Chave de idempotência da movimentação: nova a cada abertura do modal.
  const [actionMovId, setActionMovId] = useState('');
  const movimentosEnviados = useRef(new Set<string>());
  const [historyEdit, setHistoryEdit] = useState<{ id: string; kmFinal: string } | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [vehicleDetailFilter, setVehicleDetailFilter] = useState<'all' | 'm' | 'f' | 'a' | 'v'>('all');
  const [vehicleDetailPage, setVehicleDetailPage] = useState(1);
  useEffect(() => {
    setVehicleDetailFilter('all');
    setVehicleDetailPage(1);
  }, [detailVehicleId]);
  useEffect(() => {
    setVehicleDetailPage(1);
  }, [vehicleDetailFilter]);
  useEffect(() => {
    setHistoryPage(1);
  }, [historyModalTire?.id]);

  const vehicleHistoryQuery = useCachedQuery({
    resource: `veiculos:historico:${detailVehicleId ?? ''}`,
    params: { tipo: vehicleDetailFilter, page: vehicleDetailPage, pageSize: 15 },
    domains: ['vehicles', 'tires', 'maintenances', 'fines', 'fuelings', 'trips'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: Boolean(liveMode && detailVehicleId),
    fetcher: (signal) =>
      fetchVeiculoHistorico(detailVehicleId!, { tipo: vehicleDetailFilter, page: vehicleDetailPage, pageSize: 15 }, signal),
    errorFallback: 'Não foi possível carregar o histórico deste veículo.',
  });

  type TireActionDraft = {
    actionKmInput: string;
    actionKmVeiculoInput: string;
    actionBandaInput: string;
    actionFornecedorInput: string;
    actionValorInput: string;
    actionStockLocInput: string;
    actionObsInput: string;
  };

  const tireActionValidation = useFormValidation<TireActionDraft>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (!tireActionModal) return errs;
      const { tire, targetAction, targetVehicleId } = tireActionModal;
      const tireNow = tireActionModal.onStage ? tire : tires.find((t) => t.id === tire.id) ?? tire;
      const kmInicial = kmInicialDaProximaMovimentacao(tireNow);
      if (draft.actionKmInput !== '') {
        const kmFinal = Number(draft.actionKmInput);
        const calc = calcularKmMovimentacao(kmInicial, kmFinal);
        if (!Number.isSafeInteger(kmFinal) || (calc.ok && calc.km > 10_000_000)) errs.actionKmInput = 'Informe um KM inteiro dentro do limite de 10.000.000 km por movimentação.';
        if (!calc.ok) errs.actionKmInput = calc.erro;
      }
      const veiculoId =
        targetAction === 'Mount' ? targetVehicleId || tireNow.veiculoAtualId : tireNow.veiculoAtualId;
      const veiculo = vehicles.find((v) => v.id === veiculoId);
      if (draft.actionKmVeiculoInput !== '') {
        const kmVeicErr = validateInteger(draft.actionKmVeiculoInput, {
          min: 0,
          label: 'KM do veículo',
        });
        if (kmVeicErr) {
          errs.actionKmVeiculoInput = kmVeicErr;
        } else if (veiculo && Number(draft.actionKmVeiculoInput) < (Number(veiculo.kmAtual) || 0)) {
          errs.actionKmVeiculoInput = `O hodômetro não pode ser inferior ao último valor registrado (${formatNumber(veiculo.kmAtual)} km).`;
        }
      }
      if (targetAction === 'Recapar') {
        const bandaErr = validateRequiredText(draft.actionBandaInput, 'Selecione o tipo de banda.');
        if (bandaErr) errs.actionBandaInput = bandaErr;
        const fornErr = validateRequiredText(
          draft.actionFornecedorInput,
          'Informe o fornecedor da reforma.'
        );
        if (fornErr) errs.actionFornecedorInput = fornErr;
        const valErr = validateDecimal(draft.actionValorInput, {
          min: 0,
          label: 'Valor da reforma',
        });
        if (valErr) errs.actionValorInput = valErr;
      }
      return errs;
    },
    {
      fieldOrder: [
        'actionKmInput',
        'actionKmVeiculoInput',
        'actionStockLocInput',
        'actionBandaInput',
        'actionFornecedorInput',
        'actionValorInput',
        'actionObsInput',
      ],
      fieldAliases: {
        kmRodados: 'actionKmInput',
        kmFinal: 'actionKmInput',
        kmVeiculo: 'actionKmVeiculoInput',
        localEstoque: 'actionStockLocInput',
        tipoBanda: 'actionBandaInput',
        fornecedor: 'actionFornecedorInput',
        valor: 'actionValorInput',
        obs: 'actionObsInput',
      },
    }
  );

  const currentTireActionDraft = (overrides?: Partial<TireActionDraft>): TireActionDraft => ({
    actionKmInput,
    actionKmVeiculoInput,
    actionBandaInput,
    actionFornecedorInput,
    actionValorInput,
    actionStockLocInput,
    actionObsInput,
    ...overrides,
  });

  useEffect(() => {
    tireActionValidation.resetValidation();
    if (tireActionModal) {
      setActionMovId(`mov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const currentVehicleId = tireActionModal.targetAction === 'Mount' ? tireActionModal.targetVehicleId : tireActionModal.tire.veiculoAtualId;
      const currentVehicle = vehicles.find((vehicle) => vehicle.id === currentVehicleId);
      setActionKmVeiculoInput(tireActionModal.initialDetails?.kmVeiculo?.toString() ?? (currentVehicle ? String(currentVehicle.kmAtual || 0) : ''));
      setActionKmVeiculoEdited(false);
      setActionKmInput(tireActionModal.initialDetails?.kmFinal?.toString() ?? '');
      setActionObsInput(tireActionModal.initialDetails?.obs ?? '');
      setActionStockLocInput((tireActionModal.initialDetails?.localEstoque ?? tireActionModal.tire.localEstoque) || 'Prateleira A-01');
      setActionBandaInput(tireActionModal.tire.tipoBanda || '');
      setActionFornecedorInput('');
      setActionValorInput('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tireActionModal]);

  const emptyVehicle = { placa: '', uf: 'SP', modelo: '', categoria: '', eixos: '3', kmAtual: '', renavam: '', chassi: '', centroCustoId: '' };
  const [vehicleForm, setVehicleForm] = useState(emptyVehicle);

  const vehicleValidation = useFormValidation<typeof emptyVehicle>(
    (draft) => {
      const errs: Record<string, string> = {};
      const placaErr = validatePlaca(draft.placa);
      if (placaErr) errs.placa = placaErr;
      const ufErr = validateUf(draft.uf, false);
      if (ufErr) errs.uf = ufErr;
      const catErr = validateRequiredText(draft.categoria, 'Informe a categoria do veículo.');
      if (catErr) errs.categoria = catErr;
      const renavamErr = validateRenavam(draft.renavam);
      if (renavamErr) errs.renavam = renavamErr;
      const chassiErr = validateChassi(draft.chassi);
      if (chassiErr) errs.chassi = chassiErr;
      const eixosErr = validateEixos(draft.eixos);
      if (eixosErr) errs.eixos = eixosErr;
      const kmErr = validateInteger(draft.kmAtual, { min: 0, label: 'Hodômetro atual' });
      if (kmErr) errs.kmAtual = kmErr;
      if (draft.centroCustoId) {
        const cc = (company.centrosCusto || []).find((c) => c.id === draft.centroCustoId && c.ativo);
        if (!cc) errs.centroCustoId = 'Selecione um Centro de Custo válido.';
      }
      return errs;
    },
    {
      fieldOrder: ['placa', 'uf', 'categoria', 'modelo', 'renavam', 'chassi', 'centroCustoId', 'eixos', 'kmAtual'],
    }
  );

  const closeVehicleModal = () => {
    setShowVehicleModal(false);
    setVehicleForm(emptyVehicle);
    vehicleValidation.resetValidation();
  };

  const updateVehicleField = <K extends keyof typeof emptyVehicle>(field: K, value: (typeof emptyVehicle)[K]) => {
    const next = { ...vehicleForm, [field]: value };
    setVehicleForm(next);
    vehicleValidation.handleFieldChange(String(field), next);
  };

  const emptyTire = {
    fogo: '',
    marca: '',
    medida: '295/80 R22.5',
    sulcoMm: '15',
    recapagens: '0',
    kmInicial: '0',
    localEstoque: 'Prateleira A-01',
  };
  const [tireForm, setTireForm] = useState(emptyTire);

  const tireValidation = useFormValidation<typeof emptyTire>(
    (draft) => {
      const errs: Record<string, string> = {};
      const fogoErr = validateRequiredText(draft.fogo, 'Informe o número de fogo do pneu.');
      if (fogoErr) errs.fogo = fogoErr;
      const marcaErr = validateRequiredText(draft.marca, 'Informe a marca/modelo do pneu.');
      if (marcaErr) errs.marca = marcaErr;
      const sulcoErr = validateDecimal(draft.sulcoMm, {
        required: true,
        min: 0,
        max: 999,
        label: 'Sulco (mm)',
        requiredMessage: 'Informe o sulco (mm) do pneu.',
      });
      if (sulcoErr) errs.sulcoMm = sulcoErr;
      const recapErr = validateInteger(draft.recapagens, {
        required: true,
        min: 0,
        label: 'Recapagens',
        requiredMessage: 'Informe a quantidade de recapagens.',
      });
      if (recapErr) errs.recapagens = recapErr;
      const kmErr = validateInteger(draft.kmInicial, {
        min: 0,
        label: editingTireId ? 'KM acumulado' : 'KM inicial',
      });
      if (kmErr) errs.kmInicial = kmErr;
      return errs;
    },
    { fieldOrder: ['fogo', 'medida', 'marca', 'sulcoMm', 'recapagens', 'kmInicial', 'localEstoque'] }
  );

  const updateTireField = <K extends keyof typeof emptyTire>(field: K, value: (typeof emptyTire)[K]) => {
    const next = { ...tireForm, [field]: value };
    setTireForm(next);
    tireValidation.handleFieldChange(String(field), next);
  };

  useEffect(() => {
    if (showTireModal && editingTireId) {
      const t = tires.find((x) => x.id === editingTireId);
      if (t) {
        tireValidation.resetValidation();
        setTireForm({
          fogo: t.fogo,
          marca: t.marca,
          medida: t.medida,
          sulcoMm: String(t.sulcoMm),
          recapagens: String(t.recapagens),
          kmInicial: String(t.kmTotal),
          localEstoque: t.localEstoque || '',
        });
      }
    } else if (!showTireModal) {
      setTireForm(emptyTire);
      tireValidation.resetValidation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTireModal, editingTireId, tires]);

  const emptyMaint = () => ({
    integrarFinanceiro: false,
    pgForma: 'avista' as 'avista' | 'parcelado',
    pgMeio: 'Boleto',
    pgParcelas: '2',
    pgVenc: '',
    osNumero: '',
    veiculoId: '',
    tipo: 'Preventiva' as TipoManutencao,
    categoria: '',
    peca: '',
    km: '',
    descricao: '',
    fornecedor: '',
    data: today(),
    valor: '',
  });
  const [maintenanceForm, setMaintenanceForm] = useState(emptyMaint());

  const maintValidation = useFormValidation<ReturnType<typeof emptyMaint>>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (!draft.veiculoId) errs.veiculoId = 'Selecione um veículo.';
      if (draft.tipo === 'Pneus / Recapagem' && !editingMaintId) {
        errs.tipo = 'Pneus e recapagens são lançados em Pneus e estoque, pelas movimentações do pneu.';
      }
      const catErr = validateMaintenanceCategory(draft.categoria);
      if (catErr) errs.categoria = catErr;
      const kmErr = validateInteger(draft.km, {
        required: true,
        min: 0,
        label: 'KM do veículo',
        requiredMessage: 'Informe a quilometragem do veículo nesta manutenção.',
      });
      if (kmErr) {
        errs.km = kmErr;
      } else if (draft.veiculoId && !(liveMode && editingMaintId)) {
        const veh = vehicles.find((v) => v.id === draft.veiculoId);
        if (liveMode) {
          if (veh && Number(draft.km) < (Number(veh.kmAtual) || 0)) {
            errs.km = `O hodômetro não pode ser inferior ao último valor registrado (${formatNumber(veh.kmAtual)} km).`;
          }
        } else {
          const chk = checkMaintenanceKm(draft, editingMaintId);
          if (chk.erro) errs.km = chk.erro;
        }
      }
      const descErr = validateRequiredText(draft.descricao, 'Informe a descrição do serviço.');
      if (descErr) errs.descricao = descErr;
      const dataErr = validateIsoDate(draft.data, { required: true });
      if (dataErr) errs.data = dataErr;
      const valorErr = validateDecimal(draft.valor, {
        required: true,
        min: 0,
        label: 'Valor',
        requiredMessage: 'Informe o valor da manutenção.',
      });
      if (valorErr) errs.valor = valorErr;
      if (draft.integrarFinanceiro) {
        const pgErrs = validatePaymentPlanFields({
          integrarFinanceiro: true,
          pgForma: draft.pgForma,
          pgParcelas: draft.pgParcelas,
          pgVenc: draft.pgVenc,
          data: draft.data,
        });
        if (pgErrs.pgParcelas) errs.pgParcelas = pgErrs.pgParcelas;
        if (pgErrs.pgVenc) errs.pgVenc = pgErrs.pgVenc;
      }
      return errs;
    },
    {
      fieldOrder: [
        'veiculoId',
        'osNumero',
        'tipo',
        'categoria',
        'km',
        'peca',
        'descricao',
        'fornecedor',
        'data',
        'valor',
        'pgParcelas',
        'pgVenc',
      ],
      fieldAliases: {
        'planoPagamento.parcelas': 'pgParcelas',
        'planoPagamento.vencimento': 'pgVenc',
        'planoPagamento.forma': 'pgForma',
        parcelas: 'pgParcelas',
        vencimento: 'pgVenc',
      },
    }
  );

  const updateMaintField = <K extends keyof ReturnType<typeof emptyMaint>>(
    field: K,
    value: ReturnType<typeof emptyMaint>[K],
    related?: string[]
  ) => {
    const next = { ...maintenanceForm, [field]: value };
    setMaintenanceForm(next);
    maintValidation.handleFieldChange(String(field), next, related);
  };

  useEffect(() => {
    if (showMaintenanceModal && editingMaintId) {
      const m = maintenances.find((x) => x.id === editingMaintId);
      if (m) {
        maintValidation.resetValidation();
        setMaintenanceForm({
          osNumero: m.osNumero || '',
          veiculoId: m.veiculoId,
          tipo: m.tipo,
          categoria: formatMaintenanceCategory(m.categoria),
          peca: m.peca || '',
          km: m.km !== null && m.km !== undefined ? String(m.km) : '',
          descricao: m.descricao || '',
          fornecedor: m.fornecedor || '',
          data: m.data,
          valor: String(m.valor),
          integrarFinanceiro: m.integrarFinanceiro !== false,
          pgForma: pagamentos.find((p) => p.origem === 'manutencao' && p.origemId === m.id)?.forma || 'avista',
          pgMeio: pagamentos.find((p) => p.origem === 'manutencao' && p.origemId === m.id)?.meioPagamento || 'Boleto',
          pgParcelas: String(pagamentos.find((p) => p.origem === 'manutencao' && p.origemId === m.id)?.parcelas || 2),
          pgVenc: pagamentos.find((p) => p.origem === 'manutencao' && p.origemId === m.id)?.vencimento || m.data,
        });
      }
    } else if (showMaintenanceModal && maintenancePrefill) {
      maintValidation.resetValidation();
      setMaintenanceForm((prev) => ({
        ...prev,
        veiculoId: maintenancePrefill.veiculoId ?? prev.veiculoId,
        categoria: maintenancePrefill.categoria ? formatMaintenanceCategory(maintenancePrefill.categoria) : prev.categoria,
        peca: maintenancePrefill.peca ?? prev.peca,
        tipo: maintenancePrefill.tipo ?? prev.tipo,
      }));
      setMaintenancePrefill(null);
    } else if (!showMaintenanceModal) {
      setMaintenanceForm(emptyMaint());
      maintValidation.resetValidation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMaintenanceModal, editingMaintId, maintenancePrefill, maintenances, pagamentos, setMaintenancePrefill]);

  const emptyFine = () => ({
    integrarFinanceiro: false,
    pgForma: 'avista' as 'avista' | 'parcelado',
    pgMeio: 'Boleto',
    pgParcelas: '2',
    pgVenc: '',
    ait: '',
    veiculoId: '',
    motivo: '',
    identificado: true,
    motorista: '',
    status: 'Pendente' as StatusMulta,
    data: today(),
    pontos: '4',
    valor: '',
    tipoLancamento: 'Multa' as 'Multa' | 'NIC',
    multaOrigemId: '',
    buscaOrigem: '',
  });
  const [fineForm, setFineForm] = useState(emptyFine());

  const fineValidation = useFormValidation<ReturnType<typeof emptyFine>>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (draft.tipoLancamento === 'NIC') {
        const original = fines.find((f) => f.id === draft.multaOrigemId && !ehNic(f));
        if (!editingFineId && (!original || (draft.veiculoId && original.veiculoId !== draft.veiculoId))) {
          errs.multaOrigemId = 'Selecione a multa original do mesmo veículo para vincular esta NIC.';
        }
      }
      if (!draft.veiculoId) errs.veiculoId = 'Selecione um veículo.';
      const motivoErr = validateRequiredText(draft.motivo, 'Informe o motivo da infração.');
      if (motivoErr) errs.motivo = motivoErr;
      if (draft.identificado && draft.tipoLancamento !== 'NIC') {
        const motErr = validateRequiredText(draft.motorista, 'Informe o nome do motorista.');
        if (motErr) errs.motorista = motErr;
        const ptsErr = validateInteger(draft.pontos, {
          required: true,
          min: 0,
          label: 'Pontos',
          requiredMessage: 'Informe a pontuação da multa.',
        });
        if (ptsErr) errs.pontos = ptsErr;
      }
      const dataErr = validateIsoDate(draft.data, { required: true });
      if (dataErr) errs.data = dataErr;
      const valErr = validateDecimal(draft.valor, {
        required: true,
        ...(draft.tipoLancamento === 'NIC' ? { gt: 0 } : { min: 0 }),
        label: draft.tipoLancamento === 'NIC' ? 'Valor da NIC' : 'Valor',
        requiredMessage:
          draft.tipoLancamento === 'NIC' ? 'Informe o valor da NIC.' : 'Informe o valor da multa.',
      });
      if (valErr) errs.valor = valErr;
      if (draft.integrarFinanceiro) {
        const pgErrs = validatePaymentPlanFields({
          integrarFinanceiro: true,
          pgForma: draft.pgForma,
          pgParcelas: draft.pgParcelas,
          pgVenc: draft.pgVenc,
          data: draft.data,
        });
        if (pgErrs.pgParcelas) errs.pgParcelas = pgErrs.pgParcelas;
        if (pgErrs.pgVenc) errs.pgVenc = pgErrs.pgVenc;
      }
      return errs;
    },
    {
      fieldOrder: [
        'multaOrigemId',
        'veiculoId',
        'ait',
        'status',
        'motivo',
        'motorista',
        'data',
        'pontos',
        'valor',
        'pgParcelas',
        'pgVenc',
      ],
      fieldAliases: {
        valorOriginal: 'valor',
        'planoPagamento.parcelas': 'pgParcelas',
        'planoPagamento.vencimento': 'pgVenc',
        'planoPagamento.forma': 'pgForma',
        parcelas: 'pgParcelas',
        vencimento: 'pgVenc',
      },
    }
  );

  const updateFineField = <K extends keyof ReturnType<typeof emptyFine>>(
    field: K,
    value: ReturnType<typeof emptyFine>[K],
    related?: string[]
  ) => {
    const next = { ...fineForm, [field]: value };
    setFineForm(next);
    fineValidation.handleFieldChange(String(field), next, related);
  };

  useEffect(() => {
    if (showFineModal && editingFineId) {
      const f = fines.find((x) => x.id === editingFineId);
      if (f) {
        fineValidation.resetValidation();
        setFineForm({
          ait: f.ait || '',
          veiculoId: f.veiculoId,
          motivo: f.motivo || '',
          identificado: f.identificado !== false,
          motorista: f.identificado === false ? '' : f.motorista || '',
          status: f.status,
          data: f.data,
          pontos: String(f.pontos ?? 4),
          valor: String(ehNic(f) ? f.valor : f.valorOriginal ?? f.valor),
          tipoLancamento: ehNic(f) ? 'NIC' : 'Multa',
          multaOrigemId: f.multaOrigemId || '',
          buscaOrigem: '',
          integrarFinanceiro: f.integrarFinanceiro !== false,
          pgForma: pagamentos.find((p) => p.origem === 'multa' && p.origemId === f.id)?.forma || 'avista',
          pgMeio: pagamentos.find((p) => p.origem === 'multa' && p.origemId === f.id)?.meioPagamento || 'Boleto',
          pgParcelas: String(pagamentos.find((p) => p.origem === 'multa' && p.origemId === f.id)?.parcelas || 2),
          pgVenc: pagamentos.find((p) => p.origem === 'multa' && p.origemId === f.id)?.vencimento || f.data,
        });
      }
    } else if (!showFineModal) {
      setFineForm(emptyFine());
      fineValidation.resetValidation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFineModal, editingFineId, fines, pagamentos]);

  const emptyFuel = () => ({
    veiculoId: '',
    tipo: 'Diesel' as TipoCombustivel,
    data: today(),
    litros: '',
    valorUnit: '',
    km: '',
    fornecedor: '',
    viagemId: '',
  });
  const [fuelForm, setFuelForm] = useState(emptyFuel());

  const fuelValidation = useFormValidation<ReturnType<typeof emptyFuel>>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (!draft.veiculoId) errs.veiculoId = 'Selecione o veículo abastecido.';
      const dataErr = validateIsoDate(draft.data, { required: true });
      if (dataErr) errs.data = dataErr;
      const litrosErr = validateDecimal(draft.litros, {
        required: true,
        gt: 0,
        label: 'Litros',
        requiredMessage: 'Informe a quantidade de litros.',
      });
      if (litrosErr) errs.litros = litrosErr;
      const unitErr = validateDecimal(draft.valorUnit, {
        required: true,
        ...(liveMode ? { min: 0 } : { gt: 0 }),
        label: 'Valor unitário',
        requiredMessage: 'Informe o valor unitário.',
      });
      if (unitErr) errs.valorUnit = unitErr;
      const kmErr = validateInteger(draft.km, {
        required: true,
        min: 0,
        label: 'KM do veículo',
        requiredMessage: 'Informe a quilometragem do veículo neste abastecimento.',
      });
      if (kmErr) {
        errs.km = kmErr;
      } else if (draft.veiculoId && !(liveMode && editingFuelId)) {
        const veh = vehicles.find((v) => v.id === draft.veiculoId);
        if (liveMode) {
          if (veh && Number(draft.km) < (Number(veh.kmAtual) || 0)) {
            errs.km = `O hodômetro não pode ser inferior ao último valor registrado (${formatNumber(veh.kmAtual)} km).`;
          }
        } else {
          const chk = checkFuelKm(draft, editingFuelId);
          if (chk.erro) errs.km = chk.erro;
        }
      }
      return errs;
    },
    {
      fieldOrder: ['veiculoId', 'viagemId', 'tipo', 'data', 'litros', 'valorUnit', 'km', 'fornecedor'],
    }
  );

  const updateFuelField = <K extends keyof ReturnType<typeof emptyFuel>>(
    field: K,
    value: ReturnType<typeof emptyFuel>[K],
    related?: string[]
  ) => {
    const next = { ...fuelForm, [field]: value };
    setFuelForm(next);
    fuelValidation.handleFieldChange(String(field), next, related);
  };

  useEffect(() => {
    if (showFuelModal && editingFuelId) {
      const f = fuelings.find((x) => x.id === editingFuelId);
      if (f) {
        fuelValidation.resetValidation();
        setFuelForm({
          veiculoId: f.veiculoId,
          tipo: f.tipo,
          data: f.data,
          litros: String(f.litros),
          valorUnit: String(f.valorUnit),
          km: String(f.km),
          fornecedor: f.fornecedor || '',
          viagemId: f.viagemId || '',
        });
      }
    } else if (!showFuelModal) {
      setFuelForm(emptyFuel());
      fuelValidation.resetValidation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFuelModal, editingFuelId, fuelings]);

  const closeTireModal = () => {
    setShowTireModal(false);
    setEditingTireId(null);
    setTireForm(emptyTire);
    tireValidation.resetValidation();
  };

  const closeMaintenanceModal = () => {
    setShowMaintenanceModal(false);
    setEditingMaintId(null);
    setMaintenanceForm(emptyMaint());
    maintValidation.resetValidation();
  };

  const closeFineModal = () => {
    setShowFineModal(false);
    setEditingFineId(null);
    setFineForm(emptyFine());
    fineValidation.resetValidation();
  };

  const closeFuelModal = () => {
    setShowFuelModal(false);
    setEditingFuelId(null);
    setFuelForm(emptyFuel());
    fuelValidation.resetValidation();
  };

  const upsertPaymentPlan = (origem: PagamentoPlano['origem'], origemId: string, form: { pgForma: 'avista' | 'parcelado'; pgMeio?: string; pgParcelas: string; pgVenc: string }, data: string) => {
    const parcelado = form.pgForma === 'parcelado';
    const parcelas = parcelado ? Math.round(Number(form.pgParcelas)) : 1;
    const atual = pagamentos.find((p) => p.origem === origem && p.origemId === origemId);
    const next: PagamentoPlano = {
      id: atual?.id || `pg-${Date.now()}`,
      origem,
      origemId,
      forma: parcelado ? 'parcelado' : 'avista',
      meioPagamento: form.pgMeio || 'Boleto',
      parcelas,
      vencimento: form.pgVenc || data,
      pagas: Object.fromEntries(Object.entries(atual?.pagas || {}).filter(([index]) => Number(index) < parcelas)),
    };
    setPagamentos((prev) => {
      const index = prev.findIndex((p) => p.origem === origem && p.origemId === origemId);
      if (index < 0) return [...prev, next];
      return prev.map((p, i) => (i === index ? next : p));
    });
  };

  const removePaymentPlan = (origem: PagamentoPlano['origem'], origemId: string) => {
    setPagamentos((prev) => prev.filter((p) => !(p.origem === origem && p.origemId === origemId)));
  };

  const paymentTerms = (form: typeof maintenanceForm | typeof fineForm) => form.integrarFinanceiro ? {
    forma: form.pgForma,
    meioPagamento: form.pgMeio || 'Boleto',
    parcelas: form.pgForma === 'parcelado' ? Number(form.pgParcelas) : 1,
    vencimento: form.pgVenc || form.data,
  } : null;

  const sufixoKm = (mud: string[]) =>
    mud.length ? ` Hodômetro ajustado (${mud.join('; ')}).` : '';

  /** Leitura derivada do modal de movimentação (KM inicial vem sempre do próprio pneu). */
  const tireActionInfo = () => {
    if (!tireActionModal) return null;
    const { tire, targetAction, targetVehicleId } = tireActionModal;
    const tireNow = tireActionModal.onStage ? tire : tires.find((t) => t.id === tire.id) ?? tire;
    const kmInicial = kmInicialDaProximaMovimentacao(tireNow);
    const kmFinal = actionKmInput === '' ? null : Number(actionKmInput);
    const veiculoId = targetAction === 'Mount' ? (targetVehicleId || tireNow.veiculoAtualId) : tireNow.veiculoAtualId;
    const veiculo = vehicles.find((v) => v.id === veiculoId);
    const reading = actionKmVeiculoInput === '' ? veiculo?.kmAtual ?? 0 : Number(actionKmVeiculoInput);
    const settle = !!tireActionModal.internalMove || ['Estocar', 'Recapar', 'Sucatear'].includes(targetAction);
    const calc = calcularMovimentacaoComRodagem(tireNow, kmFinal, reading, settle);
    const mileage = rodagemDaInstalacao(tireNow, reading);
    return { tireNow, kmInicial, kmFinal, calc, veiculo, mileage, settle };
  };

  const applyTireOperation = (
    t: Pneu,
    action: TipoOperacaoPneu,
    targetVehicleId: string,
    targetSlotCode: string
  ): Pneu => {
    if (action === 'Mount')
      return {
        ...t,
        classificacao: 'Rodando',
        veiculoAtualId: targetVehicleId,
        posicaoAtual: targetSlotCode,
        localEstoque: '',
      };
    if (action === 'Estocar')
      return {
        ...t,
        classificacao: 'Estocar',
        veiculoAtualId: '',
        posicaoAtual: '',
        localEstoque: actionStockLocInput || 'Almoxarifado Geral',
      };
    if (action === 'Recapar') {
      const maxExistingCiclo = Math.max(0, ...(t.reformas || []).map((r) => Number(r.ciclo) || 0));
      const nextRecapCount = Math.max(Number(t.recapagens) || 0, maxExistingCiclo) + 1;
      return {
        ...t,
        recapagens: nextRecapCount,
        classificacao: 'Recapar',
        veiculoAtualId: '',
        posicaoAtual: '',
        localEstoque: 'Em Recapadora Externa',
        tipoBanda: actionBandaInput,
        reformas: [
          ...(t.reformas || []),
          {
            id: 'r-' + Date.now(),
            data: today(),
            ciclo: nextRecapCount,
            tipoBanda: actionBandaInput,
            fornecedor: actionFornecedorInput.trim(),
            valor: Number(actionValorInput) || 0,
          },
        ],
      };
    }
    if (action === 'Sucatear')
      return {
        ...t,
        classificacao: 'Sucatear',
        veiculoAtualId: '',
        posicaoAtual: '',
        localEstoque: 'Baixa / Sucata',
      };
    return t;
  };

  const handleConfirmTireOperation = (e: React.FormEvent) => {
    e.preventDefault();
    const info = tireActionInfo();
    if (!tireActionModal || !info) return;
    const { tire, targetAction, targetVehicleId, targetSlotCode } = tireActionModal;
    const { tireNow, kmInicial, kmFinal, calc, veiculo } = info;
    if (targetAction === 'Recapar' && tireNow.classificacao === 'Recapar' && tireNow.reformas?.length) {
      const msg = 'Conclua a recapagem em andamento antes de enviar o pneu novamente.';
      tireActionValidation.setFormError(msg);
      showToast(msg, 'warning');
      return;
    }
    const draft = currentTireActionDraft();
    if (!tireActionValidation.validateAll(draft)) {
      showToast('Corrija os campos destacados antes de confirmar.', 'error');
      return;
    }
    if (!calc.ok) {
      tireActionValidation.setFieldError('actionKmInput', calc.erro);
      showToast(calc.erro, 'error');
      return;
    }
    const kmVeic = actionKmVeiculoInput === '' ? null : Number(actionKmVeiculoInput);

    if (tireActionModal.onStage) {
      setTireActionModal(null);
      tireActionModal.onStage({ kmFinal, kmVeiculo: kmVeic, obs: actionObsInput, localEstoque: actionStockLocInput });
      return;
    }

    if (liveMode) {
      // Contrato do backend: kmRodados = KM final − KM inicial; kmVeiculo atualiza o hodômetro atomicamente.
      const vehicleReading = kmVeic === null || !veiculo ? {} : { kmVeiculo: kmVeic };
      void (async () => {
        const ok = await awaitLive('post', `/pneus/${tire.id}/operacao`, {
          targetAction, targetVehicleId: targetAction === 'Mount' ? targetVehicleId : null,
          targetSlotCode: targetAction === 'Mount' ? targetSlotCode : null,
          ...vehicleReading, kmRodados: kmFinal === null ? null : kmFinal - kmInicial,
          localEstoque: actionStockLocInput || 'Almoxarifado Geral', tipoBanda: actionBandaInput || null,
          fornecedor: actionFornecedorInput || null, valor: Math.max(0, Number(actionValorInput) || 0), obs: actionObsInput,
        }, 'Movimentação do pneu registrada.', true, actionMovId, {
          onError: (err) => {
            tireActionValidation.applyServerError(err);
          },
        });
        if (!ok) return;
        setTireActionModal(null); setSelectedTireForActionId(null);
      })();
      return;
    }

    // Duplo clique/novo envio da mesma movimentação: ignora (não soma KM duas vezes).
    if (movimentosEnviados.current.has(actionMovId)) return;
    movimentosEnviados.current.add(actionMovId);

    const currentVehicle = vehicles.find((v) => v.id === tireNow.veiculoAtualId);
    const targetVehicle = vehicles.find((v) => v.id === targetVehicleId);
    const refVeh = targetAction === 'Mount' ? (targetVehicle ?? currentVehicle) : currentVehicle;
    const mov = registrarMovimentacao(tireNow, {
      movId: actionMovId,
      tipo: targetAction,
      data: today(),
      kmFinal,
      placa: refVeh ? refVeh.placa : 'AVULSO',
      modelo: refVeh ? refVeh.modelo : 'Lançamento Manual',
      veiculoId: refVeh?.id,
      kmVeiculo: kmVeic,
      obs:
        actionObsInput.trim() ||
        (targetAction === 'AddKm'
          ? 'Lançamento de KM do pneu'
          : `Operação (${targetAction}) na posição ${tireNow.posicaoAtual || 'Estoque'}`),
    });
    if (mov.erro || mov.duplicada) {
      if (mov.erro) showToast(mov.erro, 'error');
      return;
    }
    // O KM entra no próprio pneu (inclusive estepe) por esta movimentação, em qualquer posição.
    const nextTires = tires.map((t) =>
      t.id === tire.id ? applyTireOperation(mov.tire, targetAction, targetVehicleId, targetSlotCode) : t
    );
    setTires(nextTires);
    const mud =
      kmVeic !== null && refVeh
        ? syncOdometers([refVeh.id], fuelings, maintenances, 'movimentação de pneu', trips, nextTires)
        : [];

    setSelectedTireForActionId(null);
    setTireActionModal(null);
    showToast(
      `Pneu Fogo #${tire.fogo} atualizado: ${formatNumber(kmInicial)} → ${formatNumber(
        calc.kmFinal
      )} km (+${formatNumber(calc.km)} km).` + sufixoKm(mud)
    );
  };

  const handleEditTireMovement = (tireId: string, movId: string) => {
    if (!historyEdit) return;
    const t = tires.find((x) => x.id === tireId);
    if (!t) return;
    const res = editarKmFinalMovimentacao(t, movId, Number(historyEdit.kmFinal));
    if (res.erro) {
      showToast(res.erro, 'error');
      return;
    }
    if (res.duplicada) {
      setHistoryEdit(null);
      return;
    }
    if (liveMode) {
      void awaitLive(
        'patch',
        `/pneus/${tireId}/historico/${movId}`,
        { kmRodados: res.kmMovimentacao ?? 0 },
        'Movimentação atualizada.'
      ).then((ok) => { if (ok) setHistoryEdit(null); });
      return;
    }
    const nextTires = tires.map((x) => (x.id === tireId ? res.tire : x));
    setTires(nextTires);
    const ids = Array.from(new Set((t.historicoVeiculos || []).map((h) => h.veiculoId).filter(Boolean) as string[]));
    const mud = syncOdometers(ids, fuelings, maintenances, 'edição de movimentação de pneu', trips, nextTires);
    setHistoryEdit(null);
    showToast(`Movimentação atualizada: pneu com ${formatNumber(res.tire.kmTotal)} km.` + sufixoKm(mud));
  };

  const handleCancelTireMovement = (tireId: string, movId: string) => {
    const t = tires.find((x) => x.id === tireId);
    if (!t) return;
    setPendingConfirmation({
      title: 'Cancelar movimentação de pneu?',
      description: 'A quilometragem desta movimentação será estornada. A posição atual do pneu não será alterada.',
      confirmLabel: 'Cancelar movimentação',
      action: () => {
        if (liveMode) {
          return awaitLive('post', `/pneus/${tireId}/historico/${movId}/cancelar`, undefined, 'Movimentação cancelada.');
        }
        const res = cancelarMovimentacao(t, movId, today());
        if (res.erro) { showToast(res.erro, 'error'); return; }
        const nextTires = tires.map(x => x.id === tireId ? res.tire : x);
        setTires(nextTires);
        const ids = Array.from(new Set((t.historicoVeiculos || []).map(h => h.veiculoId).filter(Boolean) as string[]));
        const mud = syncOdometers(ids, fuelings, maintenances, 'cancelamento de movimentação de pneu', trips, nextTires);
        showToast(`Movimentação cancelada: pneu volta a ${formatNumber(res.tire.kmTotal)} km.` + sufixoKm(mud));
      },
    });
  };

  const handleCreateVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (liveMode && companyLimitReached) {
      const msg = `Você atingiu o limite de ${companyVehicleLimit} veículos contratados. Para cadastrar mais equipamentos, entre em contato com a equipe FrotaWise.`;
      vehicleValidation.setFormError(msg);
      showToast(msg, 'error');
      return;
    }
    if (!vehicleValidation.validateAll(vehicleForm)) {
      showToast('Corrija os campos destacados antes de salvar o veículo.', 'error');
      return;
    }
    if (liveMode) {
      void awaitLive('post', '/veiculos', {
        placa: vehicleForm.placa.toUpperCase().trim(), uf: vehicleForm.uf.toUpperCase().trim() || 'MG',
        modelo: vehicleForm.modelo.trim() || vehicleForm.categoria.trim(),
        categoria: vehicleForm.categoria.trim(), eixos: Number(vehicleForm.eixos),
        renavam: vehicleForm.renavam.trim() ? vehicleForm.renavam.trim() : null,
        chassi: vehicleForm.chassi.trim() ? vehicleForm.chassi.trim() : null,
        centroCustoId: vehicleForm.centroCustoId || null,
        kmAtual: Math.max(0, Number(vehicleForm.kmAtual) || 0),
        kmBase: Math.max(0, Number(vehicleForm.kmAtual) || 0), status: 'Operando',
      }, 'Veículo cadastrado.', undefined, undefined, {
        onError: (err) => {
          vehicleValidation.applyServerError(err);
        },
      }).then(ok => {
        if (ok) {
          closeVehicleModal();
          void revalidarSessao();
        }
      });
      return;
    }
    const nv = {
      id: 'v-' + Date.now(),
      placa: vehicleForm.placa.toUpperCase().trim(),
      uf: vehicleForm.uf.toUpperCase().trim() || 'SP',
      modelo: vehicleForm.modelo.trim() || vehicleForm.categoria.trim(),
      categoria: vehicleForm.categoria.trim(),
      eixos: Math.max(2, Math.min(6, Number(vehicleForm.eixos) || 3)),
      renavam: vehicleForm.renavam.trim(),
      chassi: vehicleForm.chassi.trim(),
      centroCustoId: vehicleForm.centroCustoId || null,
      kmAtual: Number(vehicleForm.kmAtual) || 0,
      kmBase: Number(vehicleForm.kmAtual) || 0,
      status: 'Operando' as const,
    };
    setVehicles((p) => [...p, nv]);
    if (!selectedChassisVehicleId) setSelectedChassisVehicleId(nv.id);
    closeVehicleModal();
    showToast(`Veículo ${nv.placa} cadastrado!`);
  };

  const handleCreateTire = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tireValidation.validateAll(tireForm)) {
      showToast('Corrija os campos destacados antes de salvar o pneu.', 'error');
      return;
    }
    if (liveMode) {
      void awaitLive('post', '/pneus', {
        fogo: tireForm.fogo.toUpperCase().trim(), marca: tireForm.marca.trim(),
        medida: tireForm.medida.trim() || '295/80 R22.5',
        sulcoMm: Number(tireForm.sulcoMm), recapagens: Number(tireForm.recapagens),
        kmInicial: Math.max(0, Number(tireForm.kmInicial) || 0),
        localEstoque: tireForm.localEstoque || 'Prateleira A-01',
      }, 'Pneu cadastrado.', undefined, undefined, {
        onError: (err) => {
          tireValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeTireModal();});
      return;
    }
    const kmIni = Math.max(0, Number(tireForm.kmInicial) || 0);
    const nt = {
      id: 't-' + Date.now(),
      fogo: tireForm.fogo.toUpperCase().trim(),
      marca: tireForm.marca.trim(),
      medida: tireForm.medida.trim() || '295/80 R22.5',
      sulcoMm: Number(tireForm.sulcoMm) || 15,
      recapagens: Number(tireForm.recapagens) || 0,
      kmTotal: kmIni,
      classificacao: 'Estocar' as const,
      veiculoAtualId: '',
      posicaoAtual: '',
      localEstoque: tireForm.localEstoque || 'Prateleira A-01',
      historicoVeiculos:
        kmIni > 0
          ? [
              {
                id: 'h-' + Date.now(),
                placa: 'CADASTRO-INICIAL',
                modelo: 'Histórico Anterior',
                kmRodados: kmIni,
                tipo: 'Cadastro' as const,
                kmInicial: 0,
                kmFinal: kmIni,
                data: today(),
                obs: 'Quilometragem inicial no cadastro',
              },
            ]
          : [],
    };
    setTires((p) => [...p, nt]);
    closeTireModal();
    showToast(`Pneu Fogo #${nt.fogo} cadastrado no estoque!`);
  };

  const handleUpdateTire = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tireValidation.validateAll(tireForm)) {
      showToast('Corrija os campos destacados antes de salvar o pneu.', 'error');
      return;
    }
    if (liveMode) {
      const old = tires.find(t => t.id === editingTireId);
      if (!old) return;
      if (old.fogo !== tireForm.fogo.toUpperCase().trim() || old.recapagens !== Number(tireForm.recapagens) || old.kmTotal !== Number(tireForm.kmInicial)) {
        const msg = 'O número de fogo, as recapagens e o histórico de KM não podem ser alterados por aqui. Use as operações de pneu.';
        tireValidation.setFormError(msg);
        showToast(msg, 'warning');
        return;
      }
      void awaitLive('patch', `/pneus/${old.id}`, {
        marca: tireForm.marca.trim(), medida: tireForm.medida.trim(),
        sulcoMm: Number(tireForm.sulcoMm), localEstoque: tireForm.localEstoque,
      }, 'Pneu atualizado.', undefined, undefined, {
        onError: (err) => {
          tireValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeTireModal();});
      return;
    }
    setTires((p) =>
      p.map((t) =>
        t.id === editingTireId
          ? // Alteração manual do KM acumulado vira um lançamento de ajuste no histórico,
            // para o KM do pneu continuar igual à soma das suas movimentações.
            aplicarAjusteKm(
              {
                ...t,
                fogo: tireForm.fogo.toUpperCase().trim(),
                marca: tireForm.marca.trim(),
                medida: tireForm.medida.trim() || t.medida,
                sulcoMm: tireForm.sulcoMm === '' ? t.sulcoMm : Number(tireForm.sulcoMm),
                recapagens: Math.max(0, Number(tireForm.recapagens) || 0),
                localEstoque: tireForm.localEstoque.trim() || t.localEstoque,
              },
              Math.max(0, Number(tireForm.kmInicial) || 0),
              `aj-${Date.now()}`,
              today()
            )
          : t
      )
    );
    closeTireModal();
    showToast('Pneu atualizado!');
  };

  const checkMaintenanceKm = (form: typeof maintenanceForm, excludeId?: string | null) => {
    const veh = vehicles.find((v) => v.id === form.veiculoId);
    const km = Math.round(Number(form.km));
    if (!veh) return { erro: '', veh, km };
    if (form.km === '' || !Number.isFinite(km) || km < 0)
      return { erro: 'Informe a quilometragem do veículo nesta manutenção.', veh, km };
    const date = form.data;
    const daVeiculo = maintenances.filter((m) => m.veiculoId === veh.id && m.id !== excludeId);
    const baseOdo = excludeId
      ? odometerFrom(
          veh,
          vehicleLaunchKms(
            veh.id,
            fuelings,
            maintenances.filter((m) => m.id !== excludeId),
            trips,
            tires
          )
        )
      : Number(veh.kmAtual) || 0;
    const comKm = daVeiculo.filter(
      (m) => m.km !== null && m.km !== undefined && Number.isFinite(Number(m.km))
    );
    const prev = comKm
      .filter((m) => m.data <= date)
      .reduce<typeof comKm[0] | null>(
        (a, m) =>
          !a || m.data > a.data || (m.data === a.data && Number(m.km) > Number(a.km)) ? m : a,
        null
      );
    const next = comKm
      .filter((m) => m.data > date)
      .reduce<typeof comKm[0] | null>((a, m) => (!a || m.data < a.data ? m : a), null);
    const isLatest = daVeiculo.every((m) => m.data <= date);
    let erro = '';
    if (prev && km < Number(prev.km))
      erro = `KM menor que a manutenção anterior (${prev.osNumero}: ${formatNumber(
        prev.km || 0
      )} km em ${prev.data}).`;
    else if (next && km > Number(next.km))
      erro = `KM maior que a manutenção seguinte (${next.osNumero}: ${formatNumber(
        next.km || 0
      )} km em ${next.data}).`;
    else if (isLatest && km < baseOdo)
      erro = `KM menor que o hodômetro atual de ${veh.placa} (${formatNumber(baseOdo)} km).`;
    return { erro, veh, km };
  };

  const handleCreateMaintenance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintValidation.validateAll(maintenanceForm)) {
      showToast('Corrija os campos destacados antes de salvar a manutenção.', 'error');
      return;
    }
    const categoriaNorm = normalizeMaintenanceCategory(maintenanceForm.categoria);
    if (liveMode) {
      const item = {
        veiculoId: maintenanceForm.veiculoId, osNumero: maintenanceForm.osNumero.trim(),
        tipo: maintenanceForm.tipo, categoria: categoriaNorm,
        peca: maintenanceForm.peca.trim(), km: maintenanceForm.km === '' ? null : Number(maintenanceForm.km),
        descricao: maintenanceForm.descricao.trim(),
        fornecedor: maintenanceForm.fornecedor.trim() || 'Oficina Credenciada',
        data: maintenanceForm.data, valor: Number(maintenanceForm.valor),
        integrarFinanceiro: !!maintenanceForm.integrarFinanceiro,
        planoPagamento: paymentTerms(maintenanceForm),
      };
      void awaitLive('post', '/manutencoes', item, 'Manutenção registrada.', true, undefined, {
        onError: (err) => {
          maintValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeMaintenanceModal();});
      return;
    }
    const { erro, veh, km } = checkMaintenanceKm(maintenanceForm);
    if (erro || !veh) {
      maintValidation.setFieldError('km', erro || 'Selecione um veículo válido.');
      showToast(erro || 'Veículo inválido', 'error');
      return;
    }
    const date = maintenanceForm.data;
    const nm = {
      id: 'm-' + Date.now(),
      osNumero:
        maintenanceForm.osNumero.trim() || `OS-${Math.floor(1000 + Math.random() * 9000)}`,
      veiculoId: maintenanceForm.veiculoId,
      tipo: maintenanceForm.tipo,
      categoria: categoriaNorm,
      peca: (maintenanceForm.peca || '').trim(),
      km,
      descricao: maintenanceForm.descricao.trim(),
      fornecedor: maintenanceForm.fornecedor.trim() || 'Oficina Credenciada',
      data: date,
      valor: Number(maintenanceForm.valor) || 0,
      integrarFinanceiro: !!maintenanceForm.integrarFinanceiro,
    };
    setMaintenances((p) => [nm, ...p]);
    if (nm.integrarFinanceiro) upsertPaymentPlan('manutencao', nm.id, maintenanceForm, date);

    let msg = 'Despesa de manutenção registrada!';
    const delta = km - (Number(veh.kmAtual) || 0);
    if (delta > 0) {
      // A manutenção atualiza só o hodômetro do veículo (leitura absoluta).
      // O KM dos pneus continua vindo das movimentações individuais de cada pneu.
      setVehicles((p) => p.map((v) => (v.id === veh.id ? { ...v, kmAtual: km } : v)));
      msg = `Manutenção registrada. Hodômetro de ${veh.placa}: ${formatNumber(
        km
      )} km (+${formatNumber(delta)}).`;
    }
    closeMaintenanceModal();
    showToast(msg);
  };

  const handleUpdateMaintenance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintValidation.validateAll(maintenanceForm)) {
      showToast('Corrija os campos destacados antes de salvar a manutenção.', 'error');
      return;
    }
    const categoriaNorm = normalizeMaintenanceCategory(maintenanceForm.categoria);
    if (liveMode) {
      const old = maintenances.find(m => m.id === editingMaintId);
      if (!old) return;
      if (old.veiculoId !== maintenanceForm.veiculoId || Number(old.km) !== Number(maintenanceForm.km) || old.data !== maintenanceForm.data) {
        const msg = 'Após o lançamento, KM, data e veículo não podem ser alterados. Solicite uma conciliação administrativa.';
        maintValidation.setFormError(msg);
        showToast(msg, 'warning');
        return;
      }
      void awaitLive('patch', `/manutencoes/${old.id}`, {
        osNumero: maintenanceForm.osNumero, tipo: maintenanceForm.tipo,
        categoria: categoriaNorm, peca: maintenanceForm.peca,
        descricao: maintenanceForm.descricao.trim(),
        fornecedor: maintenanceForm.fornecedor.trim() || 'Oficina Credenciada',
        valor: Number(maintenanceForm.valor),
        integrarFinanceiro: !!maintenanceForm.integrarFinanceiro,
        planoPagamento: paymentTerms(maintenanceForm),
      }, 'Manutenção atualizada.', undefined, undefined, {
        onError: (err) => {
          maintValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeMaintenanceModal();});
      return;
    }
    const old = maintenances.find((m) => m.id === editingMaintId);
    if (!old) return;
    const { erro, veh, km } = checkMaintenanceKm(maintenanceForm, editingMaintId);
    if (erro || !veh) {
      maintValidation.setFieldError('km', erro || 'Selecione um veículo válido.');
      showToast(erro || 'Veículo inválido', 'error');
      return;
    }
    const upd = {
      ...old,
      osNumero: maintenanceForm.osNumero.trim() || old.osNumero,
      veiculoId: veh.id,
      tipo: maintenanceForm.tipo,
      categoria: categoriaNorm,
      peca: (maintenanceForm.peca || '').trim(),
      km,
      descricao: maintenanceForm.descricao.trim(),
      fornecedor: maintenanceForm.fornecedor.trim() || 'Oficina Credenciada',
      data: maintenanceForm.data,
      valor: Number(maintenanceForm.valor) || 0,
      integrarFinanceiro: !!maintenanceForm.integrarFinanceiro,
    };
    const next = maintenances.map((m) => (m.id === old.id ? upd : m));
    if (upd.integrarFinanceiro) upsertPaymentPlan('manutencao', old.id, maintenanceForm, upd.data);
    else removePaymentPlan('manutencao', old.id);
    setMaintenances(next);
    const mud = syncOdometers([old.veiculoId, veh.id], fuelings, next, 'edição de manutenção');
    closeMaintenanceModal();
    showToast('Manutenção atualizada!' + sufixoKm(mud));
  };

  /**
   * Validação de KM do abastecimento.
   * A referência é a quilometragem das VIAGENS (e dos abastecimentos anteriores do veículo),
   * não mais a das manutenções. A viagem é opcional: sem viagem vinculada vale o hodômetro
   * atual do veículo, e a ausência de viagem nunca bloqueia o lançamento.
   */
  const checkFuelKm = (form: typeof fuelForm, excludeId?: string | null) => {
    const veh = vehicles.find((v) => v.id === form.veiculoId);
    const km = Math.round(Number(form.km));
    if (!veh) return { erro: '', veh, km };
    if (form.km === '' || !Number.isFinite(km) || km < 0)
      return { erro: 'Informe a quilometragem do veículo neste abastecimento.', veh, km };
    const date = form.data;
    const viagem = form.viagemId ? trips.find((t) => t.id === form.viagemId) : undefined;
    if (form.viagemId && !viagem) return { erro: 'Viagem selecionada não encontrada.', veh, km };
    if (viagem && viagem.veiculoId !== veh.id)
      return { erro: `A viagem nº ${viagem.numero} pertence a outro veículo.`, veh, km };

    const baseOdo = excludeId
      ? odometerFrom(
          veh,
          vehicleLaunchKms(
            veh.id,
            fuelings.filter((f) => f.id !== excludeId),
            maintenances,
            trips,
            tires
          )
        )
      : Number(veh.kmAtual) || 0;
    const serie = fuelings
      .filter((f) => f.veiculoId === veh.id && f.id !== excludeId)
      .map((f) => ({ data: f.data, km: Number(f.km), rotulo: `abastecimento de ${f.data}` }));
    const prev = serie
      .filter((x) => x.data <= date)
      .reduce<typeof serie[0] | null>(
        (a, x) => (!a || x.data > a.data || (x.data === a.data && x.km > a.km) ? x : a),
        null
      );
    const next = serie
      .filter((x) => x.data > date)
      .reduce<typeof serie[0] | null>((a, x) => (!a || x.data < a.data ? x : a), null);
    let erro = '';
    if (prev && km < prev.km)
      erro = `KM menor que o registro anterior (${prev.rotulo}: ${formatNumber(prev.km)} km).`;
    else if (next && km > next.km)
      erro = `KM maior que o registro seguinte (${next.rotulo}: ${formatNumber(next.km)} km).`;

    if (!erro && viagem) {
      // Com viagem: o KM precisa estar dentro do trecho da viagem.
      const ini = Number(viagem.kmInicial);
      const fim = viagem.kmFinal !== null && viagem.kmFinal !== undefined ? Number(viagem.kmFinal) : null;
      if (km < ini)
        erro = `KM menor que o KM inicial da viagem nº ${viagem.numero} (${formatNumber(ini)} km).`;
      else if (fim !== null && km > fim)
        erro = `KM maior que o KM final da viagem nº ${viagem.numero} (${formatNumber(fim)} km).`;
    } else if (!erro) {
      // Sem viagem: referência = viagens do veículo em datas diferentes + hodômetro atual.
      const dasViagens = trips.filter((t) => t.veiculoId === veh.id);
      const anterior = dasViagens
        .filter((t) => t.data < date && t.kmFinal !== null && t.kmFinal !== undefined)
        .reduce<typeof dasViagens[0] | null>(
          (a, t) => (!a || Number(t.kmFinal) > Number(a.kmFinal) ? t : a),
          null
        );
      const seguinte = dasViagens
        .filter((t) => t.data > date)
        .reduce<typeof dasViagens[0] | null>(
          (a, t) => (!a || Number(t.kmInicial) < Number(a.kmInicial) ? t : a),
          null
        );
      const isLatest =
        serie.every((x) => x.data <= date) && dasViagens.every((t) => t.data <= date);
      if (anterior && km < Number(anterior.kmFinal))
        erro = `KM menor que o KM final da viagem nº ${anterior.numero} (${formatNumber(
          Number(anterior.kmFinal)
        )} km em ${anterior.data}).`;
      else if (seguinte && km > Number(seguinte.kmInicial))
        erro = `KM maior que o KM inicial da viagem nº ${seguinte.numero} (${formatNumber(
          Number(seguinte.kmInicial)
        )} km em ${seguinte.data}).`;
      else if (isLatest && km < baseOdo)
        erro = `KM menor que o hodômetro atual de ${veh.placa} (${formatNumber(baseOdo)} km).`;
    }
    return { erro, veh, km };
  };

  const handleCreateFuel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuelValidation.validateAll(fuelForm)) {
      showToast('Corrija os campos destacados antes de salvar o abastecimento.', 'error');
      return;
    }
    if (liveMode) {
      void awaitLive('post', '/abastecimentos', {
        veiculoId: fuelForm.veiculoId, tipo: fuelForm.tipo, data: fuelForm.data,
        litros: Number(fuelForm.litros), valorUnit: Number(fuelForm.valorUnit),
        km: Number(fuelForm.km), fornecedor: fuelForm.fornecedor.trim() || 'Posto não informado',
        viagemId: fuelForm.viagemId || null
      }, 'Abastecimento registrado.', true, undefined, {
        onError: (err) => {
          fuelValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeFuelModal();});
      return;
    }
    const litros = Number(fuelForm.litros);
    const unit = Number(fuelForm.valorUnit);
    const { erro, veh, km } = checkFuelKm(fuelForm);
    if (erro || !veh) {
      fuelValidation.setFieldError('km', erro || 'Selecione um veículo válido.');
      showToast(erro || 'Veículo inválido', 'error');
      return;
    }
    const total = Math.round(litros * unit * 100) / 100;
    const nf = {
      id: 'ab-' + Date.now(),
      veiculoId: veh.id,
      tipo: fuelForm.tipo,
      data: fuelForm.data,
      litros,
      valorUnit: unit,
      valorTotal: total,
      km,
      fornecedor: fuelForm.fornecedor.trim() || 'Posto não informado',
      viagemId: fuelForm.viagemId || null,
    };
    setFuelings((p) => [nf, ...p]);
    // Com viagem: gera a despesa (id determinístico = sem duplicar). Sem viagem: nada a fazer.
    const nextTrips = nf.viagemId ? sincronizarDespesaAbastecimento(trips, nf) : trips;
    if (nf.viagemId) setTrips(nextTrips);

    let msg = `Abastecimento registrado: ${formatDec(litros)} L · ${formatCurrency(total)}.`;
    const viagem = nf.viagemId ? trips.find((t) => t.id === nf.viagemId) : undefined;
    if (viagem) msg += ` Despesa lançada na viagem nº ${viagem.numero}.`;
    const delta = km - (Number(veh.kmAtual) || 0);
    if (delta > 0) {
      // O abastecimento atualiza só o hodômetro do veículo (leitura absoluta).
      setVehicles((p) => p.map((v) => (v.id === veh.id ? { ...v, kmAtual: km } : v)));
      msg += ` Hodômetro de ${veh.placa}: ${formatNumber(km)} km (+${formatNumber(delta)}).`;
    }
    const med = computeFuelMedias([nf, ...fuelings])[nf.id];
    if (med !== null && med !== undefined) msg += ` Média: ${formatDec(med)} km/l.`;
    closeFuelModal();
    showToast(msg);
  };

  const handleUpdateFuel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuelValidation.validateAll(fuelForm)) {
      showToast('Corrija os campos destacados antes de salvar o abastecimento.', 'error');
      return;
    }
    if (liveMode) {
      const old = fuelings.find(f => f.id === editingFuelId);
      if (!old) return;
      if (old.veiculoId !== fuelForm.veiculoId || old.km !== Number(fuelForm.km) || old.data !== fuelForm.data) {
        const msg = 'Para corrigir o veículo, a data ou o hodômetro deste abastecimento, solicite uma conciliação.';
        fuelValidation.setFormError(msg);
        showToast(msg, 'warning');
        return;
      }
      void awaitLive('patch', `/abastecimentos/${old.id}`, {
        tipo: fuelForm.tipo, litros: Number(fuelForm.litros),
        valorUnit: Number(fuelForm.valorUnit), fornecedor: fuelForm.fornecedor.trim() || 'Posto não informado',
        viagemId: fuelForm.viagemId || null,
      }, 'Abastecimento atualizado.', undefined, undefined, {
        onError: (err) => {
          fuelValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeFuelModal();});
      return;
    }
    const old = fuelings.find((f) => f.id === editingFuelId);
    const litros = Number(fuelForm.litros);
    const unit = Number(fuelForm.valorUnit);
    if (!old) return;
    const { erro, veh, km } = checkFuelKm(fuelForm, editingFuelId);
    if (erro || !veh) {
      fuelValidation.setFieldError('km', erro || 'Selecione um veículo válido.');
      showToast(erro || 'Veículo inválido', 'error');
      return;
    }
    const upd = {
      ...old,
      veiculoId: veh.id,
      tipo: fuelForm.tipo,
      data: fuelForm.data,
      litros,
      valorUnit: unit,
      valorTotal: Math.round(litros * unit * 100) / 100,
      km,
      fornecedor: fuelForm.fornecedor.trim() || 'Posto não informado',
      viagemId: fuelForm.viagemId || null,
    };
    const next = fuelings.map((f) => (f.id === old.id ? upd : f));
    setFuelings(next);
    // Remove a despesa antiga deste abastecimento (de qualquer viagem) e recria na viagem atual,
    // se houver. Despesas manuais da viagem não são tocadas.
    const nextTrips = sincronizarDespesaAbastecimento(trips, upd);
    setTrips(nextTrips);
    const mud = syncOdometers([old.veiculoId, veh.id], next, maintenances, 'edição de abastecimento', nextTrips);
    closeFuelModal();
    showToast('Abastecimento atualizado!' + sufixoKm(mud));
  };

  const handleCreateFine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fineValidation.validateAll(fineForm)) {
      showToast('Corrija os campos destacados antes de salvar a multa.', 'error');
      return;
    }
    if (liveMode) {
      const nic = fineForm.tipoLancamento === 'NIC';
      const original = nic ? fines.find((f) => f.id === fineForm.multaOrigemId && !ehNic(f)) : null;
      if (nic && (!original || original.veiculoId !== fineForm.veiculoId)) {
        const msg = 'Selecione uma multa original do mesmo veículo para criar a NIC.';
        fineValidation.setFieldError('multaOrigemId', msg);
        showToast(msg, 'error');
        return;
      }
      void awaitLive('post', '/multas', {
        tipoLancamento: fineForm.tipoLancamento, multaOrigemId: original?.id ?? null,
        veiculoId: fineForm.veiculoId, ait: fineForm.ait.trim(), motivo: fineForm.motivo.trim(),
        identificado: fineForm.identificado,
        motorista: fineForm.motorista || 'Não informado', status: fineForm.status,
        data: fineForm.data, pontos: Number(fineForm.pontos), valorOriginal: Number(fineForm.valor),
        integrarFinanceiro: !!fineForm.integrarFinanceiro,
        planoPagamento: paymentTerms(fineForm),
      }, 'Multa registrada.', true, undefined, {
        onError: (err) => {
          fineValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeFineModal();});
      return;
    }
    if (fineForm.tipoLancamento === 'NIC') {
      // NIC = lançamento próprio, vinculado (por ID) a uma multa original já cadastrada.
      const original = fines.find((x) => x.id === fineForm.multaOrigemId);
      if (!original || ehNic(original)) {
        const msg = 'Selecione a multa original à qual esta NIC pertence.';
        fineValidation.setFieldError('multaOrigemId', msg);
        showToast(msg, 'error');
        return;
      }
      const valorNic = Number(fineForm.valor) || 0;
      if (!(valorNic > 0)) {
        fineValidation.setFieldError('valor', 'Informe um valor maior que zero.');
        showToast('Informe um valor maior que zero.', 'error');
        return;
      }
      const nicRec: Multa = {
        id: 'f-' + Date.now(),
        codigo: gerarCodigoMulta(fines, fineForm.data),
        tipoLancamento: 'NIC',
        multaOrigemId: original.id,
        ait: fineForm.ait.toUpperCase().trim() || original.ait,
        veiculoId: original.veiculoId,
        motivo: fineForm.motivo.trim(),
        identificado: original.identificado,
        motorista: original.motorista,
        status: fineForm.status,
        data: fineForm.data,
        pontos: 0,
        valorOriginal: 0,
        valorNIC: valorNic,
        valor: valorNic,
        integrarFinanceiro: !!fineForm.integrarFinanceiro,
      };
      setFines((p) => [nicRec, ...p]);
      if (nicRec.integrarFinanceiro) upsertPaymentPlan('multa', nicRec.id, fineForm, nicRec.data);
      closeFineModal();
      showToast(`NIC ${nicRec.codigo} lançada e vinculada à multa ${original.codigo || original.ait}.`);
      return;
    }
    const ident = fineForm.identificado !== false;
    const base = Number(fineForm.valor) || 0;
    const nic = ident ? 0 : base * NIC_MULTIPLICADOR;
    const nf: Multa = {
      id: 'f-' + Date.now(),
      // ID único gerado pelo sistema (o usuário não digita).
      codigo: gerarCodigoMulta(fines, fineForm.data),
      tipoLancamento: 'Multa',
      multaOrigemId: null,
      ait: fineForm.ait.toUpperCase().trim() || `AIT-${Math.floor(10000 + Math.random() * 90000)}`,
      veiculoId: fineForm.veiculoId,
      motivo: fineForm.motivo.trim(),
      identificado: ident,
      motorista: ident ? fineForm.motorista.trim() || 'Não informado' : 'Não identificado',
      status: fineForm.status,
      data: fineForm.data,
      pontos: ident ? Number(fineForm.pontos) || 4 : 0,
      valorOriginal: base,
      valorNIC: nic,
      valor: base + nic,
      integrarFinanceiro: !!fineForm.integrarFinanceiro,
    };
    setFines((p) => [nf, ...p]);
    if (nf.integrarFinanceiro) upsertPaymentPlan('multa', nf.id, fineForm, nf.data);
    closeFineModal();
    showToast(
      ident
        ? `Multa ${nf.codigo} lançada nas despesas do veículo!`
        : `Multa ${nf.codigo} lançada com NIC: total ${formatCurrency(nf.valor)}.`
    );
  };

  const handleUpdateFine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fineValidation.validateAll(fineForm)) {
      showToast('Corrija os campos destacados antes de salvar a multa.', 'error');
      return;
    }
    if (liveMode) {
      const old = fines.find(f => f.id === editingFineId);
      if (!old) return;
      if (old.veiculoId !== fineForm.veiculoId || old.motivo !== fineForm.motivo.trim() || old.data !== fineForm.data || (old.valorOriginal ?? old.valor) !== Number(fineForm.valor) || old.ait !== fineForm.ait.trim() || old.identificado !== fineForm.identificado || (old.motorista || '') !== (fineForm.identificado ? fineForm.motorista || '' : 'Não identificado') || old.pontos !== (fineForm.identificado ? Number(fineForm.pontos) : 0)) {
        const msg = 'Somente a situação da multa pode ser alterada por aqui. Os demais dados permanecerão iguais.';
        fineValidation.setFormError(msg);
        showToast(msg, 'warning');
        return;
      }
      void awaitLive('patch', `/multas/${old.id}/status`, {
        status: fineForm.status,
        integrarFinanceiro: !!fineForm.integrarFinanceiro,
        planoPagamento: paymentTerms(fineForm),
      }, 'Status da multa atualizado.', undefined, undefined, {
        onError: (err) => {
          fineValidation.applyServerError(err);
        },
      }).then(ok => {if (ok) closeFineModal();});
      return;
    }
    const old = fines.find((f) => f.id === editingFineId);
    if (!old) return;
    if (ehNic(old)) {
      // A NIC continua um lançamento próprio: só dados dela mudam; a multa original não é tocada.
      const valorNic = Number(fineForm.valor) || 0;
      const updNic: Multa = {
        ...old,
        ait: fineForm.ait.toUpperCase().trim() || old.ait,
        motivo: fineForm.motivo.trim(),
        status: fineForm.status,
        data: fineForm.data,
        valorNIC: valorNic,
        valor: valorNic,
        integrarFinanceiro: !!fineForm.integrarFinanceiro,
      };
      setFines((p) => p.map((f) => (f.id === old.id ? updNic : f)));
      if (updNic.integrarFinanceiro) upsertPaymentPlan('multa', old.id, fineForm, updNic.data);
      else removePaymentPlan('multa', old.id);
      closeFineModal();
      showToast('NIC atualizada!');
      return;
    }
    const ident = fineForm.identificado !== false;
    const base = Number(fineForm.valor) || 0;
    const nic = ident ? 0 : base * NIC_MULTIPLICADOR;
    const upd = {
      ...old,
      ait: fineForm.ait.toUpperCase().trim() || old.ait,
      veiculoId: fineForm.veiculoId,
      motivo: fineForm.motivo.trim(),
      identificado: ident,
      motorista: ident ? fineForm.motorista.trim() || 'Não informado' : 'Não identificado',
      status: fineForm.status,
      data: fineForm.data,
      pontos: ident ? Number(fineForm.pontos) || 4 : 0,
      valorOriginal: base,
      valorNIC: nic,
      valor: base + nic,
      integrarFinanceiro: !!fineForm.integrarFinanceiro,
    };
    setFines((p) => p.map((f) => (f.id === old.id ? upd : f)));
    if (upd.integrarFinanceiro) upsertPaymentPlan('multa', old.id, fineForm, upd.data);
    else removePaymentPlan('multa', old.id);
    closeFineModal();
    showToast('Multa atualizada!');
  };

  const renderVehicleDrawer = () => {
    const v =
      vehicles.find((x) => x.id === detailVehicleId) ||
      (liveMode && vehicleHistoryQuery.data?.veiculo.id === detailVehicleId ? vehicleHistoryQuery.data.veiculo : undefined);
    if (!v) return null;
    const close = () => setDetailVehicleId(null);
    const chassisLayout = getVehicleChassisSlots(v.eixos, v.categoria);
    const totalSlots = chassisLayout.axles.reduce((sum, ax) => sum + ax.leftSlots.length + ax.rightSlots.length, 0);
    const mountedTires =
      liveMode && vehicleHistoryQuery.data?.veiculo.id === v.id
        ? vehicleHistoryQuery.data.pneusMontados
        : tires.filter((t) => t.veiculoAtualId === v.id);
    const filled = mountedTires.filter((t) => t.posicaoAtual !== 'ESTEPE-1').length;
    const occ = Math.min(100, Math.round((filled / totalSlots) * 100));

    const demoEvents = liveMode
      ? []
      : [
          ...maintenances
            .filter((m) => m.veiculoId === v.id)
            .map((m) => ({
              k: 'm' as const,
              id: m.id,
              data: m.data,
              titulo: `${m.tipo} · ${m.osNumero}`,
              texto: `${m.categoria ? formatMaintenanceCategory(m.categoria) + ' · ' : ''}${
                m.km ? formatNumber(m.km) + ' km · ' : ''
              }${m.descricao}`,
              valor: m.valor,
            })),
          ...fines
            .filter((f) => f.veiculoId === v.id)
            .map((f) => ({
              k: 'f' as const,
              id: f.id,
              data: f.data,
              titulo: `Multa · ${f.status}`,
              texto: f.motivo,
              valor: f.valor,
            })),
          ...fuelings
            .filter((f) => f.veiculoId === v.id)
            .map((f) => ({
              k: 'a' as const,
              id: `a-${f.id}`,
              data: f.data,
              titulo: `Abastecimento · ${f.tipo}`,
              texto: `${formatDec(f.litros)} L · ${f.fornecedor || 'Fornecedor não informado'}`,
              valor: f.valorTotal,
            })),
          ...trips
            .filter((t) => t.veiculoId === v.id)
            .map((t) => ({
              k: 'v' as const,
              id: `v-${t.id}`,
              data: t.data,
              titulo: `Viagem nº ${t.numero}`,
              texto: [t.origem, t.destino].filter(Boolean).join(' → ') || 'Trecho não informado',
              valor: 0,
            })),
        ].sort((a, b) => String(b.data).localeCompare(String(a.data)));

    const demoFiltered =
      vehicleDetailFilter === 'all' ? demoEvents : demoEvents.filter((e) => e.k === vehicleDetailFilter);
    const demoTotalPages = Math.max(1, Math.ceil(demoFiltered.length / 15));
    const safeDemoPage = Math.min(vehicleDetailPage, demoTotalPages);

    const total =
      liveMode && vehicleHistoryQuery.data
        ? vehicleHistoryQuery.data.summary.totalGastos
        : demoEvents.filter((e) => e.k !== 'v').reduce((a, e) => a + Number(e.valor || 0), 0);

    const visibleEvents = liveMode
      ? (vehicleHistoryQuery.data?.items ?? [])
      : demoFiltered.slice((safeDemoPage - 1) * 15, safeDemoPage * 15);

    const drawerPagination = liveMode
      ? (vehicleHistoryQuery.data?.pagination ?? {
          page: vehicleDetailPage,
          pageSize: 15,
          totalItems: 0,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
        })
      : {
          page: safeDemoPage,
          pageSize: 15,
          totalItems: demoFiltered.length,
          totalPages: demoTotalPages,
          hasNext: safeDemoPage < demoTotalPages,
          hasPrev: safeDemoPage > 1,
        };

    return (
      <Drawer onClose={close}>
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Plate v={v} />
                <Chip tone={getVeiculoStatusTone(v.status)}>{v.status}</Chip>
              </div>
              <h2 className="ef-t20 font-semibold mt-2">{v.modelo}</h2>
              <div className="ef-t13" style={{ color: 'var(--mute)' }}>
                {v.categoria}
              </div>
            </div>
            <button aria-label="Fechar" onClick={close} className="icon-btn">
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['Hodômetro', `${formatNumber(v.kmAtual)} km`],
                ['Eixos', v.eixos],
                ['Gastos registrados', formatCurrency(total)],
              ] as const
            ).map(([l, val]) => (
              <div key={l} className="card p-3">
                <div className="ef-t12" style={{ color: 'var(--mute)' }}>
                  {l}
                </div>
                <div className="mono font-bold ef-t13_5 mt-1">{val}</div>
              </div>
            ))}
          </div>

          <div className="card p-4 space-y-2">
            <div className="ef-t13 font-semibold">Informações do veículo</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><div className="ef-t12" style={{ color: 'var(--mute)' }}>Renavam</div><div className="mono ef-t13 font-medium">{v.renavam || 'Não informado'}</div></div>
              <div><div className="ef-t12" style={{ color: 'var(--mute)' }}>Chassi / VIN</div><div className="mono ef-t13 font-medium break-all">{v.chassi || 'Não informado'}</div></div>
              <div className="sm:col-span-2"><div className="ef-t12" style={{ color: 'var(--mute)' }}>Centro de Custo</div><div className="ef-t13 font-medium">{(company.centrosCusto || []).find((centro) => centro.id === v.centroCustoId)?.nome || 'Sem classificação'}</div></div>
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-end justify-between">
              <div>
                <div className="ef-t13 font-semibold">Posições com pneu</div>
                <div className="disp ef-t32 font-semibold leading-none mt-1">{occ}%</div>
              </div>
              <span className="mono ef-t12_5" style={{ color: 'var(--mute)' }}>
                {filled} de {totalSlots} posições
              </span>
            </div>
            <div className="h-3 rounded-full mt-3 overflow-hidden" style={{ background: 'var(--soft)' }}>
              <div
                className="h-full rounded-full ef-grow"
                style={{ width: `${occ}%`, background: 'var(--teal)' }}
              />
            </div>
          </div>

          <div className="card overflow-hidden">
            <SectionHead title="Pneus montados" sub="Toque em um pneu para abri-lo no chassi" />
            {mountedTires.length === 0 ? (
              <Empty
                icon={Disc}
                title="Nenhum pneu montado"
                text="Monte pneus no chassi deste veículo."
              />
            ) : (
              <div className="px-5">
                {mountedTires.map((t, i) => {
                  const st = getTireRecapStyle(t.recapagens);
                  const lim = getTireLimits(t, company, v.centroCustoId);
                  const pct = Math.min(100, ((Number(t.kmTotal) || 0) / (lim.kmSucatear || 1)) * 100);
                  const barC =
                    t.kmTotal >= lim.kmSucatear
                      ? 'var(--red)'
                      : t.kmTotal >= lim.kmRecapar
                      ? 'var(--amber)'
                      : 'var(--teal)';
                  const alerted = tireAlerts.some((a) => a.tire.id === t.id);
                  return (
                    <button
                      key={t.id}
                      className="w-full text-left flex items-center gap-3 py-3"
                      style={{ borderTop: i ? '1px solid var(--line2)' : 0 }}
                      onClick={() => {
                        setSelectedTireForActionId(t.id);
                        setSelectedChassisVehicleId(v.id);
                        close();
                        router.push('/pneus');
                      }}
                    >
                      <span
                        className="mono ef-t12 font-bold text-white ef-px2_5 py-1 rounded-md"
                        style={{ background: st.c }}
                      >
                        #{t.fogo}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="block ef-t13 font-medium truncate">{t.marca}</span>
                          {alerted && <Chip tone="amber">Ação pendente</Chip>}
                        </span>
                        <span
                          className="block ef-h1_5 rounded-full ef-mt1_5 overflow-hidden"
                          style={{ background: 'var(--line2)' }}
                        >
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${pct}%`, background: barC }}
                          />
                        </span>
                      </span>
                      <span className="mono ef-t12 text-right shrink-0">
                        <b>{t.posicaoAtual}</b>
                        <br />
                        {formatNumber(t.kmTotal)} km
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="p-5 pb-3">
              <h3 className="ef-t16 font-semibold mb-1">Histórico do veículo</h3>
              <p className="ef-t12 mb-3" style={{ color: 'var(--mute)' }}>
                Abastecimentos, viagens, manutenções e multas relacionados à placa.
              </p>
              <div className="ef-vehicle-filter-tabs" aria-label="Filtrar histórico do veículo">
                {(
                  [
                    ['all', 'Tudo'],
                    ['m', 'Manutenções'],
                    ['a', 'Abastecimentos'],
                    ['v', 'Viagens'],
                    ['f', 'Multas'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    className={vehicleDetailFilter === key ? 'is-active' : ''}
                    aria-pressed={vehicleDetailFilter === key}
                    onClick={() => setVehicleDetailFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {liveMode && vehicleHistoryQuery.isLoading && !vehicleHistoryQuery.data ? (
                <div className="ef-t13 py-4" style={{ color: 'var(--mute)' }}>
                  Carregando histórico do veículo…
                </div>
              ) : liveMode && vehicleHistoryQuery.error ? (
                <div className="ef-t13 py-3" style={{ color: 'var(--red)' }}>
                  {vehicleHistoryQuery.error}
                </div>
              ) : visibleEvents.length === 0 ? (
                <div className="ef-t13 py-2" style={{ color: 'var(--mute)' }}>
                  Nenhum registro encontrado neste filtro.
                </div>
              ) : (
                <ol className="relative ef-ml1_5" style={{ borderLeft: '2px solid var(--line)' }}>
                  {visibleEvents.map((e) => (
                    <li key={e.id} className="pl-4 pb-4 relative">
                      <i
                        className="absolute top-1 w-3 h-3 rounded-full"
                        style={{
                          left: -7,
                          background:
                            e.k === 'f'
                              ? 'var(--red)'
                              : e.k === 'a'
                                ? 'var(--blue)'
                                : e.k === 'v'
                                  ? 'var(--amber)'
                                  : 'var(--teal)',
                          boxShadow: '0 0 0 3px var(--card)',
                        }}
                      />
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="ef-t13 font-semibold">{e.titulo}</div>
                          <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                            {formatDateBR(e.data)} · {e.texto}
                          </div>
                        </div>
                        {e.k !== 'v' && (
                          <span className="mono ef-t12_5 font-bold shrink-0">{formatCurrency(e.valor)}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            {drawerPagination.totalItems > 15 && (
              <Pagination
                compact
                page={drawerPagination.page}
                pageSize={15}
                totalItems={drawerPagination.totalItems}
                totalPages={drawerPagination.totalPages}
                pageSizeOptions={[15]}
                onPageChange={setVehicleDetailPage}
                isLoading={liveMode && vehicleHistoryQuery.isFetching}
                itemLabel="evento"
                itemLabelPlural="eventos"
              />
            )}
          </div>

          <div className="flex flex-wrap gap-2 pb-2">
            <Btn
              v="primary"
              onClick={() => {
                setSelectedChassisVehicleId(v.id);
                close();
                router.push('/pneus');
              }}
            >
              Ver no chassi
            </Btn>
            <Btn
              onClick={() => {
                setMaintenancePrefill({ veiculoId: v.id });
                setShowMaintenanceModal(true);
              }}
            >
              Lançar manutenção
            </Btn>
            <Btn
              onClick={() => {
                setFineForm({ ...emptyFine(), veiculoId: v.id });
                setShowFineModal(true);
              }}
            >
              Lançar multa
            </Btn>
          </div>
        </div>
      </Drawer>
    );
  };

  return (
    <>
      {renderVehicleDrawer()}

      {tireActionModal && (!liveMode || capabilities.canManageTires) && (
        <Modal
          title={`Pneu Fogo #${tireActionModal.tire.fogo} · ${
            tireActionModal.internalMove
              ? `Mover ${tireActionModal.internalMove.from} → ${tireActionModal.internalMove.to}`
              : tireActionModal.targetAction === 'AddKm'
              ? 'Lançar KM'
              : tireActionModal.targetAction === 'Mount'
              ? `Montar em ${tireActionModal.targetSlotCode}`
              : tireActionModal.targetAction
          }`}
          onClose={() => setTireActionModal(null)}
        >
          <form
            ref={tireActionValidation.formRef}
            noValidate
            onSubmit={handleConfirmTireOperation}
            className="space-y-4"
          >
            <FormErrorBanner message={tireActionValidation.formError} />
            {(() => {
              const info = tireActionInfo();
              if (!info) return null;
              const { kmInicial, calc, veiculo, mileage, settle } = info;
              return (
                <>
                  {settle && (
                    <div className="card p-3 space-y-1" role="status">
                      <div>Hodômetro de referência · {mileage.reference === null ? 'Sem referência verificável' : formatNumber(mileage.reference) + ' km'}</div>
                      <div>Distância percorrida · {formatNumber(mileage.travelled)} km</div>
                      <div>Já contabilizado · {formatNumber(mileage.accounted)} km</div>
                      <div>KM após a movimentação · {calc.ok ? formatNumber(calc.kmFinal) + ' km' : 'Revise os valores'}</div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field label="KM inicial do pneu (automático)">
                      <input
                        readOnly
                        tabIndex={-1}
                        className="inp mono"
                        value={`${formatNumber(kmInicial)} km`}
                        title="Último KM rodado registrado neste pneu"
                      />
                    </Field>
                    <Field
                      label={settle ? "KM final do pneu (ajuste opcional)" : "KM final do pneu"}
                      help={settle ? "A distância pendente da instalação será consolidada automaticamente." : undefined}
                      error={tireActionValidation.errorFor('actionKmInput') || (!calc.ok ? calc.erro : undefined)}
                    >
                      <input
                        type="number"
                        name="actionKmInput"
                        data-field="actionKmInput"
                        min={kmInicial}
                        className="inp mono"
                        placeholder={String(settle && calc.ok ? calc.kmFinal : kmInicial)}
                        autoFocus
                        value={actionKmInput}
                        onBlur={() =>
                          tireActionValidation.handleFieldBlur(
                            'actionKmInput',
                            currentTireActionDraft()
                          )
                        }
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setActionKmInput(nextVal);
                          let nextKmVeic = actionKmVeiculoInput;
                          if (!tireActionModal.internalMove && !actionKmVeiculoEdited && veiculo && !['Estocar', 'Recapar', 'Sucatear'].includes(tireActionModal.targetAction)) {
                            const parsed = nextVal === '' ? null : Number(nextVal);
                            const delta = parsed !== null && Number.isFinite(parsed) && parsed >= kmInicial ? parsed - kmInicial : 0;
                            nextKmVeic = String((Number(veiculo.kmAtual) || 0) + delta);
                            setActionKmVeiculoInput(nextKmVeic);
                          }
                          tireActionValidation.handleFieldChange(
                            'actionKmInput',
                            currentTireActionDraft({
                              actionKmInput: nextVal,
                              actionKmVeiculoInput: nextKmVeic,
                            }),
                            ['actionKmVeiculoInput']
                          );
                        }}
                      />
                    </Field>
                    <Field label="KM da movimentação">
                      <input
                        readOnly
                        tabIndex={-1}
                        className="inp mono"
                        style={calc.ok ? undefined : { borderColor: 'var(--red)', color: 'var(--red-ink)' }}
                        value={calc.ok ? `+${formatNumber(calc.km)} km` : 'Inválido'}
                      />
                    </Field>
                  </div>
                  {(veiculo || tireActionModal.targetVehicleId) && (
                    <Field
                      label={`KM do veículo${veiculo ? ` ${veiculo.placa}` : ''} (hodômetro atual ${
                        veiculo ? formatNumber(veiculo.kmAtual) : '—'
                      } km)`}
                      error={tireActionValidation.errorFor('actionKmVeiculoInput')}
                      help={
                        !settle && veiculo && calc.ok && calc.km > 0 && !actionKmVeiculoEdited
                          ? `Somando +${formatNumber(calc.km)} km automaticamente ao hodômetro de ${veiculo.placa}. Você pode ajustar se necessário.`
                          : undefined
                      }
                    >
                      <input
                        type="number"
                        name="actionKmVeiculoInput"
                        data-field="actionKmVeiculoInput"
                        min={veiculo ? Number(veiculo.kmAtual) || 0 : 0}
                        className="inp mono"
                        placeholder="Leitura do hodômetro do veículo"
                        value={actionKmVeiculoInput}
                        onBlur={() =>
                          tireActionValidation.handleFieldBlur(
                            'actionKmVeiculoInput',
                            currentTireActionDraft()
                          )
                        }
                        onChange={(e) => {
                          setActionKmVeiculoEdited(true);
                          setActionKmVeiculoInput(e.target.value);
                          tireActionValidation.handleFieldChange(
                            'actionKmVeiculoInput',
                            currentTireActionDraft({ actionKmVeiculoInput: e.target.value })
                          );
                        }}
                      />
                    </Field>
                  )}
                </>
              );
            })()}
            {tireActionModal.targetAction === 'Estocar' && (
              <Field label="Local no estoque" error={tireActionValidation.errorFor('actionStockLocInput')}>
                <input
                  name="actionStockLocInput"
                  data-field="actionStockLocInput"
                  className="inp"
                  value={actionStockLocInput}
                  onChange={(e) => {
                    setActionStockLocInput(e.target.value);
                    tireActionValidation.handleFieldChange(
                      'actionStockLocInput',
                      currentTireActionDraft({ actionStockLocInput: e.target.value })
                    );
                  }}
                />
              </Field>
            )}
            {tireActionModal.targetAction === 'Recapar' && (
              <>
                <Field label="Pneus (tipo de banda)" error={tireActionValidation.errorFor('actionBandaInput')}>
                  <select
                    name="actionBandaInput"
                    data-field="actionBandaInput"
                    required
                    className="inp"
                    value={actionBandaInput}
                    onBlur={() =>
                      tireActionValidation.handleFieldBlur(
                        'actionBandaInput',
                        currentTireActionDraft()
                      )
                    }
                    onChange={(e) => {
                      setActionBandaInput(e.target.value);
                      tireActionValidation.handleFieldChange(
                        'actionBandaInput',
                        currentTireActionDraft({ actionBandaInput: e.target.value })
                      );
                    }}
                  >
                    <option value="">Selecione...</option>
                    {BANDAS_PNEU.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label="Fornecedor da reforma"
                    error={tireActionValidation.errorFor('actionFornecedorInput')}
                  >
                    <input
                      name="actionFornecedorInput"
                      data-field="actionFornecedorInput"
                      required
                      className="inp"
                      value={actionFornecedorInput}
                      onBlur={() =>
                        tireActionValidation.handleFieldBlur(
                          'actionFornecedorInput',
                          currentTireActionDraft()
                        )
                      }
                      onChange={(e) => {
                        setActionFornecedorInput(e.target.value);
                        tireActionValidation.handleFieldChange(
                          'actionFornecedorInput',
                          currentTireActionDraft({ actionFornecedorInput: e.target.value })
                        );
                      }}
                    />
                  </Field>
                  <Field
                    label="Valor da reforma (R$)"
                    error={tireActionValidation.errorFor('actionValorInput')}
                  >
                    <input
                      type="number"
                      name="actionValorInput"
                      data-field="actionValorInput"
                      min="0"
                      step="0.01"
                      className="inp mono"
                      value={actionValorInput}
                      onBlur={() =>
                        tireActionValidation.handleFieldBlur(
                          'actionValorInput',
                          currentTireActionDraft()
                        )
                      }
                      onChange={(e) => {
                        setActionValorInput(e.target.value);
                        tireActionValidation.handleFieldChange(
                          'actionValorInput',
                          currentTireActionDraft({ actionValorInput: e.target.value })
                        );
                      }}
                    />
                  </Field>
                </div>
              </>
            )}
            <Field label="Observação" error={tireActionValidation.errorFor('actionObsInput')}>
              <input
                name="actionObsInput"
                data-field="actionObsInput"
                className="inp"
                value={actionObsInput}
                onChange={(e) => {
                  setActionObsInput(e.target.value);
                  tireActionValidation.handleFieldChange(
                    'actionObsInput',
                    currentTireActionDraft({ actionObsInput: e.target.value })
                  );
                }}
              />
            </Field>
            <FormActions
              onCancel={() => setTireActionModal(null)}
              label="Confirmar"
              v={tireActionModal.targetAction === 'Sucatear' ? 'danger' : 'dark'}
            />
          </form>
        </Modal>
      )}

      {historyModalTire && (() => {
        // Sempre o pneu atual do estado (nunca o instantâneo de quando o modal abriu),
        // para KM, status e cor refletirem a última movimentação.
        const hTire = tires.find((x) => x.id === historyModalTire.id) ?? historyModalTire;
        const ultimaEditavel = ultimaMovimentacaoEditavel(hTire);
        const allHistory = [...(hTire.historicoVeiculos || [])].reverse();
        const histPageSize = 15;
        const histTotalPages = Math.max(1, Math.ceil(allHistory.length / histPageSize));
        const safeHistPage = Math.min(historyPage, histTotalPages);
        const visibleHistory = allHistory.slice((safeHistPage - 1) * histPageSize, safeHistPage * histPageSize);
        return (
        <Modal
          wide
          title={`Histórico · Fogo #${hTire.fogo} (${formatNumber(hTire.kmTotal)} km)`}
          onClose={() => {
            setHistoryEdit(null);
            setHistoryModalTire(null);
          }}
        >
          <div className="flex items-center gap-2 mb-3 ef-t13 flex-wrap">
            <span className="inline-flex items-center rounded-lg px-2.5 py-1 ef-t12 font-semibold text-white" style={{ background: getTireRecapStyle(hTire.recapagens).c }}>{hTire.classificacao} · {getTireRecapStyle(hTire.recapagens).label}</span>
            <span style={{ color: 'var(--mute)' }}>
              KM acumulado do pneu = soma das movimentações válidas abaixo
            </span>
          </div>
          {allHistory.length === 0 ? (
            <Empty
              icon={History}
              title="Sem histórico"
              text="Este pneu ainda não rodou em nenhum veículo."
            />
          ) : (
            <>
            <ol
              className="relative ml-2 max-h-80 overflow-y-auto"
              style={{ borderLeft: '2px solid var(--line)' }}
            >
              {visibleHistory.map((h) => (
                <li key={h.id} className="pl-5 pb-5 relative" style={h.cancelada ? { opacity: 0.55 } : undefined}>
                  <i
                    className="absolute top-1 w-3 h-3 rounded-full"
                    style={{
                      left: -7,
                      background: h.cancelada ? 'var(--line4)' : 'var(--teal)',
                      boxShadow: '0 0 0 3px var(--card)',
                    }}
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="mono font-bold">{h.placa}</span>{' '}
                      <span style={{ color: 'var(--ink2)' }}>· {h.modelo}</span>
                      <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                        {formatDateBR(h.data)} · {h.obs}
                        {h.tipo ? ` · ${h.tipo === 'AddKm' ? 'Lançamento de KM' : h.tipo === 'Move' ? 'Mover' : h.tipo}` : ''}
                      </div>
                      {h.kmInicial !== undefined && h.kmFinal !== undefined && (
                        <div className="mono ef-t12_5" style={{ color: 'var(--ink2)' }}>
                          KM {formatNumber(h.kmInicial)} → {formatNumber(h.kmFinal)}
                          {h.kmVeiculo != null ? ` · hodômetro do veículo ${formatNumber(h.kmVeiculo)} km` : ''}
                        </div>
                      )}
                      {(!liveMode || capabilities.canManageTires) && ultimaEditavel?.id === h.id && !h.cancelada && (
                        <div className="mt-2">
                          {historyEdit?.id === h.id ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={h.kmInicial}
                                className="inp mono"
                                style={{ width: 130 }}
                                value={historyEdit?.kmFinal ?? ''}
                                onChange={(e) => {
                                  if (h.id == null) return;
                                  setHistoryEdit({ id: h.id, kmFinal: e.target.value });
                                }}
                              />
                              <Btn
                                sm
                                v="primary"
                                onClick={() => {
                                  if (h.id == null) return;
                                  handleEditTireMovement(hTire.id, h.id);
                                }}
                              >
                                Salvar KM final
                              </Btn>
                              <Btn sm onClick={() => setHistoryEdit(null)}>
                                Voltar
                              </Btn>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Btn
                                sm
                                onClick={() => {
                                  if (h.id == null) return;
                                  setHistoryEdit({
                                    id: h.id,
                                    kmFinal: String(h.kmFinal ?? ''),
                                  });
                                }}
                              >
                                Editar KM final
                              </Btn>
                              <Btn
                                sm
                                className="ef-del"
                                onClick={() => {
                                  if (h.id == null) return;
                                  handleCancelTireMovement(hTire.id, h.id);
                                }}
                              >
                                Cancelar movimentação
                              </Btn>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    {h.cancelada ? (
                      <Chip tone="gray">Cancelada</Chip>
                    ) : (
                      <Chip tone={h.kmRodados != null && h.kmRodados < 0 ? 'red' : 'teal'}>
                        {h.kmRodados == null
                          ? 'Km não informado'
                          : `${h.kmRodados < 0 ? '' : '+'}${formatNumber(h.kmRodados)} km`}
                      </Chip>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {allHistory.length > histPageSize && (
              <div className="mt-2">
                <Pagination
                  compact
                  page={safeHistPage}
                  pageSize={histPageSize}
                  totalItems={allHistory.length}
                  totalPages={histTotalPages}
                  pageSizeOptions={[histPageSize]}
                  onPageChange={setHistoryPage}
                  itemLabel="movimentação"
                  itemLabelPlural="movimentações"
                />
              </div>
            )}
            </>
          )}
          {(hTire.reformas || []).length > 0 && (
            <div className="mt-4 pt-4" style={{ borderTop: '1px solid var(--line)' }}>
              <h4 className="ef-t14 font-semibold mb-2">Reformas (recapagens)</h4>
              {hTire.reformas?.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-3 ef-py1_5 ef-t13">
                  <div>
                    <b>{r.ciclo}ª recapagem</b> · banda {r.tipoBanda || '—'}
                    <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                      {formatDateBR(r.data)} · {r.fornecedor || 'Fornecedor não informado'}
                    </div>
                  </div>
                  <span className="mono font-bold shrink-0">{formatCurrency(r.valor)}</span>
                </div>
              ))}
            </div>
          )}
        </Modal>
        );
      })()}

      {presentVehicle && (!liveMode || capabilities.canManageVehicles) && (
        <Modal open={showVehicleModal} title="Cadastrar veículo" onClose={closeVehicleModal}>
          <form
            ref={vehicleValidation.formRef}
            noValidate
            onSubmit={handleCreateVehicle}
            className="space-y-3"
          >
            {liveMode && companyVehicleLimit !== null && (
              <div
                className="ef-t12_5 px-3 py-2 rounded-lg"
                style={{
                  background: companyLimitReached ? 'var(--red-soft)' : 'var(--teal-soft, var(--blue-soft))',
                  color: companyLimitReached ? 'var(--red-ink)' : 'var(--teal-ink, var(--blue-ink))',
                }}
              >
                {companyLimitReached
                  ? `Você atingiu o limite de ${companyVehicleLimit} veículos contratados. Para cadastrar mais equipamentos, entre em contato com a equipe FrotaWise.`
                  : `Capacidade da empresa: ${companyVehicleCount} de ${companyVehicleLimit} veículos cadastrados.`}
              </div>
            )}
            <FormErrorBanner message={vehicleValidation.formError} />
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Field label="Placa" error={vehicleValidation.errorFor('placa')}>
                  <input
                    name="placa"
                    data-field="placa"
                    required
                    className="inp mono"
                    placeholder="OPG-2469"
                    value={vehicleForm.placa}
                    onBlur={() => vehicleValidation.handleFieldBlur('placa', vehicleForm)}
                    onChange={(e) => updateVehicleField('placa', e.target.value)}
                  />
                </Field>
              </div>
              <Field label="UF" error={vehicleValidation.errorFor('uf')}>
                <input
                  name="uf"
                  data-field="uf"
                  maxLength={2}
                  className="inp mono"
                  value={vehicleForm.uf}
                  onBlur={() => vehicleValidation.handleFieldBlur('uf', vehicleForm)}
                  onChange={(e) => updateVehicleField('uf', e.target.value.toUpperCase())}
                />
              </Field>
            </div>
            <Field
              label="Categoria"
              error={vehicleValidation.errorFor('categoria')}
              help="Para carretas, selecione Carreta e informe a quantidade de eixos. O desenho específico respeita a mesma configuração de pneus por eixo."
            >
              <input
                name="categoria"
                data-field="categoria"
                required
                className="inp"
                placeholder="Ex.: Cavalo Trucado 3 Eixos ou Carreta"
                list="frotawise-categorias-veiculo"
                value={vehicleForm.categoria}
                onBlur={() => vehicleValidation.handleFieldBlur('categoria', vehicleForm)}
                onChange={(e) => updateVehicleField('categoria', e.target.value)}
              />
            </Field>
            <datalist id="frotawise-categorias-veiculo">
              <option value="Carreta" /><option value="Cavalo Mecânico" /><option value="Caminhão Toco" />
              <option value="Caminhão Truck" /><option value="Bitruck" />
            </datalist>
            <Field label="Marca / modelo" error={vehicleValidation.errorFor('modelo')}>
              <input
                name="modelo"
                data-field="modelo"
                className="inp"
                value={vehicleForm.modelo}
                onBlur={() => vehicleValidation.handleFieldBlur('modelo', vehicleForm)}
                onChange={(e) => updateVehicleField('modelo', e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="RENAVAM (opcional)" error={vehicleValidation.errorFor('renavam')}>
                <input
                  name="renavam"
                  data-field="renavam"
                  className="inp mono"
                  inputMode="numeric"
                  maxLength={11}
                  placeholder="Somente números"
                  value={vehicleForm.renavam}
                  onBlur={() => vehicleValidation.handleFieldBlur('renavam', vehicleForm)}
                  onChange={(e) =>
                    updateVehicleField('renavam', e.target.value.replace(/\D/g, '').slice(0, 11))
                  }
                />
              </Field>
              <Field label="Chassi / VIN (opcional)" error={vehicleValidation.errorFor('chassi')}>
                <input
                  name="chassi"
                  data-field="chassi"
                  className="inp mono"
                  maxLength={30}
                  placeholder="Número de identificação"
                  value={vehicleForm.chassi}
                  onBlur={() => vehicleValidation.handleFieldBlur('chassi', vehicleForm)}
                  onChange={(e) =>
                    updateVehicleField('chassi', e.target.value.toUpperCase().trimStart())
                  }
                />
              </Field>
            </div>
            <Field
              label="Centro de Custo"
              error={vehicleValidation.errorFor('centroCustoId')}
              help="O Centro de Custo define os limites de pneus e manutenção aplicados a este veículo."
            >
              <select
                name="centroCustoId"
                data-field="centroCustoId"
                className="inp"
                value={vehicleForm.centroCustoId}
                onBlur={() => vehicleValidation.handleFieldBlur('centroCustoId', vehicleForm)}
                onChange={(e) => updateVehicleField('centroCustoId', e.target.value)}
              >
                <option value="">Sem classificação</option>
                {(company.centrosCusto || []).filter((centro) => centro.ativo).map((centro) => <option key={centro.id} value={centro.id}>{centro.nome}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Eixos (2 a 6)" error={vehicleValidation.errorFor('eixos')}>
                <input
                  name="eixos"
                  data-field="eixos"
                  type="number"
                  min="2"
                  max="6"
                  required
                  className="inp mono"
                  value={vehicleForm.eixos}
                  onBlur={() => vehicleValidation.handleFieldBlur('eixos', vehicleForm)}
                  onChange={(e) => updateVehicleField('eixos', e.target.value)}
                />
              </Field>
              <Field label="KM atual" error={vehicleValidation.errorFor('kmAtual')}>
                <input
                  name="kmAtual"
                  data-field="kmAtual"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={vehicleForm.kmAtual}
                  onBlur={() => vehicleValidation.handleFieldBlur('kmAtual', vehicleForm)}
                  onChange={(e) => updateVehicleField('kmAtual', e.target.value)}
                />
              </Field>
            </div>
            <FormActions
              onCancel={closeVehicleModal}
              label="Salvar veículo"
              disabled={companyLimitReached}
            />
          </form>
        </Modal>
      )}

      {presentTire && (!liveMode || capabilities.canManageTires) && (
        <Modal open={showTireModal} title={editingTireId ? 'Editar pneu' : 'Cadastrar pneu'} onClose={closeTireModal}>
          <form
            ref={tireValidation.formRef}
            noValidate
            onSubmit={editingTireId ? handleUpdateTire : handleCreateTire}
            className="space-y-3"
          >
            <FormErrorBanner message={tireValidation.formError} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nº fogo" error={tireValidation.errorFor('fogo')}>
                <input
                  name="fogo"
                  data-field="fogo"
                  required
                  className="inp mono"
                  placeholder="375"
                  value={tireForm.fogo}
                  onBlur={() => tireValidation.handleFieldBlur('fogo', tireForm)}
                  onChange={(e) => updateTireField('fogo', e.target.value)}
                />
              </Field>
              <Field label="Medida" error={tireValidation.errorFor('medida')}>
                <input
                  name="medida"
                  data-field="medida"
                  list="ef-medidas-regras"
                  className="inp mono"
                  value={tireForm.medida}
                  onBlur={() => tireValidation.handleFieldBlur('medida', tireForm)}
                  onChange={(e) => updateTireField('medida', e.target.value)}
                />
              </Field>
            </div>
            <Field label="Marca / modelo" error={tireValidation.errorFor('marca')}>
              <input
                name="marca"
                data-field="marca"
                required
                list="ef-marcas-regras"
                className="inp"
                value={tireForm.marca}
                onBlur={() => tireValidation.handleFieldBlur('marca', tireForm)}
                onChange={(e) => updateTireField('marca', e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Sulco (mm)" error={tireValidation.errorFor('sulcoMm')}>
                <input
                  name="sulcoMm"
                  data-field="sulcoMm"
                  type="number"
                  step="0.1"
                  className="inp mono"
                  value={tireForm.sulcoMm}
                  onBlur={() => tireValidation.handleFieldBlur('sulcoMm', tireForm)}
                  onChange={(e) => updateTireField('sulcoMm', e.target.value)}
                />
              </Field>
              <Field label="Recapagens" error={tireValidation.errorFor('recapagens')}>
                <input
                  name="recapagens"
                  data-field="recapagens"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={tireForm.recapagens}
                  onBlur={() => tireValidation.handleFieldBlur('recapagens', tireForm)}
                  onChange={(e) => updateTireField('recapagens', e.target.value)}
                />
              </Field>
              <Field
                label={editingTireId ? 'KM acumulado' : 'KM inicial'}
                error={tireValidation.errorFor('kmInicial')}
              >
                <input
                  name="kmInicial"
                  data-field="kmInicial"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={tireForm.kmInicial}
                  onBlur={() => tireValidation.handleFieldBlur('kmInicial', tireForm)}
                  onChange={(e) => updateTireField('kmInicial', e.target.value)}
                />
              </Field>
            </div>
            <datalist id="ef-marcas-regras">
              {[
                ...new Set([
                  ...(company.regrasModelos || []).map((r) => r.marca),
                  ...tires.map((t) => t.marca),
                ]),
              ].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <datalist id="ef-medidas-regras">
              {[
                ...new Set([
                  ...(company.regrasModelos || []).map((r) => r.medida).filter(Boolean),
                  ...tires.map((t) => t.medida),
                ]),
              ].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            {tireForm.marca.trim() &&
              (() => {
                const lim = getTireLimits(
                  {
                    marca: tireForm.marca,
                    medida: tireForm.medida,
                    recapagens: Number(tireForm.recapagens) || 0,
                  },
                  company
                );
                return lim.rule ? (
                  <div
                    className="ef-t12_5 px-3 py-2 rounded-lg"
                    style={{ background: 'var(--teal-soft)', color: 'var(--teal-ink)' }}
                  >
                    Regra do modelo reconhecida: próximo aviso{' '}
                    {lim.etapa
                      ? `da ${lim.etapa}ª recapagem aos ${formatNumber(lim.kmRecapar)} km`
                      : 'apenas de sucata'}{' '}
                    · sucata aos {formatNumber(lim.kmSucatear)} km.
                  </div>
                ) : (
                  <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                    Nenhuma regra cadastrada para este modelo/tamanho: serão usados os limites
                    gerais.
                  </div>
                );
              })()}
            <Field label="Local no estoque" error={tireValidation.errorFor('localEstoque')}>
              <input
                name="localEstoque"
                data-field="localEstoque"
                className="inp"
                value={tireForm.localEstoque}
                onBlur={() => tireValidation.handleFieldBlur('localEstoque', tireForm)}
                onChange={(e) => updateTireField('localEstoque', e.target.value)}
              />
            </Field>
            <FormActions
              onCancel={closeTireModal}
              label={editingTireId ? 'Salvar alterações' : 'Salvar pneu'}
              v="primary"
            />
          </form>
        </Modal>
      )}

      {presentMaintenance && (!liveMode || capabilities.canManageMaintenances) && (
        <Modal open={showMaintenanceModal}
          wide
          title={editingMaintId ? 'Editar manutenção' : 'Lançar manutenção'}
          onClose={closeMaintenanceModal}
        >
          <form
            ref={maintValidation.formRef}
            noValidate
            onSubmit={editingMaintId ? handleUpdateMaintenance : handleCreateMaintenance}
            className="space-y-3"
          >
            <FormErrorBanner message={maintValidation.formError} />
            <Field label="Veículo" error={maintValidation.errorFor('veiculoId')}>
              <select
                name="veiculoId"
                data-field="veiculoId"
                required
                className="inp"
                value={maintenanceForm.veiculoId}
                onBlur={() => maintValidation.handleFieldBlur('veiculoId', maintenanceForm)}
                onChange={(e) => updateMaintField('veiculoId', e.target.value, ['km'])}
              >
                <option value="">Selecione o veículo...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.placa} — {v.modelo}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nº da O.S. (opcional)" error={maintValidation.errorFor('osNumero')}>
                <input
                  name="osNumero"
                  data-field="osNumero"
                  className="inp mono"
                  value={maintenanceForm.osNumero}
                  onChange={(e) => updateMaintField('osNumero', e.target.value)}
                />
              </Field>
              <Field label="Tipo" error={maintValidation.errorFor('tipo')}>
                <select
                  name="tipo"
                  data-field="tipo"
                  className="inp"
                  value={maintenanceForm.tipo}
                  onBlur={() => maintValidation.handleFieldBlur('tipo', maintenanceForm)}
                  onChange={(e) => updateMaintField('tipo', e.target.value as TipoManutencao)}
                >
                  <option>Preventiva</option>
                  <option>Corretiva</option>
                  {/* Pneus/Recapagem saiu dos novos lançamentos (use Pneus e estoque).
                      A opção só aparece ao editar um registro histórico que já a usa. */}
                  {maintenanceForm.tipo === 'Pneus / Recapagem' && editingMaintId && (
                    <option>Pneus / Recapagem</option>
                  )}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Categoria da manutenção" error={maintValidation.errorFor('categoria')}>
                <select
                  name="categoria"
                  data-field="categoria"
                  required
                  className="inp"
                  value={maintenanceForm.categoria}
                  onBlur={() => maintValidation.handleFieldBlur('categoria', maintenanceForm)}
                  onChange={(e) => updateMaintField('categoria', e.target.value)}
                >
                  <option value="">Selecione...</option>
                  {CATEGORIAS_MANUTENCAO.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {maintenanceForm.categoria &&
                    !(CATEGORIAS_MANUTENCAO as readonly string[]).includes(maintenanceForm.categoria) && (
                      <option value={maintenanceForm.categoria}>{maintenanceForm.categoria}</option>
                    )}
                </select>
              </Field>
              <Field
                label="KM do veículo nesta manutenção"
                error={maintValidation.errorFor('km')}
              >
                <input
                  name="km"
                  data-field="km"
                  type="number"
                  min="0"
                  required
                  className="inp mono"
                  value={maintenanceForm.km}
                  onBlur={() => maintValidation.handleFieldBlur('km', maintenanceForm)}
                  onChange={(e) => updateMaintField('km', e.target.value)}
                />
              </Field>
            </div>
            {(() => {
              const vv = vehicles.find((v) => v.id === maintenanceForm.veiculoId);
              if (!vv) return null;
              return (
                <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                  Hodômetro atual de {vv.placa}: {formatNumber(vv.kmAtual)} km. O KM informado
                  atualiza o hodômetro do veículo.
                </div>
              );
            })()}
            {(() => {
              const selectedVehicle = vehicles.find((v) => v.id === maintenanceForm.veiculoId);
              const ccRules = selectedVehicle?.centroCustoId
                ? (company.centrosCusto || []).find((c) => c.id === selectedVehicle.centroCustoId)?.regrasManutencao || []
                : [];
              const allRules = [...(company.regrasManutencao || []), ...ccRules];
              const pecasSugeridas = [
                ...new Set(
                  allRules
                    .filter(
                      (r) =>
                        !maintenanceForm.categoria ||
                        sameMaintenanceCategory(r.categoria, maintenanceForm.categoria)
                    )
                    .map((r) => r.peca)
                    .filter(Boolean)
                ),
              ];
              return (
                <datalist id="ef-pecas">
                  {pecasSugeridas.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              );
            })()}
            <Field
              label="Peça / serviço da preventiva (opcional)"
              error={maintValidation.errorFor('peca')}
            >
              <input
                name="peca"
                data-field="peca"
                list="ef-pecas"
                className="inp"
                placeholder="Ex.: Pastilhas de freio ou Lavagem geral de cabine/chassi"
                value={maintenanceForm.peca}
                onChange={(e) => updateMaintField('peca', e.target.value)}
              />
            </Field>
            <Field label="Descrição do serviço" error={maintValidation.errorFor('descricao')}>
              <input
                name="descricao"
                data-field="descricao"
                required
                className="inp"
                value={maintenanceForm.descricao}
                onBlur={() => maintValidation.handleFieldBlur('descricao', maintenanceForm)}
                onChange={(e) => updateMaintField('descricao', e.target.value)}
              />
            </Field>
            <Field label="Oficina / fornecedor" error={maintValidation.errorFor('fornecedor')}>
              <input
                name="fornecedor"
                data-field="fornecedor"
                className="inp"
                value={maintenanceForm.fornecedor}
                onChange={(e) => updateMaintField('fornecedor', e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data" error={maintValidation.errorFor('data')}>
                <input
                  name="data"
                  data-field="data"
                  type="date"
                  className="inp"
                  value={maintenanceForm.data}
                  onBlur={() => maintValidation.handleFieldBlur('data', maintenanceForm)}
                  onChange={(e) => updateMaintField('data', e.target.value, ['km', 'pgVenc'])}
                />
              </Field>
              <Field label="Valor (R$)" error={maintValidation.errorFor('valor')}>
                <input
                  name="valor"
                  data-field="valor"
                  type="number"
                  step="0.01"
                  required
                  className="inp mono"
                  value={maintenanceForm.valor}
                  onBlur={() => maintValidation.handleFieldBlur('valor', maintenanceForm)}
                  onChange={(e) => updateMaintField('valor', e.target.value)}
                />
              </Field>
            </div>
            <div className="ef-finopts space-y-3">
                <label className="ef-check">
                  <input
                    type="checkbox"
                    checked={maintenanceForm.integrarFinanceiro}
                    onChange={(e) =>
                      updateMaintField('integrarFinanceiro', e.target.checked, ['pgParcelas', 'pgVenc'])
                    }
                  />
                  <span><b>Integrar com o financeiro</b><span className="block ef-t12_5" style={{ color: 'var(--mute)' }}>Lança esta ordem de serviço na área Financeiro, com parcelas e vencimento.</span></span>
                </label>
                {maintenanceForm.integrarFinanceiro && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Condição de pagamento">
                      <select
                        name="pgForma"
                        data-field="pgForma"
                        className="inp"
                        value={maintenanceForm.pgForma}
                        onChange={(e) =>
                          updateMaintField('pgForma', e.target.value as 'avista' | 'parcelado', ['pgParcelas'])
                        }
                      >
                        <option value="avista">À vista</option><option value="parcelado">Parcelado</option>
                      </select>
                    </Field>
                    <Field label="Meio de pagamento">
                      <select
                        name="pgMeio"
                        data-field="pgMeio"
                        className="inp"
                        value={maintenanceForm.pgMeio}
                        onChange={(e) => updateMaintField('pgMeio', e.target.value)}
                      >
                        <option>Boleto</option><option>Pix</option><option>Transferência</option><option>Débito automático</option><option>Cartão</option><option>Dinheiro</option><option>Outro</option>
                      </select>
                    </Field>
                    <Field
                      label="Quantidade de parcelas"
                      error={maintValidation.errorFor('pgParcelas')}
                    >
                      <input
                        name="pgParcelas"
                        data-field="pgParcelas"
                        type="number"
                        min="2"
                        max="48"
                        disabled={maintenanceForm.pgForma !== 'parcelado'}
                        className="inp mono"
                        value={maintenanceForm.pgForma === 'parcelado' ? maintenanceForm.pgParcelas : 1}
                        onBlur={() => maintValidation.handleFieldBlur('pgParcelas', maintenanceForm)}
                        onChange={(e) => updateMaintField('pgParcelas', e.target.value)}
                      />
                    </Field>
                    <div className="col-span-2">
                      <Field
                        label={maintenanceForm.pgForma === 'parcelado' ? 'Vencimento da 1ª parcela' : 'Vencimento'}
                        error={maintValidation.errorFor('pgVenc')}
                      >
                        <input
                          name="pgVenc"
                          data-field="pgVenc"
                          type="date"
                          required
                          className="inp"
                          value={maintenanceForm.pgVenc || maintenanceForm.data}
                          onBlur={() => maintValidation.handleFieldBlur('pgVenc', maintenanceForm)}
                          onChange={(e) => updateMaintField('pgVenc', e.target.value)}
                        />
                      </Field>
                    </div>
                  </div>
                )}
            </div>
            <FormActions
              onCancel={closeMaintenanceModal}
              label={editingMaintId ? 'Salvar alterações' : 'Salvar manutenção'}
            />
          </form>
        </Modal>
      )}

      {presentFuel && (!liveMode || capabilities.canManageFuelings) && (
        <Modal open={showFuelModal}
          wide
          title={editingFuelId ? 'Editar abastecimento' : 'Lançar abastecimento'}
          onClose={closeFuelModal}
        >
          <form
            ref={fuelValidation.formRef}
            noValidate
            onSubmit={editingFuelId ? handleUpdateFuel : handleCreateFuel}
            className="space-y-3"
          >
            <FormErrorBanner message={fuelValidation.formError} />
            <Field label="Veículo abastecido" error={fuelValidation.errorFor('veiculoId')}>
              <select
                name="veiculoId"
                data-field="veiculoId"
                required
                className="inp"
                value={fuelForm.veiculoId}
                onBlur={() => fuelValidation.handleFieldBlur('veiculoId', fuelForm)}
                onChange={(e) => {
                  const next = { ...fuelForm, veiculoId: e.target.value, viagemId: '' };
                  setFuelForm(next);
                  fuelValidation.handleFieldChange('veiculoId', next, ['km', 'viagemId']);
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
            {(
              <Field
                label="Viagem (opcional)"
                error={fuelValidation.errorFor('viagemId')}
                help={
                  fuelForm.viagemId
                    ? 'O valor total será lançado como despesa de abastecimento desta viagem.'
                    : 'Sem viagem, o abastecimento é salvo normalmente no histórico do veículo.'
                }
              >
                <select
                  name="viagemId"
                  data-field="viagemId"
                  className="inp"
                  disabled={!fuelForm.veiculoId}
                  value={fuelForm.viagemId}
                  onChange={(e) => updateFuelField('viagemId', e.target.value, ['km'])}
                >
                  <option value="">Sem viagem — abastecimento avulso</option>
                  {trips
                    .filter((t) => t.veiculoId === fuelForm.veiculoId)
                    .sort((a, b) => b.numero - a.numero)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        Viagem nº {t.numero} · {t.data}
                        {t.kmFinal === null ? ' · em andamento' : ''}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Combustível" error={fuelValidation.errorFor('tipo')}>
                <select
                  name="tipo"
                  data-field="tipo"
                  className="inp"
                  value={fuelForm.tipo}
                  onChange={(e) => updateFuelField('tipo', e.target.value as TipoCombustivel)}
                >
                  {TIPOS_COMBUSTIVEL.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Data do abastecimento" error={fuelValidation.errorFor('data')}>
                <input
                  name="data"
                  data-field="data"
                  type="date"
                  required
                  className="inp"
                  value={fuelForm.data}
                  onBlur={() => fuelValidation.handleFieldBlur('data', fuelForm)}
                  onChange={(e) => updateFuelField('data', e.target.value, ['km'])}
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Litros" error={fuelValidation.errorFor('litros')}>
                <input
                  name="litros"
                  data-field="litros"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  className="inp mono"
                  value={fuelForm.litros}
                  onBlur={() => fuelValidation.handleFieldBlur('litros', fuelForm)}
                  onChange={(e) => updateFuelField('litros', e.target.value)}
                />
              </Field>
              <Field label="Valor unitário (R$/L)" error={fuelValidation.errorFor('valorUnit')}>
                <input
                  name="valorUnit"
                  data-field="valorUnit"
                  type="number"
                  min="0"
                  step="0.001"
                  required
                  className="inp mono"
                  value={fuelForm.valorUnit}
                  onBlur={() => fuelValidation.handleFieldBlur('valorUnit', fuelForm)}
                  onChange={(e) => updateFuelField('valorUnit', e.target.value)}
                />
              </Field>
              <Field label="Valor total (R$)">
                <input
                  readOnly
                  tabIndex={-1}
                  className="inp mono"
                  value={
                    Number(fuelForm.litros) > 0 && Number(fuelForm.valorUnit) > 0
                      ? formatCurrency(
                          Math.round(Number(fuelForm.litros) * Number(fuelForm.valorUnit) * 100) /
                            100
                        )
                      : ''
                  }
                />
              </Field>
            </div>
            <Field label="KM do veículo neste abastecimento" error={fuelValidation.errorFor('km')}>
              <input
                name="km"
                data-field="km"
                type="number"
                min="0"
                required
                className="inp mono"
                value={fuelForm.km}
                onBlur={() => fuelValidation.handleFieldBlur('km', fuelForm)}
                onChange={(e) => updateFuelField('km', e.target.value)}
              />
            </Field>
            {(() => {
              const vv = vehicles.find((v) => v.id === fuelForm.veiculoId);
              if (!vv) return null;
              const comb = fuelings
                .filter(
                  (f) =>
                    f.veiculoId === vv.id &&
                    f.id !== editingFuelId &&
                    f.tipo !== 'Arla' &&
                    f.data <= fuelForm.data
                )
                .sort(cmpFuel);
              const ant = comb[comb.length - 1];
              const km = Number(fuelForm.km);
              const lt = Number(fuelForm.litros);
              const media =
                fuelForm.tipo !== 'Arla' && ant && km > Number(ant.km) && lt > 0
                  ? (km - Number(ant.km)) / lt
                  : null;
              return (
                <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                  Hodômetro atual de {vv.placa}: {formatNumber(vv.kmAtual)} km.{' '}
                  {ant
                    ? `Último abastecimento de combustível: ${formatNumber(ant.km)} km (${
                        ant.data
                      }).`
                    : 'Primeiro abastecimento de combustível deste veículo: a média começa no próximo.'}
                  {fuelForm.tipo === 'Arla'
                    ? ' Arla não entra no cálculo de média.'
                    : media !== null
                    ? ` Média deste abastecimento: ${formatDec(media)} km/l.`
                    : ''}
                </div>
              );
            })()}
            <Field label="Fornecedor (posto)" error={fuelValidation.errorFor('fornecedor')}>
              <input
                name="fornecedor"
                data-field="fornecedor"
                className="inp"
                value={fuelForm.fornecedor}
                onChange={(e) => updateFuelField('fornecedor', e.target.value)}
              />
            </Field>
            <FormActions
              onCancel={closeFuelModal}
              label={editingFuelId ? 'Salvar alterações' : 'Salvar abastecimento'}
              v="primary"
            />
          </form>
        </Modal>
      )}

      {presentFine && (!liveMode || capabilities.canManageFines) && (
        <Modal open={showFineModal}
          wide
          title={
            editingFineId
              ? fineForm.tipoLancamento === 'NIC'
                ? 'Editar NIC'
                : 'Editar multa'
              : fineForm.tipoLancamento === 'NIC'
              ? 'Lançar NIC'
              : 'Lançar multa'
          }
          onClose={closeFineModal}
        >
          <form
            ref={fineValidation.formRef}
            noValidate
            onSubmit={editingFineId ? handleUpdateFine : handleCreateFine}
            className="space-y-3"
          >
            <FormErrorBanner message={fineValidation.formError} />
            {!editingFineId && (
              <div>
                <span className="lbl">Tipo de lançamento</span>
                <div className="seg">
                  <button
                    type="button"
                    className={fineForm.tipoLancamento === 'Multa' ? 'on' : ''}
                    onClick={() => {
                      fineValidation.resetValidation();
                      setFineForm({ ...emptyFine(), tipoLancamento: 'Multa', veiculoId: fineForm.veiculoId });
                    }}
                  >
                    Multa
                  </button>
                  <button
                    type="button"
                    className={fineForm.tipoLancamento === 'NIC' ? 'on' : ''}
                    onClick={() => {
                      fineValidation.resetValidation();
                      setFineForm({ ...emptyFine(), tipoLancamento: 'NIC' });
                    }}
                  >
                    NIC (vincular a uma multa)
                  </button>
                </div>
              </div>
            )}
            {fineForm.tipoLancamento === 'NIC' && (() => {
              const original = fines.find((x) => x.id === fineForm.multaOrigemId);
              const q = normPlaca(fineForm.buscaOrigem);
              const qTxt = fineForm.buscaOrigem.trim().toLowerCase();
              const candidatas = multasVinculaveis(fines)
                .filter((m) => {
                  if (!qTxt) return true;
                  const veh = vehicles.find((v) => v.id === m.veiculoId);
                  return (
                    (m.codigo || '').toLowerCase().includes(qTxt) ||
                    m.ait.toLowerCase().includes(qTxt) ||
                    (q && normPlaca(veh?.placa).includes(q)) ||
                    m.motivo.toLowerCase().includes(qTxt)
                  );
                })
                .slice(0, 6);
              return (
                <div className="space-y-2">
                  <Field
                    label="Multa original (busque pelo ID, AIT ou placa)"
                    error={fineValidation.errorFor('multaOrigemId')}
                  >
                    <input
                      name="multaOrigemId"
                      data-field="multaOrigemId"
                      className="inp"
                      placeholder="Ex.: MUL-2026-0001, AIT ou placa"
                      disabled={!!editingFineId}
                      value={fineForm.buscaOrigem}
                      onChange={(e) => setFineForm({ ...fineForm, buscaOrigem: e.target.value })}
                    />
                  </Field>
                  {!editingFineId && (
                    <div className="card overflow-hidden" role="listbox" aria-label="Multas encontradas">
                      {candidatas.length === 0 ? (
                        <div className="p-3 ef-t13" style={{ color: 'var(--mute)' }}>
                          Nenhuma multa encontrada.
                        </div>
                      ) : (
                        candidatas.map((m) => {
                          const veh = vehicles.find((v) => v.id === m.veiculoId);
                          const on = m.id === fineForm.multaOrigemId;
                          return (
                            <button
                              type="button"
                              role="option"
                              aria-selected={on}
                              key={m.id}
                              className="w-full text-left flex items-center justify-between gap-3 px-3 ef-py2_5"
                              style={{
                                background: on ? 'var(--teal-wash)' : 'transparent',
                                borderBottom: '1px solid var(--line2)',
                              }}
                              onClick={() => {
                                const next = {
                                  ...fineForm,
                                  multaOrigemId: m.id,
                                  veiculoId: m.veiculoId,
                                  ait: m.ait,
                                  motivo: fineForm.motivo || `NIC · ${m.motivo}`,
                                  valor:
                                    fineForm.valor ||
                                    String(Math.round((m.valorOriginal ?? m.valor) * NIC_MULTIPLICADOR * 100) / 100),
                                };
                                setFineForm(next);
                                fineValidation.handleFieldChange('multaOrigemId', next, [
                                  'veiculoId',
                                  'motivo',
                                  'valor',
                                ]);
                              }}
                            >
                              <span className="min-w-0">
                                <span className="mono font-bold ef-t13">{m.codigo || m.id}</span>{' '}
                                <span className="mono ef-t12_5">{veh?.placa || 'N/A'}</span>
                                <span className="block ef-t12 truncate" style={{ color: 'var(--mute)' }}>
                                  {m.ait} · {m.data} · {m.motivo}
                                </span>
                              </span>
                              <span className="mono ef-t12_5 font-bold shrink-0">{formatCurrency(m.valorOriginal ?? m.valor)}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                  {original && (
                    <div className="ef-t12_5" style={{ color: 'var(--teal-ink)' }}>
                      Vinculada à multa <b>{original.codigo || original.id}</b> · {original.ait}. O valor sugerido é a multa original × {NIC_MULTIPLICADOR}; ajuste se necessário.
                    </div>
                  )}
                </div>
              );
            })()}
            <Field label="Veículo" error={fineValidation.errorFor('veiculoId')}>
              <select
                name="veiculoId"
                data-field="veiculoId"
                required
                className="inp"
                disabled={fineForm.tipoLancamento === 'NIC'}
                value={fineForm.veiculoId}
                onBlur={() => fineValidation.handleFieldBlur('veiculoId', fineForm)}
                onChange={(e) => updateFineField('veiculoId', e.target.value)}
              >
                <option value="">Selecione o veículo...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.placa} — {v.modelo}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nº do AIT (opcional)" error={fineValidation.errorFor('ait')}>
                <input
                  name="ait"
                  data-field="ait"
                  className="inp mono"
                  value={fineForm.ait}
                  onChange={(e) => updateFineField('ait', e.target.value)}
                />
              </Field>
              <Field label="Status" error={fineValidation.errorFor('status')}>
                <select
                  name="status"
                  data-field="status"
                  className="inp"
                  value={fineForm.status}
                  onChange={(e) => updateFineField('status', e.target.value as StatusMulta)}
                >
                  <option>Pendente</option>
                  <option>Paga</option>
                  <option>Em Recurso</option>
                </select>
              </Field>
            </div>
            <Field label="Motivo da infração" error={fineValidation.errorFor('motivo')}>
              <input
                name="motivo"
                data-field="motivo"
                required
                className="inp"
                value={fineForm.motivo}
                onBlur={() => fineValidation.handleFieldBlur('motivo', fineForm)}
                onChange={(e) => updateFineField('motivo', e.target.value)}
              />
            </Field>
            {fineForm.tipoLancamento !== 'NIC' && (
            <div>
              <span className="lbl">Condutor da infração</span>
              <div className="seg">
                <button
                  type="button"
                  className={fineForm.identificado ? 'on' : ''}
                  onClick={() => updateFineField('identificado', true, ['motorista', 'pontos'])}
                >
                  Motorista identificado
                </button>
                <button
                  type="button"
                  className={!fineForm.identificado ? 'on' : ''}
                  onClick={() => updateFineField('identificado', false, ['motorista', 'pontos'])}
                >
                  Não identificado
                </button>
              </div>
            </div>
            )}
            {fineForm.identificado && fineForm.tipoLancamento !== 'NIC' && (
              <Field label="Motorista" error={fineValidation.errorFor('motorista')}>
                <input
                  name="motorista"
                  data-field="motorista"
                  required
                  className="inp"
                  value={fineForm.motorista}
                  onBlur={() => fineValidation.handleFieldBlur('motorista', fineForm)}
                  onChange={(e) => updateFineField('motorista', e.target.value)}
                />
              </Field>
            )}
            <div className="grid grid-cols-3 gap-3">
              <Field label="Data" error={fineValidation.errorFor('data')}>
                <input
                  name="data"
                  data-field="data"
                  type="date"
                  className="inp"
                  value={fineForm.data}
                  onBlur={() => fineValidation.handleFieldBlur('data', fineForm)}
                  onChange={(e) => updateFineField('data', e.target.value, ['pgVenc'])}
                />
              </Field>
              <Field label="Pontos" error={fineValidation.errorFor('pontos')}>
                <input
                  name="pontos"
                  data-field="pontos"
                  type="number"
                  min="0"
                  disabled={!fineForm.identificado || fineForm.tipoLancamento === 'NIC'}
                  className="inp mono"
                  value={fineForm.identificado && fineForm.tipoLancamento !== 'NIC' ? fineForm.pontos : 0}
                  onBlur={() => fineValidation.handleFieldBlur('pontos', fineForm)}
                  onChange={(e) => updateFineField('pontos', e.target.value)}
                />
              </Field>
              <Field
                label={
                  fineForm.tipoLancamento === 'NIC'
                    ? 'Valor da NIC (R$)'
                    : fineForm.identificado
                    ? 'Valor (R$)'
                    : 'Valor da multa original (R$)'
                }
                error={fineValidation.errorFor('valor')}
              >
                <input
                  name="valor"
                  data-field="valor"
                  type="number"
                  step="0.01"
                  required
                  className="inp mono"
                  value={fineForm.valor}
                  onBlur={() => fineValidation.handleFieldBlur('valor', fineForm)}
                  onChange={(e) => updateFineField('valor', e.target.value)}
                />
              </Field>
            </div>
            {!fineForm.identificado && fineForm.tipoLancamento !== 'NIC' && (
              <div
                className="ef-t13 px-3 ef-py2_5 rounded-lg"
                style={{ background: 'var(--amber-soft)', color: 'var(--amber-ink)' }}
              >
                Sem identificar o condutor, a empresa recebe a multa NIC. Original{' '}
                {formatCurrency(Number(fineForm.valor) || 0)} + NIC (×{NIC_MULTIPLICADOR}){' '}
                {formatCurrency((Number(fineForm.valor) || 0) * NIC_MULTIPLICADOR)} ={' '}
                <b>{formatCurrency((Number(fineForm.valor) || 0) * (1 + NIC_MULTIPLICADOR))}</b>. Não
                gera pontos na CNH.
              </div>
            )}
            <div className="ef-finopts space-y-3">
                <label className="ef-check">
                  <input
                    type="checkbox"
                    checked={fineForm.integrarFinanceiro}
                    onChange={(e) =>
                      updateFineField('integrarFinanceiro', e.target.checked, ['pgParcelas', 'pgVenc'])
                    }
                  />
                  <span><b>Integrar com o financeiro</b><span className="block ef-t12_5" style={{ color: 'var(--mute)' }}>Lança esta multa na área Financeiro, com parcelas e vencimento.</span></span>
                </label>
                {fineForm.integrarFinanceiro && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Condição de pagamento">
                      <select
                        name="pgForma"
                        data-field="pgForma"
                        className="inp"
                        value={fineForm.pgForma}
                        onChange={(e) =>
                          updateFineField('pgForma', e.target.value as 'avista' | 'parcelado', ['pgParcelas'])
                        }
                      >
                        <option value="avista">À vista</option><option value="parcelado">Parcelado</option>
                      </select>
                    </Field>
                    <Field label="Meio de pagamento">
                      <select
                        name="pgMeio"
                        data-field="pgMeio"
                        className="inp"
                        value={fineForm.pgMeio}
                        onChange={(e) => updateFineField('pgMeio', e.target.value)}
                      >
                        <option>Boleto</option><option>Pix</option><option>Transferência</option><option>Débito automático</option><option>Cartão</option><option>Dinheiro</option><option>Outro</option>
                      </select>
                    </Field>
                    <Field
                      label="Quantidade de parcelas"
                      error={fineValidation.errorFor('pgParcelas')}
                    >
                      <input
                        name="pgParcelas"
                        data-field="pgParcelas"
                        type="number"
                        min="2"
                        max="48"
                        disabled={fineForm.pgForma !== 'parcelado'}
                        className="inp mono"
                        value={fineForm.pgForma === 'parcelado' ? fineForm.pgParcelas : 1}
                        onBlur={() => fineValidation.handleFieldBlur('pgParcelas', fineForm)}
                        onChange={(e) => updateFineField('pgParcelas', e.target.value)}
                      />
                    </Field>
                    <div className="col-span-2">
                      <Field
                        label={fineForm.pgForma === 'parcelado' ? 'Vencimento da 1ª parcela' : 'Vencimento'}
                        error={fineValidation.errorFor('pgVenc')}
                      >
                        <input
                          name="pgVenc"
                          data-field="pgVenc"
                          type="date"
                          required
                          className="inp"
                          value={fineForm.pgVenc || fineForm.data}
                          onBlur={() => fineValidation.handleFieldBlur('pgVenc', fineForm)}
                          onChange={(e) => updateFineField('pgVenc', e.target.value)}
                        />
                      </Field>
                    </div>
                  </div>
                )}
            </div>
            <FormActions
              onCancel={closeFineModal}
              label={editingFineId ? 'Salvar alterações' : fineForm.tipoLancamento === 'NIC' ? 'Salvar NIC' : 'Salvar multa'}
              v="danger"
            />
          </form>
        </Modal>
      )}
    </>
  );
};
