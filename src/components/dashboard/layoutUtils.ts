import { compact } from 'react-grid-layout/build/utils';
import { BREAKPOINT_COLS, DEFAULT_DASHBOARD_CONFIG, WIDGET_BOUNDS } from './presets';
import type {
  BreakpointKey,
  DashboardGridItem,
  DashboardLayoutConfig,
  WidgetId,
} from './types';

const ALLOWED_WIDGET_SET = new Set<string>(Object.keys(WIDGET_BOUNDS));

const breakpoints = Object.keys(BREAKPOINT_COLS) as BreakpointKey[];

function compactItems(items: DashboardGridItem[], cols: number): DashboardGridItem[] {
  return compact(items, 'vertical', cols).map(({ i, x, y, w, h }) => ({ i, x, y, w, h }));
}

export function isValidWidgetId(value: string): value is WidgetId {
  return ALLOWED_WIDGET_SET.has(value);
}

export function cloneConfig(config: DashboardLayoutConfig): DashboardLayoutConfig {
  return {
    schemaVersion: 1,
    preset: config.preset,
    widgets: [...config.widgets],
    layouts: Object.fromEntries(
      Object.entries(config.layouts).map(([bp, items]) => [
        bp,
        (items || []).map((item) => ({ ...item })),
      ])
    ),
  };
}

function clampItem(item: DashboardGridItem, cols: number): DashboardGridItem {
  const b = WIDGET_BOUNDS[item.i];
  const minW = Math.min(b.minW, cols);
  const maxW = Math.min(b.maxW, cols);
  const w = Math.max(minW, Math.min(maxW, Math.round(item.w)));
  const h = Math.max(b.minH, Math.min(b.maxH, Math.round(item.h)));
  const x = Math.max(0, Math.min(cols - w, Math.round(item.x)));
  const y = Math.max(0, Math.min(200, Math.round(item.y)));
  return { i: item.i, x, y, w, h };
}

function collides(a: DashboardGridItem, b: DashboardGridItem): boolean {
  if (a.i === b.i) return false;
  if (a.x + a.w <= b.x) return false;
  if (a.x >= b.x + b.w) return false;
  if (a.y + a.h <= b.y) return false;
  if (a.y >= b.y + b.h) return false;
  return true;
}

export function findFirstOpenSlot(
  existing: DashboardGridItem[],
  widgetId: WidgetId,
  cols = 12
): DashboardGridItem {
  const b = WIDGET_BOUNDS[widgetId];
  const w = Math.min(b.defaultW, cols);
  const h = b.defaultH;
  for (let y = 0; y <= 180; y += 1) {
    for (let x = 0; x <= cols - w; x += 1) {
      const candidate: DashboardGridItem = { i: widgetId, x, y, w, h };
      if (!existing.some((item) => collides(candidate, item))) {
        return candidate;
      }
    }
  }
  const maxY = existing.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);
  return { i: widgetId, x: 0, y: Math.min(180, maxY), w, h };
}

/**
 * Ordena itens por leitura natural (linha e depois coluna) para derivação responsiva e mobile.
 */
export function sortLayoutVisualOrder(items: DashboardGridItem[]): DashboardGridItem[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x || a.i.localeCompare(b.i));
}

/**
 * Deriva layouts responsivos determinísticos para md/sm/xs a partir do layout desktop (`lg`),
 * garantindo que visualizar em tablet ou celular nunca destrua a organização desktop salva.
 */
