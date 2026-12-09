import React, { useMemo, useState } from 'react';
import {
  Cpu,
  HardDrive,
  Hash,
  Layers,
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
import {
  getSubTypesForCategory,
  PROTECTED_CONSUMABLE_CATEGORIES,
  resolveBrandItemGroup,
  resolveModelItemGroup,
} from '../constants/branchPresets';
import { ASSET_CATEGORIES, type ConfigOption } from '../types/taminnet';
import { toPersianDigits } from '../utils/jalali';

interface PresetsViewProps {
  configOptions: ConfigOption[];
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type MainSection = 'equipment' | 'categories' | 'consumables' | 'hardware' | 'operations' | 'units';

interface EquipmentPresetTab {
  key: string;
  label: string;
  assetCategory: string;
  subType?: string;
  brandGroup: string;
  isCaseTab?: boolean;
  hasSubTypePicker?: boolean;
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
    key: 'laptop',
    label: 'لپ‌تاپ',
    assetCategory: 'کامپیوتر',
    subType: 'لپ‌تاپ',
    brandGroup: resolveBrandItemGroup('کامپیوتر', 'لپ‌تاپ'),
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
    hasSubTypePicker: true,
  },
  {
    key: 'fax',
    label: 'فکس',
    assetCategory: 'فکس',
    brandGroup: 'فکس',
  },
  {
    key: 'phone',
    label: 'تلفن',
    assetCategory: 'تلفن',
    brandGroup: 'تلفن',
    hasSubTypePicker: true,
  },
  {
    key: 'mobile_tablet',
    label: 'موبایل و تبلت',
    assetCategory: 'موبایل و تبلت',
    brandGroup: 'موبایل و تبلت',
    hasSubTypePicker: true,
  },
  {
    key: 'external_storage',
    label: 'ذخیره‌ساز',
    assetCategory: 'ذخیره‌ساز',
    brandGroup: 'ذخیره‌ساز',
    hasSubTypePicker: true,
  },
  {
    key: 'av_surveillance',
    label: 'نظارتی',
    assetCategory: 'نظارتی',
    brandGroup: 'نظارتی',
    hasSubTypePicker: true,
  },
  {
    key: 'network',
    label: 'تجهیزات شبکه',
    assetCategory: 'تجهیزات شبکه',
    brandGroup: 'تجهیزات شبکه',
    hasSubTypePicker: true,
  },
  {
    key: 'ups',
    label: 'یو‌پی‌اس',
    assetCategory: 'یو‌پی‌اس',
    brandGroup: 'یو‌پی‌اس',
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

const UNITS_LISTS: SimpleListPreset[] = [
  {
    key: 'consumable_unit',
    label: 'واحدهای شمارش',
    category: 'CONSUMABLE_UNIT',
    itemGroup: 'ALL',
    placeholder: 'مثلاً عدد، بسته، حلقه، متر',
  },
];

const HARDWARE_LISTS: SimpleListPreset[] = [
  { key: 'cpu', label: 'پردازنده', category: 'HARDWARE', itemGroup: 'CPU_TYPE', ltr: true, placeholder: 'Intel Core i3-12100' },
  { key: 'cpu_gen', label: 'نسل پردازنده', category: 'HARDWARE', itemGroup: 'CPU_SERIES', ltr: true, placeholder: 'Gen 12' },
  { key: 'ram', label: 'حافظه رم', category: 'HARDWARE', itemGroup: 'RAM_SIZE', ltr: true, placeholder: '8 GB' },
  { key: 'storage', label: 'حافظه ذخیره‌سازی', category: 'HARDWARE', itemGroup: 'STORAGE', ltr: true, placeholder: '256GB SSD' },
  { key: 'mb', label: 'مادربورد', category: 'HARDWARE', itemGroup: 'MOTHERBOARD', ltr: true, placeholder: 'ASUS PRIME H610T2-CSM D4' },
  { key: 'screen', label: 'سایز نمایشگر', category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', ltr: true, placeholder: '22"' },
  { key: 'tv_size', label: 'سایز تلویزیون', category: 'HARDWARE', itemGroup: 'TV_SIZE', ltr: true, placeholder: '43"' },
  { key: 'ext_cap', label: 'ظرفیت ذخیره‌ساز', category: 'HARDWARE', itemGroup: 'EXTERNAL_CAPACITY', ltr: true, placeholder: '2 TB' },
  { key: 'ups', label: 'توان یو‌پی‌اس', category: 'HARDWARE', itemGroup: 'UPS_RATING', ltr: true, placeholder: '2000VA' },
  { key: 'rack', label: 'رک‌های شبکه', category: 'RACK', itemGroup: 'ALL', placeholder: 'مثلاً رک شعبه اصلی' },
];

const OPERATIONS_LISTS: SimpleListPreset[] = [
  { key: 'repair_type', label: 'انواع تعمیرات', category: 'REPAIR_TYPE', itemGroup: 'ALL', placeholder: 'مثلاً سخت‌افزاری' },
  { key: 'repair_vendor', label: 'مراکز تعمیرات', category: 'REPAIR_VENDOR', itemGroup: 'ALL', placeholder: 'مثلاً شرکت پیمانکار' },
  { key: 'transfer_reason', label: 'علل انتقال اموال', category: 'TRANSFER_REASON', itemGroup: 'ALL', placeholder: 'مثلاً تخصیص به همکار' },
];

export function PresetsView({ configOptions, onRefreshAll, onToast }: PresetsViewProps) {
  const [section, setSection] = useState<MainSection>('categories');

  // Equipment Master-Detail state
  const [equipKey, setEquipKey] = useState<string>('printer');
  const [selectedSubTypeByTab, setSelectedSubTypeByTab] = useState<Record<string, string>>({
    network: 'سوئیچ',
    scanner: 'فیدردار پرسرعت',
    phone: 'VoIP',
    mobile_tablet: 'تبلت',
    external_storage: 'هارد اکسترنال',
    av_surveillance: 'دوربین مداربسته',
  });
  const [selectedBrandName, setSelectedBrandName] = useState<string>('');
  const [newBrandValue, setNewBrandValue] = useState('');
  const [newModelValue, setNewModelValue] = useState('');

  // Custom categories & subtypes tab state
  const [selectedCatName, setSelectedCatName] = useState<string>('کامپیوتر');
  const [newCategoryValue, setNewCategoryValue] = useState('');
  const [newSubTypeValue, setNewSubTypeValue] = useState('');

  // Consumables Master-Detail state (Right: consumable types, Left: models/brands)
  const [selectedConsumableCat, setSelectedConsumableCat] = useState<string>('کارتریج');
  const [newConsumableCatValue, setNewConsumableCatValue] = useState('');
  const [newConsumableChildValue, setNewConsumableChildValue] = useState('');

  // Simple list tabs state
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

  const customCategoryOptions = useMemo(
    () => configOptions.filter((o) => o.category === 'ASSET_CATEGORY'),
    [configOptions]
  );

  const allEquipmentTabs = useMemo<EquipmentPresetTab[]>(() => {
    const dynamicTabs: EquipmentPresetTab[] = customCategoryOptions.map((c) => ({
      key: `custom_cat_${c.id}`,
      label: c.optionValue,
      assetCategory: c.optionValue,
      brandGroup: c.optionValue,
    }));
    return [...EQUIPMENT_TABS, ...dynamicTabs];
  }, [customCategoryOptions]);

  const activeEquipTab = allEquipmentTabs.find((t) => t.key === equipKey) || allEquipmentTabs[0];
  const tabSubTypes = useMemo(() => {
    if (!activeEquipTab.hasSubTypePicker) return [];
    const defaults = Array.from(getSubTypesForCategory(activeEquipTab.assetCategory));
    const customs = configOptions
      .filter(
        (o) =>
          o.category === 'ASSET_SUBTYPE' &&
          o.itemGroup.trim().toLowerCase() === activeEquipTab.assetCategory.toLowerCase()
      )
      .map((o) => o.optionValue);
    return Array.from(new Set([...defaults, ...customs]));
  }, [activeEquipTab, configOptions]);

  const currentTabSubType = activeEquipTab.hasSubTypePicker
    ? selectedSubTypeByTab[activeEquipTab.key] && tabSubTypes.includes(selectedSubTypeByTab[activeEquipTab.key])
      ? selectedSubTypeByTab[activeEquipTab.key]
      : tabSubTypes[0] || ''
    : activeEquipTab.subType;

  const effectiveSubType = currentTabSubType;
  const effectiveBrandGroup = activeEquipTab.hasSubTypePicker
    ? resolveBrandItemGroup(activeEquipTab.assetCategory, effectiveSubType)
    : activeEquipTab.brandGroup;
  const effectiveEquipLabel = activeEquipTab.hasSubTypePicker && effectiveSubType ? effectiveSubType : activeEquipTab.label;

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

  const protectedConsumableSet = useMemo(() => new Set<string>(PROTECTED_CONSUMABLE_CATEGORIES), []);

  const consumableCategoryItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const dbRows = configOptions.filter((o) => o.category === 'CONSUMABLE_CAT');
    const byName = new Map<string, ConfigOption>();
    for (const row of dbRows) {
      byName.set(row.optionValue.trim(), row);
    }
    const ordered: Array<{ name: string; option: ConfigOption | null; isProtected: boolean }> = [];
    for (const coreName of PROTECTED_CONSUMABLE_CATEGORIES) {
      ordered.push({
        name: coreName,
        option: byName.get(coreName) || null,
        isProtected: true,
      });
    }
    for (const row of dbRows) {
      const name = row.optionValue.trim();
      if (!protectedConsumableSet.has(name)) {
        ordered.push({ name, option: row, isProtected: false });
      }
    }
    if (!q) return ordered;
    return ordered.filter((item) => item.name.toLowerCase().includes(q));
  }, [configOptions, protectedConsumableSet, search]);

  const effectiveConsumableCat = useMemo(() => {
    if (consumableCategoryItems.some((c) => c.name === selectedConsumableCat)) {
      return selectedConsumableCat;
    }
    return consumableCategoryItems[0]?.name || 'کارتریج';
  }, [consumableCategoryItems, selectedConsumableCat]);

  const isSelectedConsumableCartridge = effectiveConsumableCat === 'کارتریج';
  const selectedConsumableChildCategory = isSelectedConsumableCartridge ? 'MODEL' : 'BRAND';

  const selectedConsumableChildren = useMemo(() => {
    const q = search.trim().toLowerCase();
    return configOptions.filter((o) => {
      if (o.category !== selectedConsumableChildCategory) return false;
      if (o.itemGroup.trim().toLowerCase() !== effectiveConsumableCat.toLowerCase()) return false;
      if (!q) return true;
      return o.optionValue.toLowerCase().includes(q);
    });
  }, [configOptions, selectedConsumableChildCategory, effectiveConsumableCat, search]);

  const activeSimpleList = useMemo(() => {
    if (section === 'hardware') {
      return HARDWARE_LISTS.find((l) => l.key === hardwareKey) || HARDWARE_LISTS[0];
    }
    if (section === 'units') {
      return UNITS_LISTS[0];
    }
    return OPERATIONS_LISTS.find((l) => l.key === operationKey) || OPERATIONS_LISTS[0];
  }, [section, hardwareKey, operationKey]);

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

  const handleAddConsumableCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newConsumableCatValue.trim();
    if (!val) return;
    if (protectedConsumableSet.has(val)) {
      onToast(`دسته «${val}» جزو دسته‌های پیش‌فرض سامانه است.`, 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createConfigOption({
        category: 'CONSUMABLE_CAT',
        itemGroup: 'ALL',
        optionValue: val,
      });
      setNewConsumableCatValue('');
      setSelectedConsumableCat(val);
      onToast(`نوع کالای مصرفی «${val}» اضافه شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن نوع کالای مصرفی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddConsumableChild = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newConsumableChildValue.trim();
    if (!val || !effectiveConsumableCat) return;
    setSaving(true);
    try {
      await api.createConfigOption({
        category: selectedConsumableChildCategory,
        itemGroup: effectiveConsumableCat,
        optionValue: val,
      });
      setNewConsumableChildValue('');
      onToast(
        isSelectedConsumableCartridge
          ? `مدل کارتریج «${val}» اضافه شد.`
          : `«${val}» به فهرست برندهای ${effectiveConsumableCat} اضافه شد.`
      );
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن گزینه', 'error');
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

  const handleAddCustomCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newCategoryValue.trim();
    if (!val) return;
    if ((ASSET_CATEGORIES as readonly string[]).some((c) => c.toLowerCase() === val.toLowerCase())) {
      onToast('این دسته‌بندی جزو دسته‌های استاندارد سامانه است.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createConfigOption({ category: 'ASSET_CATEGORY', itemGroup: 'ALL', optionValue: val });
      setNewCategoryValue('');
      setSelectedCatName(val);
      onToast(`دسته‌بندی «${val}» به فهرست تجهیزات اضافه شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن دسته‌بندی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomSubType = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newSubTypeValue.trim();
    if (!val || !selectedCatName) return;
    setSaving(true);
    try {
      await api.createConfigOption({ category: 'ASSET_SUBTYPE', itemGroup: selectedCatName, optionValue: val });
      setNewSubTypeValue('');
      onToast(`زیرگروه «${val}» برای «${selectedCatName}» اضافه شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن زیرگروه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const mainTabs: Array<{ key: MainSection; label: string; icon: React.ReactNode }> = [
    { key: 'categories', label: 'دسته‌بندی و زیرگروه', icon: <Layers className="h-3.5 w-3.5" /> },
    { key: 'consumables', label: 'کالاهای مصرفی سریال‌دار', icon: <Package className="h-3.5 w-3.5" /> },
    { key: 'equipment', label: 'برند و مدل تجهیزات', icon: <HardDrive className="h-3.5 w-3.5" /> },
    { key: 'hardware', label: 'سخت‌افزار و رک‌ها', icon: <Cpu className="h-3.5 w-3.5" /> },
    { key: 'operations', label: 'تعمیرات و انتقال', icon: <Wrench className="h-3.5 w-3.5" /> },
    { key: 'units', label: 'واحدهای شمارش', icon: <Hash className="h-3.5 w-3.5" /> },
  ];

  const currentSimpleGroupTabs =
    section === 'hardware' ? HARDWARE_LISTS : section === 'units' ? UNITS_LISTS : OPERATIONS_LISTS;
  const currentSimpleKey =
    section === 'hardware' ? hardwareKey : section === 'units' ? UNITS_LISTS[0].key : operationKey;
  const setCurrentSimpleKey =
    section === 'hardware' ? setHardwareKey : section === 'units' ? () => {} : setOperationKey;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4" data-tour="presets-header">
        <div>
          <h2 className="text-[1.43rem] font-bold">تعاریف پایه</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            مدیریت دسته‌بندی‌ها، کالاهای مصرفی سریال‌دار، برندها، مدل‌ها و گزینه‌های پیش‌فرض فرم‌ها
          </p>
        </div>

        <button
          type="button"
          onClick={() => setResetConfirmCat('ALL')}
          data-tour="presets-reset"
          className="btn-secondary inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold text-amber-700 hover:border-amber-300 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          بازنشانی به پیش‌فرض استاندارد
        </button>
      </div>

      {/* 5 Ordered Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="filter-segment flex flex-wrap items-center gap-1 rounded-xl p-1" data-tour="presets-tabs">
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
            {allEquipmentTabs.map((et) => (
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

          {/* SubType Selector for multi-subtype equipment categories */}
          {activeEquipTab.hasSubTypePicker && tabSubTypes.length > 0 && (
            <div className="surface-subtle flex flex-wrap items-center gap-1.5 rounded-xl px-3 py-2.5">
              <span className="ml-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                زیرگروه {activeEquipTab.label}:
              </span>
              {tabSubTypes.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setSelectedSubTypeByTab((prev) => ({ ...prev, [activeEquipTab.key]: st }));
                    setSelectedBrandName('');
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    effectiveSubType === st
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
                    ? 'برند و مدل‌های کیس (برند کیس)'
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
                      ? 'Green Ava Plus'
                      : effectiveBrand
                        ? `${effectiveBrand} Model...`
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
      ) : section === 'categories' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Categories Panel */}
          <div className="surface-panel rounded-xl p-4 lg:col-span-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">دسته‌بندی‌های تجهیزات</h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {toPersianDigits(ASSET_CATEGORIES.length + customCategoryOptions.length)} دسته
              </span>
            </div>

            <form onSubmit={handleAddCustomCategory} className="flex gap-2">
              <input
                type="text"
                value={newCategoryValue}
                onChange={(e) => setNewCategoryValue(e.target.value)}
                placeholder="افزودن دسته جدید (مثلاً دستگاه حضور و غیاب)..."
                className="input-field h-[36px] flex-1 rounded-lg px-3 text-xs"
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

            <div className="space-y-1.5 max-h-[420px] overflow-y-auto pl-1">
              {(ASSET_CATEGORIES as readonly string[])
                .filter((c) => !search.trim() || c.toLowerCase().includes(search.trim().toLowerCase()))
                .map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCatName(cat)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-right text-xs transition-colors ${
                      selectedCatName === cat
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-bold text-[var(--tamin-primary)]'
                        : 'border-slate-200/80 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span>{cat}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      استاندارد
                    </span>
                  </button>
                ))}

              {customCategoryOptions
                .filter((c) => !search.trim() || c.optionValue.toLowerCase().includes(search.trim().toLowerCase()))
                .map((opt) => (
                  <div
                    key={opt.id}
                    onClick={() => setSelectedCatName(opt.optionValue)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                      selectedCatName === opt.optionValue
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-bold text-[var(--tamin-primary)]'
                        : 'border-slate-200/80 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span>{opt.optionValue}</span>
                      <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-950/40 dark:text-teal-300">
                        سفارشی
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditModal(opt, false)}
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
          </div>

          {/* SubTypes Panel for Selected Category */}
          <div className="surface-panel rounded-xl p-4 lg:col-span-7 space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">زیرگروه‌های دسته «{selectedCatName}»</h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {toPersianDigits(
                  getSubTypesForCategory(selectedCatName).length +
                    configOptions.filter(
                      (o) =>
                        o.category === 'ASSET_SUBTYPE' &&
                        o.itemGroup.trim().toLowerCase() === selectedCatName.toLowerCase()
                    ).length
                )}{' '}
                زیرگروه
              </span>
            </div>

            <form onSubmit={handleAddCustomSubType} className="flex gap-2">
              <input
                type="text"
                value={newSubTypeValue}
                onChange={(e) => setNewSubTypeValue(e.target.value)}
                placeholder={`افزودن زیرگروه جدید برای ${selectedCatName}...`}
                className="input-field h-[36px] flex-1 rounded-lg px-3 text-xs"
                required
              />
              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex h-[36px] items-center gap-1 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                افزودن زیرگروه
              </button>
            </form>

            {(() => {
              const builtInSubs = Array.from(getSubTypesForCategory(selectedCatName));
              const customSubs = configOptions.filter(
                (o) =>
                  o.category === 'ASSET_SUBTYPE' &&
                  o.itemGroup.trim().toLowerCase() === selectedCatName.toLowerCase()
              );
              if (builtInSubs.length === 0 && customSubs.length === 0) {
                return (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    برای دسته «{selectedCatName}» هنوز زیرگروهی تعریف نشده است. می‌توانید در کادر بالا زیرگروه اضافه کنید.
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {builtInSubs.map((st) => (
                    <div
                      key={st}
                      className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <span className="font-medium">{st}</span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        استاندارد
                      </span>
                    </div>
                  ))}
                  {customSubs.map((opt) => (
                    <div
                      key={opt.id}
                      className="flex items-center justify-between rounded-lg border border-teal-200/80 bg-teal-50/40 px-3 py-2 text-xs dark:border-teal-900/60 dark:bg-teal-950/20"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{opt.optionValue}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(opt, false)}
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
              );
            })()}
          </div>
        </div>
      ) : section === 'consumables' ? (
        /* Consumables 2-Column Master-Detail: Types (Right) -> Models/Brands (Left) */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Right Column: Consumable Categories (کارتریج, ماوس, کیبورد locked as standard) */}
          <div className="surface-panel rounded-xl p-4 lg:col-span-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">انواع کالاهای مصرفی</h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {toPersianDigits(consumableCategoryItems.length)} دسته
              </span>
            </div>

            <form onSubmit={handleAddConsumableCategory} className="flex gap-2">
              <input
                type="text"
                value={newConsumableCatValue}
                onChange={(e) => setNewConsumableCatValue(e.target.value)}
                placeholder="افزودن دسته جدید (مثلاً کابل شبکه یا هدست)..."
                className="input-field h-[36px] flex-1 rounded-lg px-3 text-xs"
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

            <div className="max-h-[400px] space-y-1.5 overflow-y-auto">
              {consumableCategoryItems.map((catItem) => {
                const selected = catItem.name === effectiveConsumableCat;
                const isCart = catItem.name === 'کارتریج';
                const childCat = isCart ? 'MODEL' : 'BRAND';
                const childCount = configOptions.filter(
                  (o) => o.category === childCat && o.itemGroup.trim().toLowerCase() === catItem.name.toLowerCase()
                ).length;

                return (
                  <div
                    key={catItem.name}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                      selected
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                        : 'border-slate-200/80 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedConsumableCat(catItem.name)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right"
                    >
                      <span
                        className={`truncate text-xs font-semibold ${
                          selected ? 'text-[var(--tamin-primary)]' : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {catItem.name}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {toPersianDigits(childCount)} {isCart ? 'مدل' : 'برند'}
                      </span>
                    </button>

                    {catItem.isProtected ? (
                      <span className="shrink-0 rounded bg-slate-200/75 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        استاندارد
                      </span>
                    ) : (
                      catItem.option && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(catItem.option!, false)}
                            title="ویرایش نام دسته"
                            className="rounded-md p-1 text-slate-500 hover:bg-white dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteOptTarget(catItem.option!)}
                            title="حذف دسته"
                            className="rounded-md p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Left Column: Models / Brands for the Selected Consumable Category */}
          <div className="surface-panel rounded-xl p-4 lg:col-span-7 space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">
                {isSelectedConsumableCartridge ? 'مدل‌های کارتریج' : `برندهای ${effectiveConsumableCat}`}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {toPersianDigits(selectedConsumableChildren.length)} {isSelectedConsumableCartridge ? 'مدل' : 'برند'}
              </span>
            </div>

            <form onSubmit={handleAddConsumableChild} className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={newConsumableChildValue}
                onChange={(e) => setNewConsumableChildValue(e.target.value)}
                placeholder={
                  isSelectedConsumableCartridge
                    ? 'HP 05A (CE505A)'
                    : effectiveConsumableCat === 'ماوس'
                      ? 'Logitech'
                      : effectiveConsumableCat === 'کیبورد'
                        ? 'Farassoo'
                        : 'Brand / Model...'
                }
                className="input-field font-code h-[36px] flex-1 rounded-lg px-3 text-left text-xs"
                required
              />
              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex h-[36px] items-center gap-1 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                {isSelectedConsumableCartridge ? 'افزودن مدل' : 'افزودن برند'}
              </button>
            </form>

            {selectedConsumableChildren.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
                {isSelectedConsumableCartridge
                  ? 'هنوز مدلی برای کارتریج ثبت نشده است.'
                  : `هنوز برندی برای «${effectiveConsumableCat}» ثبت نشده است.`}
              </div>
            ) : (
              <div className="grid max-h-[400px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                {selectedConsumableChildren.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <span className="font-code truncate font-medium text-slate-800 dark:text-slate-100" dir="ltr">
                      {item.optionValue}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(item, true)}
                        title="ویرایش"
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteOptTarget(item)}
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
      ) : (
        /* Hardware & Racks / Operations / Units — Clean Pill Strip + Direct Grid */
        <div className="space-y-4">
          {currentSimpleGroupTabs.length > 1 && (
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
          )}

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
