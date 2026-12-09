import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  History,
  Package,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Trash2,
  User,
  Warehouse,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { ConsumableIcon } from '../components/AssetIcon';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
import { RowActionMenu } from '../components/RowActionMenu';
import { CARTRIDGE_COMPATIBLE_PRINTERS, MODELS_BY_GROUP } from '../constants/branchPresets';
import {
  CONNECTION_TYPES,
  CONSUMABLE_STATUSES,
  type Asset,
  type Branch,
  type ConfigOption,
  type Consumable,
  type ConsumableIssue,
  type Employee,
  type LocationItem,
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
  initialSearch?: { query: string; token: number } | null;
}

const DEFAULT_CATEGORIES = ['ماوس', 'کیبورد', 'کارتریج'];

function parseCompatiblePrinters(raw: string): string[] {
  return (raw || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

function statusBadgeClass(status: string): string {
  if (status === 'موجود در انبار') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';
  }
  if (status === 'تحویل به همکار') {
    return 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300';
  }
  return 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300';
}

function actionBadgeClass(actionType: string): string {
  if (actionType === 'عودت (خراب / اسقاط)') {
    return 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300';
  }
  if (actionType.startsWith('عودت')) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300';
  }
  if (actionType === 'جابجایی بین همکاران' || actionType === 'جابجایی همکار') {
    return 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300';
  }
  return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';
}

