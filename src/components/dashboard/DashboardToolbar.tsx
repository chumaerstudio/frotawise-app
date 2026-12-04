'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock3,
  Layers,
  LayoutGrid,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { usePresence } from '@/components/ui/usePresence';
import { AppSelect, Btn } from '@/components/ui';
import { PRESET_LIST } from './presets';
import { formatPeriodLabel } from './useDashboardData';
import type {
  DashboardConflictState,
  PresetId,
  PresetKey,
} from './types';
import type { CentroCusto } from '@/types/frotawise';

interface DashboardToolbarProps {
  today: string;
  periodo: string;
  periodOptions: string[];
  onPeriodoChange: (value: string) => void;
  centroCustoFiltro: string;
  filterableCentros: CentroCusto[];
  onCentroCustoChange: (value: string) => void;
  isEditing: boolean;
  isDirty: boolean;
  saving: boolean;
  activePreset: PresetId;
  activeWidgetCount: number;
  loadError: string | null;
  conflict: DashboardConflictState | null;
  onRetryLoad: () => void;
  onEnterEdit: () => void;
  onCancelEdit: () => void;
  onOpenCatalog: () => void;
  onApplyPreset: (preset: PresetKey) => void;
  onSave: () => Promise<boolean>;
  onResolveConflictReload: () => void;
  onResolveConflictReapply: () => Promise<boolean>;
}