export function deriveResponsiveLayouts(
  config: DashboardLayoutConfig
): Record<BreakpointKey, DashboardGridItem[]> {
  const lgRaw = config.layouts.lg || [];
  const validWidgets = config.widgets.filter(isValidWidgetId);
  const byId = new Map<WidgetId, DashboardGridItem>();
  for (const item of lgRaw) {
    if (validWidgets.includes(item.i)) {
      byId.set(item.i, clampItem(item, 12));
    }
  }
  // Preserve the persisted desktop order independently of the mobile widget order.
  // Mobile reordering changes config.widgets, but must not reorder the lg layout.
  const lg: DashboardGridItem[] = Array.from(byId.values());
  for (const wid of validWidgets) {
    if (!byId.has(wid)) {
      lg.push(findFirstOpenSlot(lg, wid, 12));
    }
  }

  const ordered = sortLayoutVisualOrder(lg);

  const packForCols = (cols: number): DashboardGridItem[] => {
    const placed: DashboardGridItem[] = [];
    for (const src of ordered) {
      const b = WIDGET_BOUNDS[src.i];
      let targetW: number;
      if (cols === 10) {
        targetW = src.w <= 3 ? 5 : src.w <= 6 ? 5 : 10;
      } else if (cols === 6) {
        targetW = src.w <= 4 ? 3 : 6;
      } else {
        targetW = 4;
      }
      targetW = Math.max(Math.min(b.minW, cols), Math.min(Math.min(b.maxW, cols), targetW));
      const targetH = Math.max(b.minH, Math.min(b.maxH, src.h));

      let chosen: DashboardGridItem | null = null;
      for (let y = 0; y <= 180 && !chosen; y += 1) {
        for (let x = 0; x <= cols - targetW; x += 1) {
          const candidate: DashboardGridItem = { i: src.i, x, y, w: targetW, h: targetH };
          if (!placed.some((item) => collides(candidate, item))) {
            chosen = candidate;
            break;
          }
        }
      }
      placed.push(
        chosen || {
          i: src.i,
          x: 0,
          y: Math.min(180, placed.reduce((acc, it) => Math.max(acc, it.y + it.h), 0)),
          w: targetW,
          h: targetH,
        }
      );
    }
    return placed;
  };

  return {
    lg: compactItems(lg, 12),
    md: config.layouts.md ?? packForCols(BREAKPOINT_COLS.md),
    sm: config.layouts.sm ?? packForCols(BREAKPOINT_COLS.sm),
    xs: config.layouts.xs ?? packForCols(BREAKPOINT_COLS.xs),
  };
}

export function sanitizeIncomingConfig(raw: unknown): DashboardLayoutConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return cloneConfig(DEFAULT_DASHBOARD_CONFIG);
  }
  const src = raw as Partial<DashboardLayoutConfig>;
  const widgets = Array.isArray(src.widgets)
    ? Array.from(new Set(src.widgets.filter((id): id is WidgetId => typeof id === 'string' && isValidWidgetId(id))))
    : [];
  const layouts: DashboardLayoutConfig['layouts'] = {};
  for (const bp of breakpoints) {
    const rawItems = src.layouts?.[bp];
    if (bp !== 'lg' && !Array.isArray(rawItems)) continue;
    const cols = BREAKPOINT_COLS[bp];
    const items: DashboardGridItem[] = [];
    for (const item of Array.isArray(rawItems) ? rawItems : []) {
      if (!item || !widgets.includes(item.i) || items.some(other => other.i === item.i)) continue;
      if (![item.x, item.y, item.w, item.h].every(Number.isFinite)) continue;
      items.push(clampItem(item, cols));
    }
    for (const id of widgets) {
      if (!items.some(item => item.i === id)) items.push(findFirstOpenSlot(items, id, cols));
    }
    layouts[bp] = compactItems(items, cols);
  }
  const preset =
    src.preset === 'padrao' ||
    src.preset === 'visao_executiva' ||
    src.preset === 'gestao_operacional' ||
    src.preset === 'pneus_manutencao' ||
    src.preset === 'personalizado'
      ? src.preset
      : 'personalizado';
  return {
    schemaVersion: 1,
    preset,
    widgets,
    layouts,
  };
}

export function normalizeConfigForSave(config: DashboardLayoutConfig): DashboardLayoutConfig {
  return sanitizeIncomingConfig(config);
}

export function addWidgetToConfig(config: DashboardLayoutConfig, widgetId: WidgetId): DashboardLayoutConfig {
  if (config.widgets.includes(widgetId)) return config;
  return sanitizeIncomingConfig({ ...config, preset: 'personalizado', widgets: [...config.widgets, widgetId] });
}

export function removeWidgetFromConfig(config: DashboardLayoutConfig, widgetId: WidgetId): DashboardLayoutConfig {
  return sanitizeIncomingConfig({ ...config, preset: 'personalizado', widgets: config.widgets.filter(id => id !== widgetId) });
}

