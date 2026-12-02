'use client';

import React from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  GripVertical,
  Maximize2,
  Minimize2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Btn, cx } from '@/components/ui';
import type { WidgetId } from './types';

interface WidgetShellProps {
  widgetId: WidgetId;
  title: string;
  isEditing: boolean;
  isMobileView: boolean;
  scopeBadge?: string | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onRemove?: (id: WidgetId) => void;
  onMove?: (id: WidgetId, dir: 'up' | 'down' | 'left' | 'right') => void;
  onResize?: (id: WidgetId, dw: number, dh: number) => void;
  onReorderMobile?: (id: WidgetId, delta: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  canGrowW?: boolean;
  canShrinkW?: boolean;
  children: React.ReactNode;
}

export const WidgetShell: React.FC<WidgetShellProps> = ({
  widgetId,
  title,
  isEditing,
  isMobileView,
  scopeBadge,
  loading,
  error,
  onRetry,
  onRemove,
  onMove,
  onResize,
  onReorderMobile,
  canMoveUp = true,
  canMoveDown = true,
  canGrowW = true,
  canShrinkW = true,
  children,
}) => {
  return (
    <article
      className={cx(
        'card ef-widget-card',
        isEditing && 'is-editing'
      )}
      data-widget-id={widgetId}
      aria-label={title}
    >
      {isEditing && (
        <div className="ef-widget-editbar">
          <div
            className="ef-widget-drag-handle"
            title="Arraste para reposicionar este widget"
            aria-label={`Mover ${title}`}
          >
            <GripVertical size={15} aria-hidden="true" />
            <span className="ef-widget-edit-title">{title}</span>
          </div>
          <div className="ef-widget-edit-actions ef-no-drag" role="group" aria-label={`Controles de layout para ${title}`}>
            {isMobileView ? (
              <>
                <button
                  type="button"
                  className="ef-wctrl"
                  disabled={!canMoveUp}
                  title="Mover para cima"
                  aria-label={`Mover ${title} para cima`}
                  onClick={() => onReorderMobile?.(widgetId, -1)}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="ef-wctrl"
                  disabled={!canMoveDown}
                  title="Mover para baixo"
                  aria-label={`Mover ${title} para baixo`}
                  onClick={() => onReorderMobile?.(widgetId, 1)}
                >
                  <ArrowDown size={13} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="ef-wctrl"
                  title="Mover para a esquerda (teclado)"
                  aria-label={`Mover ${title} para a esquerda`}
                  onClick={() => onMove?.(widgetId, 'left')}
                >
                  <ArrowLeft size={13} />
                </button>
                <button
                  type="button"
                  className="ef-wctrl"
                  title="Mover para a direita (teclado)"
                  aria-label={`Mover ${title} para a direita`}
                  onClick={() => onMove?.(widgetId, 'right')}
                >
                  <ArrowRight size={13} />
                </button>
                <button
                  type="button"
                  className="ef-wctrl"
                  title="Mover para cima (teclado)"
                  aria-label={`Mover ${title} para cima`}
                  onClick={() => onMove?.(widgetId, 'up')}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="ef-wctrl"
                  title="Mover para baixo (teclado)"
                  aria-label={`Mover ${title} para baixo`}
                  onClick={() => onMove?.(widgetId, 'down')}
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  className="ef-wctrl"
                  disabled={!canShrinkW}
                  title="Reduzir largura"
                  aria-label={`Reduzir largura de ${title}`}
                  onClick={() => onResize?.(widgetId, -1, 0)}
                >
                  <Minimize2 size={13} />
                </button>
                <button
                  type="button"
                  className="ef-wctrl"
                  disabled={!canGrowW}
                  title="Ampliar largura"
                  aria-label={`Ampliar largura de ${title}`}
                  onClick={() => onResize?.(widgetId, 1, 0)}
                >
                  <Maximize2 size={13} />
                </button>
              </>
            )}
            <button
              type="button"
              className="ef-wctrl ef-wctrl-remove"
              title="Remover widget do Dashboard"
              aria-label={`Remover ${title} do Dashboard`}
              onClick={() => onRemove?.(widgetId)}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      )}

      {scopeBadge && !isEditing && (
        <span className="ef-widget-scope-pill" title={scopeBadge}>
          {scopeBadge}
        </span>
      )}

      <div className="ef-widget-body ef-no-drag">
        {loading ? (
          <div className="ef-widget-state p-5 space-y-3" role="status" aria-busy="true">
            <div className="ef-skeleton h-4 w-2/5" />
            <div className="ef-skeleton h-8 w-3/5" />
            <div className="ef-skeleton h-20 w-full" />
          </div>
        ) : error ? (
          <div className="ef-widget-state p-5 flex flex-col items-center justify-center text-center gap-3" role="alert">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--red-soft)', color: 'var(--red-ink)' }}
            >
              <AlertCircle size={19} />
            </div>
            <div>
              <b className="ef-t14 block">{title} indisponível</b>
              <p className="ef-t12_5 mt-1" style={{ color: 'var(--mute)' }}>
                {error}
              </p>
            </div>
            {onRetry && (
              <Btn sm icon={RefreshCw} onClick={onRetry}>
                Tentar novamente
              </Btn>
            )}
          </div>
        ) : (
          children
        )}
      </div>
    </article>
  );
};
