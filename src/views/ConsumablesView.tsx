import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  UserSearch,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
import type {
  Asset,
  Branch,
  ConfigOption,
  Consumable,
  ConsumableIssue,
  Employee,
  LocationItem,
} from '../types/taminnet';
import { buildAssetDisplayTitle } from '../utils/format';
import { formatJalali, toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface ConsumablesViewProps {
  branch: Branch;
  consumables: Consumable[];
  consumableIssues: ConsumableIssue[];
  employees: Employee[];
  locations: LocationItem[];
  assets: Asset[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function ConsumablesView({
  branch,
  consumables,
  consumableIssues,
  employees,
  locations,
  assets,
  configOptions,
  onRefresh,
  onToast,
}: ConsumablesViewProps) {
  const [activeTab, setActiveTab] = useState<'stock' | 'issues'>('stock');

  // Stock tab filters
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Issues tab filters
  const [issueSearch, setIssueSearch] = useState('');
  const [issueEmployeeFilter, setIssueEmployeeFilter] = useState<string>('ALL');
  const [issueItemFilter, setIssueItemFilter] = useState<string>('');

  // Create / Edit Consumable modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Consumable | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'کارتریج و تونر',
    compatibleModel: '',
    quantity: 1,
    minThreshold: 2,
    unit: 'عدد',
    notes: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<Consumable | null>(null);

  // IssueConsumableDialog modal
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueTargetConsumable, setIssueTargetConsumable] = useState<Consumable | null>(null);
  const [issueForm, setIssueForm] = useState({
    consumableId: null as number | null,
    consumableName: '',
    category: '',
    unit: 'عدد',
    quantity: 1,
    employeeId: null as number | null,
    employeeName: '',
    locationName: '',
    assetId: null as number | null,
    assetCode: '',
    assetTitle: '',
    notes: '',
  });
  const [empPickerOpen, setEmpPickerOpen] = useState(false);

  // Delete issue confirmation modal (with restore stock option)
  const [deleteIssueTarget, setDeleteIssueTarget] = useState<ConsumableIssue | null>(null);
  const [restoreStockOnDelete, setRestoreStockOnDelete] = useState(true);

  const [saving, setSaving] = useState(false);

  const categories = configOptions.filter((o) => o.category === 'CONSUMABLE_CAT').map((o) => o.optionValue);
  const units = configOptions.filter((o) => o.category === 'CONSUMABLE_UNIT').map((o) => o.optionValue);
  const locationNames = useMemo(() => locations.map((l) => l.name), [locations]);

  // Map each consumable (by id or lowercase name) to its latest issue record
  const latestIssueByConsumable = useMemo(() => {
    const byId = new Map<number, ConsumableIssue>();
    const byName = new Map<string, ConsumableIssue>();
    for (const iss of consumableIssues) {
      if (iss.consumableId !== null) {
        const cur = byId.get(iss.consumableId);
        if (!cur || iss.issuedAt > cur.issuedAt) byId.set(iss.consumableId, iss);
      }
      const key = iss.consumableName.trim().toLowerCase();
      const curByName = byName.get(key);
      if (!curByName || iss.issuedAt > curByName.issuedAt) byName.set(key, iss);
    }
    return { byId, byName };
  }, [consumableIssues]);

  const getLatestIssue = (item: Consumable): ConsumableIssue | undefined =>
    latestIssueByConsumable.byId.get(item.id) ||
    latestIssueByConsumable.byName.get(item.name.trim().toLowerCase());

  const lowStockCount = useMemo(
    () => consumables.filter((c) => c.quantity <= c.minThreshold).length,
    [consumables]
  );

  const filteredStock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return consumables.filter((c) => {
      if (onlyLowStock && c.quantity > c.minThreshold) return false;
      if (!q) return true;
      return [c.name, c.category, c.compatibleModel, c.notes].join(' ').toLowerCase().includes(q);
    });
  }, [consumables, search, onlyLowStock]);

  // Unique employee names present in issue history for quick filter
  const issueRecipientNames = useMemo(() => {
    const set = new Set<string>();
    consumableIssues.forEach((i) => {
      if (i.employeeName.trim()) set.add(i.employeeName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [consumableIssues]);

  const filteredIssues = useMemo(() => {
    const q = toEnglishDigits(issueSearch).trim().toLowerCase();
    return consumableIssues.filter((iss) => {
      if (issueEmployeeFilter !== 'ALL' && iss.employeeName.trim() !== issueEmployeeFilter) return false;
      if (issueItemFilter && iss.consumableName.trim().toLowerCase() !== issueItemFilter.trim().toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return [
        iss.consumableName,
        iss.category,
        iss.employeeName,
        iss.locationName,
        iss.assetCode,
        iss.assetTitle,
        iss.notes,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [consumableIssues, issueSearch, issueEmployeeFilter, issueItemFilter]);

  // Smart Previous History for IssueConsumableDialog
  const employeeItemHistory = useMemo(() => {
    const empName = issueForm.employeeName.trim().toLowerCase();
    const itemName = issueForm.consumableName.trim().toLowerCase();
    if (!empName || !itemName) return null;

    const matches = consumableIssues
      .filter((iss) => {
        const sameItem =
          (issueForm.consumableId !== null && iss.consumableId === issueForm.consumableId) ||
          iss.consumableName.trim().toLowerCase() === itemName;
        const sameEmp =
          (issueForm.employeeId !== null && iss.employeeId === issueForm.employeeId) ||
          iss.employeeName.trim().toLowerCase() === empName;
        return sameItem && sameEmp;
      })
      .sort((a, b) => b.issuedAt - a.issuedAt);

    if (matches.length === 0) return { count: 0, totalQty: 0, latest: null as ConsumableIssue | null };
    const totalQty = matches.reduce((acc, m) => acc + Math.max(1, m.quantity), 0);
    return {
      count: matches.length,
      totalQty,
      latest: matches[0],
    };
  }, [consumableIssues, issueForm.consumableId, issueForm.consumableName, issueForm.employeeId, issueForm.employeeName]);

  // Assets prioritized for selected employee in IssueConsumableDialog
  const groupedAssets = useMemo(() => {
    const empId = issueForm.employeeId;
    const empName = issueForm.employeeName.trim().toLowerCase();
    const assigned: Asset[] = [];
    const others: Asset[] = [];
    for (const a of assets) {
      const belongs =
        (empId !== null && a.currentEmployeeId === empId) ||
        (Boolean(empName) && a.currentEmployeeName.trim().toLowerCase() === empName);
      if (belongs) assigned.push(a);
      else others.push(a);
    }
    return { assigned, others };
  }, [assets, issueForm.employeeId, issueForm.employeeName]);

  const handleDownloadConsumablesExcel = async () => {
    try {
      await api.downloadConsumablesReport(branch.id, branch.branchCode);
      onToast('گزارش اکسل موجودی قطعات مصرفی دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل مصرفی', 'error');
    }
  };

  const handleDownloadIssuesExcel = async () => {
    try {
      const empFilter = issueEmployeeFilter !== 'ALL' ? issueEmployeeFilter : undefined;
      await api.downloadConsumableIssuesReport(branch.id, branch.branchCode, empFilter);
      onToast(
        empFilter
          ? `گزارش اکسل سوابق تحویل اقلام مصرفی به ${empFilter} دانلود شد.`
          : 'گزارش اکسل سوابق تحویل اقلام مصرفی شعبه دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل تحویل مصرفی', 'error');
    }
  };

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      category: categories[0] || 'کارتریج و تونر',
      compatibleModel: '',
      quantity: 1,
      minThreshold: 2,
      unit: units[0] || 'عدد',
      notes: '',
    });
    setFormOpen(true);
  };

  const openEdit = (c: Consumable) => {
    setEditing(c);
    setForm({
      name: c.name,
      category: c.category,
      compatibleModel: c.compatibleModel,
      quantity: c.quantity,
      minThreshold: c.minThreshold,
      unit: c.unit,
      notes: c.notes,
    });
    setFormOpen(true);
  };

  const openIssueModal = (item: Consumable | null) => {
    setIssueTargetConsumable(item);
    setIssueForm({
      consumableId: item?.id ?? null,
      consumableName: item?.name ?? '',
      category: item?.category ?? (categories[0] || 'کارتریج و تونر'),
      unit: item?.unit ?? (units[0] || 'عدد'),
      quantity: 1,
      employeeId: null,
      employeeName: '',
      locationName: '',
      assetId: null,
      assetCode: '',
      assetTitle: '',
      notes: '',
    });
    setIssueModalOpen(true);
  };

  const handleJumpToItemHistory = (itemName: string) => {
    setIssueItemFilter(itemName);
    setIssueEmployeeFilter('ALL');
    setIssueSearch('');
    setActiveTab('issues');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      onToast('نام قطعه مصرفی الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.updateConsumable(editing.id, form);
        onToast('قطعه مصرفی به‌روزرسانی شد.');
      } else {
        await api.createConsumable(branch.id, form);
        onToast('قطعه مصرفی جدید ثبت شد.');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره قطعه مصرفی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueForm.consumableName.trim()) {
      onToast('انتخاب یا وارد کردن نام کالا الزامی است.', 'error');
      return;
    }
    if (!issueForm.employeeName.trim()) {
      onToast('نام همکار تحویل‌گیرنده الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createConsumableIssue(branch.id, {
        consumableId: issueForm.consumableId,
        consumableName: issueForm.consumableName.trim(),
        category: issueForm.category.trim(),
        unit: issueForm.unit.trim() || 'عدد',
        quantity: Math.max(1, Number(issueForm.quantity) || 1),
        employeeId: issueForm.employeeId,
        employeeName: issueForm.employeeName.trim(),
        locationName: issueForm.locationName.trim(),
        assetId: issueForm.assetId,
        assetCode: issueForm.assetCode.trim(),
        assetTitle: issueForm.assetTitle.trim(),
        notes: issueForm.notes.trim(),
      });
      onToast(
        `تحویل ${toPersianDigits(issueForm.quantity)} ${issueForm.unit} «${issueForm.consumableName}» به ${issueForm.employeeName} ثبت و از موجودی کسر شد.`
      );
      setIssueModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت تحویل کالای مصرفی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (item: Consumable, delta: number) => {
    try {
      await api.adjustConsumable(item.id, delta);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تغییر موجودی', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteConsumable(deleteTarget.id);
      onToast('قطعه مصرفی حذف شد.');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteIssue = async () => {
    if (!deleteIssueTarget) return;
    setSaving(true);
    try {
      const res = await api.deleteConsumableIssue(deleteIssueTarget.id, restoreStockOnDelete);
      onToast(
        res.restoredStock
          ? `سابقه تحویل حذف شد و ${toPersianDigits(deleteIssueTarget.quantity)} ${deleteIssueTarget.unit} به موجودی انبار بازگردانده شد.`
          : 'سابقه تحویل حذف شد.'
      );
      setDeleteIssueTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف سابقه تحویل', 'error');
    } finally {
      setSaving(false);
    }
  };

  const selectedConsumableObj = useMemo(() => {
    if (issueTargetConsumable) return issueTargetConsumable;
    if (issueForm.consumableId) return consumables.find((c) => c.id === issueForm.consumableId) || null;
    return null;
  }, [issueTargetConsumable, issueForm.consumableId, consumables]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">اقلام مصرفی و تحویل به پرسنل</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`${toPersianDigits(consumables.length)} قلم در انبار | ${toPersianDigits(lowStockCount)} قلم در آستانه اتمام | ${toPersianDigits(consumableIssues.length)} سابقه تحویل`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'stock' ? (
            <>
              <button
                type="button"
                onClick={handleDownloadConsumablesExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                گزارش اکسل موجودی
              </button>
              <button
                type="button"
                onClick={openNew}
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                افزودن قطعه مصرفی
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleDownloadIssuesExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                {issueEmployeeFilter !== 'ALL'
                  ? `گزارش اکسل تحویل | ${issueEmployeeFilter}`
                  : 'گزارش اکسل سوابق تحویل'}
              </button>
              <button
                type="button"
                onClick={() => openIssueModal(consumables[0] || null)}
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
                ثبت تحویل به همکار
              </button>
            </>
          )}
        </div>
      </div>

      {/* Two-Tab Navigation: موجودی انبار | سوابق تحویل پرسنل */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('stock')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              activeTab === 'stock'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            موجودی انبار ({toPersianDigits(consumables.length)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('issues')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              activeTab === 'issues'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            سوابق تحویل پرسنل ({toPersianDigits(consumableIssues.length)})
          </button>
        </div>

        {activeTab === 'stock' && (
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setOnlyLowStock(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                !onlyLowStock
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              همه اقلام
            </button>
            <button
              type="button"
              onClick={() => setOnlyLowStock(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                onlyLowStock
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              کسری موجودی ({toPersianDigits(lowStockCount)})
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: موجودی انبار */}
      {activeTab === 'stock' ? (
        <>
          <div className="surface-panel rounded-xl p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو با نام کالا، مدل سازگار یا دسته‌بندی..."
                className="input-field w-full rounded-lg py-2 pl-4 pr-10 text-sm"
              />
            </div>
          </div>

          <div className="surface-panel overflow-hidden rounded-xl">
            {filteredStock.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                قطعه مصرفی ثبت نشده است.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                      <th className="px-4 py-3 whitespace-nowrap">نام کالا و مدل سازگار</th>
                      <th className="px-4 py-3 whitespace-nowrap">موجودی فعلی</th>
                      <th className="px-4 py-3 whitespace-nowrap">وضعیت انبار</th>
                      <th className="px-4 py-3 whitespace-nowrap">آخرین تحویل به همکار</th>
                      <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredStock.map((item) => {
                      const isLow = item.quantity <= item.minThreshold;
                      const latest = getLatestIssue(item);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 align-middle">
                            <div className="font-semibold">{item.name}</div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {[item.category, item.compatibleModel].filter(Boolean).join(' | ') || '—'}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleAdjust(item, -1)}
                                disabled={item.quantity <= 0}
                                className="rounded border border-slate-300 p-1 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                                aria-label="کاهش موجودی"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[64px] text-center font-semibold tabular-nums">
                                {toPersianDigits(item.quantity)} {item.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAdjust(item, 1)}
                                className="rounded border border-slate-300 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                                aria-label="افزایش موجودی"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle text-xs whitespace-nowrap">
                            {isLow ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                نیازمند شارژ | حداقل {toPersianDigits(item.minThreshold)}
                              </span>
                            ) : (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">موجودی کافی</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle text-xs">
                            {latest ? (
                              <button
                                type="button"
                                onClick={() => handleJumpToItemHistory(item.name)}
                                className="group block text-right hover:text-[var(--tamin-primary)]"
                                title="مشاهده کل سوابق تحویل این کالا"
                              >
                                <div className="font-medium text-slate-800 group-hover:text-[var(--tamin-primary)] dark:text-slate-100">
                                  {latest.employeeName} | {formatJalali(latest.issuedAt)}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {[
                                    `${toPersianDigits(latest.quantity)} ${latest.unit}`,
                                    latest.assetTitle || latest.assetCode,
                                  ]
                                    .filter(Boolean)
                                    .join(' | ')}
                                </div>
                              </button>
                            ) : (
                              <span className="text-slate-400">بدون سابقه تحویل</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openIssueModal(item)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tamin-primary)]/40 bg-[var(--tamin-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--tamin-primary)] hover:bg-[var(--tamin-primary)] hover:text-white transition-colors whitespace-nowrap"
                              >
                                <Send className="h-3.5 w-3.5" />
                                تحویل به همکار
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                title="ویرایش"
                                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                title="حذف"
                                className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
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
        </>
      ) : (
        /* TAB 2: سوابق تحویل پرسنل */
        <>
          <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={issueSearch}
                onChange={(e) => setIssueSearch(e.target.value)}
                placeholder="جستجو بر اساس نام کالا، همکار، واحد یا کد اموال تجهیز..."
                className="input-field w-full rounded-lg py-2 pl-4 pr-10 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={issueEmployeeFilter}
                onChange={(e) => setIssueEmployeeFilter(e.target.value)}
                className="input-field rounded-lg px-3 py-2 text-xs font-medium"
              >
                <option value="ALL">همه پرسنل</option>
                {issueRecipientNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              {issueItemFilter && (
                <button
                  type="button"
                  onClick={() => setIssueItemFilter('')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>کالا: {issueItemFilter}</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="surface-panel overflow-hidden rounded-xl">
            {filteredIssues.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                سابقه تحویل کالای مصرفی ثبت نشده است.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                      <th className="px-4 py-3 whitespace-nowrap">تاریخ تحویل</th>
                      <th className="px-4 py-3 whitespace-nowrap">کالا و تعداد</th>
                      <th className="px-4 py-3 whitespace-nowrap">همکار تحویل‌گیرنده و واحد</th>
                      <th className="px-4 py-3 whitespace-nowrap">تجهیز / پرینتر مقصد</th>
                      <th className="px-4 py-3 whitespace-nowrap">توضیحات</th>
                      <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredIssues.map((iss) => (
                      <tr key={iss.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 align-top text-xs font-medium whitespace-nowrap tabular-nums">
                          {formatJalali(iss.issuedAt)}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold">{iss.consumableName}</div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {`${toPersianDigits(iss.quantity)} ${iss.unit}`}
                            {iss.category ? ` | ${iss.category}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top text-xs">
                          <div className="font-semibold text-slate-900 dark:text-white">{iss.employeeName}</div>
                          <div className="mt-0.5 text-slate-500 dark:text-slate-400">{iss.locationName || '—'}</div>
                        </td>
                        <td className="px-4 py-3 align-top text-xs">
                          {iss.assetCode || iss.assetTitle ? (
                            <>
                              {iss.assetCode && (
                                <div className="font-code font-bold text-[var(--tamin-primary)]">{iss.assetCode}</div>
                              )}
                              {iss.assetTitle && (
                                <div className="mt-0.5 text-slate-600 dark:text-slate-300">{iss.assetTitle}</div>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="max-w-xs px-4 py-3 align-top text-xs text-slate-600 dark:text-slate-300">
                          {iss.notes || '—'}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteIssueTarget(iss);
                                setRestoreStockOnDelete(Boolean(iss.consumableId));
                              }}
                              title="حذف سابقه تحویل"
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
        </>
      )}

      {/* Modal 1: Create / Edit Consumable */}
      {formOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-lg rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editing ? 'ویرایش قطعه مصرفی' : 'افزودن قطعه مصرفی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  نام قطعه مصرفی <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="کارتریج HP 26A"
                  className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">دسته‌بندی</label>
                  <ComboInput
                    value={form.category}
                    onChange={(val) => setForm({ ...form, category: val })}
                    options={categories}
                    placeholder="انتخاب یا تایپ دسته"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">مدل سازگار</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.compatibleModel}
                    onChange={(e) => setForm({ ...form, compatibleModel: e.target.value })}
                    placeholder="HP M402dn"
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">موجودی</label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">حداقل هشدار</label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={form.minThreshold}
                    onChange={(e) => setForm({ ...form, minThreshold: Number(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">واحد شمارش</label>
                  <ComboInput
                    value={form.unit}
                    onChange={(val) => setForm({ ...form, unit: val })}
                    options={units}
                    placeholder="عدد، بسته..."
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">توضیحات</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
                >
                  انصراف
                </button>
                <button type="submit" disabled={saving} className="btn-primary rounded-lg px-5 py-2 text-sm font-semibold">
                  ذخیره
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: IssueConsumableDialog — ثبت تحویل به همکار با هشدار هوشمند سابقه قبلی */}
      {issueModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-[1.14rem] font-semibold">ثبت تحویل کالای مصرفی به همکار</h3>
                {selectedConsumableObj && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {selectedConsumableObj.name} | موجودی فعلی: {toPersianDigits(selectedConsumableObj.quantity)}{' '}
                    {selectedConsumableObj.unit}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIssueModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveIssue} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {/* Consumable selector if not locked to one item */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium">
                    کالای مصرفی <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={issueForm.consumableId ?? ''}
                    onChange={(e) => {
                      const id = e.target.value ? Number(e.target.value) : null;
                      const found = consumables.find((c) => c.id === id) || null;
                      setIssueTargetConsumable(found);
                      setIssueForm((prev) => ({
                        ...prev,
                        consumableId: id,
                        consumableName: found?.name || prev.consumableName,
                        category: found?.category || prev.category,
                        unit: found?.unit || prev.unit,
                      }));
                    }}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="">— انتخاب از انبار مصرفی —</option>
                    {consumables.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} | موجودی: {toPersianDigits(c.quantity)} {c.unit}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    تعداد تحویل <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    dir="ltr"
                    value={issueForm.quantity}
                    onChange={(e) => setIssueForm({ ...issueForm, quantity: Math.max(1, Number(e.target.value) || 1) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm font-bold"
                    required
                  />
                </div>
              </div>

              {selectedConsumableObj && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  موجودی پس از ثبت تحویل:{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {toPersianDigits(Math.max(0, selectedConsumableObj.quantity - issueForm.quantity))}{' '}
                    {selectedConsumableObj.unit}
                  </span>
                </div>
              )}

              {/* Recipient Selection (Searchable Employee Picker or Manual Entry) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    همکار تحویل‌گیرنده <span className="text-red-600">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={issueForm.employeeName}
                      onChange={(e) =>
                        setIssueForm({ ...issueForm, employeeId: null, employeeName: e.target.value })
                      }
                      placeholder="انتخاب یا تایپ نام همکار"
                      className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setEmpPickerOpen(true)}
                      title="جستجو در لیست پرسنل"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <UserSearch className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">واحد / اتاق همکار</label>
                  <ComboInput
                    value={issueForm.locationName}
                    onChange={(val) => setIssueForm({ ...issueForm, locationName: val })}
                    options={locationNames}
                    placeholder="انتخاب یا تایپ واحد"
                  />
                </div>
              </div>

              {/* Smart Previous-History Alert Card */}
              {employeeItemHistory && (
                employeeItemHistory.latest ? (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs dark:border-amber-800/70 dark:bg-amber-950/35">
                    <div className="flex items-center justify-between gap-2 font-semibold text-amber-900 dark:text-amber-300">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        سابقه تحویل قبلی این کالا به {issueForm.employeeName}
                      </span>
                      <span className="tabular-nums">
                        مجموع دریافتی: {toPersianDigits(employeeItemHistory.totalQty)} {issueForm.unit} ({toPersianDigits(employeeItemHistory.count)} نوبت)
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 text-amber-800 dark:text-amber-200/90">
                      <div>
                        آخرین تحویل: <span className="font-semibold">{formatJalali(employeeItemHistory.latest.issuedAt)}</span> | تعداد:{' '}
                        <span className="font-semibold">
                          {toPersianDigits(employeeItemHistory.latest.quantity)} {employeeItemHistory.latest.unit}
                        </span>
                      </div>
                      {(employeeItemHistory.latest.assetCode || employeeItemHistory.latest.assetTitle) && (
                        <div>
                          تجهیز مقصد:{' '}
                          <span className="font-medium">
                            {[employeeItemHistory.latest.assetCode, employeeItemHistory.latest.assetTitle]
                              .filter(Boolean)
                              .join(' | ')}
                          </span>
                        </div>
                      )}
                      {employeeItemHistory.latest.notes && (
                        <div>توضیحات قبلی: {employeeItemHistory.latest.notes}</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>تاکنون سابقه تحویل «{issueForm.consumableName}» برای این همکار ثبت نشده است.</span>
                  </div>
                )
              )}

              {/* Target Asset / Printer / System (prioritizing employee's own assets) */}
              <div>
                <label className="mb-1.5 block text-xs font-medium">تجهیز / پرینتر / سیستم مقصد</label>
                <select
                  value={issueForm.assetId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const found = assets.find((a) => a.id === id);
                    setIssueForm((prev) => ({
                      ...prev,
                      assetId: id,
                      assetCode: found?.assetCode || '',
                      assetTitle: found ? buildAssetDisplayTitle(found) : '',
                    }));
                  }}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">— بدون اتصال به تجهیز خاص —</option>
                  {groupedAssets.assigned.length > 0 && (
                    <optgroup label="تجهیزات تحویلی به این همکار">
                      {groupedAssets.assigned.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.assetCode} | {buildAssetDisplayTitle(a)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="سایر تجهیزات شعبه">
                    {groupedAssets.others.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.assetCode} | {buildAssetDisplayTitle(a)}
                        {a.currentEmployeeName ? ` | ${a.currentEmployeeName}` : ''}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">توضیحات تحویل</label>
                <textarea
                  rows={2}
                  value={issueForm.notes}
                  onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })}
                  placeholder="تعویض کارتریج خالی، خرابی ماوس قبلی، تحویل کابل برق..."
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIssueModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  ثبت تحویل و کسر از موجودی
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Searchable Picker Modal */}
      <EmployeePickerModal
        open={empPickerOpen}
        employees={employees}
        onSelect={(emp) => {
          if (emp) {
            setIssueForm((prev) => ({
              ...prev,
              employeeId: emp.id,
              employeeName: emp.fullName,
              locationName: emp.defaultLocation || prev.locationName,
            }));
          }
        }}
        onClose={() => setEmpPickerOpen(false)}
      />

      {/* Delete Consumable Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف قطعه مصرفی"
        message={deleteTarget ? `آیا از حذف «${deleteTarget.name}» از انبار مصرفی مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Delete Issue History Confirmation with Restore Stock Checkbox */}
      {deleteIssueTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-md rounded-xl p-6 shadow-xl">
            <h3 className="text-[1.14rem] font-semibold">حذف سابقه تحویل اقلام مصرفی</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
              آیا از حذف سابقه تحویل {toPersianDigits(deleteIssueTarget.quantity)} {deleteIssueTarget.unit} «
              {deleteIssueTarget.consumableName}» به {deleteIssueTarget.employeeName} مطمئن هستید؟
            </p>

            {deleteIssueTarget.consumableId !== null && (
              <label className="mt-4 flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800/60">
                <input
                  type="checkbox"
                  checked={restoreStockOnDelete}
                  onChange={(e) => setRestoreStockOnDelete(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--tamin-primary)]"
                />
                <span>
                  بازگرداندن {toPersianDigits(deleteIssueTarget.quantity)} {deleteIssueTarget.unit} به موجودی انبار
                </span>
              </label>
            )}

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteIssueTarget(null)}
                disabled={saving}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleDeleteIssue}
                disabled={saving}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                حذف سابقه
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
