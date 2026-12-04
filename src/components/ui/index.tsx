'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { usePresence } from './usePresence';
import { useDialog } from './useDialog';
import { createPortal } from 'react-dom';
import { AlertCircle, X, Search, LoaderCircle, LucideIcon } from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { formatNumber } from '@/services/api';
import { getTireRecapStyle } from '@/services/pneusService';
import { Pneu } from '@/types/frotawise';
export { AppSelect, type AppSelectProps, type SelectOption } from './Select';
export { Pagination, type PaginationProps } from './Pagination';

export const cx = (...a: (string | boolean | undefined | null)[]) => a.filter(Boolean).join(' ');

interface BtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  v?: 'primary' | 'dark' | 'danger' | 'ghost' | 'soft';
  sm?: boolean;
  icon?: LucideIcon;
  loading?: boolean;
  loadingLabel?: string;
}

export const Btn: React.FC<BtnProps> = ({
  v = 'ghost',
  sm,
  icon: Icon,
  loading = false,
  loadingLabel,
  children,
  className,
  onClick,
  disabled,
  ...p
}) => {
  const [autoLoading, setAutoLoading] = useState(false);
  const pending = useRef(false);
  const isLoading = loading || autoLoading;
  const handleClick: React.MouseEventHandler<HTMLButtonElement> = (event) => {
    if (pending.current || loading) return;
    const result = onClick?.(event) as unknown;
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      pending.current = true;
      setAutoLoading(true);
      Promise.resolve(result).then(
        () => { pending.current = false; setAutoLoading(false); },
        () => { pending.current = false; setAutoLoading(false); }
      );
    }
  };
  return (
    <button className={cx('btn', `btn-${v}`, sm && 'btn-sm', className)} {...p}
      onClick={handleClick} disabled={disabled || isLoading} aria-busy={isLoading}>
      {isLoading ? <LoaderCircle className="ef-spin shrink-0" size={sm ? 14 : 16} aria-hidden="true" /> : Icon && <Icon size={sm ? 14 : 16} />}
      {isLoading ? (loadingLabel || (p.type === 'submit' ? 'Salvando…' : 'Processando…')) : children}
    </button>
  );
};

export const Chip: React.FC<{
  tone?: 'teal' | 'amber' | 'red' | 'blue' | 'gray';
  children: React.ReactNode;
}> = ({ tone = 'gray', children }) => <span className={cx('chip', `c-${tone}`)}>{children}</span>;

export const Plate: React.FC<{ v?: { placa: string; uf?: string }; code?: string; uf?: string }> = ({
  v,
  code,
  uf,
}) => {
  const placa = v?.placa ?? code ?? '';
  const state = v?.uf ?? uf ?? 'BR';
  return (
    <span className="plate" title={`${placa}${state ? ` / ${state}` : ''}`}>
      <span className="plate-code">{placa}</span>
      <i>{state || 'BR'}</i>
    </span>
  );
};

const FORM_CONTROL_TAGS = new Set(['input', 'select', 'textarea']);

export const Field: React.FC<{
  label: string;
  error?: string | null;
  help?: React.ReactNode;
  children: React.ReactNode;
}> = ({ label, error, help, children }) => {
  const errorId = useId();
  const helpId = useId();
  const hasError = Boolean(error);
  const describedByIds = [help ? helpId : null, hasError ? errorId : null]
    .filter(Boolean)
    .join(' ');

  const enhancedChildren = React.Children.map(children, (child) => {
    if (!React.isValidElement(child)) return child;
    const isFormControl = typeof child.type === 'string' && FORM_CONTROL_TAGS.has(child.type);
    if (!isFormControl) return child;
    const prevProps = child.props as Record<string, unknown>;
    const existingDescribedBy =
      typeof prevProps['aria-describedby'] === 'string' ? prevProps['aria-describedby'] : '';
    const mergedDescribedBy = [existingDescribedBy, describedByIds].filter(Boolean).join(' ') || undefined;
    const existingClass = typeof prevProps.className === 'string' ? prevProps.className : '';
    return React.cloneElement(child as React.ReactElement<Record<string, unknown>>, {
      'aria-invalid': hasError ? true : prevProps['aria-invalid'],
      'aria-describedby': mergedDescribedBy,
      className: cx(existingClass, hasError && 'inp-invalid'),
    });
  });

  return (
    <label className="block">
      <span className="lbl">{label}</span>
      {enhancedChildren}
      {help && (
        <span id={helpId} className="ef-field-help">
          {help}
        </span>
      )}
      {hasError && (
        <span id={errorId} role="alert" className="ef-field-error">
          {error}
        </span>
      )}
    </label>
  );
};

