import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, FileSpreadsheet, Pencil, Play, Plus, Search, Trash2, Wrench, X } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { COMMON_SOLUTIONS, getCommonFaultsForCategory } from '../constants/branchPresets';
import {
  REPAIR_LOCATIONS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Asset,
  type Branch,
  type ConfigOption,
  type MaintenanceLog,
  type MaintenanceTicket,
} from '../types/taminnet';
import { buildAssetDisplayTitle, formatCurrencyRial } from '../utils/format';
import { formatJalali, formatJalaliDateTime, toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface MaintenanceViewProps {
  branch: Branch;
  assets: Asset[];
  tickets: MaintenanceTicket[];
  logs: MaintenanceLog[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function MaintenanceView({
  branch,
  assets,
  tickets,
  logs,
  configOptions,
  onRefresh,
  onToast,
}: MaintenanceViewProps) {
  const [tab, setTab] = useState<'tickets' | 'logs'>('tickets');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<MaintenanceTicket | null>(null);
  const [form, setForm] = useState({
    assetId: null as number | null,
    assetCode: '',
    assetTitle: '',
    employeeName: '',
    locationName: '',
    issueDescription: '',
    repairType: 'سخت‌افزاری',
    repairLocation: 'درون‌سازمانی',
    vendorOrServiceCenter: 'واحد IT شعبه',
    priority: 'عادی',
    status: 'در انتظار تعمیر',
    costAmount: 0,
    solutionNotes: '',
    partsUsed: '',
  });

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logForm, setLogForm] = useState({
    assetCode: '',
    ticketNumber: '',
    actionTitle: '',
    statusSnapshot: 'سرویس دوره‌ای',
    technicianName: branch.itOfficerName || '',
    partsUsed: '',
    costAmount: 0,
    notes: '',
  });

  const [deleteTarget, setDeleteTarget] = useState<MaintenanceTicket | null>(null);
  const [deleteLogTarget, setDeleteLogTarget] = useState<MaintenanceLog | null>(null);
  const [saving, setSaving] = useState(false);

  const repairTypes = configOptions.filter((o) => o.category === 'REPAIR_TYPE').map((o) => o.optionValue);
  const vendors = configOptions.filter((o) => o.category === 'REPAIR_VENDOR').map((o) => o.optionValue);

  const selectedAssetCategory = useMemo(() => {
    if (!form.assetId) return undefined;
    return assets.find((a) => a.id === form.assetId)?.category;
  }, [assets, form.assetId]);

  const commonFaults = getCommonFaultsForCategory(selectedAssetCategory);

  const persistMaintenanceOption = async (category: 'REPAIR_TYPE' | 'REPAIR_VENDOR', val: string, label: string) => {
    const clean = val.trim();
    if (!clean) return;
    try {
      await api.createConfigOption({ category, itemGroup: 'ALL', optionValue: clean });
      onToast(`«${clean}» در فهرست ${label} ذخیره شد.`);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('قبلاً')) onToast(msg || 'خطا در ذخیره گزینه', 'error');
    }
  };

  const handleDownloadMaintenanceExcel = async () => {
    try {
      await api.downloadMaintenanceReport(branch.id, branch.branchCode);
      onToast('گزارش اکسل تعمیرات و سرویس دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل تعمیرات', 'error');
    }
  };

  const filteredTickets = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return [t.ticketNumber, t.assetCode, t.assetTitle, t.employeeName, t.issueDescription, t.vendorOrServiceCenter]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [tickets, search, statusFilter, priorityFilter]);

  const filteredLogs = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) =>
      [l.actionTitle, l.assetCode, l.ticketNumber, l.technicianName, l.partsUsed, l.notes]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [logs, search]);

  const openNewTicket = () => {
    setEditingTicket(null);
    setForm({
      assetId: null,
      assetCode: '',
      assetTitle: '',
      employeeName: '',
      locationName: '',
      issueDescription: '',
      repairType: repairTypes[0] || 'سخت‌افزاری',
      repairLocation: 'درون‌سازمانی',
      vendorOrServiceCenter: vendors[0] || 'واحد IT شعبه',
      priority: 'عادی',
      status: 'در انتظار تعمیر',
      costAmount: 0,
      solutionNotes: '',
      partsUsed: '',
    });
    setFormOpen(true);
  };

  const openEditTicket = (t: MaintenanceTicket) => {
    setEditingTicket(t);
    setForm({
      assetId: t.assetId,
      assetCode: t.assetCode,
      assetTitle: t.assetTitle,
      employeeName: t.employeeName,
      locationName: t.locationName,
      issueDescription: t.issueDescription,
      repairType: t.repairType,
      repairLocation: t.repairLocation,
      vendorOrServiceCenter: t.vendorOrServiceCenter,
      priority: t.priority,
      status: t.status,
      costAmount: t.costAmount,
      solutionNotes: t.solutionNotes,
      partsUsed: '',
    });
    setFormOpen(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.issueDescription.trim()) {
      onToast('شرح ایراد الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingTicket) {
        await api.updateTicket(editingTicket.id, form);
        onToast('تیکت تعمیرات به‌روزرسانی شد.');
      } else {
        await api.createTicket(branch.id, form);
        onToast('تیکت جدید تعمیرات ثبت شد.');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت تیکت', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logForm.actionTitle.trim()) {
      onToast('عنوان اقدام الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createMaintenanceLog(branch.id, logForm);
      onToast('گزارش سرویس ثبت شد.');
      setLogModalOpen(false);
      setLogForm({
        assetCode: '',
        ticketNumber: '',
        actionTitle: '',
        statusSnapshot: 'سرویس دوره‌ای',
        technicianName: branch.itOfficerName || '',
        partsUsed: '',
        costAmount: 0,
        notes: '',
      });
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت لاگ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTicket = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteTicket(deleteTarget.id);
      onToast('تیکت تعمیرات حذف شد.');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف تیکت', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLog = async () => {
    if (!deleteLogTarget) return;
    setSaving(true);
    try {
      await api.deleteMaintenanceLog(deleteLogTarget.id);
      onToast('گزارش سرویس حذف شد.');
      setDeleteLogTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف گزارش سرویس', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickTicketStatus = async (t: MaintenanceTicket, nextStatus: 'در حال تعمیر' | 'تکمیل شده') => {
    setSaving(true);
    try {
      await api.updateTicket(t.id, {
        ...t,
        status: nextStatus,
        returnDate: nextStatus === 'تکمیل شده' ? Date.now() : t.returnDate,
      });
      onToast(
        nextStatus === 'تکمیل شده'
          ? `تیکت ${t.ticketNumber} تکمیل شد و وضعیت تجهیز به‌روزرسانی گردید.`
          : `وضعیت تیکت ${t.ticketNumber} به «در حال تعمیر» تغییر یافت.`
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تغییر وضعیت تیکت', 'error');
    } finally {
      setSaving(false);
    }
  };

  const priorityClass = (p: string) => {
    if (p === 'حیاتی' || p === 'بحرانی') return 'text-red-600 dark:text-red-400 font-semibold';
    if (p === 'فوری') return 'text-amber-600 dark:text-amber-400 font-semibold';
    return 'text-slate-600 dark:text-slate-400';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">تعمیرات و سرویس دوره‌ای</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`${toPersianDigits(tickets.length)} تیکت | ${toPersianDigits(logs.length)} گزارش سرویس ثبت‌شده`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadMaintenanceExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            گزارش اکسل تعمیرات
          </button>
          <button
            type="button"
            onClick={() => setLogModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ClipboardList className="h-4 w-4" />
            ثبت لاگ سرویس دوره‌ای
          </button>
          <button
            type="button"
            onClick={openNewTicket}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            ثبت تیکت تعمیر
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('tickets')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'tickets'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            تیکت‌های تعمیرات ({toPersianDigits(tickets.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'logs'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            لاگ‌های سرویس و نگهداری ({toPersianDigits(logs.length)})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'tickets' ? 'جستجو در تیکت‌ها...' : 'جستجو در گزارش‌های سرویس...'}
              className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
            />
          </div>
          {tab === 'tickets' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
              >
                <option value="ALL">همه وضعیت‌ها</option>
                {TICKET_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
              >
                <option value="ALL">همه اولویت‌ها</option>
                {TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </>
          )}
          {(search.trim() || statusFilter !== 'ALL' || priorityFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('ALL');
                setPriorityFilter('ALL');
              }}
              className="btn-secondary inline-flex h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              پاک‌سازی
            </button>
          )}
        </div>
      </div>

      {tab === 'tickets' ? (
        <div className="surface-panel overflow-hidden rounded-xl">
          {filteredTickets.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              تیکت تعمیراتی ثبت نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                    <th className="px-4 py-3 whitespace-nowrap">شماره تیکت</th>
                    <th className="px-4 py-3 whitespace-nowrap">تجهیز و ایراد</th>
                    <th className="px-4 py-3 whitespace-nowrap">مرکز تعمیر</th>
                    <th className="px-4 py-3 whitespace-nowrap">اولویت و وضعیت</th>
                    <th className="px-4 py-3 whitespace-nowrap">تاریخ و هزینه</th>
                    <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredTickets.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 align-top">
                        <div className="font-code text-xs font-bold text-[var(--tamin-primary)]">{t.ticketNumber}</div>
                        {t.assetCode && <div className="font-code mt-0.5 text-xs text-slate-500">{t.assetCode}</div>}
                      </td>
                      <td className="max-w-sm px-4 py-3 align-top">
                        <div className="font-medium">{t.issueDescription}</div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {[t.assetTitle, t.employeeName, t.locationName].filter(Boolean).join(' | ') || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-xs">
                        <div className="font-medium">{t.vendorOrServiceCenter || '—'}</div>
                        <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                          {[t.repairType, t.repairLocation].filter(Boolean).join(' | ')}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-xs whitespace-nowrap">
                        <div className="font-semibold">{t.status}</div>
                        <div className={`mt-0.5 ${priorityClass(t.priority)}`}>{t.priority}</div>
                      </td>
                      <td className="px-4 py-3 align-top text-xs whitespace-nowrap tabular-nums">
                        <div>ارسال {formatJalali(t.sentDate)}</div>
                        <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                          {t.returnDate ? `بازگشت ${formatJalali(t.returnDate)}` : formatCurrencyRial(t.costAmount)}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center justify-end gap-1">
                          {t.status === 'در انتظار تعمیر' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleQuickTicketStatus(t, 'در حال تعمیر')}
                              title="شروع تعمیر"
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 whitespace-nowrap"
                            >
                              <Play className="h-3.5 w-3.5" />
                              شروع تعمیر
                            </button>
                          )}
                          {(t.status === 'در انتظار تعمیر' || t.status === 'در حال تعمیر') && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleQuickTicketStatus(t, 'تکمیل شده')}
                              title="تکمیل و تحویل"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              تکمیل و تحویل
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditTicket(t)}
                            title="ویرایش و پیگیری"
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            title="حذف"
                            className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="surface-panel overflow-hidden rounded-xl">
          {filteredLogs.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              گزارش سرویسی ثبت نشده است.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredLogs.map((l) => (
                <div key={l.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 text-sm">
                  <div className="space-y-1">
                    <div className="font-semibold">
                      {l.actionTitle}
                      {l.assetCode && <span className="font-code mr-2 text-xs text-[var(--tamin-primary)]">{l.assetCode}</span>}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {[l.ticketNumber, l.technicianName, l.partsUsed ? `قطعه: ${l.partsUsed}` : '', l.notes]
                        .filter(Boolean)
                        .join(' | ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-left text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <div>{formatJalaliDateTime(l.loggedAt)}</div>
                      {l.costAmount > 0 && <div className="mt-0.5 font-medium">{formatCurrencyRial(l.costAmount)}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteLogTarget(l)}
                      title="حذف گزارش سرویس"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Ticket Modal */}
      <DesktopModal
        open={formOpen}
        title={editingTicket ? `ویرایش تیکت ${editingTicket.ticketNumber}` : 'ثبت تیکت تعمیرات جدید'}
        subtitle={
          editingTicket
            ? [editingTicket.assetCode, editingTicket.assetTitle].filter(Boolean).join(' · ')
            : 'ثبت گزارش خرابی و ارجاع به واحد فناوری اطلاعات یا مرکز سرویس'
        }
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-2xl"
        onSubmit={handleSaveTicket}
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره تیکت'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-3">
            <div className="form-section-title">۱. مشخصات تجهیز و شرح خرابی</div>
            {!editingTicket && (
              <div>
                <label className="mb-1.5 block text-xs font-medium">انتخاب تجهیز معیوب</label>
                <select
                  value={form.assetId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const found = assets.find((a) => a.id === id);
                    setForm((prev) => ({
                      ...prev,
                      assetId: id,
                      assetCode: found?.assetCode || '',
                      assetTitle: found ? buildAssetDisplayTitle(found) : '',
                      employeeName: found?.currentEmployeeName || '',
                      locationName: found?.currentLocationName || '',
                    }));
                  }}
                  className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                >
                  <option value="">— انتخاب از لیست اموال شعبه —</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.assetCode} | {buildAssetDisplayTitle(a)} {a.currentEmployeeName ? `| ${a.currentEmployeeName}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium">
                شرح ایراد و خرابی <span className="text-red-600">*</span>
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {commonFaults.map((fault) => (
                  <button
                    key={fault}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        issueDescription: prev.issueDescription.trim()
                          ? prev.issueDescription.includes(fault)
                            ? prev.issueDescription
                            : `${prev.issueDescription.trim()}، ${fault}`
                          : fault,
                      }))
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 transition-colors hover:border-[var(--tamin-primary)] hover:text-[var(--tamin-primary)] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                  >
                    + {fault}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={form.issueDescription}
                onChange={(e) => setForm({ ...form, issueDescription: e.target.value })}
                placeholder="شرح دقیق ایراد مشاهده‌شده روی دستگاه..."
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="form-section-title">۲. ارجاع، اولویت و وضعیت تعمیر</div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">نوع تعمیر</label>
                <ComboInput
                  value={form.repairType}
                  onChange={(val) => setForm({ ...form, repairType: val })}
                  onCreateOption={(val) => persistMaintenanceOption('REPAIR_TYPE', val, 'انواع تعمیر')}
                  options={repairTypes}
                  placeholder="انتخاب یا تایپ نوع تعمیر"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">محل تعمیر</label>
                <select
                  value={form.repairLocation}
                  onChange={(e) => setForm({ ...form, repairLocation: e.target.value })}
                  className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                >
                  {REPAIR_LOCATIONS.map((rl) => (
                    <option key={rl} value={rl}>
                      {rl}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">مرکز سرویس یا پیمانکار</label>
                <ComboInput
                  value={form.vendorOrServiceCenter}
                  onChange={(val) => setForm({ ...form, vendorOrServiceCenter: val })}
                  onCreateOption={(val) => persistMaintenanceOption('REPAIR_VENDOR', val, 'مراکز تعمیرات')}
                  options={vendors}
                  placeholder="انتخاب یا تایپ نام مرکز سرویس"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">اولویت</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {TICKET_PRIORITIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setForm({ ...form, priority: p })}
                      className={`h-[38px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        form.priority === p
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">وضعیت تیکت</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                >
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">هزینه تعمیر (تومان)</label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={form.costAmount}
                  onChange={(e) => setForm({ ...form, costAmount: Number(e.target.value) })}
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="form-section-title">۳. نتیجه بررسی و اقدامات انجام‌شده</div>
            <div>
              <label className="mb-1.5 block text-xs font-medium">نتیجه بررسی و شرح رفع ایراد</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {COMMON_SOLUTIONS.map((sol) => (
                  <button
                    key={sol}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        solutionNotes: prev.solutionNotes.trim()
                          ? prev.solutionNotes.includes(sol)
                            ? prev.solutionNotes
                            : `${prev.solutionNotes.trim()}، ${sol}`
                          : sol,
                      }))
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 transition-colors hover:border-emerald-600 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                  >
                    + {sol}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={form.solutionNotes}
                onChange={(e) => setForm({ ...form, solutionNotes: e.target.value })}
                placeholder="خلاصه اقدام یا قطعه تعویض‌شده..."
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        </div>
      </DesktopModal>

      {/* Manual Log Modal */}
      <DesktopModal
        open={logModalOpen}
        title="ثبت لاگ سرویس دوره‌ای"
        subtitle="ثبت گزارش سرویس دوره‌ای شعبه"
        onClose={() => setLogModalOpen(false)}
        maxWidthClass="max-w-lg"
        onSubmit={handleSaveLog}
        footer={
          <>
            <button
              type="button"
              onClick={() => setLogModalOpen(false)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ثبت...' : 'ثبت لاگ'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              عنوان اقدام انجام‌شده <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={logForm.actionTitle}
              onChange={(e) => setLogForm({ ...logForm, actionTitle: e.target.value })}
              placeholder="گردگیری سرور و بررسی دمای رک"
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium">کد اموال مرتبط</label>
              <input
                type="text"
                dir="ltr"
                value={logForm.assetCode}
                onChange={(e) => setLogForm({ ...logForm, assetCode: toEnglishDigits(e.target.value) })}
                placeholder={`${branch.branchCode}/`}
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium">نام کارشناس</label>
              <input
                type="text"
                value={logForm.technicianName}
                onChange={(e) => setLogForm({ ...logForm, technicianName: e.target.value })}
                className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium">قطعات مصرف‌شده</label>
            <input
              type="text"
              value={logForm.partsUsed}
              onChange={(e) => setLogForm({ ...logForm, partsUsed: e.target.value })}
              className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium">توضیحات</label>
            <textarea
              rows={2}
              value={logForm.notes}
              onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
              className="input-field w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </DesktopModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف تیکت تعمیرات"
        message={deleteTarget ? `آیا از حذف تیکت ${deleteTarget.ticketNumber} مطمئن هستید؟` : ''}
        confirmLabel="حذف تیکت"
        loading={saving}
        onConfirm={handleDeleteTicket}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteLogTarget)}
        title="حذف گزارش سرویس"
        message={deleteLogTarget ? `آیا از حذف گزارش «${deleteLogTarget.actionTitle}» مطمئن هستید؟` : ''}
        confirmLabel="حذف گزارش"
        loading={saving}
        onConfirm={handleDeleteLog}
        onCancel={() => setDeleteLogTarget(null)}
      />
    </div>
  );
}
