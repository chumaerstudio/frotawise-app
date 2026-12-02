'use client';

import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import GridLayout, { type Layout } from 'react-grid-layout';
import { LayoutGrid, Plus, RotateCcw } from 'lucide-react';
import { Btn } from '@/components/ui';
import { BREAKPOINT_COLS, BREAKPOINT_WIDTHS, WIDGET_BOUNDS } from './presets';
import {
  deriveResponsiveLayouts,
  isValidWidgetId,
  sortLayoutVisualOrder,
} from './layoutUtils';
import { getWidgetScopeBadge, WIDGET_REGISTRY } from './registry';
import { WidgetShell } from './WidgetShell';
import type { DashboardData } from './useDashboardData';
import type {
  BreakpointKey,
  DashboardGridItem,
  DashboardLayoutConfig,
  WidgetId,
} from './types';
import type { UserCapabilities } from '@/types/domain';

interface DashboardGridProps {
  config: DashboardLayoutConfig;
  data: DashboardData;
  capabilities: UserCapabilities;
  isEditing: boolean;
  locked: boolean;
  onUpdateLayout: (items: DashboardGridItem[], bp: BreakpointKey) => void;
  onRemoveWidget: (id: WidgetId) => void;
  onMoveWidget: (id: WidgetId, dir: 'up' | 'down' | 'left' | 'right', bp: BreakpointKey) => void;
  onResizeWidget: (id: WidgetId, dw: number, dh: number, bp: BreakpointKey) => void;
  onReorderMobile: (id: WidgetId, delta: -1 | 1) => void;
  onOpenCatalog: () => void;
  onRestoreDefault: () => void;
  onEnterEdit: () => void;
}

const ROW_HEIGHT = 64;
const GRID_MARGIN: [number, number] = [12, 12];
const MOBILE_BREAKPOINT_PX = 640;

