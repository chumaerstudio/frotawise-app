'use client';

import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import { Btn, Drawer } from '@/components/ui';
import {
  ALL_WIDGET_ENTRIES,
  WIDGET_CATEGORIES,
  type WidgetPreviewKind,
  type WidgetRegistryEntry,
} from './registry';
import type { WidgetCategory, WidgetId } from './types';

interface WidgetCatalogDrawerProps {
  open: boolean;
  activeWidgets: WidgetId[];
  onAdd: (id: WidgetId) => void;
  onClose: () => void;
}

const MiniPreview: React.FC<{ kind: WidgetPreviewKind }> = ({ kind }) => {
  if (kind === 'kpi') {
    return (
      <div className="ef-wprev ef-wprev-kpi" aria-hidden="true">
        <span className="ef-wprev-line w-1/2" />
        <span className="ef-wprev-big" />
        <span className="ef-wprev-line w-3/4" />
      </div>
    );
  }
  if (kind === 'donut') {
    return (
      <div className="ef-wprev ef-wprev-donut" aria-hidden="true">
        <span className="ef-wprev-ring" />
      </div>
    );
  }
  if (kind === 'bar') {
    return (
      <div className="ef-wprev ef-wprev-bar" aria-hidden="true">
        <span style={{ height: '48%' }} />
        <span style={{ height: '82%' }} />
        <span style={{ height: '64%' }} />
        <span style={{ height: '92%' }} />
        <span style={{ height: '42%' }} />
      </div>
    );
  }
  if (kind === 'bars-horizontal') {
    return (
      <div className="ef-wprev ef-wprev-hbar" aria-hidden="true">
        <span style={{ width: '84%' }} />
        <span style={{ width: '62%' }} />
        <span style={{ width: '44%' }} />
      </div>
    );
  }
  if (kind === 'table') {
    return (
      <div className="ef-wprev ef-wprev-table" aria-hidden="true">
        <span className="ef-wprev-th" />
        <span className="ef-wprev-tr" />
        <span className="ef-wprev-tr" />
      </div>
    );
  }
  return (
    <div className="ef-wprev ef-wprev-list" aria-hidden="true">
      <span className="ef-wprev-row" />
      <span className="ef-wprev-row" />
      <span className="ef-wprev-row" />
    </div>
  );
};

export const WidgetCatalogDrawer: React.FC<WidgetCatalogDrawerProps> = ({
  open,
  activeWidgets,
  onAdd,
  onClose,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | WidgetCategory>('Todos');
  const [search, setSearch] = useState('');
  const [recentlyAdded, setRecentlyAdded] = useState<WidgetId | null>(null);

  const activeSet = useMemo(() => new Set<WidgetId>(activeWidgets), [activeWidgets]);

  const filteredEntries = useMemo<WidgetRegistryEntry[]>(() => {
    const q = search.trim().toLowerCase();
    return ALL_WIDGET_ENTRIES.filter((entry) => {
      if (selectedCategory !== 'Todos' && entry.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, search]);

  if (!open) return null;

  const handleAdd = (id: WidgetId) => {
    if (activeSet.has(id)) return;
    onAdd(id);
    setRecentlyAdded(id);
    window.setTimeout(() => {
      setRecentlyAdded((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  return (
    <Drawer onClose={onClose}>
      <div className="ef-catalog-drawer">
        <div className="ef-catalog-head">
          <div>
            <span className="ef-overline">CATÁLOGO DE WIDGETS</span>
            <h3 className="ef-t17 font-semibold">Adicionar ao Dashboard</h3>
            <p className="ef-t12 mt-1" style={{ color: 'var(--mute)' }}>
              {activeWidgets.length} de {ALL_WIDGET_ENTRIES.length} widgets ativos no rascunho.
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar catálogo" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="ef-catalog-controls">
          <label className="ef-list-search w-full">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar widget por nome ou tema…"
              aria-label="Buscar widget"
            />
          </label>
          <div className="ef-catalog-cats" role="tablist" aria-label="Categorias de widgets">
            {(['Todos', ...WIDGET_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                className={`ef-catalog-cat ${selectedCategory === cat ? 'is-on' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="ef-catalog-list">
          {filteredEntries.length === 0 ? (
            <div className="ef-search-empty">
              Nenhum widget encontrado para o termo pesquisado.
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const isAdded = activeSet.has(entry.id);
              const justAdded = recentlyAdded === entry.id;
              return (
                <div
                  key={entry.id}
                  className={`ef-catalog-item ${isAdded ? 'is-added' : ''}`}
                >
                  <MiniPreview kind={entry.previewKind} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <b className="ef-t13_5 truncate">{entry.name}</b>
                      <span className="ef-catalog-size">{entry.sizeLabel}</span>
                    </div>
                    <p className="ef-t12 mt-1" style={{ color: 'var(--mute)', lineHeight: 1.45 }}>
                      {entry.description}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="ef-catalog-cat-tag">{entry.category}</span>
                      {isAdded ? (
                        <span className="ef-catalog-added-badge">
                          <Check size={13} aria-hidden="true" />
                          {justAdded ? 'Adicionado ao rascunho' : 'Já no Dashboard'}
                        </span>
                      ) : (
                        <Btn
                          sm
                          v="primary"
                          icon={Plus}
                          onClick={() => handleAdd(entry.id)}
                        >
                          Adicionar
                        </Btn>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Drawer>
  );
};
