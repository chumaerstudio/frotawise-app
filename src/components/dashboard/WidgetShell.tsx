'use client';

import React from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUpFromLine,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  GripVertical,
  Maximize2,
  Minimize2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { RowActionsMenu, type RowAction } from '@/components/ui/RowActionsMenu';
import { Btn, cx } from '@/components/ui';
import type { WidgetId } from './types';

interface WidgetShellProps {
  widgetId: WidgetId;
  title: string;
  isEditing: boolean;
  isMobileView: boolean;
  locked: boolean;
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
  canGrowH?: boolean;
  canShrinkH?: boolean;
  canGrowW?: boolean;
  canShrinkW?: boolean;
  children: React.ReactNode;
}

export const WidgetShell: React.FC<WidgetShellProps> = ({
  widgetId,
  title,
  isEditing,
  isMobileView,
  locked,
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
  canGrowH,
  canShrinkH,
  canGrowW = true,
  canShrinkW = true,
  children,
}) => {
  const card = React.useRef<HTMLElement>(null);
  const remove = () => {
    if (locked) return;
    const el = card.current;
    if (el && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const box = el.getBoundingClientRect();
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.inert = true;
      ghost.removeAttribute('data-widget-id');
      ghost.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { position: 'fixed', top: box.top + 'px', left: box.left + 'px',
        width: box.width + 'px', height: box.height + 'px', pointerEvents: 'none', zIndex: '40' });
      el.closest('.ef-shell')?.appendChild(ghost);
      const animation = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.98)' }], { duration: 160, easing: 'ease-out' });
      animation.onfinish = animation.oncancel = () => ghost.remove();
    }
    document.querySelector<HTMLButtonElement>('[data-testid="btn-adicionar-widgets"]')?.focus({ preventScroll: true });
    onRemove?.(widgetId);
  };
  const actions: RowAction[] = [
    { label: 'Mover para cima', icon: ArrowUp, disabled: !canMoveUp, onClick: () => isMobileView ? onReorderMobile?.(widgetId, -1) : onMove?.(widgetId, 'up') },
    { label: 'Mover para baixo', icon: ArrowDown, disabled: !canMoveDown, onClick: () => isMobileView ? onReorderMobile?.(widgetId, 1) : onMove?.(widgetId, 'down') },
  ];
  if (!isMobileView) actions.push(
    { label: 'Mover para a esquerda', icon: ArrowLeft, onClick: () => onMove?.(widgetId, 'left') },
    { label: 'Mover para a direita', icon: ArrowRight, onClick: () => onMove?.(widgetId, 'right') },
    { label: 'Reduzir largura', icon: Minimize2, disabled: !canShrinkW, onClick: () => onResize?.(widgetId, -1, 0) },
    { label: 'Ampliar largura', icon: Maximize2, disabled: !canGrowW, onClick: () => onResize?.(widgetId, 1, 0) },
    { label: 'Reduzir altura', icon: ArrowDownToLine, disabled: !canShrinkH, onClick: () => onResize?.(widgetId, 0, -1) },
    { label: 'Ampliar altura', icon: ArrowUpFromLine, disabled: !canGrowH, onClick: () => onResize?.(widgetId, 0, 1) },
  );
  actions.push({ label: 'Remover widget', icon: Trash2, danger: true, onClick: remove });
  return (
    <article ref={card}
      className={cx(
        'card ef-widget-card',
        isEditing && 'is-editing'
      )}
      data-widget-id={widgetId}
      aria-label={title}
    >
      {isEditing && (
        <div className="ef-widget-editbar">
          {isMobileView ? <span /> : (
            <div className="ef-widget-drag-handle" title={`Arrastar ${title}`}>
              <GripVertical size={17} aria-hidden="true" />
            </div>
          )}
          <RowActionsMenu label={`Ações de layout de ${title}`} actions={actions} disabled={locked} />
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
