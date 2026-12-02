'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Responsive, type Layout } from 'react-grid-layout';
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
  onUpdateLgLayout: (nextLg: DashboardGridItem[]) => void;
  onRemoveWidget: (id: WidgetId) => void;
  onMoveWidget: (id: WidgetId, dir: 'up' | 'down' | 'left' | 'right') => void;
  onResizeWidget: (id: WidgetId, dw: number, dh: number) => void;
  onReorderMobile: (id: WidgetId, delta: -1 | 1) => void;
  onOpenCatalog: () => void;
  onRestoreDefault: () => void;
  onEnterEdit: () => void;
}

const ROW_HEIGHT = 74;
const GRID_MARGIN: [number, number] = [16, 16];
const MOBILE_BREAKPOINT_PX = 640;

export const DashboardGrid: React.FC<DashboardGridProps> = ({
  config,
  data,
  capabilities,
  isEditing,
  onUpdateLgLayout,
  onRemoveWidget,
  onMoveWidget,
  onResizeWidget,
  onReorderMobile,
  onOpenCatalog,
  onRestoreDefault,
  onEnterEdit,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(1160);
  const [measured, setMeasured] = useState<boolean>(false);
  const [currentBreakpoint, setCurrentBreakpoint] = useState<BreakpointKey>('lg');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) {
        setContainerWidth(next);
        setMeasured(true);
      }
    };

    measure();
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const next = Math.round(entry.contentRect.width);
        if (next > 0) {
          setContainerWidth(next);
          setMeasured(true);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isMobileView = measured && containerWidth < MOBILE_BREAKPOINT_PX;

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

  const lgById = useMemo(() => {
    const map = new Map<WidgetId, DashboardGridItem>();
    for (const item of responsiveLayouts.lg) {
      map.set(item.i, item);
    }
    return map;
  }, [responsiveLayouts.lg]);

  const orderedWidgets = useMemo(
    () => sortLayoutVisualOrder(responsiveLayouts.lg).map((item) => item.i),
    [responsiveLayouts.lg]
  );

  // Converte a mudança interativa de arrasto/redimensionamento de volta para a grade de 12 colunas (`lg`),
  // preservando a fidelidade no desktop sem nunca sobrescrever ao apenas redimensionar a janela.
  const commitInteractiveLayout = useCallback(
    (layout: Layout[]) => {
      if (!isEditing) return;
      const activeCols = BREAKPOINT_COLS[currentBreakpoint] || 12;
      const nextLg: DashboardGridItem[] = [];

      for (const item of layout) {
        if (!isValidWidgetId(item.i)) continue;
        const b = WIDGET_BOUNDS[item.i];
        if (activeCols === 12) {
          nextLg.push({
            i: item.i,
            x: Math.max(0, Math.min(12 - item.w, Math.round(item.x))),
            y: Math.max(0, Math.round(item.y)),
            w: Math.max(b.minW, Math.min(b.maxW, Math.round(item.w))),
            h: Math.max(b.minH, Math.min(b.maxH, Math.round(item.h))),
          });
        } else {
          const scale = 12 / activeCols;
          const scaledW = Math.max(b.minW, Math.min(b.maxW, Math.round(item.w * scale)));
          const scaledX = Math.max(0, Math.min(12 - scaledW, Math.round(item.x * scale)));
          nextLg.push({
            i: item.i,
            x: scaledX,
            y: Math.max(0, Math.round(item.y)),
            w: scaledW,
            h: Math.max(b.minH, Math.min(b.maxH, Math.round(item.h))),
          });
        }
      }

      if (nextLg.length > 0) {
        onUpdateLgLayout(nextLg);
      }
    },
    [isEditing, currentBreakpoint, onUpdateLgLayout]
  );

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

    const lgItem = lgById.get(widgetId);
    const canGrowW = lgItem ? lgItem.w < entry.bounds.maxW : false;
    const canShrinkW = lgItem ? lgItem.w > entry.bounds.minW : false;

    return (
      <WidgetShell
        widgetId={widgetId}
        title={entry.name}
        isEditing={isEditing}
        isMobileView={isMobileView}
        scopeBadge={scopeBadge}
        loading={widgetLoading}
        error={widgetError}
        onRetry={isFinancial ? data.retryFinancialSummary : undefined}
        onRemove={onRemoveWidget}
        onMove={onMoveWidget}
        onResize={onResizeWidget}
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
      {isMobileView ? (
        <div className="ef-dash-mobile-stack">
          {orderedWidgets.map((widgetId, idx) => (
            <div key={widgetId} className="ef-dash-mobile-item">
              {renderWidgetItem(widgetId, idx)}
            </div>
          ))}
        </div>
      ) : (
        <Responsive
          className="ef-rgl-layout"
          width={containerWidth}
          layouts={rglLayouts}
          breakpoints={BREAKPOINT_WIDTHS}
          cols={BREAKPOINT_COLS}
          rowHeight={ROW_HEIGHT}
          margin={GRID_MARGIN}
          containerPadding={[0, 0]}
          compactType="vertical"
          preventCollision={false}
          isDraggable={isEditing}
          isResizable={isEditing}
          isBounded
          useCSSTransforms
          draggableHandle=".ef-widget-drag-handle"
          draggableCancel=".ef-no-drag,button,a,input,select,textarea,table,.recharts-wrapper"
          resizeHandles={['se', 'e', 's']}
          onBreakpointChange={(bp) => {
            if (bp === 'lg' || bp === 'md' || bp === 'sm' || bp === 'xs') {
              setCurrentBreakpoint(bp);
            }
          }}
          onDragStop={(layout) => commitInteractiveLayout(layout)}
          onResizeStop={(layout) => commitInteractiveLayout(layout)}
        >
          {orderedWidgets.map((widgetId) => (
            <div key={widgetId} className="ef-rgl-item-wrap">
              {renderWidgetItem(widgetId)}
            </div>
          ))}
        </Responsive>
      )}
    </div>
  );
};
