import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { isLtrText } from '../utils/format';

interface ComboInputProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  onCreateOption?: (newValue: string) => Promise<void> | void;
  placeholder?: string;
  ltr?: boolean;
  required?: boolean;
  emptyText?: string;
  className?: string;
}

const HAS_PERSIAN_RE = /[\u0600-\u06FF]/;

interface MenuPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  openUpward: boolean;
}

/**
 * Editable Windows-style Combobox for desktop forms:
 * Renders its popup via a viewport-aware portal (`position: fixed`) so options are NEVER
 * clipped by modal scroll containers or sticky footers, and flips upward automatically when near the bottom.
 */
export function ComboInput({
  value,
  onChange,
  options,
  onCreateOption,
  placeholder = '',
  ltr = false,
  required = false,
  emptyText = 'مقدار جدید را تایپ کنید',
  className = '',
}: ComboInputProps) {
  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [savingNew, setSavingNew] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const uniqueOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const opt of options) {
      const clean = opt.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }, [options]);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!isFiltering || !q) return uniqueOptions;
    return uniqueOptions.filter((o) => o.toLowerCase().includes(q));
  }, [uniqueOptions, value, isFiltering]);

  const isCustomNewValue = useMemo(() => {
    const clean = value.trim();
    if (!clean) return false;
    return !uniqueOptions.some((o) => o.toLowerCase() === clean.toLowerCase());
  }, [uniqueOptions, value]);

  const updateMenuPosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const gap = 4;
    const margin = 12;

    const spaceBelow = Math.max(0, viewportH - rect.bottom - margin);
    const spaceAbove = Math.max(0, rect.top - margin);
    const desiredHeight = 250;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(desiredHeight, openUpward ? spaceAbove : spaceBelow));

    const width = Math.min(rect.width, viewportW - margin * 2);
    const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));

    setMenuPos({
      left,
      width,
      maxHeight,
      openUpward,
      ...(openUpward
        ? { bottom: viewportH - rect.top + gap }
        : { top: rect.bottom + gap }),
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    updateMenuPosition();
  }, [open, updateMenuPosition, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideTrigger = containerRef.current?.contains(target);
      const insideMenu = dropdownRef.current?.contains(target);
      if (!insideTrigger && !insideMenu) {
        setOpen(false);
        setIsFiltering(false);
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
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (open) {
      const idx = filtered.findIndex((o) => o.toLowerCase() === value.trim().toLowerCase());
      setHighlightIndex(idx >= 0 ? idx : 0);
    } else {
      setHighlightIndex(0);
    }
  }, [value, open, filtered]);

  const selectValue = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
    setIsFiltering(false);
  };

  const commitNewOption = async () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onChange(trimmed);
    setOpen(false);
    setIsFiltering(false);
    if (onCreateOption) {
      try {
        setSavingNew(true);
        await onCreateOption(trimmed);
      } finally {
        setSavingNew(false);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setIsFiltering(false);
        setOpen(true);
      } else if (filtered.length > 0) {
        setHighlightIndex((i) => (i + 1) % filtered.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && filtered.length > 0) {
        setHighlightIndex((i) => (i - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === 'Enter' && open) {
      if (filtered.length > 0 && highlightIndex < filtered.length) {
        e.preventDefault();
        selectValue(filtered[highlightIndex]);
      } else if (isCustomNewValue) {
        e.preventDefault();
        void commitNewOption();
      } else {
        setOpen(false);
        setIsFiltering(false);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setIsFiltering(false);
    }
  };

  const hasValue = value.trim().length > 0;
  const placeholderIsPersian = !hasValue && HAS_PERSIAN_RE.test(placeholder);
  const useLtrInput = hasValue ? isLtrText(value) : ltr && !placeholderIsPersian;

  const portalMenu =
    open && menuPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={dropdownRef}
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
            {filtered.length > 0 ? (
              filtered.map((opt, idx) => {
                const selected = opt.toLowerCase() === value.trim().toLowerCase();
                const highlighted = idx === highlightIndex;
                const optIsLtr = isLtrText(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    dir={optIsLtr ? 'ltr' : 'rtl'}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectValue(opt);
                    }}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                      optIsLtr ? 'text-left' : 'text-right'
                    } ${
                      highlighted
                        ? 'bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span
                      dir={optIsLtr ? 'ltr' : 'rtl'}
                      className={`truncate ${optIsLtr ? 'font-code' : 'font-persian'}`}
                      style={{ unicodeBidi: 'isolate' }}
                    >
                      {opt}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--tamin-primary)]" />}
                  </button>
                );
              })
            ) : (
              !isCustomNewValue && (
                <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">{emptyText}</div>
              )
            )}

            {isCustomNewValue && (
              <button
                type="button"
                disabled={savingNew}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void commitNewOption();
                }}
                className="flex w-full items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-right text-xs font-semibold text-[var(--tamin-primary)] hover:bg-[var(--tamin-primary-soft)] dark:border-slate-800 dark:bg-slate-900/50"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {savingNew ? 'در حال ذخیره...' : `ثبت و ذخیره مقدار جدید: ${value.trim()}`}
                </span>
              </button>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          dir={useLtrInput ? 'ltr' : 'rtl'}
          value={value}
          required={required}
          placeholder={placeholder}
          onFocus={() => {
            setIsFiltering(false);
            setOpen(true);
          }}
          onClick={() => {
            setIsFiltering(false);
            setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setIsFiltering(true);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`input-field h-[38px] w-full rounded-lg text-sm ${
            useLtrInput ? 'font-code pl-14 pr-3 text-left' : 'font-persian pl-14 pr-3 text-right'
          }`}
        />

        <div className="absolute left-1.5 flex items-center gap-0.5">
          {hasValue && (
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('');
                setIsFiltering(false);
                inputRef.current?.focus();
              }}
              aria-label="پاک کردن مقدار"
              className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setIsFiltering(false);
              setOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
            aria-label="نمایش گزینه‌ها"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {portalMenu}
    </div>
  );
}
