'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Truck, Disc, ChevronRight, Search, Info, X, RefreshCw, AlertTriangle } from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency, formatNumber } from '@/services/api';
import {
  AppSelect,
  Btn,
  Chip,
  Empty,
  Field,
  FormErrorBanner,
  Modal,
  Pagination,
  Plate,
  SectionHead,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RowActionsMenu, type RowAction } from '@/components/ui/RowActionsMenu';
import { useFormValidation } from '@/hooks/useFormValidation';
import {
  validateChassi,
  validateEixos,
  validatePlaca,
  validateRenavam,
  validateRequiredText,
  validateUf,
} from '@/lib/validation';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { CACHE_TTL_MS } from '@/lib/queryCache';
import { fetchVeiculosPaginado, type VeiculoPaginadoItem } from '@/services/paginatedApi';

const STATUS_OPTIONS = [
  { value: 'todos', label: 'Todas as situações' },
  { value: 'Operando', label: 'Operando' },
  { value: 'Manutenção', label: 'Em manutenção' },
];

export default function VeiculosPage() {
  const router = useRouter();
  const { usuario, capabilities, revalidarSessao } = useAuth();
  const {
    company,
    vehicles,
    tires,
    maintenances,
    fines,
    setSelectedChassisVehicleId,
    setDetailVehicleId,
    liveMode,
    runLiveMutation,
    pendingMutationCount,
  } = useEstoquePneus();

  const canEdit = !liveMode || capabilities.canManageVehicles;
  const canDelete = !liveMode || capabilities.canManageVehicles;

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const [statusFilter, setStatusFilter] = useState('todos');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [capacityPopoverOpen, setCapacityPopoverOpen] = useState(false);
  const capacityRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, statusFilter, pageSize]);

  // Fechar popover de capacidade ao clicar fora ou pressionar Escape
  useEffect(() => {
    if (!capacityPopoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (capacityRef.current && !capacityRef.current.contains(e.target as Node)) {
        setCapacityPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCapacityPopoverOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [capacityPopoverOpen]);

  const queryParams = useMemo(
    () => ({
      q: debouncedQuery.trim() || undefined,
      status: statusFilter !== 'todos' ? statusFilter : undefined,
      page,
      pageSize,
    }),
    [debouncedQuery, statusFilter, page, pageSize]
  );

  const vehiclesQuery = useCachedQuery({
    resource: 'veiculos:paginado',
    params: queryParams,
    domains: ['vehicles', 'tires', 'maintenances', 'fines'],
    staleTimeMs: CACHE_TTL_MS.operational,
    enabled: liveMode,
    fetcher: (signal) => fetchVeiculosPaginado(queryParams, signal),
    errorFallback: 'Não foi possível carregar os veículos.',
  });

  const demoComputed = useMemo(() => {
    if (liveMode) return null;
    const needle = debouncedQuery.trim().toLocaleLowerCase('pt-BR');
    const filtered = vehicles
      .filter((v) => {
        const matches = !needle || `${v.placa} ${v.modelo} ${v.categoria}`.toLocaleLowerCase('pt-BR').includes(needle);
        return matches && (statusFilter === 'todos' || v.status === statusFilter);
      })
      .sort((a, b) => a.placa.localeCompare(b.placa));
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const items: VeiculoPaginadoItem[] = filtered
      .slice((safePage - 1) * pageSize, safePage * pageSize)
      .map((v) => ({
        ...v,
        pneusMontados: tires.filter((t) => t.veiculoAtualId === v.id).length,
        despesasTotal:
          maintenances.filter((m) => m.veiculoId === v.id).reduce((s, m) => s + Number(m.valor || 0), 0) +
          fines.filter((f) => f.veiculoId === v.id).reduce((s, f) => s + Number(f.valor || 0), 0),
      }));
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
      summary: {
        totalVeiculos: vehicles.length,
        operando: vehicles.filter((v) => v.status === 'Operando').length,
        manutencao: vehicles.filter((v) => v.status !== 'Operando').length,
        limiteVeiculosEmpresa: null as number | null,
        totalFiltrado: totalItems,
      },
    };
  }, [liveMode, vehicles, tires, maintenances, fines, debouncedQuery, statusFilter, page, pageSize]);

  const activeData = liveMode ? vehiclesQuery.data : demoComputed;
  const visible = activeData?.items ?? [];
  const pagination = activeData?.pagination ?? {
    page,
    pageSize,
    totalItems: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  };
  const totalCompanyVehicles =
    liveMode && activeData?.summary
      ? activeData.summary.totalVeiculos
      : liveMode && usuario?.veiculosEmpresa != null
        ? Math.max(usuario.veiculosEmpresa, vehicles.length)
        : vehicles.length;
  const companyVehicleLimit = liveMode
    ? (activeData?.summary.limiteVeiculosEmpresa ?? usuario?.limiteVeiculosEmpresa ?? null)
    : null;
  const companyLimitReached = companyVehicleLimit !== null && totalCompanyVehicles >= companyVehicleLimit;

  type VehicleEditDraft = {
    id: string;
    placa: string;
    uf: string;
    modelo: string;
    categoria: string;
    eixos: string;
    status: (typeof vehicles)[number]['status'];
    renavam: string;
    chassi: string;
    centroCustoId: string;
    originalCentroCustoId: string;
  };
  const [editing, setEditing] = useState<VehicleEditDraft | null>(null);
  const [deleting, setDeleting] = useState<VeiculoPaginadoItem | null>(null);

  const editValidation = useFormValidation<VehicleEditDraft>(
    (draft) => {
      const errs: Record<string, string> = {};
      const placaErr = validatePlaca(draft.placa);
      if (placaErr) errs.placa = placaErr;
      const ufErr = validateUf(draft.uf, true);
      if (ufErr) errs.uf = ufErr;
      const modeloErr = validateRequiredText(draft.modelo, 'Informe o modelo do veículo.');
      if (modeloErr) errs.modelo = modeloErr;
      const catErr = validateRequiredText(draft.categoria, 'Informe a categoria do veículo.');
      if (catErr) errs.categoria = catErr;
      const eixosErr = validateEixos(draft.eixos);
      if (eixosErr) errs.eixos = eixosErr;
      const renavamErr = validateRenavam(draft.renavam);
      if (renavamErr) errs.renavam = renavamErr;
      const chassiErr = validateChassi(draft.chassi);
      if (chassiErr) errs.chassi = chassiErr;
      if (draft.centroCustoId) {
        const cc = (company.centrosCusto || []).find((c) => c.id === draft.centroCustoId);
        if (!cc) {
          errs.centroCustoId = 'Selecione um Centro de Custo válido.';
        } else if (!cc.ativo && draft.centroCustoId !== draft.originalCentroCustoId) {
          errs.centroCustoId = 'Não é permitido associar veículo a um Centro de Custo inativo.';
        }
      }
      return errs;
    },
    {
      fieldOrder: ['placa', 'uf', 'modelo', 'categoria', 'eixos', 'status', 'renavam', 'chassi', 'centroCustoId'],
    }
  );

  const openEditVehicle = (v: VeiculoPaginadoItem) => {
    editValidation.resetValidation();
    setEditing({
      id: v.id,
      placa: v.placa,
      uf: v.uf || 'MG',
      modelo: v.modelo,
      categoria: v.categoria,
      eixos: String(v.eixos),
      status: v.status,
      renavam: v.renavam || '',
      chassi: v.chassi || '',
      centroCustoId: v.centroCustoId || '',
      originalCentroCustoId: v.centroCustoId || '',
    });
  };
  const closeEditVehicle = () => {
    setEditing(null);
    editValidation.resetValidation();
  };
  const updateEditField = <K extends keyof VehicleEditDraft>(field: K, value: VehicleEditDraft[K]) => {
    if (!editing) return;
    const next = { ...editing, [field]: value };
    setEditing(next);
    editValidation.handleFieldChange(String(field), next);
  };

  const saveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editValidation.validateAll(editing)) return;
    const ok = await runLiveMutation(
      'patch',
      `/veiculos/${editing.id}`,
      {
        placa: editing.placa.trim().toUpperCase(),
        uf: editing.uf.trim().toUpperCase(),
        modelo: editing.modelo.trim(),
        categoria: editing.categoria.trim(),
        eixos: Number(editing.eixos),
        status: editing.status,
        renavam: editing.renavam.trim() ? editing.renavam.trim() : null,
        chassi: editing.chassi.trim() ? editing.chassi.trim() : null,
        centroCustoId: editing.centroCustoId || null,
      },
      'Veículo atualizado.',
      false,
      undefined,
      {
        onError: (err) => {
          editValidation.applyServerError(err);
        },
      }
    );
    if (ok) closeEditVehicle();
  };

  const hasFilters = Boolean(query.trim() || statusFilter !== 'todos');

  return (
    <div className="space-y-4">
      {liveMode && editing && (
        <Modal title={`Editar veículo ${editing.placa}`} onClose={closeEditVehicle} wide>
          <form ref={editValidation.formRef} noValidate className="space-y-4" onSubmit={saveVehicle}>
            <FormErrorBanner message={editValidation.formError} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['placa', 'uf', 'modelo', 'categoria'] as const).map((k) => (
                <Field
                  key={k}
                  label={{ placa: 'Placa', uf: 'UF', modelo: 'Modelo', categoria: 'Categoria' }[k]}
                  error={editValidation.errorFor(k)}
                >
                  <input
                    name={k}
                    data-field={k}
                    className={k === 'placa' || k === 'uf' ? 'inp mono' : 'inp'}
                    maxLength={k === 'uf' ? 2 : k === 'placa' ? 10 : undefined}
                    list={k === 'categoria' ? 'frotawise-categorias-veiculo-edit' : undefined}
                    value={editing[k]}
                    onChange={(e) => updateEditField(k, e.target.value)}
                    onBlur={() => editValidation.handleFieldBlur(k, editing)}
                    required
                  />
                </Field>
              ))}
              <datalist id="frotawise-categorias-veiculo-edit">
                <option value="Carreta" />
                <option value="Cavalo Mecânico" />
                <option value="Caminhão Toco" />
                <option value="Caminhão Truck" />
                <option value="Bitruck" />
              </datalist>
              <Field label="Quantidade de eixos" error={editValidation.errorFor('eixos')}>
                <input
                  name="eixos"
                  data-field="eixos"
                  type="number"
                  className="inp mono"
                  value={editing.eixos}
                  min="2"
                  max="6"
                  onChange={(e) => updateEditField('eixos', e.target.value)}
                  onBlur={() => editValidation.handleFieldBlur('eixos', editing)}
                />
              </Field>
              <Field label="Situação" error={editValidation.errorFor('status')}>
                <select
                  name="status"
                  data-field="status"
                  className="inp"
                  value={editing.status}
                  onChange={(e) => updateEditField('status', e.target.value as VehicleEditDraft['status'])}
                  onBlur={() => editValidation.handleFieldBlur('status', editing)}
                >
                  <option value="Operando">Operando</option>
                  <option value="Manutenção">Manutenção</option>
                </select>
              </Field>
              <Field label="RENAVAM (opcional)" error={editValidation.errorFor('renavam')}>
                <input
                  name="renavam"
                  data-field="renavam"
                  className="inp mono"
                  inputMode="numeric"
                  maxLength={11}
                  placeholder="11 dígitos (ou 9 no formato legado)"
                  value={editing.renavam}
                  onChange={(e) => updateEditField('renavam', e.target.value.replace(/\D/g, '').slice(0, 11))}
                  onBlur={() => editValidation.handleFieldBlur('renavam', editing)}
                />
              </Field>
              <Field label="Chassi / VIN (opcional)" error={editValidation.errorFor('chassi')}>
                <input
                  name="chassi"
                  data-field="chassi"
                  className="inp mono"
                  maxLength={30}
                  value={editing.chassi}
                  onChange={(e) => updateEditField('chassi', e.target.value.toUpperCase().trimStart())}
                  onBlur={() => editValidation.handleFieldBlur('chassi', editing)}
                />
              </Field>
              <Field label="Centro de Custo" error={editValidation.errorFor('centroCustoId')}>
                <select
                  name="centroCustoId"
                  data-field="centroCustoId"
                  className="inp"
                  value={editing.centroCustoId}
                  onChange={(e) => updateEditField('centroCustoId', e.target.value)}
                  onBlur={() => editValidation.handleFieldBlur('centroCustoId', editing)}
                >
                  <option value="">Sem classificação</option>
                  {(company.centrosCusto || [])
                    .filter((centro) => centro.ativo || centro.id === editing.originalCentroCustoId)
                    .map((centro) => (
                      <option key={centro.id} value={centro.id}>
                        {centro.nome}
                        {!centro.ativo ? ' (Inativo)' : ''}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            <p className="ef-field-help">O hodômetro é atualizado pelos lançamentos da operação, não por esta edição.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Btn type="button" disabled={pendingMutationCount > 0} onClick={closeEditVehicle}>
                Cancelar
              </Btn>
              <Btn type="submit" v="primary" loading={pendingMutationCount > 0} loadingLabel="Salvando…">
                Salvar alterações
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      <div className="card overflow-hidden">
        <SectionHead
          title="Frota de veículos"
          sub="Consulte um veículo pela placa para acessar sua ficha operacional."
        >
          <div className="flex flex-wrap items-center gap-2">
            {companyVehicleLimit !== null ? (
              <div ref={capacityRef} className="ef-capacity-wrap">
                <button
                  type="button"
                  className={`ef-capacity-pill ${companyLimitReached ? 'is-limit' : ''}`}
                  aria-expanded={capacityPopoverOpen}
                  aria-haspopup="dialog"
                  title={
                    companyLimitReached
                      ? `Você atingiu o limite de ${companyVehicleLimit} veículos contratados. Clique para detalhes.`
                      : `Capacidade contratada: ${totalCompanyVehicles} de ${companyVehicleLimit} veículos.`
                  }
                  onClick={() => setCapacityPopoverOpen((open) => !open)}
                >
                  <Info size={13} aria-hidden="true" />
                  <span>
                    Capacidade: <b className="mono">{totalCompanyVehicles}/{companyVehicleLimit}</b> veículos
                  </span>
                </button>
                {capacityPopoverOpen && (
                  <div className="ef-capacity-popover" role="dialog" aria-label="Detalhes da capacidade comercial">
                    <b>
                      {companyLimitReached
                        ? `Limite contratado atingido (${totalCompanyVehicles}/${companyVehicleLimit})`
                        : `Capacidade contratada (${totalCompanyVehicles}/${companyVehicleLimit})`}
                    </b>
                    <p>
                      {companyLimitReached
                        ? `Você atingiu o limite de ${companyVehicleLimit} veículos contratados. Todos os veículos já cadastrados seguem operando normalmente. Para cadastrar mais equipamentos, entre em contato com a equipe FrotaWise.`
                        : `Sua empresa possui ${companyVehicleLimit - totalCompanyVehicles} vaga(s) disponível(is) para cadastro de novos equipamentos neste plano.`}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <Chip tone="gray">{formatNumber(totalCompanyVehicles)} equipamentos</Chip>
            )}
          </div>
        </SectionHead>

        <div className="ef-list-toolbar">
          <label className="ef-list-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Buscar veículos</span>
            <input
              type="search"
              placeholder="Placa, modelo ou categoria…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Limpar busca">
                <X size={14} />
              </button>
            )}
          </label>
          <AppSelect
            compact
            ariaLabel="Filtrar por situação"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={STATUS_OPTIONS}
          />
          {hasFilters && (
            <Btn
              sm
              onClick={() => {
                setQuery('');
                setStatusFilter('todos');
              }}
            >
              Limpar filtros
            </Btn>
          )}
          <span className="ef-list-count">
            {formatNumber(pagination.totalItems)} de {formatNumber(totalCompanyVehicles)}
          </span>
        </div>

        {liveMode && vehiclesQuery.error ? (
          <div className="p-6 flex items-center justify-between gap-3 flex-wrap" role="alert">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={17} style={{ color: 'var(--red)' }} />
              <span className="ef-t13">{vehiclesQuery.error}</span>
            </div>
            <Btn sm icon={RefreshCw} onClick={() => void vehiclesQuery.refetch(true)}>
              Tentar novamente
            </Btn>
          </div>
        ) : liveMode && vehiclesQuery.isLoading && !activeData ? (
          <div className="p-8 text-center ef-t13" style={{ color: 'var(--mute)' }}>
            Carregando frota de veículos…
          </div>
        ) : totalCompanyVehicles === 0 ? (
          <Empty
            icon={Truck}
            title="Nenhum veículo cadastrado"
            text="Cadastre o primeiro veículo para montar pneus no chassi."
          />
        ) : visible.length === 0 ? (
          <Empty
            icon={Search}
            title="Nenhum veículo encontrado"
            text="Experimente outro termo ou remova o filtro de situação."
          />
        ) : (
          <>
            <div className="overflow-x-auto ef-desktop-vehicles">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Placa</th>
                    <th>Categoria</th>
                    <th>Modelo</th>
                    <th className="ef-tc">Eixos</th>
                    <th className="ef-tc">Pneus montados</th>
                    <th className="ef-tr">Hodômetro</th>
                    <th className="ef-tr">Despesas</th>
                    <th className="ef-tr">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((v) => (
                    <tr key={v.id}>
                      <td className="ef-cell-plate">
                        <button
                          type="button"
                          className="ef-plate-link"
                          onClick={() => setDetailVehicleId(v.id)}
                          title={`Abrir ficha de ${v.placa}`}
                        >
                          <Plate v={v} />
                        </button>
                      </td>
                      <td className="font-medium whitespace-nowrap">{v.categoria}</td>
                      <td style={{ color: 'var(--ink2)' }}>
                        <span className="ef-cell-truncate" title={v.modelo}>
                          {v.modelo}
                        </span>
                      </td>
                      <td className="mono text-center font-semibold">{v.eixos}</td>
                      <td className="text-center whitespace-nowrap">
                        <Chip tone="teal">
                          <Disc size={13} />
                          {v.pneusMontados} pneus
                        </Chip>
                      </td>
                      <td className="mono text-right whitespace-nowrap">{formatNumber(v.kmAtual)} km</td>
                      <td className="mono text-right font-bold whitespace-nowrap">{formatCurrency(v.despesasTotal)}</td>
                      <td className="text-right whitespace-nowrap">
                        <div className="ef-table-actions">
                          <Btn
                            sm
                            v="soft"
                            onClick={() => {
                              setSelectedChassisVehicleId(v.id);
                              router.push('/pneus');
                            }}
                          >
                            Ver no chassi <ChevronRight size={14} />
                          </Btn>
                          <RowActionsMenu
                            label={`Mais ações do veículo ${v.placa}`}
                            actions={
                              [
                                { label: 'Abrir detalhes', onClick: () => setDetailVehicleId(v.id) },
                                ...(canEdit ? [{ label: 'Editar veículo', onClick: () => openEditVehicle(v) }] : []),
                                ...(canDelete ? [{ label: 'Excluir veículo', onClick: () => setDeleting(v), danger: true }] : []),
                              ] satisfies RowAction[]
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ef-mobile-vehicle-list">
              {visible.map((v) => (
                <article key={v.id} className="ef-mobile-vehicle-card">
                  <div className="ef-mobile-vehicle-head">
                    <button type="button" className="ef-plate-link" onClick={() => setDetailVehicleId(v.id)}>
                      <Plate v={v} />
                    </button>
                    <Chip tone={v.status === 'Operando' ? 'teal' : 'amber'}>{v.status}</Chip>
                  </div>
                  <h3>{v.modelo}</h3>
                  <p>{v.categoria}</p>
                  <div className="ef-mobile-vehicle-facts">
                    <span>
                      <small>Hodômetro</small>
                      <b>{formatNumber(v.kmAtual)} km</b>
                    </span>
                    <span>
                      <small>Pneus montados</small>
                      <b>{v.pneusMontados} pneus</b>
                    </span>
                    <span>
                      <small>Eixos</small>
                      <b>{v.eixos}</b>
                    </span>
                  </div>
                  <div className="ef-mobile-vehicle-actions">
                    <Btn sm onClick={() => setDetailVehicleId(v.id)}>
                      Abrir ficha
                    </Btn>
                    <Btn
                      sm
                      v="primary"
                      onClick={() => {
                        setSelectedChassisVehicleId(v.id);
                        router.push('/pneus');
                      }}
                    >
                      Ver chassi
                    </Btn>
                    {canEdit && (
                      <Btn sm onClick={() => openEditVehicle(v)}>
                        Editar
                      </Btn>
                    )}
                    {canDelete && (
                      <Btn sm onClick={() => setDeleting(v)}>
                        Excluir
                      </Btn>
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
          isLoading={liveMode && vehiclesQuery.isFetching}
          itemLabel="veículo"
          itemLabelPlural="veículos"
        />
      </div>

      {deleting && (
        <ConfirmDialog
          title={`Excluir veículo ${deleting.placa}?`}
          description="A placa e o modelo ficam no histórico dos pneus. Pneus montados, viagens e lançamentos vinculados impedem a exclusão."
          confirmLabel="Excluir veículo"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const ok = await runLiveMutation('delete', `/veiculos/${deleting.id}`, undefined, 'Veículo excluído.');
            if (ok) {
              setDeleting(null);
              void revalidarSessao();
            }
          }}
        />
      )}
    </div>
  );
}
