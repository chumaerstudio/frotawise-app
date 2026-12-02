'use client';

import React, { useCallback, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { PageSkeleton } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useDashboardPreferences } from '@/components/dashboard/useDashboardPreferences';
import { useDashboardData } from '@/components/dashboard/useDashboardData';
import { DashboardToolbar } from '@/components/dashboard/DashboardToolbar';
import { DashboardGrid } from '@/components/dashboard/DashboardGrid';
import { WidgetCatalogDrawer } from '@/components/dashboard/WidgetCatalogDrawer';

export default function DashboardPage() {
  const { usuario, capabilities, carregando: authLoading } = useAuth();
  const { liveMode, showToast } = useEstoquePneus();

  const canAccessDashboard = !liveMode || capabilities.canAccessDashboard;

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  const prefs = useDashboardPreferences({
    liveMode,
    canAccessDashboard,
    userId: usuario?.id ?? null,
    tenantId: usuario?.tenantId ?? null,
    onToast: showToast,
  });

  const data = useDashboardData(prefs.activeConfig.widgets);

  const handleRequestCancel = useCallback(() => {
    if (prefs.isDirty) {
      setDiscardDialogOpen(true);
      return;
    }
    setCatalogOpen(false);
    prefs.cancelEdit();
  }, [prefs]);

  const handleConfirmDiscard = useCallback(() => {
    setDiscardDialogOpen(false);
    setCatalogOpen(false);
    prefs.cancelEdit();
  }, [prefs]);

  const handleSave = useCallback(async () => {
    const ok = await prefs.saveDraft();
    if (ok) {
      setCatalogOpen(false);
    }
    return ok;
  }, [prefs]);

  if (liveMode && (authLoading || !canAccessDashboard)) {
    return <PageSkeleton label="Verificando acesso ao Dashboard…" />;
  }

  if (prefs.loading) {
    return <PageSkeleton label="Carregando seu Dashboard…" />;
  }

  return (
    <div className="space-y-5 ef-dashboard-page">
      <DashboardToolbar
        today={data.today}
        periodo={data.periodo}
        periodOptions={data.periodOptions}
        onPeriodoChange={data.setPeriodo}
        centroCustoFiltro={data.centroCustoFiltro}
        filterableCentros={data.filterableCentros}
        onCentroCustoChange={data.setCentroCustoFiltro}
        isEditing={prefs.isEditing}
        isDirty={prefs.isDirty}
        saving={prefs.saving}
        activePreset={prefs.activeConfig.preset}
        activeWidgetCount={prefs.activeConfig.widgets.length}
        loadError={prefs.loadError}
        conflict={prefs.conflict}
        onRetryLoad={prefs.retryLoad}
        onEnterEdit={prefs.enterEditMode}
        onCancelEdit={handleRequestCancel}
        onOpenCatalog={() => setCatalogOpen(true)}
        onApplyPreset={prefs.applyPreset}
        onSave={handleSave}
        onResolveConflictReload={prefs.resolveConflictReload}
        onResolveConflictReapply={prefs.resolveConflictReapplyDraft}
      />

      <fieldset className="min-w-0" disabled={prefs.saving}>
        <DashboardGrid
          locked={prefs.saving}
          config={prefs.activeConfig}
          data={data}
          capabilities={capabilities}
          isEditing={prefs.isEditing}
          onUpdateLayout={prefs.updateDraftLayout}
          onRemoveWidget={prefs.removeWidget}
          onMoveWidget={prefs.moveWidget}
          onResizeWidget={prefs.resizeWidget}
          onReorderMobile={prefs.reorderMobile}
          onOpenCatalog={() => setCatalogOpen(true)}
          onRestoreDefault={prefs.restoreDefaultToDraft}
          onEnterEdit={prefs.enterEditMode}
        />
      </fieldset>

      <WidgetCatalogDrawer
        open={catalogOpen && prefs.isEditing && !prefs.saving}
        activeWidgets={prefs.draftConfig.widgets}
        onAdd={prefs.addWidget}
        onClose={() => setCatalogOpen(false)}
      />

      <ConfirmDialog
        open={discardDialogOpen}
        title="Descartar alterações não salvas?"
        description="Você modificou o layout do Dashboard no rascunho atual. Deseja descartar essas alterações e voltar ao layout salvo?"
        confirmLabel="Descartar alterações"
        variant="danger"
        onConfirm={handleConfirmDiscard}
        onCancel={() => setDiscardDialogOpen(false)}
      />
    </div>
  );
}
