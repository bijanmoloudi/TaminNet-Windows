import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpLeft,
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  FileSpreadsheet,
  HardDrive,
  Network,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { FilterSelect } from '../components/FilterSelect';
import type {
  ProvincialGlobalAssetHit,
  ProvincialOverviewData,
  ProvincialSpecFilter,
  ProvincialSpecOptions,
  ProvincialSpecStatsResult,
} from '../types/taminnet';
import { formatBranchTitle, formatIpDisplay } from '../utils/format';
import { formatJalaliDateTime, toPersianDigits } from '../utils/jalali';

interface ProvincialOverviewViewProps {
  onSwitchToBranch: (branchId: number) => void;
  onNavigateSync: () => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type ScopeKey = 'ALL' | 'SUBORDINATE';
type AnalysisTab = 'specs' | 'search';

const SCOPE_OPTIONS: Array<{ key: ScopeKey; label: string }> = [
  { key: 'ALL', label: 'کل استان (اداره کل و شعب)' },
  { key: 'SUBORDINATE', label: 'فقط شعب تابعه' },
];

export function ProvincialOverviewView({
  onSwitchToBranch,
  onNavigateSync,
  onToast,
}: ProvincialOverviewViewProps) {
  const [scope, setScope] = useState<ScopeKey>('ALL');
  const [selectedBranchIds, setSelectedBranchIds] = useState<number[]>([]);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>('specs');
  const [data, setData] = useState<ProvincialOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [globalQuery, setGlobalQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ProvincialGlobalAssetHit[]>([]);

  // Provincial Technical Spec Stats Builder
  const [specFilter, setSpecFilter] = useState<ProvincialSpecFilter>({});
  const [specOptions, setSpecOptions] = useState<ProvincialSpecOptions>({
    categories: [],
    computerTypes: [],
    brands: [],
    cpuTypes: [],
    ramSizes: [],
    storageDetails: [],
    screenSizes: [],
    powerRatings: [],
    statuses: [],
  });
  const [specStats, setSpecStats] = useState<ProvincialSpecStatsResult | null>(null);
  const [specLoading, setSpecLoading] = useState(false);
  const [specExporting, setSpecExporting] = useState(false);
  const [showSpecItems, setShowSpecItems] = useState(false);

  const hasActiveSpecFilter = useMemo(
    () => Object.values(specFilter).some((v) => Boolean(v && v !== 'ALL')),
    [specFilter]
  );

  const clearSpecFilter = () => {
    setSpecFilter({});
    setSpecStats(null);
    setShowSpecItems(false);
  };

  const handleSpecCategoryChange = (nextCategory: string) => {
    const clean = nextCategory === 'ALL' ? undefined : nextCategory;
    setSpecFilter(clean ? { category: clean } : {});
    setShowSpecItems(false);
    if (clean) setAnalysisTab('specs');
  };

  const updateSpecField = (key: keyof ProvincialSpecFilter, value: string) => {
    setSpecFilter((prev) => ({
      ...prev,
      [key]: value === 'ALL' ? undefined : value,
    }));
  };

  const loadOverview = useCallback(
    async (targetScope: ScopeKey, branchIds: number[]) => {
      setLoading(true);
      try {
        const res = await api.getProvincialOverview(
          targetScope,
          branchIds.length > 0 ? branchIds : undefined
        );
        setData(res);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'خطا در دریافت نمای تجمیعی استان', 'error');
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    loadOverview(scope, selectedBranchIds);
  }, [scope, selectedBranchIds, loadOverview]);

  useEffect(() => {
    let cancelled = false;
    api
      .getProvincialSpecOptions(
        scope,
        selectedBranchIds.length > 0 ? selectedBranchIds : undefined,
        specFilter.category
      )
      .then((opts) => {
        if (!cancelled) setSpecOptions(opts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [scope, selectedBranchIds, specFilter.category]);

  useEffect(() => {
    if (!hasActiveSpecFilter) {
      setSpecStats(null);
      return;
    }
    let cancelled = false;
    setSpecLoading(true);
    api
      .getProvincialSpecStats(
        scope,
        selectedBranchIds.length > 0 ? selectedBranchIds : undefined,
        specFilter
      )
      .then((res) => {
        if (!cancelled) setSpecStats(res);
      })
      .catch((err) => {
        if (!cancelled) {
          onToast(err instanceof Error ? err.message : 'خطا در محاسبه آمار فنی استان', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setSpecLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, selectedBranchIds, specFilter, hasActiveSpecFilter, onToast]);

  const activeSpecDropdowns = useMemo(() => {
    const cat = specFilter.category || '';
    if (!cat) return [];
    const fields: Array<{
      key: keyof ProvincialSpecFilter;
      label: string;
      options: string[];
    }> = [];

    const addIfPresent = (key: keyof ProvincialSpecFilter, label: string, options: string[]) => {
      if (options.length > 0 || Boolean(specFilter[key])) {
        fields.push({ key, label, options });
      }
    };

    if (cat === 'کامپیوتر') {
      addIfPresent('computerType', 'همه انواع سیستم', specOptions.computerTypes);
      addIfPresent('cpuType', 'همه پردازنده‌ها', specOptions.cpuTypes);
      addIfPresent('ramSize', 'همه رم‌ها', specOptions.ramSizes);
      addIfPresent('storageDetails', 'همه حافظه‌ها', specOptions.storageDetails);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    } else if (cat === 'مانیتور') {
      addIfPresent('screenSize', 'همه سایزهای نمایشگر', specOptions.screenSizes);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    } else if (cat === 'یو‌پی‌اس' || cat === 'UPS') {
      addIfPresent('powerRating', 'همه توان‌ها', specOptions.powerRatings);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    } else if (cat === 'موبایل و تبلت' || cat === 'تبلت و لپ‌تاپ') {
      addIfPresent('computerType', 'همه انواع', specOptions.computerTypes);
      addIfPresent('cpuType', 'همه پردازنده‌ها', specOptions.cpuTypes);
      addIfPresent('ramSize', 'همه رم‌ها', specOptions.ramSizes);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    } else if (cat === 'ذخیره‌ساز' || cat === 'ذخیره‌سازی و درایو اکسترنال') {
      addIfPresent('computerType', 'همه انواع', specOptions.computerTypes);
      addIfPresent('storageDetails', 'همه ظرفیت‌ها', specOptions.storageDetails);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    } else if (cat === 'نظارتی' || cat === 'صوتی، تصویری و نظارتی') {
      addIfPresent('computerType', 'همه انواع', specOptions.computerTypes);
      addIfPresent('screenSize', 'همه سایزها', specOptions.screenSizes);
      addIfPresent('storageDetails', 'همه حافظه‌ها', specOptions.storageDetails);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    } else {
      addIfPresent('computerType', 'همه انواع', specOptions.computerTypes);
      addIfPresent('brand', 'همه برندها', specOptions.brands);
    }

    addIfPresent('status', 'همه وضعیت‌ها', specOptions.statuses);
    return fields;
  }, [specFilter, specOptions]);

  useEffect(() => {
    const clean = globalQuery.trim();
    if (clean.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.searchProvincialAssets(
          clean,
          selectedBranchIds.length > 0 ? selectedBranchIds : undefined,
          scope
        );
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [globalQuery, selectedBranchIds, scope]);

  const allVisibleIds = useMemo(() => (data?.branches || []).map((b) => b.branchId), [data]);
  const selectedSet = useMemo(() => new Set(selectedBranchIds), [selectedBranchIds]);
  const allChecked = allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedSet.has(id));

  const handleToggleBranch = (branchId: number) => {
    setSelectedBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };

  const handleToggleAll = () => {
    if (allChecked || selectedBranchIds.length > 0) {
      setSelectedBranchIds([]);
    } else {
      setSelectedBranchIds(allVisibleIds);
    }
  };

  const handleChangeScope = (nextScope: ScopeKey) => {
    setScope(nextScope);
    setSelectedBranchIds([]);
  };

  const handleDownloadProvincialExcel = async () => {
    setExporting(true);
    try {
      await api.downloadProvincialReport(
        scope,
        selectedBranchIds.length > 0 ? selectedBranchIds : undefined
      );
      onToast(
        selectedBranchIds.length > 0
          ? `گزارش اکسل تجمیعی برای ${toPersianDigits(selectedBranchIds.length)} واحد انتخاب‌شده دانلود شد.`
          : 'گزارش اکسل تجمیعی استان با موفقیت دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل تجمیعی', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadSpecExcel = async () => {
    setSpecExporting(true);
    try {
      await api.downloadProvincialSpecReport(
        scope,
        selectedBranchIds.length > 0 ? selectedBranchIds : undefined,
        specFilter
      );
      onToast('گزارش اکسل آمار فنی تجهیزات استان با موفقیت دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل آمار فنی', 'error');
    } finally {
      setSpecExporting(false);
    }
  };

  const totals = data?.totals;
  const totalCategoryAssets = useMemo(
    () => (data?.categoryTotals || []).reduce((acc, c) => acc + c.count, 0),
    [data]
  );

  return (
    <div className="space-y-6">
      {/* Header & Primary Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">نمای تجمیعی استان</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            پایش یکپارچه آمار تجهیزات، پرسنل، شبکه و وضعیت ارسال شبانه شعب استان
            {data?.hqNativeBranchCode ? ` · کد اداره کل: ${toPersianDigits(data.hqNativeBranchCode)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-tour="provincial-controls">
          {/* Scope Segmented Control */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleChangeScope(opt.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  scope === opt.key
                    ? 'bg-white text-[var(--tamin-primary)] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadOverview(scope, selectedBranchIds)}
            disabled={loading}
            className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            بروزرسانی
          </button>

          <button
            type="button"
            onClick={onNavigateSync}
            className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
          >
            <CloudDownload className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
            دریافت FTP شعب
          </button>

          <button
            type="button"
            onClick={handleDownloadProvincialExcel}
            disabled={exporting || !data || data.branches.length === 0}
            className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exporting
              ? 'در حال تولید...'
              : selectedBranchIds.length > 0
                ? `اکسل تجمیعی (${toPersianDigits(selectedBranchIds.length)} واحد)`
                : 'گزارش اکسل تجمیعی'}
          </button>
        </div>
      </div>

      {/* Multi-Branch Active Selection Banner */}
      {selectedBranchIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tamin-primary)]/30 bg-[var(--tamin-primary-soft)] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[var(--tamin-primary)]">
            <CheckSquare className="h-4 w-4 shrink-0" />
            <span>
              {toPersianDigits(selectedBranchIds.length)} واحد از جدول انتخاب شده است — تمام آمارها، جستجو و خروجی اکسل بر اساس واحدهای منتخب محاسبه می‌شود.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedBranchIds([])}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--tamin-primary)]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:bg-slate-50 dark:bg-slate-900 whitespace-nowrap"
          >
            <X className="h-3 w-3" />
            لغو انتخاب و نمایش همه
          </button>
        </div>
      )}

      {/* Unified Executive KPI Bar (Single clean hairline-divided surface) */}
      <section className="surface-panel overflow-hidden rounded-xl" data-tour="provincial-kpis">
        <div className="grid grid-cols-2 divide-y divide-slate-200/80 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0 lg:divide-x-reverse dark:divide-slate-800">
          <div className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>تعداد واحدها</span>
              <Building2 className="h-4 w-4 text-[var(--tamin-primary)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(totals?.branchCount ?? 0)}</div>
            <div className="mt-1 text-[11px] text-slate-500">
              {selectedBranchIds.length > 0 ? 'واحد انتخاب‌شده' : 'واحد در دامنه'}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>کل تجهیزات</span>
              <HardDrive className="h-4 w-4 text-[var(--tamin-primary)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(totals?.totalAssets ?? 0)}</div>
            <div className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              فعال: {toPersianDigits(totals?.activeAssets ?? 0)}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>موجود در انبار</span>
              <HardDrive className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(totals?.storageAssets ?? 0)}</div>
            <div className="mt-1 text-[11px] text-slate-500">آماده تخصیص</div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>تیکت‌های باز</span>
              <Wrench className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(totals?.openTickets ?? 0)}</div>
            <div className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
              در تعمیر: {toPersianDigits(totals?.repairAssets ?? 0)}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>کل پرسنل</span>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(totals?.totalEmployees ?? 0)}</div>
            <div className="mt-1 text-[11px] text-slate-500">ثبت‌شده در دامنه</div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>پورت فعال شبکه</span>
              <Network className="h-4 w-4 text-teal-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(totals?.activeNodes ?? 0)}</div>
            <div className="mt-1 text-[11px] text-slate-500">
              از {toPersianDigits(totals?.totalNodes ?? 0)} پورت کل
            </div>
          </div>
        </div>
      </section>

      {/* Primary Focus: Full-Width Provincial Comparison & Health Table */}
      <section className="surface-panel overflow-hidden rounded-xl" data-tour="provincial-table">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold">جدول مقایسه‌ای اداره کل و شعب استان</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              برای آمارگیری و خروجی اکسل ترکیبی، یک یا چند واحد را با تیک کنار هر ردیف انتخاب کنید.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {selectedBranchIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedBranchIds([])}
                className="font-semibold text-[var(--tamin-primary)] hover:underline"
              >
                لغو انتخاب ({toPersianDigits(selectedBranchIds.length)})
              </button>
            )}
            <span className="font-semibold text-slate-500 tabular-nums">
              {toPersianDigits(data?.branches.length ?? 0)} واحد
            </span>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">در حال محاسبه آمار تجمیعی استان...</div>
        ) : !data || data.branches.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            واحدی در این دامنه ثبت نشده است. از بخش «همگام‌سازی و FTP» اطلاعات شعب تابعه را دریافت کنید.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <th className="w-10 px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={handleToggleAll}
                      aria-label="انتخاب همه واحدها"
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-[var(--tamin-primary)]"
                    />
                  </th>
                  <th className="px-3.5 py-3 whitespace-nowrap">کد و نام واحد / شعبه</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">کل اموال</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">فعال</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">انبار</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">تعمیر</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">پرسنل</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">پورت فعال</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">تیکت باز</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">استقرار</th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">نسخه</th>
                  <th className="px-2.5 py-3 whitespace-nowrap">آخرین تغییر داده</th>
                  <th className="px-2.5 py-3 whitespace-nowrap">آخرین ارسال شبانه</th>
                  <th className="px-3.5 py-3 text-left whitespace-nowrap">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.branches.map((b) => {
                  const isChecked = selectedSet.has(b.branchId);
                  const nowMs = Date.now();
                  const syncAgeHours = b.lastFtpSyncAt ? (nowMs - b.lastFtpSyncAt) / 3600_000 : null;
                  const syncHealth: 'native' | 'fresh' | 'warn' | 'stale' = b.isNativeHq
                    ? 'native'
                    : syncAgeHours === null
                      ? 'stale'
                      : syncAgeHours <= 36
                        ? 'fresh'
                        : syncAgeHours <= 24 * 7
                          ? 'warn'
                          : 'stale';
                  const isOutdatedVersion = (() => {
                    if (!b.appVersion || !data.hqAppVersion) return false;
                    const pa = b.appVersion.split('.').map((n) => parseInt(n, 10) || 0);
                    const pb = data.hqAppVersion.split('.').map((n) => parseInt(n, 10) || 0);
                    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
                      if ((pa[i] || 0) < (pb[i] || 0)) return true;
                      if ((pa[i] || 0) > (pb[i] || 0)) return false;
                    }
                    return false;
                  })();
                  const displayTitle = formatBranchTitle(b.branchName);
                  const showCitySubtext = Boolean(
                    b.city && !displayTitle.includes(b.city.trim())
                  );
                  return (
                    <tr
                      key={b.branchId}
                      className={`transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                        isChecked ? 'bg-[var(--tamin-primary-soft)]/50' : ''
                      }`}
                    >
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleBranch(b.branchId)}
                          aria-label={`انتخاب ${displayTitle}`}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-[var(--tamin-primary)]"
                        />
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span className="font-persian font-bold text-[var(--tamin-primary)] tabular-nums">
                            {toPersianDigits(b.branchCode)}
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {displayTitle}
                          </span>
                        </div>
                        {showCitySubtext && (
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            شهرستان {b.city}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-3 text-center font-bold tabular-nums">
                        {toPersianDigits(b.totalAssets)}
                      </td>
                      <td className="px-2.5 py-3 text-center font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {toPersianDigits(b.activeAssets)}
                      </td>
                      <td className="px-2.5 py-3 text-center tabular-nums text-slate-600 dark:text-slate-300">
                        {toPersianDigits(b.storageAssets)}
                      </td>
                      <td className="px-2.5 py-3 text-center tabular-nums text-amber-700 dark:text-amber-400">
                        {toPersianDigits(b.repairAssets)}
                      </td>
                      <td className="px-2.5 py-3 text-center tabular-nums">{toPersianDigits(b.totalEmployees)}</td>
                      <td className="px-2.5 py-3 text-center tabular-nums">
                        {toPersianDigits(b.activeNodes)} / {toPersianDigits(b.totalNodes)}
                      </td>
                      <td className="px-2.5 py-3 text-center tabular-nums">
                        <span
                          className={
                            b.openTickets > 0
                              ? 'font-bold text-red-600 dark:text-red-400'
                              : 'text-slate-400'
                          }
                        >
                          {toPersianDigits(b.openTickets)}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 text-center whitespace-nowrap">
                        {b.storageMode === 'SHARED_SMB' ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            سرور ۱۶
                          </span>
                        ) : b.storageMode === 'PORTABLE' || b.storageMode === 'APPDATA' ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            محلی
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="font-code px-2.5 py-3 text-center text-[11px] whitespace-nowrap">
                        {b.appVersion ? (
                          <span
                            title={
                              isOutdatedVersion
                                ? `نسخه قدیمی‌تر از نسخه فعلی اداره کل (v${data.hqAppVersion})`
                                : 'هم‌نسخه و به‌روز'
                            }
                            className={
                              isOutdatedVersion
                                ? 'font-bold text-amber-700 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }
                          >
                            v{b.appVersion}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-2.5 py-3 text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {b.lastDataChangedAt ? formatJalaliDateTime(b.lastDataChangedAt) : '—'}
                      </td>
                      <td className="px-2.5 py-3 text-[11px] tabular-nums whitespace-nowrap">
                        {syncHealth === 'native' ? (
                          <span className="text-slate-500">بومی اداره کل</span>
                        ) : b.lastFtpSyncAt ? (
                          <span
                            title={
                              syncHealth === 'fresh'
                                ? 'ارسال شبانه منظم (کمتر از ۳۶ ساعت پیش)'
                                : syncHealth === 'warn'
                                  ? 'تأخیر در ارسال شبانه (بین ۲ تا ۷ روز)'
                                  : 'بیش از ۷ روز بدون ارسال شبانه — نیاز به بررسی سرور ۱۶ شعبه'
                            }
                            className={`inline-flex items-center gap-1.5 font-medium ${
                              syncHealth === 'fresh'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : syncHealth === 'warn'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'font-bold text-red-600 dark:text-red-400'
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                syncHealth === 'fresh'
                                  ? 'bg-emerald-500'
                                  : syncHealth === 'warn'
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                              }`}
                            />
                            {formatJalaliDateTime(b.lastFtpSyncAt)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
                            <span className="h-2 w-2 rounded-full bg-red-500" />
                            ارسال نشده
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-left">
                        <button
                          type="button"
                          onClick={() => onSwitchToBranch(b.branchId)}
                          className="btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap"
                        >
                          مشاهده
                          <ArrowUpLeft className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Analytical Workbench: Tabbed Technical Stats / Global Search (8 cols) + Category Breakdown (4 cols) */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12" data-tour="provincial-workbench">
        {/* Right 8 cols: Unified Tabbed Analysis & Search Workbench */}
        <section className="surface-panel flex flex-col rounded-xl p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setAnalysisTab('specs')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  analysisTab === 'specs'
                    ? 'bg-white text-[var(--tamin-primary)] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                آمارگیری و گزارش فنی
              </button>
              <button
                type="button"
                onClick={() => setAnalysisTab('search')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  analysisTab === 'search'
                    ? 'bg-white text-[var(--tamin-primary)] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                جستجوی سراسری تجهیزات
              </button>
            </div>

            {analysisTab === 'specs' && hasActiveSpecFilter && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={clearSpecFilter}
                  className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  پاک‌سازی
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSpecExcel}
                  disabled={specExporting || specLoading || !specStats || specStats.totalMatched === 0}
                  className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {specExporting ? 'در حال تولید...' : 'خروجی اکسل آمار فنی'}
                </button>
              </div>
            )}
          </div>

          {analysisTab === 'specs' ? (
            <div className="mt-4 flex-1 space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                دسته‌بندی و مشخصات فنی (مانند سایز نمایشگر، رم، پردازنده یا توان یو‌پی‌اس) را انتخاب کنید تا آمار دقیق به تفکیک هر واحد و خروجی اکسل تولید شود.
              </p>

              {/* Dynamic Technical Filter Dropdowns */}
              <div className="flex flex-wrap items-center gap-2">
                <FilterSelect
                  size="md"
                  value={specFilter.category || 'ALL'}
                  onChange={handleSpecCategoryChange}
                  allLabel="انتخاب دسته‌بندی تجهیز (کامپیوتر، مانیتور، یو‌پی‌اس...)"
                  options={specOptions.categories}
                  active={Boolean(specFilter.category)}
                />

                {activeSpecDropdowns.map((field) => {
                  const currentVal = specFilter[field.key] || 'ALL';
                  return (
                    <FilterSelect
                      key={field.key}
                      size="md"
                      value={currentVal}
                      onChange={(val) => updateSpecField(field.key, val)}
                      allLabel={field.label}
                      options={field.options}
                      active={currentVal !== 'ALL'}
                    />
                  );
                })}
              </div>

              {!hasActiveSpecFilter ? (
                <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400 dark:border-slate-800">
                  برای مشاهده گزارش تفکیکی استان، یک دسته‌بندی از لیست بالا یا ستون «توزیع دسته‌بندی» انتخاب کنید.
                </div>
              ) : (
                <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                  {specLoading ? (
                    <div className="py-6 text-center text-xs text-slate-500">در حال محاسبه آمار فنی در سطح استان...</div>
                  ) : !specStats || specStats.totalMatched === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      تجهیزی مطابق با ترکیب فیلتر فنی انتخاب‌شده در این دامنه ثبت نشده است.
                    </div>
                  ) : (
                    <>
                      {/* Compact Result Summary Strip */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                          <div>
                            <span className="text-slate-500">مجموع منطبق: </span>
                            <span className="text-sm font-extrabold text-[var(--tamin-primary)] tabular-nums">
                              {toPersianDigits(specStats.totalMatched)} دستگاه
                            </span>
                            <span className="mr-1.5 text-slate-500">
                              (در {toPersianDigits(specStats.matchedBranchCount)} واحد)
                            </span>
                          </div>
                          <div className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                            فعال: <span className="font-bold">{toPersianDigits(specStats.activeMatched)}</span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                            انبار: <span className="font-bold">{toPersianDigits(specStats.storageMatched)}</span>
                          </div>
                          <div className="text-amber-700 dark:text-amber-400 tabular-nums">
                            در تعمیر: <span className="font-bold">{toPersianDigits(specStats.repairMatched)}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowSpecItems((v) => !v)}
                          className="inline-flex items-center gap-1 font-semibold text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                        >
                          {showSpecItems ? (
                            <>
                              بستن لیست ریز تجهیزات
                              <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              مشاهده ریز تجهیزات ({toPersianDigits(specStats.totalMatched)})
                              <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      </div>

                      {/* Per-Branch Breakdown Table */}
                      <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
                        <table className="w-full border-collapse text-right text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                              <th className="px-3.5 py-2.5">کد و نام واحد / شعبه</th>
                              <th className="px-3 py-2.5 text-center">تعداد منطبق</th>
                              <th className="px-3 py-2.5 text-center">فعال</th>
                              <th className="px-3 py-2.5 text-center">انبار</th>
                              <th className="px-3 py-2.5 text-center">تعمیر</th>
                              <th className="px-3.5 py-2.5 text-left">ورود</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {specStats.byBranch.map((row) => (
                              <tr key={row.branchId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="px-3.5 py-2.5 font-semibold">
                                  <span className="font-persian ml-1.5 font-bold text-[var(--tamin-primary)] tabular-nums">
                                    {toPersianDigits(row.branchCode)}
                                  </span>
                                  {formatBranchTitle(row.branchName)}
                                </td>
                                <td className="px-3 py-2.5 text-center font-extrabold text-[var(--tamin-primary)] tabular-nums">
                                  {toPersianDigits(row.count)}
                                </td>
                                <td className="px-3 py-2.5 text-center font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                                  {toPersianDigits(row.activeCount)}
                                </td>
                                <td className="px-3 py-2.5 text-center tabular-nums text-slate-600 dark:text-slate-300">
                                  {toPersianDigits(row.storageCount)}
                                </td>
                                <td className="px-3 py-2.5 text-center tabular-nums text-amber-700 dark:text-amber-400">
                                  {toPersianDigits(row.repairCount)}
                                </td>
                                <td className="px-3.5 py-2.5 text-left">
                                  <button
                                    type="button"
                                    onClick={() => onSwitchToBranch(row.branchId)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                                  >
                                    ورود
                                    <ArrowUpLeft className="h-3 w-3" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Collapsible Detailed Asset List */}
                      {showSpecItems && (
                        <div className="space-y-2">
                          {specStats.itemsTruncated && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400">
                              برای سرعت بیشتر، {toPersianDigits(specStats.items.length)} ردیف اول نمایش داده شده است. فهرست کامل در فایل «خروجی اکسل آمار فنی» قرار دارد.
                            </p>
                          )}
                          <div className="max-h-72 overflow-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
                            <table className="w-full border-collapse text-right text-xs">
                              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900">
                                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                                  <th className="px-3 py-2">واحد / شعبه</th>
                                  <th className="px-3 py-2">کد اموال</th>
                                  <th className="px-3 py-2">شرح و مشخصات فنی</th>
                                  <th className="px-3 py-2">تحویل‌گیرنده / واحد</th>
                                  <th className="px-3 py-2">وضعیت</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {specStats.items.map((it) => {
                                  const specText = [
                                    it.computerType,
                                    it.cpuType,
                                    it.ramSize ? `RAM ${it.ramSize}` : '',
                                    it.storageDetails,
                                    it.screenSize,
                                    it.powerRating,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ');
                                  return (
                                    <tr key={`${it.branchId}-${it.assetId}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                      <td className="px-3 py-2 font-medium whitespace-nowrap">
                                        {formatBranchTitle(it.branchName)}{' '}
                                        <span className="font-persian text-[11px] text-slate-500 tabular-nums">
                                          ({toPersianDigits(it.branchCode)})
                                        </span>
                                      </td>
                                      <td className="font-code px-3 py-2 font-bold text-[var(--tamin-primary)] whitespace-nowrap" dir="ltr">
                                        {it.assetCode}
                                      </td>
                                      <td className="px-3 py-2">
                                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                                          {[it.brand, it.model].filter(Boolean).join(' ') || it.category}
                                        </div>
                                        {specText && (
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{specText}</div>
                                        )}
                                      </td>
                                      <td className="px-3 py-2">
                                        {[it.currentEmployeeName, it.currentLocationName].filter(Boolean).join(' · ') || '—'}
                                      </td>
                                      <td className="px-3 py-2 whitespace-nowrap">{it.status}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 flex-1 space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  placeholder="جستجو بر اساس کد اموال، سریال، IP، نام کامپیوتر، برند، مدل، مشخصات فنی یا همکار..."
                  className="input-field h-10 w-full rounded-lg pl-4 pr-10 text-sm"
                />
              </div>

              {globalQuery.trim().length < 2 ? (
                <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400 dark:border-slate-800">
                  حداقل ۲ کاراکتر وارد کنید تا جستجو در میان تمام تجهیزات{' '}
                  {selectedBranchIds.length > 0
                    ? `${toPersianDigits(selectedBranchIds.length)} واحد انتخاب‌شده`
                    : 'کل استان'}{' '}
                  انجام شود.
                </div>
              ) : searching ? (
                <div className="py-6 text-center text-xs text-slate-500">در حال جستجو در کل استان...</div>
              ) : searchResults.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  تجهیزی با عبارت «{globalQuery.trim()}» در دامنه انتخابی یافت نشد.
                </p>
              ) : (
                <div className="max-h-80 overflow-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
                  <table className="w-full border-collapse text-right text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900">
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 dark:border-slate-800">
                        <th className="px-3 py-2">واحد / شعبه</th>
                        <th className="px-3 py-2">کد اموال</th>
                        <th className="px-3 py-2">تجهیز و مشخصات</th>
                        <th className="px-3 py-2">تحویل‌گیرنده / واحد</th>
                        <th className="px-3 py-2">شبکه / IP</th>
                        <th className="px-3 py-2 text-left">ورود</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {searchResults.map((hit) => {
                        const specsLine = [
                          hit.computerType,
                          hit.cpuType,
                          hit.ramSize ? `RAM ${hit.ramSize}` : '',
                          hit.screenSize,
                          hit.powerRating,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <tr key={`${hit.branchId}-${hit.assetId}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                              {formatBranchTitle(hit.branchName)}{' '}
                              <span className="font-persian text-[11px] text-slate-500 tabular-nums">
                                ({toPersianDigits(hit.branchCode)})
                              </span>
                            </td>
                            <td className="font-code px-3 py-2.5 font-bold text-[var(--tamin-primary)] whitespace-nowrap" dir="ltr">
                              {hit.assetCode}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {[hit.category, hit.brand, hit.model].filter(Boolean).join(' · ')}
                              </div>
                              {specsLine && (
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {specsLine}
                                </div>
                              )}
                              {hit.serialNumber && (
                                <div className="font-code text-[11px] text-slate-500" dir="ltr">
                                  S/N: {hit.serialNumber}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {[hit.currentEmployeeName, hit.currentLocationName].filter(Boolean).join(' · ') || '—'}
                            </td>
                            <td className="font-code px-3 py-2.5 text-slate-600 dark:text-slate-300" dir="ltr">
                              {[hit.ipAddress ? formatIpDisplay(hit.ipAddress) : '', hit.hostName]
                                .filter(Boolean)
                                .join(' | ') || '—'}
                            </td>
                            <td className="px-3 py-2.5 text-left">
                              <button
                                type="button"
                                onClick={() => onSwitchToBranch(hit.branchId)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                              >
                                ورود
                                <ArrowUpLeft className="h-3 w-3" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Left 4 cols: Category Distribution */}
        <section className="surface-panel flex flex-col rounded-xl p-5 lg:col-span-4">
          <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
            <h3 className="text-sm font-bold">
              {selectedBranchIds.length > 0 ? 'توزیع دسته‌بندی واحدهای منتخب' : 'توزیع دسته‌بندی تجهیزات استان'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              با کلیک روی هر دسته، آمار تفکیکی آن نمایش داده می‌شود.
            </p>
          </div>

          <div className="mt-4 flex-1 space-y-2.5">
            {!data || data.categoryTotals.length === 0 ? (
              <div className="flex h-full min-h-[140px] items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                هنوز تجهیزی ثبت نشده است.
              </div>
            ) : (
              data.categoryTotals.map((cat) => {
                const maxVal = data.categoryTotals[0]?.count || 1;
                const pctBar = Math.max(5, Math.round((cat.count / maxVal) * 100));
                const sharePct =
                  totalCategoryAssets > 0 ? Math.round((cat.count / totalCategoryAssets) * 100) : 0;
                const isSelectedCat = specFilter.category === cat.category;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    onClick={() => handleSpecCategoryChange(isSelectedCat ? 'ALL' : cat.category)}
                    className={`block w-full space-y-1.5 rounded-lg px-2.5 py-2 text-right transition-colors ${
                      isSelectedCat
                        ? 'bg-[var(--tamin-primary-soft)]'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`truncate font-medium ${
                          isSelectedCat
                            ? 'font-bold text-[var(--tamin-primary)]'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {cat.category}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        <strong className="font-bold text-slate-900 dark:text-white">
                          {toPersianDigits(cat.count)}
                        </strong>
                        <span className="mr-1.5 text-[11px] text-slate-400">
                          ({toPersianDigits(sharePct)}٪)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-[var(--tamin-primary)]"
                        style={{ width: `${pctBar}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
