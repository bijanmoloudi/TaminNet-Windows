import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileSpreadsheet,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { AssetIcon } from '../components/AssetIcon';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { RowActionMenu } from '../components/RowActionMenu';
import { COMMON_SOLUTIONS, getCommonFaultsForCategory } from '../constants/branchPresets';
import {
  REPAIR_LOCATIONS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Asset,
  type Branch,
  type ConfigOption,
  type Employee,
  type MaintenanceLog,
  type MaintenanceTicket,
} from '../types/taminnet';
import { buildAssetDisplayTitle, formatCurrencyRial, resolveBranchItOfficer } from '../utils/format';
import { formatJalali, formatJalaliDateTime, toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface MaintenanceViewProps {
  branch: Branch;
  assets: Asset[];
  employees: Employee[];
  tickets: MaintenanceTicket[];
  logs: MaintenanceLog[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
  initialSearch?: { query: string; token: number } | null;
}

type PostRepairAssetStatus = 'فعال - تحویل' | 'موجود در انبار' | 'اسقاطی';

function getTicketStageIndex(status: string): 1 | 2 | 3 {
  if (status === 'تکمیل شده' || status === 'لغو شده') return 3;
  if (status === 'در حال تعمیر') return 2;
  return 1;
}

function ticketStatusBadgeClass(status: string): string {
  if (status === 'تکمیل شده') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';
  }
  if (status === 'در حال تعمیر') {
    return 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300';
  }
  if (status === 'لغو شده') {
    return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
  return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300';
}

function logBadgeClass(statusSnapshot: string, actionTitle: string): string {
  const combined = `${statusSnapshot} ${actionTitle}`;
  if (combined.includes('تکمیل')) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';
  }
  if (combined.includes('در حال تعمیر') || combined.includes('شروع')) {
    return 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300';
  }
  if (combined.includes('انتظار') || combined.includes('خرابی')) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300';
  }
  return 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-300';
}

function TicketStageStepper({ status }: { status: string }) {
  const stage = getTicketStageIndex(status);
  const cancelled = status === 'لغو شده';
  const steps = [
    { num: 1, title: '۱. ثبت خرابی', subtitle: 'در انتظار بررسی' },
    { num: 2, title: '۲. در حال تعمیر', subtitle: 'عیب‌یابی و اقدام' },
    { num: 3, title: cancelled ? '۳. لغو شده' : '۳. تکمیل و تحویل', subtitle: cancelled ? 'بسته شده' : 'تحویل / ثبت نتیجه' },
  ];

  return (
    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/40">
      {steps.map((s) => {
        const done = stage > s.num || (stage === 3 && s.num === 3 && !cancelled);
        const current = stage === s.num;
        return (
          <div
            key={s.num}
            className={`rounded-lg border px-2.5 py-2 text-center transition-colors ${
              done
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                : current
                ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                : 'border-slate-200/80 bg-white/70 text-slate-400 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500'
            }`}
          >
            <div className="text-[11px] font-bold">{s.title}</div>
            <div className="mt-0.5 text-[10px] opacity-80">{s.subtitle}</div>
          </div>
        );
      })}
    </div>
  );
}

