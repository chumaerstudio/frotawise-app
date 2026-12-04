'use client';

import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  Upload,
  Settings,
  CheckCircle2,
  Plus,
  Wrench,
  Pencil,
  Trash2,
  Building2,
  SlidersHorizontal,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import {
  APP_VERSION,
  CATEGORIAS_MANUTENCAO,
  SCHEMA_VERSION,
  formatMaintenanceCategory,
  formatNumber,
  sameMaintenanceCategory,
} from '@/services/api';
import { findTireRule, normMedida, normTxt } from '@/services/pneusService';
import { Btn, Chip, Empty, Field, FormErrorBanner, SectionHead, cx } from '@/components/ui';
import { CentroCusto, RegraManutencaoPreventiva, RegraModeloPneu } from '@/types/frotawise';
import { httpClient } from '@/lib/http/client';
import { normalizarViagens } from '@/services/viagensService';
import { normalizarMultas } from '@/services/multasService';
import { normalizarCustosFixos } from '@/services/custosFixosService';
import { friendlyError } from '@/lib/errors';
import { useFormValidation } from '@/hooks/useFormValidation';
import {
  normalizeMaintenanceCategory,
  validateCnpj,
  validateInteger,
  validateMaintenanceCategory,
  validateOptionalMaxLength,
  validateRequiredText,
} from '@/lib/validation';

