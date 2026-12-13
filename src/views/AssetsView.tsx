import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Cpu,
  Eye,
  FileSpreadsheet,
  History,
  Network,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  UserSearch,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { AssetIcon } from '../components/AssetIcon';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
import { FilterSelect } from '../components/FilterSelect';
import { RowActionMenu } from '../components/RowActionMenu';
import {
  BRANDS_BY_CATEGORY,
  BRANDS_BY_SUBTYPE,
  getSubTypesForCategory,
  HARDWARE_PRESETS,
  MODELS_BY_GROUP,
  resolveBrandItemGroup,
  resolveModelItemGroup,
} from '../constants/branchPresets';
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  type Asset,
  type AssetTransfer,
  type AssetTransferPayload,
  type Branch,
  type ConfigOption,
  type Employee,
  type LocationItem,
  type MaintenanceLog,
  type MaintenanceTicket,
  type NetworkNode,
  type TransferNodeAction,
} from '../types/taminnet';
import {
  buildAssetDisplayTitle,
  buildAssetShortModelTitle,
  buildAssetSpecSummary,
  composeDhcpIp,
  composeIpAddress,
  defaultIpModeForAsset,
  extractDhcpOptionalIp,
  extractLastOctet,
  formatBranchTitle,
  formatIpDisplay,
  isDhcpIp,
  isNetworkDefaultCategory,
  isolateLtr,
  isUnlabeledAsset,
  isVoipPhoneCategory,
  normalizeAssetCode,
  normalizeBranchCode,
  normalizeHostName,
  normalizeLastOctet,
  normalizeSubnetPrefix,
  resolveBranchItOfficer,
  supportsDualIp,
  supportsHostName,
  supportsVoipPassThrough,
} from '../utils/format';
import { formatJalali, toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface AssetsViewProps {
  branch: Branch;
  assets: Asset[];
  employees: Employee[];
  locations: LocationItem[];
  nodes: NetworkNode[];
  tickets: MaintenanceTicket[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
  initialSearch?: { query: string; token: number } | null;
}

const emptyAssetForm = (branchCode: string): Partial<Asset> => ({
  assetCode: branchCode ? `${branchCode}/` : '',
  category: 'کامپیوتر',
  computerType: 'کیس',
  brand: '',
  model: '',
  screenSize: '',
  cpuType: '',
  cpuSeries: '',
  ramSize: '',
  storageDetails: '',
  motherboard: '',
  caseName: '',
  powerRating: '',
  serialNumber: '',
  networkNode: '',
  hostName: '',
  ipAddress: '',
  secondaryIpAddress: '',
  macAddress: '',
  voipExtension: '',
  isNetworkEnabled: 0,
  hasAssetTag: true,
  status: 'موجود در انبار',
  currentEmployeeId: null,
  currentEmployeeName: '',
  currentLocationName: '',
  notes: '',
});

function mergeUniqueCaseInsensitive(...lists: Array<readonly string[]>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const clean = raw.trim();
      if (!clean || clean === 'Other') continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
  }
  return out;
}

export function AssetsView({
  branch,
  assets,
  employees,
  locations,
  nodes,
  tickets,
  configOptions,
  onRefresh,
  onToast,
  initialSearch,
}: AssetsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<'ALL' | 'TAGGED' | 'UNTAGGED'>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'code' | 'category' | 'location' | 'status'>('newest');

  // Dynamic context-aware technical filters (shown only when a specific category is selected)
  const [subTypeFilter, setSubTypeFilter] = useState<string>('ALL');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [cpuFilter, setCpuFilter] = useState<string>('ALL');
  const [ramFilter, setRamFilter] = useState<string>('ALL');
  const [storageFilter, setStorageFilter] = useState<string>('ALL');
  const [screenSizeFilter, setScreenSizeFilter] = useState<string>('ALL');
  const [powerRatingFilter, setPowerRatingFilter] = useState<string>('ALL');

  const clearTechFilters = () => {
    setSubTypeFilter('ALL');
    setBrandFilter('ALL');
    setCpuFilter('ALL');
    setRamFilter('ALL');
    setStorageFilter('ALL');
    setScreenSizeFilter('ALL');
    setPowerRatingFilter('ALL');
  };

  const handleSelectCategoryFilter = (cat: string) => {
    if (cat !== categoryFilter) {
      setCategoryFilter(cat);
      clearTechFilters();
    }
  };

  const hasTechFilters = Boolean(
    subTypeFilter !== 'ALL' ||
      brandFilter !== 'ALL' ||
      cpuFilter !== 'ALL' ||
      ramFilter !== 'ALL' ||
      storageFilter !== 'ALL' ||
      screenSizeFilter !== 'ALL' ||
      powerRatingFilter !== 'ALL'
  );

  const hasActiveFilters = Boolean(
    search.trim() ||
      categoryFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      tagFilter !== 'ALL' ||
      locationFilter !== 'ALL' ||
      hasTechFilters
  );

  const clearAllFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setTagFilter('ALL');
    setLocationFilter('ALL');
    clearTechFilters();
  };

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<Partial<Asset>>(() => emptyAssetForm(branch.branchCode));
  const [ipMode, setIpMode] = useState<'DHCP' | 'STATIC'>('STATIC');
  const [lastOctet, setLastOctet] = useState('');
  const [fullIpMode, setFullIpMode] = useState(false);
  const [secondaryLastOctet, setSecondaryLastOctet] = useState('');
  const [fullSecondaryIpMode, setFullSecondaryIpMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formStep, setFormStep] = useState<1 | 2 | 3 | 4>(1);
  const tagSuffixInputRef = useRef<HTMLInputElement | null>(null);

  const [empPickerTarget, setEmpPickerTarget] = useState<'form' | 'transfer' | null>(null);

  const [transferAsset, setTransferAsset] = useState<Asset | null>(null);
  const [transferForm, setTransferForm] = useState({
    toEmployeeId: null as number | null,
    toEmployeeName: '',
    toLocation: '',
    transferReason: 'تخصیص به همکار',
    documentNumber: '',
    status: 'فعال - تحویل',
    nodeAction: 'KEEP' as TransferNodeAction,
    newNetworkNode: '',
    ipMode: 'STATIC' as 'DHCP' | 'STATIC',
    ipAddress: '',
    secondaryIpAddress: '',
    hostName: '',
    voipExtension: '',
    clearNetworkOnStorage: true,
  });

  const [historyAsset, setHistoryAsset] = useState<Asset | null>(null);
  const [assetTransfers, setAssetTransfers] = useState<AssetTransfer[]>([]);
  const [assetMaintLogs, setAssetMaintLogs] = useState<MaintenanceLog[]>([]);
  const defaultItOfficer = useMemo(
    () => resolveBranchItOfficer(branch.itOfficerName, employees),
    [branch.itOfficerName, employees]
  );

  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [quickLogForm, setQuickLogForm] = useState({
    actionTitle: '',
    technicianName: resolveBranchItOfficer(branch.itOfficerName, employees),
    notes: '',
  });
  const [viewingAsset, setViewingAsset] = useState<Asset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);

  const employeeById = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const resolveAssetVoipExt = (asset: Pick<Asset, 'currentEmployeeId' | 'voipExtension'>) => {
    const empExt = asset.currentEmployeeId ? employeeById.get(asset.currentEmployeeId)?.extensionNumber?.trim() : '';
    return empExt || (asset.voipExtension || '').trim();
  };

  const subnetPrefix = normalizeSubnetPrefix(branch.subnetPrefix || '172.31.');
  const secondarySubnetPrefix = normalizeSubnetPrefix(branch.secondarySubnetPrefix || '');

  const getOptions = (category: string, itemGroup: string): string[] =>
    configOptions
      .filter((o) => o.category === category && o.itemGroup.toLowerCase() === itemGroup.toLowerCase())
      .map((o) => o.optionValue);

  const persistCustomOption = async (category: string, itemGroup: string, value: string, label: string) => {
    const clean = value.trim();
    if (!clean) return;
    try {
      await api.createConfigOption({ category, itemGroup: itemGroup.trim() || 'ALL', optionValue: clean });
      onToast(`مقدار «${clean}» در فهرست ${label} ذخیره شد.`);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('قبلاً')) {
        onToast(msg || 'خطا در ذخیره گزینه جدید', 'error');
      }
    }
  };

  const { taggedCount, untaggedCount } = useMemo(() => {
    let tagged = 0;
    let untagged = 0;
    for (const a of assets) {
      if (isUnlabeledAsset(a)) untagged++;
      else tagged++;
    }
    return { taggedCount: tagged, untaggedCount: untagged };
  }, [assets]);

  const techFilterOptions = useMemo(() => {
    const distinctSorted = (values: Array<string | undefined | null>) => {
      const seen = new Map<string, string>();
      for (const raw of values) {
        const clean = (raw || '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) seen.set(key, clean);
      }
      return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'fa', { numeric: true }));
    };

    if (categoryFilter === 'ALL') {
      return {
        subTypes: [] as string[],
        brands: [] as string[],
        cpus: [] as string[],
        rams: [] as string[],
        storages: [] as string[],
        screenSizes: [] as string[],
        powerRatings: [] as string[],
      };
    }

    const catAssets = assets.filter((a) => a.category === categoryFilter);
    return {
      subTypes: distinctSorted(catAssets.map((a) => a.computerType)),
      brands: distinctSorted(catAssets.map((a) => a.brand)),
      cpus: distinctSorted(catAssets.map((a) => a.cpuType)),
      rams: distinctSorted(catAssets.map((a) => a.ramSize)),
      storages: distinctSorted(catAssets.map((a) => a.storageDetails)),
      screenSizes: distinctSorted(catAssets.map((a) => a.screenSize)),
      powerRatings: distinctSorted(catAssets.map((a) => a.powerRating)),
    };
  }, [assets, categoryFilter]);

  const activeCategoryTechFields = useMemo(() => {
    if (categoryFilter === 'ALL') return [];
    const fields: Array<{
      key: string;
      label: string;
      value: string;
      onChange: (val: string) => void;
      options: string[];
    }> = [];

    const addIfPresent = (
      key: string,
      label: string,
      value: string,
      onChange: (val: string) => void,
      options: string[]
    ) => {
      if (options.length > 0 || value !== 'ALL') {
        fields.push({ key, label, value, onChange, options });
      }
    };

    if (categoryFilter === 'کامپیوتر') {
      addIfPresent('subType', 'همه انواع سیستم', subTypeFilter, setSubTypeFilter, techFilterOptions.subTypes);
      addIfPresent('cpu', 'همه پردازنده‌ها', cpuFilter, setCpuFilter, techFilterOptions.cpus);
      addIfPresent('ram', 'همه رم‌ها', ramFilter, setRamFilter, techFilterOptions.rams);
      addIfPresent('storage', 'همه حافظه‌ها', storageFilter, setStorageFilter, techFilterOptions.storages);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    } else if (categoryFilter === 'مانیتور') {
      addIfPresent('screenSize', 'همه سایزهای نمایشگر', screenSizeFilter, setScreenSizeFilter, techFilterOptions.screenSizes);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    } else if (categoryFilter === 'یو‌پی‌اس' || categoryFilter === 'UPS') {
      addIfPresent('powerRating', 'همه توان‌ها', powerRatingFilter, setPowerRatingFilter, techFilterOptions.powerRatings);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    } else if (categoryFilter === 'موبایل و تبلت' || categoryFilter === 'تبلت و لپ‌تاپ') {
      addIfPresent('subType', 'همه انواع', subTypeFilter, setSubTypeFilter, techFilterOptions.subTypes);
      addIfPresent('cpu', 'همه پردازنده‌ها', cpuFilter, setCpuFilter, techFilterOptions.cpus);
      addIfPresent('ram', 'همه رم‌ها', ramFilter, setRamFilter, techFilterOptions.rams);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    } else if (categoryFilter === 'ذخیره‌ساز' || categoryFilter === 'ذخیره‌سازی و درایو اکسترنال') {
      addIfPresent('subType', 'همه انواع', subTypeFilter, setSubTypeFilter, techFilterOptions.subTypes);
      addIfPresent('storage', 'همه ظرفیت‌ها', storageFilter, setStorageFilter, techFilterOptions.storages);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    } else if (categoryFilter === 'نظارتی' || categoryFilter === 'صوتی، تصویری و نظارتی') {
      addIfPresent('subType', 'همه انواع', subTypeFilter, setSubTypeFilter, techFilterOptions.subTypes);
      addIfPresent('screenSize', 'همه سایزها', screenSizeFilter, setScreenSizeFilter, techFilterOptions.screenSizes);
      addIfPresent('storage', 'همه حافظه‌ها', storageFilter, setStorageFilter, techFilterOptions.storages);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    } else {
      addIfPresent('subType', 'همه انواع', subTypeFilter, setSubTypeFilter, techFilterOptions.subTypes);
      addIfPresent('brand', 'همه برندها', brandFilter, setBrandFilter, techFilterOptions.brands);
    }

    return fields;
  }, [
    categoryFilter,
    techFilterOptions,
    subTypeFilter,
    brandFilter,
    cpuFilter,
    ramFilter,
    storageFilter,
    screenSizeFilter,
    powerRatingFilter,
  ]);

  const filteredAssets = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    const list = assets.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (locationFilter !== 'ALL' && a.currentLocationName !== locationFilter) return false;
      if (subTypeFilter !== 'ALL' && (a.computerType || '').trim().toLowerCase() !== subTypeFilter.toLowerCase()) return false;
      if (brandFilter !== 'ALL' && (a.brand || '').trim().toLowerCase() !== brandFilter.toLowerCase()) return false;
      if (cpuFilter !== 'ALL' && (a.cpuType || '').trim().toLowerCase() !== cpuFilter.toLowerCase()) return false;
      if (ramFilter !== 'ALL' && (a.ramSize || '').trim().toLowerCase() !== ramFilter.toLowerCase()) return false;
      if (storageFilter !== 'ALL' && (a.storageDetails || '').trim().toLowerCase() !== storageFilter.toLowerCase()) return false;
      if (screenSizeFilter !== 'ALL' && (a.screenSize || '').trim().toLowerCase() !== screenSizeFilter.toLowerCase()) return false;
      if (powerRatingFilter !== 'ALL' && (a.powerRating || '').trim().toLowerCase() !== powerRatingFilter.toLowerCase()) return false;
      const unlabeled = isUnlabeledAsset(a);
      if (tagFilter === 'TAGGED' && unlabeled) return false;
      if (tagFilter === 'UNTAGGED' && !unlabeled) return false;
      if (!q) return true;
      const hay = [
        a.assetCode,
        unlabeled ? 'فاقد برچسب بدون برچسب' : 'دارای برچسب',
        a.category,
        a.computerType,
        a.brand,
        a.model,
        a.caseName,
        a.motherboard,
        a.cpuType,
        a.cpuSeries || '',
        a.ramSize || '',
        a.storageDetails || '',
        a.screenSize || '',
        a.powerRating || '',
        a.serialNumber,
        a.networkNode,
        a.hostName || '',
        a.ipAddress,
        a.secondaryIpAddress || '',
        a.voipExtension || '',
        a.currentEmployeeName,
        a.currentLocationName,
        a.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
    const sorted = [...list];
    if (sortBy === 'code') {
      sorted.sort((a, b) => a.assetCode.localeCompare(b.assetCode, 'en', { numeric: true }));
    } else if (sortBy === 'category') {
      sorted.sort((a, b) => a.category.localeCompare(b.category, 'fa'));
    } else if (sortBy === 'location') {
      sorted.sort((a, b) => (a.currentLocationName || '').localeCompare(b.currentLocationName || '', 'fa'));
    } else if (sortBy === 'status') {
      sorted.sort((a, b) => a.status.localeCompare(b.status, 'fa'));
    } else {
      sorted.sort((a, b) => b.id - a.id);
    }
    return sorted;
  }, [
    assets,
    search,
    categoryFilter,
    statusFilter,
    tagFilter,
    locationFilter,
    subTypeFilter,
    brandFilter,
    cpuFilter,
    ramFilter,
    storageFilter,
    screenSizeFilter,
    powerRatingFilter,
    sortBy,
  ]);

  useEffect(() => {
    if (!initialSearch?.query) return;
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setTagFilter('ALL');
    setLocationFilter('ALL');
    clearTechFilters();
    setSearch(initialSearch.query);
  }, [initialSearch?.token, initialSearch?.query]);

  const openNewForm = () => {
    setEditingId(null);
    const draft = emptyAssetForm(branch.branchCode);
    setForm(draft);
    setIpMode(defaultIpModeForAsset(draft.category || 'کامپیوتر', Boolean(secondarySubnetPrefix), draft.computerType || ''));
    setLastOctet('');
    setFullIpMode(false);
    setSecondaryLastOctet('');
    setFullSecondaryIpMode(false);
    setFormStep(1);
    setFormOpen(true);
  };

  const openEditForm = (asset: Asset) => {
    setEditingId(asset.id);
    const rawIp1 = (asset.ipAddress || '').trim();
    const secIp = (asset.secondaryIpAddress || '').trim();
    const assetIsDhcp =
      isDhcpIp(rawIp1) || (!rawIp1 && !secIp && isVoipPhoneCategory(asset.category, asset.computerType));
    const baseIp1 = extractDhcpOptionalIp(rawIp1);

    setForm({ ...asset, ipAddress: baseIp1, hasAssetTag: !isUnlabeledAsset(asset) });
    setIpMode(assetIsDhcp ? 'DHCP' : 'STATIC');

    const hasCustomPrefix = Boolean(baseIp1) && !baseIp1.startsWith(subnetPrefix);
    setFullIpMode(hasCustomPrefix);
    setLastOctet(extractLastOctet(baseIp1, subnetPrefix));

    const hasCustomSecPrefix =
      Boolean(secIp) && (!secondarySubnetPrefix || !secIp.startsWith(secondarySubnetPrefix));
    setFullSecondaryIpMode(hasCustomSecPrefix);
    setSecondaryLastOctet(extractLastOctet(secIp, secondarySubnetPrefix));
    setFormStep(1);
    setFormOpen(true);
  };

  const openDuplicateForm = (asset: Asset) => {
    const sourceUnlabeled = isUnlabeledAsset(asset);
    setEditingId(null);
    setForm({
      ...emptyAssetForm(branch.branchCode),
      category: asset.category,
      computerType: asset.computerType,
      brand: asset.brand,
      model: asset.model,
      cpuType: asset.cpuType,
      cpuSeries: asset.cpuSeries,
      ramSize: asset.ramSize,
      storageDetails: asset.storageDetails,
      motherboard: asset.motherboard,
      caseName: asset.caseName,
      screenSize: asset.screenSize,
      powerRating: asset.powerRating,
      notes: asset.notes,
      hasAssetTag: !sourceUnlabeled,
      assetCode: sourceUnlabeled ? '' : branch.branchCode ? `${branch.branchCode}/` : '',
      serialNumber: '',
      networkNode: '',
      hostName: '',
      ipAddress: '',
      secondaryIpAddress: '',
      macAddress: '',
      voipExtension: '',
      isNetworkEnabled: isNetworkDefaultCategory(asset.category, asset.computerType) ? 1 : 0,
      status: 'موجود در انبار',
      currentEmployeeId: null,
      currentEmployeeName: '',
      currentLocationName: '',
    });
    setIpMode(defaultIpModeForAsset(asset.category, Boolean(secondarySubnetPrefix), asset.computerType || ''));
    setLastOctet('');
    setFullIpMode(false);
    setSecondaryLastOctet('');
    setFullSecondaryIpMode(false);
    setFormStep(1);
    setFormOpen(true);
    onToast(
      sourceUnlabeled
        ? `مشخصات فنی ${asset.assetCode} کپی شد؛ شناسه داخلی جدید به‌صورت خودکار صادر می‌شود.`
        : `مشخصات فنی ${asset.assetCode} کپی شد؛ کد اموال جدید را وارد یا آن را فاقد برچسب ثبت کنید.`
    );
  };

  const openAssignNewForm = (asset: Asset) => {
    const emp = asset.currentEmployeeId ? employeeById.get(asset.currentEmployeeId) : undefined;
    const empName = (emp?.fullName || asset.currentEmployeeName || '').trim();
    if (!asset.currentEmployeeId && !empName) {
      onToast('برای این تجهیز همکار تحویل‌گیرنده‌ای ثبت نشده است.', 'error');
      return;
    }
    setEditingId(null);
    const draft = emptyAssetForm(branch.branchCode);
    setForm({
      ...draft,
      status: 'فعال - تحویل',
      isNetworkEnabled: isNetworkDefaultCategory(draft.category || 'کامپیوتر', draft.computerType || '') ? 1 : 0,
      currentEmployeeId: emp?.id ?? asset.currentEmployeeId ?? null,
      currentEmployeeName: empName,
      currentLocationName: asset.currentLocationName || emp?.defaultLocation || '',
    });
    setIpMode(
      defaultIpModeForAsset(draft.category || 'کامپیوتر', Boolean(secondarySubnetPrefix), draft.computerType || '')
    );
    setLastOctet('');
    setFullIpMode(false);
    setSecondaryLastOctet('');
    setFullSecondaryIpMode(false);
    setFormStep(1);
    setFormOpen(true);
    onToast(`فرم ثبت تجهیز جدید با تحویل‌گیرنده «${empName}» آماده شد.`);
  };

  const handleAutoFillHostName = () => {
    const emp =
      (form.currentEmployeeId ? employeeById.get(form.currentEmployeeId) : undefined) ||
      employees.find((e) => e.fullName.trim() === (form.currentEmployeeName || '').trim());
    if (!emp) {
      onToast('ابتدا در مرحله ۴ همکار تحویل‌گیرنده را انتخاب کنید.', 'error');
      return;
    }
    const cleanNationalCode = toEnglishDigits(emp.nationalCode || '').replace(/[^0-9]/g, '');
    if (!cleanNationalCode) {
      onToast(`برای «${emp.fullName}» کد ملی ثبت نشده است.`, 'error');
      return;
    }
    const generatedHost = `WS-${cleanNationalCode}`;
    setForm((prev) => ({ ...prev, hostName: generatedHost }));
    onToast(`نام سیستم به ${generatedHost} تکمیل شد.`);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeAssetCode(form.assetCode || '');
    const effectiveHasTag = form.hasAssetTag !== false;
    if (effectiveHasTag) {
      const slashIdx = code.indexOf('/');
      const invalidStructured =
        slashIdx >= 0
          ? code.slice(0, slashIdx).replace(/[^0-9]/g, '').length !== 4 || !code.slice(slashIdx + 1).trim()
          : !code;
      if (!code || code.endsWith('/') || invalidStructured) {
        setFormStep(1);
        onToast('کد اموال باید شامل پیشوند ۴ رقمی و شماره پس از «/» باشد یا تیک «فاقد برچسب اموال» را بزنید.', 'error');
        return;
      }
    }
    if (
      form.status === 'فعال - تحویل' &&
      !form.currentEmployeeId &&
      !(form.currentEmployeeName || '').trim()
    ) {
      setFormStep(4);
      onToast('برای وضعیت «فعال - تحویل»، انتخاب همکار تحویل‌گیرنده الزامی است.', 'error');
      return;
    }
    const isStorageOrScrap = form.status === 'موجود در انبار' || form.status === 'اسقاطی';
    const effectiveIsNetworkEnabled = isStorageOrScrap ? 0 : form.isNetworkEnabled ? 1 : 0;
    const targetNodeCode = effectiveIsNetworkEnabled ? (form.networkNode || '').trim().toUpperCase() : '';
    if (targetNodeCode) {
      if (!form.currentEmployeeId && !(form.currentEmployeeName || '').trim()) {
        setFormStep(4);
        onToast('تجهیزی که به نود شبکه متصل است حتماً باید دارای همکار تحویل‌گیرنده باشد.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const cat = form.category || 'کامپیوتر';
      const sub = form.computerType || '';
      const isDhcp = Boolean(effectiveIsNetworkEnabled) && ipMode === 'DHCP';
      const enteredIp = fullIpMode
        ? extractDhcpOptionalIp(form.ipAddress || '')
        : composeIpAddress(subnetPrefix, lastOctet);
      const ipAddress = !effectiveIsNetworkEnabled
        ? ''
        : isDhcp
        ? composeDhcpIp(enteredIp)
        : enteredIp;
      const canHaveDualIp = Boolean(effectiveIsNetworkEnabled) && !isDhcp && supportsDualIp(cat, sub);
      const secondaryIpAddress = canHaveDualIp
        ? fullSecondaryIpMode || !secondarySubnetPrefix
          ? toEnglishDigits(form.secondaryIpAddress || '').trim()
          : composeIpAddress(secondarySubnetPrefix, secondaryLastOctet)
        : '';
      const hostName =
        effectiveIsNetworkEnabled && supportsHostName(cat, sub) ? normalizeHostName(form.hostName) : '';

      const payload: Partial<Asset> = {
        ...form,
        isNetworkEnabled: effectiveIsNetworkEnabled,
        hasAssetTag: effectiveHasTag,
        assetCode: effectiveHasTag ? code : editingId && code.toUpperCase().startsWith('NT-') ? code : '',
        hostName,
        ipAddress,
        secondaryIpAddress,
        networkNode: effectiveIsNetworkEnabled ? (form.networkNode || '').trim().toUpperCase() : '',
      };
      if (editingId) {
        await api.updateAsset(editingId, payload);
        onToast('مشخصات تجهیز به‌روزرسانی شد.');
      } else {
        const created = await api.createAsset(branch.id, payload);
        onToast(
          isUnlabeledAsset(created)
            ? `تجهیز فاقد برچسب با شناسه ${created.assetCode} ثبت شد.`
            : 'تجهیز جدید با موفقیت ثبت شد.'
        );
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره تجهیز', 'error');
    } finally {
      setSaving(false);
    }
  };

  const TRANSFER_STATUSES = ['فعال - تحویل', 'موجود در انبار', 'اسقاطی'] as const;
  const TRANSFER_REASONS_BY_STATUS: Record<string, readonly string[]> = {
    'فعال - تحویل': ['تخصیص به همکار', 'جابجایی بین واحدها', 'جایگزینی تجهیز معیوب', 'تخصیص اولیه'],
    'موجود در انبار': [
      'عودت به انبار فناوری اطلاعات',
      'تحویل موقت به انبار',
      'آزادسازی پس از انتقال یا بازنشستگی همکار',
    ],
    'اسقاطی': ['ارسال به انبار راکد و اسقاط', 'خارج از رده و غیرقابل تعمیر'],
  };

  const openTransferModal = (asset: Asset) => {
    const dhcp = isDhcpIp(asset.ipAddress);
    const defaultIpMode = asset.ipAddress
      ? dhcp
        ? 'DHCP'
        : 'STATIC'
      : defaultIpModeForAsset(asset.category, Boolean(secondarySubnetPrefix), asset.computerType);
    const resolvedIp = dhcp ? extractDhcpOptionalIp(asset.ipAddress) : asset.ipAddress || '';
    const initialStatus = 'فعال - تحویل';
    setTransferAsset(asset);
    setTransferForm({
      toEmployeeId: asset.currentEmployeeId,
      toEmployeeName: asset.currentEmployeeName,
      toLocation: asset.currentLocationName,
      transferReason: asset.currentEmployeeName ? 'جابجایی بین واحدها' : 'تخصیص به همکار',
      documentNumber: '',
      status: initialStatus,
      nodeAction: asset.networkNode ? 'KEEP' : 'RELEASE',
      newNetworkNode: '',
      ipMode: defaultIpMode,
      ipAddress: resolvedIp,
      secondaryIpAddress: asset.secondaryIpAddress || '',
      hostName: asset.hostName || '',
      voipExtension: resolveAssetVoipExt(asset),
      clearNetworkOnStorage: true,
    });
  };

  const transferSelectableNodes = useMemo(() => {
    if (!transferAsset) return [];
    const assetIsVoip = isVoipPhoneCategory(transferAsset.category, transferAsset.computerType);
    return nodes
      .filter((n) => {
        if (transferAsset.networkNode && n.nodeCode.toLowerCase() === transferAsset.networkNode.toLowerCase()) {
          return false;
        }
        const isFreeOrReserved = !n.connectedAssetId && (n.status === 'idle' || n.status === 'reserved');
        if (isFreeOrReserved) return true;
        if (assetIsVoip && n.connectedAssetId) {
          const hostAsset = assets.find((a) => a.id === n.connectedAssetId);
          if (
            hostAsset &&
            supportsVoipPassThrough(hostAsset.category) &&
            (!n.voipAssetId || n.voipAssetId === transferAsset.id)
          ) {
            return true;
          }
        }
        return false;
      })
      .sort((a, b) => a.nodeCode.localeCompare(b.nodeCode, 'en', { numeric: true }));
  }, [transferAsset, nodes, assets]);

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAsset) return;
    const isStorageDest = transferForm.status === 'موجود در انبار' || transferForm.status === 'اسقاطی';
    const isNetworked = transferAsset.isNetworkEnabled === 1;

    if (isNetworked && !isStorageDest && transferForm.nodeAction === 'MOVE' && !transferForm.newNetworkNode.trim()) {
      onToast('برای انتقال به نود جدید، انتخاب شماره نود شبکه الزامی است.', 'error');
      return;
    }

    const composedIp =
      transferForm.ipMode === 'DHCP'
        ? composeDhcpIp(toEnglishDigits(transferForm.ipAddress).trim())
        : toEnglishDigits(transferForm.ipAddress).trim();

    const payload: AssetTransferPayload = {
      toEmployeeId: isStorageDest ? null : transferForm.toEmployeeId,
      toEmployeeName: isStorageDest ? '' : transferForm.toEmployeeName,
      toLocation: transferForm.toLocation,
      transferReason: transferForm.transferReason,
      documentNumber: transferForm.documentNumber,
      status: transferForm.status,
      ...(isNetworked
        ? {
            updateNetworkFields: true,
            nodeAction: isStorageDest ? 'RELEASE' : transferForm.nodeAction,
            newNetworkNode: !isStorageDest && transferForm.nodeAction === 'MOVE' ? transferForm.newNetworkNode : '',
            ipAddress: isStorageDest && transferForm.clearNetworkOnStorage ? '' : composedIp,
            secondaryIpAddress:
              isStorageDest && transferForm.clearNetworkOnStorage
                ? ''
                : supportsDualIp(transferAsset.category, transferAsset.computerType)
                ? toEnglishDigits(transferForm.secondaryIpAddress).trim()
                : transferAsset.secondaryIpAddress || '',
            hostName:
              isStorageDest && transferForm.clearNetworkOnStorage
                ? ''
                : supportsHostName(transferAsset.category, transferAsset.computerType)
                ? normalizeHostName(transferForm.hostName)
                : transferAsset.hostName || '',
            voipExtension:
              isStorageDest && transferForm.clearNetworkOnStorage
                ? ''
                : isVoipPhoneCategory(transferAsset.category, transferAsset.computerType)
                ? toEnglishDigits(transferForm.voipExtension).trim()
                : transferAsset.voipExtension || '',
            clearNetworkCredentials: isStorageDest ? transferForm.clearNetworkOnStorage : false,
          }
        : {}),
    };

    setSaving(true);
    try {
      await api.transferAsset(transferAsset.id, payload);
      onToast('انتقال تجهیز و تنظیمات شبکه با موفقیت ثبت شد.');
      setTransferAsset(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت انتقال', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openHistoryModal = async (asset: Asset) => {
    setHistoryAsset(asset);
    setQuickLogOpen(false);
    setQuickLogForm({
      actionTitle: '',
      technicianName: branch.itOfficerName || '',
      notes: '',
    });
    try {
      const [list, allLogs] = await Promise.all([
        api.getTransfers(branch.id, asset.id),
        api.getMaintenanceLogs(branch.id),
      ]);
      setAssetTransfers(list);
      setAssetMaintLogs(
        allLogs.filter((l) => l.assetId === asset.id || (l.assetCode && l.assetCode === asset.assetCode))
      );
    } catch {
      setAssetTransfers([]);
      setAssetMaintLogs([]);
    }
  };

  const handleCreateQuickServiceLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!historyAsset) return;
    if (!quickLogForm.actionTitle.trim()) {
      onToast('عنوان اقدام سرویس دوره‌ای الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createMaintenanceLog(branch.id, {
        assetId: historyAsset.id,
        assetCode: historyAsset.assetCode,
        actionTitle: quickLogForm.actionTitle.trim(),
        statusSnapshot: historyAsset.status,
        technicianName: quickLogForm.technicianName.trim() || branch.itOfficerName || 'واحد IT',
        notes: quickLogForm.notes.trim(),
      });
      onToast('لاگ سرویس دوره‌ای در تایم‌لاین تجهیز ثبت شد.');
      setQuickLogOpen(false);
      setQuickLogForm({ actionTitle: '', technicianName: defaultItOfficer, notes: '' });
      await openHistoryModal(historyAsset);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت لاگ سرویس', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAsset = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteAsset(deleteTarget.id);
      onToast('تجهیز با موفقیت حذف شد.');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف تجهیز', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportReceipt = async (asset: Asset) => {
    if (!asset.currentEmployeeId) {
      onToast('برای صدور صورتجلسه، ابتدا تحویل‌گیرنده تجهیز را مشخص کنید.', 'error');
      return;
    }
    try {
      await api.downloadHandoverReceipt(branch.id, asset.currentEmployeeId, [asset.id]);
      onToast('صورتجلسه اکسل آماده و دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در صدور صورتجلسه', 'error');
    }
  };

  const handleExportAssetsExcel = async () => {
    if (filteredAssets.length === 0) {
      onToast('تجهیزی برای خروجی اکسل وجود ندارد.', 'error');
      return;
    }
    try {
      const filterParts: string[] = [];
      if (categoryFilter !== 'ALL') filterParts.push(`دسته: ${categoryFilter}`);
      if (subTypeFilter !== 'ALL') filterParts.push(`نوع: ${subTypeFilter}`);
      if (brandFilter !== 'ALL') filterParts.push(`برند: ${brandFilter}`);
      if (cpuFilter !== 'ALL') filterParts.push(`پردازنده: ${cpuFilter}`);
      if (ramFilter !== 'ALL') filterParts.push(`رم: ${ramFilter}`);
      if (storageFilter !== 'ALL') filterParts.push(`حافظه: ${storageFilter}`);
      if (screenSizeFilter !== 'ALL') filterParts.push(`سایز نمایشگر: ${screenSizeFilter}`);
      if (powerRatingFilter !== 'ALL') filterParts.push(`توان یو‌پی‌اس: ${powerRatingFilter}`);
      if (statusFilter !== 'ALL') filterParts.push(`وضعیت: ${statusFilter}`);
      if (locationFilter !== 'ALL') filterParts.push(`واحد: ${locationFilter}`);
      if (tagFilter === 'TAGGED') filterParts.push('دارای برچسب اموال');
      if (tagFilter === 'UNTAGGED') filterParts.push('فاقد برچسب اموال');
      if (search.trim()) filterParts.push(`جستجو: «${search.trim()}»`);

      await api.downloadAssetsReport(
        branch.id,
        branch.branchCode,
        hasActiveFilters
          ? {
              ids: filteredAssets.map((a) => a.id),
              filterNote: filterParts.join(' | '),
            }
          : undefined
      );
      onToast(
        hasActiveFilters
          ? `گزارش اکسل ${toPersianDigits(filteredAssets.length)} تجهیز فیلترشده دانلود شد.`
          : 'گزارش اکسل اموال و تجهیزات شعبه دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل', 'error');
    }
  };

  const customCategories = getOptions('ASSET_CATEGORY', 'ALL');
  const allFormCategories = useMemo(
    () => mergeUniqueCaseInsensitive(ASSET_CATEGORIES, customCategories, form.category ? [form.category] : []),
    [customCategories, form.category]
  );
  const allFilterCategories = useMemo(
    () =>
      mergeUniqueCaseInsensitive(
        ASSET_CATEGORIES,
        customCategories,
        assets.map((a) => a.category).filter(Boolean)
      ),
    [customCategories, assets]
  );

  const currentCategory = form.category || 'کامپیوتر';
  const subTypesForCategory = useMemo(
    () =>
      mergeUniqueCaseInsensitive(
        getSubTypesForCategory(currentCategory),
        getOptions('ASSET_SUBTYPE', currentCategory),
        form.computerType ? [form.computerType] : []
      ),
    [currentCategory, configOptions, form.computerType]
  );
  const isComputer = currentCategory === 'کامپیوتر';
  const isLaptopTablet = currentCategory === 'تبلت و لپ‌تاپ';
  const isCase = isComputer && form.computerType === 'کیس';
  const isServer =
    (isComputer || currentCategory === 'شبکه' || currentCategory === 'تجهیزات شبکه') && form.computerType === 'سرور';
  const isMonitor = currentCategory === 'مانیتور';
  const isTv =
    (currentCategory === 'نظارتی' || currentCategory === 'صوتی، تصویری و نظارتی') &&
    form.computerType === 'تلویزیون';
  const isExternalStorage =
    ((currentCategory === 'ذخیره‌ساز' || currentCategory === 'ذخیره‌سازی و درایو اکسترنال') &&
      (form.computerType === 'هارد اکسترنال' ||
        form.computerType === 'فلش مموری' ||
        form.computerType === 'NAS' ||
        !form.computerType)) ||
    ((currentCategory === 'نظارتی' || currentCategory === 'صوتی، تصویری و نظارتی') && form.computerType === 'NVR');
  const isUps = currentCategory === 'یو‌پی‌اس' || currentCategory === 'UPS';
  const isVoip = isVoipPhoneCategory(currentCategory, form.computerType);
  const showSecondaryIp =
    Boolean(form.isNetworkEnabled) &&
    supportsDualIp(currentCategory, form.computerType || '') &&
    (Boolean(secondarySubnetPrefix) || Boolean((form.secondaryIpAddress || '').trim()));

  const brandItemGroup = resolveBrandItemGroup(currentCategory, form.computerType);
  const hasSubtypeSpecificBrands = Boolean(BRANDS_BY_SUBTYPE[brandItemGroup]);
  const brandsForCategory = mergeUniqueCaseInsensitive(
    BRANDS_BY_SUBTYPE[brandItemGroup] ||
      BRANDS_BY_CATEGORY[currentCategory === 'UPS' ? 'یو‌پی‌اس' : currentCategory] ||
      [],
    getOptions('BRAND', brandItemGroup),
    brandItemGroup !== currentCategory && !hasSubtypeSpecificBrands ? getOptions('BRAND', currentCategory) : []
  );

  const modelItemGroup = form.brand ? resolveModelItemGroup(currentCategory, form.brand, form.computerType) : '';
  const isIsolatedSubtypeModel =
    (currentCategory === 'کامپیوتر' &&
      (form.computerType === 'سرور' || form.computerType === 'کیس' || form.computerType === 'لپ‌تاپ')) ||
    (currentCategory === 'اسکنر' && form.computerType === 'اسکنر اثر انگشت') ||
    currentCategory === 'تلفن' ||
    currentCategory === 'شبکه' ||
    currentCategory === 'تجهیزات شبکه' ||
    currentCategory === 'موبایل و تبلت' ||
    currentCategory === 'ذخیره‌ساز' ||
    currentCategory === 'ذخیره‌سازی و درایو اکسترنال' ||
    currentCategory === 'نظارتی' ||
    currentCategory === 'صوتی، تصویری و نظارتی';
  const modelsForBrand = form.brand
    ? mergeUniqueCaseInsensitive(
        MODELS_BY_GROUP[modelItemGroup] ||
          (!isIsolatedSubtypeModel ? MODELS_BY_GROUP[`${currentCategory} | ${form.brand}`] : undefined) ||
          [],
        getOptions('MODEL', modelItemGroup),
        !isIsolatedSubtypeModel ? getOptions('MODEL', `${currentCategory} | ${form.brand}`) : [],
        !isIsolatedSubtypeModel ? getOptions('MODEL', form.brand) : []
      )
    : [];

  const transferReasons = getOptions('TRANSFER_REASON', 'ALL');

  const statusColorClass = (status: string) => {
    if (status === 'فعال - تحویل' || status === 'فعال') return 'text-emerald-700 dark:text-emerald-400';
    if (status === 'در انتظار تعمیر' || status === 'در حال تعمیر') return 'text-amber-700 dark:text-amber-400';
    if (status === 'اسقاطی' || status === 'اسقاط و راکد') return 'text-red-700 dark:text-red-400';
    return 'text-sky-700 dark:text-sky-400';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مدیریت تجهیزات</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`نمایش ${toPersianDigits(filteredAssets.length)} از ${toPersianDigits(assets.length)} تجهیز ثبت‌شده در شعبه`}
            {untaggedCount > 0 ? ` · ${toPersianDigits(untaggedCount)} قلم فاقد برچسب` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5" data-tour="assets-actions">
          <button
            type="button"
            onClick={handleExportAssetsExcel}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              hasActiveFilters
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            {hasActiveFilters
              ? `اکسل فیلترشده (${toPersianDigits(filteredAssets.length)})`
              : 'گزارش اکسل تجهیزات'}
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            ثبت تجهیز
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="surface-panel rounded-xl p-3.5 space-y-3" data-tour="assets-filters">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو با کد اموال، برند، مدل، مشخصات فنی (رم، سایز، پردازنده...)، IP، نود، همکار یا واحد..."
              className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
            />
          </div>

          <FilterSelect
            size="lg"
            value={locationFilter}
            onChange={setLocationFilter}
            allLabel="همه واحدها و اتاق‌ها"
            options={locations.map((loc) => loc.name)}
            active={locationFilter !== 'ALL'}
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
          >
            <option value="ALL">همه وضعیت‌ها</option>
            {ASSET_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
          >
            <option value="newest">جدیدترین</option>
            <option value="code">کد اموال</option>
            <option value="category">دسته‌بندی</option>
            <option value="location">واحد و اتاق</option>
            <option value="status">وضعیت</option>
          </select>

          <div
            className="filter-segment inline-flex h-[38px] items-center gap-0.5 rounded-lg p-1 shrink-0"
            title="فیلتر برچسب اموال"
          >
            <button
              type="button"
              onClick={() => setTagFilter('ALL')}
              className={`inline-flex h-full items-center rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                tagFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              همه برچسب‌ها
            </button>
            <button
              type="button"
              onClick={() => setTagFilter('TAGGED')}
              className={`inline-flex h-full items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                tagFilter === 'TAGGED'
                  ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Tag className="h-3 w-3" />
              {`دارای برچسب (${toPersianDigits(taggedCount)})`}
            </button>
            <button
              type="button"
              onClick={() => setTagFilter('UNTAGGED')}
              className={`inline-flex h-full items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                tagFilter === 'UNTAGGED'
                  ? 'bg-white text-amber-700 shadow-xs dark:bg-slate-900 dark:text-amber-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {`فاقد برچسب (${toPersianDigits(untaggedCount)})`}
            </button>
          </div>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={clearAllFilters}
            className={`mr-auto inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              hasActiveFilters
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50'
                : 'border-slate-200 bg-slate-50/70 text-slate-400 opacity-55 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-600'
            }`}
          >
            <X className="h-3.5 w-3.5" />
            پاک‌سازی
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
          {['ALL', ...allFilterCategories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleSelectCategoryFilter(cat)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`}
            >
              {cat === 'ALL' ? 'همه دسته‌ها' : cat}
            </button>
          ))}
        </div>

        {/* Dynamic Context-Aware Technical Filters (shown only when a specific category is selected) */}
        {categoryFilter !== 'ALL' && activeCategoryTechFields.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
              فیلتر فنی {categoryFilter}:
            </span>
            {activeCategoryTechFields.map((field) => (
              <FilterSelect
                key={field.key}
                value={field.value}
                onChange={field.onChange}
                allLabel={field.label}
                options={field.options}
                active={field.value !== 'ALL'}
              />
            ))}

            {hasTechFilters && (
              <div className="mr-auto flex items-center gap-2">
                <span className="text-[11px] font-bold text-[var(--tamin-primary)] tabular-nums whitespace-nowrap">
                  نتیجه فیلتر فنی: {toPersianDigits(filteredAssets.length)} دستگاه
                </span>
                <button
                  type="button"
                  onClick={clearTechFilters}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <X className="h-3 w-3" />
                  حذف فیلتر فنی
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Assets Data Table */}
      <div className="surface-panel overflow-hidden rounded-xl" data-tour="assets-table">
        {filteredAssets.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {assets.length === 0
                ? 'هنوز هیچ تجهیزی برای این شعبه ثبت نشده است.'
                : 'تجهیزی مطابق با فیلترهای انتخابی یافت نشد.'}
            </p>
            {assets.length === 0 && (
              <button
                type="button"
                onClick={openNewForm}
                className="btn-primary mt-4 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                ثبت اولین تجهیز
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-right text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <th className="px-4 py-3 whitespace-nowrap">کد اموال / شناسه</th>
                  <th className="px-4 py-3 whitespace-nowrap">شرح و مشخصات</th>
                  <th className="px-4 py-3 whitespace-nowrap">شبکه و IP</th>
                  <th className="px-4 py-3 whitespace-nowrap">تحویل‌گیرنده و واحد</th>
                  <th className="px-4 py-3 whitespace-nowrap">وضعیت</th>
                  <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredAssets.map((asset) => {
                  const unlabeled = isUnlabeledAsset(asset);
                  const showAssetSecIp =
                    Boolean(asset.secondaryIpAddress) && supportsDualIp(asset.category, asset.computerType);
                  const displayTitle = buildAssetDisplayTitle(asset);
                  const shortModelTitle = buildAssetShortModelTitle(asset);
                  const specSummary = buildAssetSpecSummary(asset);
                  const col1CategoryLine =
                    asset.computerType && asset.computerType.trim() !== asset.category.trim()
                      ? `${asset.category} · ${asset.computerType}`
                      : asset.category;
                  return (
                  <tr
                    key={asset.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 align-middle">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 dark:border-slate-700/80 dark:bg-slate-800/70">
                          <AssetIcon category={asset.category} computerType={asset.computerType} className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingAsset(asset)}
                              className="font-code text-sm font-semibold text-[var(--tamin-primary)] hover:underline"
                            >
                              {asset.assetCode}
                            </button>
                            {unlabeled && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 whitespace-nowrap">
                                فاقد برچسب
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {col1CategoryLine}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-xs px-4 py-3 align-middle">
                      <>
                        <button
                          type="button"
                          onClick={() => setViewingAsset(asset)}
                          data-overflow-tooltip={displayTitle}
                          className="block max-w-full truncate text-right font-medium hover:text-[var(--tamin-primary)]"
                        >
                          {shortModelTitle}
                        </button>
                        {specSummary && (
                          <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                            {specSummary}
                          </div>
                        )}
                      </>
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      {asset.hostName || asset.ipAddress || showAssetSecIp || asset.networkNode ? (
                        <div className="font-code space-y-0.5">
                          {asset.hostName && (
                            <div className="flex items-center justify-end gap-1" dir="ltr">
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {asset.hostName}
                              </span>
                              <button
                                type="button"
                                title={`کپی نام کامپیوتر در دامنه (${asset.hostName})`}
                                onClick={() => {
                                  navigator.clipboard?.writeText(asset.hostName || '');
                                  onToast(`نام کامپیوتر ${asset.hostName} کپی شد.`);
                                }}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-[var(--tamin-primary)] dark:hover:bg-slate-800"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                          {isDhcpIp(asset.ipAddress) ? (
                            (() => {
                              const optIp = extractDhcpOptionalIp(asset.ipAddress);
                              return (
                                <div className="flex items-center justify-end gap-1 font-semibold text-teal-700 dark:text-teal-400" dir="ltr">
                                  <span>{formatIpDisplay(asset.ipAddress)}</span>
                                  {optIp && (
                                    <button
                                      type="button"
                                      title={`کپی آدرس IP (${optIp})`}
                                      onClick={() => {
                                        navigator.clipboard?.writeText(optIp);
                                        onToast(`آدرس ${optIp} کپی شد.`);
                                      }}
                                      className="rounded p-0.5 text-teal-600/70 hover:bg-teal-50 hover:text-teal-800 dark:hover:bg-teal-950/40"
                                    >
                                      <Copy className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })()
                          ) : asset.ipAddress ? (
                            <div className="flex items-center justify-end gap-1" dir="ltr">
                              <span>{asset.ipAddress}</span>
                              <button
                                type="button"
                                title={`کپی آدرس IP (${asset.ipAddress})`}
                                onClick={() => {
                                  navigator.clipboard?.writeText(asset.ipAddress);
                                  onToast(`آدرس ${asset.ipAddress} کپی شد.`);
                                }}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-[var(--tamin-primary)] dark:hover:bg-slate-800"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          ) : null}
                          {!isDhcpIp(asset.ipAddress) && showAssetSecIp && (
                            <div dir="ltr" className="text-right font-semibold text-[var(--tamin-primary)]">
                              {asset.secondaryIpAddress}
                            </div>
                          )}
                          {asset.networkNode && (
                            <div className="text-slate-500 dark:text-slate-400">Node {asset.networkNode}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="text-sm font-medium">{asset.currentEmployeeName || '—'}</div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {[asset.currentLocationName, asset.assignedDate ? formatJalali(asset.assignedDate) : '']
                          .filter(Boolean)
                          .join(' | ') || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <span className={`text-xs font-semibold ${statusColorClass(asset.status)}`}>
                        {asset.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top text-left">
                      <RowActionMenu
                        items={[
                          {
                            key: 'view',
                            label: 'مشاهده جزئیات',
                            icon: <Eye className="h-3.5 w-3.5" />,
                            tone: 'primary',
                            onClick: () => setViewingAsset(asset),
                          },
                          {
                            key: 'edit',
                            label: 'ویرایش مشخصات',
                            icon: <Pencil className="h-3.5 w-3.5" />,
                            onClick: () => openEditForm(asset),
                          },
                          {
                            key: 'transfer',
                            label: 'تحویل و جابجایی',
                            icon: <ArrowLeftRight className="h-3.5 w-3.5" />,
                            onClick: () => openTransferModal(asset),
                          },
                          {
                            key: 'history',
                            label: 'سابقه و سرویس دوره‌ای',
                            icon: <History className="h-3.5 w-3.5" />,
                            onClick: () => openHistoryModal(asset),
                          },
                          {
                            key: 'duplicate',
                            label: 'کپی و ثبت تجهیز',
                            icon: <Copy className="h-3.5 w-3.5" />,
                            onClick: () => openDuplicateForm(asset),
                          },
                          {
                            key: 'assign-new',
                            label: 'تخصیص و ثبت تجهیز',
                            icon: <UserPlus className="h-3.5 w-3.5" />,
                            onClick: () => openAssignNewForm(asset),
                          },
                          {
                            key: 'receipt',
                            label: 'صدور صورتجلسه اکسل',
                            icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
                            tone: 'success',
                            onClick: () => handleExportReceipt(asset),
                          },
                          {
                            key: 'delete',
                            label: 'حذف تجهیز',
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            tone: 'danger',
                            dividerBefore: true,
                            onClick: () => setDeleteTarget(asset),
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

      {/* Add / Edit Asset Modal — Clean 4-Stage Stepper Form */}
      <DesktopModal
        open={formOpen}
        title={editingId ? 'ویرایش مشخصات تجهیز' : 'ثبت تجهیز جدید در شعبه'}
        subtitle={`${formatBranchTitle(branch.branchName)} · کد ${toPersianDigits(branch.branchCode)}`}
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-4xl"
        onSubmit={handleSaveAsset}
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {formStep > 1 && (
                <button
                  type="button"
                  onClick={() => setFormStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : prev))}
                  className="btn-secondary inline-flex h-9 items-center gap-1 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                  مرحله قبلی
                </button>
              )}
              {formStep < 4 && (
                <button
                  type="button"
                  onClick={() => setFormStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : prev))}
                  className="btn-secondary inline-flex h-9 items-center gap-1 rounded-lg border-[var(--tamin-primary)]/35 px-3.5 text-xs font-semibold text-[var(--tamin-primary)] hover:bg-[var(--tamin-primary-soft)] whitespace-nowrap"
                >
                  مرحله بعدی
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary h-9 rounded-lg px-6 text-xs font-semibold whitespace-nowrap"
              >
                {saving ? 'در حال ذخیره...' : editingId ? 'ذخیره تغییرات' : 'ثبت تجهیز'}
              </button>
            </div>
          </div>
        }
      >
        {(() => {
          const step1Code = normalizeAssetCode(form.assetCode || '');
          const step1Ready = form.hasAssetTag === false || (Boolean(step1Code) && !step1Code.endsWith('/'));
          const step2Summary = isCase
            ? [form.caseName, form.cpuType, form.ramSize].filter(Boolean).slice(0, 2).join(' · ') || 'اختیاری'
            : [form.brand, form.model].filter(Boolean).join(' ') || 'اختیاری';
          const step2HasData = isCase
            ? Boolean(form.caseName || form.motherboard || form.cpuType || form.ramSize || form.storageDetails)
            : Boolean(form.brand || form.model || form.screenSize || form.powerRating || form.storageDetails);
          const step3HasData = Boolean(
            (form.serialNumber || '').trim() ||
              (form.isNetworkEnabled &&
                ((form.networkNode || '').trim() ||
                  (form.hostName || '').trim() ||
                  extractDhcpOptionalIp(form.ipAddress || '') ||
                  lastOctet))
          );
          const step3Summary = form.isNetworkEnabled
            ? form.networkNode
              ? `شبکه · نود ${form.networkNode}`
              : ipMode === 'DHCP'
                ? 'شبکه · DHCP'
                : 'شبکه · Static'
            : (form.serialNumber || '').trim()
              ? 'سریال ثبت شد'
              : 'بدون شبکه';
          const step4NeedsEmployee =
            form.status === 'فعال - تحویل' ||
            (Boolean(form.isNetworkEnabled) && Boolean((form.networkNode || '').trim()));
          const step4HasData = Boolean(
            (form.currentEmployeeName || '').trim() || (form.currentLocationName || '').trim()
          );
          const step4Summary =
            (form.currentEmployeeName || '').trim() ||
            (form.currentLocationName || '').trim() ||
            (step4NeedsEmployee ? 'نیاز به تحویل‌گیرنده' : 'اختیاری');

          const steps: Array<{
            id: 1 | 2 | 3 | 4;
            title: string;
            summary: string;
            done: boolean;
            warning?: boolean;
            icon: React.ComponentType<{ className?: string }>;
          }> = [
            {
              id: 1,
              title: 'شناسایی و دسته‌بندی',
              summary: [form.category, form.computerType].filter(Boolean).join(' · '),
              done: step1Ready,
              icon: Tag,
            },
            {
              id: 2,
              title: 'مشخصات فنی',
              summary: step2Summary,
              done: step2HasData,
              icon: Cpu,
            },
            {
              id: 3,
              title: 'سریال و شبکه',
              summary: step3Summary,
              done: step3HasData,
              icon: Network,
            },
            {
              id: 4,
              title: 'تحویل و استقرار',
              summary: step4Summary,
              done: step4HasData,
              warning: step4NeedsEmployee && !form.currentEmployeeId && !(form.currentEmployeeName || '').trim(),
              icon: UserCheck,
            },
          ];

          return (
            <div className="space-y-5">
              {/* 4-Stage Interactive Step Bar */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {steps.map((st) => {
                  const isActive = formStep === st.id;
                  const StepIcon = st.icon;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setFormStep(st.id)}
                      className={`group flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-right transition-all ${
                        isActive
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] shadow-2xs'
                          : st.warning
                            ? 'border-amber-300 bg-amber-50/50 hover:border-amber-400 dark:border-amber-800/70 dark:bg-amber-950/20'
                            : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
                          isActive
                            ? 'bg-[var(--tamin-primary)] text-white'
                            : st.warning
                              ? 'bg-amber-500 text-white'
                              : st.done
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {st.done && !isActive && !st.warning ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          toPersianDigits(st.id)
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <StepIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActive
                                ? 'text-[var(--tamin-primary)]'
                                : st.warning
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-400 dark:text-slate-500'
                            }`}
                          />
                          <span
                            className={`truncate text-xs font-bold ${
                              isActive
                                ? 'text-[var(--tamin-primary)]'
                                : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {st.title}
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 truncate text-[11px] ${
                            st.warning
                              ? 'font-medium text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {st.summary}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Focused Active Stage Panel */}
              <div className="min-h-[340px] rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/35">
                {/* STAGE 1: Identification & Category */}
                {formStep === 1 && (
                  <div className="space-y-6">
                    {/* Asset Tag (4-Digit Prefix + / + Number) + Quick Suggestions + Unlabeled Toggle */}
                    {(() => {
                      const rawTag = normalizeAssetCode(form.assetCode || '');
                      const isTempNt = rawTag.toUpperCase().startsWith('NT-');
                      const slashIndex = rawTag.indexOf('/');
                      const tagPrefix = isTempNt
                        ? ''
                        : slashIndex >= 0
                          ? normalizeBranchCode(rawTag.slice(0, slashIndex))
                          : '';
                      const tagSuffix = isTempNt
                        ? ''
                        : slashIndex >= 0
                          ? rawTag.slice(slashIndex + 1)
                          : rawTag;

                      const updateTagParts = (nextPrefix: string, nextSuffix: string) => {
                        const cleanPre = normalizeBranchCode(nextPrefix);
                        const cleanSuf = toEnglishDigits(nextSuffix).replace(/\s+/g, '').replace(/\//g, '');
                        setForm((prev) => ({ ...prev, assetCode: `${cleanPre}/${cleanSuf}` }));
                      };

                      const prefixSuggestions: Array<{ code: string; label: string }> = [];
                      const addSuggestion = (codeRaw: string | undefined, label: string) => {
                        const clean = normalizeBranchCode(codeRaw || '');
                        if (clean.length === 4 && !prefixSuggestions.some((s) => s.code === clean)) {
                          prefixSuggestions.push({ code: clean, label });
                        }
                      };
                      addSuggestion(branch.branchCode, 'شعبه اصلی');
                      addSuggestion(branch.secondaryBranchCode, 'شعبه ادغامی');
                      addSuggestion('8670', 'اداره کل');

                      const toggleUnlabeled = (isUnlabeled: boolean) => {
                        setForm((prev) => {
                          const prevCode = (prev.assetCode || '').trim();
                          const nextCode = isUnlabeled
                            ? prevCode
                            : prevCode.toUpperCase().startsWith('NT-') || !prevCode
                              ? branch.branchCode
                                ? `${branch.branchCode}/`
                                : ''
                              : prevCode;
                          return { ...prev, hasAssetTag: !isUnlabeled, assetCode: nextCode };
                        });
                      };

                      const isUnlabeled = form.hasAssetTag === false;

                      return (
                        <div className="rounded-xl border border-slate-200/85 bg-slate-50/55 px-4 py-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {/* Right: Label + Unified Asset Code Input */}
                            <div className="flex flex-wrap items-center gap-3">
                              <label className="text-xs font-bold text-slate-800 whitespace-nowrap dark:text-slate-100">
                                کد برچسب اموال
                                {!isUnlabeled && <span className="mr-1 text-red-600">*</span>}
                              </label>

                              {isUnlabeled ? (
                                <div className="flex h-10 w-64 items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                                  {editingId && (form.assetCode || '').toUpperCase().startsWith('NT-') ? (
                                    <>
                                      <span className="truncate">شناسه موقت</span>
                                      <span className="font-code shrink-0 font-bold" dir="ltr">
                                        {form.assetCode}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="truncate">شناسه NT- خودکار صادر می‌شود</span>
                                  )}
                                </div>
                              ) : (
                                <div
                                  className="flex h-10 w-64 items-stretch overflow-hidden rounded-lg border border-slate-300 bg-white transition-all focus-within:border-[var(--tamin-primary)] focus-within:ring-2 focus-within:ring-[var(--tamin-primary-ring)] dark:border-slate-700 dark:bg-slate-950"
                                  dir="ltr"
                                >
                                  <input
                                    type="text"
                                    dir="ltr"
                                    inputMode="numeric"
                                    maxLength={4}
                                    value={tagPrefix}
                                    onChange={(e) => {
                                      const val = toEnglishDigits(e.target.value);
                                      if (val.includes('/')) {
                                        const [left, right] = val.split('/', 2);
                                        updateTagParts(left, right || tagSuffix);
                                        tagSuffixInputRef.current?.focus();
                                        return;
                                      }
                                      const cleanPre = normalizeBranchCode(val);
                                      updateTagParts(cleanPre, tagSuffix);
                                      if (cleanPre.length === 4) {
                                        tagSuffixInputRef.current?.focus();
                                      }
                                    }}
                                    onPaste={(e) => {
                                      const pasted = toEnglishDigits(e.clipboardData.getData('text')).trim();
                                      if (pasted.includes('/')) {
                                        e.preventDefault();
                                        const [left, right] = pasted.split('/', 2);
                                        updateTagParts(left, right || '');
                                        tagSuffixInputRef.current?.focus();
                                      }
                                    }}
                                    placeholder={branch.branchCode || '6810'}
                                    aria-label="پیشوند ۴ رقمی کد اموال"
                                    className="font-code w-[74px] shrink-0 bg-transparent px-2 text-center text-sm font-bold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 dark:text-slate-100"
                                  />
                                  <span className="font-code flex items-center justify-center border-x border-slate-200 bg-slate-100/80 px-2.5 text-sm font-bold text-slate-400 select-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500">
                                    /
                                  </span>
                                  <input
                                    ref={tagSuffixInputRef}
                                    type="text"
                                    dir="ltr"
                                    value={tagSuffix}
                                    onChange={(e) => {
                                      const val = toEnglishDigits(e.target.value);
                                      if (val.includes('/')) {
                                        const [left, right] = val.split('/', 2);
                                        updateTagParts(left || tagPrefix, right || '');
                                        return;
                                      }
                                      updateTagParts(tagPrefix, val);
                                    }}
                                    onPaste={(e) => {
                                      const pasted = toEnglishDigits(e.clipboardData.getData('text')).trim();
                                      if (pasted.includes('/')) {
                                        e.preventDefault();
                                        const [left, right] = pasted.split('/', 2);
                                        updateTagParts(left, right || '');
                                      }
                                    }}
                                    placeholder="0189"
                                    aria-label="شماره برچسب اموال"
                                    className="font-code min-w-0 flex-1 bg-transparent px-3 text-center text-sm font-bold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 dark:text-slate-100"
                                  />
                                </div>
                              )}
                            </div>

                            {/* Left: Clean Inline Toggle Switch for Unlabeled Asset */}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isUnlabeled}
                              onClick={() => toggleUnlabeled(!isUnlabeled)}
                              className="group inline-flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors hover:bg-slate-200/50 dark:hover:bg-slate-800/60 whitespace-nowrap"
                            >
                              <span
                                className={
                                  isUnlabeled
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-slate-600 group-hover:text-slate-900 dark:text-slate-300'
                                }
                              >
                                فاقد برچسب اموال
                              </span>
                              <span
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                  isUnlabeled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                                    isUnlabeled ? '-translate-x-[18px]' : '-translate-x-[4px]'
                                  }`}
                                />
                              </span>
                            </button>
                          </div>

                          {/* Right-Aligned Prefix Suggestions */}
                          {!isUnlabeled && prefixSuggestions.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800/70">
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                پیشوند پیشنهادی:
                              </span>
                              {prefixSuggestions.map((item) => {
                                const selected = tagPrefix === item.code;
                                return (
                                  <button
                                    key={item.code}
                                    type="button"
                                    onClick={() => {
                                      updateTagParts(item.code, tagSuffix);
                                      tagSuffixInputRef.current?.focus();
                                    }}
                                    className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                      selected
                                        ? 'border-[var(--tamin-primary)] bg-white text-[var(--tamin-primary)] shadow-2xs dark:bg-slate-950'
                                        : 'border-slate-200 bg-white/70 text-slate-600 hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    <span className="font-code font-bold" dir="ltr">
                                      {item.code}
                                    </span>
                                    <span className="text-[10px] opacity-80">{item.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Asset Status */}
                    <div className="border-t border-slate-100 pt-5 dark:border-slate-800/80">
                      <label className="mb-2.5 block text-xs font-bold text-slate-800 dark:text-slate-100">
                        وضعیت تجهیز <span className="text-red-600">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        {ASSET_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              setForm((prev) => {
                                const nextIsStorage = st === 'موجود در انبار' || st === 'اسقاطی';
                                const prevWasStorage = prev.status === 'موجود در انبار' || prev.status === 'اسقاطی';
                                return {
                                  ...prev,
                                  status: st,
                                  ...(nextIsStorage
                                    ? {
                                        currentEmployeeId: null,
                                        currentEmployeeName: '',
                                        isNetworkEnabled: 0,
                                        networkNode: '',
                                        ipAddress: '',
                                        secondaryIpAddress: '',
                                        hostName: '',
                                      }
                                    : prevWasStorage
                                      ? {
                                          isNetworkEnabled: isNetworkDefaultCategory(
                                            prev.category || 'کامپیوتر',
                                            prev.computerType || ''
                                          )
                                            ? 1
                                            : 0,
                                        }
                                      : {}),
                                };
                              })
                            }
                            className={`h-9 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                              form.status === st
                                ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Category Selector (Managed from Presets — no inline add buttons) */}
                    <div className="border-t border-slate-100 pt-5 dark:border-slate-800/80">
                      <label className="mb-2.5 block text-xs font-bold text-slate-800 dark:text-slate-100">
                        دسته‌بندی تجهیز <span className="text-red-600">*</span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {allFormCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              const nextSubs = mergeUniqueCaseInsensitive(
                                getSubTypesForCategory(cat),
                                getOptions('ASSET_SUBTYPE', cat)
                              );
                              const nextSub =
                                cat === form.category
                                  ? form.computerType || ''
                                  : nextSubs.length > 0
                                    ? nextSubs[0]
                                    : '';
                              const nextSupportsDual = supportsDualIp(cat, nextSub);
                              if (!nextSupportsDual) {
                                setSecondaryLastOctet('');
                                setFullSecondaryIpMode(false);
                              }
                              if (editingId === null && cat !== form.category) {
                                setIpMode(defaultIpModeForAsset(cat, Boolean(secondarySubnetPrefix), nextSub));
                              }
                              const isFormInStorage = form.status === 'موجود در انبار' || form.status === 'اسقاطی';
                              setForm({
                                ...form,
                                category: cat,
                                computerType: nextSub,
                                brand: cat === form.category ? form.brand : '',
                                model: cat === form.category ? form.model : '',
                                secondaryIpAddress: nextSupportsDual ? form.secondaryIpAddress : '',
                                isNetworkEnabled: isFormInStorage
                                  ? 0
                                  : editingId === null && cat !== form.category
                                    ? isNetworkDefaultCategory(cat, nextSub)
                                      ? 1
                                      : 0
                                    : form.isNetworkEnabled,
                              });
                            }}
                            className={`h-9 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                              form.category === cat
                                ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white shadow-2xs'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Subtype Selector (Managed from Presets — no inline add buttons) */}
                    {subTypesForCategory.length > 0 && (
                      <div className="border-t border-slate-100 pt-5 dark:border-slate-800/80">
                        <label className="mb-2.5 block text-xs font-bold text-slate-800 dark:text-slate-100">
                          زیرگروه تجهیز <span className="text-red-600">*</span>
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {subTypesForCategory.map((sub) => (
                            <button
                              key={sub}
                              type="button"
                              onClick={() => {
                                const nextSupportsDual = supportsDualIp(currentCategory, sub);
                                if (!nextSupportsDual) {
                                  setSecondaryLastOctet('');
                                  setFullSecondaryIpMode(false);
                                }
                                if (editingId === null && sub !== form.computerType) {
                                  setIpMode(defaultIpModeForAsset(currentCategory, Boolean(secondarySubnetPrefix), sub));
                                }
                                setForm({
                                  ...form,
                                  computerType: sub,
                                  brand: sub === form.computerType ? form.brand : '',
                                  model: sub === form.computerType ? form.model : '',
                                  secondaryIpAddress: nextSupportsDual ? form.secondaryIpAddress : '',
                                  isNetworkEnabled:
                                    editingId === null && sub !== form.computerType
                                      ? isNetworkDefaultCategory(currentCategory, sub)
                                        ? 1
                                        : 0
                                      : form.isNetworkEnabled,
                                });
                              }}
                              className={`h-9 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                form.computerType === sub
                                  ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              {sub}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* STAGE 2: Technical & Hardware Specifications */}
                {formStep === 2 && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800/80">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          مشخصات فنی و سخت‌افزار
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          برای تجهیز «{[currentCategory, form.computerType].filter(Boolean).join(' — ')}»
                        </p>
                      </div>
                    </div>

                    {!isCase && (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            برند
                          </label>
                          <ComboInput
                            value={form.brand || ''}
                            onChange={(val) =>
                              setForm({ ...form, brand: val, model: val === form.brand ? form.model : '' })
                            }
                            onCreateOption={(val) => persistCustomOption('BRAND', brandItemGroup, val, 'برندها')}
                            options={brandsForCategory}
                            placeholder="انتخاب یا تایپ برند..."
                            ltr
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            مدل
                          </label>
                          <ComboInput
                            value={form.model || ''}
                            onChange={(val) => setForm({ ...form, model: val })}
                            onCreateOption={(val) =>
                              persistCustomOption(
                                'MODEL',
                                modelItemGroup || `${currentCategory} | ${form.brand || 'سایر'}`,
                                val,
                                'مدل‌ها'
                              )
                            }
                            options={modelsForBrand}
                            placeholder="انتخاب یا تایپ مدل..."
                            ltr
                          />
                        </div>
                      </div>
                    )}

                    {(isComputer || isLaptopTablet || isServer) && (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                        {isCase && (
                          <div>
                            <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                              برند کیس
                            </label>
                            <ComboInput
                              value={form.caseName || ''}
                              onChange={(val) => setForm({ ...form, caseName: val })}
                              onCreateOption={(val) => persistCustomOption('HARDWARE', 'CASE_NAME', val, 'برندهای کیس')}
                              options={mergeUniqueCaseInsensitive(
                                HARDWARE_PRESETS.CASE_NAME,
                                getOptions('HARDWARE', 'CASE_NAME')
                              )}
                              placeholder="Green / Awest / TSCO"
                              ltr
                            />
                          </div>
                        )}

                        {(isComputer || isServer) && (
                          <div>
                            <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                              مادربورد
                            </label>
                            <ComboInput
                              value={form.motherboard || ''}
                              onChange={(val) => setForm({ ...form, motherboard: val })}
                              onCreateOption={(val) =>
                                persistCustomOption('HARDWARE', 'MOTHERBOARD', val, 'مادربوردها')
                              }
                              options={mergeUniqueCaseInsensitive(
                                HARDWARE_PRESETS.MOTHERBOARD,
                                getOptions('HARDWARE', 'MOTHERBOARD')
                              )}
                              placeholder={isServer ? 'HP ProLiant G8 System Board' : 'ASUS PRIME H610T2-CSM D4'}
                              ltr
                            />
                          </div>
                        )}

                        <div>
                          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            پردازنده
                          </label>
                          <ComboInput
                            value={form.cpuType || ''}
                            onChange={(val) => setForm({ ...form, cpuType: val })}
                            onCreateOption={(val) =>
                              persistCustomOption('HARDWARE', 'CPU_TYPE', val, 'پردازنده‌ها')
                            }
                            options={mergeUniqueCaseInsensitive(
                              HARDWARE_PRESETS.CPU_TYPE,
                              getOptions('HARDWARE', 'CPU_TYPE')
                            )}
                            placeholder={isServer ? 'Intel Xeon E5-2640 v2' : 'Intel Core i3-12100'}
                            ltr
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            نسل پردازنده
                          </label>
                          <ComboInput
                            value={form.cpuSeries || ''}
                            onChange={(val) => setForm({ ...form, cpuSeries: val })}
                            onCreateOption={(val) =>
                              persistCustomOption('HARDWARE', 'CPU_SERIES', val, 'نسل پردازنده')
                            }
                            options={mergeUniqueCaseInsensitive(
                              HARDWARE_PRESETS.CPU_SERIES,
                              getOptions('HARDWARE', 'CPU_SERIES')
                            )}
                            placeholder={isServer ? 'Xeon E5 v2 (G8)' : 'Gen 12'}
                            ltr
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            حافظه رم
                          </label>
                          <ComboInput
                            value={form.ramSize || ''}
                            onChange={(val) => setForm({ ...form, ramSize: val })}
                            onCreateOption={(val) =>
                              persistCustomOption('HARDWARE', 'RAM_SIZE', val, 'حافظه رم')
                            }
                            options={mergeUniqueCaseInsensitive(
                              HARDWARE_PRESETS.RAM_SIZE,
                              getOptions('HARDWARE', 'RAM_SIZE')
                            )}
                            placeholder={isServer ? '32 GB ECC' : '8 GB'}
                            ltr
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            حافظه ذخیره‌سازی
                          </label>
                          <ComboInput
                            value={form.storageDetails || ''}
                            onChange={(val) => setForm({ ...form, storageDetails: val })}
                            onCreateOption={(val) =>
                              persistCustomOption('HARDWARE', 'STORAGE', val, 'حافظه ذخیره‌سازی')
                            }
                            options={mergeUniqueCaseInsensitive(
                              HARDWARE_PRESETS.STORAGE,
                              getOptions('HARDWARE', 'STORAGE')
                            )}
                            placeholder={isServer ? '600GB SAS' : '256GB SSD'}
                            ltr
                          />
                        </div>
                      </div>
                    )}

                    {(isMonitor || isTv) && (
                      <div className="sm:w-1/2">
                        <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {isTv ? 'سایز تلویزیون (اینچ)' : 'سایز نمایشگر'}
                        </label>
                        <ComboInput
                          value={form.screenSize || ''}
                          onChange={(val) => setForm({ ...form, screenSize: val })}
                          onCreateOption={(val) =>
                            persistCustomOption(
                              'HARDWARE',
                              isTv ? 'TV_SIZE' : 'MONITOR_SIZE',
                              val,
                              isTv ? 'سایز تلویزیون' : 'سایز نمایشگر'
                            )
                          }
                          options={
                            isTv
                              ? mergeUniqueCaseInsensitive(HARDWARE_PRESETS.TV_SIZE, getOptions('HARDWARE', 'TV_SIZE'))
                              : mergeUniqueCaseInsensitive(
                                  HARDWARE_PRESETS.MONITOR_SIZE,
                                  getOptions('HARDWARE', 'MONITOR_SIZE')
                                )
                          }
                          placeholder={isTv ? '43"' : '22"'}
                          ltr
                        />
                      </div>
                    )}

                    {isExternalStorage && (
                      <div className="sm:w-1/2">
                        <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                          ظرفیت حافظه
                        </label>
                        <ComboInput
                          value={form.storageDetails || ''}
                          onChange={(val) => setForm({ ...form, storageDetails: val })}
                          onCreateOption={(val) =>
                            persistCustomOption('HARDWARE', 'EXTERNAL_CAPACITY', val, 'ظرفیت ذخیره‌ساز')
                          }
                          options={mergeUniqueCaseInsensitive(
                            HARDWARE_PRESETS.EXTERNAL_CAPACITY,
                            getOptions('HARDWARE', 'EXTERNAL_CAPACITY')
                          )}
                          placeholder="1 TB"
                          ltr
                        />
                      </div>
                    )}

                    {isUps && (
                      <div className="sm:w-1/2">
                        <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                          توان یو‌پی‌اس
                        </label>
                        <ComboInput
                          value={form.powerRating || ''}
                          onChange={(val) => setForm({ ...form, powerRating: val })}
                          onCreateOption={(val) => persistCustomOption('HARDWARE', 'UPS_RATING', val, 'توان یو‌پی‌اس')}
                          options={mergeUniqueCaseInsensitive(
                            HARDWARE_PRESETS.UPS_RATING,
                            getOptions('HARDWARE', 'UPS_RATING')
                          )}
                          placeholder="2 kVA"
                          ltr
                        />
                      </div>
                    )}

                    {isVoip &&
                      (() => {
                        const assignedEmpExt = form.currentEmployeeId
                          ? employeeById.get(form.currentEmployeeId)?.extensionNumber?.trim()
                          : '';
                        if (!assignedEmpExt) return null;
                        return (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200/80 bg-teal-50/60 px-4 py-3 text-xs text-slate-700 dark:border-teal-900/50 dark:bg-teal-950/25 dark:text-slate-200">
                            <div className="flex items-center gap-2 font-persian">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300">
                                <Phone className="h-3.5 w-3.5" />
                              </span>
                              <span>شماره داخلی به‌صورت خودکار از پروفایل همکار تحویل‌گیرنده خوانده می‌شود</span>
                            </div>
                            <span className="font-persian inline-flex items-center gap-1 rounded-lg border border-teal-300/80 bg-white px-2.5 py-1 text-xs font-bold text-teal-700 shadow-2xs dark:border-teal-800 dark:bg-slate-900 dark:text-teal-300">
                              <span>داخلی</span>
                              <span className="tabular-nums">{toPersianDigits(assignedEmpExt)}</span>
                            </span>
                          </div>
                        );
                      })()}
                  </div>
                )}

                {/* STAGE 3: Serial & Network */}
                {formStep === 3 && (() => {
                  const isFormInStorage = form.status === 'موجود در انبار' || form.status === 'اسقاطی';
                  return (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 items-end gap-5 sm:grid-cols-2">
                      <div>
                        <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-slate-100">
                          شماره سریال (S/N)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.serialNumber || ''}
                          onChange={(e) => setForm({ ...form, serialNumber: toEnglishDigits(e.target.value) })}
                          placeholder="S/N"
                          className="input-field font-code h-10 w-full rounded-lg px-3.5 text-left text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-slate-100">
                          اتصال شبکه داخلی
                        </label>
                        <label
                          className={`flex h-10 items-center justify-between gap-3 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                            isFormInStorage
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100/80 text-slate-400 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500'
                              : form.isNetworkEnabled
                                ? 'cursor-pointer border-[var(--tamin-primary)]/45 bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                                : 'cursor-pointer border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={isFormInStorage}
                              checked={!isFormInStorage && Boolean(form.isNetworkEnabled)}
                              onChange={(e) => setForm({ ...form, isNetworkEnabled: e.target.checked ? 1 : 0 })}
                              className="h-4 w-4 rounded accent-[var(--tamin-primary)] disabled:opacity-50"
                            />
                            متصل به شبکه داخلی
                          </span>
                          <span className="text-[11px] font-bold">
                            {isFormInStorage ? 'غیرمجاز در انبار' : form.isNetworkEnabled ? 'فعال' : 'غیرفعال'}
                          </span>
                        </label>
                      </div>
                    </div>

                    {isFormInStorage ? (
                      <div className="rounded-lg border border-dashed border-amber-200 bg-amber-50/50 px-4 py-5 text-center text-xs leading-6 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
                        تجهیزات با وضعیت «{form.status}» به شبکه داخلی متصل نیستند. برای تنظیم آدرس IP و نود شبکه، ابتدا در مرحله اول وضعیت تجهیز را به «فعال - تحویل» تغییر دهید.
                      </div>
                    ) : !form.isNetworkEnabled ? (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-400">
                        در صورت اتصال این تجهیز به شبکه داخلی، گزینه «متصل به شبکه داخلی» را فعال کنید تا فیلدهای آدرس IP، نام کامپیوتر در دامنه و نود پچ‌پنل نمایش داده شوند.
                      </div>
                    ) : (
                      (() => {
                        const currentCat = form.category || 'کامپیوتر';
                        const isCurrentVoip = isVoipPhoneCategory(currentCat, form.computerType);
                        const isCurrentPassThrough = supportsVoipPassThrough(currentCat);
                        const assetByIdMap = new Map(assets.map((a) => [a.id, a]));
                        const selectedNodeObj = form.networkNode
                          ? nodes.find((n) => n.nodeCode.toUpperCase() === (form.networkNode || '').trim().toUpperCase())
                          : undefined;
                        const sharedCompanionNote = (() => {
                          if (!selectedNodeObj || selectedNodeObj.status !== 'active') return '';
                          if (
                            isCurrentPassThrough &&
                            selectedNodeObj.voipAssetId &&
                            selectedNodeObj.voipAssetId !== editingId
                          ) {
                            return `اتصال عبوری (Pass-Through): این نود به صورت مشترک با تلفن VoIP${
                              selectedNodeObj.voipExtension ? ` (داخلی ${selectedNodeObj.voipExtension})` : ''
                            } تنظیم می‌شود.`;
                          }
                          if (
                            isCurrentVoip &&
                            selectedNodeObj.connectedAssetId &&
                            selectedNodeObj.connectedAssetId !== editingId
                          ) {
                            const linked = assetByIdMap.get(selectedNodeObj.connectedAssetId);
                            if (linked && supportsVoipPassThrough(linked.category)) {
                              return `اتصال عبوری (Pass-Through): این تلفن به صورت مشترک روی نود ${selectedNodeObj.nodeCode} همراه با «${selectedNodeObj.connectedDeviceTitle || linked.assetCode}» تنظیم می‌شود.`;
                            }
                          }
                          return '';
                        })();

                        const canHaveHostName = supportsHostName(currentCat, form.computerType || '');

                        const renderNodeSelect = () => (
                          <select
                            value={form.networkNode || ''}
                            onChange={(e) => {
                              const nextNode = e.target.value;
                              setForm((prev) => ({
                                ...prev,
                                networkNode: nextNode,
                                status:
                                  nextNode && (prev.status === 'موجود در انبار' || prev.status === 'اسقاطی')
                                    ? 'فعال - تحویل'
                                    : prev.status,
                              }));
                            }}
                            className="input-field font-persian h-10 w-full rounded-lg px-3 text-sm"
                          >
                            <option value="">— انتخاب نود —</option>
                            {nodes.map((n) => {
                              const linked = n.connectedAssetId ? assetByIdMap.get(n.connectedAssetId) : undefined;
                              const isVoipOnly = Boolean(n.voipAssetId && n.connectedAssetId === n.voipAssetId);
                              const isPcOnly = Boolean(
                                linked && supportsVoipPassThrough(linked.category) && !n.voipAssetId
                              );
                              const hasBoth = Boolean(
                                n.voipAssetId && n.connectedAssetId && n.voipAssetId !== n.connectedAssetId
                              );
                              let labelStatus =
                                n.status === 'idle'
                                  ? 'آزاد'
                                  : n.status === 'faulty'
                                    ? 'معیوب'
                                    : n.status === 'reserved'
                                      ? 'رزرو'
                                      : 'فعال';
                              if (n.status === 'active') {
                                if (isCurrentPassThrough && isVoipOnly) {
                                  labelStatus = `تلفن VoIP${n.voipExtension ? ` ${n.voipExtension}` : ''} · قابل اتصال عبوری`;
                                } else if (isCurrentVoip && isPcOnly) {
                                  labelStatus = `${n.connectedDeviceTitle || 'کامپیوتر'} · قابل اتصال عبوری`;
                                } else if (hasBoth) {
                                  labelStatus = `فعال · ${n.connectedDeviceTitle} + تلفن ${n.voipExtension || 'VoIP'}`;
                                } else if (n.connectedDeviceTitle) {
                                  labelStatus = `فعال · ${n.connectedDeviceTitle}`;
                                }
                              }
                              return (
                                <option key={n.id} value={n.nodeCode}>
                                  {n.nodeCode} ({labelStatus})
                                </option>
                              );
                            })}
                          </select>
                        );

                        return (
                          <div className="space-y-5 border-t border-slate-100 pt-5 dark:border-slate-800/80">
                            {/* IP Assignment Mode + Optional Hostname */}
                            <div
                              className={`grid grid-cols-1 items-end gap-5 ${canHaveHostName ? 'sm:grid-cols-2' : ''}`}
                            >
                              <div>
                                <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                  <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200">
                                    نحوه دریافت آدرس IP
                                  </label>
                                </div>
                                <div className="grid h-10 grid-cols-2 rounded-lg border border-slate-200 bg-slate-50/80 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                                  <button
                                    type="button"
                                    onClick={() => setIpMode('DHCP')}
                                    className={`rounded-md text-xs font-semibold transition-colors ${
                                      ipMode === 'DHCP'
                                        ? 'bg-teal-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                                    }`}
                                  >
                                    خودکار (DHCP)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setIpMode('STATIC')}
                                    className={`rounded-md text-xs font-semibold transition-colors ${
                                      ipMode === 'STATIC'
                                        ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                                    }`}
                                  >
                                    دستی (Static)
                                  </button>
                                </div>
                              </div>

                              {canHaveHostName && (
                                <div>
                                  <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                    <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                      نام کامپیوتر در دامنه
                                    </label>
                                    <div className="flex items-center gap-2.5">
                                      <button
                                        type="button"
                                        onClick={handleAutoFillHostName}
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold leading-none text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                                      >
                                        <Sparkles className="h-3 w-3" />
                                        تکمیل با کد ملی
                                      </button>
                                      {form.hostName && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const cleanHost = normalizeHostName(form.hostName);
                                            navigator.clipboard?.writeText(cleanHost);
                                            onToast(`نام سیستم ${cleanHost} کپی شد.`);
                                          }}
                                          className="inline-flex items-center gap-1 text-[11px] font-semibold leading-none text-slate-600 hover:text-[var(--tamin-primary)] hover:underline dark:text-slate-300 whitespace-nowrap"
                                        >
                                          <Copy className="h-3 w-3" />
                                          کپی
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <input
                                    type="text"
                                    dir="ltr"
                                    value={form.hostName || ''}
                                    onChange={(e) =>
                                      setForm({ ...form, hostName: toEnglishDigits(e.target.value).toUpperCase() })
                                    }
                                    placeholder="WS-کدملی"
                                    className="input-field font-code h-10 w-full rounded-lg px-3 text-left text-sm font-semibold"
                                  />
                                </div>
                              )}
                            </div>

                            {ipMode === 'DHCP' ? (
                              <div className="space-y-2">
                                <div className="grid grid-cols-1 items-end gap-5 sm:grid-cols-2">
                                  <div>
                                    <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                      <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200">
                                        آخرین IP فعلی / رزرو DHCP (اختیاری)
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setFullIpMode((prev) => {
                                            const next = !prev;
                                            if (next && !extractDhcpOptionalIp(form.ipAddress) && lastOctet) {
                                              setForm((f) => ({
                                                ...f,
                                                ipAddress: composeIpAddress(subnetPrefix, lastOctet),
                                              }));
                                            }
                                            return next;
                                          });
                                        }}
                                        className="text-[11px] font-semibold leading-none text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                                      >
                                        {fullIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                                      </button>
                                    </div>
                                    {fullIpMode ? (
                                      <input
                                        type="text"
                                        dir="ltr"
                                        value={extractDhcpOptionalIp(form.ipAddress)}
                                        onChange={(e) =>
                                          setForm({ ...form, ipAddress: toEnglishDigits(e.target.value) })
                                        }
                                        placeholder="172.31.11.45"
                                        className="input-field font-code h-10 w-full rounded-lg px-3 text-left text-sm font-semibold"
                                      />
                                    ) : (
                                      <div className="flex h-10 items-stretch" dir="ltr">
                                        <span className="font-code flex items-center rounded-l-lg border border-r-0 border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
                                          {subnetPrefix}
                                        </span>
                                        <input
                                          type="text"
                                          dir="ltr"
                                          maxLength={3}
                                          value={lastOctet}
                                          onChange={(e) => setLastOctet(normalizeLastOctet(e.target.value))}
                                          placeholder="اختیاری"
                                          className="input-field font-code min-w-0 flex-1 rounded-r-lg px-2.5 text-center text-sm font-bold"
                                        />
                                      </div>
                                    )}
                                  </div>

                                  <div>
                                    <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                      <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200">
                                        نود پچ‌پنل
                                      </label>
                                    </div>
                                    {renderNodeSelect()}
                                  </div>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  اختیاری — در صورت تمایل برای دسترسی از راه دور، آخرین IP فعلی یا رزروشده را ثبت کنید.
                                </p>
                              </div>
                            ) : (
                              <div
                                className={`grid grid-cols-1 items-end gap-5 ${showSecondaryIp ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
                              >
                                <div>
                                  <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                    <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200">
                                      {showSecondaryIp ? 'آدرس IP شعبه اصلی' : 'آدرس IP'}
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setFullIpMode((prev) => {
                                          const next = !prev;
                                          if (next && !extractDhcpOptionalIp(form.ipAddress) && lastOctet) {
                                            setForm((f) => ({
                                              ...f,
                                              ipAddress: composeIpAddress(subnetPrefix, lastOctet),
                                            }));
                                          }
                                          return next;
                                        });
                                      }}
                                      className="text-[11px] font-semibold leading-none text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                                    >
                                      {fullIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                                    </button>
                                  </div>
                                  {fullIpMode ? (
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={extractDhcpOptionalIp(form.ipAddress)}
                                      onChange={(e) => setForm({ ...form, ipAddress: toEnglishDigits(e.target.value) })}
                                      placeholder="172.31.11.45"
                                      className="input-field font-code h-10 w-full rounded-lg px-3 text-left text-sm font-semibold"
                                    />
                                  ) : (
                                    <div className="flex h-10 items-stretch" dir="ltr">
                                      <span className="font-code flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                        {subnetPrefix}
                                      </span>
                                      <input
                                        type="text"
                                        dir="ltr"
                                        maxLength={3}
                                        value={lastOctet}
                                        onChange={(e) => setLastOctet(normalizeLastOctet(e.target.value))}
                                        placeholder="1..254"
                                        className="input-field font-code min-w-0 flex-1 rounded-r-lg px-2.5 text-center text-sm font-bold"
                                      />
                                    </div>
                                  )}
                                </div>

                                {showSecondaryIp && (
                                  <div>
                                    <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                      <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200">
                                        آدرس IP شعبه ادغامی
                                      </label>
                                      {secondarySubnetPrefix && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setFullSecondaryIpMode((prev) => {
                                              const next = !prev;
                                              if (next && !form.secondaryIpAddress && secondaryLastOctet) {
                                                setForm((f) => ({
                                                  ...f,
                                                  secondaryIpAddress: composeIpAddress(
                                                    secondarySubnetPrefix,
                                                    secondaryLastOctet
                                                  ),
                                                }));
                                              }
                                              return next;
                                            });
                                          }}
                                          className="text-[11px] font-semibold leading-none text-[var(--tamin-primary)] hover:underline whitespace-nowrap"
                                        >
                                          {fullSecondaryIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                                        </button>
                                      )}
                                    </div>
                                    {fullSecondaryIpMode || !secondarySubnetPrefix ? (
                                      <input
                                        type="text"
                                        dir="ltr"
                                        value={form.secondaryIpAddress || ''}
                                        onChange={(e) =>
                                          setForm({ ...form, secondaryIpAddress: toEnglishDigits(e.target.value) })
                                        }
                                        placeholder="172.31.14.88"
                                        className="input-field font-code h-10 w-full rounded-lg px-3 text-left text-sm font-semibold"
                                      />
                                    ) : (
                                      <div className="flex h-10 items-stretch" dir="ltr">
                                        <span className="font-code flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                          {secondarySubnetPrefix}
                                        </span>
                                        <input
                                          type="text"
                                          dir="ltr"
                                          maxLength={3}
                                          value={secondaryLastOctet}
                                          onChange={(e) => setSecondaryLastOctet(normalizeLastOctet(e.target.value))}
                                          placeholder="1..254"
                                          className="input-field font-code min-w-0 flex-1 rounded-r-lg px-2.5 text-center text-sm font-bold"
                                        />
                                      </div>
                                    )}
                                  </div>
                                )}

                                <div>
                                  <div className="mb-2 flex h-5 items-center justify-between gap-2">
                                    <label className="text-xs font-semibold leading-none text-slate-700 dark:text-slate-200">
                                      نود پچ‌پنل
                                    </label>
                                  </div>
                                  {renderNodeSelect()}
                                </div>
                              </div>
                            )}

                            {sharedCompanionNote && (
                              <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-200">
                                {sharedCompanionNote}
                              </div>
                            )}
                          </div>
                        );
                      })()
                    )}
                  </div>
                  );
                })()}

                {/* STAGE 4: Assignment, Location & Notes */}
                {formStep === 4 && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-slate-100">
                          همکار تحویل‌گیرنده
                          {(form.status === 'فعال - تحویل' ||
                            (Boolean(form.isNetworkEnabled) && Boolean((form.networkNode || '').trim()))) && (
                            <span className="mr-1 text-red-600">*</span>
                          )}
                        </label>
                        <button
                          type="button"
                          onClick={() => setEmpPickerTarget('form')}
                          className={`input-field flex h-10 w-full items-center justify-between rounded-lg px-3.5 text-right text-sm ${
                            Boolean(form.isNetworkEnabled) &&
                            Boolean((form.networkNode || '').trim()) &&
                            !form.currentEmployeeId &&
                            !(form.currentEmployeeName || '').trim()
                              ? 'border-amber-400 ring-1 ring-amber-300/60'
                              : ''
                          }`}
                        >
                          <span className={form.currentEmployeeName ? 'font-medium' : 'text-slate-400'}>
                            {form.currentEmployeeName || 'انتخاب همکار با جستجو...'}
                          </span>
                          <UserSearch className="h-4 w-4 text-slate-400" />
                        </button>
                        {Boolean(form.isNetworkEnabled) &&
                          Boolean((form.networkNode || '').trim()) &&
                          !form.currentEmployeeId &&
                          !(form.currentEmployeeName || '').trim() && (
                            <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                              تجهیز متصل به نود شبکه حتماً باید دارای همکار تحویل‌گیرنده باشد.
                            </p>
                          )}
                      </div>

                      <div>
                        <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-slate-100">
                          واحد / اتاق محل استقرار
                        </label>
                        <select
                          value={form.currentLocationName || ''}
                          onChange={(e) => setForm({ ...form, currentLocationName: e.target.value })}
                          className="input-field h-10 w-full rounded-lg px-3 text-sm"
                        >
                          <option value="">— انتخاب واحد یا اتاق —</option>
                          {locations.map((loc) => (
                            <option key={loc.id} value={loc.name}>
                              {loc.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-5 dark:border-slate-800/80">
                      <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-slate-100">
                        توضیحات تکمیلی
                      </label>
                      <textarea
                        rows={3}
                        value={form.notes || ''}
                        onChange={(e) => setForm({ ...form, notes: e.target.value })}
                        placeholder="توضیحات تکمیلی، وضعیت گارانتی یا متعلقات..."
                        className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </DesktopModal>

      {/* Transfer Modal (Exhaustive Network / Node / IP / Hostname / VoIP Management) */}
      <DesktopModal
        open={Boolean(transferAsset)}
        title="تحویل و جابجایی تجهیز"
        subtitle={
          transferAsset ? (
            <>
              <span className="font-code">{transferAsset.assetCode}</span> · {buildAssetDisplayTitle(transferAsset)}
            </>
          ) : undefined
        }
        onClose={() => setTransferAsset(null)}
        maxWidthClass="max-w-2xl"
        onSubmit={handleConfirmTransfer}
        footer={
          <>
            <button
              type="button"
              onClick={() => setTransferAsset(null)}
              className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
            >
              انصراف
            </button>
            <button type="submit" disabled={saving} className="btn-primary h-9 rounded-lg px-5 text-xs font-semibold">
              {saving ? 'در حال ثبت...' : 'ثبت انتقال و به‌روزرسانی'}
            </button>
          </>
        }
      >
        {transferAsset && (() => {
          const isNetworked = transferAsset.isNetworkEnabled === 1;
          const isStorageDest = transferForm.status === 'موجود در انبار' || transferForm.status === 'اسقاطی';
          const showHostField = supportsHostName(transferAsset.category, transferAsset.computerType);
          const showVoipField = isVoipPhoneCategory(transferAsset.category, transferAsset.computerType);
          const showSecondaryIp =
            supportsDualIp(transferAsset.category, transferAsset.computerType) && Boolean(secondarySubnetPrefix);
          const selectedDestEmp = transferForm.toEmployeeId ? employeeById.get(transferForm.toEmployeeId) : undefined;
          const statusSpecificReasons =
            TRANSFER_REASONS_BY_STATUS[transferForm.status] || TRANSFER_REASONS_BY_STATUS['فعال - تحویل'];
          const allOtherStatusReasons = new Set(
            Object.entries(TRANSFER_REASONS_BY_STATUS)
              .filter(([st]) => st !== transferForm.status)
              .flatMap(([, list]) => list)
          );
          const customReasons = transferReasons.filter(
            (r) => !allOtherStatusReasons.has(r) && !statusSpecificReasons.includes(r) && r !== 'ارسال جهت تعمیر'
          );
          const filteredTransferReasons = mergeUniqueCaseInsensitive(statusSpecificReasons, customReasons);

          return (
            <div className="space-y-4">
              {/* Current Asset Snapshot */}
              <div className="surface-subtle grid grid-cols-2 gap-3 rounded-xl px-4 py-3 text-right text-xs sm:grid-cols-4">
                <div className="min-w-0 text-right">
                  <div className="text-[11px] text-slate-500">تحویل‌گیرنده فعلی</div>
                  <div className="mt-1 truncate font-semibold text-slate-800 dark:text-slate-100">
                    {transferAsset.currentEmployeeName || 'انبار فناوری اطلاعات'}
                  </div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] text-slate-500">واحد / اتاق فعلی</div>
                  <div className="mt-1 truncate font-semibold text-slate-800 dark:text-slate-100">
                    {transferAsset.currentLocationName || '—'}
                  </div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] text-slate-500">نود شبکه فعلی</div>
                  <div className="mt-1 truncate font-bold text-[var(--tamin-primary)]">
                    <span className="font-code inline-block" dir="ltr">
                      {transferAsset.networkNode || '—'}
                    </span>
                  </div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] text-slate-500">IP فعلی</div>
                  <div className="mt-1 truncate font-semibold text-slate-800 dark:text-slate-100">
                    <span className="font-code inline-block" dir="ltr">
                      {transferAsset.ipAddress ? formatIpDisplay(transferAsset.ipAddress) : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Return to Storage Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                  آیا تجهیز به انبار فناوری اطلاعات برمی‌گردد؟
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTransferForm((prev) => ({
                      ...prev,
                      toEmployeeId: null,
                      toEmployeeName: '',
                      toLocation: 'انبار فناوری اطلاعات',
                      transferReason: 'عودت به انبار فناوری اطلاعات',
                      status: 'موجود در انبار',
                      nodeAction: 'RELEASE',
                      newNetworkNode: '',
                      clearNetworkOnStorage: true,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  عودت به انبار فناوری اطلاعات
                </button>
              </div>

              {/* Section 1: Destination Custodian & Status */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    تحویل‌گیرنده جدید
                  </label>
                  <button
                    type="button"
                    disabled={isStorageDest}
                    onClick={() => setEmpPickerTarget('transfer')}
                    className="input-field flex h-[38px] w-full items-center justify-between rounded-lg px-3.5 text-right text-sm disabled:opacity-55"
                  >
                    <span className={transferForm.toEmployeeName && !isStorageDest ? 'font-medium' : 'text-slate-400'}>
                      {isStorageDest
                        ? 'انبار / بدون تحویل‌گیرنده'
                        : transferForm.toEmployeeName || 'انتخاب همکار با جستجو...'}
                    </span>
                    <UserSearch className="h-4 w-4 text-slate-400" />
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    واحد / اتاق مقصد
                  </label>
                  <select
                    value={transferForm.toLocation}
                    onChange={(e) => setTransferForm({ ...transferForm, toLocation: e.target.value })}
                    className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
                  >
                    <option value="">— انتخاب واحد یا اتاق —</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">وضعیت جدید</label>
                  <select
                    value={
                      TRANSFER_STATUSES.includes(transferForm.status as (typeof TRANSFER_STATUSES)[number])
                        ? transferForm.status
                        : 'فعال - تحویل'
                    }
                    onChange={(e) => {
                      const nextStatus = e.target.value;
                      const nextIsStorage = nextStatus === 'موجود در انبار' || nextStatus === 'اسقاطی';
                      const defaultReason =
                        (TRANSFER_REASONS_BY_STATUS[nextStatus] && TRANSFER_REASONS_BY_STATUS[nextStatus][0]) ||
                        'جابجایی بین واحدها';
                      setTransferForm((prev) => ({
                        ...prev,
                        status: nextStatus,
                        transferReason: defaultReason,
                        ...(nextIsStorage
                          ? {
                              toEmployeeId: null,
                              toEmployeeName: '',
                              toLocation: prev.toLocation || 'انبار فناوری اطلاعات',
                              nodeAction: 'RELEASE' as TransferNodeAction,
                              newNetworkNode: '',
                              clearNetworkOnStorage: true,
                            }
                          : {
                              nodeAction: transferAsset.networkNode ? prev.nodeAction : 'RELEASE',
                            }),
                      }));
                    }}
                    className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
                  >
                    {TRANSFER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    شماره سند یا صورتجلسه
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={transferForm.documentNumber}
                    onChange={(e) => setTransferForm({ ...transferForm, documentNumber: toEnglishDigits(e.target.value) })}
                    placeholder="اختیاری"
                    className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">علت انتقال</label>
                  <ComboInput
                    value={transferForm.transferReason}
                    onChange={(val) => setTransferForm({ ...transferForm, transferReason: val })}
                    onCreateOption={(val) => persistCustomOption('TRANSFER_REASON', 'ALL', val, 'علل انتقال')}
                    options={filteredTransferReasons}
                  />
                </div>
              </div>

              {/* Section 2: Exhaustive Network & Connection Lifecycle */}
              {isNetworked && (
                <div className="space-y-3.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <Network className="h-4 w-4 text-[var(--tamin-primary)]" />
                      <span>وضعیت نود شبکه، آدرس IP و شناسه پس از انتقال</span>
                    </div>
                    {transferAsset.networkNode && (
                      <span className="font-code text-[11px] text-slate-500" dir="ltr">
                        نود فعلی: {transferAsset.networkNode}
                      </span>
                    )}
                  </div>

                  {isStorageDest ? (
                    <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
                      <p className="leading-6 text-amber-900 dark:text-amber-200">
                        {transferAsset.networkNode
                          ? `با انتقال به «${transferForm.status}»، اتصال این تجهیز از نود ${transferAsset.networkNode} به‌صورت خودکار آزاد می‌شود. در صورت وجود تجهیز عبوری (Pass-Through) روی همین پورت، اتصال دستگاه دیگر دست‌نخورده باقی می‌ماند.`
                          : `این تجهیز در حال حاضر به نود شبکه متصل نیست و در وضعیت «${transferForm.status}» قرار می‌گیرد.`}
                      </p>
                      <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={transferForm.clearNetworkOnStorage}
                          onChange={(e) =>
                            setTransferForm((prev) => ({ ...prev, clearNetworkOnStorage: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-slate-300 text-[var(--tamin-primary)]"
                        />
                        <span>پاکسازی آدرس IP، نام کامپیوتر در دامنه و شماره داخلی برای جلوگیری از تداخل شبکه</span>
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-3.5">

                      {/* Node Action 3-Way Choice */}
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                          تعیین تکلیف نود شبکه (پچ‌پنل)
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              {
                                value: 'KEEP' as TransferNodeAction,
                                label: 'حفظ نود فعلی',
                                desc: transferAsset.networkNode ? `ماندگار روی ${transferAsset.networkNode}` : 'نود فعلی ندارد',
                                disabled: !transferAsset.networkNode,
                              },
                              {
                                value: 'MOVE' as TransferNodeAction,
                                label: 'انتقال به نود جدید',
                                desc: 'آزادسازی قبلی و اتصال جدید',
                                disabled: false,
                              },
                              {
                                value: 'RELEASE' as TransferNodeAction,
                                label: 'آزادسازی نود قبلی',
                                desc: 'بدون اتصال به پورت پچ‌پنل',
                                disabled: false,
                              },
                            ] as const
                          ).map((opt) => {
                            const active = transferForm.nodeAction === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={opt.disabled}
                                onClick={() =>
                                  setTransferForm((prev) => ({
                                    ...prev,
                                    nodeAction: opt.value,
                                    newNetworkNode: opt.value === 'MOVE' ? prev.newNetworkNode : '',
                                  }))
                                }
                                className={`rounded-lg border px-2.5 py-2 text-right transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                                  active
                                    ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200'
                                }`}
                              >
                                <div className="text-xs font-bold">{opt.label}</div>
                                <div className="mt-0.5 truncate text-[10px] opacity-80">{opt.desc}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {transferForm.nodeAction === 'MOVE' && (
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                            انتخاب نود شبکه مقصد <span className="text-red-600">*</span>
                          </label>
                          <select
                            value={transferForm.newNetworkNode}
                            onChange={(e) => setTransferForm((prev) => ({ ...prev, newNetworkNode: e.target.value }))}
                            className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                            required
                          >
                            <option value="">— انتخاب پورت آزاد یا عبوری —</option>
                            {transferSelectableNodes.map((n) => {
                              const isPassThroughCandidate = Boolean(n.connectedAssetId);
                              return (
                                <option key={n.id} value={n.nodeCode}>
                                  {n.nodeCode}
                                  {n.rackLocation ? ` (${n.rackLocation})` : ''}
                                  {isPassThroughCandidate
                                    ? ` · عبوری از کامپیوتر (${n.connectedDeviceTitle || 'فعال'})`
                                    : ` · ${n.status}`}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}

                      {/* IP Configuration */}
                      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                        <div>
                          <div className="mb-1.5 flex min-h-[26px] items-center justify-between gap-2">
                            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                              آدرس IP جدید
                            </label>
                            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800">
                              <button
                                type="button"
                                onClick={() => setTransferForm((prev) => ({ ...prev, ipMode: 'STATIC' }))}
                                className={`rounded px-2 py-0.5 font-semibold ${
                                  transferForm.ipMode === 'STATIC'
                                    ? 'bg-white text-[var(--tamin-primary)] shadow-xs dark:bg-slate-900'
                                    : 'text-slate-500'
                                }`}
                              >
                                Static
                              </button>
                              <button
                                type="button"
                                onClick={() => setTransferForm((prev) => ({ ...prev, ipMode: 'DHCP' }))}
                                className={`rounded px-2 py-0.5 font-semibold ${
                                  transferForm.ipMode === 'DHCP'
                                    ? 'bg-white text-[var(--tamin-primary)] shadow-xs dark:bg-slate-900'
                                    : 'text-slate-500'
                                }`}
                              >
                                DHCP
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            dir="ltr"
                            value={transferForm.ipAddress}
                            onChange={(e) =>
                              setTransferForm((prev) => ({
                                ...prev,
                                ipAddress: toEnglishDigits(e.target.value),
                              }))
                            }
                            placeholder={
                              transferForm.ipMode === 'DHCP'
                                ? `اختیاری (مثلاً ${subnetPrefix}67)`
                                : `${subnetPrefix}120`
                            }
                            className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                          />
                        </div>

                        {showSecondaryIp && (
                          <div>
                            <div className="mb-1.5 flex min-h-[26px] items-center justify-between gap-2">
                              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                آدرس IP دوم (شعبه ادغامی)
                              </label>
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              value={transferForm.secondaryIpAddress}
                              onChange={(e) =>
                                setTransferForm((prev) => ({
                                  ...prev,
                                  secondaryIpAddress: toEnglishDigits(e.target.value),
                                }))
                              }
                              placeholder={`${secondarySubnetPrefix}120`}
                              className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                            />
                          </div>
                        )}

                        {showHostField && (
                          <div className={showSecondaryIp ? 'sm:col-span-2' : ''}>
                            <div className="mb-1.5 flex min-h-[26px] items-center justify-between gap-2">
                              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                نام کامپیوتر در دامنه
                              </label>
                              {selectedDestEmp?.nationalCode && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTransferForm((prev) => ({
                                      ...prev,
                                      hostName: normalizeHostName(`WS-${selectedDestEmp.nationalCode}`),
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  تکمیل با کد ملی
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              value={transferForm.hostName}
                              onChange={(e) =>
                                setTransferForm((prev) => ({
                                  ...prev,
                                  hostName: toEnglishDigits(e.target.value).toUpperCase(),
                                }))
                              }
                              placeholder="WS-کدملی"
                              className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                            />
                          </div>
                        )}

                        {showVoipField && (
                          <div>
                            <div className="mb-1.5 flex min-h-[26px] items-center justify-between gap-2">
                              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                شماره داخلی تلفن (VoIP)
                              </label>
                              {selectedDestEmp?.extensionNumber && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTransferForm((prev) => ({
                                      ...prev,
                                      voipExtension: toEnglishDigits(selectedDestEmp.extensionNumber),
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                                >
                                  <Phone className="h-3 w-3" />
                                  تکمیل از پروفایل همکار
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              value={transferForm.voipExtension}
                              onChange={(e) =>
                                setTransferForm((prev) => ({
                                  ...prev,
                                  voipExtension: toEnglishDigits(e.target.value),
                                }))
                              }
                              placeholder="مثلاً 104"
                              className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </DesktopModal>

      {/* Unified Asset Timeline Modal (Transfers + Maintenance Logs) */}
      <DesktopModal
        open={Boolean(historyAsset)}
        title="تایم‌لاین یکپارچه تجهیز (تحویل و تعمیرات)"
        subtitle={
          historyAsset ? (
            isUnlabeledAsset(historyAsset) ? (
              <>
                فاقد برچسب اموال (<span className="font-code">{historyAsset.assetCode}</span>) | {historyAsset.status} · {buildAssetDisplayTitle(historyAsset)}
              </>
            ) : (
              <>
                <span className="font-code">{historyAsset.assetCode}</span> | {historyAsset.status} · {buildAssetDisplayTitle(historyAsset)}
              </>
            )
          ) : undefined
        }
        onClose={() => setHistoryAsset(null)}
        maxWidthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => setHistoryAsset(null)}
            className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
          >
            بستن
          </button>
        }
      >
        {historyAsset && (
          <div className="surface-subtle mb-4 grid grid-cols-2 gap-3.5 rounded-xl px-4 py-3 text-right text-xs sm:grid-cols-4">
            <div className="min-w-0 text-right">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">وضعیت برچسب اموال</div>
              <div className="mt-1">
                {isUnlabeledAsset(historyAsset) ? (
                  <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    فاقد برچسب
                  </span>
                ) : (
                  <span className="inline-block rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    دارای برچسب
                  </span>
                )}
              </div>
            </div>
            <div className="min-w-0 text-right">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isUnlabeledAsset(historyAsset) ? 'شناسه داخلی' : 'کد اموال'}
              </div>
              <div className="mt-1 truncate font-bold text-slate-800 dark:text-slate-100">
                <span className="font-code inline-block" dir="ltr">
                  {historyAsset.assetCode}
                </span>
              </div>
            </div>
            {historyAsset.secondaryIpAddress && supportsDualIp(historyAsset.category, historyAsset.computerType) ? (
              <>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">IP شعبه اصلی</div>
                  <div className="mt-1 truncate font-bold text-slate-800 dark:text-slate-100">
                    <span className="font-code inline-block" dir="ltr">
                      {historyAsset.ipAddress ? formatIpDisplay(historyAsset.ipAddress) : '—'}
                    </span>
                  </div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">IP شعبه ادغامی</div>
                  <div className="mt-1 truncate font-bold text-[var(--tamin-primary)]">
                    <span className="font-code inline-block" dir="ltr">
                      {historyAsset.secondaryIpAddress}
                    </span>
                  </div>
                </div>
              </>
            ) : historyAsset.ipAddress ? (
              <div className="min-w-0 text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">آدرس IP</div>
                <div className="mt-1 truncate font-bold text-slate-800 dark:text-slate-100">
                  <span className="font-code inline-block" dir="ltr">
                    {formatIpDisplay(historyAsset.ipAddress)}
                  </span>
                </div>
              </div>
            ) : null}
            {historyAsset.networkNode && (
              <div className="min-w-0 text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">نود شبکه</div>
                <div className="mt-1 truncate font-bold text-[var(--tamin-primary)]">
                  <span className="font-code inline-block" dir="ltr">
                    {historyAsset.networkNode}
                  </span>
                </div>
              </div>
            )}
            {historyAsset.voipExtension && (
              <div className="min-w-0 text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">داخلی VoIP</div>
                <div className="mt-1 truncate font-bold text-slate-800 dark:text-slate-100">
                  <span className="font-code inline-block" dir="ltr">
                    {historyAsset.voipExtension}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
        {/* Quick Service Log Inline Adder */}
        {historyAsset && (
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                رویدادهای ثبت‌شده (نقل‌وانتقال، تیکت تعمیرات و سرویس دوره‌ای)
              </span>
              <button
                type="button"
                onClick={() => setQuickLogOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ClipboardList className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
                {quickLogOpen ? 'بستن فرم سرویس' : 'ثبت سریع لاگ سرویس دوره‌ای'}
              </button>
            </div>
            {quickLogOpen && (
              <form
                onSubmit={handleCreateQuickServiceLog}
                className="surface-subtle mt-3 space-y-3 rounded-xl p-3.5"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      عنوان اقدام سرویس <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={quickLogForm.actionTitle}
                      onChange={(e) => setQuickLogForm((p) => ({ ...p, actionTitle: e.target.value }))}
                      placeholder="مثلاً سرویس دوره‌ای، گردگیری، تعویض خمیر سیلیکون"
                      className="input-field h-9 w-full rounded-lg px-3 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">کارشناس انجام‌دهنده</label>
                    <input
                      type="text"
                      value={quickLogForm.technicianName}
                      onChange={(e) => setQuickLogForm((p) => ({ ...p, technicianName: e.target.value }))}
                      placeholder="مسئول فناوری اطلاعات"
                      className="input-field h-9 w-full rounded-lg px-3 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">توضیحات فنی</label>
                  <input
                    type="text"
                    value={quickLogForm.notes}
                    onChange={(e) => setQuickLogForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="جزئیات سرویس یا قطعات مصرف‌شده..."
                    className="input-field h-9 w-full rounded-lg px-3 text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary h-8 rounded-lg px-4 text-xs font-semibold"
                  >
                    {saving ? 'در حال ثبت...' : 'ذخیره لاگ سرویس'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
        {(() => {
          const assetTickets = historyAsset
            ? tickets.filter(
                (tk) => tk.assetId === historyAsset.id || (tk.assetCode && tk.assetCode === historyAsset.assetCode)
              )
            : [];
          const ticketIdSet = new Set(assetTickets.map((tk) => tk.id));
          const ticketNumberSet = new Set(
            assetTickets.map((tk) => tk.ticketNumber.trim().toLowerCase()).filter(Boolean)
          );
          // Only render standalone periodic service logs in timeline; ticket-linked audit logs are merged inside each ticket row so no ticket appears twice!
          const standaloneServiceLogs = assetMaintLogs.filter((lg) => {
            if (lg.ticketId && ticketIdSet.has(lg.ticketId)) return false;
            if (lg.ticketNumber && ticketNumberSet.has(lg.ticketNumber.trim().toLowerCase())) return false;
            if (lg.ticketId != null) return false;
            return true;
          });

          const timelineEvents = [
            ...assetTransfers.map((tr) => ({
              key: `tr-${tr.id}`,
              type: 'transfer' as const,
              date: tr.transferDate,
              badge: 'تحویل و جابجایی',
              title: `${tr.fromEmployeeName || tr.fromLocation || 'انبار'} ← ${tr.toEmployeeName || tr.toLocation || 'انبار'}`,
              sub: [tr.toLocation, tr.transferReason, tr.documentNumber ? `سند ${toPersianDigits(tr.documentNumber)}` : '']
                .filter(Boolean)
                .join(' · '),
            })),
            ...assetTickets.map((tk) => {
              const linkedLogs = assetMaintLogs
                .filter(
                  (lg) =>
                    lg.ticketId === tk.id ||
                    (lg.ticketNumber && lg.ticketNumber.trim().toLowerCase() === tk.ticketNumber.trim().toLowerCase())
                )
                .sort((a, b) => b.loggedAt - a.loggedAt);
              const latestLog = linkedLogs[0];
              return {
                key: `tk-${tk.id}`,
                type: 'ticket' as const,
                date: tk.returnDate || latestLog?.loggedAt || tk.sentDate,
                badge: `تیکت تعمیرات (${tk.status})`,
                title: `${tk.ticketNumber} — ${tk.issueDescription}`,
                sub: [
                  tk.repairType,
                  tk.repairLocation,
                  tk.vendorOrServiceCenter,
                  latestLog?.technicianName ? `کارشناس: ${latestLog.technicianName}` : '',
                  tk.solutionNotes ? `نتیجه: ${tk.solutionNotes}` : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
              };
            }),
            ...standaloneServiceLogs.map((lg) => ({
              key: `lg-${lg.id}`,
              type: 'maintenance' as const,
              date: lg.loggedAt,
              badge: 'سرویس دوره‌ای',
              title: lg.actionTitle,
              sub: [lg.technicianName, lg.partsUsed ? `قطعه: ${lg.partsUsed}` : '', lg.notes]
                .filter(Boolean)
                .join(' · '),
            })),
          ].sort((a, b) => b.date - a.date);

          if (timelineEvents.length === 0) {
            return <p className="py-8 text-center text-sm text-slate-500">سابقه‌ای برای این تجهیز ثبت نشده است.</p>;
          }
          return (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {timelineEvents.map((ev) => (
                <div key={ev.key} className="flex items-start gap-3 py-3 text-sm">
                  <div
                    className={`mt-0.5 shrink-0 rounded-lg p-1.5 ${
                      ev.type === 'ticket'
                        ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                        : ev.type === 'maintenance'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                    }`}
                  >
                    {ev.type === 'ticket' ? (
                      <Wrench className="h-3.5 w-3.5" />
                    ) : ev.type === 'maintenance' ? (
                      <ClipboardList className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold">{ev.badge}</span>
                      <span>{formatJalali(ev.date)}</span>
                    </div>
                    <div className="mt-1 font-medium">{ev.title}</div>
                    {ev.sub && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{ev.sub}</div>}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </DesktopModal>

      {/* Searchable Employee Picker */}
      <EmployeePickerModal
        open={empPickerTarget !== null}
        employees={employees}
        selectedEmployeeId={empPickerTarget === 'form' ? form.currentEmployeeId : transferForm.toEmployeeId}
        onSelect={(emp) => {
          if (empPickerTarget === 'form') {
            setForm((prev) => ({
              ...prev,
              currentEmployeeId: emp ? emp.id : null,
              currentEmployeeName: emp ? emp.fullName : '',
              currentLocationName: emp?.defaultLocation || prev.currentLocationName,
              status: emp
                ? prev.status === 'موجود در انبار' || prev.status === 'اسقاطی'
                  ? 'فعال - تحویل'
                  : prev.status
                : prev.status === 'فعال - تحویل'
                  ? 'موجود در انبار'
                  : prev.status,
            }));
          } else if (empPickerTarget === 'transfer') {
            setTransferForm((prev) => {
              const changedEmp = emp && transferAsset && emp.id !== transferAsset.currentEmployeeId;
              const nextHostName =
                emp &&
                transferAsset &&
                supportsHostName(transferAsset.category, transferAsset.computerType) &&
                emp.nationalCode
                  ? normalizeHostName(`WS-${emp.nationalCode}`)
                  : prev.hostName;
              const nextVoipExt =
                emp &&
                transferAsset &&
                isVoipPhoneCategory(transferAsset.category, transferAsset.computerType) &&
                emp.extensionNumber
                  ? toEnglishDigits(emp.extensionNumber)
                  : prev.voipExtension;
              return {
                ...prev,
                toEmployeeId: emp ? emp.id : null,
                toEmployeeName: emp ? emp.fullName : '',
                toLocation: emp?.defaultLocation || prev.toLocation,
                status: emp ? 'فعال - تحویل' : 'موجود در انبار',
                hostName: nextHostName,
                voipExtension: nextVoipExt,
                nodeAction: !emp
                  ? 'RELEASE'
                  : changedEmp && transferAsset?.networkNode
                  ? 'MOVE'
                  : prev.nodeAction,
              };
            });
          }
        }}
        onClose={() => setEmpPickerTarget(null)}
      />

      {/* Read-Only Asset Details Modal */}
      <DesktopModal
        open={Boolean(viewingAsset)}
        title={
          viewingAsset ? (
            <span className="inline-flex items-center gap-2">
              <span>جزئیات تجهیز</span>
              <span className="font-code text-sm text-[var(--tamin-primary)]">{viewingAsset.assetCode}</span>
            </span>
          ) : (
            'جزئیات تجهیز'
          )
        }
        subtitle={viewingAsset ? buildAssetDisplayTitle(viewingAsset) : undefined}
        onClose={() => setViewingAsset(null)}
        maxWidthClass="max-w-2xl"
        footer={
          viewingAsset && (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = viewingAsset;
                  setViewingAsset(null);
                  openHistoryModal(target);
                }}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
              >
                <History className="h-3.5 w-3.5" />
                سابقه و سرویس
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingAsset;
                  setViewingAsset(null);
                  openTransferModal(target);
                }}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                تحویل و جابجایی
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingAsset;
                  setViewingAsset(null);
                  openEditForm(target);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Pencil className="h-3.5 w-3.5" />
                ویرایش مشخصات
              </button>
            </>
          )
        }
      >
        {viewingAsset && (() => {
          const isCaseView = viewingAsset.category === 'کامپیوتر' && viewingAsset.computerType === 'کیس';
          const linkedNode = viewingAsset.networkNode
            ? nodes.find((n) => n.nodeCode.toUpperCase() === viewingAsset.networkNode.trim().toUpperCase())
            : undefined;
          const sharedVoip =
            linkedNode && linkedNode.voipAssetId && linkedNode.voipAssetId !== viewingAsset.id
              ? assets.find((a) => a.id === linkedNode.voipAssetId)
              : undefined;
          const sharedPc =
            linkedNode && isVoipPhoneCategory(viewingAsset.category, viewingAsset.computerType) && linkedNode.connectedAssetId && linkedNode.connectedAssetId !== viewingAsset.id
              ? assets.find((a) => a.id === linkedNode.connectedAssetId)
              : undefined;
          const effectiveExt = resolveAssetVoipExt(viewingAsset);
          const optIp = extractDhcpOptionalIp(viewingAsset.ipAddress);

          const specItems: Array<{ label: string; value: string; mono?: boolean }> = [
            { label: 'دسته‌بندی', value: viewingAsset.computerType ? `${viewingAsset.category} · ${viewingAsset.computerType}` : viewingAsset.category },
            ...(isCaseView
              ? [
                  { label: 'برند کیس', value: viewingAsset.caseName || '—', mono: true },
                  { label: 'مادربورد', value: viewingAsset.motherboard || '—', mono: true },
                ]
              : [
                  { label: 'برند', value: viewingAsset.brand || '—', mono: true },
                  { label: 'مدل', value: viewingAsset.model || '—', mono: true },
                ]),
            ...(viewingAsset.cpuType
              ? [{ label: 'پردازنده', value: [viewingAsset.cpuType, viewingAsset.cpuSeries].filter(Boolean).join(' '), mono: true }]
              : []),
            ...(viewingAsset.ramSize ? [{ label: 'حافظه رم', value: viewingAsset.ramSize, mono: true }] : []),
            ...(viewingAsset.storageDetails ? [{ label: 'حافظه ذخیره‌سازی', value: viewingAsset.storageDetails, mono: true }] : []),
            ...(viewingAsset.screenSize ? [{ label: 'سایز نمایشگر', value: isolateLtr(viewingAsset.screenSize), mono: true }] : []),
            ...(viewingAsset.powerRating ? [{ label: 'توان یو‌پی‌اس', value: viewingAsset.powerRating, mono: true }] : []),
            ...(viewingAsset.serialNumber ? [{ label: 'شماره سریال', value: viewingAsset.serialNumber, mono: true }] : []),
            ...(isVoipPhoneCategory(viewingAsset.category, viewingAsset.computerType) && effectiveExt
              ? [{ label: 'شماره داخلی فعال', value: toPersianDigits(effectiveExt), mono: true }]
              : []),
          ];

          return (
            <div className="space-y-4">
              {/* Custody & Status */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="surface-subtle rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">همکار تحویل‌گیرنده</div>
                  <div className="mt-0.5 text-sm font-semibold">{viewingAsset.currentEmployeeName || 'بدون تحویل‌گیرنده'}</div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {viewingAsset.currentLocationName || '—'}
                    {viewingAsset.assignedDate ? ` · تحویل ${formatJalali(viewingAsset.assignedDate)}` : ''}
                  </div>
                </div>
                <div className="surface-subtle rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">وضعیت فعلی و برچسب اموال</div>
                  <div className={`mt-0.5 text-sm font-bold ${statusColorClass(viewingAsset.status)}`}>
                    {viewingAsset.status}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isUnlabeledAsset(viewingAsset) ? 'فاقد برچسب اموال (شناسه داخلی)' : 'دارای برچسب اموال رسمی'}
                  </div>
                </div>
              </div>

              {/* Network Block */}
              {(viewingAsset.isNetworkEnabled || viewingAsset.networkNode || viewingAsset.ipAddress || viewingAsset.hostName) && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-900/40 space-y-2">
                  <div className="text-xs font-bold text-[var(--tamin-primary)]">اطلاعات شبکه و اتصال</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    {viewingAsset.networkNode && (
                      <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                        <span className="text-slate-500">نود پچ‌پنل</span>
                        <span className="font-code font-bold text-[var(--tamin-primary)]">{viewingAsset.networkNode}</span>
                      </div>
                    )}
                    {viewingAsset.hostName && (
                      <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                        <span className="text-slate-500">نام کامپیوتر در دامنه</span>
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <span className="font-code font-bold">{viewingAsset.hostName}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(viewingAsset.hostName || '');
                              onToast(`نام کامپیوتر ${viewingAsset.hostName} کپی شد.`);
                            }}
                            className="rounded p-0.5 text-slate-400 hover:text-[var(--tamin-primary)]"
                            title="کپی"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                    {viewingAsset.ipAddress && (
                      <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                        <span className="text-slate-500">آدرس IP</span>
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <span className={`font-code font-bold ${isDhcpIp(viewingAsset.ipAddress) ? 'text-teal-700 dark:text-teal-400' : ''}`}>
                            {formatIpDisplay(viewingAsset.ipAddress)}
                          </span>
                          {optIp && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(optIp);
                                onToast(`آدرس ${optIp} کپی شد.`);
                              }}
                              className="rounded p-0.5 text-slate-400 hover:text-[var(--tamin-primary)]"
                              title="کپی IP"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {viewingAsset.secondaryIpAddress && !isDhcpIp(viewingAsset.ipAddress) && (
                      <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                        <span className="text-slate-500">IP شعبه ادغامی</span>
                        <span className="font-code font-bold text-[var(--tamin-primary)]" dir="ltr">
                          {viewingAsset.secondaryIpAddress}
                        </span>
                      </div>
                    )}
                  </div>
                  {sharedVoip && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200/80 bg-teal-50/70 px-3 py-2 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-teal-200">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Phone className="h-3.5 w-3.5" />
                        تلفن VoIP هم‌نود: {buildAssetShortModelTitle(sharedVoip)}
                      </span>
                      <span className="font-code font-bold" dir="ltr">
                        {formatIpDisplay(sharedVoip.ipAddress || 'DHCP')}
                      </span>
                    </div>
                  )}
                  {sharedPc && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
                      <span className="font-semibold">
                        تجهیز متصل به پورت PC این تلفن: {buildAssetDisplayTitle(sharedPc)}
                      </span>
                      <span className="font-code font-bold" dir="ltr">
                        {sharedPc.hostName || formatIpDisplay(sharedPc.ipAddress)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Technical Specs Grid */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {specItems.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                    <span className={item.mono ? 'font-code font-semibold' : 'font-semibold'} dir={item.mono ? 'ltr' : 'rtl'}>
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>

              {viewingAsset.notes && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/40">
                  <div className="mb-1 font-semibold text-slate-500 dark:text-slate-400">توضیحات</div>
                  <p className="whitespace-pre-wrap leading-6 text-slate-700 dark:text-slate-200">{viewingAsset.notes}</p>
                </div>
              )}
            </div>
          );
        })()}
      </DesktopModal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف تجهیز از سامانه"
        message={
          deleteTarget
            ? `آیا از حذف تجهیز با کد اموال ${deleteTarget.assetCode} مطمئن هستید؟ این عملیات قابل بازگشت نیست.`
            : ''
        }
        confirmLabel="حذف قطعی"
        loading={saving}
        onConfirm={handleDeleteAsset}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
