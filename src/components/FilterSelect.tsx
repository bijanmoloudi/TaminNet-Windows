import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { isLtrText } from '../utils/format';

export interface FilterSelectOption {
  value: string;
  label: string;
}

interface FilterSelectProps {
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: readonly (string | FilterSelectOption)[];
  allValue?: string;
  active?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

interface MenuPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  openUpward: boolean;
}

/**
 * BiDi-aware desktop filter dropdown:
 * Automatically renders Persian options RTL (right-aligned) and English/numeric options
 * (e.g. `16 GB`, `24"`, `2 kVA`, `Intel Core i5`) strictly LTR (left-aligned) without
 * reversing units/digits inside RTL layouts.
 */
export function FilterSelect({
  value,
  onChange,
  allLabel,
  options,
  allValue = 'ALL',
  active = false,
  className = '',
  size = 'sm',
}: FilterSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const normalizedOptions = useMemo<FilterSelectOption[]>(() => {
    const list: FilterSelectOption[] = [{ value: allValue, label: allLabel }];
    for (const item of options) {
      if (typeof item === 'string') {
        list.push({ value: item, label: item });
      } else {
        list.push(item);
      }
    }
    return list;
  }, [allLabel, allValue, options]);

  const selectedOption = useMemo(
    () => normalizedOptions.find((o) => o.value === value) || normalizedOptions[0],
    [normalizedOptions, value]
  );

  const selectedIsLtr = isLtrText(selectedOption?.label);

  const updateMenuPosition = useCallback(() => {
    const anchor = triggerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const gap = 4;
    const margin = 10;

    const spaceBelow = Math.max(0, viewportH - rect.bottom - margin);
    const spaceAbove = Math.max(0, rect.top - margin);
    const desiredHeight = 280;
    const openUpward = spaceBelow < 160 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(desiredHeight, openUpward ? spaceAbove : spaceBelow));

    const width = Math.min(Math.max(rect.width, 136), viewportW - margin * 2);
    // Align popup's right edge with the RTL trigger's right edge when possible
    const preferredLeft = rect.right - width;
    const left = Math.max(margin, Math.min(preferredLeft, viewportW - width - margin));

    setMenuPos({
      left,
      width,
      maxHeight,
      openUpward,
      ...(openUpward ? { bottom: viewportH - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    updateMenuPosition();
  }, [open, updateMenuPosition, normalizedOptions.length]);

  useEffect(() => {
    if (!open) return;
    const idx = normalizedOptions.findIndex((o) => o.value === value);
    setHighlightIndex(idx >= 0 ? idx : 0);

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const handleReposition = () => updateMenuPosition();

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, normalizedOptions, value, updateMenuPosition]);

  const commit = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlightIndex((i) => (i + 1) % normalizedOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlightIndex((i) => (i - 1 + normalizedOptions.length) % normalizedOptions.length);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (open && normalizedOptions[highlightIndex]) {
        commit(normalizedOptions[highlightIndex].value);
      } else {
        setOpen((prev) => !prev);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  const heightClass = size === 'lg' ? 'h-[38px] px-3' : size === 'md' ? 'h-9 px-3' : 'h-8 px-2.5';

  const menu =
    open && menuPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
              ...(menuPos.openUpward ? { bottom: menuPos.bottom } : { top: menuPos.top }),
              zIndex: 9999,
            }}
            className="surface-dialog overflow-y-auto rounded-lg border border-slate-200/90 py-1 shadow-xl dark:border-slate-700"
          >
            {normalizedOptions.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightIndex;
              const optIsLtr = isLtrText(opt.label);
              const isAllRow = idx === 0 && normalizedOptions.length > 1;
              return (
                <React.Fragment key={`${opt.value}-${idx}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    dir="rtl"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commit(opt.value);
                    }}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-right text-xs transition-colors ${
                      isSelected
                        ? 'bg-[var(--tamin-primary-soft)] font-bold text-[var(--tamin-primary)]'
                        : isHighlighted
                          ? 'bg-slate-100/90 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span
                      dir={optIsLtr ? 'ltr' : 'rtl'}
                      className={`truncate ${optIsLtr ? 'tabular-nums' : ''}`}
                      style={{ unicodeBidi: 'isolate' }}
                    >
                      {opt.label}
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--tamin-primary)]" />}
                  </button>
                  {isAllRow && (
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  )}
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`input-field inline-flex ${heightClass} items-center justify-between gap-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
          active
            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
            : ''
        } ${className}`}
      >
        <span
          dir={selectedIsLtr ? 'ltr' : 'rtl'}
          className={`truncate max-w-[220px] ${selectedIsLtr ? 'text-left tabular-nums' : 'text-right'}`}
          style={{ unicodeBidi: 'isolate' }}
        >
          {selectedOption?.label}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {menu}
    </>
  );
}
