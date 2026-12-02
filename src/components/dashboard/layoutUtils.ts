import { BREAKPOINT_COLS, DEFAULT_DASHBOARD_CONFIG, WIDGET_BOUNDS } from './presets';
import type {
  BreakpointKey,
  DashboardGridItem,
  DashboardLayoutConfig,
  WidgetId,
} from './types';

const ALLOWED_WIDGET_SET = new Set<string>(Object.keys(WIDGET_BOUNDS));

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
  const lg: DashboardGridItem[] = [];
  for (const wid of validWidgets) {
    const existing = byId.get(wid);
    if (existing) {
      lg.push(existing);
    } else {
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
    lg,
    md: packForCols(BREAKPOINT_COLS.md),
    sm: packForCols(BREAKPOINT_COLS.sm),
    xs: packForCols(BREAKPOINT_COLS.xs),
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
  const rawLg = Array.isArray(src.layouts?.lg) ? src.layouts.lg : [];
  const lg: DashboardGridItem[] = [];
  const seen = new Set<WidgetId>();
  for (const item of rawLg) {
    if (!item || typeof item !== 'object') continue;
    if (!isValidWidgetId(item.i) || !widgets.includes(item.i) || seen.has(item.i)) continue;
    seen.add(item.i);
    lg.push(clampItem(item, 12));
  }
  for (const wid of widgets) {
    if (!seen.has(wid)) {
      lg.push(findFirstOpenSlot(lg, wid, 12));
    }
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
    layouts: { lg },
  };
}

export function normalizeConfigForSave(config: DashboardLayoutConfig): DashboardLayoutConfig {
  const clean = sanitizeIncomingConfig(config);
  return {
    schemaVersion: 1,
    preset: clean.preset,
    widgets: clean.widgets,
    layouts: {
      lg: (clean.layouts.lg || []).map((item) => clampItem(item, 12)),
    },
  };
}

export function addWidgetToConfig(
  config: DashboardLayoutConfig,
  widgetId: WidgetId
): DashboardLayoutConfig {
  if (config.widgets.includes(widgetId)) return config;
  const lg = (config.layouts.lg || []).map((item) => ({ ...item }));
  const nextSlot = findFirstOpenSlot(lg, widgetId, 12);
  return {
    schemaVersion: 1,
    preset: 'personalizado',
    widgets: [...config.widgets, widgetId],
    layouts: { lg: [...lg, nextSlot] },
  };
}

export function removeWidgetFromConfig(
  config: DashboardLayoutConfig,
  widgetId: WidgetId
): DashboardLayoutConfig {
  return {
    schemaVersion: 1,
    preset: 'personalizado',
    widgets: config.widgets.filter((id) => id !== widgetId),
    layouts: {
      lg: (config.layouts.lg || []).filter((item) => item.i !== widgetId).map((i) => ({ ...i })),
    },
  };
}

export function moveWidgetByStep(
  config: DashboardLayoutConfig,
  widgetId: WidgetId,
  direction: 'up' | 'down' | 'left' | 'right'
): DashboardLayoutConfig {
  const lg = (config.layouts.lg || []).map((item) => ({ ...item }));
  const target = lg.find((item) => item.i === widgetId);
  if (!target) return config;

  if (direction === 'left' || direction === 'right') {
    const delta = direction === 'left' ? -1 : 1;
    target.x = Math.max(0, Math.min(12 - target.w, target.x + delta));
  } else {
    const ordered = sortLayoutVisualOrder(lg);
    const idx = ordered.findIndex((item) => item.i === widgetId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < ordered.length) {
      const other = ordered[swapIdx];
      const tempX = target.x;
      const tempY = target.y;
      target.x = Math.max(0, Math.min(12 - target.w, other.x));
      target.y = other.y;
      other.x = Math.max(0, Math.min(12 - other.w, tempX));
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
    layouts: { lg: lg.map((item) => clampItem(item, 12)) },
  };
}

export function resizeWidgetByStep(
  config: DashboardLayoutConfig,
  widgetId: WidgetId,
  deltaW: number,
  deltaH: number
): DashboardLayoutConfig {
  const lg = (config.layouts.lg || []).map((item) => ({ ...item }));
  const target = lg.find((item) => item.i === widgetId);
  if (!target) return config;
  const b = WIDGET_BOUNDS[widgetId];
  target.w = Math.max(b.minW, Math.min(b.maxW, target.w + deltaW));
  target.h = Math.max(b.minH, Math.min(b.maxH, target.h + deltaH));
  if (target.x + target.w > 12) {
    target.x = Math.max(0, 12 - target.w);
  }
  return {
    schemaVersion: 1,
    preset: 'personalizado',
    widgets: [...config.widgets],
    layouts: { lg: lg.map((item) => clampItem(item, 12)) },
  };
}

export function reorderWidgetsMobile(
  config: DashboardLayoutConfig,
  widgetId: WidgetId,
  delta: -1 | 1
): DashboardLayoutConfig {
  const ordered = sortLayoutVisualOrder(config.layouts.lg || []);
  const idx = ordered.findIndex((item) => item.i === widgetId);
  const nextIdx = idx + delta;
  if (idx < 0 || nextIdx < 0 || nextIdx >= ordered.length) return config;
  const swapped = [...ordered];
  const [moved] = swapped.splice(idx, 1);
  swapped.splice(nextIdx, 0, moved);
  // Preserva larguras/alturas desktop enquanto reordena verticalmente de forma determinística.
  let cursorY = 0;
  const nextLg = swapped.map((item) => {
    const placed: DashboardGridItem = { ...item, x: 0, y: cursorY };
    cursorY += item.h;
    return clampItem(placed, 12);
  });
  return {
    schemaVersion: 1,
    preset: 'personalizado',
    widgets: swapped.map((item) => item.i),
    layouts: { lg: nextLg },
  };
}

export function configsEqual(a: DashboardLayoutConfig, b: DashboardLayoutConfig): boolean {
  const na = normalizeConfigForSave(a);
  const nb = normalizeConfigForSave(b);
  if (na.preset !== nb.preset) return false;
  if (na.widgets.length !== nb.widgets.length) return false;
  for (let i = 0; i < na.widgets.length; i += 1) {
    if (na.widgets[i] !== nb.widgets[i]) return false;
  }
  const la = sortLayoutVisualOrder(na.layouts.lg || []);
  const lb = sortLayoutVisualOrder(nb.layouts.lg || []);
  if (la.length !== lb.length) return false;
  for (let i = 0; i < la.length; i += 1) {
    const ia = la[i];
    const ib = lb[i];
    if (ia.i !== ib.i || ia.x !== ib.x || ia.y !== ib.y || ia.w !== ib.w || ia.h !== ib.h) {
      return false;
    }
  }
  return true;
}
