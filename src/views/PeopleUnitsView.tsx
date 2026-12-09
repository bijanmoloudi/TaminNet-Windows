import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building,
  Check,
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { AssetIcon, ConsumableIcon } from '../components/AssetIcon';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { RowActionMenu } from '../components/RowActionMenu';
import { BUILDING_PRESETS, FLOOR_PRESETS } from '../constants/branchPresets';
import type { Asset, Branch, ConfigOption, Consumable, ConsumableIssue, Employee, LocationItem, LocationType } from '../types/taminnet';
import { buildAssetDisplayTitle, formatBranchTitle, formatDualIpPair, isNonPersonnelLocation, resolveLocationType } from '../utils/format';
import { formatJalali, toEnglishDigits, toPersianDigits } from '../utils/jalali';
import {
  getSuggestedRolesForLocation,
  groupJobRolesByUnit,
  inferJobRoleCategory,
  JOB_ROLE_CATEGORIES,
  matchLocationToRoleCategory,
  sortJobRoleNamesByUnit,
} from '../utils/jobRoles';

interface PeopleUnitsViewProps {
  branch: Branch;
  employees: Employee[];
  locations: LocationItem[];
  assets: Asset[];
  consumables: Consumable[];
  consumableIssues: ConsumableIssue[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
  initialSearch?: { query: string; token: number } | null;
}

export function PeopleUnitsView({
  branch,
  employees,
  locations,
  assets,
  consumables,
  consumableIssues,
  configOptions,
  onRefresh,
  onToast,
  initialSearch,
}: PeopleUnitsViewProps) {
  const [tab, setTab] = useState<'employees' | 'locations' | 'roles'>('employees');
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');

  useEffect(() => {
    if (!initialSearch?.query) return;
    setTab('employees');
    setLocationFilter('ALL');
    setSearch(initialSearch.query);
  }, [initialSearch?.token, initialSearch?.query]);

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
  const [profileEmp, setProfileEmp] = useState<Employee | null>(null);
  const [showConsumableHistory, setShowConsumableHistory] = useState(false);

  // Location Modal
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<LocationItem | null>(null);
  const [locForm, setLocForm] = useState({
    name: '',
    floor: 'همکف',
    building: '',
    roomCode: '',
    isStorage: 0,
    locationType: 'PERSONNEL' as LocationType,
  });
  const [deleteLocTarget, setDeleteLocTarget] = useState<LocationItem | null>(null);

  // Job Roles Management (v1.6: explicit unit category picker)
  const [newRoleTitle, setNewRoleTitle] = useState('');
  const [newRoleCategory, setNewRoleCategory] = useState<string>(JOB_ROLE_CATEGORIES[0]);
  const [roleSearch, setRoleSearch] = useState('');
  const [editingRoleId, setEditingRoleId] = useState<number | null>(null);
  const [editingRoleValue, setEditingRoleValue] = useState('');
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<ConfigOption | null>(null);
  const [resetRolesOpen, setResetRolesOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  const jobRoleOptions = useMemo(
    () => configOptions.filter((o) => o.category === 'JOB_ROLE'),
    [configOptions]
  );
  const jobRoles = useMemo(() => sortJobRoleNamesByUnit(jobRoleOptions), [jobRoleOptions]);
  const filteredRoleOptions = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return jobRoleOptions;
    return jobRoleOptions.filter((r) => r.optionValue.toLowerCase().includes(q));
  }, [jobRoleOptions, roleSearch]);
  const groupedRoles = useMemo(() => groupJobRolesByUnit(filteredRoleOptions), [filteredRoleOptions]);

  const assetsByEmp = useMemo(() => {
    const map = new Map<number, Asset[]>();
    assets.forEach((a) => {
      if (a.currentEmployeeId) {
        const list = map.get(a.currentEmployeeId) || [];
        list.push(a);
        map.set(a.currentEmployeeId, list);
      }
    });
    return map;
  }, [assets]);