export const DashboardToolbar: React.FC<DashboardToolbarProps> = ({
  today,
  periodo,
  periodOptions,
  onPeriodoChange,
  centroCustoFiltro,
  filterableCentros,
  onCentroCustoChange,
  isEditing,
  isDirty,
  saving,
  activePreset,
  activeWidgetCount,
  loadError,
  conflict,
  onRetryLoad,
  onEnterEdit,
  onCancelEdit,
  onOpenCatalog,
  onApplyPreset,
  onSave,
  onResolveConflictReload,
  onResolveConflictReapply,
}) => {
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [menuLeft, setMenuLeft] = useState(0);
  const modelsPresent = usePresence(presetsOpen, 150);
  const presetWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!presetsOpen) return;
    const place = () => {
      const box = presetWrapRef.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(360, window.innerWidth - 32);
      setMenuLeft(Math.max(16, Math.min(box.left, window.innerWidth - width - 16)) - box.left);
    };
    place();
    window.addEventListener('resize', place);
    const onDown = (e: MouseEvent) => {
      if (presetWrapRef.current && !presetWrapRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPresetsOpen(false); presetWrapRef.current?.querySelector('button')?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [presetsOpen]);

  useEffect(() => { if (!isEditing || saving) setPresetsOpen(false); }, [isEditing, saving]);

  return (
    <>
      <div className="ef-dashboard-intro">
        <div className="ef-dash-controls">
          <div className="ef-dash-filter-group">
            <AppSelect
              id="dashboard-periodo"
              variant="pill"
              icon={Calendar}
              ariaLabel="Período de competência"
              value={periodo}
              onChange={onPeriodoChange}
              menuMinWidth={200}
              options={periodOptions.map((ym) => ({
                value: ym,
                label: formatPeriodLabel(ym),
              }))}
            />

            <AppSelect
              id="dashboard-centro-custo"
              variant="pill"
              icon={Layers}
              ariaLabel="Centro de Custo"
              value={centroCustoFiltro}
              onChange={onCentroCustoChange}
              searchable={filterableCentros.length > 6}
              searchPlaceholder="Buscar centro de custo…"
              menuMinWidth={220}
              options={[
                { value: 'todos', label: 'Todos os centros' },
                ...filterableCentros.map((centro) => ({
                  value: centro.id,
                  label: `${centro.nome}${!centro.ativo ? ' (Inativo)' : ''}`,
                })),
                { value: 'sem_centro', label: 'Sem Centro de Custo' },
              ]}
            />
          </div>

          <div className="ef-dash-actions">
            <span className="ef-dashboard-today">
              <Clock3 size={14} aria-hidden="true" />
              {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(
                new Date(`${today}T12:00:00`)
              )}
            </span>
            {!isEditing && (
              <Btn
                sm
                v="ghost"
                icon={SlidersHorizontal}
                onClick={onEnterEdit}
                data-testid="btn-personalizar-dashboard"
              >
                Personalizar Dashboard
              </Btn>
            )}
          </div>
        </div>
      </div>

      {loadError && (
        <div
          className="card p-4 flex flex-wrap items-center justify-between gap-3"
          role="alert"
          style={{ borderLeft: '4px solid var(--amber)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle size={18} style={{ color: 'var(--amber-ink)' }} className="shrink-0" />
            <div className="ef-t13">
              <b>Layout salvo indisponível no momento.</b>{' '}
              <span style={{ color: 'var(--mute)' }}>{loadError}</span>
            </div>
          </div>
          <Btn sm icon={RefreshCw} onClick={onRetryLoad}>
            Tentar novamente
          </Btn>
        </div>
      )}

      {isEditing && (
        <div
          className="ef-dash-editbar ef-fade"
          role="region"
          aria-label="Barra de personalização do Dashboard"
        >
          <div className="ef-dash-editbar-info">
            <span className="ef-dash-edit-dot" aria-hidden="true" />
            <div>
              <b className="ef-t13_5">Personalização</b>
              <span className="ef-t12 block" style={{ color: 'var(--mute)' }}>
                
                {activeWidgetCount} widget{activeWidgetCount === 1 ? '' : 's'} no rascunho
                {isDirty ? ' · alterações não salvas' : ''}.
              </span>
            </div>
          </div>

          <div className="ef-dash-editbar-actions">
            <div className="ef-preset-wrap" ref={presetWrapRef}>
              <Btn
                sm
                v="ghost"
                icon={LayoutGrid}
                aria-expanded={presetsOpen}
                disabled={saving}
                onClick={() => setPresetsOpen((v) => !v)}
              >
                Modelos
              </Btn>
              {modelsPresent && (
                <div style={{ left: menuLeft, right: 'auto' }} data-closing={!presetsOpen || undefined} className="ef-preset-menu ef-pop" role="group" aria-label="Modelos">
                  <div className="ef-preset-menu-head">
                    <b>Modelos</b>
                    <span>O modelo será aplicado ao salvar.</span>
                  </div>
                  {PRESET_LIST.map((preset) => {
                    const isActive = activePreset === preset.id;
                    return (
                      <button
                        disabled={!presetsOpen || saving}
                        key={preset.id}
                        type="button"
                        className={`ef-preset-option ${isActive ? 'is-active' : ''}`}
                        onClick={() => {
                          presetWrapRef.current?.querySelector('button')?.focus();
                          onApplyPreset(preset.id);
                          setPresetsOpen(false);
                        }}
                      >
                        <svg className="ef-preset-thumb" aria-hidden="true" viewBox={`0 0 60 ${Math.max(...preset.config.layouts.lg!.map(item => item.y + item.h)) * 3}`}>
                          {preset.config.layouts.lg!.map(item => <rect key={item.i} x={item.x * 5} y={item.y * 3}
                            width={item.w * 5 - 1} height={item.h * 3 - 1} rx="1" fill="currentColor" />)}
                        </svg>
                        <div className="flex items-center justify-between gap-2">
                          <b>{preset.name}</b>
                          <span className="ef-preset-count">
                            {isActive && <Check size={12} aria-hidden="true" />}
                            {preset.config.widgets.length} widgets
                          </span>
                        </div>
                        <small>{preset.description}</small>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <Btn sm v="soft" icon={Plus} onClick={onOpenCatalog} disabled={saving} data-testid="btn-adicionar-widgets">
              Adicionar widgets
            </Btn>

            <Btn sm v="ghost" icon={X} onClick={onCancelEdit} disabled={saving}>
              Cancelar
            </Btn>

            <Btn
              sm
              v="primary"
              icon={Save}
              loading={saving}
              loadingLabel="Salvando…"
              disabled={!isDirty && !conflict}
              onClick={() => {
                void onSave();
              }}
              data-testid="btn-salvar-dashboard"
            >
              Salvar layout
            </Btn>
          </div>
        </div>
      )}

      {conflict && (
        <div
          className="card p-4 flex flex-wrap items-center justify-between gap-3 ef-fade"
          role="alert"
          style={{
            borderLeft: '4px solid var(--amber)',
            background: 'var(--card)',
          }}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <AlertTriangle size={18} style={{ color: 'var(--amber-ink)' }} className="shrink-0 mt-0.5" />
            <div>
              <b className="ef-t13_5 block">Conflito de versão detectado</b>
              <p className="ef-t12_5 mt-0.5" style={{ color: 'var(--mute)' }}>
                {conflict.message} Você pode carregar a versão mais recente ou reaplicar seu rascunho atual.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn sm v="ghost" icon={RefreshCw} onClick={onResolveConflictReload} disabled={saving}>
              Recarregar versão mais recente
            </Btn>
            <Btn
              sm
              v="primary"
              icon={Save}
              loading={saving}
              onClick={() => {
                void onResolveConflictReapply();
              }}
            >
              Reaplicar meu rascunho
            </Btn>
          </div>
        </div>
      )}
    </>
  );
};
