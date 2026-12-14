import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  Check,
  ChevronDown,
  PhoneCall,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { Asset, NetworkNode } from '../types/taminnet';
import {
  buildAssetDisplayTitle,
  classifyNodeRole,
  evaluateNodeOccupancy,
  type NodeOccupancyEvaluation,
} from '../utils/format';
import { toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface NodePickerProps {
  nodes: NetworkNode[];
  assets: Asset[];
  value: string;
  onChange: (nextNodeCode: string) => void;
  category: string;
  subType?: string;
  excludeAssetId?: number | null;
  forceReplace: boolean;
  onForceReplaceChange: (next: boolean) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
}

type NodeFilterTab = 'AVAILABLE' | 'FREE' | 'ALL';

interface EnrichedNodeOption {
  node: NetworkNode;
  assetsOnNode: Asset[];
  evalResult: NodeOccupancyEvaluation;
  panelKey: string;
  panelTitle: string;
  rackTitle: string;
}

function derivePanelInfo(node: NetworkNode): { panelKey: string; panelTitle: string; rackTitle: string } {
  const explicitPanel = (node.patchPanel || '').trim();
  const codeMatch = (node.nodeCode || '').trim().toUpperCase().match(/^([A-Z]+)/);
  const letterPrefix = codeMatch ? codeMatch[1] : 'OTHER';
  const panelKey = explicitPanel || letterPrefix;
  const panelTitle = explicitPanel || (letterPrefix !== 'OTHER' ? `پچ‌پنل ${letterPrefix}` : 'سایر نودها');
  const rackTitle = (node.rackLocation || '').trim();
  return { panelKey, panelTitle, rackTitle };
}

export function NodePicker({
  nodes,
  assets,
  value,
  onChange,
  category,
  subType = '',
  excludeAssetId = null,
  forceReplace,
  onForceReplaceChange,
  placeholder = 'انتخاب نود پچ‌پنل...',
  disabled = false,
  required = false,
}: NodePickerProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<NodeFilterTab>('AVAILABLE');
  const [selectedPanelKey, setSelectedPanelKey] = useState<string>('ALL');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedValue = (value || '').trim().toUpperCase();
  const incomingRole = useMemo(() => classifyNodeRole(category, subType), [category, subType]);

  // Index assets by upper-case networkNode code
  const assetsByNodeCode = useMemo(() => {
    const map = new Map<string, Asset[]>();
    for (const a of assets) {
      const code = (a.networkNode || '').trim().toUpperCase();
      if (!code) continue;
      const list = map.get(code) || [];
      list.push(a);
      map.set(code, list);
    }
    return map;
  }, [assets]);

  // Pre-evaluate every node against the current asset
  const enrichedNodes = useMemo<EnrichedNodeOption[]>(() => {
    const sorted = [...nodes].sort((a, b) =>
      a.nodeCode.localeCompare(b.nodeCode, 'en', { numeric: true, sensitivity: 'base' })
    );
    return sorted.map((node) => {
      const code = node.nodeCode.trim().toUpperCase();
      const assetsOnNode = assetsByNodeCode.get(code) || [];
      const evalResult = evaluateNodeOccupancy(node, assetsOnNode, category, subType, excludeAssetId);
      const { panelKey, panelTitle, rackTitle } = derivePanelInfo(node);
      return { node, assetsOnNode, evalResult, panelKey, panelTitle, rackTitle };
    });
  }, [nodes, assetsByNodeCode, category, subType, excludeAssetId]);

  const selectedOption = useMemo(
    () =>
      normalizedValue
        ? enrichedNodes.find((item) => item.node.nodeCode.trim().toUpperCase() === normalizedValue) || null
        : null,
    [enrichedNodes, normalizedValue]
  );

  // Reset forceReplace whenever the selected node is no longer in conflict
  useEffect(() => {
    if (forceReplace && (!selectedOption || selectedOption.evalResult.state !== 'CONFLICT')) {
      onForceReplaceChange(false);
    }
  }, [forceReplace, selectedOption, onForceReplaceChange]);

  // Focus search input and listen for Escape when modal opens
  useEffect(() => {
    if (!modalOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [modalOpen]);

  const counts = useMemo(() => {
    let free = 0;
    let shareable = 0;
    for (const item of enrichedNodes) {
      if (item.evalResult.state === 'FREE' || item.evalResult.state === 'RESERVED') free++;
      else if (item.evalResult.state === 'SHAREABLE') shareable++;
    }
    return {
      available: free + shareable,
      free,
      all: enrichedNodes.length,
    };
  }, [enrichedNodes]);

  const panelTabs = useMemo(() => {
    const map = new Map<string, { key: string; title: string; rack: string; count: number }>();
    for (const item of enrichedNodes) {
      const existing = map.get(item.panelKey);
      if (existing) {
        existing.count++;
      } else {
        map.set(item.panelKey, {
          key: item.panelKey,
          title: item.panelTitle,
          rack: item.rackTitle,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [enrichedNodes]);

  const filteredNodes = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return enrichedNodes.filter((item) => {
      if (selectedPanelKey !== 'ALL' && item.panelKey !== selectedPanelKey) {
        return false;
      }
      if (!q) {
        if (filterTab === 'FREE' && item.evalResult.state !== 'FREE' && item.evalResult.state !== 'RESERVED') {
          return false;
        }
        if (
          filterTab === 'AVAILABLE' &&
          item.evalResult.state !== 'FREE' &&
          item.evalResult.state !== 'RESERVED' &&
          item.evalResult.state !== 'SHAREABLE'
        ) {
          return false;
        }
      }
      if (q) {
        const assetTokens = item.assetsOnNode
          .map((a) => `${a.assetCode} ${buildAssetDisplayTitle(a)} ${a.currentEmployeeName || ''} ${a.voipExtension || ''}`)
          .join(' ');
        const haystack = [
          item.node.nodeCode,
          item.panelTitle,
          item.rackTitle,
          item.node.connectedDeviceTitle || '',
          item.node.voipExtension || '',
          assetTokens,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedNodes, filterTab, selectedPanelKey, search]);

  const groupedFilteredNodes = useMemo(() => {
    const groups: Array<{
      panelKey: string;
      panelTitle: string;
      rackTitle: string;
      items: EnrichedNodeOption[];
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    for (const item of filteredNodes) {
      let grp = byKey.get(item.panelKey);
      if (!grp) {
        grp = {
          panelKey: item.panelKey,
          panelTitle: item.panelTitle,
          rackTitle: item.rackTitle,
          items: [],
        };
        byKey.set(item.panelKey, grp);
        groups.push(grp);
      }
      grp.items.push(item);
    }
    return groups;
  }, [filteredNodes]);

  const openPickerModal = (preferredTab: NodeFilterTab = 'AVAILABLE') => {
    if (disabled) return;
    setFilterTab(preferredTab);
    setSearch('');
    setSelectedPanelKey('ALL');
    setModalOpen(true);
  };

  const handleSelect = (item: EnrichedNodeOption) => {
    if (item.evalResult.state === 'FAULTY') return;
    onForceReplaceChange(false);
    onChange(item.node.nodeCode.trim().toUpperCase());
    setModalOpen(false);
    setSearch('');
  };

  const handleClear = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    onForceReplaceChange(false);
    onChange('');
    setModalOpen(false);
  };

  const roleHint =
    incomingRole === 'COMPUTER'
      ? 'مجاز: نود آزاد یا اتصال عبوری با ۱ تلفن VoIP'
      : incomingRole === 'VOIP'
      ? 'مجاز: نود آزاد یا اتصال عبوری با ۱ کامپیوتر'
      : 'مجاز: فقط نود آزاد (اتصال انحصاری برای این دسته تجهیز)';

  const selectedState = selectedOption?.evalResult.state;

  const triggerBorderClass =
    selectedState === 'CONFLICT'
      ? 'border-amber-400 bg-amber-50/40 dark:border-amber-600 dark:bg-amber-950/20'
      : selectedState === 'FAULTY'
      ? 'border-red-400 bg-red-50/40 dark:border-red-700 dark:bg-red-950/20'
      : selectedState === 'SHAREABLE'
      ? 'border-sky-400 bg-sky-50/35 dark:border-sky-700 dark:bg-sky-950/20'
      : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950';

  const getTileSummary = (item: EnrichedNodeOption): string => {
    const { evalResult, node } = item;
    if (evalResult.state === 'FAULTY') return 'پورت معیوب';
    if (evalResult.state === 'FREE') return '';
    if (evalResult.state === 'RESERVED') return 'رزرو شده';
    const displayAsset =
      evalResult.state === 'SHAREABLE'
        ? evalResult.companionAsset
        : evalResult.conflictingAssets[0] || evalResult.companionAsset;
    if (displayAsset) {
      const title = displayAsset.voipExtension
        ? `تلفن ${toPersianDigits(displayAsset.voipExtension)}`
        : displayAsset.computerType || displayAsset.category;
      const emp = (displayAsset.currentEmployeeName || '').trim();
      return emp ? `${title} · ${emp}` : `${title} (${displayAsset.assetCode})`;
    }
    return node.connectedDeviceTitle || 'متصل';
  };

  return (
    <div className="w-full space-y-2">
      {/* Compact Trigger Button (Never opens an inline dropdown) */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => openPickerModal('AVAILABLE')}
        className={`flex h-10 w-full items-center justify-between gap-2 rounded-lg border px-3 text-right text-sm transition-all hover:border-[var(--tamin-primary)] focus:border-[var(--tamin-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--tamin-primary-ring)] disabled:cursor-not-allowed disabled:opacity-60 ${triggerBorderClass}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption ? (
            <>
              <span
                className="font-code inline-flex h-6 shrink-0 items-center justify-center rounded-md bg-[var(--tamin-primary)] px-2 text-xs font-bold text-white"
                dir="ltr"
              >
                {selectedOption.node.nodeCode}
              </span>
              {(selectedState === 'FREE' || selectedState === 'RESERVED') && (
                <span className="truncate text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {selectedState === 'RESERVED' ? 'رزرو' : 'پورت آزاد'}
                  {selectedOption.panelTitle ? ` · ${selectedOption.panelTitle}` : ''}
                </span>
              )}
              {selectedState === 'SHAREABLE' && (
                <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">اتصال عبوری</span>
                </span>
              )}
              {selectedState === 'CONFLICT' && (
                <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">اشغال‌شده (نیاز به تأیید)</span>
                </span>
              )}
              {selectedState === 'FAULTY' && (
                <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-red-700 dark:text-red-300">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">معیوب (غیرقابل انتخاب)</span>
                </span>
              )}
            </>
          ) : normalizedValue ? (
            <>
              <span
                className="font-code inline-flex h-6 shrink-0 items-center rounded-md bg-slate-200 px-2 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                dir="ltr"
              >
                {normalizedValue}
              </span>
              <span className="truncate text-xs text-slate-500">نود ثبت‌شده</span>
            </>
          ) : (
            <span className="flex items-center gap-2 truncate text-slate-400">
              <Cable className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate text-xs sm:text-sm">{placeholder}</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!required && normalizedValue && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              title="حذف انتخاب نود"
              onClick={handleClear}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className="h-4 w-4 text-slate-400" />
        </div>
      </button>

      {/* Compact Contextual Status Banner (Below Trigger) */}
      {selectedOption && selectedState === 'SHAREABLE' && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/75 px-3 py-2 text-[11px] leading-5 text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-200">
          <PhoneCall className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <span className="min-w-0 flex-1">{selectedOption.evalResult.reason}</span>
        </div>
      )}

      {selectedOption && selectedState === 'FAULTY' && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-[11px] text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>نود {selectedOption.node.nodeCode} معیوب است؛ لطفاً نود دیگری انتخاب کنید.</span>
          </div>
          <button
            type="button"
            onClick={() => openPickerModal('FREE')}
            className="shrink-0 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
          >
            انتخاب نود آزاد
          </button>
        </div>
      )}

      {selectedOption && selectedState === 'CONFLICT' && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-[11px] leading-5">
                <span className="font-bold">تداخل نود {selectedOption.node.nodeCode}: </span>
                <span>{selectedOption.evalResult.reason}</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/80 pt-2 dark:border-amber-800/60">
                <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-amber-950 dark:text-amber-100">
                  <input
                    type="checkbox"
                    checked={forceReplace}
                    onChange={(e) => onForceReplaceChange(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-amber-400 text-[var(--tamin-primary)] focus:ring-[var(--tamin-primary)]"
                  />
                  <span>قطع اتصال تجهیز قبلی و جایگزینی روی {selectedOption.node.nodeCode}</span>
                </label>

                <button
                  type="button"
                  onClick={() => openPickerModal('FREE')}
                  className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100/70 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                >
                  انتخاب نود دیگر
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Centered Modal Picker (Always centered in viewport, never clipped, zero clutter) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="انتخاب نود پچ‌پنل"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="surface-panel flex max-h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">انتخاب نود شبکه (پچ‌پنل)</h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{roleHint}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="بستن"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search & Quick Filter Bar */}
            <div className="space-y-2.5 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="جستجوی کد نود (مثلاً A01)، نام همکار یا کد اموال..."
                    className="input-field h-9 w-full rounded-lg pl-8 pr-9 text-xs"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="پاک کردن جستجو"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                  {(
                    [
                      { key: 'AVAILABLE' as NodeFilterTab, label: 'قابل انتخاب', count: counts.available },
                      { key: 'FREE' as NodeFilterTab, label: 'آزاد', count: counts.free },
                      { key: 'ALL' as NodeFilterTab, label: 'همه', count: counts.all },
                    ] as const
                  ).map((tab) => {
                    const active = filterTab === tab.key && !search.trim();
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setFilterTab(tab.key);
                        }}
                        className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--tamin-primary)] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {tab.label} ({toPersianDigits(tab.count)})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Panel Tabs (shown only if 2+ panels exist) */}
              {panelTabs.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPanelKey('ALL')}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      selectedPanelKey === 'ALL'
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    همه پنل‌ها
                  </button>
                  {panelTabs.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setSelectedPanelKey(p.key)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        selectedPanelKey === p.key
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Airy Grouped Node Grid */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {groupedFilteredNodes.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  {nodes.length === 0
                    ? 'هنوز هیچ نود پچ‌پنلی در این واحد تعریف نشده است.'
                    : 'نود شبکه‌ای مطابق فیلتر یا جستجوی فعلی یافت نشد.'}
                </div>
              ) : (
                <div className="space-y-5">
                  {groupedFilteredNodes.map((group) => (
                    <div key={group.panelKey} className="space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                          <span>{group.panelTitle}</span>
                          {group.rackTitle && (
                            <span className="font-normal text-slate-400 dark:text-slate-500">· {group.rackTitle}</span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {toPersianDigits(group.items.length)} پورت
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                        {group.items.map((item) => {
                          const { node, evalResult } = item;
                          const code = node.nodeCode.trim().toUpperCase();
                          const isSelected = code === normalizedValue;
                          const isFaulty = evalResult.state === 'FAULTY';
                          const isReserved = evalResult.state === 'RESERVED';
                          const isPass = evalResult.state === 'SHAREABLE';
                          const isConflict = evalResult.state === 'CONFLICT';
                          const summary = getTileSummary(item);

                          const cardStyle = isSelected
                            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] ring-1 ring-[var(--tamin-primary)]'
                            : isFaulty
                            ? 'cursor-not-allowed border-red-200/80 bg-red-50/40 opacity-55 dark:border-red-900/50 dark:bg-red-950/20'
                            : isPass
                            ? 'border-sky-200 bg-sky-50/55 hover:border-sky-400 dark:border-sky-800/70 dark:bg-sky-950/25'
                            : isConflict
                            ? 'border-amber-200 bg-amber-50/45 hover:border-amber-400 dark:border-amber-800/60 dark:bg-amber-950/20'
                            : 'border-slate-200/90 bg-white hover:border-[var(--tamin-primary)] hover:bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/60';

                          const statusDotClass = isFaulty
                            ? 'bg-red-500'
                            : isPass
                            ? 'bg-sky-500'
                            : isConflict
                            ? 'bg-amber-500'
                            : isReserved
                            ? 'bg-amber-400'
                            : 'bg-emerald-500';

                          const statusText = isFaulty
                            ? 'معیوب'
                            : isPass
                            ? 'عبوری'
                            : isConflict
                            ? 'اشغال'
                            : isReserved
                            ? 'رزرو'
                            : 'آزاد';

                          const statusTextClass = isFaulty
                            ? 'text-red-600 dark:text-red-400'
                            : isPass
                            ? 'text-sky-700 dark:text-sky-300'
                            : isConflict
                            ? 'text-amber-700 dark:text-amber-300'
                            : isReserved
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-400';

                          return (
                            <button
                              key={node.id}
                              type="button"
                              disabled={isFaulty}
                              onClick={() => handleSelect(item)}
                              title={summary ? `${code} — ${summary}` : `${code} — ${statusText}`}
                              className={`flex min-h-[58px] flex-col justify-between rounded-xl border px-3 py-2 text-right transition-all ${cardStyle}`}
                            >
                              <div className="flex w-full items-center justify-between gap-1.5">
                                <span
                                  className={`font-code text-xs font-bold ${
                                    isSelected
                                      ? 'text-[var(--tamin-primary)]'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                  dir="ltr"
                                >
                                  {code}
                                </span>

                                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold ${statusTextClass}`}>
                                  {isSelected ? (
                                    <Check className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
                                  ) : (
                                    <>
                                      <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
                                      <span>{statusText}</span>
                                    </>
                                  )}
                                </span>
                              </div>

                              {summary ? (
                                <div className="mt-1 w-full truncate text-[10px] text-slate-600 dark:text-slate-400">
                                  {summary}
                                </div>
                              ) : (
                                <div className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">آماده اتصال</div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  آزاد
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-500" />
                  اتصال عبوری
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  اشغال‌شده
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  معیوب
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!required && normalizedValue && (
                  <button
                    type="button"
                    onClick={() => handleClear()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    حذف اتصال نود
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary h-8 rounded-lg px-4 text-xs font-semibold"
                >
                  بستن
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