  const filteredEmployees = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return employees.filter((e) => {
      if (locationFilter !== 'ALL' && e.defaultLocation !== locationFilter) return false;
      if (!q) return true;
      return [e.fullName, e.personnelNumber, e.nationalCode, e.defaultLocation, e.roleTitle, e.extensionNumber]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [employees, search, locationFilter]);

  const personnelLocations = useMemo(() => {
    const assignedSet = new Set(employees.map((e) => e.defaultLocation).filter(Boolean));
    const filtered = locations.filter((l) => !isNonPersonnelLocation(l) || assignedSet.has(l.name));
    return filtered.length > 0 ? filtered : locations;
  }, [locations, employees]);

  const locationNames = useMemo(() => personnelLocations.map((l) => l.name), [personnelLocations]);
  const suggestedRolesForSelectedUnit = useMemo(
    () => getSuggestedRolesForLocation(jobRoleOptions, empForm.defaultLocation),
    [jobRoleOptions, empForm.defaultLocation]
  );

  const openNewEmp = () => {
    setEditingEmp(null);
    setEmpForm({
      fullName: '',
      personnelNumber: '',
      nationalCode: '',
      defaultLocation: personnelLocations[0]?.name || '',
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
    const count = (assetsByEmp.get(emp.id) || []).length;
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
    setLocForm({
      name: '',
      floor: 'همکف',
      building: 'ساختمان مرکزی',
      roomCode: '',
      isStorage: 0,
      locationType: 'PERSONNEL',
    });
    setLocModalOpen(true);
  };

  const handleSeedStandardLocations = async () => {
    setSaving(true);
    try {
      const res = await api.seedDefaultLocations(branch.id);
      if (res.added > 0) {
        onToast(`${toPersianDigits(res.added)} واحد استاندارد جدید به شعبه اضافه شد.`);
      } else {
        onToast('همه ۱۶ واحد استاندارد پیش‌تر در این شعبه ثبت شده‌اند.');
      }
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در بارگذاری واحدهای استاندارد', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRoleOption = async (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const category = matchLocationToRoleCategory(empForm.defaultLocation) || inferJobRoleCategory(trimmed);
    try {
      await api.createConfigOption({ category: 'JOB_ROLE', itemGroup: category, optionValue: trimmed });
      onToast(`سمت «${trimmed}» در دسته «${category}» ذخیره شد.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره سمت سازمانی', 'error');
    }
  };

  const handleQuickCreateLocation = async (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    try {
      await api.createLocation(branch.id, {
        name: trimmed,
        floor: 'همکف',
        building: 'ساختمان مرکزی',
        roomCode: '',
        isStorage: 0,
        locationType: 'PERSONNEL',
      });
      onToast(`واحد «${trimmed}» ایجاد شد.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ایجاد واحد', 'error');
    }
  };

  const openEditLoc = (loc: LocationItem) => {
    const resolvedType = resolveLocationType(loc);
    setEditingLoc(loc);
    setLocForm({
      name: loc.name,
      floor: loc.floor || 'همکف',
      building: loc.building,
      roomCode: loc.roomCode,
      isStorage: resolvedType === 'STORAGE' ? 1 : 0,
      locationType: resolvedType,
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

  const handleAddRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleTitle.trim()) return;
    setSaving(true);
    try {
      await api.createConfigOption({
        category: 'JOB_ROLE',
        itemGroup: newRoleCategory || JOB_ROLE_CATEGORIES[0],
        optionValue: newRoleTitle.trim(),
      });
      setNewRoleTitle('');
      onToast(`سمت جدید در دسته «${newRoleCategory}» اضافه شد.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن سمت سازمانی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEditRole = (role: ConfigOption) => {
    setEditingRoleId(role.id);
    setEditingRoleValue(role.optionValue);
  };

  const cancelEditRole = () => {
    setEditingRoleId(null);
    setEditingRoleValue('');
  };

  const handleUpdateRole = async (role: ConfigOption) => {
    const trimmed = editingRoleValue.trim();
    if (!trimmed) {
      onToast('عنوان سمت نمی‌تواند خالی باشد.', 'error');
      return;
    }
    if (trimmed === role.optionValue) {
      cancelEditRole();
      return;
    }
    setSaving(true);
    try {
      await api.updateConfigOption(role.id, { optionValue: trimmed });
      onToast('عنوان سمت سازمانی ویرایش شد.');
      cancelEditRole();
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ویرایش سمت سازمانی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteRoleTarget) return;
    setSaving(true);
    try {
      await api.deleteConfigOption(deleteRoleTarget.id);
      onToast('سمت سازمانی حذف شد.');
      setDeleteRoleTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف سمت سازمانی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetRoles = async () => {
    setSaving(true);
    try {
      await api.resetConfigOptions('JOB_ROLE');
      onToast('۲۲ سمت سازمانی استاندارد تأمین اجتماعی بازنشانی شد.');
      setResetRolesOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در بازنشانی سمت‌ها', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEmployeeConsumablesExcel = async (emp: Employee) => {
    try {
      await api.downloadConsumableIssuesReport(branch.id, branch.branchCode, emp.fullName);
      onToast(`خروجی اکسل اقلام مصرفی «${emp.fullName}» آماده و دانلود شد.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل مصرفی همکار', 'error');
    }
  };

  const hasEmployeeFilters = Boolean(search.trim() || locationFilter !== 'ALL');

  const handleDownloadEmployeesExcel = async () => {
    if (filteredEmployees.length === 0) {
      onToast('همکاری برای خروجی اکسل وجود ندارد.', 'error');
      return;
    }
    try {
      const filterParts: string[] = [];
      if (locationFilter !== 'ALL') filterParts.push(`واحد: ${locationFilter}`);
      if (search.trim()) filterParts.push(`جستجو: «${search.trim()}»`);
      await api.downloadEmployeesReport(
        branch.id,
        branch.branchCode,
        hasEmployeeFilters
          ? {
              ids: filteredEmployees.map((e) => e.id),
              filterNote: filterParts.join(' | '),
            }
          : undefined
      );
      onToast(
        hasEmployeeFilters
          ? `گزارش اکسل ${toPersianDigits(filteredEmployees.length)} همکار فیلترشده دانلود شد.`
          : 'گزارش اکسل پرسنل شعبه دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل پرسنل', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">پرسنل، واحدها و سمت‌ها</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`${toPersianDigits(employees.length)} همکار | ${toPersianDigits(locations.length)} واحد و اتاق | ${toPersianDigits(jobRoleOptions.length)} سمت سازمانی`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-tour="people-actions">
          {tab === 'employees' && (
            <>
              <button
                type="button"
                onClick={handleDownloadEmployeesExcel}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  hasEmployeeFilters
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                {hasEmployeeFilters
                  ? `اکسل فیلترشده (${toPersianDigits(filteredEmployees.length)})`
                  : 'گزارش اکسل پرسنل'}
              </button>
              <button
                type="button"
                onClick={() => api.downloadEmployeeTemplate(branch.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                قالب اکسل
              </button>
              <button
                type="button"
                onClick={() => api.downloadEmployeeCsvTemplate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                قالب CSV
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                <Upload className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{importing ? 'در حال ورود...' : 'ورود گروهی (Excel / CSV)'}</span>
                <input
                  type="file"
                  accept=".xlsx,.csv,text/csv"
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
          )}
          {tab === 'locations' && (
            <>
              <button
                type="button"
                onClick={handleSeedStandardLocations}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
                بارگذاری ۱۶ واحد استاندارد
              </button>
              <button
                type="button"
                onClick={openNewLoc}
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                افزودن واحد جدید
              </button>
            </>
          )}
          {tab === 'roles' && (
            <button
              type="button"
              onClick={() => setResetRolesOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              بازنشانی ۲۲ سمت استاندارد
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80" data-tour="people-tabs">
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
          <button
            type="button"
            onClick={() => setTab('roles')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'roles'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" />
            سمت‌های سازمانی ({toPersianDigits(jobRoleOptions.length)})
          </button>
        </div>

        {tab === 'employees' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی نام، کد پرسنلی، کد ملی یا سمت..."
                className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
              />
            </div>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
            >
              <option value="ALL">همه واحدهای پرسنلی</option>
              {personnelLocations.map((loc) => (
                <option key={loc.id} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </select>
            {(() => {
              const hasEmpFilters = Boolean(search.trim() || locationFilter !== 'ALL');
              return (
                <button
                  type="button"
                  disabled={!hasEmpFilters}
                  onClick={() => {
                    setSearch('');
                    setLocationFilter('ALL');
                  }}
                  className={`inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    hasEmpFilters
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
        )}
        {tab === 'roles' && (
          <div className="relative w-64">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={roleSearch}
              onChange={(e) => setRoleSearch(e.target.value)}
              placeholder="فیلتر سمت‌های سازمانی..."
              className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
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
                    <th className="px-4 py-3 whitespace-nowrap">موبایل | داخلی</th>
                    <th className="px-4 py-3 whitespace-nowrap">اموال تحویلی</th>
                    <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEmployees.map((emp) => {
                    const empAssets = assetsByEmp.get(emp.id) || [];
                    const count = empAssets.length;
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-semibold">
                          <button
                            type="button"
                            onClick={() => setProfileEmp(emp)}
                            className="text-right hover:text-[var(--tamin-primary)] hover:underline"
                          >
                            {emp.fullName}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-slate-600 dark:text-slate-300">
                          {emp.personnelNumber || emp.nationalCode ? (
                            <span className="inline-flex items-center gap-1.5" dir="rtl">
                              {emp.personnelNumber && (
                                <span className="font-code font-medium" dir="ltr">
                                  {emp.personnelNumber}
                                </span>
                              )}
                              {emp.personnelNumber && emp.nationalCode && (
                                <span className="text-slate-300 dark:text-slate-600">|</span>
                              )}
                              {emp.nationalCode && (
                                <span className="font-code" dir="ltr">
                                  {emp.nationalCode}
                                </span>
                              )}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium">{emp.defaultLocation || '—'}</div>
                          {emp.roleTitle && <div className="mt-0.5 text-slate-500 dark:text-slate-400">{emp.roleTitle}</div>}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-slate-600 dark:text-slate-300">
                          {emp.phoneNumber || emp.extensionNumber ? (
                            <span className="inline-flex items-center gap-1.5" dir="rtl">
                              {emp.phoneNumber && (
                                <span className="font-code" dir="ltr">
                                  {emp.phoneNumber}
                                </span>
                              )}
                              {emp.phoneNumber && emp.extensionNumber && (
                                <span className="text-slate-300 dark:text-slate-600">|</span>
                              )}
                              {emp.extensionNumber && (
                                <span className="font-code font-medium" dir="ltr">
                                  {emp.extensionNumber}
                                </span>
                              )}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {count === 0 ? (
                            <span className="text-slate-400">۰ قلم</span>
                          ) : (
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() => setProfileEmp(emp)}
                                className="font-semibold text-slate-800 hover:text-[var(--tamin-primary)] dark:text-slate-100 tabular-nums"
                              >
                                {toPersianDigits(count)} قلم
                              </button>
                              <div className="flex flex-wrap items-center gap-1">
                                {empAssets.slice(0, 2).map((a) => {
                                  const shortKind =
                                    a.category === 'کامپیوتر' && a.computerType
                                      ? a.computerType
                                      : a.category;
                                  return (
                                    <span
                                      key={a.id}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 whitespace-nowrap"
                                    >
                                      <AssetIcon category={a.category} computerType={a.computerType} className="h-3 w-3" />
                                      <span>{shortKind}</span>
                                      <span className="text-slate-300 dark:text-slate-600">·</span>
                                      <span className="font-code text-[10px] font-semibold text-[var(--tamin-primary)]" dir="ltr">
                                        {a.assetCode}
                                      </span>
                                    </span>
                                  );
                                })}
                                {empAssets.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => setProfileEmp(emp)}
                                    className="rounded-md bg-[var(--tamin-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                                  >
                                    +{toPersianDigits(empAssets.length - 2)} مورد دیگر
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-left">
                          <RowActionMenu
                            items={[
                              {
                                key: 'profile',
                                label: 'مشاهده پروفایل و اموال',
                                icon: <Eye className="h-3.5 w-3.5" />,
                                tone: 'primary',
                                onClick: () => setProfileEmp(emp),
                              },
                              {
                                key: 'handover',
                                label: 'صدور صورتجلسه اکسل',
                                icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
                                tone: 'success',
                                onClick: () => handleEmployeeHandover(emp),
                              },
                              {
                                key: 'edit',
                                label: 'ویرایش مشخصات',
                                icon: <Pencil className="h-3.5 w-3.5" />,
                                onClick: () => openEditEmp(emp),
                              },
                              {
                                key: 'delete',
                                label: 'حذف همکار',
                                icon: <Trash2 className="h-3.5 w-3.5" />,
                                tone: 'danger',
                                dividerBefore: true,
                                onClick: () => setDeleteEmpTarget(emp),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'locations' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {locations.map((loc) => {
            const locType = resolveLocationType(loc);
            return (
            <div key={loc.id} className="surface-panel flex flex-col justify-between rounded-xl p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold">{loc.name}</div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      locType === 'STORAGE'
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        : locType === 'TECHNICAL'
                        ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        : 'bg-sky-50 text-[var(--tamin-primary)] dark:bg-sky-950/40'
                    }`}
                  >
                    {locType === 'STORAGE' ? 'انبار' : locType === 'TECHNICAL' ? 'اتاق فنی' : 'واحد پرسنلی'}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {[
                    loc.building || '',
                    `طبقه ${loc.floor || 'همکف'}`,
                    loc.roomCode ? `اتاق ${loc.roomCode}` : '',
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
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Compact Add Job Role Toolbar with Category Picker */}
          <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3.5">
            <form onSubmit={handleAddRole} className="flex flex-wrap items-center gap-2.5">
              <select
                value={newRoleCategory}
                onChange={(e) => setNewRoleCategory(e.target.value)}
                aria-label="دسته سمت"
                className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
              >
                {JOB_ROLE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                id="new-job-role-input"
                type="text"
                value={newRoleTitle}
                onChange={(e) => setNewRoleTitle(e.target.value)}
                placeholder="عنوان سمت جدید (مثلاً کارشناس تعهدات بیمه‌ای)"
                className="input-field h-[38px] w-64 rounded-lg px-3 text-sm sm:w-72"
                required
              />
              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex h-[38px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                افزودن سمت
              </button>
            </form>

            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {toPersianDigits(filteredRoleOptions.length)} سمت در {toPersianDigits(groupedRoles.length)} دسته
            </div>
          </div>

          {groupedRoles.length === 0 ? (
            <div className="surface-panel rounded-xl py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              سمت سازمانی یافت نشد.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {groupedRoles.map((group) => (
                <div
                  key={group.unitName}
                  className="surface-panel flex flex-col overflow-hidden rounded-xl"
                >
                  <div className="dialog-chrome flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                    <span className="text-xs font-bold text-[var(--tamin-primary)]">{group.unitName}</span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      {toPersianDigits(group.roles.length)} سمت
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {group.roles.map((role) => {
                      const isEditing = editingRoleId === role.id;
                      return (
                        <div
                          key={role.id}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                        >
                          {isEditing ? (
                            <div className="flex flex-1 items-center gap-1.5">
                              <input
                                type="text"
                                value={editingRoleValue}
                                onChange={(e) => setEditingRoleValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleUpdateRole(role);
                                  } else if (e.key === 'Escape') {
                                    cancelEditRole();
                                  }
                                }}
                                autoFocus
                                className="input-field h-8 flex-1 rounded-md px-2.5 text-sm"
                              />
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleUpdateRole(role)}
                                title="ذخیره عنوان جدید"
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--tamin-primary)] text-white hover:opacity-95"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditRole}
                                title="انصراف"
                                className="btn-secondary flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                {role.optionValue}
                              </span>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => startEditRole(role)}
                                  title="ویرایش نام سمت"
                                  className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[var(--tamin-primary)] dark:text-slate-400 dark:hover:bg-slate-800"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteRoleTarget(role)}
                                  title="حذف سمت"
                                  className="rounded-md p-1.5 text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Employee Modal */}
      <DesktopModal
        open={empModalOpen}
        title={editingEmp ? 'ویرایش مشخصات همکار' : 'افزودن همکار جدید'}
        subtitle={`${formatBranchTitle(branch.branchName)} · کد ${toPersianDigits(branch.branchCode)}`}
        onClose={() => setEmpModalOpen(false)}
        maxWidthClass="max-w-xl"
        onSubmit={handleSaveEmp}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmpModalOpen(false)}
              className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary h-9 rounded-lg px-5 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : editingEmp ? 'ذخیره تغییرات' : 'ثبت همکار'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="form-section-title">مشخصات هویتی و پرسنلی</div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              نام و نام خانوادگی <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={empForm.fullName}
              onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
              placeholder="نام و نام خانوادگی کامل همکار"
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">کد پرسنلی</label>
              <input
                type="text"
                dir="ltr"
                value={empForm.personnelNumber}
                onChange={(e) => setEmpForm({ ...empForm, personnelNumber: toEnglishDigits(e.target.value) })}
                placeholder="365123"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">کد ملی</label>
              <input
                type="text"
                dir="ltr"
                maxLength={10}
                value={empForm.nationalCode}
                onChange={(e) => setEmpForm({ ...empForm, nationalCode: toEnglishDigits(e.target.value) })}
                placeholder="۱۰ رقم بدون خط تیره"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
          </div>

          <div className="form-section-title pt-1">جایگاه سازمانی و تماس</div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">واحد محل خدمت</label>
              <ComboInput
                value={empForm.defaultLocation}
                onChange={(val) => setEmpForm({ ...empForm, defaultLocation: val })}
                onCreateOption={handleQuickCreateLocation}
                options={locationNames}
                placeholder="جستجو یا انتخاب واحد..."
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">سمت سازمانی</label>
              <ComboInput
                value={empForm.roleTitle}
                onChange={(val) => setEmpForm({ ...empForm, roleTitle: val })}
                onCreateOption={handleSaveRoleOption}
                options={jobRoles}
                placeholder="جستجو یا انتخاب سمت..."
              />
            </div>
          </div>

          {empForm.defaultLocation && suggestedRolesForSelectedUnit.length > 0 && (
            <div className="surface-subtle rounded-lg px-3 py-2.5">
              <div className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                انتخاب سریع سمت‌های مرتبط با {empForm.defaultLocation}:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestedRolesForSelectedUnit.slice(0, 8).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setEmpForm((prev) => ({ ...prev, roleTitle: r }))}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      empForm.roleTitle === r
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-[var(--tamin-primary)] hover:text-[var(--tamin-primary)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">شماره موبایل</label>
              <input
                type="text"
                dir="ltr"
                value={empForm.phoneNumber}
                onChange={(e) => setEmpForm({ ...empForm, phoneNumber: toEnglishDigits(e.target.value) })}
                placeholder="0913..."
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">داخلی تلفن</label>
              <input
                type="text"
                dir="ltr"
                value={empForm.extensionNumber}
                onChange={(e) => setEmpForm({ ...empForm, extensionNumber: toEnglishDigits(e.target.value) })}
                placeholder="104"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
          </div>
        </div>
      </DesktopModal>

      {/* Location Modal */}
      <DesktopModal
        open={locModalOpen}
        title={editingLoc ? 'ویرایش واحد سازمانی' : 'افزودن واحد جدید'}
        subtitle={formatBranchTitle(branch.branchName)}
        onClose={() => setLocModalOpen(false)}
        maxWidthClass="max-w-lg"
        onSubmit={handleSaveLoc}
        footer={
          <>
            <button
              type="button"
              onClick={() => setLocModalOpen(false)}
              className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary h-9 rounded-lg px-5 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره واحد'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              نام واحد <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={locForm.name}
              onChange={(e) => setLocForm({ ...locForm, name: e.target.value })}
              placeholder="مثلاً واحد وصول حق بیمه"
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">طبقه</label>
              <ComboInput
                value={locForm.floor}
                onChange={(val) => setLocForm({ ...locForm, floor: val })}
                options={FLOOR_PRESETS}
                placeholder="همکف، طبقه اول..."
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">ساختمان</label>
              <ComboInput
                value={locForm.building}
                onChange={(val) => setLocForm({ ...locForm, building: val })}
                options={BUILDING_PRESETS}
                placeholder="ساختمان مرکزی"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">کد اتاق</label>
            <input
              type="text"
              value={locForm.roomCode}
              onChange={(e) => setLocForm({ ...locForm, roomCode: e.target.value })}
              placeholder="مثلاً ۱۰۴"
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              نوع فضا / کاربری
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: 'PERSONNEL' as LocationType, label: 'واحد پرسنلی', desc: 'استقرار همکاران' },
                  { value: 'TECHNICAL' as LocationType, label: 'اتاق فنی', desc: 'سرور، برق و رک' },
                  { value: 'STORAGE' as LocationType, label: 'انبار', desc: 'تجهیزات و اسقاط' },
                ] as const
              ).map((opt) => {
                const active = locForm.locationType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setLocForm((prev) => ({
                        ...prev,
                        locationType: opt.value,
                        isStorage: opt.value === 'STORAGE' ? 1 : 0,
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-2 text-right transition-colors ${
                      active
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="mt-0.5 text-[10px] opacity-75">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </DesktopModal>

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

      <ConfirmDialog
        open={Boolean(deleteRoleTarget)}
        title="حذف سمت سازمانی"
        message={deleteRoleTarget ? `آیا از حذف سمت «${deleteRoleTarget.optionValue}» مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDeleteRole}
        onCancel={() => setDeleteRoleTarget(null)}
      />

      {/* Employee Profile Modal (Assets + Consumables + Official Excel Exports) */}
      <DesktopModal
        open={Boolean(profileEmp)}
        title={profileEmp ? `پروفایل همکار: ${profileEmp.fullName}` : ''}
        subtitle={
          profileEmp
            ? [
                profileEmp.roleTitle,
                profileEmp.defaultLocation,
                profileEmp.personnelNumber ? `پرسنلی ${toPersianDigits(profileEmp.personnelNumber)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        onClose={() => {
          setProfileEmp(null);
          setShowConsumableHistory(false);
        }}
        maxWidthClass="max-w-3xl"
        footer={
          profileEmp ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleEmployeeHandover(profileEmp)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  صدور صورتجلسه تحویل اموال
                </button>
                <button
                  type="button"
                  onClick={() => handleEmployeeConsumablesExcel(profileEmp)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300"
                >
                  <Package className="h-4 w-4" />
                  خروجی اکسل اقلام مصرفی همکار
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileEmp(null);
                  setShowConsumableHistory(false);
                }}
                className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
              >
                بستن
              </button>
            </div>
          ) : undefined
        }
      >
        {profileEmp &&
          (() => {
            const empAssets = assetsByEmp.get(profileEmp.id) || [];
            const empConsumables = consumables.filter(
              (c) =>
                c.currentEmployeeId === profileEmp.id ||
                (c.status === 'تحویل به همکار' && c.currentEmployeeName.trim() === profileEmp.fullName.trim())
            );
            const empIssues = consumableIssues.filter(
              (iss) =>
                iss.employeeId === profileEmp.id ||
                iss.employeeName.trim() === profileEmp.fullName.trim() ||
                (iss.fromEmployeeName || '').trim() === profileEmp.fullName.trim()
            );

            return (
              <div className="space-y-5">
                {/* Identity Summary */}
                <div className="surface-subtle grid grid-cols-2 gap-3 rounded-xl p-3.5 text-right text-xs sm:grid-cols-4">
                  <div className="text-right">
                    <div className="text-slate-500 dark:text-slate-400">کد پرسنلی</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {profileEmp.personnelNumber ? (
                        <span className="font-code inline-block" dir="ltr">
                          {profileEmp.personnelNumber}
                        </span>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500 dark:text-slate-400">کد ملی</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {profileEmp.nationalCode ? (
                        <span className="font-code inline-block" dir="ltr">
                          {profileEmp.nationalCode}
                        </span>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500 dark:text-slate-400">شماره موبایل</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {profileEmp.phoneNumber ? (
                        <span className="font-code inline-block" dir="ltr">
                          {profileEmp.phoneNumber}
                        </span>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500 dark:text-slate-400">داخلی</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {profileEmp.extensionNumber ? (
                        <span className="font-code inline-block" dir="ltr">
                          {profileEmp.extensionNumber}
                        </span>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                </div>

                {/* Assigned Assets */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      اموال و تجهیزات در اختیار ({toPersianDigits(empAssets.length)} قلم)
                    </h4>
                  </div>
                  {empAssets.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500 dark:border-slate-800">
                      تجهیزی در اختیار این همکار ثبت نشده است.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {empAssets.map((a) => {
                        const ipPair = formatDualIpPair(a.ipAddress, a.secondaryIpAddress);
                        return (
                          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <AssetIcon category={a.category} computerType={a.computerType} className="h-3.5 w-3.5" />
                              <span className="font-code font-bold text-[var(--tamin-primary)]">{a.assetCode}</span>
                              <span className="text-slate-300 dark:text-slate-700">|</span>
                              <span className="font-medium">{buildAssetDisplayTitle(a)}</span>
                            </div>
                            <div className="font-code text-slate-500 dark:text-slate-400" dir="ltr">
                              {[ipPair, a.networkNode ? `Node ${a.networkNode}` : ''].filter(Boolean).join(' · ') || '—'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Assigned Consumables + Collapsible Audit History */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      قطعات مصرفی در اختیار همکار ({toPersianDigits(empConsumables.length)} قلم)
                    </h4>
                    {empIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowConsumableHistory((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>
                          {showConsumableHistory
                            ? 'بستن تاریخچه تحویل و عودت'
                            : `تاریخچه تحویل و عودت (${toPersianDigits(empIssues.length)} رویداد)`}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${showConsumableHistory ? 'rotate-180' : ''}`}
                        />
                      </button>
                    )}
                  </div>

                  {empConsumables.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500 dark:border-slate-800">
                      در حال حاضر قطعه مصرفی‌ای در اختیار این همکار نیست.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {empConsumables.map((c) => {
                        const latestHandover = empIssues.find(
                          (iss) =>
                            iss.consumableId === c.id ||
                            (c.serialNumber && iss.serialNumber === c.serialNumber)
                        );
                        return (
                          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <ConsumableIcon category={c.category} className="h-3.5 w-3.5" />
                              <span className="font-semibold">{c.name}</span>
                              <span className="text-slate-300 dark:text-slate-700">|</span>
                              <span className="font-code text-slate-600 dark:text-slate-300">SN: {c.serialNumber || '—'}</span>
                            </div>
                            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                              <span>
                                {[
                                  c.category,
                                  c.currentAssetCode ? `دستگاه ${c.currentAssetCode}` : '',
                                  latestHandover ? `تحویل ${formatJalali(latestHandover.issuedAt)}` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showConsumableHistory && empIssues.length > 0 && (
                    <div className="mt-2.5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/40">
                      <div className="border-b border-slate-200/80 px-3.5 py-1.5 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        گزارش رویدادهای تحویل، جابجایی و عودت
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {empIssues.slice(0, 12).map((iss) => (
                          <div key={iss.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px]">
                            <div>
                              <span className="font-semibold">{iss.actionType || 'تحویل به همکار'}</span>
                              {' · '}
                              <span>{iss.consumableName}</span>
                              {iss.serialNumber && <span className="font-code mr-1.5 text-slate-500">({iss.serialNumber})</span>}
                            </div>
                            <span className="text-slate-500 dark:text-slate-400">{formatJalali(iss.issuedAt)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
      </DesktopModal>

      <ConfirmDialog
        open={resetRolesOpen}
        title="بازنشانی سمت‌های سازمانی"
        message="آیا از بازنشانی فهرست سمت‌های سازمانی به ۲۲ سمت استاندارد سازمان تأمین اجتماعی مطمئن هستید؟"
        confirmLabel="تأیید بازنشانی"
        danger={false}
        loading={saving}
        onConfirm={handleResetRoles}
        onCancel={() => setResetRolesOpen(false)}
      />
    </div>
  );
}
