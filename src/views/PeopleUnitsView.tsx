import React, { useMemo, useState } from 'react';
import {
  Building,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { Asset, Branch, ConfigOption, Employee, LocationItem } from '../types/taminnet';
import { toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface PeopleUnitsViewProps {
  branch: Branch;
  employees: Employee[];
  locations: LocationItem[];
  assets: Asset[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function PeopleUnitsView({
  branch,
  employees,
  locations,
  assets,
  configOptions,
  onRefresh,
  onToast,
}: PeopleUnitsViewProps) {
  const [tab, setTab] = useState<'employees' | 'locations'>('employees');
  const [search, setSearch] = useState('');

  // Employee Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empForm, setEmpForm] = useState({
    fullName: '',
    personnelNumber: '',
    nationalCode: '',
    defaultLocation: '',
    roleTitle: '',
    phoneNumber: '',
    extensionNumber: '',
  });
  const [deleteEmpTarget, setDeleteEmpTarget] = useState<Employee | null>(null);

  // Location Modal
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<LocationItem | null>(null);
  const [locForm, setLocForm] = useState({
    name: '',
    floor: 'همکف',
    building: '',
    roomCode: '',
    isStorage: 0,
  });
  const [deleteLocTarget, setDeleteLocTarget] = useState<LocationItem | null>(null);

  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  const jobRoles = configOptions.filter((o) => o.category === 'JOB_ROLE').map((o) => o.optionValue);

  const assetCountByEmp = useMemo(() => {
    const map = new Map<number, number>();
    assets.forEach((a) => {
      if (a.currentEmployeeId) {
        map.set(a.currentEmployeeId, (map.get(a.currentEmployeeId) || 0) + 1);
      }
    });
    return map;
  }, [assets]);

  const filteredEmployees = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) =>
      [e.fullName, e.personnelNumber, e.nationalCode, e.defaultLocation, e.roleTitle, e.extensionNumber]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [employees, search]);

  const openNewEmp = () => {
    setEditingEmp(null);
    setEmpForm({
      fullName: '',
      personnelNumber: '',
      nationalCode: '',
      defaultLocation: locations[0]?.name || '',
      roleTitle: '',
      phoneNumber: '',
      extensionNumber: '',
    });
    setEmpModalOpen(true);
  };

  const openEditEmp = (emp: Employee) => {
    setEditingEmp(emp);
    setEmpForm({
      fullName: emp.fullName,
      personnelNumber: emp.personnelNumber,
      nationalCode: emp.nationalCode,
      defaultLocation: emp.defaultLocation,
      roleTitle: emp.roleTitle,
      phoneNumber: emp.phoneNumber,
      extensionNumber: emp.extensionNumber,
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.fullName.trim()) {
      onToast('نام و نام خانوادگی الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingEmp) {
        await api.updateEmployee(editingEmp.id, empForm);
        onToast('مشخصات همکار به‌روزرسانی شد.');
      } else {
        await api.createEmployee(branch.id, empForm);
        onToast('همکار جدید ثبت شد.');
      }
      setEmpModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره همکار', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEmp = async () => {
    if (!deleteEmpTarget) return;
    setSaving(true);
    try {
      await api.deleteEmployee(deleteEmpTarget.id);
      onToast('همکار حذف شد.');
      setDeleteEmpTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const res = await api.importEmployeesExcel(branch.id, file);
      onToast(
        `ورود گروهی انجام شد: ${toPersianDigits(res.added)} همکار جدید | ${toPersianDigits(res.updated)} همکار به‌روزرسانی شد.`
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ورود فایل اکسل', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleEmployeeHandover = async (emp: Employee) => {
    const count = assetCountByEmp.get(emp.id) || 0;
    if (count === 0) {
      onToast('هیچ تجهیزی به نام این همکار ثبت نشده است.', 'error');
      return;
    }
    try {
      await api.downloadHandoverReceipt(branch.id, emp.id);
      onToast(`صورتجلسه رسمی تحویل اموال ${emp.fullName} دانلود شد.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در صدور صورتجلسه', 'error');
    }
  };

  const openNewLoc = () => {
    setEditingLoc(null);
    setLocForm({ name: '', floor: 'همکف', building: '', roomCode: '', isStorage: 0 });
    setLocModalOpen(true);
  };

  const openEditLoc = (loc: LocationItem) => {
    setEditingLoc(loc);
    setLocForm({
      name: loc.name,
      floor: loc.floor || 'همکف',
      building: loc.building,
      roomCode: loc.roomCode,
      isStorage: loc.isStorage,
    });
    setLocModalOpen(true);
  };

  const handleSaveLoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locForm.name.trim()) {
      onToast('نام واحد الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingLoc) {
        await api.updateLocation(editingLoc.id, locForm);
        onToast('مشخصات واحد به‌روزرسانی شد.');
      } else {
        await api.createLocation(branch.id, locForm);
        onToast('واحد جدید ثبت شد.');
      }
      setLocModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره واحد', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLoc = async () => {
    if (!deleteLocTarget) return;
    setSaving(true);
    try {
      await api.deleteLocation(deleteLocTarget.id);
      onToast('واحد حذف شد.');
      setDeleteLocTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف واحد', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">پرسنل و واحدهای شعبه</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`${toPersianDigits(employees.length)} همکار | ${toPersianDigits(locations.length)} واحد و اتاق`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'employees' ? (
            <>
              <button
                type="button"
                onClick={() => api.downloadEmployeeTemplate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                قالب اکسل پرسنل
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                <Upload className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{importing ? 'در حال ورود...' : 'ورود گروهی از اکسل'}</span>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handleImportExcel}
                  disabled={importing}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={openNewEmp}
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                افزودن همکار
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={openNewLoc}
              className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              افزودن واحد جدید
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('employees')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'employees'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            پرسنل شعبه ({toPersianDigits(employees.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('locations')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'locations'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Building className="h-3.5 w-3.5" />
            واحدها و اتاق‌ها ({toPersianDigits(locations.length)})
          </button>
        </div>

        {tab === 'employees' && (
          <div className="relative w-72">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام، کد پرسنلی، کد ملی یا واحد..."
              className="input-field w-full rounded-lg py-2 pl-3 pr-9 text-xs"
            />
          </div>
        )}
      </div>

      {tab === 'employees' ? (
        <div className="surface-panel overflow-hidden rounded-xl">
          {filteredEmployees.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              همکاری ثبت نشده است. می‌توانید به‌صورت تکی یا از طریق ورود گروهی اکسل پرسنل شعبه را وارد کنید.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                    <th className="px-4 py-3 whitespace-nowrap">نام و نام خانوادگی</th>
                    <th className="px-4 py-3 whitespace-nowrap">کد پرسنلی | کد ملی</th>
                    <th className="px-4 py-3 whitespace-nowrap">واحد و سمت</th>
                    <th className="px-4 py-3 whitespace-nowrap">تلفن | داخلی</th>
                    <th className="px-4 py-3 whitespace-nowrap">اموال تحویلی</th>
                    <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEmployees.map((emp) => {
                    const count = assetCountByEmp.get(emp.id) || 0;
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-semibold">{emp.fullName}</td>
                        <td className="px-4 py-3 font-code text-xs text-slate-600 dark:text-slate-300">
                          {[emp.personnelNumber, emp.nationalCode].filter(Boolean).join(' | ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium">{emp.defaultLocation || '—'}</div>
                          {emp.roleTitle && <div className="mt-0.5 text-slate-500 dark:text-slate-400">{emp.roleTitle}</div>}
                        </td>
                        <td className="px-4 py-3 font-code text-xs text-slate-600 dark:text-slate-300">
                          {[emp.phoneNumber, emp.extensionNumber].filter(Boolean).join(' | ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold tabular-nums">
                          {toPersianDigits(count)} قلم
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleEmployeeHandover(emp)}
                              title="صدور صورتجلسه رسمی اکسل"
                              className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                            >
                              <FileSpreadsheet className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditEmp(emp)}
                              title="ویرایش"
                              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteEmpTarget(emp)}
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
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {locations.map((loc) => (
            <div key={loc.id} className="surface-panel flex flex-col justify-between rounded-xl p-4">
              <div>
                <div className="font-semibold">{loc.name}</div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {[
                    `طبقه ${loc.floor || 'همکف'}`,
                    loc.roomCode ? `اتاق ${loc.roomCode}` : '',
                    loc.isStorage ? 'انبار' : 'واحد اداری',
                  ]
                    .filter(Boolean)
                    .join(' | ')}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-end gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openEditLoc(loc)}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteLocTarget(loc)}
                  className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Employee Modal */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-lg rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editingEmp ? 'ویرایش مشخصات همکار' : 'افزودن همکار جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEmp} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  نام و نام خانوادگی <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={empForm.fullName}
                  onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                  className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">کد پرسنلی</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={empForm.personnelNumber}
                    onChange={(e) => setEmpForm({ ...empForm, personnelNumber: toEnglishDigits(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">کد ملی</label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={10}
                    value={empForm.nationalCode}
                    onChange={(e) => setEmpForm({ ...empForm, nationalCode: toEnglishDigits(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">واحد محل خدمت</label>
                  <select
                    value={empForm.defaultLocation}
                    onChange={(e) => setEmpForm({ ...empForm, defaultLocation: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="">— انتخاب واحد —</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">سمت سازمانی</label>
                  <input
                    type="text"
                    list="job-roles-list"
                    value={empForm.roleTitle}
                    onChange={(e) => setEmpForm({ ...empForm, roleTitle: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  />
                  <datalist id="job-roles-list">
                    {jobRoles.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">شماره تماس</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={empForm.phoneNumber}
                    onChange={(e) => setEmpForm({ ...empForm, phoneNumber: toEnglishDigits(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">داخلی تلفن</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={empForm.extensionNumber}
                    onChange={(e) => setEmpForm({ ...empForm, extensionNumber: toEnglishDigits(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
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

      {/* Location Modal */}
      {locModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-md rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editingLoc ? 'ویرایش واحد' : 'افزودن واحد جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setLocModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLoc} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  نام واحد <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={locForm.name}
                  onChange={(e) => setLocForm({ ...locForm, name: e.target.value })}
                  className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">طبقه</label>
                  <input
                    type="text"
                    value={locForm.floor}
                    onChange={(e) => setLocForm({ ...locForm, floor: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">کد اتاق</label>
                  <input
                    type="text"
                    value={locForm.roomCode}
                    onChange={(e) => setLocForm({ ...locForm, roomCode: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(locForm.isStorage)}
                  onChange={(e) => setLocForm({ ...locForm, isStorage: e.target.checked ? 1 : 0 })}
                  className="h-4 w-4 accent-[var(--tamin-primary)]"
                />
                انبار تجهیزات یا اسقاط
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setLocModalOpen(false)}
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

      <ConfirmDialog
        open={Boolean(deleteEmpTarget)}
        title="حذف همکار"
        message={deleteEmpTarget ? `آیا از حذف «${deleteEmpTarget.fullName}» از لیست پرسنل مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDeleteEmp}
        onCancel={() => setDeleteEmpTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteLocTarget)}
        title="حذف واحد"
        message={deleteLocTarget ? `آیا از حذف واحد «${deleteLocTarget.name}» مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDeleteLoc}
        onCancel={() => setDeleteLocTarget(null)}
      />
    </div>
  );
}
