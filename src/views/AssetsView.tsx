import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  History,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  Tag,
  Trash2,
  UserSearch,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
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
  type Branch,
  type ConfigOption,
  type Employee,
  type LocationItem,
  type MaintenanceLog,
  type MaintenanceTicket,
  type NetworkNode,
} from '../types/taminnet';
import {
  buildAssetDisplayTitle,
  buildAssetSpecSummary,
  composeIpAddress,
  extractLastOctet,
  isNetworkDefaultCategory,
  isUnlabeledAsset,
  normalizeAssetCode,
  normalizeLastOctet,
  normalizeSubnetPrefix,
  supportsDualIp,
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
  ipAddress: '',
  secondaryIpAddress: '',
  macAddress: '',
  voipExtension: '',
  isNetworkEnabled: 1,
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
}: AssetsViewProps) {
  const [search, setSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<'ALL' | 'TAGGED' | 'UNTAGGED'>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'code' | 'category' | 'location' | 'status'>('newest');

  const triggerBarcodeScanFocus = () => {
    setSearch('');
    setTimeout(() => searchInputRef.current?.focus(), 0);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        triggerBarcodeScanFocus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<Partial<Asset>>(() => emptyAssetForm(branch.branchCode));
  const [lastOctet, setLastOctet] = useState('');
  const [fullIpMode, setFullIpMode] = useState(false);
  const [secondaryLastOctet, setSecondaryLastOctet] = useState('');
  const [fullSecondaryIpMode, setFullSecondaryIpMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const [empPickerTarget, setEmpPickerTarget] = useState<'form' | 'transfer' | null>(null);

  const [transferAsset, setTransferAsset] = useState<Asset | null>(null);
  const [transferForm, setTransferForm] = useState({
    toEmployeeId: null as number | null,
    toEmployeeName: '',
    toLocation: '',
    transferReason: 'تخصیص به همکار',
    documentNumber: '',
    status: 'فعال - تحویل',
  });

  const [historyAsset, setHistoryAsset] = useState<Asset | null>(null);
  const [assetTransfers, setAssetTransfers] = useState<AssetTransfer[]>([]);
  const [assetMaintLogs, setAssetMaintLogs] = useState<MaintenanceLog[]>([]);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [quickLogForm, setQuickLogForm] = useState({
    actionTitle: '',
    technicianName: branch.itOfficerName || '',
    notes: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);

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

  const filteredAssets = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    const list = assets.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (locationFilter !== 'ALL' && a.currentLocationName !== locationFilter) return false;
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
        a.serialNumber,
        a.networkNode,
        a.ipAddress,
        a.secondaryIpAddress || '',
        a.voipExtension || '',
        a.currentEmployeeName,
        a.currentLocationName,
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
  }, [assets, search, categoryFilter, statusFilter, tagFilter, locationFilter, sortBy]);

  const openNewForm = () => {
    setEditingId(null);
    setForm(emptyAssetForm(branch.branchCode));
    setLastOctet('');
    setFullIpMode(false);
    setSecondaryLastOctet('');
    setFullSecondaryIpMode(false);
    setFormOpen(true);
  };

  const openEditForm = (asset: Asset) => {
    setEditingId(asset.id);
    setForm({ ...asset, hasAssetTag: !isUnlabeledAsset(asset) });
    const hasCustomPrefix = Boolean(asset.ipAddress) && !asset.ipAddress.startsWith(subnetPrefix);
    setFullIpMode(hasCustomPrefix);
    setLastOctet(extractLastOctet(asset.ipAddress, subnetPrefix));

    const secIp = (asset.secondaryIpAddress || '').trim();
    const hasCustomSecPrefix =
      Boolean(secIp) && (!secondarySubnetPrefix || !secIp.startsWith(secondarySubnetPrefix));
    setFullSecondaryIpMode(hasCustomSecPrefix);
    setSecondaryLastOctet(extractLastOctet(secIp, secondarySubnetPrefix));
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
      ipAddress: '',
      secondaryIpAddress: '',
      macAddress: '',
      voipExtension: '',
      isNetworkEnabled: isNetworkDefaultCategory(asset.category) ? 1 : 0,
      status: 'موجود در انبار',
      currentEmployeeId: null,
      currentEmployeeName: '',
      currentLocationName: '',
    });
    setLastOctet('');
    setFullIpMode(false);
    setSecondaryLastOctet('');
    setFullSecondaryIpMode(false);
    setFormOpen(true);
    onToast(
      sourceUnlabeled
        ? `مشخصات فنی ${asset.assetCode} کپی شد؛ شناسه داخلی جدید به‌صورت خودکار صادر می‌شود.`
        : `مشخصات فنی ${asset.assetCode} کپی شد؛ کد اموال جدید را وارد یا آن را فاقد برچسب ثبت کنید.`
    );
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeAssetCode(form.assetCode || '');
    const effectiveHasTag = form.hasAssetTag !== false && Boolean(code) && !code.endsWith('/');

    setSaving(true);
    try {
      const cat = form.category || 'کامپیوتر';
      const sub = form.computerType || '';
      const ipAddress = form.isNetworkEnabled
        ? fullIpMode
          ? toEnglishDigits(form.ipAddress || '').trim()
          : composeIpAddress(subnetPrefix, lastOctet)
        : '';
      const canHaveDualIp = Boolean(form.isNetworkEnabled) && supportsDualIp(cat, sub);
      const secondaryIpAddress = canHaveDualIp
        ? fullSecondaryIpMode || !secondarySubnetPrefix
          ? toEnglishDigits(form.secondaryIpAddress || '').trim()
          : composeIpAddress(secondarySubnetPrefix, secondaryLastOctet)
        : '';

      const payload: Partial<Asset> = {
        ...form,
        hasAssetTag: effectiveHasTag,
        assetCode: effectiveHasTag ? code : editingId && code.toUpperCase().startsWith('NT-') ? code : '',
        ipAddress,
        secondaryIpAddress,
        networkNode: form.isNetworkEnabled ? (form.networkNode || '').trim().toUpperCase() : '',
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

  const openTransferModal = (asset: Asset) => {
    setTransferAsset(asset);
    setTransferForm({
      toEmployeeId: asset.currentEmployeeId,
      toEmployeeName: asset.currentEmployeeName,
      toLocation: asset.currentLocationName,
      transferReason: asset.currentEmployeeName ? 'جابجایی بین واحدها' : 'تخصیص به همکار',
      documentNumber: '',
      status: asset.currentEmployeeName ? asset.status : 'فعال - تحویل',
    });
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAsset) return;
    setSaving(true);
    try {
      await api.transferAsset(transferAsset.id, transferForm);
      onToast('انتقال تجهیز ثبت و در تاریخچه ذخیره شد.');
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
      setQuickLogForm({ actionTitle: '', technicianName: branch.itOfficerName || '', notes: '' });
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
    try {
      await api.downloadAssetsReport(branch.id, branch.branchCode);
      onToast('گزارش اکسل اموال و تجهیزات شعبه دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل', 'error');
    }
  };

  const currentCategory = form.category || 'کامپیوتر';
  const subTypesForCategory = getSubTypesForCategory(currentCategory);
  const isComputer = currentCategory === 'کامپیوتر';
  const isLaptopTablet = currentCategory === 'تبلت و لپ‌تاپ';
  const isCase = isComputer && form.computerType === 'کیس';
  const isMonitor = currentCategory === 'مانیتور';
  const isUps = currentCategory === 'UPS' || currentCategory === 'یو‌پی‌اس';
  const isVoip = currentCategory === 'تلفن VoIP';
  const showSecondaryIp =
    Boolean(form.isNetworkEnabled) &&
    supportsDualIp(currentCategory, form.computerType || '') &&
    (Boolean(secondarySubnetPrefix) || Boolean((form.secondaryIpAddress || '').trim()));

  const brandItemGroup = resolveBrandItemGroup(currentCategory, form.computerType);
  const brandsForCategory = mergeUniqueCaseInsensitive(
    BRANDS_BY_SUBTYPE[brandItemGroup] || BRANDS_BY_CATEGORY[currentCategory === 'یو‌پی‌اس' ? 'UPS' : currentCategory] || [],
    getOptions('BRAND', brandItemGroup),
    brandItemGroup !== currentCategory ? getOptions('BRAND', currentCategory) : []
  );

  const modelItemGroup = form.brand ? resolveModelItemGroup(currentCategory, form.brand, form.computerType) : '';
  const modelsForBrand = form.brand
    ? mergeUniqueCaseInsensitive(
        MODELS_BY_GROUP[modelItemGroup] || MODELS_BY_GROUP[`${currentCategory} | ${form.brand}`] || [],
        getOptions('MODEL', modelItemGroup),
        getOptions('MODEL', `${currentCategory} | ${form.brand}`),
        getOptions('MODEL', form.brand)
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

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportAssetsExcel}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            گزارش اکسل تجهیزات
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
      <div className="surface-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const cleaned = toEnglishDigits(search).trim();
                  setSearch(cleaned);
                  if (cleaned && filteredAssets.length === 1) {
                    openEditForm(filteredAssets[0]);
                  }
                }
              }}
              placeholder="جستجو با کد اموال (اسکنر بارکد USB)، زیرگروه، برند، مدل، IP، نود، همکار یا واحد..."
              className="input-field w-full rounded-lg py-2 pl-4 pr-10 text-sm"
            />
          </div>

          <button
            type="button"
            onClick={triggerBarcodeScanFocus}
            title="آماده‌سازی اسکنر بارکد تفنگی USB (میانبر F2)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ScanBarcode className="h-4 w-4 text-[var(--tamin-primary)]" />
            اسکن بارکد (F2)
          </button>

          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="input-field rounded-lg px-3 py-2 text-xs font-medium"
          >
            <option value="ALL">همه واحدها</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.name}>
                {loc.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="input-field rounded-lg px-3 py-2 text-xs font-medium"
          >
            <option value="newest">مرتب‌سازی: جدیدترین</option>
            <option value="code">مرتب‌سازی: کد اموال</option>
            <option value="category">مرتب‌سازی: دسته‌بندی</option>
            <option value="location">مرتب‌سازی: واحد</option>
            <option value="status">مرتب‌سازی: وضعیت</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', ...ASSET_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                {cat === 'ALL' ? 'همه دسته‌ها' : cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTagFilter((prev) => (prev === 'TAGGED' ? 'ALL' : 'TAGGED'))}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tagFilter === 'TAGGED'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
                {`دارای برچسب (${toPersianDigits(taggedCount)})`}
              </button>
              <button
                type="button"
                onClick={() => setTagFilter((prev) => (prev === 'UNTAGGED' ? 'ALL' : 'UNTAGGED'))}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tagFilter === 'UNTAGGED'
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
                {`فاقد برچسب (${toPersianDigits(untaggedCount)})`}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
              {['ALL', ...ASSET_STATUSES].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {st === 'ALL' ? 'همه وضعیت‌ها' : st}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Assets Data Table */}
      <div className="surface-panel overflow-hidden rounded-xl">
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
                  return (
                  <tr
                    key={asset.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-code text-sm font-semibold text-[var(--tamin-primary)]">
                          {asset.assetCode}
                        </span>
                        {unlabeled && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 whitespace-nowrap">
                            فاقد برچسب
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {asset.computerType
                          ? `${asset.category} | ${asset.computerType}`
                          : asset.category}
                      </div>
                    </td>
                    <td className="max-w-xs px-4 py-3 align-top">
                      <div className="truncate font-medium">{buildAssetDisplayTitle(asset)}</div>
                      <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {buildAssetSpecSummary(asset)}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      {asset.ipAddress || showAssetSecIp || asset.networkNode ? (
                        <div className="font-code space-y-0.5">
                          <div>{asset.ipAddress || '—'}</div>
                          {showAssetSecIp && (
                            <div className="font-semibold text-[#3730A3] dark:text-indigo-300">
                              IP2: {asset.secondaryIpAddress}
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
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openTransferModal(asset)}
                          title="تحویل یا جابجایی"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <ArrowLeftRight className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportReceipt(asset)}
                          title="صدور صورتجلسه اکسل"
                          className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                        >
                          <FileSpreadsheet className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDuplicateForm(asset)}
                          title="تکثیر سریع تجهیز"
                          className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openHistoryModal(asset)}
                          title="تایم‌لاین یکپارچه (تحویل، تعمیرات و سرویس)"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(asset)}
                          title="ویرایش"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(asset)}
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

      {/* Add / Edit Asset Modal — Windows Desktop Layout with Sticky Header & Footer */}
      <DesktopModal
        open={formOpen}
        title={editingId ? 'ویرایش مشخصات تجهیز' : 'ثبت تجهیز جدید در شعبه'}
        subtitle={`شعبه ${branch.branchName} · کد ${toPersianDigits(branch.branchCode)}`}
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-4xl"
        onSubmit={handleSaveAsset}
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary h-9 rounded-lg px-6 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : editingId ? 'ذخیره تغییرات' : 'ثبت تجهیز'}
            </button>
          </>
        }
      >
        <div className="space-y-6">
          {/* Section 1: Identification & Category */}
          <div className="space-y-4">
            <div className="form-section-title">۱. شناسایی و دسته‌بندی تجهیز</div>

            {/* Unlabeled Equipment Toggle Switch Card */}
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 transition-colors hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:bg-slate-800">
              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">فاقد برچسب اموال</div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  برای تجهیزات بدون پلاک اموال؛ شناسه داخلی خودکار صادر می‌شود
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.hasAssetTag === false}
                onChange={(e) => {
                  const isUnlabeled = e.target.checked;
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
                }}
                className="h-4 w-4 shrink-0 rounded accent-amber-600"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                {form.hasAssetTag === false ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-5 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/35 dark:text-amber-200">
                    {editingId && (form.assetCode || '').toUpperCase().startsWith('NT-') ? (
                      <>
                        <div className="font-semibold">
                          شناسه پیگیری داخلی: <span className="font-code font-bold">{form.assetCode}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-90">
                          قابل تخصیص به پرسنل، واحد یا انبار شعبه
                        </div>
                      </>
                    ) : (
                      <>
                        شناسه داخلی یکتا (<span className="font-code font-bold">NT-{branch.branchCode || '0000'}-...</span>) پس از ثبت به‌صورت خودکار ایجاد می‌شود و قابل تخصیص به پرسنل یا انبار است.
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      کد برچسب اموال شعبه (اختیاری)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.assetCode || ''}
                      onChange={(e) => setForm({ ...form, assetCode: normalizeAssetCode(e.target.value) })}
                      placeholder={`${branch.branchCode}/1234`}
                      className="input-field font-code h-[38px] w-full rounded-lg px-3.5 text-left text-sm font-bold"
                    />
                  </>
                )}
              </div>

              <div className="sm:col-span-8">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  وضعیت تجهیز <span className="text-red-600">*</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                  {ASSET_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setForm({ ...form, status: st })}
                      className={`h-[38px] rounded-lg border px-2 text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                        form.status === st
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category selector */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                دسته‌بندی <span className="text-red-600">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ASSET_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      const nextSubs = getSubTypesForCategory(cat);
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
                      setForm({
                        ...form,
                        category: cat,
                        computerType: nextSub,
                        brand: cat === form.category ? form.brand : '',
                        model: cat === form.category ? form.model : '',
                        secondaryIpAddress: nextSupportsDual ? form.secondaryIpAddress : '',
                        isNetworkEnabled:
                          editingId === null && cat !== form.category
                            ? isNetworkDefaultCategory(cat)
                              ? 1
                              : 0
                            : form.isNetworkEnabled,
                      });
                    }}
                    className={`h-8 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      form.category === cat
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Universal Equipment SubType */}
            {subTypesForCategory.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  زیرگروه تجهیز <span className="text-red-600">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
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
                        setForm({
                          ...form,
                          computerType: sub,
                          brand: sub === form.computerType ? form.brand : '',
                          model: sub === form.computerType ? form.model : '',
                          secondaryIpAddress: nextSupportsDual ? form.secondaryIpAddress : '',
                        });
                      }}
                      className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        form.computerType === sub
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] font-semibold text-[var(--tamin-primary)]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Technical & Hardware Specifications */}
          <div className="space-y-4">
            <div className="form-section-title">۲. مشخصات فنی و سخت‌افزار</div>

            {!isCase && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">برند</label>
                  <ComboInput
                    value={form.brand || ''}
                    onChange={(val) => setForm({ ...form, brand: val, model: val === form.brand ? form.model : '' })}
                    onCreateOption={(val) => persistCustomOption('BRAND', brandItemGroup, val, 'برندها')}
                    options={brandsForCategory}
                    placeholder="انتخاب یا تایپ برند..."
                    ltr
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">مدل</label>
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

            {(isComputer || isLaptopTablet) && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {isCase && (
                  <>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">نام کیس</label>
                      <ComboInput
                        value={form.caseName || ''}
                        onChange={(val) => setForm({ ...form, caseName: val })}
                        onCreateOption={(val) => persistCustomOption('HARDWARE', 'CASE_NAME', val, 'مدل‌های کیس')}
                        options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.CASE_NAME, getOptions('HARDWARE', 'CASE_NAME'))}
                        placeholder="Green Ava"
                        ltr
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">مادربورد</label>
                      <ComboInput
                        value={form.motherboard || ''}
                        onChange={(val) => setForm({ ...form, motherboard: val })}
                        onCreateOption={(val) => persistCustomOption('HARDWARE', 'MOTHERBOARD', val, 'مادربوردها')}
                        options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.MOTHERBOARD, getOptions('HARDWARE', 'MOTHERBOARD'))}
                        placeholder="Asus H610M-K"
                        ltr
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">پردازنده</label>
                  <ComboInput
                    value={form.cpuType || ''}
                    onChange={(val) => setForm({ ...form, cpuType: val })}
                    onCreateOption={(val) => persistCustomOption('HARDWARE', 'CPU_TYPE', val, 'پردازنده‌ها')}
                    options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.CPU_TYPE, getOptions('HARDWARE', 'CPU_TYPE'))}
                    placeholder="Core i5"
                    ltr
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">نسل پردازنده</label>
                  <ComboInput
                    value={form.cpuSeries || ''}
                    onChange={(val) => setForm({ ...form, cpuSeries: val })}
                    onCreateOption={(val) => persistCustomOption('HARDWARE', 'CPU_SERIES', val, 'نسل پردازنده')}
                    options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.CPU_SERIES, getOptions('HARDWARE', 'CPU_SERIES'))}
                    placeholder="Gen 12"
                    ltr
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">حافظه RAM</label>
                  <ComboInput
                    value={form.ramSize || ''}
                    onChange={(val) => setForm({ ...form, ramSize: val })}
                    onCreateOption={(val) => persistCustomOption('HARDWARE', 'RAM_SIZE', val, 'ظرفیت رم')}
                    options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.RAM_SIZE, getOptions('HARDWARE', 'RAM_SIZE'))}
                    placeholder="8 GB"
                    ltr
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">هارد / SSD</label>
                  <ComboInput
                    value={form.storageDetails || ''}
                    onChange={(val) => setForm({ ...form, storageDetails: val })}
                    onCreateOption={(val) => persistCustomOption('HARDWARE', 'STORAGE', val, 'حافظه ذخیره‌سازی')}
                    options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.STORAGE, getOptions('HARDWARE', 'STORAGE'))}
                    placeholder="256GB SSD"
                    ltr
                  />
                </div>
              </div>
            )}

            {isMonitor && (
              <div className="sm:w-1/2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">سایز نمایشگر</label>
                <ComboInput
                  value={form.screenSize || ''}
                  onChange={(val) => setForm({ ...form, screenSize: val })}
                  onCreateOption={(val) => persistCustomOption('HARDWARE', 'MONITOR_SIZE', val, 'سایز نمایشگر')}
                  options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.MONITOR_SIZE, getOptions('HARDWARE', 'MONITOR_SIZE'))}
                  placeholder='22"'
                  ltr
                />
              </div>
            )}

            {isUps && (
              <div className="sm:w-1/2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">توان خروجی</label>
                <ComboInput
                  value={form.powerRating || ''}
                  onChange={(val) => setForm({ ...form, powerRating: val })}
                  onCreateOption={(val) => persistCustomOption('HARDWARE', 'UPS_RATING', val, 'توان UPS')}
                  options={mergeUniqueCaseInsensitive(HARDWARE_PRESETS.UPS_RATING, getOptions('HARDWARE', 'UPS_RATING'))}
                  placeholder="1500VA"
                  ltr
                />
              </div>
            )}

            {isVoip && (
              <div className="sm:w-1/2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">شماره داخلی VoIP</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.voipExtension || ''}
                  onChange={(e) => setForm({ ...form, voipExtension: toEnglishDigits(e.target.value) })}
                  placeholder="104"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3.5 text-left text-sm"
                />
              </div>
            )}
          </div>

          {/* Section 3: Serial & Network */}
          <div className="space-y-4">
            <div className="form-section-title">۳. شماره سریال و اتصال شبکه</div>

            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">شماره سریال</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.serialNumber || ''}
                  onChange={(e) => setForm({ ...form, serialNumber: toEnglishDigits(e.target.value) })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const cleanSerial = toEnglishDigits((e.currentTarget.value || '').trim());
                      setForm((prev) => ({ ...prev, serialNumber: cleanSerial }));
                      if (cleanSerial) {
                        onToast('شماره سریال از بارکدخوان دریافت شد.');
                      }
                    }
                  }}
                  placeholder="S/N"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3.5 text-left text-sm"
                />
              </div>
              <div className="flex h-[38px] items-center">
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isNetworkEnabled)}
                    onChange={(e) => setForm({ ...form, isNetworkEnabled: e.target.checked ? 1 : 0 })}
                    className="h-4 w-4 rounded accent-[var(--tamin-primary)]"
                  />
                  متصل به شبکه داخلی شعبه
                </label>
              </div>
            </div>

            {Boolean(form.isNetworkEnabled) && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {isVoip
                          ? 'آدرس IP تلفن VoIP (شعبه اصلی)'
                          : showSecondaryIp
                            ? 'آدرس IP اول شعبه'
                            : 'نشانی IP شعبه'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setFullIpMode((prev) => {
                            const next = !prev;
                            if (next && !form.ipAddress && lastOctet) {
                              setForm((f) => ({ ...f, ipAddress: composeIpAddress(subnetPrefix, lastOctet) }));
                            }
                            return next;
                          });
                        }}
                        className="text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                      >
                        {fullIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                      </button>
                    </div>
                    {fullIpMode ? (
                      <input
                        type="text"
                        dir="ltr"
                        value={form.ipAddress || ''}
                        onChange={(e) => setForm({ ...form, ipAddress: toEnglishDigits(e.target.value) })}
                        placeholder="172.31.11.45"
                        className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-semibold"
                      />
                    ) : (
                      <div className="flex h-[38px] items-stretch" dir="ltr">
                        <span className="font-code flex items-center rounded-l-lg border border-r-0 border-cyan-600/40 bg-cyan-50 px-3 text-sm font-bold text-cyan-900 dark:border-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-200">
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

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">نود پچ‌پنل</label>
                    <select
                      value={form.networkNode || ''}
                      onChange={(e) => setForm({ ...form, networkNode: e.target.value })}
                      className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                    >
                      <option value="">— انتخاب نود —</option>
                      {nodes.map((n) => (
                        <option key={n.id} value={n.nodeCode}>
                          {n.nodeCode} (
                          {n.status === 'idle'
                            ? 'آزاد'
                            : n.status === 'active'
                            ? 'فعال'
                            : n.status === 'faulty'
                            ? 'معیوب'
                            : 'رزرو'}
                          )
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">نشانی MAC</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.macAddress || ''}
                      onChange={(e) => setForm({ ...form, macAddress: e.target.value.toUpperCase() })}
                      placeholder="AA:BB:CC:DD:EE:FF"
                      className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
                    />
                  </div>
                </div>

                {showSecondaryIp && (
                  <div className="border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
                    <div className="rounded-xl border border-[#4F46E5] bg-[#E0E7FF]/70 p-3.5 dark:border-indigo-500/70 dark:bg-indigo-950/35">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-bold text-[#3730A3] dark:text-indigo-200">
                          آدرس IP دوم ویندوز | عدد آخر را وارد کنید:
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
                                    secondaryIpAddress: composeIpAddress(secondarySubnetPrefix, secondaryLastOctet),
                                  }));
                                }
                                return next;
                              });
                            }}
                            className="text-[11px] font-semibold text-[#3730A3] hover:underline dark:text-indigo-300"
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
                          className="font-code h-[38px] w-full rounded-lg border border-[#4F46E5] bg-white px-3 text-left text-sm font-bold text-[#3730A3] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/40 sm:max-w-xs dark:border-indigo-500 dark:bg-slate-900 dark:text-indigo-200"
                        />
                      ) : (
                        <div className="flex h-[38px] items-stretch sm:max-w-xs" dir="ltr">
                          <span className="font-code flex items-center rounded-l-lg border border-r-0 border-[#4F46E5] bg-[#E0E7FF] px-3 text-sm font-bold text-[#3730A3] dark:border-indigo-500 dark:bg-indigo-900/70 dark:text-indigo-100">
                            {secondarySubnetPrefix}
                          </span>
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={3}
                            value={secondaryLastOctet}
                            onChange={(e) => setSecondaryLastOctet(normalizeLastOctet(e.target.value))}
                            placeholder="1..254"
                            className="font-code min-w-0 flex-1 rounded-r-lg border border-[#4F46E5] bg-white px-2.5 text-center text-sm font-bold text-[#3730A3] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/40 dark:border-indigo-500 dark:bg-slate-900 dark:text-indigo-100"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {!showSecondaryIp &&
                  Boolean(secondarySubnetPrefix) &&
                  (isVoip || currentCategory === 'چاپگر') && (
                    <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                      <span>
                        برای تلفن‌های VoIP و چاپگرهای تحت شبکه فقط آدرس IP شعبه اصلی ذخیره می‌شود و نیازی به رنج شعبه ادغامی نیست.
                      </span>
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* Section 4: Assignment & Notes */}
          <div className="space-y-4">
            <div className="form-section-title">۴. تحویل، استقرار و توضیحات</div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">همکار تحویل‌گیرنده</label>
                <button
                  type="button"
                  onClick={() => setEmpPickerTarget('form')}
                  className="input-field flex h-[38px] w-full items-center justify-between rounded-lg px-3.5 text-right text-sm"
                >
                  <span className={form.currentEmployeeName ? 'font-medium' : 'text-slate-400'}>
                    {form.currentEmployeeName || 'انتخاب همکار با جستجو...'}
                  </span>
                  <UserSearch className="h-4 w-4 text-slate-400" />
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">واحد محل استقرار</label>
                <select
                  value={form.currentLocationName || ''}
                  onChange={(e) => setForm({ ...form, currentLocationName: e.target.value })}
                  className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
                >
                  <option value="">— انتخاب واحد —</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">توضیحات</label>
                <textarea
                  rows={2}
                  value={form.notes || ''}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="توضیحات تکمیلی، وضعیت گارانتی یا متعلقات..."
                  className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        </div>
      </DesktopModal>

      {/* Transfer Modal */}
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
        maxWidthClass="max-w-lg"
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
              {saving ? 'در حال ثبت...' : 'ثبت انتقال'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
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
                }))
              }
              className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              عودت به انبار فناوری اطلاعات
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">تحویل‌گیرنده جدید</label>
            <button
              type="button"
              onClick={() => setEmpPickerTarget('transfer')}
              className="input-field flex h-[38px] w-full items-center justify-between rounded-lg px-3.5 text-right text-sm"
            >
              <span className={transferForm.toEmployeeName ? 'font-medium' : 'text-slate-400'}>
                {transferForm.toEmployeeName || 'انتخاب همکار با جستجو...'}
              </span>
              <UserSearch className="h-4 w-4 text-slate-400" />
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">واحد مقصد</label>
            <select
              value={transferForm.toLocation}
              onChange={(e) => setTransferForm({ ...transferForm, toLocation: e.target.value })}
              className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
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
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">علت انتقال</label>
            <ComboInput
              value={transferForm.transferReason}
              onChange={(val) => setTransferForm({ ...transferForm, transferReason: val })}
              onCreateOption={(val) => persistCustomOption('TRANSFER_REASON', 'ALL', val, 'علل انتقال')}
              options={transferReasons}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">شماره سند یا صورتجلسه</label>
              <input
                type="text"
                dir="ltr"
                value={transferForm.documentNumber}
                onChange={(e) => setTransferForm({ ...transferForm, documentNumber: toEnglishDigits(e.target.value) })}
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">وضعیت جدید</label>
              <select
                value={transferForm.status}
                onChange={(e) => setTransferForm({ ...transferForm, status: e.target.value })}
                className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
              >
                {ASSET_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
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
          <div className="surface-subtle mb-4 grid grid-cols-1 gap-2.5 rounded-xl p-3.5 text-xs sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">وضعیت برچسب اموال</span>
              {isUnlabeledAsset(historyAsset) ? (
                <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  فاقد برچسب اموال
                </span>
              ) : (
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  دارای برچسب اموال
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                {isUnlabeledAsset(historyAsset) ? 'شناسه پیگیری داخلی' : 'کد اموال'}
              </span>
              <span className="font-code font-bold text-slate-800 dark:text-slate-100">
                {historyAsset.assetCode}
              </span>
            </div>
            {historyAsset.secondaryIpAddress && supportsDualIp(historyAsset.category, historyAsset.computerType) ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">آدرس IP اول</span>
                  <span className="font-code font-bold text-slate-800 dark:text-slate-100">
                    {historyAsset.ipAddress || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#3730A3] dark:text-indigo-300">آدرس IP دوم</span>
                  <span className="font-code font-bold text-[#3730A3] dark:text-indigo-200">
                    {historyAsset.secondaryIpAddress}
                  </span>
                </div>
              </>
            ) : historyAsset.ipAddress ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">آدرس IP</span>
                <span className="font-code font-bold text-slate-800 dark:text-slate-100">
                  {historyAsset.ipAddress}
                </span>
              </div>
            ) : null}
            {historyAsset.networkNode && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">نود شبکه</span>
                <span className="font-code font-bold text-slate-800 dark:text-slate-100">
                  {historyAsset.networkNode}
                </span>
              </div>
            )}
            {historyAsset.voipExtension && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">شماره داخلی VoIP</span>
                <span className="font-code font-bold text-slate-800 dark:text-slate-100">
                  {historyAsset.voipExtension}
                </span>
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
            ...assetTickets.map((tk) => ({
              key: `tk-${tk.id}`,
              type: 'ticket' as const,
              date: tk.sentDate,
              badge: `تیکت تعمیرات (${tk.status})`,
              title: `${tk.ticketNumber} — ${tk.issueDescription}`,
              sub: [tk.repairType, tk.repairLocation, tk.vendorOrServiceCenter, tk.solutionNotes]
                .filter(Boolean)
                .join(' · '),
            })),
            ...assetMaintLogs.map((lg) => ({
              key: `lg-${lg.id}`,
              type: 'maintenance' as const,
              date: lg.loggedAt,
              badge: 'سرویس و نگهداری',
              title: lg.actionTitle,
              sub: [lg.ticketNumber, lg.statusSnapshot, lg.technicianName, lg.notes]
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
              status: emp ? 'فعال - تحویل' : prev.status === 'فعال - تحویل' ? 'موجود در انبار' : prev.status,
            }));
          } else if (empPickerTarget === 'transfer') {
            setTransferForm((prev) => ({
              ...prev,
              toEmployeeId: emp ? emp.id : null,
              toEmployeeName: emp ? emp.fullName : '',
              toLocation: emp?.defaultLocation || prev.toLocation,
              status: emp ? 'فعال - تحویل' : 'موجود در انبار',
            }));
          }
        }}
        onClose={() => setEmpPickerTarget(null)}
      />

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