export const DashboardGrid: React.FC<DashboardGridProps> = ({
  config,
  data,
  capabilities,
  isEditing,
  locked,
  onUpdateLayout,
  onRemoveWidget,
  onMoveWidget,
  onResizeWidget,
  onReorderMobile,
  onOpenCatalog,
  onRestoreDefault,
  onEnterEdit,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const currentBreakpoint: BreakpointKey = containerWidth >= BREAKPOINT_WIDTHS.lg ? 'lg'
    : containerWidth >= BREAKPOINT_WIDTHS.md ? 'md' : 'sm';

  const empty = config.widgets.length === 0;
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Uma única atualização de geometria por frame, inclusive durante a
    // transição da sidebar. A última medida sempre vence; sem debounce que
    // deixaria o grid atrasado em relação ao contêiner.
    let frame: number | null = null;
    let latestWidth = 0;
    let committedWidth = 0;
    let settleTimer: number | null = null;
    const measure = (width: number, tracking = false) => {
      const next = Math.round(width);
      if (next <= 0 || next === committedWidth) return;
      if (tracking && committedWidth > 0) {
        // A geometria já acompanha a largura animada da sidebar. Não aplique
        // uma segunda transição a cada pixel, que faria os cards perseguirem
        // o contêiner com atraso. Volte ao motion normal quando estabilizar.
        el.dataset.containerResizing = 'true';
        if (settleTimer !== null) window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          delete el.dataset.containerResizing;
          settleTimer = null;
        }, 100);
      }
      committedWidth = next;
      setContainerWidth(previous => previous === next ? previous : next);
    };
    measure(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      latestWidth = entry.contentRect.width;
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        measure(latestWidth, true);
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      delete el.dataset.containerResizing;
    };
  }, [empty]);

  const isMobileView = containerWidth < MOBILE_BREAKPOINT_PX;
  // KPIs compactos lado a lado apenas quando há largura suficiente.
  // A edição permanece linear e não altera coordenadas persistidas.
  const compactMobile = isMobileView && !isEditing && containerWidth >= 340;

  const responsiveLayouts = useMemo(() => deriveResponsiveLayouts(config), [config]);

  const rglLayouts = useMemo(() => {
    const enrich = (items: DashboardGridItem[], cols: number): Layout[] =>
      items.map((item) => {
        const b = WIDGET_BOUNDS[item.i];
        return {
          i: item.i,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          minW: Math.min(b.minW, cols),
          maxW: Math.min(b.maxW, cols),
          minH: b.minH,
          maxH: b.maxH,
        };
      });
    return {
      lg: enrich(responsiveLayouts.lg, BREAKPOINT_COLS.lg),
      md: enrich(responsiveLayouts.md, BREAKPOINT_COLS.md),
      sm: enrich(responsiveLayouts.sm, BREAKPOINT_COLS.sm),
      xs: enrich(responsiveLayouts.xs, BREAKPOINT_COLS.xs),
    };
  }, [responsiveLayouts]);

  const activeItems = responsiveLayouts[currentBreakpoint];
  const activeById = useMemo(() => new Map(activeItems.map(item => [item.i, item])), [activeItems]);
  const orderedWidgets = useMemo(() => sortLayoutVisualOrder(
    isMobileView ? config.layouts.xs ?? responsiveLayouts.lg : activeItems
  ).map(item => item.i), [isMobileView, config.layouts.xs, responsiveLayouts.lg, activeItems]);

  const commitInteractiveLayout = useCallback((layout: Layout[]) => {
    if (!isEditing || locked) return;
    const items = layout.flatMap(({ i, x, y, w, h }) => isValidWidgetId(i) ? [{ i, x, y, w, h }] : []);
    onUpdateLayout(items, currentBreakpoint);
  }, [currentBreakpoint, isEditing, locked, onUpdateLayout]);

  const renderWidgetItem = (widgetId: WidgetId, mobileIndex?: number) => {
    const entry = WIDGET_REGISTRY[widgetId];
    if (!entry) return null;

    const WidgetComponent = entry.Component;
    const scopeBadge = getWidgetScopeBadge(entry, data.isHistoricalPeriod);
    const isFinancial = entry.needsFinancialSummary;
    const widgetLoading = Boolean(isFinancial && data.liveMode && data.financialStatus === 'loading');
    const widgetError =
      isFinancial && data.liveMode && data.financialStatus === 'error'
        ? data.financialError || 'Consolidado financeiro indisponível no momento.'
        : null;

    const lgItem = activeById.get(widgetId);
    const canGrowW = lgItem ? lgItem.w < Math.min(BREAKPOINT_COLS[currentBreakpoint], entry.bounds.maxW) : false;
    const canShrinkW = lgItem ? lgItem.w > entry.bounds.minW : false;

    return (
      <WidgetShell
        widgetId={widgetId}
        title={entry.name}
        isEditing={isEditing}
        isMobileView={isMobileView}
        locked={locked}
        scopeBadge={scopeBadge}
        loading={widgetLoading}
        error={widgetError}
        onRetry={isFinancial ? data.retryFinancialSummary : undefined}
        onRemove={onRemoveWidget}
        onMove={(id, dir) => onMoveWidget(id, dir, currentBreakpoint)}
        onResize={(id, dw, dh) => onResizeWidget(id, dw, dh, currentBreakpoint)}
        canGrowH={!!lgItem && lgItem.h < entry.bounds.maxH}
        canShrinkH={!!lgItem && lgItem.h > entry.bounds.minH}
        onReorderMobile={onReorderMobile}
        canMoveUp={mobileIndex !== undefined ? mobileIndex > 0 : true}
        canMoveDown={
          mobileIndex !== undefined ? mobileIndex < orderedWidgets.length - 1 : true
        }
        canGrowW={canGrowW}
        canShrinkW={canShrinkW}
      >
        <WidgetComponent data={data} capabilities={capabilities} isEditing={isEditing} />
      </WidgetShell>
    );
  };

  if (config.widgets.length === 0) {
    return (
      <div ref={containerRef} className="card ef-dash-empty-state">
        <div
          className="mx-auto mb-3 w-12 h-12 rounded-2xl flex items-center justify-center"
          style={{ background: 'var(--teal-soft)', color: 'var(--teal-ink)' }}
        >
          <LayoutGrid size={22} />
        </div>
        <h3 className="ef-t18 font-semibold">Seu Dashboard está vazio</h3>
        <p className="ef-t13 mt-1.5 max-w-md mx-auto" style={{ color: 'var(--mute)' }}>
          {isEditing
            ? 'Adicione os indicadores que deseja acompanhar ou aplique um modelo pronto — você também pode salvar o Dashboard vazio se preferir.'
            : 'Você optou por um Dashboard sem widgets ativos. Personalize quando quiser adicionar indicadores ou escolher um modelo pronto.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {isEditing ? (
            <>
              <Btn v="primary" icon={Plus} onClick={onOpenCatalog}>
                Abrir catálogo de widgets
              </Btn>
              <Btn v="ghost" icon={RotateCcw} onClick={onRestoreDefault}>
                Restaurar padrão
              </Btn>
            </>
          ) : (
            <Btn v="primary" icon={Plus} onClick={onEnterEdit}>
              Personalizar Dashboard
            </Btn>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`ef-dash-grid-wrap ${isEditing ? 'is-editing' : ''}`}
      data-testid="dashboard-grid"
    >
      {containerWidth === 0 ? null : isMobileView ? (
        <div className={`ef-dash-mobile-stack${compactMobile ? ' is-compact' : ''}`}>
          {orderedWidgets.map((widgetId, idx) => (
            <div key={widgetId} className={`ef-dash-mobile-item${WIDGET_REGISTRY[widgetId].previewKind === 'kpi' ? ' is-kpi' : ''}`}>
              {renderWidgetItem(widgetId, idx)}
            </div>
          ))}
        </div>
      ) : (
        <GridLayout
          className="ef-rgl-layout"
          width={containerWidth}
          layout={rglLayouts[currentBreakpoint]}
          cols={BREAKPOINT_COLS[currentBreakpoint]}
          rowHeight={ROW_HEIGHT}
          margin={GRID_MARGIN}
          containerPadding={[0, 0]}
          compactType="vertical"
          preventCollision={false}
          isDraggable={isEditing && !locked}
          isResizable={isEditing && !locked}
          isBounded
          useCSSTransforms
          draggableHandle=".ef-widget-drag-handle"
          draggableCancel=".ef-no-drag,button,a,input,select,textarea,table,.recharts-wrapper"
          resizeHandles={['se', 'e', 's']}
          onDragStop={(layout) => commitInteractiveLayout(layout)}
          onResizeStop={(layout) => commitInteractiveLayout(layout)}
        >
          {orderedWidgets.map((widgetId) => (
            <div key={widgetId} className="ef-rgl-item-wrap">
              {renderWidgetItem(widgetId)}
            </div>
          ))}
        </GridLayout>
      )}
    </div>
  );
};
