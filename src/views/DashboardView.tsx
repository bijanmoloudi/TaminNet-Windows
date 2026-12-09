import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  HardDrive,
  Network,
  Package,
  Plus,
  Usb,
  Users,
  Wrench,
} from 'lucide-react';
import { AssetIcon } from '../components/AssetIcon';
import type { Asset, Branch, DashboardSummary, Employee } from '../types/taminnet';
import { buildAssetDisplayTitle, formatBranchTitle, resolveBranchItOfficer } from '../utils/format';
import { formatJalali, toPersianDigits } from '../utils/jalali';

interface DashboardViewProps {
  branch: Branch;
  assets: Asset[];
  employees: Employee[];
  summary: DashboardSummary | null;
  loading: boolean;
  onNavigate: (tab: string) => void;
}

export function DashboardView({
  branch,
  assets,
  employees,
  summary,
  loading,
  onNavigate,
}: DashboardViewProps) {
  const effectiveItOfficer = resolveBranchItOfficer(branch.itOfficerName, employees);
  const assetLookup = useMemo(() => {
    const byId = new Map<number, Asset>();
    const byCode = new Map<string, Asset>();
    assets.forEach((a) => {
      byId.set(a.id, a);
      if (a.assetCode) byCode.set(a.assetCode.trim().toLowerCase(), a);
    });
    return { byId, byCode };
  }, [assets]);

  const resolveAsset = (assetId?: number | null, assetCode?: string | null): Asset | undefined => {
    if (assetId && assetLookup.byId.has(assetId)) return assetLookup.byId.get(assetId);
    const code = (assetCode || '').trim().toLowerCase();
    return code ? assetLookup.byCode.get(code) : undefined;
  };
  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="surface-panel h-28 animate-pulse rounded-xl p-5" />
          ))}
        </div>
        <div className="surface-panel h-64 animate-pulse rounded-xl p-5" />
      </div>
    );
  }

  const s = summary || {
    totalAssets: 0,
    activeAssets: 0,
    inRepairAssets: 0,
    storageAssets: 0,
    decommissionedAssets: 0,
    totalEmployees: 0,
    totalLocations: 0,
    openTickets: 0,
    totalPorts: 0,
    activePorts: 0,
    reservedPorts: 0,
    lowStockConsumables: 0,
    inStockConsumables: 0,
    faultyConsumables: 0,
    categoryCounts: [],
    recentTransfers: [],
    recentTickets: [],
    ipConflicts: [],
  };
  const ipConflicts = s.ipConflicts || [];
  const inStockConsumables = s.inStockConsumables ?? s.lowStockConsumables ?? 0;
  const faultyConsumables = s.faultyConsumables ?? 0;
  const hasOperationalAlerts = s.openTickets > 0 || ipConflicts.length > 0 || faultyConsumables > 0;

  const portUsagePct = s.totalPorts > 0 ? Math.round((s.activePorts / s.totalPorts) * 100) : 0;

  const isFreshBranch = s.totalAssets === 0 && s.totalEmployees === 0;

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">نمای کلی شعبه</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {[
              branch.orgTitle,
              formatBranchTitle(branch.branchName),
              `کد ${toPersianDigits(branch.branchCode)}`,
              effectiveItOfficer ? `مسئول IT: ${effectiveItOfficer}` : '',
            ]
              .filter(Boolean)
              .join(' | ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isFreshBranch && (
            <button
              type="button"
              onClick={() => onNavigate('assets')}
              className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              ثبت تجهیز جدید
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('sync')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Usb className="h-4 w-4 text-[var(--tamin-primary)]" />
            همگام‌سازی USB
          </button>
        </div>
      </div>

      {/* Operational Summary Alert Banner */}
      {hasOperationalAlerts && (
        <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border-amber-200/80 px-4 py-3 dark:border-amber-900/50">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              خلاصه هشدارهای عملیاتی:
            </span>
            {s.openTickets > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('maintenance')}
                className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <Wrench className="h-3.5 w-3.5" />
                {toPersianDigits(s.openTickets)} تیکت باز تعمیرات
              </button>
            )}
            {ipConflicts.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('network')}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <Network className="h-3.5 w-3.5" />
                {toPersianDigits(ipConflicts.length)} تداخل IP در شبکه
              </button>
            )}
            {faultyConsumables > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('consumables')}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Package className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                {toPersianDigits(faultyConsumables)} قطعه مصرفی خراب / اسقاط ({toPersianDigits(inStockConsumables)} در انبار)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Real-Time IP Conflict Alert Banner */}
      {ipConflicts.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 dark:border-red-900/60 dark:bg-red-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>هشدار تداخل نشانی IP ({toPersianDigits(ipConflicts.length)} مورد)</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('network')}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              بررسی در شبکه و پچ‌پنل
            </button>
          </div>
          <div className="mt-2.5 space-y-1.5 text-xs text-red-800 dark:text-red-200">
            {ipConflicts.slice(0, 5).map((c) => (
              <div key={c.ip} className="flex flex-wrap items-center gap-2">
                <span className="font-code rounded bg-red-100 px-2 py-0.5 font-bold dark:bg-red-900/50">
                  {c.ip}
                </span>
                <span>← {c.items.join(' | ')}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Start Card for Fresh Branch */}
      {isFreshBranch && (
        <div className="surface-panel rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold">شروع سریع راه‌اندازی {formatBranchTitle(branch.branchName)}</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                برای شروع، پرسنل یا اولین تجهیز شعبه را ثبت کنید.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('assets')}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                ثبت تجهیز
              </button>
              <button
                type="button"
                onClick={() => onNavigate('people')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Users className="h-4 w-4" />
                ثبت پرسنل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="dashboard-kpis">
        <button
          type="button"
          onClick={() => onNavigate('assets')}
          className="surface-panel rounded-xl p-5 text-right transition-colors hover:border-[var(--tamin-primary)]"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>کل اموال و تجهیزات</span>
            <HardDrive className="h-4 w-4 text-[var(--tamin-primary)]" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(s.totalAssets)}</div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {`تحویل‌شده ${toPersianDigits(s.activeAssets)} | انبار ${toPersianDigits(s.storageAssets)} | تعمیر ${toPersianDigits(s.inRepairAssets)} | اسقاطی ${toPersianDigits(s.decommissionedAssets)}`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('network')}
          className="surface-panel rounded-xl p-5 text-right transition-colors hover:border-[var(--tamin-primary)]"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>پورت‌های پچ‌پنل شبکه</span>
            <Network className="h-4 w-4 text-[var(--tamin-secondary)]" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">
            {toPersianDigits(s.activePorts)}{' '}
            <span className="text-sm font-normal text-slate-500">از {toPersianDigits(s.totalPorts)}</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {`بهره‌برداری ${toPersianDigits(portUsagePct)}٪ | رزرو ${toPersianDigits(s.reservedPorts)}`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('maintenance')}
          className="surface-panel rounded-xl p-5 text-right transition-colors hover:border-[var(--tamin-primary)]"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>تیکت‌های باز تعمیرات</span>
            <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(s.openTickets)}</div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {s.openTickets > 0 ? 'نیازمند پیگیری واحد فناوری' : 'تیکت باز ثبت نشده است'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('people')}
          className="surface-panel rounded-xl p-5 text-right transition-colors hover:border-[var(--tamin-primary)]"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>پرسنل و انبار مصرفی</span>
            <Users className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{toPersianDigits(s.totalEmployees)}</div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {`واحدها ${toPersianDigits(s.totalLocations)} | موجود در انبار مصرفی ${toPersianDigits(inStockConsumables)}${faultyConsumables > 0 ? ` | خراب ${toPersianDigits(faultyConsumables)}` : ''}`}
          </div>
        </button>
      </div>

      {/* Category Breakdown + Quick Operational Queues (Uniform Height Cards with Internal Scroll) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Category Distribution */}
        <div className="surface-panel flex h-[340px] flex-col rounded-xl p-5">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-[1.14rem] font-semibold">توزیع تجهیزات بر اساس دسته</h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {toPersianDigits(s.totalAssets)} قلم
            </span>
          </div>

          {s.categoryCounts.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز تجهیزی برای این شعبه ثبت نشده است.
            </div>
          ) : (
            <div className="mt-4 flex-1 min-h-0 space-y-3.5 overflow-y-auto pl-1">
              {s.categoryCounts.map((c) => {
                const pct = s.totalAssets > 0 ? Math.round((c.count / s.totalAssets) * 100) : 0;
                return (
                  <div key={c.category}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <AssetIcon category={c.category} className="h-3.5 w-3.5" />
                        <span>{c.category}</span>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {toPersianDigits(c.count)} | {toPersianDigits(pct)}٪
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: 'var(--tamin-primary)' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Transfers */}
        <div className="surface-panel flex h-[340px] flex-col rounded-xl p-5">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-[1.14rem] font-semibold">آخرین نقل‌وانتقال‌های اموال</h3>
            <ArrowLeftRight className="h-4 w-4 text-slate-400" />
          </div>

          {s.recentTransfers.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
              تاریخچه نقل‌وانتقالی ثبت نشده است.
            </div>
          ) : (
            <div className="mt-2 flex-1 min-h-0 divide-y divide-slate-100 overflow-y-auto pl-1 dark:divide-slate-800/80">
              {s.recentTransfers.map((tr) => {
                const matched = resolveAsset(tr.assetId, tr.assetCode);
                const deviceTitle = matched ? buildAssetDisplayTitle(matched) : '';
                return (
                  <div key={tr.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <AssetIcon
                          category={matched?.category}
                          computerType={matched?.computerType}
                          className="h-3.5 w-3.5"
                        />
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {deviceTitle || tr.assetCode}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {formatJalali(tr.transferDate)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="truncate">
                        {[tr.toEmployeeName || tr.toLocation || 'انبار', tr.transferReason].filter(Boolean).join(' · ')}
                      </span>
                      {deviceTitle && (
                        <span className="font-code shrink-0 text-[10px] font-semibold text-[var(--tamin-primary)]" dir="ltr">
                          {tr.assetCode}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Maintenance Tickets */}
        <div className="surface-panel flex h-[340px] flex-col rounded-xl p-5">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-[1.14rem] font-semibold">آخرین تیکت‌های تعمیرات</h3>
            <Wrench className="h-4 w-4 text-slate-400" />
          </div>

          {s.recentTickets.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
              تیکت تعمیراتی ثبت نشده است.
            </div>
          ) : (
            <div className="mt-2 flex-1 min-h-0 divide-y divide-slate-100 overflow-y-auto pl-1 dark:divide-slate-800/80">
              {s.recentTickets.map((tk) => {
                const matched = resolveAsset(tk.assetId, tk.assetCode);
                const deviceTitle = tk.assetTitle || (matched ? buildAssetDisplayTitle(matched) : '');
                const statusColor =
                  tk.status === 'تکمیل شده'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : tk.status === 'در حال تعمیر'
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-amber-700 dark:text-amber-400';
                return (
                  <div key={tk.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <AssetIcon
                          category={matched?.category}
                          computerType={matched?.computerType}
                          className="h-3.5 w-3.5"
                        />
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {deviceTitle || tk.assetCode}
                        </span>
                      </div>
                      <span className={`shrink-0 text-[11px] font-semibold ${statusColor}`}>{tk.status}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="truncate">{tk.issueDescription || '—'}</span>
                      <span className="font-code shrink-0 text-[10px] font-semibold text-slate-500 dark:text-slate-400" dir="ltr">
                        {tk.ticketNumber}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
