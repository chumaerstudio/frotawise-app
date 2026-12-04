'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, type LucideIcon } from 'lucide-react';
import { usePresence } from './usePresence';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  group?: string;
}

export interface AppSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  icon?: LucideIcon;
  variant?: 'default' | 'pill' | 'compact';
  compact?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  menuMinWidth?: number;
  maxWidth?: number | string;
  invalid?: boolean;
  dataTestId?: string;
}

/**
 * Dropdown acessível e profissional renderizado em Portal (livre de recortes por
 * containers com overflow e consistente nos temas claro e escuro).
 */
export function AppSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Selecionar…',
  ariaLabel,
  icon: Icon,
  variant = 'default',
  compact = false,
  searchable = false,
  searchPlaceholder = 'Filtrar opções…',
  disabled = false,
  className = '',
  menuMinWidth,
  maxWidth,
  invalid = false,
  dataTestId,
}: AppSelectProps) {
  const effectiveVariant = compact ? 'compact' : variant;
  const autoId = useId();
  const triggerId = id || `ef-sel-${autoId}`;
  const listboxId = `${triggerId}-listbox`;

  const [open, setOpen] = useState(false);
  const interactive = open && !disabled;
  const present = usePresence(interactive, 140);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
    placement: 'bottom' | 'top';
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({
    buffer: '',
    timer: null,
  });

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('pt-BR');
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLocaleLowerCase('pt-BR').includes(q) ||
        (opt.description && opt.description.toLocaleLowerCase('pt-BR').includes(q))
    );
  }, [options, search]);

  const firstEnabledIndex = useCallback(
    (list: SelectOption[]) => list.findIndex((o) => !o.disabled),
    []
  );

  const moveIndex = useCallback(
    (current: number, delta: 1 | -1) => {
      if (!filteredOptions.length) return -1;
      for (let step = 1; step <= filteredOptions.length; step++) {
        const idx = (current + delta * step + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[idx].disabled) return idx;
      }
      return -1;
    },
    [filteredOptions]
  );

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    setSearch('');
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    }
  }, []);

  const selectOption = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      close(true);
    },
    [onChange, close]
  );

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!interactive) return;
    const selectedIdx = filteredOptions.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : firstEnabledIndex(filteredOptions));
  }, [interactive, filteredOptions, value, firstEnabledIndex]);

  useEffect(() => {
    if (!interactive) return;
    const place = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const box = trigger.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const margin = 12;
      const targetWidth = Math.min(
        viewportW - margin * 2,
        Math.max(box.width, menuMinWidth ?? 210)
      );
      const estimatedH = Math.min(
        320,
        (searchable ? 46 : 0) + Math.max(1, filteredOptions.length) * 38 + 14
      );
      const spaceBelow = viewportH - box.bottom - margin;
      const spaceAbove = box.top - margin;
      const placement: 'bottom' | 'top' =
        spaceBelow >= Math.min(estimatedH, 180) || spaceBelow >= spaceAbove ? 'bottom' : 'top';
      const maxHeight = Math.max(
        130,
        Math.min(320, (placement === 'bottom' ? spaceBelow : spaceAbove) - 8)
      );
      const renderedH = Math.min(estimatedH, maxHeight);
      const top =
        placement === 'bottom'
          ? Math.min(box.bottom + 6, viewportH - renderedH - margin)
          : Math.max(margin, box.top - renderedH - 6);
      const left = Math.max(margin, Math.min(box.left, viewportW - targetWidth - margin));
      setPosition({ left, top, width: targetWidth, maxHeight, placement });
    };

    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        close(false);
      }
    };
    const onKeyGlobal = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKeyGlobal, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKeyGlobal, true);
    };
  }, [interactive, filteredOptions.length, menuMinWidth, searchable, close]);

  useEffect(() => {
    if (!interactive || !position) return;
    if (searchable) {
      searchInputRef.current?.focus({ preventScroll: true });
    } else {
      listRef.current?.focus({ preventScroll: true });
    }
  }, [interactive, position !== null, searchable]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!interactive || activeIndex < 0) return;
    const optEl = listRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`);
    optEl?.scrollIntoView({ block: 'nearest' });
  }, [interactive, activeIndex]);

  const handleMenuKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((cur) => (cur < 0 ? firstEnabledIndex(filteredOptions) : moveIndex(cur, 1)));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((cur) =>
        cur < 0
          ? filteredOptions.length - 1
          : moveIndex(cur, -1)
      );
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(firstEnabledIndex(filteredOptions));
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i--) {
        if (!filteredOptions[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
      return;
    }
    if (event.key === 'Enter' || (event.key === ' ' && !searchable)) {
      event.preventDefault();
      if (activeIndex >= 0 && filteredOptions[activeIndex]) {
        selectOption(filteredOptions[activeIndex]);
      }
      return;
    }
    if (event.key === 'Tab') {
      close(false);
      return;
    }
    if (!searchable && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (typeaheadRef.current.timer) clearTimeout(typeaheadRef.current.timer);
      typeaheadRef.current.buffer += event.key.toLocaleLowerCase('pt-BR');
      const needle = typeaheadRef.current.buffer;
      const found = filteredOptions.findIndex(
        (opt) => !opt.disabled && opt.label.toLocaleLowerCase('pt-BR').startsWith(needle)
      );
      if (found >= 0) setActiveIndex(found);
      typeaheadRef.current.timer = setTimeout(() => {
        typeaheadRef.current.buffer = '';
      }, 500);
    }
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen((prev) => !prev);
    }
  };

  const menu = present && position && (
    <div
      ref={menuRef}
      className="ef-select-menu ef-pop"
      data-closing={!interactive || undefined}
      data-placement={position.placement}
      style={{
        position: 'fixed',
        left: position.left,
        top: position.top,
        width: position.width,
        maxHeight: position.maxHeight,
        zIndex: 95,
      }}
      onKeyDown={handleMenuKeyDown}
    >
      {searchable && (
        <div className="ef-select-search">
          <Search size={14} aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="text"
            value={search}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}
      <div
        ref={listRef}
        id={listboxId}
        role="listbox"
        tabIndex={searchable ? -1 : 0}
        aria-label={ariaLabel || placeholder}
        aria-activedescendant={
          activeIndex >= 0 && filteredOptions[activeIndex]
            ? `${triggerId}-opt-${activeIndex}`
            : undefined
        }
        className="ef-select-list"
      >
        {filteredOptions.length === 0 ? (
          <div className="ef-select-empty">Nenhuma opção encontrada.</div>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${opt.value}-${idx}`}
                id={`${triggerId}-opt-${idx}`}
                type="button"
                role="option"
                data-option-index={idx}
                aria-selected={isSelected}
                aria-disabled={opt.disabled || undefined}
                disabled={opt.disabled}
                tabIndex={-1}
                className={[
                  'ef-select-option',
                  isSelected ? 'is-selected' : '',
                  isActive ? 'is-active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onMouseEnter={() => {
                  if (!opt.disabled) setActiveIndex(idx);
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectOption(opt)}
              >
                <span className="ef-select-option-copy">
                  <span className="ef-select-option-label">{opt.label}</span>
                  {opt.description && (
                    <span className="ef-select-option-desc">{opt.description}</span>
                  )}
                </span>
                {isSelected && <Check size={15} className="ef-select-check" aria-hidden="true" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const portalRoot =
    typeof document !== 'undefined'
      ? triggerRef.current?.closest('[role="dialog"]') ?? document.querySelector('.ef-shell') ?? document.body
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={interactive}
        aria-controls={interactive ? listboxId : undefined}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        data-testid={dataTestId}
        style={maxWidth ? { maxWidth } : undefined}
        className={[
          'ef-select-trigger',
          effectiveVariant === 'pill' ? 'is-pill' : effectiveVariant === 'compact' ? 'is-compact' : '',
          interactive ? 'is-open' : '',
          invalid ? 'is-invalid' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        {Icon && <Icon size={effectiveVariant === 'compact' ? 13 : 15} className="ef-select-icon" aria-hidden="true" />}
        <span className={`ef-select-value ${!selectedOption ? 'is-placeholder' : ''}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={effectiveVariant === 'compact' ? 13 : 15}
          className={`ef-select-chevron ${interactive ? 'is-open' : ''}`}
          aria-hidden="true"
        />
      </button>
      {portalRoot ? createPortal(menu, portalRoot) : menu}
    </>
  );
}
