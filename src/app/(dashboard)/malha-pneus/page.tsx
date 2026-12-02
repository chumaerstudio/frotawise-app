'use client';

import React, { useState } from 'react';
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
import { APP_VERSION, CATEGORIAS_MANUTENCAO, SCHEMA_VERSION, formatNumber } from '@/services/api';
import { findTireRule, normMedida, normTxt } from '@/services/pneusService';
import { Btn, Chip, Empty, Field, SectionHead, cx } from '@/components/ui';
import { CentroCusto, RegraManutencaoPreventiva, RegraModeloPneu } from '@/types/frotawise';
import { httpClient } from '@/lib/http/client';
import { normalizarViagens } from '@/services/viagensService';
import { normalizarMultas } from '@/services/multasService';
import { normalizarCustosFixos } from '@/services/custosFixosService';
import { friendlyError } from '@/lib/errors';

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
    runLiveMutation,
    runLiveRequest,
    pendingMutationCount,
  } = useEstoquePneus();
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

  const r = company.regrasPneus;
  const setRule = (k: 'kmEstocar' | 'kmRecapar' | 'kmSucatear', v: string) =>
    setCompany({ ...company, regrasPneus: { ...r, [k]: Number(v) || 0 } });

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canExportBackup) return;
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
        showToast('Arquivo inválido. Selecione um backup .json válido do ManagerWise.', 'error');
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
      showToast(friendlyError(error, 'Não foi possível importar a planilha.'), 'error');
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

  const handleSaveCompanyAdmin = () => {
    if (!canManageCompanySettings) return;
    return runLiveMutation(
      'put',
      '/empresa/config',
      {
        nomeEmpresa: company.nomeEmpresa,
        cnpj: company.cnpj,
        logoUrl: company.logoUrl,
      },
      'Configurações administrativas da empresa salvas.'
    );
  };

  const handleSaveOperationalTireRules = () => {
    if (!canManageTireRules) return;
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
      'Regras gerais de pneus salvas.'
    );
  };

  const persistCentrosDemo = (centros: CentroCusto[], mensagem: string) => {
    setCompany((prev) => ({ ...prev, centrosCusto: centros }));
    showToast(mensagem);
  };

  const resetCentroForm = () => {
    setEditingCentroId(null);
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
  };

  const saveCentro = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageCostCenters) return;
    const nome = centroForm.nome.trim();
    if (!nome) return;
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
            'Centro de Custo atualizado.'
          )
        : await runLiveRequest<CentroCusto>(
            'post',
            '/centros-custo',
            payload,
            'Centro de Custo cadastrado.'
          );
      if (saved?.id) {
        setEditingCentroId(saved.id);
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
  };

  const editCentro = (centro: CentroCusto) => {
    setEditingCentroId(centro.id);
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
    if (!centro || !centroTireRule.marca.trim()) return;
    const payload = {
      marca: centroTireRule.marca.trim(),
      medida: centroTireRule.medida.trim(),
      km1: Number(centroTireRule.km1) || 0,
      km2: Number(centroTireRule.km2) || 0,
      km3: Number(centroTireRule.km3) || 0,
      kmSucata: Number(centroTireRule.kmSucata) || 0,
    };
    if (![payload.km1, payload.km2, payload.km3, payload.kmSucata].some((value) => value > 0)) {
      showToast('Informe pelo menos um limite de quilometragem para o pneu.', 'warning');
      return;
    }
    if (liveMode) {
      const ok = await runLiveMutation(
        'post',
        `/centros-custo/${centro.id}/regras-pneus`,
        payload,
        'Regra de pneu vinculada ao Centro de Custo.'
      );
      if (ok) setCentroTireRule({ marca: '', medida: '', km1: '', km2: '', km3: '', kmSucata: '' });
      return;
    }
    const item: RegraModeloPneu = { id: `ccp-${Date.now()}`, ...payload };
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centro.id ? { ...c, regrasModelos: [...c.regrasModelos, item] } : c
    );
    persistCentrosDemo(next, 'Regra de pneu vinculada ao Centro de Custo.');
    setCentroTireRule({ marca: '', medida: '', km1: '', km2: '', km3: '', kmSucata: '' });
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
    if (!centro || !centroMaintRule.categoria || !centroMaintRule.peca.trim() || !(Number(centroMaintRule.km) > 0))
      return;
    const payload = {
      modelo: centroMaintRule.modelo.trim(),
      categoria: centroMaintRule.categoria,
      peca: centroMaintRule.peca.trim(),
      km: Math.round(Number(centroMaintRule.km)),
    };
    if (liveMode) {
      const ok = await runLiveMutation(
        'post',
        `/centros-custo/${centro.id}/regras-preventivas`,
        payload,
        'Regra de manutenção vinculada ao Centro de Custo.'
      );
      if (ok) setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
      return;
    }
    const item: RegraManutencaoPreventiva = { id: `ccm-${Date.now()}`, ...payload };
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centro.id ? { ...c, regrasManutencao: [...c.regrasManutencao, item] } : c
    );
    persistCentrosDemo(next, 'Regra de manutenção vinculada ao Centro de Custo.');
    setCentroMaintRule({ modelo: '', categoria: '', peca: '', km: '' });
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
      return;
    }
    const next = (company.centrosCusto || []).map((c) =>
      c.id === centroId
        ? { ...c, regrasManutencao: c.regrasManutencao.filter((item) => item.id !== ruleId) }
        : c
    );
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
    const marca = ruleForm.marca.trim();
    const kms = {
      km1: Number(ruleForm.km1) || 0,
      km2: Number(ruleForm.km2) || 0,
      km3: Number(ruleForm.km3) || 0,
      kmSucata: Number(ruleForm.kmSucata) || 0,
    };
    if (!marca) return;
    if (liveMode && !ruleForm.medida.trim()) {
      showToast('Informe a medida específica do pneu.', 'warning');
      return;
    }
    const preenchidos = [kms.km1, kms.km2, kms.km3, kms.kmSucata].filter((n) => n > 0);
    if (preenchidos.length === 0) {
      showToast('Informe ao menos uma quilometragem para a regra.', 'error');
      return;
    }
    if (preenchidos.some((n, i) => i > 0 && n <= preenchidos[i - 1])) {
      showToast('As quilometragens devem crescer: 1ª < 2ª < 3ª recapagem < sucata.', 'error');
      return;
    }
    const item: RegraModeloPneu = {
      id: editingRuleId || 'rg-' + Date.now(),
      marca,
      medida: ruleForm.medida.trim(),
      ...kms,
    };
    const lista = company.regrasModelos || [];
    if (
      lista.some(
        (rg) =>
          rg.id !== item.id &&
          normTxt(rg.marca) === normTxt(item.marca) &&
          normMedida(rg.medida) === normMedida(item.medida)
      )
    ) {
      showToast('Já existe uma regra para este modelo e tamanho. Edite a existente.', 'error');
      return;
    }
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
        editingRuleId ? 'Regra atualizada.' : 'Regra cadastrada.'
      ).then((ok) => {
        if (ok) {
          setRuleForm(emptyRule);
          setEditingRuleId(null);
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
  };

  const handleEditRule = (rg: RegraModeloPneu) => {
    setEditingRuleId(rg.id);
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
    }
    showToast('Regra removida.');
  };

  const handleSaveMaintRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePreventiveRules) return;
    const peca = maintRuleForm.peca.trim();
    const km = Math.round(Number(maintRuleForm.km));
    if (!maintRuleForm.categoria || !peca || !(km > 0)) return;
    const item: RegraManutencaoPreventiva = {
      id: editingMaintRuleId || 'rm-' + Date.now(),
      modelo: maintRuleForm.modelo || '',
      categoria: maintRuleForm.categoria,
      peca,
      km,
    };
    const lista = company.regrasManutencao || [];
    if (
      lista.some(
        (rg) =>
          rg.id !== item.id &&
          rg.categoria === item.categoria &&
          normTxt(rg.peca) === normTxt(item.peca) &&
          normTxt(rg.modelo) === normTxt(item.modelo)
      )
    ) {
      showToast(
        'Já existe um limite para este modelo, categoria e serviço. Edite o existente.',
        'error'
      );
      return;
    }
    if (liveMode) {
      if (!item.modelo.trim()) {
        showToast('Informe o modelo específico para a regra preventiva.', 'warning');
        return;
      }
      void runLiveMutation(
        editingMaintRuleId ? 'put' : 'post',
        editingMaintRuleId ? `/preventivas/regras/${editingMaintRuleId}` : '/preventivas/regras',
        { modelo: item.modelo, categoria: item.categoria, peca: item.peca, km: item.km },
        editingMaintRuleId ? 'Regra preventiva atualizada.' : 'Regra preventiva cadastrada.'
      ).then((ok) => {
        if (ok) {
          setMaintRuleForm(emptyMRule);
          setEditingMaintRuleId(null);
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
  };

  const handleEditMaintRule = (rg: RegraManutencaoPreventiva) => {
    setEditingMaintRuleId(rg.id);
    setMaintRuleForm({
      modelo: rg.modelo || '',
      categoria: rg.categoria,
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
        <div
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Nome da empresa">
              <input
                className="inp"
                disabled={!canManageCompanySettings}
                value={company.nomeEmpresa}
                onChange={(e) => setCompany({ ...company, nomeEmpresa: e.target.value })}
              />
            </Field>
            <Field label="CNPJ">
              <input
                className="inp mono"
                disabled={!canManageCompanySettings}
                value={company.cnpj || ''}
                onChange={(e) => setCompany({ ...company, cnpj: e.target.value })}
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
                    v="primary"
                    loading={pendingMutationCount > 0}
                    onClick={handleSaveCompanyAdmin}
                    loadingLabel="Salvando…"
                  >
                    Salvar dados da empresa
                  </Btn>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* BLOCO 2: Regras operacionais gerais de pneus + Backup/Importação */}
      <div className={showBackupOrImport ? 'ef-g-2' : ''}>
        <div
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
          <div className="grid grid-cols-3 gap-3">
            <Field label="KM para estocar">
              <input
                type="number"
                min="0"
                disabled={!canManageTireRules}
                className="inp mono"
                value={r.kmEstocar}
                onChange={(e) => setRule('kmEstocar', e.target.value)}
              />
            </Field>
            <Field label="KM para recapar">
              <input
                type="number"
                min="0"
                disabled={!canManageTireRules}
                className="inp mono"
                value={r.kmRecapar}
                onChange={(e) => setRule('kmRecapar', e.target.value)}
              />
            </Field>
            <Field label="KM para sucatear">
              <input
                type="number"
                min="0"
                disabled={!canManageTireRules}
                className="inp mono"
                value={r.kmSucatear}
                onChange={(e) => setRule('kmSucatear', e.target.value)}
              />
            </Field>
          </div>
          <Field label="Antecedência do alerta de pneus (km)">
            <input
              type="number"
              min="0"
              disabled={!canManageTireRules}
              className="inp mono"
              value={r.alertaProximidadeKm || 0}
              onChange={(e) =>
                setCompany({
                  ...company,
                  regrasPneus: { ...r, alertaProximidadeKm: Number(e.target.value) || 0 },
                })
              }
            />
          </Field>
          {liveMode && canManageTireRules && (
            <Btn
              v="primary"
              loading={pendingMutationCount > 0}
              onClick={handleSaveOperationalTireRules}
              loadingLabel="Salvando…"
            >
              Salvar regras gerais de pneus
            </Btn>
          )}
        </div>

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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nome do Centro de Custo">
                <input
                  required
                  className="inp"
                  placeholder="Ex.: Transferência, Distribuição, Operação regional"
                  value={centroForm.nome}
                  onChange={(e) => setCentroForm({ ...centroForm, nome: e.target.value })}
                />
              </Field>
              <Field label="Descrição (opcional)">
                <input
                  className="inp"
                  placeholder="Descrição da operação"
                  value={centroForm.descricao}
                  onChange={(e) => setCentroForm({ ...centroForm, descricao: e.target.value })}
                />
              </Field>
            </div>
            <div>
              <div className="ef-t12 font-semibold mb-2" style={{ color: 'var(--ink2)' }}>
                Limites gerais de pneus
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Field label="Estocar (km)">
                  <input
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.kmEstocar}
                    onChange={(e) => setCentroForm({ ...centroForm, kmEstocar: e.target.value })}
                  />
                </Field>
                <Field label="Recapar (km)">
                  <input
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.kmRecapar}
                    onChange={(e) => setCentroForm({ ...centroForm, kmRecapar: e.target.value })}
                  />
                </Field>
                <Field label="Sucatear (km)">
                  <input
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.kmSucatear}
                    onChange={(e) => setCentroForm({ ...centroForm, kmSucatear: e.target.value })}
                  />
                </Field>
                <Field label="Alertar antes (km)">
                  <input
                    type="number"
                    min="0"
                    className="inp mono"
                    value={centroForm.alertaPneusKm}
                    onChange={(e) => setCentroForm({ ...centroForm, alertaPneusKm: e.target.value })}
                  />
                </Field>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Antecedência de alerta de manutenção (km)">
                <input
                  type="number"
                  min="0"
                  className="inp mono"
                  value={centroForm.alertaPreventivaKm}
                  onChange={(e) =>
                    setCentroForm({ ...centroForm, alertaPreventivaKm: e.target.value })
                  }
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
                        <form onSubmit={addCentroTireRule} className="space-y-2">
                          <Field label="Marca / modelo">
                            <input
                              required
                              className="inp"
                              value={centroTireRule.marca}
                              onChange={(e) =>
                                setCentroTireRule({ ...centroTireRule, marca: e.target.value })
                              }
                              placeholder="Ex.: Michelin X Multi Z"
                            />
                          </Field>
                          <Field label="Medida">
                            <input
                              className="inp mono"
                              value={centroTireRule.medida}
                              onChange={(e) =>
                                setCentroTireRule({ ...centroTireRule, medida: e.target.value })
                              }
                              placeholder="295/80 R22.5"
                            />
                          </Field>
                          <div className="grid grid-cols-2 gap-2">
                            <Field label="1º ciclo (km)">
                              <input
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.km1}
                                onChange={(e) =>
                                  setCentroTireRule({ ...centroTireRule, km1: e.target.value })
                                }
                              />
                            </Field>
                            <Field label="2º ciclo (km)">
                              <input
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.km2}
                                onChange={(e) =>
                                  setCentroTireRule({ ...centroTireRule, km2: e.target.value })
                                }
                              />
                            </Field>
                            <Field label="3º ciclo (km)">
                              <input
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.km3}
                                onChange={(e) =>
                                  setCentroTireRule({ ...centroTireRule, km3: e.target.value })
                                }
                              />
                            </Field>
                            <Field label="Sucata (km)">
                              <input
                                type="number"
                                min="0"
                                className="inp mono"
                                value={centroTireRule.kmSucata}
                                onChange={(e) =>
                                  setCentroTireRule({
                                    ...centroTireRule,
                                    kmSucata: e.target.value,
                                  })
                                }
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
                        <form onSubmit={addCentroMaintRule} className="space-y-2">
                          <Field label="Modelo (opcional)">
                            <input
                              className="inp"
                              value={centroMaintRule.modelo}
                              onChange={(e) =>
                                setCentroMaintRule({ ...centroMaintRule, modelo: e.target.value })
                              }
                              placeholder="Todos os modelos"
                            />
                          </Field>
                          <Field label="Categoria">
                            <select
                              required
                              className="inp"
                              value={centroMaintRule.categoria}
                              onChange={(e) =>
                                setCentroMaintRule({
                                  ...centroMaintRule,
                                  categoria: e.target.value,
                                })
                              }
                            >
                              <option value="">Selecione</option>
                              {CATEGORIAS_MANUTENCAO.map((categoria) => (
                                <option key={categoria} value={categoria}>
                                  {categoria}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <div className="grid grid-cols-2 gap-2">
                            <Field label="Peça / serviço">
                              <input
                                required
                                className="inp"
                                value={centroMaintRule.peca}
                                onChange={(e) =>
                                  setCentroMaintRule({ ...centroMaintRule, peca: e.target.value })
                                }
                                placeholder="Óleo do motor"
                              />
                            </Field>
                            <Field label="Intervalo (km)">
                              <input
                                required
                                type="number"
                                min="1"
                                className="inp mono"
                                value={centroMaintRule.km}
                                onChange={(e) =>
                                  setCentroMaintRule({ ...centroMaintRule, km: e.target.value })
                                }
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
                              Adicionar preventiva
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
                                    {rule.categoria} · {formatNumber(rule.km)} km
                                  </small>
                                </span>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Remover preventiva ${rule.peca}`}
                                  onClick={() => void removeCentroMaintRule(centro.id, rule.id)}
                                >
                                  <Trash2 size={15} />
                                </button>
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
          <form onSubmit={handleSaveRule} className="p-5 space-y-3">
            <div className="ef-g-rule">
              <Field label="Modelo/Marca">
                <input
                  required
                  className="inp"
                  placeholder="Ex: Michelin X Multi Z"
                  value={ruleForm.marca}
                  onChange={(e) => setRuleForm({ ...ruleForm, marca: e.target.value })}
                />
              </Field>
              <Field label="Tamanho">
                <input
                  className="inp mono"
                  placeholder="Ex: 295/80 R22.5"
                  value={ruleForm.medida}
                  onChange={(e) => setRuleForm({ ...ruleForm, medida: e.target.value })}
                />
              </Field>
              <Field label="1ª Recapagem (km)">
                <input
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.km1}
                  onChange={(e) => setRuleForm({ ...ruleForm, km1: e.target.value })}
                />
              </Field>
              <Field label="2ª Recapagem (km)">
                <input
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.km2}
                  onChange={(e) => setRuleForm({ ...ruleForm, km2: e.target.value })}
                />
              </Field>
              <Field label="3ª Recapagem (km)">
                <input
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.km3}
                  onChange={(e) => setRuleForm({ ...ruleForm, km3: e.target.value })}
                />
              </Field>
              <Field label="Sucata (km)">
                <input
                  type="number"
                  min="0"
                  className="inp mono"
                  value={ruleForm.kmSucata}
                  onChange={(e) => setRuleForm({ ...ruleForm, kmSucata: e.target.value })}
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
              ...maintenances.map((m) => m.peca).filter(Boolean),
            ]),
          ].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        {canManagePreventiveRules && (
          <form onSubmit={handleSaveMaintRule} className="p-5 space-y-3">
            <div className="ef-g-3">
              <Field label="Modelo do veículo">
                <select
                  className="inp"
                  value={maintRuleForm.modelo}
                  onChange={(e) => setMaintRuleForm({ ...maintRuleForm, modelo: e.target.value })}
                >
                  <option value="">Todos os modelos</option>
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
              <Field label="Categoria da manutenção">
                <select
                  required
                  className="inp"
                  value={maintRuleForm.categoria}
                  onChange={(e) =>
                    setMaintRuleForm({ ...maintRuleForm, categoria: e.target.value })
                  }
                >
                  <option value="">Selecione...</option>
                  {CATEGORIAS_MANUTENCAO.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Serviço">
                <input
                  required
                  list="ef-pecas-cfg"
                  className="inp"
                  placeholder="Ex: Troca de pastilhas de freio"
                  value={maintRuleForm.peca}
                  onChange={(e) => setMaintRuleForm({ ...maintRuleForm, peca: e.target.value })}
                />
              </Field>
              <Field label="Preventiva a cada (km)">
                <input
                  type="number"
                  min="1"
                  required
                  className="inp mono"
                  value={maintRuleForm.km}
                  onChange={(e) => setMaintRuleForm({ ...maintRuleForm, km: e.target.value })}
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
                  <th>Modelo</th>
                  <th>Categoria</th>
                  <th>Serviço</th>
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
                      <td>{rg.categoria}</td>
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