const DATE_PRESETS = [
  { label: 'امروز', daysAgo: 0 },
  { label: 'دیروز', daysAgo: 1 },
  { label: '۲ روز پیش', daysAgo: 2 },
  { label: '۳ روز پیش', daysAgo: 3 },
  { label: '۱ هفته پیش', daysAgo: 7 },
] as const;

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
  initialSearch,
}: ConsumablesViewProps) {
  const [activeTab, setActiveTab] = useState<'inventory' | 'timeline'>('inventory');
  const [viewingConsumable, setViewingConsumable] = useState<Consumable | null>(null);

  // Inventory filters
  const [invSearch, setInvSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const hasInvFilters = Boolean(invSearch.trim() || catFilter !== 'ALL' || statusFilter !== 'ALL');

  useEffect(() => {
    if (!initialSearch?.query) return;
    setActiveTab('inventory');
    setCatFilter('ALL');
    setStatusFilter('ALL');
    setInvSearch(initialSearch.query);
  }, [initialSearch?.token, initialSearch?.query]);

  // Timeline filters
  const [timelineSearch, setTimelineSearch] = useState('');
  const [timelineEmpFilter, setTimelineEmpFilter] = useState<string>('');
  const [expandedSerials, setExpandedSerials] = useState<Record<string, boolean>>({});

  // Add/Edit serial item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Consumable | null>(null);
  const [addingCustomCat, setAddingCustomCat] = useState(false);
  const [customCatInput, setCustomCatInput] = useState('');
  const [itemForm, setItemForm] = useState({
    category: 'ماوس',
    serialNumber: '',
    brand: '',
    model: '',
    connectionType: 'باسیم',
    name: '',
    compatiblePrinters: [] as string[],
    status: 'موجود در انبار',
    notes: '',
  });
  const [printerFilter, setPrinterFilter] = useState('');
  const serialInputRef = useRef<HTMLInputElement | null>(null);

  // Issue / Transfer modal (STRICT Employee Picker ONLY)
  const [issueTarget, setIssueTarget] = useState<Consumable | null>(null);
  const [issueForm, setIssueForm] = useState({
    employeeId: null as number | null,
    employeeName: '',
    locationName: '',
    assetId: null as number | null,
    assetCode: '',
    assetTitle: '',
    notes: '',
    daysAgo: 0,
  });
  const [empPickerOpen, setEmpPickerOpen] = useState(false);

  // Return to IT storage modal
  const [returnTarget, setReturnTarget] = useState<Consumable | null>(null);
  const [returnMarkFaulty, setReturnMarkFaulty] = useState(false);
  const [returnNotes, setReturnNotes] = useState('');

  // Confirm dialogs
  const [deleteItemTarget, setDeleteItemTarget] = useState<Consumable | null>(null);
  const [deleteIssueTarget, setDeleteIssueTarget] = useState<ConsumableIssue | null>(null);
  const [saving, setSaving] = useState(false);

  // Categories from configOptions (default strictly ماوس, کیبورد, کارتریج + custom)
  const categories = useMemo(() => {
    const fromConfig = configOptions
      .filter((o) => o.category === 'CONSUMABLE_CAT')
      .map((o) => o.optionValue.trim())
      .filter(Boolean);
    const merged = Array.from(new Set([...DEFAULT_CATEGORIES, ...fromConfig]));
    return merged;
  }, [configOptions]);

  // Dynamic brands/models from configOptions
  const brandsForCategory = useMemo(() => {
    return configOptions
      .filter((o) => o.category === 'BRAND' && o.itemGroup === itemForm.category)
      .map((o) => o.optionValue);
  }, [configOptions, itemForm.category]);

  const cartridgeModels = useMemo(() => {
    return configOptions
      .filter((o) => o.category === 'MODEL' && o.itemGroup === 'کارتریج')
      .map((o) => o.optionValue);
  }, [configOptions]);

  const persistConsumableOption = async (category: string, itemGroup: string, value: string, label: string) => {
    const clean = value.trim();
    if (!clean) return;
    try {
      await api.createConfigOption({ category, itemGroup, optionValue: clean });
      onToast(`مقدار «${clean}» در فهرست ${label} ذخیره شد.`);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('قبلاً')) onToast(msg || 'خطا در ذخیره گزینه جدید', 'error');
    }
  };

  // Dynamic Printer Models for Cartridge Compatible Multi-Select (v1.2 supports 'چاپگر | <brand>' groups)
  const compatiblePrinterOptions = useMemo(() => {
    const printerBrands = new Set(
      configOptions
        .filter((o) => o.category === 'BRAND' && o.itemGroup === 'چاپگر')
        .map((o) => o.optionValue)
    );
    const list: string[] = [];
    const seen = new Set<string>();
    const addLabel = (brand: string, model: string) => {
      const val = model.trim();
      const cleanBrand = brand.trim();
      const label = val.toLowerCase().startsWith(cleanBrand.toLowerCase()) ? val : `${cleanBrand} ${val}`;
      const key = label.toLowerCase();
      if (label && !seen.has(key)) {
        seen.add(key);
        list.push(label);
      }
    };

    // Built-in v1.6 printer & fax models from BranchPresets
    for (const [groupKey, models] of Object.entries(MODELS_BY_GROUP)) {
      if (groupKey.startsWith('چاپگر | ')) {
        const brand = groupKey.slice('چاپگر | '.length);
        models.forEach((m) => addLabel(brand, m));
      } else if (groupKey.startsWith('فکس | ')) {
        const brand = groupKey.slice('فکس | '.length);
        models.forEach((m) => addLabel(brand, m));
      }
    }

    // Custom/DB config_options printer & fax models
    configOptions
      .filter((o) => o.category === 'MODEL')
      .forEach((o) => {
        if (o.itemGroup.startsWith('چاپگر | ')) {
          addLabel(o.itemGroup.slice('چاپگر | '.length), o.optionValue);
        } else if (o.itemGroup.startsWith('فکس | ')) {
          addLabel(o.itemGroup.slice('فکس | '.length), o.optionValue);
        } else if (printerBrands.has(o.itemGroup)) {
          addLabel(o.itemGroup, o.optionValue);
        }
      });

    // Also include any printer/fax models already present on branch assets
    assets
      .filter((a) => (a.category === 'چاپگر' || a.category === 'فکس') && (a.brand || a.model))
      .forEach((a) => {
        const label = [a.brand, a.model].filter(Boolean).join(' ').trim();
        if (label && !seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          list.push(label);
        }
      });
    return list;
  }, [configOptions, assets]);

  const filteredPrinterOptions = useMemo(() => {
    const q = printerFilter.trim().toLowerCase();
    if (!q) return compatiblePrinterOptions;
    return compatiblePrinterOptions.filter((p) => p.toLowerCase().includes(q));
  }, [compatiblePrinterOptions, printerFilter]);

  // KPI Metrics
  const kpi = useMemo(() => {
    let inStock = 0;
    let issued = 0;
    let faulty = 0;
    consumables.forEach((c) => {
      if (c.status === 'تحویل به همکار') issued += 1;
      else if (c.status === 'خراب / اسقاط') faulty += 1;
      else inStock += 1;
    });
    return { total: consumables.length, inStock, issued, faulty };
  }, [consumables]);

  // Filtered Inventory
  const filteredConsumables = useMemo(() => {
    const q = toEnglishDigits(invSearch).trim().toLowerCase();
    return consumables.filter((c) => {
      if (catFilter !== 'ALL' && c.category !== catFilter) return false;
      if (statusFilter !== 'ALL' && (c.status || 'موجود در انبار') !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        c.serialNumber,
        c.name,
        c.category,
        c.brand,
        c.model,
        c.connectionType,
        c.compatibleModel,
        c.currentEmployeeName,
        c.currentLocationName,
        c.currentAssetCode,
        c.notes,
      ]
        .join(' ')
        .toLowerCase();
      return toEnglishDigits(haystack).includes(q);
    });
  }, [consumables, invSearch, catFilter, statusFilter]);

  // Filtered Issues & Grouped Timeline by Serial Number
  const filteredIssues = useMemo(() => {
    const q = toEnglishDigits(timelineSearch).trim().toLowerCase();
    return consumableIssues.filter((iss) => {
      if (timelineEmpFilter && iss.employeeName !== timelineEmpFilter && iss.fromEmployeeName !== timelineEmpFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        iss.serialNumber,
        iss.consumableName,
        iss.category,
        iss.employeeName,
        iss.fromEmployeeName,
        iss.locationName,
        iss.assetCode,
        iss.assetTitle,
        iss.actionType,
        iss.notes,
      ]
        .join(' ')
        .toLowerCase();
      return toEnglishDigits(haystack).includes(q);
    });
  }, [consumableIssues, timelineSearch, timelineEmpFilter]);

  const timelineGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        serialNumber: string;
        consumableName: string;
        category: string;
        currentItem: Consumable | undefined;
        eventsAsc: ConsumableIssue[];
        latestAt: number;
      }
    >();

    const bySerial = new Map<string, Consumable>();
    const byId = new Map<number, Consumable>();
    consumables.forEach((c) => {
      byId.set(c.id, c);
      if (c.serialNumber) bySerial.set(c.serialNumber.toLowerCase(), c);
    });

    filteredIssues.forEach((iss) => {
      const sn = (iss.serialNumber || '').trim();
      const key = sn ? `SN:${sn.toLowerCase()}` : `LEGACY:${iss.consumableId || iss.consumableName}`;
      const existing = map.get(key);
      if (existing) {
        existing.eventsAsc.push(iss);
        if (iss.issuedAt > existing.latestAt) existing.latestAt = iss.issuedAt;
      } else {
        const currentItem =
          (sn ? bySerial.get(sn.toLowerCase()) : undefined) ||
          (iss.consumableId ? byId.get(iss.consumableId) : undefined);
        map.set(key, {
          key,
          serialNumber: sn,
          consumableName: currentItem?.name || iss.consumableName,
          category: currentItem?.category || iss.category,
          currentItem,
          eventsAsc: [iss],
          latestAt: iss.issuedAt,
        });
      }
    });

    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.eventsAsc.sort((a, b) => a.issuedAt - b.issuedAt || a.id - b.id);
    });
    groups.sort((a, b) => b.latestAt - a.latestAt);
    return groups;
  }, [filteredIssues, consumables]);

  // Distinct employee names in issue logs for filter dropdown
  const issueEmployeeNames = useMemo(() => {
    const set = new Set<string>();
    consumableIssues.forEach((i) => {
      if (i.employeeName && i.employeeName !== 'انبار فناوری اطلاعات') set.add(i.employeeName);
      if (i.fromEmployeeName && i.fromEmployeeName !== 'انبار فناوری اطلاعات') set.add(i.fromEmployeeName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [consumableIssues]);

  // Smart history check for selected employee in Issue/Transfer modal
  const selectedEmployeeHistory = useMemo(() => {
    if (!issueTarget || !issueForm.employeeName) return [];
    return consumableIssues.filter(
      (i) =>
        i.employeeName === issueForm.employeeName &&
        !(i.actionType || '').startsWith('عودت') &&
        (i.category === issueTarget.category || i.consumableName === issueTarget.name)
    );
  }, [issueTarget, issueForm.employeeName, consumableIssues]);

  // Assets prioritized for selected employee (and printers first when issuing a cartridge)
  const selectableAssets = useMemo(() => {
    if (!issueTarget) return [];
    const isCartridge = issueTarget.category === 'کارتریج';
    return [...assets].sort((a, b) => {
      const aEmp = issueForm.employeeId && a.currentEmployeeId === issueForm.employeeId ? 1 : 0;
      const bEmp = issueForm.employeeId && b.currentEmployeeId === issueForm.employeeId ? 1 : 0;
      if (aEmp !== bEmp) return bEmp - aEmp;
      if (isCartridge) {
        const aPrinter = a.category === 'چاپگر' ? 1 : 0;
        const bPrinter = b.category === 'چاپگر' ? 1 : 0;
        if (aPrinter !== bPrinter) return bPrinter - aPrinter;
      }
      return a.assetCode.localeCompare(b.assetCode);
    });
  }, [assets, issueTarget, issueForm.employeeId]);

  const openNewItemModal = () => {
    setEditingItem(null);
    setPrinterFilter('');
    setItemForm({
      category: 'ماوس',
      serialNumber: '',
      brand: '',
      model: '',
      connectionType: 'باسیم',
      name: '',
      compatiblePrinters: [],
      status: 'موجود در انبار',
      notes: '',
    });
    setItemModalOpen(true);
    setTimeout(() => serialInputRef.current?.focus(), 60);
  };

  const openEditItemModal = (item: Consumable) => {
    setEditingItem(item);
    setPrinterFilter('');
    setItemForm({
      category: item.category || 'ماوس',
      serialNumber: item.serialNumber || '',
      brand: item.brand || '',
      model: item.model || '',
      connectionType: item.connectionType || 'باسیم',
      name: item.name || '',
      compatiblePrinters: parseCompatiblePrinters(item.compatibleModel),
      status: item.status || 'موجود در انبار',
      notes: item.notes || '',
    });
    setItemModalOpen(true);
  };

  const handleToggleCompatiblePrinter = (printerLabel: string) => {
    setItemForm((prev) => {
      const exists = prev.compatiblePrinters.includes(printerLabel);
      return {
        ...prev,
        compatiblePrinters: exists
          ? prev.compatiblePrinters.filter((p) => p !== printerLabel)
          : [...prev.compatiblePrinters, printerLabel],
      };
    });
  };

  const handleCartridgeModelChange = (val: string) => {
    const matched = CARTRIDGE_COMPATIBLE_PRINTERS[val.trim()];
    setItemForm((prev) => ({
      ...prev,
      model: val,
      compatiblePrinters: matched ? [...matched] : prev.compatiblePrinters,
    }));
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSerial = toEnglishDigits(itemForm.serialNumber).trim();
    if (!cleanSerial) {
      onToast('شماره سریال کالا الزامی است.', 'error');
      serialInputRef.current?.focus();
      return;
    }

    const isPeripheral = itemForm.category === 'ماوس' || itemForm.category === 'کیبورد';
    const isCartridge = itemForm.category === 'کارتریج';

    let computedName = itemForm.name.trim();
    if (!computedName) {
      if (isPeripheral) {
        computedName = [itemForm.category, itemForm.brand.trim(), itemForm.model.trim(), itemForm.connectionType]
          .filter(Boolean)
          .join(' ');
      } else if (isCartridge) {
        computedName = [itemForm.category, itemForm.model.trim()].filter(Boolean).join(' ');
      }
    }
    if (!computedName) {
      onToast('نام یا مدل کالا الزامی است.', 'error');
      return;
    }

    const payload: Partial<Consumable> = {
      category: itemForm.category,
      serialNumber: cleanSerial,
      brand: isPeripheral ? itemForm.brand.trim() : isCartridge ? '' : itemForm.brand.trim(),
      model: isCartridge ? itemForm.model.trim() : itemForm.model.trim(),
      connectionType: isPeripheral ? itemForm.connectionType : '',
      compatibleModel: isCartridge ? itemForm.compatiblePrinters.join(' | ') : '',
      name: computedName,
      status: editingItem ? itemForm.status : 'موجود در انبار',
      notes: itemForm.notes.trim(),
    };

    setSaving(true);
    try {
      if (editingItem) {
        await api.updateConsumable(editingItem.id, payload);
        onToast('مشخصات قطعه مصرفی به‌روزرسانی شد.');
      } else {
        await api.createConsumable(branch.id, payload);
        onToast('قطعه مصرفی جدید با شماره سریال در انبار ثبت شد.');
      }
      setItemModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره قطعه مصرفی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openIssueModal = (item: Consumable) => {
    if (employees.length === 0) {
      onToast('ابتدا حداقل یک همکار در بخش «پرسنل، واحدها و سمت‌ها» تعریف کنید.', 'error');
      return;
    }
    setIssueTarget(item);
    setIssueForm({
      employeeId: null,
      employeeName: '',
      locationName: '',
      assetId: null,
      assetCode: '',
      assetTitle: '',
      notes: '',
      daysAgo: 0,
    });
  };

  const handleConfirmIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueTarget) return;
    if (!issueForm.employeeId) {
      onToast('انتخاب همکار از لیست پرسنل شعبه الزامی است.', 'error');
      setEmpPickerOpen(true);
      return;
    }
    if (issueTarget.status === 'تحویل به همکار' && issueTarget.currentEmployeeId === issueForm.employeeId) {
      onToast('این قطعه هم‌اکنون در اختیار همین همکار است.', 'error');
      return;
    }

    setSaving(true);
    try {
      const isTransfer = issueTarget.status === 'تحویل به همکار';
      const issuedAt = Date.now() - issueForm.daysAgo * 86_400_000;
      await api.issueConsumable(issueTarget.id, {
        employeeId: issueForm.employeeId,
        locationName: issueForm.locationName,
        assetId: issueForm.assetId,
        assetCode: issueForm.assetCode,
        assetTitle: issueForm.assetTitle,
        notes: issueForm.notes.trim(),
        issuedAt,
      });
      onToast(
        isTransfer
          ? `جابجایی سریال ${issueTarget.serialNumber} به ${issueForm.employeeName} ثبت شد.`
          : `تحویل سریال ${issueTarget.serialNumber} به ${issueForm.employeeName} ثبت شد.`
      );
      setIssueTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت تحویل / جابجایی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openReturnModal = (item: Consumable) => {
    setReturnTarget(item);
    setReturnMarkFaulty(false);
    setReturnNotes('');
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setSaving(true);
    try {
      await api.returnConsumable(returnTarget.id, {
        notes: returnNotes.trim(),
        markFaulty: returnMarkFaulty,
      });
      onToast(
        returnMarkFaulty
          ? `سریال ${returnTarget.serialNumber} عودت داده شد و در وضعیت خراب / اسقاط ثبت گردید.`
          : `سریال ${returnTarget.serialNumber} به انبار فناوری اطلاعات عودت داده شد.`
      );
      setReturnTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در عودت به انبار', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!deleteItemTarget) return;
    setSaving(true);
    try {
      await api.deleteConsumable(deleteItemTarget.id);
      onToast('قطعه مصرفی حذف شد.');
      setDeleteItemTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف قطعه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteIssue = async () => {
    if (!deleteIssueTarget) return;
    setSaving(true);
    try {
      await api.deleteConsumableIssue(deleteIssueTarget.id, false);
      onToast('ردیف سابقه از تایم‌لاین حذف شد.');
      setDeleteIssueTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف سابقه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const jumpToSerialTimeline = (serialNumber: string) => {
    setActiveTab('timeline');
    setTimelineSearch(serialNumber);
    setTimelineEmpFilter('');
    if (serialNumber) {
      setExpandedSerials((prev) => ({ ...prev, [`SN:${serialNumber.toLowerCase()}`]: true }));
    }
  };

  const hasTimelineFilters = Boolean(timelineSearch.trim() || timelineEmpFilter);

  const handleExportInventoryExcel = async () => {
    if (filteredConsumables.length === 0) {
      onToast('کالایی برای خروجی اکسل وجود ندارد.', 'error');
      return;
    }
    try {
      const filterParts: string[] = [];
      if (statusFilter !== 'ALL') filterParts.push(`وضعیت: ${statusFilter}`);
      if (catFilter !== 'ALL') filterParts.push(`دسته: ${catFilter}`);
      if (invSearch.trim()) filterParts.push(`جستجو: «${invSearch.trim()}»`);
      await api.downloadConsumablesReport(
        branch.id,
        branch.branchCode,
        hasInvFilters
          ? {
              ids: filteredConsumables.map((c) => c.id),
              filterNote: filterParts.join(' | '),
            }
          : undefined
      );
      onToast(
        hasInvFilters
          ? `گزارش اکسل ${toPersianDigits(filteredConsumables.length)} قلم فیلترشده دانلود شد.`
          : 'گزارش اکسل موجودی سریال‌محور قطعات مصرفی دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل', 'error');
    }
  };

  const handleExportIssuesExcel = async () => {
    if (filteredIssues.length === 0) {
      onToast('سابقه‌ای برای خروجی اکسل وجود ندارد.', 'error');
      return;
    }
    try {
      const filterParts: string[] = [];
      if (timelineEmpFilter) filterParts.push(`همکار: ${timelineEmpFilter}`);
      if (timelineSearch.trim()) filterParts.push(`جستجو: «${timelineSearch.trim()}»`);
      await api.downloadConsumableIssuesReport(
        branch.id,
        branch.branchCode,
        timelineEmpFilter || undefined,
        hasTimelineFilters
          ? {
              ids: filteredIssues.map((iss) => iss.id),
              filterNote: filterParts.join(' | '),
            }
          : undefined
      );
      onToast(
        hasTimelineFilters
          ? `گزارش اکسل ${toPersianDigits(filteredIssues.length)} سابقه فیلترشده دانلود شد.`
          : 'گزارش اکسل سوابق تحویل و تایم‌لاین دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل', 'error');
    }
  };

  const isPeripheralForm = itemForm.category === 'ماوس' || itemForm.category === 'کیبورد';
  const isCartridgeForm = itemForm.category === 'کارتریج';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">انبارداری قطعات مصرفی</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`کل اقلام ${toPersianDigits(kpi.total)} | موجود در انبار ${toPersianDigits(kpi.inStock)} | تحویل به همکار ${toPersianDigits(kpi.issued)} | خراب / اسقاط ${toPersianDigits(kpi.faulty)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-tour="consumables-actions">
          {activeTab === 'inventory' ? (
            <>
              <button
                type="button"
                onClick={handleExportInventoryExcel}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  hasInvFilters
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                {hasInvFilters
                  ? `اکسل فیلترشده (${toPersianDigits(filteredConsumables.length)})`
                  : 'گزارش اکسل انبار'}
              </button>
              <button
                type="button"
                onClick={openNewItemModal}
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                ثبت کالای سریال‌دار جدید
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleExportIssuesExcel}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                hasTimelineFilters
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              {hasTimelineFilters
                ? `اکسل سوابق فیلترشده (${toPersianDigits(filteredIssues.length)})`
                : 'خروجی اکسل سوابق تحویل'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80" data-tour="consumables-tabs">
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-1.5 text-xs font-medium whitespace-nowrap ${
              activeTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Warehouse className="h-3.5 w-3.5" />
            فهرست کل اقلام ({toPersianDigits(consumables.length)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('timeline')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-1.5 text-xs font-medium whitespace-nowrap ${
              activeTab === 'timeline'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            سوابق تحویل و تایم‌لاین ({toPersianDigits(consumableIssues.length)})
          </button>
        </div>
      </div>

      {/* TAB 1: SERIAL INVENTORY */}
      {activeTab === 'inventory' ? (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="surface-panel rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[240px] flex-1">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="جستجو با شماره سریال، نام، برند، مدل چاپگر یا تحویل‌گیرنده..."
                  className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
                />
              </div>

              <div className="filter-segment inline-flex h-[38px] items-center gap-0.5 rounded-lg p-1 shrink-0">
                {['ALL', ...CONSUMABLE_STATUSES].map((st) => {
                  const stCount =
                    st === 'ALL'
                      ? kpi.total
                      : st === 'موجود در انبار'
                      ? kpi.inStock
                      : st === 'تحویل به همکار'
                      ? kpi.issued
                      : kpi.faulty;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        statusFilter === st
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {st === 'ALL'
                        ? `همه وضعیت‌ها (${toPersianDigits(stCount)})`
                        : `${st} (${toPersianDigits(stCount)})`}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!hasInvFilters}
                onClick={() => {
                  setInvSearch('');
                  setCatFilter('ALL');
                  setStatusFilter('ALL');
                }}
                className={`inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  hasInvFilters
                    ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50'
                    : 'border-slate-200 bg-slate-50/70 text-slate-400 opacity-55 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-600'
                }`}
              >
                <X className="h-3.5 w-3.5" />
                پاک‌سازی
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
              {['ALL', ...categories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    catFilter === cat
                      ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {cat === 'ALL' ? 'همه دسته‌ها' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Inventory Table */}
          <div className="surface-panel overflow-hidden rounded-xl">
            {filteredConsumables.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                {consumables.length === 0
                  ? 'هنوز هیچ قطعه مصرفی سریال‌داری ثبت نشده است. با دکمه «ثبت کالای سریال‌دار جدید» شروع کنید.'
                  : 'موردی مطابق با فیلتر انتخاب‌شده یافت نشد.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                      <th className="px-4 py-3 whitespace-nowrap">شماره سریال</th>
                      <th className="px-4 py-3 whitespace-nowrap">نوع و مشخصات کالا</th>
                      <th className="px-4 py-3 whitespace-nowrap">وضعیت فعلی</th>
                      <th className="px-4 py-3 whitespace-nowrap">تحویل‌گیرنده | واحد | دستگاه</th>
                      <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredConsumables.map((item) => {
                      const status = item.status || 'موجود در انبار';
                      const compatibleList = parseCompatiblePrinters(item.compatibleModel);
                      const nameLower = (item.name || '').trim().toLowerCase();
                      const specLine = [item.brand, item.model, item.connectionType]
                        .map((part) => (part || '').trim())
                        .filter((part) => Boolean(part) && !nameLower.includes(part.toLowerCase()))
                        .join(' | ');

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 align-top">
                            <button
                              type="button"
                              onClick={() => setViewingConsumable(item)}
                              className="font-code text-xs font-bold text-[var(--tamin-primary)] hover:underline"
                            >
                              {item.serialNumber || 'بدون سریال'}
                            </button>
                            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {formatJalali(item.updatedAt)}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex items-center gap-2.5">
                              <span
                                title={item.category}
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 dark:border-slate-700/80 dark:bg-slate-800/70"
                              >
                                <ConsumableIcon category={item.category} className="h-4 w-4" />
                              </span>
                              <button
                                type="button"
                                onClick={() => setViewingConsumable(item)}
                                className="text-right font-semibold hover:text-[var(--tamin-primary)]"
                              >
                                {item.name}
                              </button>
                            </div>
                            {specLine && (
                              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {specLine}
                              </div>
                            )}
                            {compatibleList.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                <Printer className="h-3 w-3 text-slate-400 shrink-0" />
                                {compatibleList.map((pr) => (
                                  <span
                                    key={pr}
                                    className="font-code rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  >
                                    {pr}
                                  </span>
                                ))}
                              </div>
                            )}
                            {item.notes && (
                              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                {item.notes}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(status)}`}
                            >
                              {status}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-top text-xs">
                            {status === 'تحویل به همکار' ? (
                              <div className="space-y-0.5">
                                <div className="font-semibold text-slate-800 dark:text-slate-100">
                                  {item.currentEmployeeName || '—'}
                                </div>
                                {item.currentLocationName && (
                                  <div className="text-slate-500 dark:text-slate-400">
                                    {item.currentLocationName}
                                  </div>
                                )}
                                {(item.currentAssetCode || item.currentAssetTitle) && (
                                  <div className="font-code text-[11px] text-[var(--tamin-primary)]">
                                    {[item.currentAssetCode, item.currentAssetTitle].filter(Boolean).join(' | ')}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">
                                {status === 'خراب / اسقاط' ? 'خارج از سرویس' : 'انبار فناوری اطلاعات'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-left">
                            <RowActionMenu
                              items={[
                                {
                                  key: 'view',
                                  label: 'مشاهده جزئیات کالا',
                                  icon: <Eye className="h-3.5 w-3.5" />,
                                  tone: 'primary',
                                  onClick: () => setViewingConsumable(item),
                                },
                                ...(status === 'موجود در انبار'
                                  ? [
                                      {
                                        key: 'issue',
                                        label: 'تحویل به همکار',
                                        icon: <Send className="h-3.5 w-3.5" />,
                                        tone: 'success' as const,
                                        onClick: () => openIssueModal(item),
                                      },
                                    ]
                                  : []),
                                ...(status === 'تحویل به همکار'
                                  ? [
                                      {
                                        key: 'move',
                                        label: 'جابجایی بین همکاران',
                                        icon: <ArrowLeftRight className="h-3.5 w-3.5" />,
                                        tone: 'primary' as const,
                                        onClick: () => openIssueModal(item),
                                      },
                                      {
                                        key: 'return',
                                        label: 'عودت به انبار / اسقاط',
                                        icon: <RotateCcw className="h-3.5 w-3.5" />,
                                        tone: 'warning' as const,
                                        onClick: () => openReturnModal(item),
                                      },
                                    ]
                                  : []),
                                ...(item.serialNumber
                                  ? [
                                      {
                                        key: 'timeline',
                                        label: 'مشاهده تایم‌لاین سریال',
                                        icon: <History className="h-3.5 w-3.5" />,
                                        onClick: () => jumpToSerialTimeline(item.serialNumber),
                                      },
                                    ]
                                  : []),
                                {
                                  key: 'edit',
                                  label: 'ویرایش کالا',
                                  icon: <Pencil className="h-3.5 w-3.5" />,
                                  onClick: () => openEditItemModal(item),
                                },
                                {
                                  key: 'delete',
                                  label: 'حذف کالا',
                                  icon: <Trash2 className="h-3.5 w-3.5" />,
                                  tone: 'danger',
                                  dividerBefore: true,
                                  onClick: () => setDeleteItemTarget(item),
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
        </div>
      ) : (
        /* TAB 2: EXPANDABLE IN-PAGE GRAPHICAL SERIAL TIMELINE */
        <div className="space-y-4">
          <div className="surface-panel flex flex-wrap items-center gap-2.5 rounded-xl p-3.5">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={timelineSearch}
                onChange={(e) => setTimelineSearch(e.target.value)}
                placeholder="جستجو با شماره سریال، نام همکار، نوع قطعه یا کد اموال..."
                className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
              />
            </div>

            <div className="w-56">
              <select
                value={timelineEmpFilter}
                onChange={(e) => setTimelineEmpFilter(e.target.value)}
                className="input-field h-[38px] w-full rounded-lg px-3 text-xs font-medium"
              >
                <option value="">همه همکاران</option>
                {issueEmployeeNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const hasTimelineFilters = Boolean(timelineSearch.trim() || timelineEmpFilter);
              return (
                <button
                  type="button"
                  disabled={!hasTimelineFilters}
                  onClick={() => {
                    setTimelineSearch('');
                    setTimelineEmpFilter('');
                  }}
                  className={`inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    hasTimelineFilters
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

          {timelineGroups.length === 0 ? (
            <div className="surface-panel rounded-xl py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز سابقه تحویل یا جابجایی ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-3">
              {timelineGroups.map((group) => {
                const isExpanded = Boolean(expandedSerials[group.key]);
                // Build compact chain preview nodes: e.g. انبار فناوری اطلاعات -> همکار ۱ -> همکار ۲
                const chainNodes: string[] = [];
                group.eventsAsc.forEach((ev, idx) => {
                  const fromLabel = ev.fromEmployeeName || 'انبار فناوری اطلاعات';
                  const toLabel = ev.employeeName || 'انبار فناوری اطلاعات';
                  if (idx === 0) chainNodes.push(fromLabel);
                  if (chainNodes[chainNodes.length - 1] !== toLabel) {
                    chainNodes.push(toLabel);
                  }
                });

                const currentStatus = group.currentItem?.status || 'موجود در انبار';

                return (
                  <div key={group.key} className="surface-panel overflow-hidden rounded-xl">
                    {/* Summary Header Row (Click to Expand Timeline) */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSerials((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                      }
                      className="flex w-full flex-wrap items-center justify-between gap-4 px-5 py-4 text-right transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-code rounded-md bg-[var(--tamin-primary-soft)] px-2 py-0.5 text-xs font-bold text-[var(--tamin-primary)]">
                            {group.serialNumber || 'سابقه بدون سریال'}
                          </span>
                          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {group.category}
                          </span>
                          <span className="text-sm font-bold">{group.consumableName}</span>
                          {group.currentItem && (
                            <span
                              className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(currentStatus)}`}
                            >
                              {currentStatus}
                            </span>
                          )}
                        </div>

                        {/* Horizontal Visual Chain Preview */}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                          {chainNodes.map((node, i) => (
                            <React.Fragment key={`${node}-${i}`}>
                              <span
                                className={`rounded px-2 py-0.5 ${
                                  i === chainNodes.length - 1
                                    ? 'bg-slate-200/80 font-semibold text-slate-900 dark:bg-slate-700 dark:text-white'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {node}
                              </span>
                              {i < chainNodes.length - 1 && (
                                <ArrowLeft className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-left text-xs text-slate-500 dark:text-slate-400">
                          <div>{toPersianDigits(group.eventsAsc.length)} رویداد</div>
                          <div className="mt-0.5">{formatJalali(group.latestAt)}</div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-500" />
                        )}
                      </div>
                    </button>

                    {/* Expanded Graphical Vertical Timeline */}
                    {isExpanded && (
                      <div className="border-t border-slate-200 bg-slate-50/40 px-6 py-5 dark:border-slate-800 dark:bg-slate-900/30">
                        <div className="relative space-y-4 pr-6 before:absolute before:right-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                          {group.eventsAsc.map((ev) => {
                            const action = ev.actionType || 'تحویل به همکار';
                            const isFaultyReturn = action === 'عودت (خراب / اسقاط)';
                            const isReturn = action.startsWith('عودت');
                            const dotColor = isFaultyReturn
                              ? 'bg-red-500'
                              : isReturn
                              ? 'bg-amber-500'
                              : action === 'جابجایی بین همکاران' || action === 'جابجایی همکار'
                              ? 'bg-indigo-500'
                              : 'bg-emerald-600';

                            return (
                              <div
                                key={ev.id}
                                className="surface-panel relative rounded-lg p-3.5"
                              >
                                <span
                                  className={`absolute -right-[23px] top-4 h-3 w-3 rounded-full ring-4 ring-white dark:ring-slate-900 ${dotColor}`}
                                />
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${actionBadgeClass(action)}`}
                                      >
                                        {action}
                                      </span>
                                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                        {ev.fromEmployeeName || 'انبار فناوری اطلاعات'}
                                      </span>
                                      <ArrowLeft className="h-3.5 w-3.5 text-slate-400" />
                                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                                        {ev.employeeName || 'انبار فناوری اطلاعات'}
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                      <span>تاریخ: {formatJalali(ev.issuedAt)}</span>
                                      {ev.locationName && (
                                        <>
                                          <span>|</span>
                                          <span>واحد: {ev.locationName}</span>
                                        </>
                                      )}
                                      {(ev.assetCode || ev.assetTitle) && (
                                        <>
                                          <span>|</span>
                                          <span className="font-code text-[var(--tamin-primary)]">
                                            دستگاه: {[ev.assetCode, ev.assetTitle].filter(Boolean).join(' - ')}
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    {ev.notes && (
                                      <div className="pt-1 text-xs text-slate-600 dark:text-slate-300">
                                        توضیحات: {ev.notes}
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setDeleteIssueTarget(ev)}
                                    title="حذف این ردیف سابقه"
                                    className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: ADD / EDIT SERIAL CONSUMABLE */}
      <DesktopModal
        open={itemModalOpen}
        title={
          <span className="inline-flex items-center gap-2">
            <Package className="h-4.5 w-4.5 text-[var(--tamin-primary)]" />
            {editingItem ? 'ویرایش کالای سریال‌دار' : 'ثبت کالای سریال‌دار جدید در انبار'}
          </span>
        }
        subtitle="ثبت قطعه مصرفی با شماره سریال"
        onClose={() => setItemModalOpen(false)}
        maxWidthClass="max-w-2xl"
        onSubmit={handleSaveItem}
        footer={
          <>
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : editingItem ? 'ذخیره تغییرات' : 'ثبت در انبار'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Category Selector + Inline Add New Consumable Type */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-xs font-medium">
                نوع کالا <span className="text-red-600">*</span>
              </label>
              {!addingCustomCat ? (
                <button
                  type="button"
                  onClick={() => {
                    setAddingCustomCat(true);
                    setCustomCatInput('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  نوع کالای جدید
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customCatInput}
                    onChange={(e) => setCustomCatInput(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = customCatInput.trim();
                        if (!clean) return;
                        await persistConsumableOption('CONSUMABLE_CAT', 'ALL', clean, 'انواع کالاهای مصرفی');
                        setItemForm((prev) => ({
                          ...prev,
                          category: clean,
                          brand: '',
                          model: '',
                          compatiblePrinters: [],
                        }));
                        setAddingCustomCat(false);
                        setCustomCatInput('');
                      }
                    }}
                    placeholder="نام نوع کالای جدید..."
                    className="input-field h-7 w-40 rounded-md px-2 text-xs"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const clean = customCatInput.trim();
                      if (!clean) return;
                      await persistConsumableOption('CONSUMABLE_CAT', 'ALL', clean, 'انواع کالاهای مصرفی');
                      setItemForm((prev) => ({
                        ...prev,
                        category: clean,
                        brand: '',
                        model: '',
                        compatiblePrinters: [],
                      }));
                      setAddingCustomCat(false);
                      setCustomCatInput('');
                    }}
                    className="btn-primary h-7 rounded-md px-2.5 text-[11px] font-semibold"
                  >
                    افزودن
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingCustomCat(false);
                      setCustomCatInput('');
                    }}
                    className="btn-secondary h-7 rounded-md px-2 text-[11px]"
                  >
                    لغو
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() =>
                    setItemForm((prev) => ({
                      ...prev,
                      category: cat,
                      brand: '',
                      model: '',
                      compatiblePrinters: cat === 'کارتریج' ? prev.compatiblePrinters : [],
                    }))
                  }
                  className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    itemForm.category === cat
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Mandatory Serial Number */}
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              شماره سریال <span className="text-red-600">*</span>
            </label>
            <input
              ref={serialInputRef}
              type="text"
              dir={itemForm.serialNumber ? 'ltr' : 'rtl'}
              value={itemForm.serialNumber}
              onChange={(e) =>
                setItemForm({ ...itemForm, serialNumber: toEnglishDigits(e.target.value) })
              }
              placeholder="شماره سریال کالا را وارد کنید..."
              className={`input-field h-[38px] w-full rounded-lg px-3.5 text-sm ${
                itemForm.serialNumber ? 'font-code text-left font-bold' : 'font-persian text-right'
              }`}
              required
            />
          </div>

          {/* Dynamic Fields: Mouse / Keyboard */}
          {isPeripheralForm && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">برند</label>
                <ComboInput
                  value={itemForm.brand}
                  onChange={(val) => setItemForm({ ...itemForm, brand: val })}
                  onCreateOption={(val) => persistConsumableOption('BRAND', itemForm.category, val, `برندهای ${itemForm.category}`)}
                  options={brandsForCategory}
                  placeholder="انتخاب یا تایپ برند"
                  ltr
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">نوع اتصال</label>
                <div className="grid grid-cols-2 gap-2">
                  {CONNECTION_TYPES.map((ct) => (
                    <button
                      key={ct}
                      type="button"
                      onClick={() => setItemForm({ ...itemForm, connectionType: ct })}
                      className={`h-[38px] rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                        itemForm.connectionType === ct
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                          : 'border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {ct}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium">مدل / عنوان تکمیلی</label>
                <input
                  type="text"
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  placeholder={`در صورت خالی بودن به‌صورت خودکار ساخته می‌شود (مثلاً ${itemForm.category} ${itemForm.brand || 'Logitech'} ${itemForm.connectionType})`}
                  className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
                />
              </div>
            </div>
          )}

          {/* Dynamic Fields: Cartridge */}
          {isCartridgeForm && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    مدل کارتریج <span className="text-red-600">*</span>
                  </label>
                  <ComboInput
                    value={itemForm.model}
                    onChange={handleCartridgeModelChange}
                    onCreateOption={(val) => persistConsumableOption('MODEL', 'کارتریج', val, 'مدل‌های کارتریج')}
                    options={cartridgeModels}
                    placeholder="HP 05A (CE505A)"
                    ltr
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">عنوان نمایشی</label>
                  <input
                    type="text"
                    value={itemForm.name}
                    onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                    placeholder="خالی بگذارید تا خودکار از مدل ساخته شود"
                    className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
                  />
                </div>
              </div>

              {/* Multi-Select Compatible Printers from Config Options */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold">چاپگرهای سازگار با این کارتریج</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {toPersianDigits(itemForm.compatiblePrinters.length)} مدل چاپگر انتخاب شده است
                    </div>
                  </div>
                  <input
                    type="text"
                    value={printerFilter}
                    onChange={(e) => setPrinterFilter(e.target.value)}
                    placeholder="فیلتر مدل چاپگر..."
                    className="input-field h-[34px] w-48 rounded-lg px-3 text-xs"
                  />
                </div>

                {filteredPrinterOptions.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-500">
                    مدل چاپگری یافت نشد.
                  </div>
                ) : (
                  <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {filteredPrinterOptions.map((printer) => {
                      const checked = itemForm.compatiblePrinters.includes(printer);
                      return (
                        <label
                          key={printer}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                            checked
                              ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                              : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleCompatiblePrinter(printer)}
                            className="h-3.5 w-3.5 accent-[var(--tamin-primary)]"
                          />
                          <span dir="ltr" className="font-code truncate">
                            {printer}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Dynamic Fields: Custom Categories */}
          {!isPeripheralForm && !isCartridgeForm && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium">
                  نام کالا <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  placeholder="نام کامل قطعه مصرفی"
                  className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">برند</label>
                <ComboInput
                  value={itemForm.brand}
                  onChange={(val) => setItemForm({ ...itemForm, brand: val })}
                  onCreateOption={(val) =>
                    persistConsumableOption('BRAND', itemForm.category, val, `برندهای ${itemForm.category}`)
                  }
                  options={brandsForCategory}
                  placeholder="انتخاب یا تایپ برند"
                  ltr
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">مدل</label>
                <input
                  type="text"
                  dir="ltr"
                  value={itemForm.model}
                  onChange={(e) => setItemForm({ ...itemForm, model: e.target.value })}
                  placeholder="Model"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3.5 text-left text-sm"
                />
              </div>
            </div>
          )}

          {/* Status selector only when editing */}
          {editingItem && (
            <div>
              <label className="mb-1.5 block text-xs font-medium">وضعیت کالا</label>
              <select
                value={itemForm.status}
                onChange={(e) => setItemForm({ ...itemForm, status: e.target.value })}
                className="input-field font-persian h-[38px] w-full rounded-lg px-3.5 text-sm"
              >
                {CONSUMABLE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium">توضیحات</label>
            <textarea
              rows={2}
              value={itemForm.notes}
              onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
              className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
            />
          </div>
        </div>
      </DesktopModal>

      {/* MODAL 2: ISSUE / TRANSFER SERIAL CONSUMABLE (STRICT EMPLOYEE PICKER) */}
      <DesktopModal
        open={Boolean(issueTarget)}
        title={
          issueTarget?.status === 'تحویل به همکار'
            ? 'جابجایی قطعه به همکار دیگر'
            : 'تحویل قطعه از انبار به همکار'
        }
        subtitle={
          issueTarget ? (
            <>
              {issueTarget.name} · <span className="font-code font-bold">{issueTarget.serialNumber}</span>
            </>
          ) : undefined
        }
        onClose={() => setIssueTarget(null)}
        maxWidthClass="max-w-lg"
        onSubmit={handleConfirmIssue}
        footer={
          <>
            <button
              type="button"
              onClick={() => setIssueTarget(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving
                ? 'در حال ثبت...'
                : issueTarget?.status === 'تحویل به همکار'
                ? 'تأیید جابجایی'
                : 'تأیید تحویل به همکار'}
            </button>
          </>
        }
      >
        {issueTarget && (
          <div className="space-y-4">
            {/* Source Banner */}
            <div className="surface-subtle rounded-lg px-3.5 py-2.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">مبدأ فعلی: </span>
              <span className="font-semibold">
                {issueTarget.status === 'تحویل به همکار'
                  ? issueTarget.currentEmployeeName || 'همکار فعلی'
                  : 'انبار فناوری اطلاعات'}
              </span>
            </div>

            {/* Strict Employee Picker Button */}
            <div>
              <label className="mb-1.5 block text-xs font-medium">
                همکار تحویل‌گیرنده <span className="text-red-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => setEmpPickerOpen(true)}
                className="input-field flex h-[38px] w-full items-center justify-between rounded-lg px-3.5 text-right text-sm"
              >
                <span className={issueForm.employeeName ? 'font-semibold' : 'text-slate-400'}>
                  {issueForm.employeeName || 'انتخاب از فهرست پرسنل شعبه...'}
                </span>
                <User className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </div>

            {/* Smart Previous History Banner */}
            {issueForm.employeeName && selectedEmployeeHistory.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                این همکار پیش‌تر {toPersianDigits(selectedEmployeeHistory.length)} بار قطعه از دسته «
                {issueTarget.category}» دریافت کرده است (آخرین مورد:{' '}
                {formatJalali(selectedEmployeeHistory[0].issuedAt)}).
              </div>
            )}

            {/* Unit / Location */}
            <div>
              <label className="mb-1.5 block text-xs font-medium">واحد محل خدمت</label>
              <select
                value={issueForm.locationName}
                onChange={(e) => setIssueForm({ ...issueForm, locationName: e.target.value })}
                className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
              >
                <option value="">— انتخاب واحد —</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Optional Linked Device (Printer / Computer) */}
            <div>
              <label className="mb-1.5 block text-xs font-medium">
                {issueTarget.category === 'کارتریج' ? 'چاپگر مرتبط' : 'تجهیز مرتبط'}
              </label>
              <select
                value={issueForm.assetId ? String(issueForm.assetId) : ''}
                onChange={(e) => {
                  const id = e.target.value ? Number(e.target.value) : null;
                  const found = assets.find((a) => a.id === id);
                  setIssueForm({
                    ...issueForm,
                    assetId: id,
                    assetCode: found ? found.assetCode : '',
                    assetTitle: found ? buildAssetDisplayTitle(found) : '',
                  });
                }}
                className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
              >
                <option value="">— بدون ارتباط مستقیم با دستگاه —</option>
                {selectableAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {`${a.assetCode} | ${buildAssetDisplayTitle(a)}${a.currentEmployeeName ? ` (${a.currentEmployeeName})` : ''}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Jalali Date Presets */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                <span>تاریخ تحویل</span>
                <span className="font-semibold text-[var(--tamin-primary)]">
                  {formatJalali(Date.now() - issueForm.daysAgo * 86_400_000)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DATE_PRESETS.map((dp) => (
                  <button
                    key={dp.daysAgo}
                    type="button"
                    onClick={() => setIssueForm({ ...issueForm, daysAgo: dp.daysAgo })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      issueForm.daysAgo === dp.daysAgo
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {dp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-medium">توضیحات تحویل / جابجایی</label>
              <textarea
                rows={2}
                value={issueForm.notes}
                onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })}
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </DesktopModal>

      {/* MODAL 3: RETURN TO IT STORAGE */}
      <DesktopModal
        open={Boolean(returnTarget)}
        title="عودت قطعه به انبار فناوری اطلاعات"
        subtitle={
          returnTarget ? (
            <>
              {returnTarget.name} · <span className="font-code font-bold">{returnTarget.serialNumber}</span>
            </>
          ) : undefined
        }
        onClose={() => setReturnTarget(null)}
        maxWidthClass="max-w-md"
        onSubmit={handleConfirmReturn}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReturnTarget(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ثبت...' : 'تأیید عودت به انبار'}
            </button>
          </>
        }
      >
        {returnTarget && (
          <div className="space-y-4">
            <div className="surface-subtle space-y-1 rounded-lg p-3.5 text-xs">
              <div className="text-sm font-semibold">{returnTarget.name}</div>
              <div>
                شماره سریال:{' '}
                <span className="font-code font-bold text-[var(--tamin-primary)]">
                  {returnTarget.serialNumber}
                </span>
              </div>
              <div>
                تحویل‌گیرنده فعلی: <span className="font-semibold">{returnTarget.currentEmployeeName || '—'}</span>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-red-200 bg-red-50/60 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              <input
                type="checkbox"
                checked={returnMarkFaulty}
                onChange={(e) => setReturnMarkFaulty(e.target.checked)}
                className="h-4 w-4 accent-red-600"
              />
              ثبت به عنوان خراب / اسقاط (غیرقابل تحویل مجدد)
            </label>

            <div>
              <label className="mb-1.5 block text-xs font-medium">علت عودت / توضیحات</label>
              <textarea
                rows={2}
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="مثلاً تعویض با قطعه جدید یا پایان ماموریت همکار"
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </DesktopModal>

      {/* Strict Employee Picker Modal */}
      <EmployeePickerModal
        open={empPickerOpen}
        employees={employees}
        selectedEmployeeId={issueForm.employeeId}
        title="انتخاب همکار تحویل‌گیرنده"
        allowClear={false}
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

      {/* Read-Only Consumable Details Modal */}
      <DesktopModal
        open={Boolean(viewingConsumable)}
        title={viewingConsumable ? `جزئیات ${viewingConsumable.name}` : 'جزئیات کالا'}
        subtitle={
          viewingConsumable
            ? [viewingConsumable.category, viewingConsumable.serialNumber || 'بدون سریال'].filter(Boolean).join(' · ')
            : undefined
        }
        onClose={() => setViewingConsumable(null)}
        maxWidthClass="max-w-lg"
        footer={
          viewingConsumable && (
            <>
              <button
                type="button"
                onClick={() => setViewingConsumable(null)}
                className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
              >
                بستن
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingConsumable;
                  setViewingConsumable(null);
                  openEditItemModal(target);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Pencil className="h-3.5 w-3.5" />
                ویرایش کالا
              </button>
            </>
          )
        }
      >
        {viewingConsumable && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">شماره سریال</span>
                <span className="font-code font-bold text-[var(--tamin-primary)]" dir="ltr">
                  {viewingConsumable.serialNumber || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">وضعیت</span>
                <span className="font-bold">{viewingConsumable.status || 'موجود در انبار'}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">برند / مدل</span>
                <span className="font-code font-semibold" dir="ltr">
                  {[viewingConsumable.brand, viewingConsumable.model].filter(Boolean).join(' ') || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">نوع اتصال</span>
                <span className="font-semibold">{viewingConsumable.connectionType || '—'}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">تحویل‌گیرنده</span>
                <span className="font-semibold">{viewingConsumable.currentEmployeeName || 'انبار فناوری اطلاعات'}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-slate-500">واحد / دستگاه</span>
                <span className="font-semibold">
                  {[viewingConsumable.currentLocationName, viewingConsumable.currentAssetCode]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
              </div>
            </div>
            {parseCompatiblePrinters(viewingConsumable.compatibleModel).length > 0 && (
              <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                <div className="mb-1.5 text-[11px] font-semibold text-slate-500">چاپگرهای سازگار</div>
                <div className="flex flex-wrap gap-1.5">
                  {parseCompatiblePrinters(viewingConsumable.compatibleModel).map((pr) => (
                    <span
                      key={pr}
                      className="font-code rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {pr}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {viewingConsumable.notes && (
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40">
                <div className="mb-1 text-[11px] font-semibold text-slate-500">توضیحات</div>
                <p className="whitespace-pre-wrap leading-6">{viewingConsumable.notes}</p>
              </div>
            )}
          </div>
        )}
      </DesktopModal>

      {/* Delete Consumable Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteItemTarget)}
        title="حذف کالای مصرفی"
        message={
          deleteItemTarget
            ? `آیا از حذف «${deleteItemTarget.name}» با سریال ${deleteItemTarget.serialNumber || '—'} مطمئن هستید؟`
            : ''
        }
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDeleteItem}
        onCancel={() => setDeleteItemTarget(null)}
      />

      {/* Delete Timeline Event Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteIssueTarget)}
        title="حذف ردیف سابقه"
        message={
          deleteIssueTarget
            ? `آیا از حذف سابقه «${deleteIssueTarget.actionType || 'تحویل'}» مربوط به ${deleteIssueTarget.employeeName} مطمئن هستید؟`
            : ''
        }
        confirmLabel="حذف سابقه"
        loading={saving}
        onConfirm={handleDeleteIssue}
        onCancel={() => setDeleteIssueTarget(null)}
      />
    </div>
  );
}