export default function MalhaPneusConfigPage() {
  const {
    company,
    setCompany,
    vehicles,
    setVehicles,
    tires,
    setTires,
    maintenances,
    setMaintenances,
    setFines,
    setFuelings,
    setTrips,
    setCustosFixos,
    preventiveList,
    showToast,
    handleExportBackup,
    liveMode,
    ensureFullDataLoaded,
    runLiveMutation,
    runLiveRequest,
    pendingMutationCount,
  } = useEstoquePneus();

  useEffect(() => {
    if (liveMode) {
      void ensureFullDataLoaded().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode]);
  const { capabilities, revalidarSessao } = useAuth();

  const canViewCompanySettings = !liveMode || capabilities.canViewCompanySettings;
  const canManageCompanySettings = !liveMode || capabilities.canManageCompanySettings;
  const canManageTireRules = !liveMode || capabilities.canManageTireRules;
  const canManageCostCenters = !liveMode || capabilities.canManageCostCenters;
  const canManageMalha = !liveMode || capabilities.canManageMalha;
  const canManagePreventiveRules = !liveMode || capabilities.canManagePreventiveRules;
  const canExportBackup = !liveMode || capabilities.canExportData;
  const canImportData = !liveMode || capabilities.canImportData;

  const emptyRule = { marca: '', medida: '', km1: '', km2: '', km3: '', kmSucata: '' };
  const [ruleForm, setRuleForm] = useState(emptyRule);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);

  const emptyMRule = { modelo: '', categoria: '', peca: '', km: '' };
  const [maintRuleForm, setMaintRuleForm] = useState(emptyMRule);
  const [editingMaintRuleId, setEditingMaintRuleId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [editingCentroId, setEditingCentroId] = useState<string | null>(null);
  const [centroForm, setCentroForm] = useState({
    nome: '',
    descricao: '',
    kmEstocar: '40000',
    kmRecapar: '75000',
    kmSucatear: '130000',
    alertaPneusKm: '5000',
    alertaPreventivaKm: '500',
  });
  const [centroTireRule, setCentroTireRule] = useState({
    marca: '',
    medida: '',
    km1: '',
    km2: '',
    km3: '',
    kmSucata: '',
  });
  const [centroMaintRule, setCentroMaintRule] = useState({
    modelo: '',
    categoria: '',
    peca: '',
    km: '',
  });
  const [editingCentroMaintRuleId, setEditingCentroMaintRuleId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const r = company.regrasPneus;

  const companyAdminValidation = useFormValidation<{ nomeEmpresa: string; cnpj: string }>(
    (draft) => {
      const errs: Record<string, string> = {};
      const nome = draft.nomeEmpresa.trim();
      if (!nome) errs.nomeEmpresa = 'Informe o nome da empresa.';
      else if (nome.length < 2) errs.nomeEmpresa = 'O nome da empresa deve ter pelo menos 2 caracteres.';
      else if (nome.length > 255) errs.nomeEmpresa = 'O nome da empresa excede o limite de 255 caracteres.';
      const cnpjErr = validateCnpj(draft.cnpj);
      if (cnpjErr) errs.cnpj = cnpjErr;
      return errs;
    },
    { fieldOrder: ['nomeEmpresa', 'cnpj'] }
  );

  const generalTireRulesValidation = useFormValidation<{
    kmEstocar: string;
    kmRecapar: string;
    kmSucatear: string;
    alertaProximidadeKm: string;
  }>(
    (draft) => {
      const errs: Record<string, string> = {};
      const e1 = validateInteger(draft.kmEstocar, { required: true, min: 0, max: 10_000_000, label: 'KM para estocar' });
      if (e1) errs.kmEstocar = e1;
      const e2 = validateInteger(draft.kmRecapar, { required: true, min: 0, max: 10_000_000, label: 'KM para recapar' });
      if (e2) errs.kmRecapar = e2;
      const e3 = validateInteger(draft.kmSucatear, { required: true, min: 0, max: 10_000_000, label: 'KM para sucatear' });
      if (e3) errs.kmSucatear = e3;
      const e4 = validateInteger(draft.alertaProximidadeKm, {
        required: true,
        min: 0,
        max: 500_000,
        label: 'Antecedência do alerta de pneus (km)',
      });
      if (e4) errs.alertaProximidadeKm = e4;
      return errs;
    },
    { fieldOrder: ['kmEstocar', 'kmRecapar', 'kmSucatear', 'alertaProximidadeKm'] }
  );

  const centroValidation = useFormValidation<typeof centroForm>(
    (draft) => {
      const errs: Record<string, string> = {};
      const nome = draft.nome.trim();
      if (!nome) errs.nome = 'Informe o nome do Centro de Custo.';
      else if (nome.length < 2) errs.nome = 'O nome do Centro de Custo deve ter pelo menos 2 caracteres.';
      else if (nome.length > 150) errs.nome = 'O nome do Centro de Custo excede o limite de 150 caracteres.';
      const descErr = validateOptionalMaxLength(draft.descricao, 1000, 'Descrição');
      if (descErr) errs.descricao = descErr;
      const eEst = validateInteger(draft.kmEstocar, { required: true, min: 0, max: 10_000_000, label: 'Estocar (km)' });
      if (eEst) errs.kmEstocar = eEst;
      const eRec = validateInteger(draft.kmRecapar, { required: true, min: 0, max: 10_000_000, label: 'Recapar (km)' });
      if (eRec) errs.kmRecapar = eRec;
      const eSuc = validateInteger(draft.kmSucatear, { required: true, min: 0, max: 10_000_000, label: 'Sucatear (km)' });
      if (eSuc) errs.kmSucatear = eSuc;
      const eAP = validateInteger(draft.alertaPneusKm, { required: true, min: 0, max: 500_000, label: 'Alertar antes (km)' });
      if (eAP) errs.alertaPneusKm = eAP;
      const eAM = validateInteger(draft.alertaPreventivaKm, {
        required: true,
        min: 0,
        max: 500_000,
        label: 'Antecedência de alerta de manutenção (km)',
      });
      if (eAM) errs.alertaPreventivaKm = eAM;
      return errs;
    },
    {
      fieldOrder: ['nome', 'descricao', 'kmEstocar', 'kmRecapar', 'kmSucatear', 'alertaPneusKm', 'alertaPreventivaKm'],
      fieldAliases: {
        'regrasPneus.kmEstocar': 'kmEstocar',
        'regrasPneus.kmRecapar': 'kmRecapar',
        'regrasPneus.kmSucatear': 'kmSucatear',
        'regrasPneus.alertaProximidadeKm': 'alertaPneusKm',
        kmAlertaPreventiva: 'alertaPreventivaKm',
      },
    }
  );

  const centroTireValidation = useFormValidation<typeof centroTireRule>(
    (draft) => {
      const errs: Record<string, string> = {};
      const mErr = validateRequiredText(draft.marca, 'Informe a marca ou modelo do pneu.', {
        maxLength: 150,
        label: 'Marca / modelo',
      });
      if (mErr) errs.marca = mErr;
      const medErr = validateOptionalMaxLength(draft.medida, 80, 'Medida');
      if (medErr) errs.medida = medErr;
      const fields: Array<['km1' | 'km2' | 'km3' | 'kmSucata', string]> = [
        ['km1', '1º ciclo (km)'],
        ['km2', '2º ciclo (km)'],
        ['km3', '3º ciclo (km)'],
        ['kmSucata', 'Sucata (km)'],
      ];
      for (const [key, label] of fields) {
        const err = validateInteger(draft[key], { min: 0, max: 10_000_000, label });
        if (err) errs[key] = err;
      }
      if (!errs.km1 && !errs.km2 && !errs.km3 && !errs.kmSucata) {
        const nums = [
          Number(draft.km1) || 0,
          Number(draft.km2) || 0,
          Number(draft.km3) || 0,
          Number(draft.kmSucata) || 0,
        ];
        if (!nums.some((n) => n > 0)) {
          errs.km1 = 'Informe pelo menos um limite de quilometragem para o pneu.';
        }
      }
      return errs;
    },
    { fieldOrder: ['marca', 'medida', 'km1', 'km2', 'km3', 'kmSucata'] }
  );

  const centroMaintValidation = useFormValidation<typeof centroMaintRule>(
    (draft) => {
      const errs: Record<string, string> = {};
      const modErr = validateOptionalMaxLength(draft.modelo, 150, 'Modelo do veículo');
      if (modErr) errs.modelo = modErr;
      const catErr = validateMaintenanceCategory(draft.categoria);
      if (catErr) errs.categoria = catErr;
      const pecaErr = validateRequiredText(draft.peca, 'Informe a descrição do serviço ou peça.', {
        maxLength: 150,
        label: 'Descrição do serviço / peça',
      });
      if (pecaErr) errs.peca = pecaErr;
      const kmErr = validateInteger(draft.km, {
        required: true,
        min: 1,
        max: 10_000_000,
        label: 'Intervalo da preventiva (km)',
        requiredMessage: 'Informe o intervalo de quilometragem da manutenção preventiva.',
      });
      if (kmErr) errs.km = kmErr;
      return errs;
    },
    { fieldOrder: ['modelo', 'categoria', 'peca', 'km'] }
  );

  const malhaValidation = useFormValidation<typeof emptyRule>(
    (draft) => {
      const errs: Record<string, string> = {};
      const mErr = validateRequiredText(draft.marca, 'Informe o modelo/marca do pneu.');
      if (mErr) errs.marca = mErr;
      if (liveMode) {
        const medErr = validateRequiredText(draft.medida, 'Informe o tamanho/medida do pneu.');
        if (medErr) errs.medida = medErr;
      }
      const kmKeys: Array<['km1' | 'km2' | 'km3' | 'kmSucata', string]> = [
        ['km1', '1ª Recapagem (km)'],
        ['km2', '2ª Recapagem (km)'],
        ['km3', '3ª Recapagem (km)'],
        ['kmSucata', 'Sucata (km)'],
      ];
      for (const [key, label] of kmKeys) {
        const err = validateInteger(draft[key], { min: 0, max: 10_000_000, label });
        if (err) errs[key] = err;
      }
      if (!errs.km1 && !errs.km2 && !errs.km3 && !errs.kmSucata) {
        const entries: Array<['km1' | 'km2' | 'km3' | 'kmSucata', number]> = [
          ['km1', Number(draft.km1) || 0],
          ['km2', Number(draft.km2) || 0],
          ['km3', Number(draft.km3) || 0],
          ['kmSucata', Number(draft.kmSucata) || 0],
        ];
        const positive = entries.filter(([, val]) => val > 0);
        if (positive.length === 0) {
          errs.km1 = 'Informe ao menos uma quilometragem para a regra.';
        } else {
          for (let i = 1; i < positive.length; i += 1) {
            if (positive[i][1] <= positive[i - 1][1]) {
              errs[positive[i][0]] = 'As quilometragens devem crescer: 1ª < 2ª < 3ª recapagem < sucata.';
              break;
            }
          }
        }
      }
      const lista = company.regrasModelos || [];
      if (
        !errs.marca &&
        !errs.medida &&
        lista.some(
          (rg) =>
            rg.id !== editingRuleId &&
            normTxt(rg.marca) === normTxt(draft.marca) &&
            normMedida(rg.medida) === normMedida(draft.medida)
        )
      ) {
        errs.marca = 'Já existe uma regra para este modelo e tamanho. Edite a existente.';
      }
      return errs;
    },
    { fieldOrder: ['marca', 'medida', 'km1', 'km2', 'km3', 'kmSucata'] }
  );

  const maintRuleValidation = useFormValidation<typeof emptyMRule>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (liveMode && !draft.modelo.trim()) {
        errs.modelo = 'Selecione o modelo do veículo para a regra preventiva.';
      }
      const catErr = validateMaintenanceCategory(draft.categoria);
      if (catErr) errs.categoria = catErr;
      const pecaErr = validateRequiredText(draft.peca, 'Informe a descrição do serviço ou peça.');
      if (pecaErr) errs.peca = pecaErr;
      const kmErr = validateInteger(draft.km, {
        required: true,
        min: 1,
        max: 10_000_000,
        label: 'Intervalo da preventiva (km)',
        requiredMessage: 'Informe o intervalo de quilometragem da manutenção preventiva.',
      });
      if (kmErr) errs.km = kmErr;
      if (!errs.categoria && !errs.peca) {
        const lista = company.regrasManutencao || [];
        const catNorm = normalizeMaintenanceCategory(draft.categoria);
        if (
          lista.some(
            (rg) =>
              rg.id !== editingMaintRuleId &&
              sameMaintenanceCategory(rg.categoria, catNorm) &&
              normTxt(rg.peca) === normTxt(draft.peca) &&
              normTxt(rg.modelo) === normTxt(draft.modelo)
          )
        ) {
          errs.peca = 'Já existe uma regra preventiva para este modelo, categoria e serviço.';
        }
      }
      return errs;
    },
    { fieldOrder: ['modelo', 'categoria', 'peca', 'km'] }
  );

  const setRule = (k: 'kmEstocar' | 'kmRecapar' | 'kmSucatear', v: string) => {
    const nextRules = { ...r, [k]: Number(v) || 0 };
    setCompany({ ...company, regrasPneus: nextRules });
    generalTireRulesValidation.handleFieldChange(k, {
      kmEstocar: k === 'kmEstocar' ? v : String(r.kmEstocar ?? ''),
      kmRecapar: k === 'kmRecapar' ? v : String(r.kmRecapar ?? ''),
      kmSucatear: k === 'kmSucatear' ? v : String(r.kmSucatear ?? ''),
      alertaProximidadeKm: String(r.alertaProximidadeKm ?? 0),
    });
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canExportBackup) return;
    setImportError(null);
    if (liveMode) {
      showToast('Para importar informações, utilize uma planilha CSV ou XLSX.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const p = JSON.parse(String(ev.target?.result || '{}'));
        if (p.company) setCompany(p.company);
        if (Array.isArray(p.vehicles)) setVehicles(p.vehicles);
        if (Array.isArray(p.tires)) setTires(p.tires);
        if (Array.isArray(p.maintenances)) setMaintenances(p.maintenances);
        if (Array.isArray(p.fines)) setFines(normalizarMultas(p.fines));
        if (Array.isArray(p.fuelings)) setFuelings(p.fuelings);
        if (Array.isArray(p.trips)) setTrips(normalizarViagens(p.trips));
        if (Array.isArray(p.custosFixos)) setCustosFixos(normalizarCustosFixos(p.custosFixos));
        showToast('Backup restaurado com sucesso!');
      } catch {
        const msg = 'Arquivo inválido. Selecione um backup .json válido do ManagerWise.';
        setImportError(msg);
        showToast(msg, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportSpreadsheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canImportData) return;
    if (importing) return;
    setImportError(null);
    setImporting(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await httpClient.post('/onboarding/importar-planilha', form, {
        headers: { 'Content-Type': undefined },
      });
      showToast('Planilha importada: ' + JSON.stringify(result.data.importados));
      await revalidarSessao();
      window.location.reload();
    } catch (error: unknown) {
      const msg = friendlyError(error, 'Não foi possível importar a planilha.');
      setImportError(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await httpClient.get('/onboarding/modelo-planilha', { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'frotawise-modelo.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast('Não foi possível baixar o modelo.', 'error');
    }
  };

  const handleSaveCompanyAdmin = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canManageCompanySettings) return;
    if (!companyAdminValidation.validateAll({ nomeEmpresa: company.nomeEmpresa, cnpj: company.cnpj || '' })) {
      showToast('Corrija os campos destacados antes de salvar os dados da empresa.', 'error');
      return;
    }
    return runLiveMutation(
      'put',
      '/empresa/config',
      {
        nomeEmpresa: company.nomeEmpresa.trim(),
        cnpj: (company.cnpj || '').trim(),
        logoUrl: company.logoUrl,
      },
      'Configurações administrativas da empresa salvas.',
      undefined,
      undefined,
      {
        onError: (err) => {
          companyAdminValidation.applyServerError(err);
        },
      }
    );
  };

  const handleSaveOperationalTireRules = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canManageTireRules) return;
    if (
      !generalTireRulesValidation.validateAll({
        kmEstocar: String(company.regrasPneus.kmEstocar ?? ''),
        kmRecapar: String(company.regrasPneus.kmRecapar ?? ''),
        kmSucatear: String(company.regrasPneus.kmSucatear ?? ''),
        alertaProximidadeKm: String(company.regrasPneus.alertaProximidadeKm ?? 0),
      })
    ) {
      showToast('Corrija os campos destacados antes de salvar as regras gerais de pneus.', 'error');
      return;
    }
    return runLiveMutation(
      'put',
      '/empresa/regras-pneus',
      {
        kmEstocar: Math.max(0, Number(company.regrasPneus.kmEstocar) || 0),
        kmRecapar: Math.max(0, Number(company.regrasPneus.kmRecapar) || 0),
        kmSucatear: Math.max(0, Number(company.regrasPneus.kmSucatear) || 0),
        msgEstocar: company.regrasPneus.msgEstocar || '',
        msgRecapar: company.regrasPneus.msgRecapar || '',
        msgSucatear: company.regrasPneus.msgSucatear || '',
        alertaProximidadeKm: Math.max(0, Number(company.regrasPneus.alertaProximidadeKm) || 0),
      },
      'Regras gerais de pneus salvas.',
      undefined,
      undefined,
      {
        onError: (err) => {
          generalTireRulesValidation.applyServerError(err);
        },
      }
    );
  };

  const persistCentrosDemo = (centros: CentroCusto[], mensagem: string) => {
    setCompany((prev) => ({ ...prev, centrosCusto: centros }));
    showToast(mensagem);
  };

  const resetCentroForm = () => {
    setEditingCentroId(null);
    setEditingCentroMaintRuleId(null);
    setCentroForm({
      nome: '',
      descricao: '',
      kmEstocar: String(r.kmEstocar || 40000),
      kmRecapar: String(r.kmRecapar || 75000),
      kmSucatear: String(r.kmSucatear || 130000),
      alertaPneusKm: String(r.alertaProximidadeKm ?? 5000),
      alertaPreventivaKm: '500',
    });
    setCentroTireRule({ marca: '', medida: '', km1: '', km2: '', km3: '', kmSucata: '' });
    setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
    centroValidation.resetValidation();
    centroTireValidation.resetValidation();
    centroMaintValidation.resetValidation();
  };

  const saveCentro = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageCostCenters) return;
    if (!centroValidation.validateAll(centroForm)) {
      showToast('Corrija os campos destacados antes de salvar o Centro de Custo.', 'error');
      return;
    }
    const nome = centroForm.nome.trim();
    const current = (company.centrosCusto || []).find((item) => item.id === editingCentroId);
    const regrasPayload = {
      kmEstocar: Math.max(0, Number(centroForm.kmEstocar) || 0),
      kmRecapar: Math.max(0, Number(centroForm.kmRecapar) || 0),
      kmSucatear: Math.max(0, Number(centroForm.kmSucatear) || 0),
      msgEstocar: current?.regrasPneus?.msgEstocar ?? company.regrasPneus.msgEstocar ?? '',
      msgRecapar: current?.regrasPneus?.msgRecapar ?? company.regrasPneus.msgRecapar ?? '',
      msgSucatear: current?.regrasPneus?.msgSucatear ?? company.regrasPneus.msgSucatear ?? '',
      alertaProximidadeKm: Math.max(0, Number(centroForm.alertaPneusKm) || 0),
    };
    const kmAlertaPreventiva = Math.max(0, Number(centroForm.alertaPreventivaKm) || 0);

    if (liveMode) {
      const payload = {
        nome,
        descricao: centroForm.descricao.trim(),
        regrasPneus: regrasPayload,
        kmAlertaPreventiva,
      };
      const saved = current
        ? await runLiveRequest<CentroCusto>(
            'patch',
            `/centros-custo/${current.id}`,
            payload,
            'Centro de Custo atualizado.',
            undefined,
            undefined,
            { onError: (err) => centroValidation.applyServerError(err) }
          )
        : await runLiveRequest<CentroCusto>(
            'post',
            '/centros-custo',
            payload,
            'Centro de Custo cadastrado.',
            undefined,
            undefined,
            { onError: (err) => centroValidation.applyServerError(err) }
          );
      if (saved?.id) {
        setEditingCentroId(saved.id);
        centroValidation.resetValidation();
      }
      return;
    }

    const centro: CentroCusto = {
      id: current?.id || `cc-${Date.now()}`,
      nome,
      descricao: centroForm.descricao.trim(),
      ativo: current?.ativo !== false,
      regrasPneus: { ...(current?.regrasPneus || company.regrasPneus), ...regrasPayload },
      regrasModelos: current?.regrasModelos || [],
      regrasManutencao: current?.regrasManutencao || [],
      kmAlertaPreventiva,
    };
    const next = current
      ? (company.centrosCusto || []).map((item) => (item.id === centro.id ? centro : item))
      : [...(company.centrosCusto || []), centro];
    persistCentrosDemo(next, current ? 'Centro de Custo atualizado.' : 'Centro de Custo cadastrado.');
    setEditingCentroId(centro.id);
    centroValidation.resetValidation();
  };

  const editCentro = (centro: CentroCusto) => {
    setEditingCentroId(centro.id);
    setEditingCentroMaintRuleId(null);
    setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
    centroValidation.resetValidation();
    centroTireValidation.resetValidation();
    centroMaintValidation.resetValidation();
    setCentroForm({
      nome: centro.nome,
      descricao: centro.descricao || '',
      kmEstocar: String(centro.regrasPneus?.kmEstocar ?? r.kmEstocar),
      kmRecapar: String(centro.regrasPneus?.kmRecapar ?? r.kmRecapar),
      kmSucatear: String(centro.regrasPneus?.kmSucatear ?? r.kmSucatear),
      alertaPneusKm: String(centro.regrasPneus?.alertaProximidadeKm ?? 5000),
      alertaPreventivaKm: String(centro.kmAlertaPreventiva ?? 500),
    });
  };

  const toggleCentroAtivo = async (centro: CentroCusto) => {
    if (!canManageCostCenters) return;
    const msg = centro.ativo ? 'Centro de Custo desativado.' : 'Centro de Custo ativado.';
    if (liveMode) {
      await runLiveMutation('patch', `/centros-custo/${centro.id}`, { ativo: !centro.ativo }, msg);
      return;
    }
    const next = (company.centrosCusto || []).map((item) =>
      item.id === centro.id ? { ...item, ativo: !item.ativo } : item
    );
    persistCentrosDemo(next, msg);
  };

  const addCentroTireRule = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageCostCenters) return;
    const centro = (company.centrosCusto || []).find((item) => item.id === editingCentroId);
    if (!centro) return;
    if (!centroTireValidation.validateAll(centroTireRule)) {
      showToast('Corrija os campos destacados antes de adicionar a regra de pneu.', 'error');
      return;
    }
    const payload = {
      marca: centroTireRule.marca.trim(),
      medida: centroTireRule.medida.trim(),
      km1: Number(centroTireRule.km1) || 0,
      km2: Number(centroTireRule.km2) || 0,
      km3: Number(centroTireRule.km3) || 0,
      kmSucata: Number(centroTireRule.kmSucata) || 0,
    };
    if (liveMode) {
      const ok = await runLiveMutation(
        'post',
        `/centros-custo/${centro.id}/regras-pneus`,
        payload,
        'Regra de pneu vinculada ao Centro de Custo.',
        undefined,
        undefined,
        { onError: (err) => centroTireValidation.applyServerError(err) }
      );
      if (ok) {
        setCentroTireRule({ marca: '', medida: '', km1: '', km2: '', km3: '', kmSucata: '' });
        centroTireValidation.resetValidation();
      }
      return;
    }
    const item: RegraModeloPneu = { id: `ccp-${Date.now()}`, ...payload };
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centro.id ? { ...c, regrasModelos: [...c.regrasModelos, item] } : c
    );
    persistCentrosDemo(next, 'Regra de pneu vinculada ao Centro de Custo.');
    setCentroTireRule({ marca: '', medida: '', km1: '', km2: '', km3: '', kmSucata: '' });
    centroTireValidation.resetValidation();
  };

  const removeCentroTireRule = async (centroId: string, ruleId: string) => {
    if (!canManageCostCenters) return;
    if (liveMode) {
      await runLiveMutation(
        'delete',
        `/centros-custo/${centroId}/regras-pneus/${ruleId}`,
        undefined,
        'Regra de pneu removida.'
      );
      return;
    }
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centroId
        ? { ...c, regrasModelos: c.regrasModelos.filter((item) => item.id !== ruleId) }
        : c
    );
    persistCentrosDemo(next, 'Regra de pneu removida.');
  };

  const addCentroMaintRule = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageCostCenters) return;
    const centro = (company.centrosCusto || []).find((item) => item.id === editingCentroId);
    if (!centro) return;
    if (!centroMaintValidation.validateAll(centroMaintRule)) {
      showToast('Corrija os campos destacados antes de salvar a regra preventiva.', 'error');
      return;
    }
    const payload = {
      modelo: centroMaintRule.modelo.trim(),
      categoria: normalizeMaintenanceCategory(centroMaintRule.categoria),
      peca: centroMaintRule.peca.trim(),
      km: Math.round(Number(centroMaintRule.km)),
    };
    const isEdit = Boolean(editingCentroMaintRuleId);
    if (liveMode) {
      const ok = await runLiveMutation(
        isEdit ? 'put' : 'post',
        isEdit
          ? `/centros-custo/${centro.id}/regras-preventivas/${editingCentroMaintRuleId}`
          : `/centros-custo/${centro.id}/regras-preventivas`,
        payload,
        isEdit
          ? 'Regra preventiva do Centro de Custo atualizada.'
          : 'Regra de manutenção vinculada ao Centro de Custo.',
        undefined,
        undefined,
        { onError: (err) => centroMaintValidation.applyServerError(err) }
      );
      if (ok) {
        setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
        setEditingCentroMaintRuleId(null);
        centroMaintValidation.resetValidation();
      }
      return;
    }
    const item: RegraManutencaoPreventiva = {
      id: editingCentroMaintRuleId || `ccm-${Date.now()}`,
      ...payload,
    };
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centro.id
        ? {
            ...c,
            regrasManutencao: isEdit
              ? c.regrasManutencao.map((rItem) => (rItem.id === item.id ? item : rItem))
              : [...c.regrasManutencao, item],
          }
        : c
    );
    persistCentrosDemo(
      next,
      isEdit
        ? 'Regra preventiva do Centro de Custo atualizada.'
        : 'Regra de manutenção vinculada ao Centro de Custo.'
    );
    setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
    setEditingCentroMaintRuleId(null);
    centroMaintValidation.resetValidation();
  };

  const handleEditCentroMaintRule = (rule: RegraManutencaoPreventiva) => {
    setEditingCentroMaintRuleId(rule.id);
    centroMaintValidation.resetValidation();
    setCentroMaintRule({
      modelo: rule.modelo || '',
      categoria: formatMaintenanceCategory(rule.categoria),
      peca: rule.peca,
      km: String(rule.km),
    });
  };

  const removeCentroMaintRule = async (centroId: string, ruleId: string) => {
    if (!canManageCostCenters) return;
    if (liveMode) {
      await runLiveMutation(
        'delete',
        `/centros-custo/${centroId}/regras-preventivas/${ruleId}`,
        undefined,
        'Regra preventiva removida.'
      );
      if (editingCentroMaintRuleId === ruleId) {
        setEditingCentroMaintRuleId(null);
        setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
      }
      return;
    }
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centroId
        ? { ...c, regrasManutencao: c.regrasManutencao.filter((item) => item.id !== ruleId) }
        : c
    );
    if (editingCentroMaintRuleId === ruleId) {
      setEditingCentroMaintRuleId(null);
      setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
    }
    persistCentrosDemo(next, 'Regra preventiva removida.');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canManageCompanySettings) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCompany((p) => ({ ...p, logoUrl: String(ev.target?.result || '') }));
      showToast(
        liveMode
          ? 'Logo da transportadora selecionada. Clique em salvar dados da empresa para persistir.'
          : 'Logo da transportadora atualizada!'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMalha) return;
    if (!malhaValidation.validateAll(ruleForm)) {
      showToast('Corrija os campos destacados antes de salvar a regra de pneu.', 'error');
      return;
    }
    const marca = ruleForm.marca.trim();
    const kms = {
      km1: Number(ruleForm.km1) || 0,
      km2: Number(ruleForm.km2) || 0,
      km3: Number(ruleForm.km3) || 0,
      kmSucata: Number(ruleForm.kmSucata) || 0,
    };
    const item: RegraModeloPneu = {
      id: editingRuleId || 'rg-' + Date.now(),
      marca,
      medida: ruleForm.medida.trim(),
      ...kms,
    };
    if (liveMode) {
      void runLiveMutation(
        editingRuleId ? 'put' : 'post',
        editingRuleId ? `/malha/${editingRuleId}` : '/malha',
        {
          marca: item.marca,
          medida: item.medida || 'Qualquer',
          km1: item.km1,
          km2: item.km2,
          km3: item.km3,
          kmSucata: item.kmSucata,
        },
        editingRuleId ? 'Regra atualizada.' : 'Regra cadastrada.',
        undefined,
        undefined,
        { onError: (err) => malhaValidation.applyServerError(err) }
      ).then((ok) => {
        if (ok) {
          setRuleForm(emptyRule);
          setEditingRuleId(null);
          malhaValidation.resetValidation();
        }
      });
      return;
    }
    setCompany((prev) => ({
      ...prev,
      regrasModelos: editingRuleId
        ? (prev.regrasModelos || []).map((rg) => (rg.id === editingRuleId ? item : rg))
        : [...(prev.regrasModelos || []), item],
    }));
    showToast(
      editingRuleId
        ? 'Regra atualizada!'
        : 'Regra cadastrada! Os avisos do painel já usam essa quilometragem.'
    );
    setRuleForm(emptyRule);
    setEditingRuleId(null);
    malhaValidation.resetValidation();
  };

  const handleEditRule = (rg: RegraModeloPneu) => {
    setEditingRuleId(rg.id);
    malhaValidation.resetValidation();
    setRuleForm({
      marca: rg.marca,
      medida: rg.medida || '',
      km1: String(rg.km1 || ''),
      km2: String(rg.km2 || ''),
      km3: String(rg.km3 || ''),
      kmSucata: String(rg.kmSucata || ''),
    });
  };

  const handleRemoveRule = (rg: RegraModeloPneu) => {
    if (!canManageMalha) return;
    if (liveMode) return runLiveMutation('delete', `/malha/${rg.id}`, undefined, 'Regra removida.');
    setCompany((prev) => ({
      ...prev,
      regrasModelos: (prev.regrasModelos || []).filter((x) => x.id !== rg.id),
    }));
    if (editingRuleId === rg.id) {
      setEditingRuleId(null);
      setRuleForm(emptyRule);
      malhaValidation.resetValidation();
    }
    showToast('Regra removida.');
  };

  const handleSaveMaintRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePreventiveRules) return;
    if (!maintRuleValidation.validateAll(maintRuleForm)) {
      showToast('Corrija os campos destacados antes de salvar a regra preventiva.', 'error');
      return;
    }
    const peca = maintRuleForm.peca.trim();
    const km = Math.round(Number(maintRuleForm.km));
    const item: RegraManutencaoPreventiva = {
      id: editingMaintRuleId || 'rm-' + Date.now(),
      modelo: maintRuleForm.modelo.trim() || '',
      categoria: normalizeMaintenanceCategory(maintRuleForm.categoria),
      peca,
      km,
    };
    if (liveMode) {
      void runLiveMutation(
        editingMaintRuleId ? 'put' : 'post',
        editingMaintRuleId ? `/preventivas/regras/${editingMaintRuleId}` : '/preventivas/regras',
        { modelo: item.modelo, categoria: item.categoria, peca: item.peca, km: item.km },
        editingMaintRuleId ? 'Regra preventiva atualizada.' : 'Regra preventiva cadastrada.',
        undefined,
        undefined,
        { onError: (err) => maintRuleValidation.applyServerError(err) }
      ).then((ok) => {
        if (ok) {
          setMaintRuleForm(emptyMRule);
          setEditingMaintRuleId(null);
          maintRuleValidation.resetValidation();
        }
      });
      return;
    }
    setCompany((prev) => ({
      ...prev,
      regrasManutencao: editingMaintRuleId
        ? (prev.regrasManutencao || []).map((rg) => (rg.id === editingMaintRuleId ? item : rg))
        : [...(prev.regrasManutencao || []), item],
    }));
    showToast(
      editingMaintRuleId
        ? 'Limite atualizado!'
        : 'Limite cadastrado! Os avisos de preventiva já usam esse KM.'
    );
    setMaintRuleForm(emptyMRule);
    setEditingMaintRuleId(null);
    maintRuleValidation.resetValidation();
  };

  const handleEditMaintRule = (rg: RegraManutencaoPreventiva) => {
    setEditingMaintRuleId(rg.id);
    maintRuleValidation.resetValidation();
    setMaintRuleForm({
      modelo: rg.modelo || '',
      categoria: formatMaintenanceCategory(rg.categoria),
      peca: rg.peca,
      km: String(rg.km),
    });
  };

  const handleRemoveMaintRule = (rg: RegraManutencaoPreventiva) => {
    if (!canManagePreventiveRules) return;
    if (liveMode)
      return runLiveMutation('delete', `/preventivas/regras/${rg.id}`, undefined, 'Regra preventiva removida.');
    setCompany((prev) => ({
      ...prev,
      regrasManutencao: (prev.regrasManutencao || []).filter((x) => x.id !== rg.id),
    }));
    if (editingMaintRuleId === rg.id) {
      setEditingMaintRuleId(null);
      setMaintRuleForm(emptyMRule);
      maintRuleValidation.resetValidation();
    }
    showToast('Limite removido.');
  };

  const showBackupOrImport = canExportBackup || canImportData;

  return (
    <div className="space-y-5">
      <div className="ef-config-intro">
        <div>
          <span className="ef-overline">
            {canViewCompanySettings ? 'CONFIGURAÇÕES' : 'PARÂMETROS OPERACIONAIS'}
          </span>
          <h2>
            {canViewCompanySettings
              ? 'Configurações da empresa e operação'
              : 'Malha de pneus, Centros de Custo e preventivas'}
          </h2>
          <p>
            {canViewCompanySettings
              ? 'Dados cadastrais da transportadora, regras operacionais de pneus, preventivas e centros de custo.'
              : 'Gerencie regras gerais de pneus, malha por modelo, centros de custo, preventivas e importação operacional.'}
          </p>
        </div>
        <nav aria-label="Seções de configurações">
          {canViewCompanySettings && <a href="#config-empresa">Empresa</a>}
          <a href="#config-regras-gerais">Regras gerais</a>
          <a href="#config-centros">Centros de custo</a>
          <a href="#config-pneus">Malha de pneus</a>
          <a href="#config-preventivas">Preventivas</a>
          {showBackupOrImport && (
            <a href="#config-backup">
              {canExportBackup ? 'Backup e importação' : 'Importação de planilha'}
            </a>
          )}
        </nav>
      </div>

      {/* BLOCO 1: Configurações administrativas da empresa (ADMIN edita, DIRETOR visualiza, OPERADOR não vê) */}
      {canViewCompanySettings && (
        <form
          ref={companyAdminValidation.formRef}
          noValidate
          onSubmit={handleSaveCompanyAdmin}
          id="config-empresa"
          className="card p-6 space-y-4 ef-rise ef-scroll-anchor"
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center"
                style={{ background: 'var(--soft)', color: 'var(--ink)' }}
              >
                <Settings size={20} />
              </div>
              <div>
                <h3 className="ef-t16 font-semibold">Dados administrativos da empresa</h3>
                <p className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                  Identificação cadastral da transportadora e logo exibida na área da empresa.
                </p>
              </div>
            </div>
            {!canManageCompanySettings && (
              <Chip tone="gray">Somente visualização</Chip>
            )}
          </div>
          <FormErrorBanner message={companyAdminValidation.formError} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Nome da empresa" error={companyAdminValidation.errorFor('nomeEmpresa')}>
              <input
                name="nomeEmpresa"
                data-field="nomeEmpresa"
                className="inp"
                disabled={!canManageCompanySettings}
                value={company.nomeEmpresa}
                onBlur={() =>
                  companyAdminValidation.handleFieldBlur('nomeEmpresa', {
                    nomeEmpresa: company.nomeEmpresa,
                    cnpj: company.cnpj || '',
                  })
                }
                onChange={(e) => {
                  const nomeEmpresa = e.target.value;
                  setCompany({ ...company, nomeEmpresa });
                  companyAdminValidation.handleFieldChange('nomeEmpresa', {
                    nomeEmpresa,
                    cnpj: company.cnpj || '',
                  });
                }}
              />
            </Field>
            <Field label="CNPJ" error={companyAdminValidation.errorFor('cnpj')}>
              <input
                name="cnpj"
                data-field="cnpj"
                className="inp mono"
                disabled={!canManageCompanySettings}
                value={company.cnpj || ''}
                onBlur={() =>
                  companyAdminValidation.handleFieldBlur('cnpj', {
                    nomeEmpresa: company.nomeEmpresa,
                    cnpj: company.cnpj || '',
                  })
                }
                onChange={(e) => {
                  const cnpj = e.target.value;
                  setCompany({ ...company, cnpj });
                  companyAdminValidation.handleFieldChange('cnpj', {
                    nomeEmpresa: company.nomeEmpresa,
                    cnpj,
                  });
                }}
              />
            </Field>
          </div>
          {canManageCompanySettings && (
            <div className="space-y-3">
              <Field label="Logo da transportadora (opcional — exibida na barra de identificação da empresa, preservando a marca ManagerWise)">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="block w-full ef-t13"
                  style={{ color: 'var(--ink2)' }}
                />
              </Field>
              {company.logoUrl && (
                <div className="flex items-center gap-3 flex-wrap">
                  <div
                    className="inline-flex items-center justify-center rounded-lg p-2"
                    style={{ background: '#fff', border: '1px solid var(--line)' }}
                  >
                    <img
                      src={company.logoUrl}
                      alt="Prévia da logo da transportadora"
                      className="h-9 w-auto max-w-[140px] object-contain"
                    />
                  </div>
                  <Btn
                    type="button"
                    sm
                    onClick={() => {
                      setCompany((p) => ({ ...p, logoUrl: '' }));
                      showToast(
                        liveMode
                          ? 'Logo removida do rascunho. Clique em salvar para confirmar.'
                          : 'Logo da transportadora removida.'
                      );
                    }}
                  >
                    Remover logo personalizada
                  </Btn>
                </div>
              )}
              {liveMode && (
                <div>
                  <Btn
                    type="submit"
                    v="primary"
                    loading={pendingMutationCount > 0}
                    loadingLabel="Salvando…"
                  >
                    Salvar dados da empresa
                  </Btn>
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {/* BLOCO 2: Regras operacionais gerais de pneus + Backup/Importação */}
      <div className={showBackupOrImport ? 'ef-g-2' : ''}>
        <form
          ref={generalTireRulesValidation.formRef}
          noValidate
          onSubmit={handleSaveOperationalTireRules}
          id="config-regras-gerais"
          className="card p-6 space-y-4 ef-rise ef-scroll-anchor"
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center"
                style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}
              >
                <SlidersHorizontal size={20} />
              </div>
              <div>
                <h3 className="ef-t16 font-semibold">Regras gerais de pneus</h3>
                <p className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                  Limites padrão de quilometragem quando não houver regra específica por modelo ou Centro de Custo.
                </p>
              </div>
            </div>
            {!canManageTireRules && <Chip tone="gray">Somente visualização</Chip>}
          </div>
          <FormErrorBanner message={generalTireRulesValidation.formError} />
          <div className="grid grid-cols-3 gap-3">
            <Field label="KM para estocar" error={generalTireRulesValidation.errorFor('kmEstocar')}>
              <input
                name="kmEstocar"
                data-field="kmEstocar"
                type="number"
                min="0"
                disabled={!canManageTireRules}
                className="inp mono"
                value={r.kmEstocar}
                onBlur={() =>
                  generalTireRulesValidation.handleFieldBlur('kmEstocar', {
                    kmEstocar: String(r.kmEstocar ?? ''),
                    kmRecapar: String(r.kmRecapar ?? ''),
                    kmSucatear: String(r.kmSucatear ?? ''),
                    alertaProximidadeKm: String(r.alertaProximidadeKm ?? 0),
                  })
                }
                onChange={(e) => setRule('kmEstocar', e.target.value)}
              />
            </Field>
            <Field label="KM para recapar" error={generalTireRulesValidation.errorFor('kmRecapar')}>
              <input
                name="kmRecapar"
                data-field="kmRecapar"
                type="number"
                min="0"
                disabled={!canManageTireRules}
                className="inp mono"
                value={r.kmRecapar}
                onBlur={() =>
                  generalTireRulesValidation.handleFieldBlur('kmRecapar', {
                    kmEstocar: String(r.kmEstocar ?? ''),
                    kmRecapar: String(r.kmRecapar ?? ''),
                    kmSucatear: String(r.kmSucatear ?? ''),
                    alertaProximidadeKm: String(r.alertaProximidadeKm ?? 0),
                  })
                }
                onChange={(e) => setRule('kmRecapar', e.target.value)}
              />
            </Field>
            <Field label="KM para sucatear" error={generalTireRulesValidation.errorFor('kmSucatear')}>
              <input
                name="kmSucatear"
                data-field="kmSucatear"
                type="number"
                min="0"
                disabled={!canManageTireRules}
                className="inp mono"
                value={r.kmSucatear}
                onBlur={() =>
                  generalTireRulesValidation.handleFieldBlur('kmSucatear', {
                    kmEstocar: String(r.kmEstocar ?? ''),
                    kmRecapar: String(r.kmRecapar ?? ''),
                    kmSucatear: String(r.kmSucatear ?? ''),
                    alertaProximidadeKm: String(r.alertaProximidadeKm ?? 0),
                  })
                }
                onChange={(e) => setRule('kmSucatear', e.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Antecedência do alerta de pneus (km)"
            error={generalTireRulesValidation.errorFor('alertaProximidadeKm')}
          >
            <input
              name="alertaProximidadeKm"
              data-field="alertaProximidadeKm"
              type="number"
              min="0"
              disabled={!canManageTireRules}
              className="inp mono"
              value={r.alertaProximidadeKm || 0}
              onBlur={() =>
                generalTireRulesValidation.handleFieldBlur('alertaProximidadeKm', {
                  kmEstocar: String(r.kmEstocar ?? ''),
                  kmRecapar: String(r.kmRecapar ?? ''),
                  kmSucatear: String(r.kmSucatear ?? ''),
                  alertaProximidadeKm: String(r.alertaProximidadeKm ?? 0),
                })
              }
              onChange={(e) => {
                const raw = e.target.value;
                setCompany({
                  ...company,
                  regrasPneus: { ...r, alertaProximidadeKm: Number(raw) || 0 },
                });
                generalTireRulesValidation.handleFieldChange('alertaProximidadeKm', {
                  kmEstocar: String(r.kmEstocar ?? ''),
                  kmRecapar: String(r.kmRecapar ?? ''),
                  kmSucatear: String(r.kmSucatear ?? ''),
                  alertaProximidadeKm: raw,
                });
              }}
            />
          </Field>
          {liveMode && canManageTireRules && (
            <Btn
              type="submit"
              v="primary"
              loading={pendingMutationCount > 0}
              loadingLabel="Salvando…"
            >
              Salvar regras gerais de pneus
            </Btn>
          )}
        </form>

        {showBackupOrImport && (
          <div
            id="config-backup"
            className="card p-6 space-y-5 ef-rise ef-scroll-anchor"
            style={{ animationDelay: '70ms' }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center"
                style={{ background: 'var(--blue-soft)', color: 'var(--blue-ink)' }}
              >
                <Database size={20} />
              </div>
              <div>
                <h3 className="ef-t16 font-semibold">
                  {canExportBackup ? 'Backup administrativo e importação' : 'Importação operacional'}
                </h3>
                <p className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                  {canExportBackup
                    ? 'Exporte uma cópia completa dos dados ou importe planilhas operacionais CSV/XLSX.'
                    : 'Importe veículos, pneus e malha a partir da planilha padrão CSV/XLSX.'}
                </p>
              </div>
            </div>
            <FormErrorBanner message={importError} />
            {canExportBackup && (
              <Btn v="dark" icon={Download} className="w-full ef-py3" onClick={handleExportBackup}>
                Baixar arquivo de backup
              </Btn>
            )}
            {liveMode && canImportData ? (
              <>
                <Btn onClick={handleDownloadTemplate}>Baixar modelo de planilha</Btn>
                <label
                  className={cx(
                    'btn btn-primary w-full ef-py3 cursor-pointer',
                    importing && 'opacity-60 pointer-events-none'
                  )}
                  aria-busy={importing}
                >
                  <Upload size={16} />{' '}
                  {importing ? 'Importando planilha…' : 'Importar planilha CSV/XLSX'}
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    onChange={handleImportSpreadsheet}
                    className="hidden"
                    disabled={importing}
                  />
                </label>
              </>
            ) : !liveMode && canExportBackup ? (
              <label className="btn btn-primary w-full ef-py3 cursor-pointer">
                <Upload size={16} /> Restaurar arquivo de backup (.json)
                <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
              </label>
            ) : null}
            <div className="ef-t12_5" style={{ color: 'var(--mute)' }}>
              ManagerWise v{APP_VERSION} · estrutura de dados {SCHEMA_VERSION}.
            </div>
          </div>
        )}
      </div>

      {/* BLOCO 3: Centros de Custo */}
      <datalist id="ef-modelos-veiculo">
        {[...new Set(vehicles.map((v) => v.modelo).filter(Boolean))].map((modelo) => (
          <option key={modelo} value={modelo} />
        ))}
      </datalist>
      <section
        id="config-centros"
        className="card overflow-hidden ef-rise ef-scroll-anchor"
        style={{ animationDelay: '110ms' }}
      >
        <SectionHead
          title="Centros de Custo"
          sub="Classifique os veículos por operação e configure limites próprios de pneus e manutenção preventiva."
        />
        {canManageCostCenters ? (
          <form
            ref={centroValidation.formRef}
            noValidate
            onSubmit={saveCentro}
            className="p-5 space-y-4"
            style={{ borderBottom: '1px solid var(--line)' }}
          >
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <b className="ef-t14">
                  {editingCentroId ? 'Editar Centro de Custo' : 'Novo Centro de Custo'}
                </b>
                <p className="ef-t12" style={{ color: 'var(--mute)' }}>
                  Os limites abaixo serão aplicados aos veículos vinculados a este centro.
                </p>
              </div>
              {editingCentroId && (
                <Btn type="button" sm onClick={resetCentroForm}>
                  Novo centro
                </Btn>
              )}
            </div>
            <FormErrorBanner message={centroValidation.formError} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nome do Centro de Custo" error={centroValidation.errorFor('nome')}>
                <input
                  name="nome"
                  data-field="nome"
                  required
                  className="inp"
                  placeholder="Ex.: Transferência, Distribuição, Operação regional"
                  value={centroForm.nome}
                  onBlur={() => centroValidation.handleFieldBlur('nome', centroForm)}
                  onChange={(e) => {
                    const next = { ...centroForm, nome: e.target.value };
                    setCentroForm(next);
                    centroValidation.handleFieldChange('nome', next);
                  }}
                />
              </Field>
              <Field label="Descrição (opcional)" error={centroValidation.errorFor('descricao')}>
                <input
                  name="descricao"
                  data-field="descricao"
                  className="inp"
                  placeholder="Descrição da operação"
                  value={centroForm.descricao}
                  onBlur={() => centroValidation.handleFieldBlur('descricao', centroForm)}
                  onChange={(e) => {
                    const next = { ...centroForm, descricao: e.target.value };
                    setCentroForm(next);
                    centroValidation.handleFieldChange('descricao', next);
                  }}
                />
              </Field>
            </div>
            <div>
              <div className="ef-t12 font-semibold mb-2" style={{ color: 'var(--ink2)' }}>
                Limites gerais de pneus
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Field label="Estocar (km)" error={centroValidation.errorFor('kmEstocar')}>
                  <input
                    name="kmEstocar"
                    data-field="kmEstocar"
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.kmEstocar}
                    onBlur={() => centroValidation.handleFieldBlur('kmEstocar', centroForm)}
                    onChange={(e) => {
                      const next = { ...centroForm, kmEstocar: e.target.value };
                      setCentroForm(next);
                      centroValidation.handleFieldChange('kmEstocar', next);
                    }}
                  />
                </Field>
                <Field label="Recapar (km)" error={centroValidation.errorFor('kmRecapar')}>
                  <input
                    name="kmRecapar"
                    data-field="kmRecapar"
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.kmRecapar}
                    onBlur={() => centroValidation.handleFieldBlur('kmRecapar', centroForm)}
                    onChange={(e) => {
                      const next = { ...centroForm, kmRecapar: e.target.value };
                      setCentroForm(next);
                      centroValidation.handleFieldChange('kmRecapar', next);
                    }}
                  />
                </Field>
                <Field label="Sucatear (km)" error={centroValidation.errorFor('kmSucatear')}>
                  <input
                    name="kmSucatear"
                    data-field="kmSucatear"
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.kmSucatear}
                    onBlur={() => centroValidation.handleFieldBlur('kmSucatear', centroForm)}
                    onChange={(e) => {
                      const next = { ...centroForm, kmSucatear: e.target.value };
                      setCentroForm(next);
                      centroValidation.handleFieldChange('kmSucatear', next);
                    }}
                  />
                </Field>
                <Field label="Alertar antes (km)" error={centroValidation.errorFor('alertaPneusKm')}>
                  <input
                    name="alertaPneusKm"
                    data-field="alertaPneusKm"
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.alertaPneusKm}
                    onBlur={() => centroValidation.handleFieldBlur('alertaPneusKm', centroForm)}
                    onChange={(e) => {
                      const next = { ...centroForm, alertaPneusKm: e.target.value };
                      setCentroForm(next);
                      centroValidation.handleFieldChange('alertaPneusKm', next);
                    }}
                  />
                </Field>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field
                label="Antecedência de alerta de manutenção (km)"
                error={centroValidation.errorFor('alertaPreventivaKm')}
              >
                <input
                  name="alertaPreventivaKm"
                  data-field="alertaPreventivaKm"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={centroForm.alertaPreventivaKm}
                  onBlur={() => centroValidation.handleFieldBlur('alertaPreventivaKm', centroForm)}
                  onChange={(e) => {
                    const next = { ...centroForm, alertaPreventivaKm: e.target.value };
                    setCentroForm(next);
                    centroValidation.handleFieldChange('alertaPreventivaKm', next);
                  }}
                />
              </Field>
            </div>
            <div className="flex justify-end">
              <Btn
                type="submit"
                v="primary"
                loading={pendingMutationCount > 0}
                icon={editingCentroId ? CheckCircle2 : Plus}
              >
                {editingCentroId ? 'Salvar Centro de Custo' : 'Cadastrar Centro de Custo'}
              </Btn>
            </div>
          </form>
        ) : (
          <div
            className="px-5 py-3 ef-t12_5"
            style={{ borderBottom: '1px solid var(--line)', color: 'var(--mute)' }}
          >
            Modo somente visualização. Alterações em Centros de Custo requerem perfil de Administrador ou Operador.
          </div>
        )}

        <div className="p-5 space-y-3">
          {(company.centrosCusto || []).length === 0 ? (
            <Empty
              icon={Building2}
              title="Nenhum Centro de Custo cadastrado"
              text="Cadastre centros para separar os veículos e acompanhar faturamento, despesas e limites operacionais por classificação."
            />
          ) : (
            (company.centrosCusto || []).map((centro) => (
              <article
                key={centro.id}
                className="rounded-xl p-4 space-y-4"
                style={{ border: '1px solid var(--line)', background: 'var(--card2)' }}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                      style={{ background: 'var(--blue-soft)', color: 'var(--blue-ink)' }}
                    >
                      <Building2 size={19} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <b>{centro.nome}</b>
                        <Chip tone={centro.ativo ? 'teal' : 'gray'}>
                          {centro.ativo ? 'Ativo' : 'Inativo'}
                        </Chip>
                      </div>
                      <p className="ef-t12 mt-1" style={{ color: 'var(--mute)' }}>
                        {centro.descricao || 'Sem descrição'} ·{' '}
                        {(centro.regrasModelos || []).length} regra(s) de pneus ·{' '}
                        {(centro.regrasManutencao || []).length} preventiva(s)
                      </p>
                    </div>
                  </div>
                  {canManageCostCenters && (
                    <div className="flex items-center gap-2">
                      <Btn sm icon={Pencil} onClick={() => editCentro(centro)}>
                        {editingCentroId === centro.id ? 'Em edição' : 'Editar'}
                      </Btn>
                      <Btn
                        sm
                        loading={pendingMutationCount > 0}
                        onClick={() => void toggleCentroAtivo(centro)}
                      >
                        {centro.ativo ? 'Desativar' : 'Ativar'}
                      </Btn>
                    </div>
                  )}
                </div>
                {canManageCostCenters && editingCentroId === centro.id && (
                  <div className="space-y-4 pt-3" style={{ borderTop: '1px solid var(--line)' }}>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div
                        className="rounded-lg p-3 space-y-3"
                        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                      >
                        <div>
                          <b className="ef-t13">Regras de pneus por modelo</b>
                          <p className="ef-t12" style={{ color: 'var(--mute)' }}>
                            Defina a vida útil e os ciclos de recapagem por marca e medida.
                          </p>
                        </div>
                        <form
                          ref={centroTireValidation.formRef}
                          noValidate
                          onSubmit={addCentroTireRule}
                          className="space-y-2"
                        >
                          <FormErrorBanner message={centroTireValidation.formError} />
                          <Field label="Marca / modelo" error={centroTireValidation.errorFor('marca')}>
                            <input
                              name="marca"
                              data-field="marca"
                              required
                              className="inp"
                              value={centroTireRule.marca}
                              onBlur={() => centroTireValidation.handleFieldBlur('marca', centroTireRule)}
                              onChange={(e) => {
                                const next = { ...centroTireRule, marca: e.target.value };
                                setCentroTireRule(next);
                                centroTireValidation.handleFieldChange('marca', next);
                              }}
                              placeholder="Ex.: Michelin X Multi Z"
                            />
                          </Field>
                          <Field label="Medida" error={centroTireValidation.errorFor('medida')}>
                            <input
                              name="medida"
                              data-field="medida"
                              className="inp mono"
                              value={centroTireRule.medida}
                              onBlur={() => centroTireValidation.handleFieldBlur('medida', centroTireRule)}
                              onChange={(e) => {
                                const next = { ...centroTireRule, medida: e.target.value };
                                setCentroTireRule(next);
                                centroTireValidation.handleFieldChange('medida', next);
                              }}
                              placeholder="295/80 R22.5"
                            />
                          </Field>
                          <div className="grid grid-cols-2 gap-2">
                            <Field label="1º ciclo (km)" error={centroTireValidation.errorFor('km1')}>
                              <input
                                name="km1"
                                data-field="km1"
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.km1}
                                onBlur={() => centroTireValidation.handleFieldBlur('km1', centroTireRule)}
                                onChange={(e) => {
                                  const next = { ...centroTireRule, km1: e.target.value };
                                  setCentroTireRule(next);
                                  centroTireValidation.handleFieldChange('km1', next);
                                }}
                              />
                            </Field>
                            <Field label="2º ciclo (km)" error={centroTireValidation.errorFor('km2')}>
                              <input
                                name="km2"
                                data-field="km2"
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.km2}
                                onBlur={() => centroTireValidation.handleFieldBlur('km2', centroTireRule)}
                                onChange={(e) => {
                                  const next = { ...centroTireRule, km2: e.target.value };
                                  setCentroTireRule(next);
                                  centroTireValidation.handleFieldChange('km2', next, ['km1']);
                                }}
                              />
                            </Field>
                            <Field label="3º ciclo (km)" error={centroTireValidation.errorFor('km3')}>
                              <input
                                name="km3"
                                data-field="km3"
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.km3}
                                onBlur={() => centroTireValidation.handleFieldBlur('km3', centroTireRule)}
                                onChange={(e) => {
                                  const next = { ...centroTireRule, km3: e.target.value };
                                  setCentroTireRule(next);
                                  centroTireValidation.handleFieldChange('km3', next, ['km1']);
                                }}
                              />
                            </Field>
                            <Field label="Sucata (km)" error={centroTireValidation.errorFor('kmSucata')}>
                              <input
                                name="kmSucata"
                                data-field="kmSucata"
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.kmSucata}
                                onBlur={() => centroTireValidation.handleFieldBlur('kmSucata', centroTireRule)}
                                onChange={(e) => {
                                  const next = { ...centroTireRule, kmSucata: e.target.value };
                                  setCentroTireRule(next);
                                  centroTireValidation.handleFieldChange('kmSucata', next, ['km1']);
                                }}
                              />
                            </Field>
                          </div>
                          <div className="flex justify-end">
                            <Btn
                              sm
                              type="submit"
                              v="primary"
                              loading={pendingMutationCount > 0}
                              icon={Plus}
                            >
                              Adicionar regra
                            </Btn>
                          </div>
                        </form>
                        {(centro.regrasModelos || []).length > 0 && (
                          <div className="space-y-1">
                            {centro.regrasModelos.map((rule) => (
                              <div
                                key={rule.id}
                                className="flex items-center justify-between gap-2 text-sm py-1"
                                style={{ borderTop: '1px solid var(--line2)' }}
                              >
                                <span className="min-w-0">
                                  <b>{rule.marca}</b>{' '}
                                  <small style={{ color: 'var(--mute)' }}>
                                    {rule.medida || 'Todas as medidas'}
                                  </small>
                                </span>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Remover regra ${rule.marca}`}
                                  onClick={() => void removeCentroTireRule(centro.id, rule.id)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div
                        className="rounded-lg p-3 space-y-3"
                        style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
                      >
                        <div>
                          <b className="ef-t13">Manutenções preventivas</b>
                          <p className="ef-t12" style={{ color: 'var(--mute)' }}>
                            Configure em quantos KM cada serviço deve ser realizado nos veículos deste centro.
                          </p>
                        </div>
                        <form
                          ref={centroMaintValidation.formRef}
                          noValidate
                          onSubmit={addCentroMaintRule}
                          className="space-y-2"
                        >
                          <FormErrorBanner message={centroMaintValidation.formError} />
                          <Field
                            label="Modelo do veículo (opcional)"
                            error={centroMaintValidation.errorFor('modelo')}
                            help="Informe apenas o modelo do veículo (ex.: Volvo FH 540). Deixe em branco para aplicar a todos os veículos deste centro."
                          >
                            <input
                              name="modelo"
                              data-field="modelo"
                              list="ef-modelos-veiculo"
                              className="inp"
                              value={centroMaintRule.modelo}
                              onBlur={() => centroMaintValidation.handleFieldBlur('modelo', centroMaintRule)}
                              onChange={(e) => {
                                const next = { ...centroMaintRule, modelo: e.target.value };
                                setCentroMaintRule(next);
                                centroMaintValidation.handleFieldChange('modelo', next);
                              }}
                              placeholder="Ex.: Volvo FH 540 (vazio = todos os veículos)"
                            />
                          </Field>
                          <Field
                            label="Categoria da manutenção"
                            error={centroMaintValidation.errorFor('categoria')}
                          >
                            <select
                              name="categoria"
                              data-field="categoria"
                              required
                              className="inp"
                              value={centroMaintRule.categoria}
                              onBlur={() =>
                                centroMaintValidation.handleFieldBlur('categoria', centroMaintRule)
                              }
                              onChange={(e) => {
                                const next = { ...centroMaintRule, categoria: e.target.value };
                                setCentroMaintRule(next);
                                centroMaintValidation.handleFieldChange('categoria', next);
                              }}
                            >
                              <option value="">Selecione...</option>
                              {CATEGORIAS_MANUTENCAO.map((categoria) => (
                                <option key={categoria} value={categoria}>
                                  {categoria}
                                </option>
                              ))}
                              {centroMaintRule.categoria &&
                                !(CATEGORIAS_MANUTENCAO as readonly string[]).includes(
                                  centroMaintRule.categoria
                                ) && (
                                  <option value={centroMaintRule.categoria}>
                                    {centroMaintRule.categoria}
                                  </option>
                                )}
                            </select>
                          </Field>
                          <div className="grid grid-cols-2 gap-2">
                            <Field
                              label="Descrição do serviço / peça"
                              error={centroMaintValidation.errorFor('peca')}
                            >
                              <input
                                name="peca"
                                data-field="peca"
                                list="ef-pecas-cfg"
                                required
                                className="inp"
                                value={centroMaintRule.peca}
                                onBlur={() =>
                                  centroMaintValidation.handleFieldBlur('peca', centroMaintRule)
                                }
                                onChange={(e) => {
                                  const next = { ...centroMaintRule, peca: e.target.value };
                                  setCentroMaintRule(next);
                                  centroMaintValidation.handleFieldChange('peca', next);
                                }}
                                placeholder="Ex.: Troca de óleo ou Lavagem geral"
                              />
                            </Field>
                            <Field
                              label="Intervalo da preventiva (km)"
                              error={centroMaintValidation.errorFor('km')}
                            >
                              <input
                                name="km"
                                data-field="km"
                                required
                                type="number"
                                min="1"
                                className="inp mono"
                                placeholder="Ex.: 10000"
                                value={centroMaintRule.km}
                                onBlur={() =>
                                  centroMaintValidation.handleFieldBlur('km', centroMaintRule)
                                }
                                onChange={(e) => {
                                  const next = { ...centroMaintRule, km: e.target.value };
                                  setCentroMaintRule(next);
                                  centroMaintValidation.handleFieldChange('km', next);
                                }}
                              />
                            </Field>
                          </div>
                          <div className="flex justify-end gap-2">
                            {editingCentroMaintRuleId && (
                              <Btn
                                sm
                                type="button"
                                onClick={() => {
                                  setEditingCentroMaintRuleId(null);
                                  setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
                                  centroMaintValidation.resetValidation();
                                }}
                              >
                                Cancelar
                              </Btn>
                            )}
                            <Btn
                              sm
                              type="submit"
                              v="primary"
                              loading={pendingMutationCount > 0}
                              icon={editingCentroMaintRuleId ? CheckCircle2 : Plus}
                            >
                              {editingCentroMaintRuleId ? 'Salvar preventiva' : 'Adicionar preventiva'}
                            </Btn>
                          </div>
                        </form>
                        {(centro.regrasManutencao || []).length > 0 && (
                          <div className="space-y-1">
                            {centro.regrasManutencao.map((rule) => (
                              <div
                                key={rule.id}
                                className="flex items-center justify-between gap-2 text-sm py-1"
                                style={{ borderTop: '1px solid var(--line2)' }}
                              >
                                <span className="min-w-0">
                                  <b>{rule.peca}</b>{' '}
                                  <small style={{ color: 'var(--mute)' }}>
                                    {formatMaintenanceCategory(rule.categoria)} · {formatNumber(rule.km)} km
                                    {rule.modelo ? ` · Modelo: ${rule.modelo}` : ' · Todos os modelos'}
                                  </small>
                                </span>
                                <span className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    aria-label={`Editar preventiva ${rule.peca}`}
                                    onClick={() => handleEditCentroMaintRule(rule)}
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    aria-label={`Remover preventiva ${rule.peca}`}
                                    onClick={() => void removeCentroMaintRule(centro.id, rule.id)}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </section>

      {/* BLOCO 4: Malha de pneus por modelo */}
      <div
        id="config-pneus"
        className="card ef-rise ef-scroll-anchor"
        style={{ animationDelay: '140ms' }}
      >
        <SectionHead
          title="Regras de pneus por modelo (Malha de Pneus)"
          sub="Defina a quilometragem de cada aviso por modelo/marca e tamanho. Pneus sem regra usam os limites gerais acima."
        />
        {canManageMalha && (
          <form
            ref={malhaValidation.formRef}
            noValidate
            onSubmit={handleSaveRule}
            className="p-5 space-y-3"
          >
            <FormErrorBanner message={malhaValidation.formError} />
            <div className="ef-g-rule">
              <Field label="Modelo/Marca" error={malhaValidation.errorFor('marca')}>
                <input
                  name="marca"
                  data-field="marca"
                  required
                  className="inp"
                  placeholder="Ex: Michelin X Multi Z"
                  value={ruleForm.marca}
                  onBlur={() => malhaValidation.handleFieldBlur('marca', ruleForm)}
                  onChange={(e) => {
                    const next = { ...ruleForm, marca: e.target.value };
                    setRuleForm(next);
                    malhaValidation.handleFieldChange('marca', next);
                  }}
                />
              </Field>
              <Field label="Tamanho" error={malhaValidation.errorFor('medida')}>
                <input
                  name="medida"
                  data-field="medida"
                  className="inp mono"
                  placeholder="Ex: 295/80 R22.5"
                  value={ruleForm.medida}
                  onBlur={() => malhaValidation.handleFieldBlur('medida', ruleForm)}
                  onChange={(e) => {
                    const next = { ...ruleForm, medida: e.target.value };
                    setRuleForm(next);
                    malhaValidation.handleFieldChange('medida', next, ['marca']);
                  }}
                />
              </Field>
              <Field label="1ª Recapagem (km)" error={malhaValidation.errorFor('km1')}>
                <input
                  name="km1"
                  data-field="km1"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.km1}
                  onBlur={() => malhaValidation.handleFieldBlur('km1', ruleForm)}
                  onChange={(e) => {
                    const next = { ...ruleForm, km1: e.target.value };
                    setRuleForm(next);
                    malhaValidation.handleFieldChange('km1', next, ['km2', 'km3', 'kmSucata']);
                  }}
                />
              </Field>
              <Field label="2ª Recapagem (km)" error={malhaValidation.errorFor('km2')}>
                <input
                  name="km2"
                  data-field="km2"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.km2}
                  onBlur={() => malhaValidation.handleFieldBlur('km2', ruleForm)}
                  onChange={(e) => {
                    const next = { ...ruleForm, km2: e.target.value };
                    setRuleForm(next);
                    malhaValidation.handleFieldChange('km2', next, ['km1', 'km3', 'kmSucata']);
                  }}
                />
              </Field>
              <Field label="3ª Recapagem (km)" error={malhaValidation.errorFor('km3')}>
                <input
                  name="km3"
                  data-field="km3"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.km3}
                  onBlur={() => malhaValidation.handleFieldBlur('km3', ruleForm)}
                  onChange={(e) => {
                    const next = { ...ruleForm, km3: e.target.value };
                    setRuleForm(next);
                    malhaValidation.handleFieldChange('km3', next, ['km1', 'km2', 'kmSucata']);
                  }}
                />
              </Field>
              <Field label="Sucata (km)" error={malhaValidation.errorFor('kmSucata')}>
                <input
                  name="kmSucata"
                  data-field="kmSucata"
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.kmSucata}
                  onBlur={() => malhaValidation.handleFieldBlur('kmSucata', ruleForm)}
                  onChange={(e) => {
                    const next = { ...ruleForm, kmSucata: e.target.value };
                    setRuleForm(next);
                    malhaValidation.handleFieldChange('kmSucata', next, ['km1', 'km2', 'km3']);
                  }}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                Use o KM total acumulado do pneu (soma de todas as vidas).
              </span>
              <div className="flex gap-2">
                {editingRuleId && (
                  <Btn
                    type="button"
                    onClick={() => {
                      setEditingRuleId(null);
                      setRuleForm(emptyRule);
                      malhaValidation.resetValidation();
                    }}
                  >
                    Cancelar edição
                  </Btn>
                )}
                <Btn
                  type="submit"
                  v="primary"
                  loading={pendingMutationCount > 0}
                  icon={editingRuleId ? CheckCircle2 : Plus}
                >
                  {editingRuleId ? 'Salvar alterações' : 'Adicionar regra'}
                </Btn>
              </div>
            </div>
          </form>
        )}
        {(company.regrasModelos || []).length === 0 ? (
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <Empty
              icon={Settings}
              title="Nenhuma regra por modelo"
              text="Enquanto não houver regras específicas, o sistema utiliza os limites gerais de pneus."
            />
          </div>
        ) : (
          <div className="overflow-x-auto" style={{ borderTop: '1px solid var(--line)' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Modelo/Marca</th>
                  <th>Tamanho</th>
                  <th className="ef-tr">1ª Recapagem</th>
                  <th className="ef-tr">2ª Recapagem</th>
                  <th className="ef-tr">3ª Recapagem</th>
                  <th className="ef-tr">Sucata</th>
                  <th className="ef-tc">Pneus</th>
                  {canManageMalha && <th className="ef-tr">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {company.regrasModelos.map((rg) => {
                  const fmt = (n: number) => (Number(n) > 0 ? `${formatNumber(n)} km` : '—');
                  const qtd = tires.filter((t) => {
                    const f = findTireRule(t, company.regrasModelos);
                    return f && f.id === rg.id;
                  }).length;
                  return (
                    <tr key={rg.id}>
                      <td className="font-semibold">{rg.marca}</td>
                      <td className="mono ef-t12_5">{rg.medida || 'Qualquer'}</td>
                      <td className="mono text-right">{fmt(rg.km1)}</td>
                      <td className="mono text-right">{fmt(rg.km2)}</td>
                      <td className="mono text-right">{fmt(rg.km3)}</td>
                      <td className="mono text-right font-bold">{fmt(rg.kmSucata)}</td>
                      <td className="text-center">
                        <Chip tone="teal">{qtd}</Chip>
                      </td>
                      {canManageMalha && (
                        <td className="text-right whitespace-nowrap ef-sx15">
                          <Btn sm onClick={() => handleEditRule(rg)}>
                            Editar
                          </Btn>
                          <Btn sm onClick={() => handleRemoveRule(rg)}>
                            Remover
                          </Btn>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* BLOCO 5: Regras preventivas */}
      <div
        id="config-preventivas"
        className="card ef-rise ef-scroll-anchor"
        style={{ animationDelay: '200ms' }}
      >
        <SectionHead
          title="Manutenção preventiva por categoria"
          sub="Defina de quantos em quantos KM cada serviço precisa de manutenção preventiva."
        />
        <datalist id="ef-pecas-cfg">
          {[
            ...new Set([
              ...(company.regrasManutencao || []).map((rg) => rg.peca),
              ...(company.centrosCusto || []).flatMap((cc) =>
                (cc.regrasManutencao || []).map((rg) => rg.peca)
              ),
              ...maintenances.map((m) => m.peca).filter(Boolean),
            ]),
          ].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        {canManagePreventiveRules && (
          <form
            ref={maintRuleValidation.formRef}
            noValidate
            onSubmit={handleSaveMaintRule}
            className="p-5 space-y-3"
          >
            <FormErrorBanner message={maintRuleValidation.formError} />
            <div className="ef-g-3">
              <Field
                label={liveMode ? 'Modelo do veículo' : 'Modelo do veículo (opcional)'}
                error={maintRuleValidation.errorFor('modelo')}
              >
                <select
                  name="modelo"
                  data-field="modelo"
                  className="inp"
                  value={maintRuleForm.modelo}
                  onBlur={() => maintRuleValidation.handleFieldBlur('modelo', maintRuleForm)}
                  onChange={(e) => {
                    const next = { ...maintRuleForm, modelo: e.target.value };
                    setMaintRuleForm(next);
                    maintRuleValidation.handleFieldChange('modelo', next, ['peca']);
                  }}
                >
                  <option value="">{liveMode ? 'Selecione o modelo do veículo...' : 'Todos os modelos'}</option>
                  {[
                    ...new Set(
                      [...vehicles.map((v) => v.modelo), maintRuleForm.modelo].filter(Boolean)
                    ),
                  ].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Categoria da manutenção"
                error={maintRuleValidation.errorFor('categoria')}
              >
                <select
                  name="categoria"
                  data-field="categoria"
                  required
                  className="inp"
                  value={maintRuleForm.categoria}
                  onBlur={() => maintRuleValidation.handleFieldBlur('categoria', maintRuleForm)}
                  onChange={(e) => {
                    const next = { ...maintRuleForm, categoria: e.target.value };
                    setMaintRuleForm(next);
                    maintRuleValidation.handleFieldChange('categoria', next, ['peca']);
                  }}
                >
                  <option value="">Selecione...</option>
                  {CATEGORIAS_MANUTENCAO.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {maintRuleForm.categoria &&
                    !(CATEGORIAS_MANUTENCAO as readonly string[]).includes(maintRuleForm.categoria) && (
                      <option value={maintRuleForm.categoria}>{maintRuleForm.categoria}</option>
                    )}
                </select>
              </Field>
              <Field
                label="Descrição do serviço / peça"
                error={maintRuleValidation.errorFor('peca')}
              >
                <input
                  name="peca"
                  data-field="peca"
                  required
                  list="ef-pecas-cfg"
                  className="inp"
                  placeholder="Ex.: Troca de pastilhas ou Lavagem geral de cabine/chassi"
                  value={maintRuleForm.peca}
                  onBlur={() => maintRuleValidation.handleFieldBlur('peca', maintRuleForm)}
                  onChange={(e) => {
                    const next = { ...maintRuleForm, peca: e.target.value };
                    setMaintRuleForm(next);
                    maintRuleValidation.handleFieldChange('peca', next);
                  }}
                />
              </Field>
              <Field
                label="Intervalo da preventiva (km)"
                error={maintRuleValidation.errorFor('km')}
              >
                <input
                  name="km"
                  data-field="km"
                  type="number"
                  min="1"
                  required
                  className="inp mono"
                  placeholder="Ex.: 10000"
                  value={maintRuleForm.km}
                  onBlur={() => maintRuleValidation.handleFieldBlur('km', maintRuleForm)}
                  onChange={(e) => {
                    const next = { ...maintRuleForm, km: e.target.value };
                    setMaintRuleForm(next);
                    maintRuleValidation.handleFieldChange('km', next);
                  }}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="ef-t12_5" style={{ color: 'var(--mute)' }}>
                O limite vale para os veículos do modelo escolhido e utiliza o hodômetro oficial do veículo.
              </span>
              <div className="flex gap-2">
                {editingMaintRuleId && (
                  <Btn
                    type="button"
                    onClick={() => {
                      setEditingMaintRuleId(null);
                      setMaintRuleForm(emptyMRule);
                      maintRuleValidation.resetValidation();
                    }}
                  >
                    Cancelar edição
                  </Btn>
                )}
                <Btn
                  type="submit"
                  v="primary"
                  loading={pendingMutationCount > 0}
                  icon={editingMaintRuleId ? CheckCircle2 : Plus}
                >
                  {editingMaintRuleId ? 'Salvar alterações' : 'Adicionar limite'}
                </Btn>
              </div>
            </div>
          </form>
        )}
        {(company.regrasManutencao || []).length === 0 ? (
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <Empty
              icon={Wrench}
              title="Nenhum limite de preventiva"
              text="Cadastre limites preventivos para monitorar os prazos de revisão da frota."
            />
          </div>
        ) : (
          <div className="overflow-x-auto" style={{ borderTop: '1px solid var(--line)' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Modelo do veículo</th>
                  <th>Categoria</th>
                  <th>Serviço / peça</th>
                  <th className="ef-tr">A cada</th>
                  <th>Situação da frota</th>
                  {canManagePreventiveRules && <th className="ef-tr">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {company.regrasManutencao.map((rg) => {
                  const lista = preventiveList.filter((x) => x.r.id === rg.id);
                  const venc = lista.filter((x) => x.status === 'vencida').length;
                  const prox = lista.filter((x) => x.status === 'proxima').length;
                  return (
                    <tr key={rg.id}>
                      <td>{rg.modelo || 'Todos os modelos'}</td>
                      <td>{formatMaintenanceCategory(rg.categoria)}</td>
                      <td className="font-semibold">{rg.peca}</td>
                      <td className="mono text-right">{formatNumber(rg.km)} km</td>
                      <td className="ef-sx15">
                        {venc > 0 && <Chip tone="red">{venc} vencida(s)</Chip>}
                        {prox > 0 && <Chip tone="amber">{prox} próxima(s)</Chip>}
                        {venc === 0 && prox === 0 && <Chip tone="teal">Em dia</Chip>}
                      </td>
                      {canManagePreventiveRules && (
                        <td className="text-right whitespace-nowrap ef-sx15">
                          <Btn sm onClick={() => handleEditMaintRule(rg)}>
                            Editar
                          </Btn>
                          <Btn sm onClick={() => handleRemoveMaintRule(rg)}>
                            Remover
                          </Btn>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