export function moveWidgetByStep(
  config: DashboardLayoutConfig,
  widgetId: WidgetId,
  direction: 'up' | 'down' | 'left' | 'right',
  bp: BreakpointKey = 'lg'
): DashboardLayoutConfig {
  const cols = BREAKPOINT_COLS[bp];
  const items = deriveResponsiveLayouts(config)[bp].map((item) => ({ ...item }));
  const target = items.find((item) => item.i === widgetId);
  if (!target) return config;

  if (direction === 'left' || direction === 'right') {
    const delta = direction === 'left' ? -1 : 1;
    target.x = Math.max(0, Math.min(cols - target.w, target.x + delta));
  } else {
    const ordered = sortLayoutVisualOrder(items);
    const idx = ordered.findIndex((item) => item.i === widgetId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < ordered.length) {
      const other = ordered[swapIdx];
      const tempX = target.x;
      const tempY = target.y;
      target.x = Math.max(0, Math.min(cols - target.w, other.x));
      target.y = other.y;
      other.x = Math.max(0, Math.min(cols - other.w, tempX));
      other.y = tempY;
    } else if (direction === 'up' && target.y > 0) {
      target.y = Math.max(0, target.y - 1);
    } else if (direction === 'down') {
      target.y = Math.min(180, target.y + 1);
    }
  }

  return {
    schemaVersion: 1,
    preset: 'personalizado',
    widgets: [...config.widgets],
    layouts: { ...config.layouts, [bp]: compactItems([target, ...items.filter(item => item !== target)], cols) },
  };
}

export function resizeWidgetByStep(
  config: DashboardLayoutConfig,
  widgetId: WidgetId,
  deltaW: number,
  deltaH: number,
  bp: BreakpointKey = 'lg'
): DashboardLayoutConfig {
  const cols = BREAKPOINT_COLS[bp];
  const items = deriveResponsiveLayouts(config)[bp].map((item) => ({ ...item }));
  const target = items.find((item) => item.i === widgetId);
  if (!target) return config;
  const b = WIDGET_BOUNDS[widgetId];
  target.w = Math.max(Math.min(cols, b.minW), Math.min(cols, b.maxW, target.w + deltaW));
  target.h = Math.max(b.minH, Math.min(b.maxH, target.h + deltaH));
  if (target.x + target.w > cols) {
    target.x = Math.max(0, cols - target.w);
  }
  return {
    schemaVersion: 1,
    preset: 'personalizado',
    widgets: [...config.widgets],
    layouts: { ...config.layouts, [bp]: compactItems([target, ...items.filter(item => item !== target)], cols) },
  };
}

export function reorderWidgetsMobile(
  config: DashboardLayoutConfig,
  widgetId: WidgetId,
  delta: -1 | 1
): DashboardLayoutConfig {
  const ordered = sortLayoutVisualOrder(config.layouts.xs ?? config.layouts.lg ?? []);
  const index = ordered.findIndex(item => item.i === widgetId);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= ordered.length) return config;
  ordered.splice(next, 0, ordered.splice(index, 1)[0]);
  let y = 0;
  const xs = ordered.map(item => {
    const placed = { ...item, x: 0, y, w: BREAKPOINT_COLS.xs };
    y += item.h;
    return placed;
  });
  return { ...config, preset: 'personalizado', widgets: ordered.map(item => item.i), layouts: { ...config.layouts, xs } };
}

export function configsEqual(a: DashboardLayoutConfig, b: DashboardLayoutConfig): boolean {
  const na = normalizeConfigForSave(a);
  const nb = normalizeConfigForSave(b);
  if (na.preset !== nb.preset) return false;
  if (na.widgets.length !== nb.widgets.length) return false;
  for (let i = 0; i < na.widgets.length; i += 1) {
    if (na.widgets[i] !== nb.widgets[i]) return false;
  }
  return breakpoints.every(bp => {
    const left = na.layouts[bp];
    const right = nb.layouts[bp];
    if (!left || !right) return left === right;
    return JSON.stringify(sortLayoutVisualOrder(left)) === JSON.stringify(sortLayoutVisualOrder(right));
  });
}
