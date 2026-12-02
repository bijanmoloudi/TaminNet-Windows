import React from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  FileSpreadsheet,
  HardDrive,
  Network,
  Package,
  Plus,
  Usb,
  Users,
  Wrench,
} from 'lucide-react';
import type { Branch, DashboardSummary } from '../types/taminnet';
import { formatJalali, toPersianDigits } from '../utils/jalali';

interface DashboardViewProps {
  branch: Branch;
  summary: DashboardSummary | null;
  loading: boolean;
  onNavigate: (tab: string) => void;
  onDownloadReport: () => void;
}

export function DashboardView({
  branch,
  summary,
  loading,
  onNavigate,
  onDownloadReport,
}: DashboardViewProps) {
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

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">نمای کلی شعبه</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {[
              branch.orgTitle,
              branch.branchName,
              `کد ${toPersianDigits(branch.branchCode)}`,
              branch.itOfficerName ? `مسئول IT: ${branch.itOfficerName}` : '',
            ]
              .filter(Boolean)
              .join(' | ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('assets')}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            ثبت تجهیز جدید
          </button>
          <button
            type="button"
            onClick={onDownloadReport}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            گزارش جامع اکسل
          </button>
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
        <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border-r-4 border-r-amber-500 px-4 py-3">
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
      {s.totalAssets === 0 && s.totalEmployees === 0 && (
        <div className="surface-panel rounded-xl border-r-4 border-r-[var(--tamin-primary)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold">شروع سریع راه‌اندازی شعبه {branch.branchName}</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                ۱۶ واحد استاندارد و ۶ پچ‌پنل شبکه (۱۴۴ پورت) به‌صورت خودکار ایجاد شده‌اند. برای شروع، پرسنل یا اولین تجهیز شعبه را ثبت کنید.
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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

      {/* Category Breakdown + Quick Operational Queues */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Category Distribution */}
        <div className="surface-panel rounded-xl p-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-[1.14rem] font-semibold">توزیع تجهیزات بر اساس دسته</h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {toPersianDigits(s.totalAssets)} قلم
            </span>
          </div>

          {s.categoryCounts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز تجهیزی برای این شعبه ثبت نشده است.
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              {s.categoryCounts.map((c) => {
                const pct = s.totalAssets > 0 ? Math.round((c.count / s.totalAssets) * 100) : 0;
                return (
                  <div key={c.category}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-medium">{c.category}</span>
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
        <div className="surface-panel rounded-xl p-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-[1.14rem] font-semibold">آخرین نقل‌وانتقال‌های اموال</h3>
            <ArrowLeftRight className="h-4 w-4 text-slate-400" />
          </div>

          {s.recentTransfers.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              تاریخچه نقل‌وانتقالی ثبت نشده است.
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
              {s.recentTransfers.map((tr) => (
                <div key={tr.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-code font-semibold text-[var(--tamin-primary)]">{tr.assetCode}</span>
                    <span className="text-slate-500 dark:text-slate-400">{formatJalali(tr.transferDate)}</span>
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-700 dark:text-slate-300">
                    {[tr.toEmployeeName || tr.toLocation || 'انبار', tr.transferReason].filter(Boolean).join(' | ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Maintenance Tickets */}
        <div className="surface-panel rounded-xl p-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-[1.14rem] font-semibold">آخرین تیکت‌های تعمیرات</h3>
            <Package className="h-4 w-4 text-slate-400" />
          </div>

          {s.recentTickets.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              تیکت تعمیراتی ثبت نشده است.
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
              {s.recentTickets.map((tk) => (
                <div key={tk.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-code font-semibold">{tk.ticketNumber}</span>
                    <span className="font-medium text-amber-700 dark:text-amber-400">{tk.status}</span>
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-700 dark:text-slate-300">
                    {[tk.assetCode, tk.issueDescription].filter(Boolean).join(' | ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
