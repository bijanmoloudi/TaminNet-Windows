import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';

interface ComboInputProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  ltr?: boolean;
  required?: boolean;
  emptyText?: string;
  className?: string;
}

/**
 * Editable Combobox for desktop forms:
 * Allows both browsing/filtering predefined options AND typing a brand-new custom value cleanly.
 */
export function ComboInput({
  value,
  onChange,
  options,
  placeholder = '',
  ltr = false,
  required = false,
  emptyText = 'مقدار جدید را تایپ کنید',
  className = '',
}: ComboInputProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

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
    if (!q) return uniqueOptions;
    const exactOrContains = uniqueOptions.filter((o) => o.toLowerCase().includes(q));
    return exactOrContains;
  }, [uniqueOptions, value]);

  const isCustomNewValue = useMemo(() => {
    const clean = value.trim();
    if (!clean) return false;
    return !uniqueOptions.some((o) => o.toLowerCase() === clean.toLowerCase());
  }, [uniqueOptions, value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [value, open]);

  const selectValue = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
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
      } else {
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          dir={ltr ? 'ltr' : 'rtl'}
          value={value}
          required={required}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`input-field w-full rounded-lg py-2 text-sm ${
            ltr ? 'font-code pl-9 pr-3 text-left' : 'pl-9 pr-3 text-right'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          aria-label="نمایش گزینه‌ها"
          className="absolute left-1.5 flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div className="surface-panel absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg py-1 shadow-lg">
          {filtered.length > 0 ? (
            filtered.map((opt, idx) => {
              const selected = opt.toLowerCase() === value.trim().toLowerCase();
              const highlighted = idx === highlightIndex;
              return (
                <button
                  key={opt}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectValue(opt);
                  }}
                  onMouseEnter={() => setHighlightIndex(idx)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                    ltr ? 'font-code text-left' : 'text-right'
                  } ${
                    highlighted
                      ? 'bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="truncate">{opt}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--tamin-primary)]" />}
                </button>
              );
            })
          ) : (
            <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
              {isCustomNewValue ? '' : emptyText}
            </div>
          )}

          {isCustomNewValue && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                selectValue(value.trim());
              }}
              className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-right text-xs font-medium text-[var(--tamin-primary)] hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/70"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">ثبت مقدار جدید: {value.trim()}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
