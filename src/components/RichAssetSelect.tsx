import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { AssetIcon } from './AssetIcon';
import type { Asset } from '../types/taminnet';
import { buildAssetDisplayTitle, buildAssetShortModelTitle, formatIpDisplay } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

export interface RichAssetSelectOption {
  asset: Asset;
  disabled?: boolean;
  subtitle?: string;
  badgeText?: string;
}

interface RichAssetSelectProps {
  value: number | null;
  options: RichAssetSelectOption[];
  onChange: (assetId: number | null) => void;
  emptyLabel: string;
  emptySublabel?: string;
  searchPlaceholder?: string;
  useShortTitle?: boolean;
}

export function RichAssetSelect({
  value,
  options,
  onChange,
  emptyLabel,
  emptySublabel,
  searchPlaceholder = 'جستجو با کد اموال، برند، مدل، همکار یا واحد...',
  useShortTitle = false,
}: RichAssetSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const selectedOpt = useMemo(
    () => (value != null ? options.find((o) => o.asset.id === value) ?? null : null),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const a = o.asset;
      const hay = [
        a.assetCode,
        a.category,
        a.computerType,
        a.brand,
        a.model,
        a.caseName,
        a.currentEmployeeName,
        a.currentLocationName,
        a.ipAddress,
        a.networkNode,
        o.subtitle,
        o.badgeText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 14;
    const spaceAbove = rect.top - 14;
    const desiredHeight = 310;
    const openUp = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(desiredHeight, openUp ? spaceAbove : spaceBelow));

    setMenuStyle({
      position: 'fixed',
      left: Math.max(8, rect.left),
      width: Math.min(rect.width, window.innerWidth - 16),
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      maxHeight,
      zIndex: 9999,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const id = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  const getTitle = (a: Asset) => (useShortTitle ? buildAssetShortModelTitle(a) : buildAssetDisplayTitle(a));

  const renderSelectedContent = () => {
    if (!selectedOpt) {
      return (
        <div className="min-w-0 flex-1 text-right">
          <div className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">{emptyLabel}</div>
          {emptySublabel && (
            <div className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">{emptySublabel}</div>
          )}
        </div>
      );
    }

    const a = selectedOpt.asset;
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2.5 text-right">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800">
          <AssetIcon category={a.category} computerType={a.computerType} className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-code shrink-0 text-xs font-bold text-[var(--tamin-primary)]" dir="ltr">
              {a.assetCode}
            </span>
            <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{getTitle(a)}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">
              {selectedOpt.subtitle ||
                [a.currentEmployeeName, a.currentLocationName].filter(Boolean).join(' · ') ||
                'بدون تحویل‌گیرنده مشخص'}
            </span>
            {selectedOpt.badgeText && (
              <span className="shrink-0 font-semibold text-teal-700 dark:text-teal-400">
                · {selectedOpt.badgeText}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div ref={triggerRef} className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
            setQuery('');
          }
        }}
        className={`flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
          open
            ? 'border-[var(--tamin-primary)] bg-white ring-2 ring-[var(--tamin-primary)]/15 dark:bg-slate-900'
            : selectedOpt
            ? 'border-slate-200/90 bg-slate-50/80 hover:border-[var(--tamin-primary)]/60 dark:border-slate-700 dark:bg-slate-900/70'
            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
        }`}
      >
        {renderSelectedContent()}

        <div className="flex shrink-0 items-center gap-1">
          {selectedOpt && (
            <button
              type="button"
              title="حذف انتخاب تجهیز"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
                setOpen(false);
              }}
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180 text-[var(--tamin-primary)]' : ''}`}
          />
        </div>
      </div>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            dir="rtl"
            style={menuStyle}
            className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            {/* Search bar */}
            <div className="shrink-0 border-b border-slate-100 p-2 dark:border-slate-800">
              <div className="relative">
                <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="input-field h-8 w-full rounded-lg pl-2.5 pr-8 text-xs"
                />
              </div>
            </div>

            {/* Scrollable rich cards */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {/* Empty / non-inventory option */}
              {!query.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-right text-xs transition-colors ${
                    value === null
                      ? 'bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div>
                    <div>{emptyLabel}</div>
                    {emptySublabel && <div className="mt-0.5 text-[11px] opacity-75">{emptySublabel}</div>}
                  </div>
                  {value === null && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              )}

              {filtered.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-slate-400">
                  تجهیزی با این عبارت یافت نشد.
                </div>
              ) : (
                filtered.map((opt) => {
                  const a = opt.asset;
                  const isSelected = a.id === value;
                  const ipText = a.ipAddress ? formatIpDisplay(a.ipAddress) : '';
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => {
                        onChange(a.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 text-right transition-colors ${
                        opt.disabled
                          ? 'cursor-not-allowed border-transparent bg-slate-50/50 opacity-50 dark:bg-slate-900/40'
                          : isSelected
                          ? 'border-[var(--tamin-primary)]/40 bg-[var(--tamin-primary-soft)]'
                          : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800">
                          <AssetIcon category={a.category} computerType={a.computerType} className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-code shrink-0 text-xs font-bold text-[var(--tamin-primary)]" dir="ltr">
                              {a.assetCode}
                            </span>
                            <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {getTitle(a)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="truncate">
                              {opt.subtitle ||
                                [a.currentEmployeeName, a.currentLocationName].filter(Boolean).join(' · ') ||
                                'فاقد تحویل‌گیرنده'}
                            </span>
                            {opt.badgeText && (
                              <span className="shrink-0 font-semibold text-teal-700 dark:text-teal-400">
                                · {opt.badgeText}
                              </span>
                            )}
                            {ipText && (
                              <span className="font-code shrink-0 text-[10px] text-slate-400" dir="ltr">
                                · {ipText}
                              </span>
                            )}
                            {a.networkNode && (
                              <span className="font-code shrink-0 text-[10px] text-slate-400" dir="ltr">
                                · {a.networkNode}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isSelected && <Check className="h-4 w-4 shrink-0 text-[var(--tamin-primary)]" />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="shrink-0 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
              نمایش {toPersianDigits(filtered.length)} از {toPersianDigits(options.length)} تجهیز
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
