'use client';

import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { formatNumber } from '@/services/api';
import { AppSelect } from './Select';

export interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  isLoading?: boolean;
  itemLabel?: string;
  itemLabelPlural?: string;
  compact?: boolean;
}

function buildPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function Pagination({
  page,
  pageSize,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [25, 50, 100],
  isLoading = false,
  itemLabel = 'registros',
  itemLabelPlural,
  compact = false,
}: PaginationProps) {
  const safeTotal = Math.max(0, totalItems);
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.max(1, Math.min(page, safeTotalPages));
  const start = safeTotal === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, safeTotal);

  const pages = useMemo(() => buildPageNumbers(safePage, safeTotalPages), [safePage, safeTotalPages]);
  const sizeOptions = useMemo(
    () => pageSizeOptions.map((n) => ({ value: String(n), label: `${n} / página` })),
    [pageSizeOptions]
  );

  if (safeTotal === 0) return null;
  if (safeTotal <= Math.min(...pageSizeOptions) && !onPageSizeChange && safeTotalPages <= 1) {
    return null;
  }

  return (
    <nav
      className={`ef-pagination-bar ${compact ? 'is-compact' : ''}`}
      aria-label="Paginação da tabela"
    >
      <div className="ef-pagination-info">
        <span className="mono">
          Exibindo <b>{formatNumber(start)}</b>–<b>{formatNumber(end)}</b> de{' '}
          <b>{formatNumber(safeTotal)}</b> {safeTotal === 1 ? itemLabel : itemLabelPlural || itemLabel}
        </span>
        {isLoading && (
          <span className="ef-pagination-loading" role="status" aria-live="polite">
            <LoaderCircle size={13} className="ef-spin" aria-hidden="true" />
            Atualizando…
          </span>
        )}
      </div>

      <div className="ef-pagination-controls">
        {onPageSizeChange && !compact && (
          <div className="ef-pagination-size">
            <AppSelect
              value={String(pageSize)}
              onChange={(val) => onPageSizeChange(Number(val))}
              options={sizeOptions}
              variant="compact"
              ariaLabel="Quantidade de registros por página"
              menuMinWidth={128}
            />
          </div>
        )}

        <span className="ef-pagination-page-label mono">
          Página {safePage} de {safeTotalPages}
        </span>

        <div className="ef-pagination-buttons">
          <button
            type="button"
            className="ef-page-btn"
            disabled={safePage <= 1 || isLoading}
            aria-label="Página anterior"
            onClick={() => onPageChange(safePage - 1)}
          >
            <ChevronLeft size={15} aria-hidden="true" />
            <span className="ef-page-btn-txt">Anterior</span>
          </button>

          {!compact && (
            <div className="ef-page-numbers">
              {pages.map((entry, idx) =>
                entry === 'ellipsis' ? (
                  <span key={`e-${idx}`} className="ef-page-ellipsis" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    className={`ef-page-num mono ${entry === safePage ? 'is-active' : ''}`}
                    aria-label={`Ir para página ${entry}`}
                    aria-current={entry === safePage ? 'page' : undefined}
                    disabled={isLoading}
                    onClick={() => onPageChange(entry)}
                  >
                    {entry}
                  </button>
                )
              )}
            </div>
          )}

          <button
            type="button"
            className="ef-page-btn"
            disabled={safePage >= safeTotalPages || isLoading}
            aria-label="Próxima página"
            onClick={() => onPageChange(safePage + 1)}
          >
            <span className="ef-page-btn-txt">Próxima</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );
}
