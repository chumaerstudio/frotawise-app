'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dashboardService } from '@/services/dashboardService';
import { friendlyError } from '@/lib/errors';
import { DASHBOARD_PRESETS, DEFAULT_DASHBOARD_CONFIG } from './presets';
import {
  addWidgetToConfig,
  cloneConfig,
  configsEqual,
  moveWidgetByStep,
  normalizeConfigForSave,
  removeWidgetFromConfig,
  reorderWidgetsMobile,
  resizeWidgetByStep,
  sanitizeIncomingConfig,
} from './layoutUtils';
import type {
  BreakpointKey,
  DashboardConflictState,
  DashboardGridItem,
  DashboardLayoutConfig,
  PresetKey,
  WidgetId,
} from './types';

const DEMO_STORAGE_KEY = 'managerwise_demo_dashboard_pref_v1';

interface UseDashboardPreferencesOptions {
  liveMode: boolean;
  canAccessDashboard: boolean;
  userId: string | null;
  tenantId: string | null;
  onToast: (message: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useDashboardPreferences({
  liveMode,
  canAccessDashboard,
  userId,
  tenantId,
  onToast,
}: UseDashboardPreferencesOptions) {
  const [savedConfig, setSavedConfig] = useState<DashboardLayoutConfig>(() =>
    cloneConfig(DEFAULT_DASHBOARD_CONFIG)
  );
  const [draftConfig, setDraftConfig] = useState<DashboardLayoutConfig>(() =>
    cloneConfig(DEFAULT_DASHBOARD_CONFIG)
  );
  const [revision, setRevision] = useState<number>(0);
  const [etag, setEtag] = useState<string | null>(null);
  const [isDefault, setIsDefault] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(liveMode && canAccessDashboard);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [conflict, setConflict] = useState<DashboardConflictState | null>(null);

  const savePending = useRef(false);
  const loadGeneration = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const loadPreferences = useCallback(async () => {
    abortRef.current?.abort();
    const gen = ++loadGeneration.current;

    if (!canAccessDashboard) {
      setLoading(false);
      setLoadError(null);
      setIsEditing(false);
      setConflict(null);
      return;
    }

    if (!liveMode) {
      setLoading(false);
      setLoadError(null);
      try {
        const raw = localStorage.getItem(DEMO_STORAGE_KEY);
        if (raw) {
          const parsed = sanitizeIncomingConfig(JSON.parse(raw));
          setSavedConfig(parsed);
          setDraftConfig(cloneConfig(parsed));
          setIsDefault(false);
          return;
        }
      } catch {
        // fallback para padrão
      }
      const def = cloneConfig(DEFAULT_DASHBOARD_CONFIG);
      setSavedConfig(def);
      setDraftConfig(cloneConfig(def));
      setIsDefault(true);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setLoadError(null);

    try {
      const { data, etag: nextEtag } = await dashboardService.getPreferencias(controller.signal);
      if (gen !== loadGeneration.current) return;
      const clean = sanitizeIncomingConfig(data.config);
      setSavedConfig(clean);
      setDraftConfig(cloneConfig(clean));
      setRevision(typeof data.revision === 'number' ? data.revision : 0);
      setEtag(nextEtag);
      setIsDefault(Boolean(data.isDefault));
      setLoadError(null);
    } catch (error: unknown) {
      if (controller.signal.aborted || gen !== loadGeneration.current) return;
      setLoadError(
        friendlyError(error, 'Não foi possível carregar o layout salvo do Dashboard.')
      );
    } finally {
      if (gen === loadGeneration.current) {
        setLoading(false);
      }
    }
  }, [liveMode, canAccessDashboard]);

  useEffect(() => {
    void loadPreferences();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadPreferences, userId, tenantId]);

  // Limpa rascunhos/consultas em memória caso o acesso ao Dashboard seja revogado durante a sessão.
  useEffect(() => {
    const onRevoked = () => {
      abortRef.current?.abort();
      loadGeneration.current += 1;
      setIsEditing(false);
      setConflict(null);
      setLoadError(null);
    };
    window.addEventListener('frotawise:dashboard-revoked', onRevoked);
    return () => window.removeEventListener('frotawise:dashboard-revoked', onRevoked);
  }, []);

  const activeConfig = isEditing ? draftConfig : savedConfig;
  const isDirty = useMemo(
    () => isEditing && !configsEqual(draftConfig, savedConfig),
    [isEditing, draftConfig, savedConfig]
  );

  const enterEditMode = useCallback(() => {
    if (savePending.current) return;
    setDraftConfig(cloneConfig(savedConfig));
    setConflict(null);
    setIsEditing(true);
  }, [savedConfig]);

  const cancelEdit = useCallback(() => {
    if (savePending.current) return;
    setDraftConfig(cloneConfig(savedConfig));
    setConflict(null);
    setIsEditing(false);
  }, [savedConfig]);

  const updateDraftLayout = useCallback((items: DashboardGridItem[], bp: BreakpointKey) => {
    if (savePending.current) return;
    setDraftConfig((prev) => ({
      schemaVersion: 1,
      preset: 'personalizado',
      widgets: prev.widgets,
      layouts: {
        ...prev.layouts,
        [bp]: items.map((item) => ({
          i: item.i,
          x: Math.round(item.x),
          y: Math.round(item.y),
          w: Math.round(item.w),
          h: Math.round(item.h),
        })),
      },
    }));
  }, []);

  const addWidget = useCallback((widgetId: WidgetId) => {
    if (savePending.current) return;
    setDraftConfig((prev) => addWidgetToConfig(prev, widgetId));
  }, []);

  const removeWidget = useCallback((widgetId: WidgetId) => {
    if (savePending.current) return;
    setDraftConfig((prev) => removeWidgetFromConfig(prev, widgetId));
  }, []);

  const applyPreset = useCallback((presetKey: PresetKey) => {
    if (savePending.current) return;
    const presetDef = DASHBOARD_PRESETS[presetKey];
    if (!presetDef) return;
    setDraftConfig(cloneConfig(presetDef.config));
  }, []);

  const restoreDefaultToDraft = useCallback(() => {
    if (savePending.current) return;
    setDraftConfig(cloneConfig(DEFAULT_DASHBOARD_CONFIG));
  }, []);

  const moveWidget = useCallback(
    (widgetId: WidgetId, direction: 'up' | 'down' | 'left' | 'right', bp: BreakpointKey) => {
      if (savePending.current) return;
      setDraftConfig((prev) => moveWidgetByStep(prev, widgetId, direction, bp));
    },
    []
  );

  const resizeWidget = useCallback((widgetId: WidgetId, deltaW: number, deltaH: number, bp: BreakpointKey) => {
    if (savePending.current) return;
    setDraftConfig((prev) => resizeWidgetByStep(prev, widgetId, deltaW, deltaH, bp));
  }, []);

  const reorderMobile = useCallback((widgetId: WidgetId, delta: -1 | 1) => {
    if (savePending.current) return;
    setDraftConfig((prev) => reorderWidgetsMobile(prev, widgetId, delta));
  }, []);

  const persistConfig = useCallback(
    async (overrideRevision?: number) => {
      if (savePending.current) return false;
      const generation = loadGeneration.current;
      const normalized = normalizeConfigForSave(draftConfig);

      if (!liveMode) {
        try {
          localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          onToast('Não foi possível salvar neste navegador. O rascunho foi preservado.', 'error');
          return false;
        }
        setSavedConfig(normalized);
        setDraftConfig(cloneConfig(normalized));
        setIsDefault(false);
        setIsEditing(false);
        setConflict(null);
        onToast('Layout do Dashboard salvo.');
        return true;
      }

      savePending.current = true;
      setSaving(true);
      setConflict(null);
      try {
        const expectedRev = overrideRevision !== undefined ? overrideRevision : revision;
        const expectedEtag =
          overrideRevision !== undefined ? `W/"rev-${overrideRevision}"` : etag;
        const { data, etag: nextEtag } = await dashboardService.savePreferencias(normalized, {
          expectedRevision: expectedRev,
          etag: expectedEtag,
        });
        if (generation !== loadGeneration.current) return false;
        const confirmed = sanitizeIncomingConfig(data.config);
        setSavedConfig(confirmed);
        setDraftConfig(cloneConfig(confirmed));
        setRevision(data.revision);
        setEtag(nextEtag || `W/"rev-${data.revision}"`);
        setIsDefault(Boolean(data.isDefault));
        setIsEditing(false);
        onToast('Layout do Dashboard salvo com sucesso.');
        return true;
      } catch (err: unknown) {
        if (generation !== loadGeneration.current) return false;
        const axiosErr = err as {
          response?: {
            status?: number;
            data?: {
              code?: string;
              detail?: string;
              currentRevision?: number;
              currentConfig?: DashboardLayoutConfig;
            };
          };
        };
        if (
          axiosErr.response?.status === 409 &&
          axiosErr.response?.data?.code === 'DASHBOARD_PREFERENCE_CONFLICT'
        ) {
          const currentRev =
            typeof axiosErr.response.data.currentRevision === 'number'
              ? axiosErr.response.data.currentRevision
              : revision + 1;
          const currentCfg = sanitizeIncomingConfig(axiosErr.response.data.currentConfig);
          setConflict({
            message:
              axiosErr.response.data.detail ||
              'Este Dashboard foi atualizado em outro dispositivo ou aba.',
            currentRevision: currentRev,
            currentConfig: currentCfg,
          });
          onToast(
            'Conflito de versão detectado. Escolha recarregar ou reaplicar seu rascunho.',
            'warning'
          );
          return false;
        }
        onToast(
          friendlyError(err, 'Não foi possível salvar o layout do Dashboard. Seu rascunho foi preservado.'),
          'error'
        );
        return false;
      } finally {
        savePending.current = false;
        setSaving(false);
      }
    },
    [draftConfig, liveMode, revision, etag, onToast]
  );

  const resolveConflictReload = useCallback(() => {
    if (!conflict) return;
    const latest = cloneConfig(conflict.currentConfig);
    setSavedConfig(latest);
    setDraftConfig(cloneConfig(latest));
    setRevision(conflict.currentRevision);
    setEtag(`W/"rev-${conflict.currentRevision}"`);
    setConflict(null);
    setIsEditing(false);
    onToast('Versão mais recente do Dashboard carregada.', 'info');
  }, [conflict, onToast]);

  const resolveConflictReapplyDraft = useCallback(async () => {
    if (!conflict) return false;
    return persistConfig(conflict.currentRevision);
  }, [conflict, persistConfig]);

  return {
    activeConfig,
    savedConfig,
    draftConfig,
    revision,
    isDefault,
    loading,
    loadError,
    saving,
    isEditing,
    isDirty,
    conflict,
    enterEditMode,
    cancelEdit,
    updateDraftLayout,
    addWidget,
    removeWidget,
    applyPreset,
    restoreDefaultToDraft,
    moveWidget,
    resizeWidget,
    reorderMobile,
    saveDraft: () => persistConfig(),
    retryLoad: loadPreferences,
    resolveConflictReload,
    resolveConflictReapplyDraft,
  };
}
