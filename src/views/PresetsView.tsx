import React, { useMemo, useState } from 'react';
import {
  Cpu,
  HardDrive,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { getSubTypesForCategory, resolveBrandItemGroup, resolveModelItemGroup } from '../constants/branchPresets';
import type { ConfigOption } from '../types/taminnet';
import { toPersianDigits } from '../utils/jalali';

interface PresetsViewProps {
  configOptions: ConfigOption[];
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type MainSection = 'equipment' | 'consumables' | 'hardware' | 'operations';

interface EquipmentPresetTab {
  key: string;
  label: string;
  assetCategory: string;
  subType?: string;
  brandGroup: string;
  isCaseTab?: boolean;
}

const EQUIPMENT_TABS: EquipmentPresetTab[] = [
  {
    key: 'thinclient',
    label: 'تین‌کلاینت',
    assetCategory: 'کامپیوتر',
    subType: 'تین‌کلاینت',
    brandGroup: resolveBrandItemGroup('کامپیوتر', 'تین‌کلاینت'),
  },
  {
    key: 'minipc',
    label: 'مینی‌کیس',
    assetCategory: 'کامپیوتر',
    subType: 'مینی‌کیس',
    brandGroup: resolveBrandItemGroup('کامپیوتر', 'مینی‌کیس'),
  },
  {
    key: 'aio',
    label: 'آل‌این‌وان',
    assetCategory: 'کامپیوتر',
    subType: 'آل‌این‌وان',
    brandGroup: resolveBrandItemGroup('کامپیوتر', 'آل‌این‌وان'),
  },
  {
    key: 'server',
    label: 'سرور',
    assetCategory: 'کامپیوتر',
    subType: 'سرور',
    brandGroup: resolveBrandItemGroup('کامپیوتر', 'سرور'),
  },
  {
    key: 'case',
    label: 'کیس',
    assetCategory: 'کامپیوتر',
    subType: 'کیس',
    brandGroup: resolveBrandItemGroup('کامپیوتر', 'کیس'),
    isCaseTab: true,
  },
  {
    key: 'monitor',
    label: 'مانیتور',
    assetCategory: 'مانیتور',
    brandGroup: 'مانیتور',
  },
  {
    key: 'printer',
    label: 'چاپگر',
    assetCategory: 'چاپگر',
    brandGroup: 'چاپگر',
  },
  {
    key: 'scanner',
    label: 'اسکنر',
    assetCategory: 'اسکنر',
    brandGroup: 'اسکنر',
  },
  {
    key: 'voip',
    label: 'تلفن VoIP',
    assetCategory: 'تلفن VoIP',
    brandGroup: 'تلفن VoIP',
  },
  {
    key: 'laptop',
    label: 'تبلت و لپ‌تاپ',
    assetCategory: 'تبلت و لپ‌تاپ',
    brandGroup: 'تبلت و لپ‌تاپ',
  },
  {
    key: 'fax',
    label: 'فکس',
    assetCategory: 'فکس',
    brandGroup: 'فکس',
  },
  {
    key: 'ups',
    label: 'UPS',
    assetCategory: 'UPS',
    brandGroup: 'UPS',
  },
  {
    key: 'network',
    label: 'تجهیزات شبکه',
    assetCategory: 'تجهیزات شبکه',
    brandGroup: 'تجهیزات شبکه',
  },
  {
    key: 'other',
    label: 'سایر',
    assetCategory: 'سایر',
    brandGroup: 'سایر',
  },
];

interface SimpleListPreset {
  key: string;
  label: string;
  category: string;
  itemGroup: string;
  ltr?: boolean;
  placeholder: string;
}

const CONSUMABLE_LISTS: SimpleListPreset[] = [
  {
    key: 'cartridge',
    label: 'مدل کارتریج',
    category: 'MODEL',
    itemGroup: 'کارتریج',
    ltr: true,
    placeholder: 'مثلاً HP 05A (CE505A)',
  },
  {
    key: 'mouse_brand',
    label: 'برند ماوس',
    category: 'BRAND',
    itemGroup: 'ماوس',
    ltr: true,
    placeholder: 'مثلاً Logitech',
  },
  {
    key: 'keyboard_brand',
    label: 'برند کیبورد',
    category: 'BRAND',
    itemGroup: 'کیبورد',
    ltr: true,
    placeholder: 'مثلاً Farassoo',
  },
  {
    key: 'consumable_cat',
    label: 'دسته‌های مصرفی',
    category: 'CONSUMABLE_CAT',
    itemGroup: 'ALL',
    placeholder: 'مثلاً کابل شبکه',
  },
  {
    key: 'consumable_unit',
    label: 'واحدهای شمارش',
    category: 'CONSUMABLE_UNIT',
    itemGroup: 'ALL',
    placeholder: 'مثلاً عدد',
  },
];

const HARDWARE_LISTS: SimpleListPreset[] = [
  { key: 'cpu', label: 'پردازنده کاربری', category: 'HARDWARE', itemGroup: 'CPU_TYPE', ltr: true, placeholder: 'مثلاً Intel Core i3-12100' },
  { key: 'cpu_gen', label: 'نسل پردازنده کاربری', category: 'HARDWARE', itemGroup: 'CPU_SERIES', ltr: true, placeholder: 'مثلاً Gen 12' },
  { key: 'ram', label: 'حافظه RAM کاربری', category: 'HARDWARE', itemGroup: 'RAM_SIZE', ltr: true, placeholder: 'مثلاً 8 GB' },
  { key: 'storage', label: 'هارد / SSD کاربری', category: 'HARDWARE', itemGroup: 'STORAGE', ltr: true, placeholder: 'مثلاً 60GB SSD' },
  { key: 'mb', label: 'مادربورد کاربری', category: 'HARDWARE', itemGroup: 'MOTHERBOARD', ltr: true, placeholder: 'مثلاً ASUS PRIME H610T2-CSM D4' },
  { key: 'server_cpu', label: 'پردازنده سرور', category: 'HARDWARE', itemGroup: 'SERVER_CPU_TYPE', ltr: true, placeholder: 'مثلاً Intel Xeon E5-2640 v2' },
  { key: 'server_cpu_gen', label: 'نسل پردازنده سرور', category: 'HARDWARE', itemGroup: 'SERVER_CPU_SERIES', ltr: true, placeholder: 'مثلاً Xeon E5 v2 (G8)' },
  { key: 'server_ram', label: 'رم سرور (ECC)', category: 'HARDWARE', itemGroup: 'SERVER_RAM_SIZE', ltr: true, placeholder: 'مثلاً 32 GB ECC' },
  { key: 'server_storage', label: 'ذخیره‌ساز سرور', category: 'HARDWARE', itemGroup: 'SERVER_STORAGE', ltr: true, placeholder: 'مثلاً 600GB SAS' },
  { key: 'server_mb', label: 'مادربورد سرور', category: 'HARDWARE', itemGroup: 'SERVER_MOTHERBOARD', ltr: true, placeholder: 'مثلاً HP ProLiant G8 System Board' },
  { key: 'screen', label: 'سایز نمایشگر', category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', ltr: true, placeholder: 'مثلاً 22"' },
  { key: 'ups', label: 'توان UPS', category: 'HARDWARE', itemGroup: 'UPS_RATING', ltr: true, placeholder: 'مثلاً 2000VA' },
  { key: 'rack', label: 'رک‌های شبکه', category: 'RACK', itemGroup: 'ALL', placeholder: 'مثلاً رک شعبه اصلی' },
];

const OPERATIONS_LISTS: SimpleListPreset[] = [
  { key: 'repair_type', label: 'انواع تعمیرات', category: 'REPAIR_TYPE', itemGroup: 'ALL', placeholder: 'مثلاً سخت‌افزاری' },
  { key: 'repair_vendor', label: 'مراکز تعمیرات', category: 'REPAIR_VENDOR', itemGroup: 'ALL', placeholder: 'مثلاً شرکت پیمانکار' },
  { key: 'transfer_reason', label: 'علل انتقال اموال', category: 'TRANSFER_REASON', itemGroup: 'ALL', placeholder: 'مثلاً تخصیص به همکار' },
];

export function PresetsView({ configOptions, onRefreshAll, onToast }: PresetsViewProps) {
  const [section, setSection] = useState<MainSection>('equipment');

  // Equipment Master-Detail state
  const [equipKey, setEquipKey] = useState<string>('printer');
  const [networkSubType, setNetworkSubType] = useState<string>('سوئیچ');
  const [selectedBrandName, setSelectedBrandName] = useState<string>('');
  const [newBrandValue, setNewBrandValue] = useState('');
  const [newModelValue, setNewModelValue] = useState('');

  // Simple list tabs state
  const [consumableKey, setConsumableKey] = useState<string>('cartridge');
  const [hardwareKey, setHardwareKey] = useState<string>('cpu');
  const [operationKey, setOperationKey] = useState<string>('repair_type');
  const [newSimpleValue, setNewSimpleValue] = useState('');
  const [search, setSearch] = useState('');

  // Shared modals
  const [editOptTarget, setEditOptTarget] = useState<ConfigOption | null>(null);
  const [editOptValue, setEditOptValue] = useState('');
  const [editOptLtr, setEditOptLtr] = useState(false);
  const [deleteOptTarget, setDeleteOptTarget] = useState<ConfigOption | null>(null);
  const [resetConfirmCat, setResetConfirmCat] = useState<string | 'ALL' | null>(null);
  const [saving, setSaving] = useState(false);

  const activeEquipTab = EQUIPMENT_TABS.find((t) => t.key === equipKey) || EQUIPMENT_TABS[0];
  const isNetworkTab = activeEquipTab.key === 'network';
  const networkSubTypes = getSubTypesForCategory('تجهیزات شبکه');
  const effectiveSubType = isNetworkTab ? networkSubType : activeEquipTab.subType;
  const effectiveBrandGroup = isNetworkTab
    ? resolveBrandItemGroup('تجهیزات شبکه', networkSubType)
    : activeEquipTab.brandGroup;
  const effectiveEquipLabel = isNetworkTab ? networkSubType : activeEquipTab.label;

  const equipBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return configOptions.filter((o) => {
      if (o.category !== 'BRAND') return false;
      if (o.itemGroup.trim().toLowerCase() !== effectiveBrandGroup.toLowerCase()) return false;
      if (!q) return true;
      return o.optionValue.toLowerCase().includes(q);
    });
  }, [configOptions, effectiveBrandGroup, search]);

  const effectiveBrand = useMemo(() => {
    if (selectedBrandName && equipBrands.some((b) => b.optionValue === selectedBrandName)) {
      return selectedBrandName;
    }
    return equipBrands[0]?.optionValue || '';
  }, [selectedBrandName, equipBrands]);

  const activeModelGroup = useMemo(() => {
    if (activeEquipTab.isCaseTab) return 'CASE_NAME';
    if (!effectiveBrand) return '';
    return resolveModelItemGroup(activeEquipTab.assetCategory, effectiveBrand, effectiveSubType);
  }, [activeEquipTab, effectiveBrand, effectiveSubType]);

  const equipModels = useMemo(() => {
    if (activeEquipTab.isCaseTab) {
      const q = search.trim().toLowerCase();
      return configOptions.filter(
        (o) =>
          o.category === 'HARDWARE' &&
          o.itemGroup === 'CASE_NAME' &&
          (!q || o.optionValue.toLowerCase().includes(q))
      );
    }
    if (!activeModelGroup) return [];
    return configOptions.filter(
      (o) => o.category === 'MODEL' && o.itemGroup.trim().toLowerCase() === activeModelGroup.toLowerCase()
    );
  }, [configOptions, activeEquipTab.isCaseTab, activeModelGroup, search]);

  const activeSimpleList = useMemo(() => {
    if (section === 'consumables') {
      return CONSUMABLE_LISTS.find((l) => l.key === consumableKey) || CONSUMABLE_LISTS[0];
    }
    if (section === 'hardware') {
      return HARDWARE_LISTS.find((l) => l.key === hardwareKey) || HARDWARE_LISTS[0];
    }
    return OPERATIONS_LISTS.find((l) => l.key === operationKey) || OPERATIONS_LISTS[0];
  }, [section, consumableKey, hardwareKey, operationKey]);

  const simpleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return configOptions.filter((o) => {
      if (o.category !== activeSimpleList.category) return false;
      if (o.itemGroup.trim().toLowerCase() !== activeSimpleList.itemGroup.toLowerCase()) return false;
      if (!q) return true;
      return o.optionValue.toLowerCase().includes(q);
    });
  }, [configOptions, activeSimpleList, search]);

  const handleAddBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newBrandValue.trim();
    if (!val) return;
    setSaving(true);
    try {
      await api.createConfigOption({
        category: 'BRAND',
        itemGroup: effectiveBrandGroup,
        optionValue: val,
      });
      setNewBrandValue('');
      setSelectedBrandName(val);
      onToast(`برند «${val}» اضافه شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن برند', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddModel = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newModelValue.trim();
    if (!val) return;
    if (!activeEquipTab.isCaseTab && !activeModelGroup) {
      onToast('ابتدا یک برند انتخاب یا اضافه کنید.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createConfigOption({
        category: activeEquipTab.isCaseTab ? 'HARDWARE' : 'MODEL',
        itemGroup: activeEquipTab.isCaseTab ? 'CASE_NAME' : activeModelGroup,
        optionValue: val,
      });
      setNewModelValue('');
      onToast(`مدل «${val}» اضافه شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن مدل', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSimpleOption = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newSimpleValue.trim();
    if (!val) return;
    setSaving(true);
    try {
      await api.createConfigOption({
        category: activeSimpleList.category,
        itemGroup: activeSimpleList.itemGroup,
        optionValue: val,
      });
      setNewSimpleValue('');
      onToast(`«${val}» به فهرست ${activeSimpleList.label} اضافه شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن گزینه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (opt: ConfigOption, ltr: boolean) => {
    setEditOptTarget(opt);
    setEditOptValue(opt.optionValue);
    setEditOptLtr(ltr);
  };

  const handleUpdateOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOptTarget) return;
    const clean = editOptValue.trim();
    if (!clean) return;
    setSaving(true);
    try {
      await api.updateConfigOption(editOptTarget.id, { optionValue: clean });
      onToast('گزینه با موفقیت ویرایش شد.');
      setEditOptTarget(null);
      setEditOptValue('');
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ویرایش گزینه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOption = async () => {
    if (!deleteOptTarget) return;
    setSaving(true);
    try {
      await api.deleteConfigOption(deleteOptTarget.id);
      onToast('گزینه حذف شد.');
      setDeleteOptTarget(null);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف گزینه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetOptions = async () => {
    if (!resetConfirmCat) return;
    setSaving(true);
    try {
      await api.resetConfigOptions(resetConfirmCat === 'ALL' ? undefined : resetConfirmCat);
      onToast('تعاریف پایه به حالت استاندارد بازنشانی شد.');
      setResetConfirmCat(null);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در بازنشانی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const mainTabs: Array<{ key: MainSection; label: string; icon: React.ReactNode }> = [
    { key: 'equipment', label: 'برند و مدل تجهیزات', icon: <HardDrive className="h-3.5 w-3.5" /> },
    { key: 'consumables', label: 'کارتریج و مصرفی', icon: <Package className="h-3.5 w-3.5" /> },
    { key: 'hardware', label: 'سخت‌افزار و رک‌ها', icon: <Cpu className="h-3.5 w-3.5" /> },
    { key: 'operations', label: 'تعمیرات و انتقال', icon: <Wrench className="h-3.5 w-3.5" /> },
  ];

  const currentSimpleGroupTabs =
    section === 'consumables'
      ? CONSUMABLE_LISTS
      : section === 'hardware'
        ? HARDWARE_LISTS
        : OPERATIONS_LISTS;
  const currentSimpleKey =
    section === 'consumables' ? consumableKey : section === 'hardware' ? hardwareKey : operationKey;
  const setCurrentSimpleKey =
    section === 'consumables'
      ? setConsumableKey
      : section === 'hardware'
        ? setHardwareKey
        : setOperationKey;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">تعاریف و انتخاب‌های سریع</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            مدیریت برندها، مدل‌ها، کارتریج‌ها و گزینه‌های پیش‌فرض فرم‌ها
          </p>
        </div>

        <button
          type="button"
          onClick={() => setResetConfirmCat('ALL')}
          className="btn-secondary inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold text-amber-700 hover:border-amber-300 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          بازنشانی به پیش‌فرض استاندارد
        </button>
      </div>

      {/* 4 Clear Top Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="filter-segment flex flex-wrap items-center gap-1 rounded-xl p-1">
          {mainTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setSection(t.key);
                setSearch('');
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                section === t.key
                  ? 'bg-white text-[var(--tamin-primary)] shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-60">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو..."
            className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
          />
        </div>
      </div>

      {section === 'equipment' ? (
        <div className="space-y-4">
          {/* Equipment Category Strip */}
          <div className="surface-panel flex flex-wrap items-center gap-1.5 rounded-xl p-3">
            {EQUIPMENT_TABS.map((et) => (
              <button
                key={et.key}
                type="button"
                onClick={() => {
                  setEquipKey(et.key);
                  setSelectedBrandName('');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  equipKey === et.key
                    ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                {et.label}
              </button>
            ))}
          </div>

          {/* Network Equipment SubType Selector */}
          {isNetworkTab && networkSubTypes.length > 0 && (
            <div className="surface-subtle flex flex-wrap items-center gap-1.5 rounded-xl px-3 py-2.5">
              <span className="ml-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                زیرگروه تجهیزات شبکه:
              </span>
              {networkSubTypes.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setNetworkSubType(st);
                    setSelectedBrandName('');
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    networkSubType === st
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}

          {/* Intuitive 2-Column Master-Detail: Brands -> Models (or dedicated Case Models panel for Case tab) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Brands Column (hidden on Case tab since Case assets use CASE_NAME directly) */}
            {!activeEquipTab.isCaseTab && (
              <div className="surface-panel rounded-xl p-4 lg:col-span-5 space-y-3.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <h3 className="text-sm font-bold">برندهای {effectiveEquipLabel}</h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {toPersianDigits(equipBrands.length)} برند
                  </span>
                </div>

                <form onSubmit={handleAddBrand} className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={newBrandValue}
                    onChange={(e) => setNewBrandValue(e.target.value)}
                    placeholder="نام برند جدید..."
                    className="input-field font-code h-[36px] flex-1 rounded-lg px-3 text-left text-xs"
                    required
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary inline-flex h-[36px] items-center gap-1 rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    افزودن
                  </button>
                </form>

                {equipBrands.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                    برندی برای {effectiveEquipLabel} ثبت نشده است.
                  </div>
                ) : (
                  <div className="max-h-[380px] space-y-1.5 overflow-y-auto">
                    {equipBrands.map((b) => {
                      const selected = b.optionValue === effectiveBrand;
                      const modelGroupForBrand = resolveModelItemGroup(
                        activeEquipTab.assetCategory,
                        b.optionValue,
                        effectiveSubType
                      );
                      const modelCount = configOptions.filter(
                        (o) =>
                          o.category === 'MODEL' &&
                          o.itemGroup.trim().toLowerCase() === modelGroupForBrand.toLowerCase()
                      ).length;
                      return (
                        <div
                          key={b.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                            selected
                              ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                              : 'border-slate-200/80 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedBrandName(b.optionValue)}
                            className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right"
                          >
                            <span
                              className={`font-code truncate text-sm font-semibold ${
                                selected ? 'text-[var(--tamin-primary)]' : 'text-slate-800 dark:text-slate-100'
                              }`}
                              dir="ltr"
                            >
                              {b.optionValue}
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                              {toPersianDigits(modelCount)} مدل
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(b, true)}
                              title="ویرایش"
                              className="rounded-md p-1 text-slate-500 hover:bg-white dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteOptTarget(b)}
                              title="حذف"
                              className="rounded-md p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Models Column */}
            <div
              className={`surface-panel rounded-xl p-4 space-y-3.5 ${
                activeEquipTab.isCaseTab ? 'lg:col-span-12' : 'lg:col-span-7'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <h3 className="text-sm font-bold">
                  {activeEquipTab.isCaseTab
                    ? 'مدل‌های کیس (نام کیس)'
                    : effectiveBrand
                      ? `مدل‌های ${effectiveEquipLabel} (${effectiveBrand})`
                      : `مدل‌های ${effectiveEquipLabel}`}
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {toPersianDigits(equipModels.length)} مدل
                </span>
              </div>

              <form onSubmit={handleAddModel} className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={newModelValue}
                  onChange={(e) => setNewModelValue(e.target.value)}
                  disabled={!activeEquipTab.isCaseTab && !effectiveBrand}
                  placeholder={
                    activeEquipTab.isCaseTab
                      ? 'مثلاً Green Ava Plus'
                      : effectiveBrand
                        ? `افزودن مدل جدید برای ${effectiveBrand}...`
                        : 'ابتدا یک برند انتخاب کنید'
                  }
                  className="input-field font-code h-[36px] flex-1 rounded-lg px-3 text-left text-xs disabled:opacity-60"
                  required
                />
                <button
                  type="submit"
                  disabled={saving || (!activeEquipTab.isCaseTab && !effectiveBrand)}
                  className="btn-primary inline-flex h-[36px] items-center gap-1 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  افزودن مدل
                </button>
              </form>

              {equipModels.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
                  {activeEquipTab.isCaseTab
                    ? 'مدل کیسی ثبت نشده است.'
                    : effectiveBrand
                      ? `مدلی برای برند ${effectiveBrand} ثبت نشده است (در صورت نبود مدل، فقط نام برند استفاده می‌شود).`
                      : 'یک برند را از ستون سمت راست انتخاب کنید.'}
                </div>
              ) : (
                <div className="grid max-h-[380px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                  {equipModels.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50"
                    >
                      <span className="font-code truncate font-medium text-slate-800 dark:text-slate-100" dir="ltr">
                        {m.optionValue}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(m, true)}
                          title="ویرایش"
                          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteOptTarget(m)}
                          title="حذف"
                          className="rounded-md p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Consumables / Hardware & Racks / Operations — Clean Pill Strip + Direct Grid */
        <div className="space-y-4">
          <div className="surface-panel flex flex-wrap items-center gap-1.5 rounded-xl p-3">
            {currentSimpleGroupTabs.map((item) => {
              const count = configOptions.filter(
                (o) =>
                  o.category === item.category &&
                  o.itemGroup.trim().toLowerCase() === item.itemGroup.toLowerCase()
              ).length;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCurrentSimpleKey(item.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    currentSimpleKey === item.key
                      ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {item.label} ({toPersianDigits(count)})
                </button>
              );
            })}
          </div>

          <div className="surface-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold">{activeSimpleList.label}</h3>
              <form onSubmit={handleAddSimpleOption} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  dir={activeSimpleList.ltr ? 'ltr' : 'rtl'}
                  value={newSimpleValue}
                  onChange={(e) => setNewSimpleValue(e.target.value)}
                  placeholder={activeSimpleList.placeholder}
                  className={`input-field h-[36px] w-60 rounded-lg px-3 text-xs ${
                    activeSimpleList.ltr ? 'font-code text-left' : 'text-right'
                  }`}
                  required
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary inline-flex h-[36px] items-center gap-1 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  افزودن
                </button>
              </form>
            </div>

            {simpleItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
                موردی در این بخش ثبت نشده است.
              </div>
            ) : (
              <div className="grid max-h-[420px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                {simpleItems.map((opt) => (
                  <div
                    key={opt.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <span
                      className={`truncate font-medium text-slate-800 dark:text-slate-100 ${
                        activeSimpleList.ltr ? 'font-code text-left' : 'text-right'
                      }`}
                      dir={activeSimpleList.ltr ? 'ltr' : 'rtl'}
                    >
                      {opt.optionValue}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(opt, Boolean(activeSimpleList.ltr))}
                        title="ویرایش"
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteOptTarget(opt)}
                        title="حذف"
                        className="rounded-md p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <DesktopModal
        open={Boolean(editOptTarget)}
        title="ویرایش گزینه"
        onClose={() => setEditOptTarget(null)}
        maxWidthClass="max-w-md"
        onSubmit={handleUpdateOption}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditOptTarget(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving || !editOptValue.trim()}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره'}
            </button>
          </>
        }
      >
        <div>
          <label className="mb-1.5 block text-xs font-medium">
            مقدار گزینه <span className="text-red-600">*</span>
          </label>
          <input
            type="text"
            dir={editOptLtr ? 'ltr' : 'rtl'}
            value={editOptValue}
            onChange={(e) => setEditOptValue(e.target.value)}
            className={`input-field h-[38px] w-full rounded-lg px-3.5 text-sm ${
              editOptLtr ? 'font-code text-left' : 'text-right'
            }`}
            required
          />
        </div>
      </DesktopModal>

      <ConfirmDialog
        open={Boolean(deleteOptTarget)}
        title="حذف گزینه"
        message={deleteOptTarget ? `آیا از حذف «${deleteOptTarget.optionValue}» مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDeleteOption}
        onCancel={() => setDeleteOptTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(resetConfirmCat)}
        title="بازنشانی به پیش‌فرض استاندارد"
        message="آیا از بازنشانی تعاریف پایه به مقادیر استاندارد پیش‌فرض مطمئن هستید؟"
        confirmLabel="تأیید بازنشانی"
        danger={false}
        loading={saving}
        onConfirm={handleResetOptions}
        onCancel={() => setResetConfirmCat(null)}
      />
    </div>
  );
}
