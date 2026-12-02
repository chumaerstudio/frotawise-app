import { describe, expect, it } from 'vitest';
import {
  addWidgetToConfig,
  configsEqual,
  normalizeConfigForSave,
  sortLayoutVisualOrder,
  deriveResponsiveLayouts,
  moveWidgetByStep,
  removeWidgetFromConfig,
  reorderWidgetsMobile,
  resizeWidgetByStep,
  sanitizeIncomingConfig,
} from '@/components/dashboard/layoutUtils';
import {
  DASHBOARD_PRESETS,
  DEFAULT_DASHBOARD_CONFIG,
  WIDGET_BOUNDS,
} from '@/components/dashboard/presets';
import type { DashboardLayoutConfig, WidgetId } from '@/components/dashboard/types';

describe('dashboard layout utilities', () => {
  it('sanitizes unknown widgets, removes duplicates, and clamps coordinates', () => {
    const dirty = {
      schemaVersion: 1,
      preset: 'unknown_preset',
      widgets: ['fleet_operating', 'fleet_operating', 'unknown_hack', 'running_trips'],
      layouts: {
        lg: [
          { i: 'fleet_operating', x: 99, y: -5, w: 50, h: 1 },
          { i: 'unknown_hack', x: 0, y: 0, w: 3, h: 2 },
        ],
      },
    };
    const clean = sanitizeIncomingConfig(dirty);
    expect(clean.preset).toBe('personalizado');
    expect(clean.widgets).toEqual(['fleet_operating', 'running_trips']);
    const lg = clean.layouts.lg || [];
    expect(lg).toHaveLength(2);
    const fleet = lg.find((item) => item.i === 'fleet_operating')!;
    expect(fleet.w).toBe(WIDGET_BOUNDS.fleet_operating.maxW);
    expect(fleet.h).toBe(WIDGET_BOUNDS.fleet_operating.minH);
    expect(fleet.x + fleet.w).toBeLessThanOrEqual(12);
    expect(fleet.y).toBe(0);
  });

  it('preserves intentionally empty dashboard configurations', () => {
    const empty: DashboardLayoutConfig = {
      schemaVersion: 1,
      preset: 'personalizado',
      widgets: [],
      layouts: { lg: [] },
    };
    const clean = sanitizeIncomingConfig(empty);
    expect(clean.widgets).toEqual([]);
    expect(clean.layouts.lg).toEqual([]);
  });

  it('adds widgets without duplicates and finds non-overlapping slots', () => {
    const start = DASHBOARD_PRESETS.padrao.config;
    const withTrips = addWidgetToConfig(start, 'running_trips');
    expect(withTrips.widgets).toContain('running_trips');
    expect(withTrips.preset).toBe('personalizado');

    // Duplicate add is a no-op
    const dup = addWidgetToConfig(withTrips, 'running_trips');
    expect(dup.widgets.filter((id) => id === 'running_trips')).toHaveLength(1);

    // Removing drops widget cleanly
    const removed = removeWidgetFromConfig(withTrips, 'running_trips');
    expect(removed.widgets).not.toContain('running_trips');
    expect(removed.layouts.lg?.some((it) => it.i === 'running_trips')).toBe(false);
  });

  it('derives deterministic responsive breakpoints without mutating desktop lg', () => {
    const original = DASHBOARD_PRESETS.visao_executiva.config;
    const snapshot = JSON.stringify(original);
    const derived = deriveResponsiveLayouts(original);

    expect(JSON.stringify(original)).toBe(snapshot);
    expect(derived.lg).toHaveLength(original.widgets.length);
    expect(derived.md.every((item) => item.x + item.w <= 10)).toBe(true);
    expect(derived.sm.every((item) => item.x + item.w <= 6)).toBe(true);
    expect(derived.xs.every((item) => item.x + item.w <= 4)).toBe(true);
  });

  it('supports keyboard move, resize clamping, and mobile reorder', () => {
    let cfg = DEFAULT_DASHBOARD_CONFIG;
    const target: WidgetId = 'fleet_operating';

    cfg = resizeWidgetByStep(cfg, target, 10, 10);
    const grown = cfg.layouts.lg!.find((i) => i.i === target)!;
    expect(grown.w).toBe(WIDGET_BOUNDS.fleet_operating.maxW);
    expect(grown.h).toBe(WIDGET_BOUNDS.fleet_operating.maxH);

    cfg = moveWidgetByStep(cfg, target, 'right');
    const movedRight = cfg.layouts.lg!.find((i) => i.i === target)!;
    expect(movedRight.x).toBe(1);

    const reordered = reorderWidgetsMobile(DEFAULT_DASHBOARD_CONFIG, 'operational_pending', -1);
    expect(reordered.widgets[0]).toBe('operational_pending');
    expect(configsEqual(reordered, DEFAULT_DASHBOARD_CONFIG)).toBe(false);
  });
  it('saves the mobile order independently and restores each edited breakpoint', () => {
    const initial = DASHBOARD_PRESETS.visao_executiva.config;
    let config = reorderWidgetsMobile(initial, 'overdue_payments', -1);
    config = resizeWidgetByStep(config, 'monthly_operating_cost', -1, 1, 'md');
    config = moveWidgetByStep(config, 'fleet_operating', 'down', 'sm');
    config = normalizeConfigForSave(config);
    expect(config.layouts.lg).toEqual(initial.layouts.lg);
    expect(sortLayoutVisualOrder(config.layouts.xs!)[0].i).toBe('overdue_payments');
    expect(deriveResponsiveLayouts(JSON.parse(JSON.stringify(config)))).toEqual(config.layouts);
    const changed = addWidgetToConfig(removeWidgetFromConfig(config, 'fleet_operating'), 'running_trips');
    for (const [bp, items] of Object.entries(changed.layouts)) {
      const cols = { lg: 12, md: 10, sm: 6, xs: 4 }[bp]!;
      expect(items.map(item => item.i).sort()).toEqual([...changed.widgets].sort());
      for (const item of items) {
        expect(item.x + item.w).toBeLessThanOrEqual(cols);
        expect(items.some(other => other.i !== item.i && item.x < other.x + other.w && other.x < item.x + item.w
          && item.y < other.y + other.h && other.y < item.y + item.h)).toBe(false);
      }
    }
  });

});