export const FormErrorBanner: React.FC<{ message?: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <div role="alert" className="ef-form-error-banner">
      <AlertCircle size={17} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
};

export const Empty: React.FC<{ icon: LucideIcon; title: string; text: string }> = ({
  icon: Icon,
  title,
  text,
}) => (
  <div className="py-14 px-6 text-center">
    <div
      className="mx-auto mb-3 w-11 h-11 rounded-full flex items-center justify-center"
      style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}
    >
      <Icon size={20} />
    </div>
    <div className="font-semibold">{title}</div>
    <div className="ef-t13 mt-1" style={{ color: 'var(--mute)' }}>
      {text}
    </div>
  </div>
);

export const Modal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  open?: boolean;
}> = ({ title, onClose, children, wide, open = true }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const present = usePresence(open, 160);
  useDialog(dialogRef, present, onClose);
  if (!present) return null;

  const overlay = (
    <div
      data-closing={!open || undefined}
      className="ef-modal-overlay fixed inset-0 flex items-center justify-center p-3 sm:p-5 ef-fade"
      style={{ background: 'rgba(6,16,32,.47)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef} tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx('card ef-pop ef-modal-dialog w-full overflow-y-auto overscroll-contain', wide ? 'max-w-2xl' : 'max-w-xl')}
        style={{ maxHeight: 'calc(100dvh - 32px)', boxShadow: '0 24px 60px rgba(6,16,32,.28)' }}
      >
        <div
          className="ef-modal-heading sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4"
          style={{ borderBottom: '1px solid var(--line)' }}
        >
          <h3 id={titleId} className="ef-t17 font-semibold">{title}</h3>
          <button aria-label="Fechar" onClick={onClose} className="icon-btn">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
  // As páginas usam animações com transform: um modal fixed dentro delas fica
  // recortado pelo contêiner animado. O portal o coloca na raiz do dashboard,
  // preservando as variáveis do tema e cobrindo a viewport inteira.
  const root = typeof document !== 'undefined' ? document.querySelector('.ef-shell') : null;
  return root ? createPortal(overlay, root) : overlay;
};

export const Drawer: React.FC<{ onClose: () => void; children: React.ReactNode; open?: boolean; label?: string }> = ({
  onClose,
  children, open = true, label = 'Detalhes',
}) => {
  const drawerRef = useRef<HTMLElement>(null);
  const present = usePresence(open, 240);
  useDialog(drawerRef, present, onClose);
  if (!present) return null;

  const overlay = (
    <div
      data-closing={!open || undefined}
      className="ef-drawer-overlay fixed inset-0 ef-fade"
      style={{ background: 'rgba(6,16,32,.45)' }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside ref={drawerRef} tabIndex={-1} role="dialog" aria-label={label} aria-modal="true" className="ef-drawer">
        {children}
      </aside>
    </div>
  );
  const root = typeof document !== 'undefined' ? document.querySelector('.ef-shell') : null;
  return root ? createPortal(overlay, root) : overlay;
};

export const FormActions: React.FC<{
  onCancel: () => void;
  label?: string;
  v?: 'primary' | 'dark' | 'danger' | 'ghost' | 'soft';
  loading?: boolean;
  disabled?: boolean;
}> = ({ onCancel, label = 'Salvar', v = 'dark', loading, disabled = false }) => {
  const { pendingMutationCount } = useEstoquePneus();
  const pending = loading ?? pendingMutationCount > 0;
  return (
    <div className="flex flex-wrap justify-end gap-2 pt-3 ef-form-actions">
      <Btn type="button" onClick={onCancel} disabled={pending}>Cancelar</Btn>
      <Btn type="submit" v={v} disabled={disabled} loading={pending} loadingLabel={label.startsWith('Confirm') ? 'Confirmando…' : 'Salvando…'}>{label}</Btn>
    </div>
  );
};

export const PageSkeleton: React.FC<{ label?: string }> = ({ label = 'Carregando informações…' }) => (
  <div role="status" aria-label={label} className="space-y-5" aria-busy="true">
    <span className="sr-only">{label}</span>
    <div className="ef-g-kpi">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="card p-5 space-y-4">
          <div className="ef-skeleton h-4 w-2/3" /><div className="ef-skeleton h-8 w-1/2" /><div className="ef-skeleton h-3 w-3/4" />
        </div>
      ))}
    </div>
    <div className="card p-5 space-y-4">
      <div className="ef-skeleton h-5 w-44" />
      {Array.from({ length: 5 }, (_, i) => <div key={i} className="ef-skeleton h-9 w-full" />)}
    </div>
  </div>
);

export function useCount(to: number, ms?: number): number;
export function useCount(to: number | null, ms?: number): number | null;
export function useCount(to: number | null, ms = 200) {
  const [value, setValue] = useState(to);
  const displayed = useRef(to);
  useEffect(() => {
    const from = displayed.current;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (next: number | null) => { displayed.current = next; setValue(next); };
    if (to === null || from === null || from === to || media.matches || ms <= 0) {
      update(to);
      return;
    }
    let raf: number;
    const start = performance.now();
    const frame = (time: number) => {
      const p = Math.min(1, Math.max(0, (time - start) / ms));
      if (p === 1 || media.matches) { update(to); return; }
      update(from + (to - from) * (1 - (1 - p) ** 3));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return to === null ? null : value ?? to;
}

export const Kpi: React.FC<{
  label: string;
  value: number;
  fmt?: (n: number) => string;
  suffix?: string;
  sub: string;
  icon: LucideIcon;
  tone: { bg: string; fg: string };
  delay?: number;
  action?: React.ReactNode;
}> = ({
  label,
  value,
  fmt = (n) => formatNumber(Math.round(n)),
  suffix,
  sub,
  icon: Icon,
  tone,
  delay = 0,
  action,
}) => {
  const n = useCount(value);
  return (
    <div className="card p-5 ef-rise" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center justify-between">
        <span className="ef-t13 font-medium" style={{ color: 'var(--ink2)' }}>
          {label}
        </span>
        <div
          className="w-9 h-9 flex items-center justify-center"
          style={{ borderRadius: 10, background: tone.bg, color: tone.fg }}
        >
          <Icon size={18} />
        </div>
      </div>
      <div className="disp mt-3 ef-t28 font-semibold leading-none">
        {fmt(n)}
        {suffix && (
          <span className="ef-t15 font-medium ef-ml1_5" style={{ color: 'var(--mute)' }}>
            {suffix}
          </span>
        )}
      </div>
      <div
        className="ef-mt2_5 flex items-center justify-between ef-t12_5"
        style={{ color: 'var(--mute)' }}
      >
        <span>{sub}</span>
        {action}
      </div>
    </div>
  );
};

export const SectionHead: React.FC<{
  title: string;
  sub?: string;
  children?: React.ReactNode;
}> = ({ title, sub, children }) => (
  <div
    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
    style={{ borderBottom: '1px solid var(--line)' }}
  >
    <div>
      <h3 className="ef-t16 font-semibold">{title}</h3>
      {sub && (
        <p className="ef-t12_5 ef-mt0_5" style={{ color: 'var(--mute)' }}>
          {sub}
        </p>
      )}
    </div>
    {children}
  </div>
);

export const TireChip: React.FC<{
  t: Pneu;
  selected: boolean;
  onSelect: (id: string) => void;
  onDragStartTire: (id: string) => void;
  onDragEndTire: () => void;
  onDropTire?: (draggedId: string, targetId: string) => void;
  draggedTireId?: string | null;
  /** 'chassis' = pneu desenhado sobre a imagem do chassi (cor do status + banda). */
  variant?: 'chip' | 'chassis';
  isDraft?: boolean;
  hasConflict?: boolean;
  conflictMessage?: string;
}> = ({
  t,
  selected,
  onSelect,
  onDragStartTire,
  onDragEndTire,
  onDropTire,
  draggedTireId,
  variant = 'chip',
  isDraft = false,
  hasConflict = false,
  conflictMessage,
}) => {
  const st = getTireRecapStyle(t.recapagens);
  const chassis = variant === 'chassis';
  return (
    <div
      role="button"
      aria-pressed={selected}
      tabIndex={0}
      draggable
      className={cx(
        'tire',
        chassis && 'ctire',
        selected && 'tire-sel',
        chassis && isDraft && !hasConflict && 'ef-tire-draft',
        chassis && hasConflict && 'ef-tire-conflict'
      )}
      style={{ backgroundColor: st.c }}
      onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', t.id); onDragStartTire(t.id); }}
      onDragEnd={onDragEndTire}
      onDragOver={onDropTire ? (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } : undefined}
      onDrop={onDropTire ? (event) => { event.preventDefault(); event.stopPropagation(); const sourceId = event.dataTransfer.getData('text/plain') || draggedTireId; if (sourceId && sourceId !== t.id) onDropTire(sourceId, t.id); } : undefined}
      onClick={() => onSelect(t.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(t.id); } }}
      title={
        conflictMessage
          ? `Conflito: ${conflictMessage} | Fogo #${t.fogo}`
          : `Fogo #${t.fogo} | ${t.marca} | ${st.label} | KM: ${formatNumber(t.kmTotal)}${isDraft ? ' (pendente de salvar)' : ''}`
      }
    >
      {chassis && (hasConflict || isDraft) && (
        <span
          className="ef-tire-draft-tag"
          style={hasConflict ? { background: 'var(--red)', color: '#fff' } : undefined}
        >
          {hasConflict ? 'Conflito' : 'Pendente'}
        </span>
      )}
      {chassis ? (
        <span className="tlbl mono">
          <b>{t.fogo}</b>
          <span>{formatNumber(t.kmTotal)} km</span>
        </span>
      ) : (
        <>
          <b className="mono ef-t12_5 leading-none">{t.fogo}</b>
          <span className="ef-t9_5 opacity-80 leading-none mt-1">{formatNumber(t.kmTotal)} km</span>
        </>
      )}
    </div>
  );
};


// Componentes de compatibilidade para formulários legados ainda presentes no projeto.
export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'outline' | 'primary' | 'danger';
}> = ({ variant = 'outline', className, children, ...props }) => (
  <Btn
    {...props}
    v={variant === 'primary' ? 'primary' : variant === 'danger' ? 'danger' : 'ghost'}
    className={cx(variant === 'outline' && 'border border-slate-300', className)}
  >
    {children}
  </Btn>
);

export const InputField: React.FC<{
  label: string;
  type?: string;
  required?: boolean;
  step?: string;
  value: string | number;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
}> = ({ label, type = 'text', required, step, value, onChange }) => (
  <Field label={label}>
    <input
      className="inp"
      type={type}
      required={required}
      step={step}
      value={value}
      onChange={onChange}
    />
  </Field>
);

export const ModalCorporativo: React.FC<{
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  subtitulo?: string;
  children: React.ReactNode;
}> = ({ aberto, aoFechar, titulo, subtitulo, children }) => {
  if (!aberto) return null;
  return (
    <Modal title={titulo} onClose={aoFechar} wide>
      {subtitulo && <p className="mb-4 text-sm text-slate-500">{subtitulo}</p>}
      {children}
    </Modal>
  );
};

/**
 * Filtro por placa: digite ou escolha uma placa da lista. A busca ignora hífen,
 * espaços e maiúsculas/minúsculas e aceita trechos (ex.: "opg" ou "2469").
 */
export const PlateFilter: React.FC<{
  id: string;
  value: string;
  onChange: (v: string) => void;
  plates: string[];
}> = ({ id, value, onChange, plates }) => (
  <label className="ef-list-search ef-plate-filter">
    <Search size={15} aria-hidden="true" />
    <span className="sr-only">Filtrar por placa</span>
    <input
      type="search"
      list={`${id}-list`}
      aria-label="Filtrar por placa"
      placeholder="Filtrar por placa…"
      className="mono"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
    <datalist id={`${id}-list`}>
      {plates.map((p) => (
        <option key={p} value={p} />
      ))}
    </datalist>
  </label>
);