export function MaintenanceView({
  branch,
  assets,
  employees,
  tickets,
  logs,
  configOptions,
  onRefresh,
  onToast,
  initialSearch,
}: MaintenanceViewProps) {
  const [tab, setTab] = useState<'tickets' | 'logs'>('tickets');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [logTypeFilter, setLogTypeFilter] = useState<string>('ALL');

  useEffect(() => {
    if (!initialSearch?.query) return;
    setTab('tickets');
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setSearch(initialSearch.query);
  }, [initialSearch?.token, initialSearch?.query]);

  const defaultItOfficer = useMemo(
    () => resolveBranchItOfficer(branch.itOfficerName, employees),
    [branch.itOfficerName, employees]
  );

  const technicianSuggestions = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (name: string) => {
      const clean = name.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    };
    if (defaultItOfficer) add(defaultItOfficer);
    employees
      .filter((e) => (e.roleTitle || '').includes('فناوری') || (e.defaultLocation || '').includes('فناوری'))
      .forEach((e) => add(e.fullName));
    employees.forEach((e) => add(e.fullName));
    return out;
  }, [defaultItOfficer, employees]);

  // Create / Edit Ticket Modal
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
    technicianName: '',
  });

  // Guided Stage Transition Modals
  const [startTarget, setStartTarget] = useState<MaintenanceTicket | null>(null);
  const [startForm, setStartForm] = useState({
    technicianName: '',
    repairLocation: 'درون‌سازمانی',
    vendorOrServiceCenter: 'واحد IT شعبه',
    actionNote: '',
  });

  const [completeTarget, setCompleteTarget] = useState<MaintenanceTicket | null>(null);
  const [completeForm, setCompleteForm] = useState({
    solutionNotes: '',
    partsUsed: '',
    costAmount: 0,
    technicianName: '',
    assetStatusAfterRepair: 'فعال - تحویل' as PostRepairAssetStatus,
  });

  // Periodic Service Log Modal
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logForm, setLogForm] = useState({
    assetId: null as number | null,
    assetCode: '',
    ticketNumber: '',
    actionTitle: '',
    statusSnapshot: 'سرویس دوره‌ای',
    technicianName: '',
    partsUsed: '',
    costAmount: 0,
    notes: '',
  });

  const [viewingTicket, setViewingTicket] = useState<MaintenanceTicket | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceTicket | null>(null);
  const [deleteLogTarget, setDeleteLogTarget] = useState<MaintenanceLog | null>(null);
  const [saving, setSaving] = useState(false);

  const repairTypes = useMemo(
    () =>
      configOptions
        .filter((o) => o.category === 'REPAIR_TYPE' && o.optionValue.trim() !== 'سرویس دوره‌ای')
        .map((o) => o.optionValue),
    [configOptions]
  );
  const vendors = useMemo(
    () => configOptions.filter((o) => o.category === 'REPAIR_VENDOR').map((o) => o.optionValue),
    [configOptions]
  );

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const assetByCode = useMemo(
    () => new Map(assets.filter((a) => a.assetCode).map((a) => [a.assetCode.trim().toLowerCase(), a])),
    [assets]
  );
  const ticketByNumber = useMemo(
    () => new Map(tickets.filter((t) => t.ticketNumber).map((t) => [t.ticketNumber.trim().toLowerCase(), t])),
    [tickets]
  );

  const stageCounts = useMemo(() => {
    let pending = 0;
    let inProgress = 0;
    let completed = 0;
    tickets.forEach((t) => {
      if (t.status === 'در انتظار تعمیر') pending += 1;
      else if (t.status === 'در حال تعمیر') inProgress += 1;
      else if (t.status === 'تکمیل شده') completed += 1;
    });
    return { total: tickets.length, pending, inProgress, completed };
  }, [tickets]);

  const selectedAssetCategory = useMemo(() => {
    if (!form.assetId) return undefined;
    return assetById.get(form.assetId)?.category;
  }, [assetById, form.assetId]);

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

  const filteredTickets = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return [
        t.ticketNumber,
        t.assetCode,
        t.assetTitle,
        t.employeeName,
        t.locationName,
        t.issueDescription,
        t.solutionNotes,
        t.vendorOrServiceCenter,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [tickets, search, statusFilter, priorityFilter]);

  const enrichedLogs = useMemo(() => {
    return logs.map((l) => {
      const linkedAsset =
        (l.assetId ? assetById.get(l.assetId) : undefined) ||
        (l.assetCode ? assetByCode.get(l.assetCode.trim().toLowerCase()) : undefined);
      const linkedTicket = l.ticketNumber ? ticketByNumber.get(l.ticketNumber.trim().toLowerCase()) : undefined;
      const assetTitle = linkedAsset
        ? buildAssetDisplayTitle(linkedAsset)
        : linkedTicket?.assetTitle || '';
      const custodian =
        linkedAsset?.currentEmployeeName || linkedTicket?.employeeName || '';
      const unit =
        linkedAsset?.currentLocationName || linkedTicket?.locationName || '';
      return {
        log: l,
        linkedAsset,
        linkedTicket,
        assetTitle,
        custodian,
        unit,
      };
    });
  }, [logs, assetById, assetByCode, ticketByNumber]);

  const filteredLogs = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return enrichedLogs.filter(({ log: l, assetTitle, custodian, unit }) => {
      if (logTypeFilter !== 'ALL') {
        const snap = `${l.statusSnapshot} ${l.actionTitle}`;
        const isStandalonePeriodic = !l.ticketId && !l.ticketNumber;
        if (logTypeFilter === 'PERIODIC' && !isStandalonePeriodic) return false;
        if (logTypeFilter === 'TICKET_AUDIT' && isStandalonePeriodic) return false;
        if (logTypeFilter === 'PENDING' && !snap.includes('انتظار') && !snap.includes('خرابی')) return false;
        if (logTypeFilter === 'IN_PROGRESS' && !snap.includes('در حال تعمیر') && !snap.includes('شروع')) return false;
        if (logTypeFilter === 'COMPLETED' && !snap.includes('تکمیل')) return false;
      }
      if (!q) return true;
      return [
        l.actionTitle,
        l.statusSnapshot,
        l.assetCode,
        assetTitle,
        custodian,
        unit,
        l.ticketNumber,
        l.technicianName,
        l.partsUsed,
        l.notes,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [enrichedLogs, search, logTypeFilter]);

  const hasTicketFilters = Boolean(search.trim() || statusFilter !== 'ALL' || priorityFilter !== 'ALL');
  const hasLogFilters = Boolean(search.trim() || logTypeFilter !== 'ALL');

  const handleDownloadMaintenanceExcel = async () => {
    if (tab === 'tickets') {
      if (filteredTickets.length === 0) {
        onToast('تیکتی برای خروجی اکسل وجود ندارد.', 'error');
        return;
      }
      try {
        const filterParts: string[] = [];
        if (statusFilter !== 'ALL') filterParts.push(`وضعیت: ${statusFilter}`);
        if (priorityFilter !== 'ALL') filterParts.push(`اولویت: ${priorityFilter}`);
        if (search.trim()) filterParts.push(`جستجو: «${search.trim()}»`);
        await api.downloadMaintenanceReport(
          branch.id,
          branch.branchCode,
          hasTicketFilters
            ? {
                ids: filteredTickets.map((t) => t.id),
                filterNote: filterParts.join(' | '),
              }
            : undefined
        );
        onToast(
          hasTicketFilters
            ? `گزارش اکسل ${toPersianDigits(filteredTickets.length)} تیکت فیلترشده دانلود شد.`
            : 'گزارش اکسل تیکت‌های تعمیرات دانلود شد.'
        );
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل تعمیرات', 'error');
      }
    } else {
      if (filteredLogs.length === 0) {
        onToast('سابقه‌ای برای خروجی اکسل وجود ندارد.', 'error');
        return;
      }
      try {
        const filterParts: string[] = [];
        if (logTypeFilter !== 'ALL') {
          const map: Record<string, string> = {
            PERIODIC: 'سرویس دوره‌ای',
            PENDING: 'ثبت خرابی',
            IN_PROGRESS: 'در حال تعمیر',
            COMPLETED: 'تکمیل تعمیر',
          };
          filterParts.push(`نوع اقدام: ${map[logTypeFilter] || logTypeFilter}`);
        }
        if (search.trim()) filterParts.push(`جستجو: «${search.trim()}»`);
        await api.downloadMaintenanceLogsReport(
          branch.id,
          branch.branchCode,
          hasLogFilters
            ? {
                ids: filteredLogs.map((item) => item.log.id),
                filterNote: filterParts.join(' | '),
              }
            : undefined
        );
        onToast(
          hasLogFilters
            ? `گزارش اکسل ${toPersianDigits(filteredLogs.length)} سابقه سرویس فیلترشده دانلود شد.`
            : 'گزارش اکسل سوابق سرویس و نگهداری دانلود شد.'
        );
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل سوابق سرویس', 'error');
      }
    }
  };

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
      technicianName: defaultItOfficer,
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
      technicianName: defaultItOfficer,
    });
    setFormOpen(true);
  };

  const openStartRepairModal = (t: MaintenanceTicket) => {
    setStartTarget(t);
    setStartForm({
      technicianName: defaultItOfficer,
      repairLocation: t.repairLocation || 'درون‌سازمانی',
      vendorOrServiceCenter: t.vendorOrServiceCenter || vendors[0] || 'واحد IT شعبه',
      actionNote: '',
    });
  };

  const openCompleteRepairModal = (t: MaintenanceTicket) => {
    const linkedAsset = t.assetId ? assetById.get(t.assetId) : undefined;
    const defaultStatus: PostRepairAssetStatus =
      linkedAsset?.currentEmployeeId || t.employeeName ? 'فعال - تحویل' : 'موجود در انبار';
    setCompleteTarget(t);
    setCompleteForm({
      solutionNotes: t.solutionNotes || '',
      partsUsed: '',
      costAmount: t.costAmount || 0,
      technicianName: defaultItOfficer,
      assetStatusAfterRepair: defaultStatus,
    });
  };

  const openPeriodicLogModal = () => {
    setLogForm({
      assetId: null,
      assetCode: '',
      ticketNumber: '',
      actionTitle: '',
      statusSnapshot: 'سرویس دوره‌ای',
      technicianName: defaultItOfficer,
      partsUsed: '',
      costAmount: 0,
      notes: '',
    });
    setLogModalOpen(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.issueDescription.trim()) {
      onToast('شرح ایراد و خرابی الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingTicket) {
        await api.updateTicket(editingTicket.id, form);
        onToast(`تیکت ${editingTicket.ticketNumber} به‌روزرسانی شد.`);
      } else {
        await api.createTicket(branch.id, {
          ...form,
          status: 'در انتظار تعمیر',
          costAmount: 0,
          solutionNotes: '',
        });
        onToast('تیکت خرابی ثبت شد و در صف «در انتظار تعمیر» قرار گرفت.');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت تیکت', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStartRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startTarget) return;
    setSaving(true);
    try {
      await api.updateTicket(startTarget.id, {
        ...startTarget,
        status: 'در حال تعمیر',
        repairLocation: startForm.repairLocation,
        vendorOrServiceCenter: startForm.vendorOrServiceCenter,
        technicianName: startForm.technicianName.trim() || defaultItOfficer,
        actionNote: startForm.actionNote.trim(),
      });
      onToast(`تیکت ${startTarget.ticketNumber} وارد مرحله «در حال تعمیر» شد.`);
      setStartTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در شروع عملیات تعمیر', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCompleteRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    if (!completeForm.solutionNotes.trim()) {
      onToast('لطفاً شرح اقدام انجام‌شده و نتیجه تعمیر را وارد کنید.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.updateTicket(completeTarget.id, {
        ...completeTarget,
        status: 'تکمیل شده',
        returnDate: Date.now(),
        solutionNotes: completeForm.solutionNotes.trim(),
        partsUsed: completeForm.partsUsed.trim(),
        costAmount: Number(completeForm.costAmount || 0),
        technicianName: completeForm.technicianName.trim() || defaultItOfficer,
        assetStatusAfterRepair: completeForm.assetStatusAfterRepair,
      });
      onToast(`تعمیر تیکت ${completeTarget.ticketNumber} تکمیل شد و وضعیت تجهیز به «${completeForm.assetStatusAfterRepair}» تغییر یافت.`);
      setCompleteTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تکمیل تعمیر', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logForm.actionTitle.trim()) {
      onToast('عنوان اقدام سرویس الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createMaintenanceLog(branch.id, {
        ...logForm,
        technicianName: logForm.technicianName.trim() || defaultItOfficer,
      });
      onToast('سابقه سرویس دوره‌ای با موفقیت ثبت شد.');
      setLogModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت سابقه سرویس', 'error');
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
      onToast('سابقه سرویس حذف شد.');
      setDeleteLogTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف سابقه سرویس', 'error');
    } finally {
      setSaving(false);
    }
  };

  const priorityClass = (p: string) => {
    if (p === 'حیاتی' || p === 'بحرانی') return 'text-red-600 dark:text-red-400 font-semibold';
    if (p === 'فوری') return 'text-amber-600 dark:text-amber-400 font-semibold';
    return 'text-slate-500 dark:text-slate-400';
  };

  const viewingTicketLogs = useMemo(() => {
    if (!viewingTicket) return [];
    return logs.filter(
      (l) =>
        (l.ticketNumber && l.ticketNumber.trim().toLowerCase() === viewingTicket.ticketNumber.trim().toLowerCase()) ||
        (viewingTicket.assetId && l.assetId === viewingTicket.assetId && l.loggedAt >= viewingTicket.sentDate - 5000)
    );
  }, [viewingTicket, logs]);

  const activeExportIsFiltered = tab === 'tickets' ? hasTicketFilters : hasLogFilters;
  const activeExportCount = tab === 'tickets' ? filteredTickets.length : filteredLogs.length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">تعمیرات و سرویس دوره‌ای</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`در انتظار تعمیر ${toPersianDigits(stageCounts.pending)} | در حال تعمیر ${toPersianDigits(stageCounts.inProgress)} | تکمیل شده ${toPersianDigits(stageCounts.completed)} | سوابق سرویس ${toPersianDigits(logs.length)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5" data-tour="maintenance-actions">
          <button
            type="button"
            onClick={handleDownloadMaintenanceExcel}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeExportIsFiltered
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            {activeExportIsFiltered
              ? `اکسل فیلترشده (${toPersianDigits(activeExportCount)})`
              : tab === 'tickets'
              ? 'گزارش اکسل تیکت‌ها'
              : 'گزارش اکسل سوابق سرویس'}
          </button>
          <button
            type="button"
            onClick={openPeriodicLogModal}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ClipboardList className="h-4 w-4" />
            ثبت سرویس دوره‌ای
          </button>
          <button
            type="button"
            onClick={openNewTicket}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            ثبت خرابی / تیکت جدید
          </button>
        </div>
      </div>

      {/* Sub-Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80" data-tour="maintenance-tabs">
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
            سوابق سرویس و نگهداری ({toPersianDigits(logs.length)})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'tickets'
                  ? 'جستجو در تیکت، تجهیز، همکار یا ایراد...'
                  : 'جستجو در کد اموال، تجهیز، همکار، کارشناس...'
              }
              className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
            />
          </div>
          {tab === 'tickets' ? (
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
          ) : (
            <select
              value={logTypeFilter}
              onChange={(e) => setLogTypeFilter(e.target.value)}
              className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
            >
              <option value="ALL">همه سوابق (سرویس + تیکت)</option>
              <option value="PERIODIC">فقط سرویس دوره‌ای مستقل</option>
              <option value="TICKET_AUDIT">فقط رخدادهای تیکت تعمیر</option>
              <option value="PENDING">ثبت خرابی</option>
              <option value="IN_PROGRESS">شروع / در حال تعمیر</option>
              <option value="COMPLETED">تکمیل تعمیر</option>
            </select>
          )}
          {(() => {
            const hasMaintFilters = Boolean(
              search.trim() || statusFilter !== 'ALL' || priorityFilter !== 'ALL' || logTypeFilter !== 'ALL'
            );
            return (
              <button
                type="button"
                disabled={!hasMaintFilters}
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setPriorityFilter('ALL');
                  setLogTypeFilter('ALL');
                }}
                className={`inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  hasMaintFilters
                    ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50'
                    : 'border-slate-200 bg-slate-50/70 text-slate-400 opacity-55 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-600'
                }`}
              >
                <X className="h-3.5 w-3.5" />
                پاک‌سازی
              </button>
            );
          })()}
        </div>
      </div>

      {tab === 'tickets' ? (
        <div className="space-y-4">
          {/* Guided 3-Stage Filter Bar */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`surface-panel flex items-center justify-between rounded-xl px-4 py-3 text-right transition-colors ${
                statusFilter === 'ALL' ? 'ring-2 ring-[var(--tamin-primary)]' : 'hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">کل تیکت‌ها</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{toPersianDigits(stageCounts.total)}</div>
              </div>
              <Wrench className="h-4 w-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'در انتظار تعمیر' ? 'ALL' : 'در انتظار تعمیر')}
              className={`surface-panel flex items-center justify-between rounded-xl px-4 py-3 text-right transition-colors ${
                statusFilter === 'در انتظار تعمیر' ? 'ring-2 ring-amber-500' : 'hover:border-amber-300'
              }`}
            >
              <div>
                <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">مرحله ۱ · در انتظار تعمیر</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{toPersianDigits(stageCounts.pending)}</div>
              </div>
              <Clock className="h-4 w-4 text-amber-500" />
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'در حال تعمیر' ? 'ALL' : 'در حال تعمیر')}
              className={`surface-panel flex items-center justify-between rounded-xl px-4 py-3 text-right transition-colors ${
                statusFilter === 'در حال تعمیر' ? 'ring-2 ring-sky-500' : 'hover:border-sky-300'
              }`}
            >
              <div>
                <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">مرحله ۲ · در حال تعمیر</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{toPersianDigits(stageCounts.inProgress)}</div>
              </div>
              <Play className="h-4 w-4 text-sky-500" />
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'تکمیل شده' ? 'ALL' : 'تکمیل شده')}
              className={`surface-panel flex items-center justify-between rounded-xl px-4 py-3 text-right transition-colors ${
                statusFilter === 'تکمیل شده' ? 'ring-2 ring-emerald-500' : 'hover:border-emerald-300'
              }`}
            >
              <div>
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">مرحله ۳ · تکمیل‌شده</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{toPersianDigits(stageCounts.completed)}</div>
              </div>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </button>
          </div>

          <div className="surface-panel overflow-hidden rounded-xl">
            {filteredTickets.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                {tickets.length === 0
                  ? 'تیکت تعمیراتی ثبت نشده است. با دکمه «ثبت خرابی / تیکت جدید» شروع کنید.'
                  : 'تیکتی مطابق با فیلتر انتخاب‌شده یافت نشد.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                      <th className="px-4 py-3 whitespace-nowrap">شماره تیکت و اموال</th>
                      <th className="px-4 py-3 whitespace-nowrap">تجهیز و شرح خرابی</th>
                      <th className="px-4 py-3 whitespace-nowrap">مرکز تعمیر</th>
                      <th className="px-4 py-3 whitespace-nowrap">مرحله و اولویت</th>
                      <th className="px-4 py-3 whitespace-nowrap">تاریخ و هزینه</th>
                      <th className="px-4 py-3 text-left whitespace-nowrap">اقدام بعدی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredTickets.map((t) => {
                      const linkedAsset =
                        (t.assetId ? assetById.get(t.assetId) : undefined) ||
                        (t.assetCode ? assetByCode.get(t.assetCode.trim().toLowerCase()) : undefined);
                      return (
                      <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setViewingTicket(t)}
                            className="font-code text-xs font-bold text-[var(--tamin-primary)] hover:underline"
                          >
                            {t.ticketNumber}
                          </button>
                          {t.assetCode && (
                            <div className="mt-0.5 text-xs text-slate-500">
                              <span className="font-code" dir="ltr">
                                {t.assetCode}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="max-w-sm px-4 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => setViewingTicket(t)}
                            className="text-right font-semibold hover:text-[var(--tamin-primary)]"
                          >
                            {t.issueDescription}
                          </button>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            {linkedAsset && (
                              <AssetIcon
                                category={linkedAsset.category}
                                computerType={linkedAsset.computerType}
                                className="h-3.5 w-3.5"
                              />
                            )}
                            <span className="truncate">
                              {[t.assetTitle, t.employeeName, t.locationName].filter(Boolean).join(' · ') || '—'}
                            </span>
                          </div>
                          {t.solutionNotes && (
                            <div className="mt-1 truncate text-[11px] text-emerald-700 dark:text-emerald-400">
                              نتیجه: {t.solutionNotes}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-xs">
                          <div className="font-medium">{t.vendorOrServiceCenter || '—'}</div>
                          <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {[t.repairType, t.repairLocation].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top text-xs whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ticketStatusBadgeClass(
                              t.status
                            )}`}
                          >
                            {t.status}
                          </span>
                          <div className={`mt-1 text-[11px] ${priorityClass(t.priority)}`}>اولویت: {t.priority}</div>
                        </td>
                        <td className="px-4 py-3 align-top text-xs whitespace-nowrap tabular-nums">
                          <div>ثبت {formatJalali(t.sentDate)}</div>
                          <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {t.returnDate ? `تکمیل ${formatJalali(t.returnDate)}` : 'باز'}
                          </div>
                          {t.costAmount > 0 && (
                            <div className="mt-0.5 font-semibold text-slate-700 dark:text-slate-200">
                              {formatCurrencyRial(t.costAmount)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-left">
                          <div className="flex items-center justify-end gap-1.5">
                            {t.status === 'در انتظار تعمیر' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => openStartRepairModal(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 whitespace-nowrap"
                              >
                                <Play className="h-3 w-3" />
                                شروع تعمیر
                              </button>
                            )}
                            {t.status === 'در حال تعمیر' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => openCompleteRepairModal(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                تکمیل تعمیر
                              </button>
                            )}
                            <RowActionMenu
                              items={[
                                {
                                  key: 'view',
                                  label: 'مشاهده جزئیات و سوابق تیکت',
                                  icon: <Eye className="h-3.5 w-3.5" />,
                                  tone: 'primary',
                                  onClick: () => setViewingTicket(t),
                                },
                                ...(t.status === 'در انتظار تعمیر'
                                  ? [
                                      {
                                        key: 'start',
                                        label: 'شروع عملیات تعمیر',
                                        icon: <Play className="h-3.5 w-3.5" />,
                                        tone: 'primary' as const,
                                        disabled: saving,
                                        onClick: () => openStartRepairModal(t),
                                      },
                                    ]
                                  : []),
                                ...(t.status === 'در انتظار تعمیر' || t.status === 'در حال تعمیر'
                                  ? [
                                      {
                                        key: 'complete',
                                        label: 'ثبت نتیجه و تکمیل تعمیر',
                                        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                                        tone: 'success' as const,
                                        disabled: saving,
                                        onClick: () => openCompleteRepairModal(t),
                                      },
                                    ]
                                  : []),
                                {
                                  key: 'edit',
                                  label: 'ویرایش اطلاعات تیکت',
                                  icon: <Pencil className="h-3.5 w-3.5" />,
                                  onClick: () => openEditTicket(t),
                                },
                                {
                                  key: 'delete',
                                  label: 'حذف تیکت',
                                  icon: <Trash2 className="h-3.5 w-3.5" />,
                                  tone: 'danger',
                                  dividerBefore: true,
                                  onClick: () => setDeleteTarget(t),
                                },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Enriched Maintenance & Service Logs Table */
        <div className="surface-panel overflow-hidden rounded-xl">
          {filteredLogs.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              {logs.length === 0
                ? 'هنوز سابقه سرویس یا تعمیری ثبت نشده است.'
                : 'سابقه‌ای مطابق با فیلتر انتخاب‌شده یافت نشد.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                    <th className="px-4 py-3 whitespace-nowrap">تاریخ و ساعت</th>
                    <th className="px-4 py-3 whitespace-nowrap">نوع اقدام و تیکت</th>
                    <th className="px-4 py-3 whitespace-nowrap">تجهیز و تحویل‌گیرنده</th>
                    <th className="px-4 py-3 whitespace-nowrap">کارشناس و قطعات</th>
                    <th className="px-4 py-3 whitespace-nowrap">شرح و جزئیات فنی</th>
                    <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredLogs.map(({ log: l, linkedAsset, linkedTicket, assetTitle, custodian, unit }) => (
                    <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 align-top text-xs whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                        {formatJalaliDateTime(l.loggedAt)}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${logBadgeClass(
                              l.statusSnapshot,
                              l.actionTitle
                            )}`}
                          >
                            {!l.ticketId && !l.ticketNumber ? 'سرویس دوره‌ای' : l.statusSnapshot || 'رخداد تیکت'}
                          </span>
                          {l.ticketNumber && (
                            linkedTicket ? (
                              <button
                                type="button"
                                onClick={() => setViewingTicket(linkedTicket)}
                                className="font-code rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-[var(--tamin-primary)] hover:underline dark:bg-slate-800"
                              >
                                {l.ticketNumber}
                              </button>
                            ) : (
                              <span className="font-code rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {l.ticketNumber}
                              </span>
                            )
                          )}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {l.actionTitle}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-xs">
                        {l.assetCode || assetTitle ? (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {linkedAsset && (
                                <AssetIcon
                                  category={linkedAsset.category}
                                  computerType={linkedAsset.computerType}
                                  className="h-3.5 w-3.5"
                                />
                              )}
                              {l.assetCode && (
                                <span className="font-code font-bold text-[var(--tamin-primary)]" dir="ltr">
                                  {l.assetCode}
                                </span>
                              )}
                              {assetTitle && <span className="font-medium text-slate-800 dark:text-slate-100">{assetTitle}</span>}
                            </div>
                            {(custodian || unit) && (
                              <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                                {[custodian, unit].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">سرویس عمومی شعبه</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-100">
                          {l.technicianName || defaultItOfficer || '—'}
                        </div>
                        {l.partsUsed && (
                          <div className="mt-0.5 text-slate-600 dark:text-slate-300">قطعه: {l.partsUsed}</div>
                        )}
                        {l.costAmount > 0 && (
                          <div className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatCurrencyRial(l.costAmount)}
                          </div>
                        )}
                      </td>
                      <td className="max-w-xs px-4 py-3 align-top text-xs leading-5 text-slate-600 dark:text-slate-300">
                        {l.notes || '—'}
                      </td>
                      <td className="px-4 py-3 align-top text-left">
                        <div className="flex items-center justify-end gap-1">
                          {linkedTicket && (
                            <button
                              type="button"
                              onClick={() => setViewingTicket(linkedTicket)}
                              title="مشاهده تیکت مرتبط"
                              className="rounded-lg p-1.5 text-[var(--tamin-primary)] hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteLogTarget(l)}
                            title="حذف سابقه سرویس"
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
      )}

      {/* Create (Step 1) / Edit Ticket Modal */}
      <DesktopModal
        open={formOpen}
        title={editingTicket ? `ویرایش تیکت ${editingTicket.ticketNumber}` : 'ثبت خرابی و تیکت تعمیر جدید'}
        subtitle={
          editingTicket
            ? [editingTicket.assetCode, editingTicket.assetTitle].filter(Boolean).join(' · ')
            : 'مخصوص ثبت خرابی و نقص فنی · وضعیت تجهیز به «در انتظار تعمیر» تغییر می‌کند'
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
              {saving ? 'در حال ذخیره...' : editingTicket ? 'ذخیره تغییرات' : 'ثبت تیکت خرابی'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {!editingTicket && <TicketStageStepper status="در انتظار تعمیر" />}

          <div className="space-y-3">
            <div className="form-section-title">۱. انتخاب تجهیز و شرح خرابی</div>
            {!editingTicket && (
              <div>
                <label className="mb-1.5 block text-xs font-medium">تجهیز معیوب</label>
                <select
                  value={form.assetId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const found = id ? assetById.get(id) : undefined;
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
                  <option value="">— انتخاب از لیست تجهیزات شعبه —</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.assetCode} | {buildAssetDisplayTitle(a)}
                      {a.currentEmployeeName ? ` (${a.currentEmployeeName})` : ''}
                    </option>
                  ))}
                </select>
                {(form.employeeName || form.locationName) && (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    تحویل‌گیرنده فعلی: <span className="font-semibold text-slate-700 dark:text-slate-200">{form.employeeName || '—'}</span>
                    {form.locationName ? ` · واحد: ${form.locationName}` : ''}
                  </p>
                )}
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
            <div className="form-section-title">۲. اولویت و ارجاع اولیه</div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

              {!editingTicket && (
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium">کارشناس ثبت‌کننده / پیگیری‌کننده</label>
                  <ComboInput
                    value={form.technicianName}
                    onChange={(val) => setForm({ ...form, technicianName: val })}
                    options={technicianSuggestions}
                    placeholder={defaultItOfficer || 'نام کارشناس فناوری اطلاعات'}
                  />
                </div>
              )}

              {editingTicket && (
                <>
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
                </>
              )}
            </div>
          </div>

          {editingTicket && (
            <div className="space-y-3">
              <div className="form-section-title">۳. نتیجه بررسی و اقدامات انجام‌شده</div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">نتیجه بررسی و شرح رفع ایراد</label>
                <textarea
                  rows={2}
                  value={form.solutionNotes}
                  onChange={(e) => setForm({ ...form, solutionNotes: e.target.value })}
                  placeholder="خلاصه اقدام یا قطعه تعویض‌شده..."
                  className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {!editingTicket && (
            <p className="rounded-lg border border-sky-200/80 bg-sky-50/60 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
              پس از ثبت خرابی، وضعیت تجهیز به‌صورت خودکار «در انتظار تعمیر» می‌شود. هزینه، قطعات مصرفی و شرح رفع ایراد را پس از انجام تعمیر در مرحله «تکمیل تعمیر» ثبت خواهید کرد.
            </p>
          )}
        </div>
      </DesktopModal>

      {/* Stage 1 -> Stage 2 Modal: Start Repair */}
      <DesktopModal
        open={Boolean(startTarget)}
        title={
          startTarget ? (
            <>
              شروع عملیات تعمیر · <span className="font-code text-[var(--tamin-primary)]">{startTarget.ticketNumber}</span>
            </>
          ) : (
            'شروع عملیات تعمیر'
          )
        }
        subtitle={
          startTarget
            ? [startTarget.assetCode, startTarget.assetTitle].filter(Boolean).join(' · ')
            : undefined
        }
        onClose={() => setStartTarget(null)}
        maxWidthClass="max-w-lg"
        onSubmit={handleConfirmStartRepair}
        footer={
          <>
            <button
              type="button"
              onClick={() => setStartTarget(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold"
            >
              <Play className="h-3.5 w-3.5" />
              {saving ? 'در حال ثبت...' : 'تأیید و شروع تعمیر'}
            </button>
          </>
        }
      >
        {startTarget && (
          <div className="space-y-4">
            <TicketStageStepper status="در حال تعمیر" />
            <div className="surface-subtle rounded-lg px-3.5 py-2.5 text-xs">
              <span className="text-slate-500">ایراد ثبت‌شده: </span>
              <span className="font-semibold text-slate-800 dark:text-slate-100">{startTarget.issueDescription}</span>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">کارشناس / تعمیرکار مسئول</label>
              <ComboInput
                value={startForm.technicianName}
                onChange={(val) => setStartForm((p) => ({ ...p, technicianName: val }))}
                options={technicianSuggestions}
                placeholder={defaultItOfficer || 'نام تعمیرکار یا کارشناس فناوری اطلاعات'}
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">محل انجام تعمیر</label>
                <select
                  value={startForm.repairLocation}
                  onChange={(e) => setStartForm((p) => ({ ...p, repairLocation: e.target.value }))}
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
                <label className="mb-1.5 block text-xs font-medium">مرکز سرویس / پیمانکار</label>
                <ComboInput
                  value={startForm.vendorOrServiceCenter}
                  onChange={(val) => setStartForm((p) => ({ ...p, vendorOrServiceCenter: val }))}
                  onCreateOption={(val) => persistMaintenanceOption('REPAIR_VENDOR', val, 'مراکز تعمیرات')}
                  options={vendors}
                  placeholder="واحد IT شعبه یا نام پیمانکار"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">یادداشت شروع تعمیر (اختیاری)</label>
              <input
                type="text"
                value={startForm.actionNote}
                onChange={(e) => setStartForm((p) => ({ ...p, actionNote: e.target.value }))}
                placeholder="مثلاً تحویل به شرکت گارانتی یا شروع عیب‌یابی سخت‌افزاری"
                className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
              />
            </div>
          </div>
        )}
      </DesktopModal>

      {/* Stage 2 -> Stage 3 Modal: Complete Repair & Deliver */}
      <DesktopModal
        open={Boolean(completeTarget)}
        title={
          completeTarget ? (
            <>
              ثبت نتیجه و تکمیل تعمیر · <span className="font-code text-emerald-700 dark:text-emerald-400">{completeTarget.ticketNumber}</span>
            </>
          ) : (
            'تکمیل تعمیر'
          )
        }
        subtitle={
          completeTarget
            ? [completeTarget.assetCode, completeTarget.assetTitle].filter(Boolean).join(' · ')
            : undefined
        }
        onClose={() => setCompleteTarget(null)}
        maxWidthClass="max-w-xl"
        onSubmit={handleConfirmCompleteRepair}
        footer={
          <>
            <button
              type="button"
              onClick={() => setCompleteTarget(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving ? 'در حال ثبت...' : 'تکمیل تعمیر و به‌روزرسانی وضعیت تجهیز'}
            </button>
          </>
        }
      >
        {completeTarget && (
          <div className="space-y-4">
            <TicketStageStepper status="تکمیل شده" />

            <div>
              <label className="mb-1.5 block text-xs font-medium">
                شرح اقدام انجام‌شده و رفع ایراد <span className="text-red-600">*</span>
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {COMMON_SOLUTIONS.map((sol) => (
                  <button
                    key={sol}
                    type="button"
                    onClick={() =>
                      setCompleteForm((prev) => ({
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
                rows={3}
                value={completeForm.solutionNotes}
                onChange={(e) => setCompleteForm((p) => ({ ...p, solutionNotes: e.target.value }))}
                placeholder="نتیجه نهایی تعمیر و اقدام انجام‌شده روی دستگاه..."
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">قطعات مصرفی / تعویض‌شده</label>
                <input
                  type="text"
                  value={completeForm.partsUsed}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, partsUsed: e.target.value }))}
                  placeholder="مثلاً پاور ۵۰۰ وات، رم ۸ گیگ..."
                  className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">هزینه تعمیر (تومان)</label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={completeForm.costAmount}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, costAmount: Number(e.target.value) }))}
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">کارشناس / تعمیرکار</label>
              <ComboInput
                value={completeForm.technicianName}
                onChange={(val) => setCompleteForm((p) => ({ ...p, technicianName: val }))}
                options={technicianSuggestions}
                placeholder={defaultItOfficer || 'نام کارشناس انجام‌دهنده'}
              />
            </div>

            {completeTarget.assetId && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  وضعیت جدید تجهیز پس از تعمیر
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: 'فعال - تحویل' as PostRepairAssetStatus, label: 'فعال - تحویل', desc: 'بازگشت به همکار' },
                      { value: 'موجود در انبار' as PostRepairAssetStatus, label: 'موجود در انبار', desc: 'انتقال به انبار IT' },
                      { value: 'اسقاطی' as PostRepairAssetStatus, label: 'اسقاطی', desc: 'غیرقابل تعمیر' },
                    ] as const
                  ).map((opt) => {
                    const active = completeForm.assetStatusAfterRepair === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setCompleteForm((p) => ({ ...p, assetStatusAfterRepair: opt.value }))}
                        className={`rounded-lg border px-2.5 py-2 text-right transition-colors ${
                          active
                            ? opt.value === 'اسقاطی'
                              ? 'border-red-400 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
                              : 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="mt-0.5 text-[10px] opacity-75">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </DesktopModal>

      {/* Periodic Service Log Modal */}
      <DesktopModal
        open={logModalOpen}
        title="ثبت سرویس دوره‌ای و نگهداری پیشگیرانه"
        subtitle="ثبت گردگیری، بازدید و سرویس پیشگیرانه · بدون تغییر وضعیت تجهیز و بدون باز کردن تیکت خرابی"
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
              {saving ? 'در حال ثبت...' : 'ثبت سابقه سرویس'}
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
              placeholder="مثلاً گردگیری سرور، سرویس چاپگر، بررسی باتری UPS"
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">تجهیز مرتبط (اختیاری)</label>
            <select
              value={logForm.assetId ?? ''}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                const found = id ? assetById.get(id) : undefined;
                setLogForm((prev) => ({
                  ...prev,
                  assetId: id,
                  assetCode: found?.assetCode || '',
                }));
              }}
              className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
            >
              <option value="">— سرویس عمومی شعبه (بدون تجهیز خاص) —</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.assetCode} | {buildAssetDisplayTitle(a)}
                  {a.currentEmployeeName ? ` (${a.currentEmployeeName})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium">کارشناس انجام‌دهنده</label>
              <ComboInput
                value={logForm.technicianName}
                onChange={(val) => setLogForm({ ...logForm, technicianName: val })}
                options={technicianSuggestions}
                placeholder={defaultItOfficer || 'نام کارشناس'}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium">هزینه (تومان · اختیاری)</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={logForm.costAmount}
                onChange={(e) => setLogForm({ ...logForm, costAmount: Number(e.target.value) })}
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">قطعات مصرف‌شده (اختیاری)</label>
            <input
              type="text"
              value={logForm.partsUsed}
              onChange={(e) => setLogForm({ ...logForm, partsUsed: e.target.value })}
              placeholder="مثلاً خمیر سیلیکون، باتری ۱۲ ولت..."
              className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">توضیحات فنی</label>
            <textarea
              rows={2}
              value={logForm.notes}
              onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
              placeholder="شرح دقیق سرویس انجام‌شده..."
              className="input-field w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </DesktopModal>

      {/* Ticket Details Modal (with Stepper + Linked Logs + Direct Next-Stage CTA) */}
      <DesktopModal
        open={Boolean(viewingTicket)}
        title={
          viewingTicket ? (
            <>
              جزئیات تیکت <span className="font-code text-[var(--tamin-primary)]">{viewingTicket.ticketNumber}</span>
            </>
          ) : (
            'جزئیات تیکت'
          )
        }
        subtitle={
          viewingTicket
            ? [viewingTicket.assetCode, viewingTicket.assetTitle].filter(Boolean).join(' · ')
            : undefined
        }
        onClose={() => setViewingTicket(null)}
        maxWidthClass="max-w-2xl"
        footer={
          viewingTicket && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {viewingTicket.status === 'در انتظار تعمیر' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingTicket;
                      setViewingTicket(null);
                      openStartRepairModal(target);
                    }}
                    className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                  >
                    <Play className="h-3.5 w-3.5" />
                    شروع تعمیر
                  </button>
                )}
                {(viewingTicket.status === 'در انتظار تعمیر' || viewingTicket.status === 'در حال تعمیر') && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingTicket;
                      setViewingTicket(null);
                      openCompleteRepairModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    ثبت نتیجه و تکمیل تعمیر
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingTicket;
                    setViewingTicket(null);
                    openEditTicket(target);
                  }}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  ویرایش
                </button>
              </div>
              <button
                type="button"
                onClick={() => setViewingTicket(null)}
                className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
              >
                بستن
              </button>
            </div>
          )
        }
      >
        {viewingTicket && (
          <div className="space-y-4 text-xs">
            <TicketStageStepper status={viewingTicket.status} />

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="text-[11px] font-semibold text-slate-500">شرح خرابی / ایراد</div>
              <div className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
                {viewingTicket.issueDescription}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">وضعیت</span>
                <span className="font-bold">{viewingTicket.status}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">اولویت</span>
                <span className={priorityClass(viewingTicket.priority)}>{viewingTicket.priority}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">همکار / واحد</span>
                <span className="font-semibold">
                  {[viewingTicket.employeeName, viewingTicket.locationName].filter(Boolean).join(' · ') || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">مرکز تعمیر</span>
                <span className="font-semibold">{viewingTicket.vendorOrServiceCenter || '—'}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">نوع و محل تعمیر</span>
                <span className="font-semibold">
                  {[viewingTicket.repairType, viewingTicket.repairLocation].filter(Boolean).join(' · ') || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">هزینه</span>
                <span className="font-semibold tabular-nums">{formatCurrencyRial(viewingTicket.costAmount)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">تاریخ ثبت</span>
                <span className="font-semibold tabular-nums">{formatJalali(viewingTicket.sentDate)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">تاریخ تکمیل</span>
                <span className="font-semibold tabular-nums">
                  {viewingTicket.returnDate ? formatJalali(viewingTicket.returnDate) : '—'}
                </span>
              </div>
            </div>

            {viewingTicket.solutionNotes && (
              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">گزارش اقدام و رفع ایراد</div>
                <p className="mt-1 whitespace-pre-wrap leading-6 text-slate-700 dark:text-slate-200">
                  {viewingTicket.solutionNotes}
                </p>
              </div>
            )}

            {viewingTicketLogs.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  تاریخچه اقدامات این تیکت ({toPersianDigits(viewingTicketLogs.length)})
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {viewingTicketLogs.map((lg) => (
                    <div key={lg.id} className="flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5">
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{lg.actionTitle}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {[lg.technicianName, lg.partsUsed ? `قطعه: ${lg.partsUsed}` : '', lg.notes]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums">{formatJalaliDateTime(lg.loggedAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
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
        title="حذف سابقه سرویس"
        message={deleteLogTarget ? `آیا از حذف سابقه «${deleteLogTarget.actionTitle}» مطمئن هستید؟` : ''}
        confirmLabel="حذف سابقه"
        loading={saving}
        onConfirm={handleDeleteLog}
        onCancel={() => setDeleteLogTarget(null)}
      />
    </div>
  );
}
