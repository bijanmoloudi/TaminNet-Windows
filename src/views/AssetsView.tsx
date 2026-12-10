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
  initialSearch,
}: AssetsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<'ALL' | 'TAGGED' | 'UNTAGGED'>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'code' | 'category' | 'location' | 'status'>('newest');

  const hasActiveFilters = Boolean(
    search.trim() ||
      categoryFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      tagFilter !== 'ALL' ||
      locationFilter !== 'ALL'
  );

  const clearAllFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setTagFilter('ALL');
    setLocationFilter('ALL');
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
        a.hostName || '',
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

  useEffect(() => {
    if (!initialSearch?.query) return;
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setTagFilter('ALL');
    setLocationFilter('ALL');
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
    const targetNodeCode = form.isNetworkEnabled ? (form.networkNode || '').trim().toUpperCase() : '';
    if (targetNodeCode) {
      if (!form.currentEmployeeId && !(form.currentEmployeeName || '').trim()) {
        setFormStep(4);
        onToast('تجهیزی که به نود شبکه متصل است حتماً باید دارای همکار تحویل‌گیرنده باشد.', 'error');
        return;
      }
      if (form.status === 'موجود در انبار' || form.status === 'اسقاطی') {
        setFormStep(1);
        onToast('تجهیز موجود در انبار یا اسقاطی نمی‌تواند به نود شبکه متصل باشد.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const cat = form.category || 'کامپیوتر';
      const sub = form.computerType || '';
      const isDhcp = Boolean(form.isNetworkEnabled) && ipMode === 'DHCP';
      const enteredIp = fullIpMode
        ? extractDhcpOptionalIp(form.ipAddress || '')
        : composeIpAddress(subnetPrefix, lastOctet);
      const ipAddress = !form.isNetworkEnabled
        ? ''
        : isDhcp
        ? composeDhcpIp(enteredIp)
        : enteredIp;
      const canHaveDualIp = Boolean(form.isNetworkEnabled) && !isDhcp && supportsDualIp(cat, sub);
      const secondaryIpAddress = canHaveDualIp
        ? fullSecondaryIpMode || !secondarySubnetPrefix
          ? toEnglishDigits(form.secondaryIpAddress || '').trim()
          : composeIpAddress(secondarySubnetPrefix, secondaryLastOctet)
        : '';
      const hostName = supportsHostName(cat, sub) ? normalizeHostName(form.hostName) : '';

      const payload: Partial<Asset> = {
        ...form,
        hasAssetTag: effectiveHasTag,
        assetCode: effectiveHasTag ? code : editingId && code.toUpperCase().startsWith('NT-') ? code : '',
        hostName,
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
              placeholder="جستجو با کد اموال، برند، مدل، IP، نود، همکار یا واحد..."
              className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
            />
          </div>

          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
          >
            <option value="ALL">همه واحدها</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.name}>
                {loc.name}
              </option>
            ))}
          </select>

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
            <option value="location">واحد</option>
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
              onClick={() => setCategoryFilter(cat)}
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
                  const specSummary = buildAssetSpecSummary(asset);
                  const showSubInCol1 =
                    Boolean(asset.computerType) &&
                    !displayTitle.toLowerCase().includes((asset.computerType || '').toLowerCase());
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
                            {showSubInCol1 ? `${asset.category} | ${asset.computerType}` : asset.category}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-xs px-4 py-3 align-middle">
                      <>
                        <button
                          type="button"
                          onClick={() => setViewingAsset(asset)}
                          className="block max-w-full truncate text-right font-medium hover:text-[var(--tamin-primary)]"
                        >
                          {displayTitle}
                        </button>
                        {specSummary && (
                              <div className="mt-0.5 truncate pr-5 text-xs text-slate-500 dark:text-slate-400">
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
                                title={`کپی نام سیستم (${asset.hostName})`}
                                onClick={() => {
                                  navigator.clipboard?.writeText(asset.hostName || '');
                                  onToast(`نام سیستم ${asset.hostName} کپی شد.`);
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

                      return (
                        <div className="space-y-2.5">
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                            کد برچسب اموال
                            {form.hasAssetTag !== false && <span className="mr-1 text-red-600">*</span>}
                          </label>
                          <div className="flex flex-wrap items-center gap-3">
                            {form.hasAssetTag === false ? (
                              <div className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 text-xs font-medium text-amber-800 sm:w-64 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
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
                              <div className="flex h-10 w-full items-stretch sm:w-64" dir="ltr">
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
                                  className="input-field font-code w-[74px] shrink-0 rounded-l-lg rounded-r-none border-r-0 bg-white px-2 text-center text-sm font-bold dark:bg-slate-950"
                                />
                                <span className="font-code flex items-center justify-center border-y border-slate-300 bg-slate-100 px-2.5 text-sm font-bold text-slate-500 select-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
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
                                  className="input-field font-code min-w-0 flex-1 rounded-l-none rounded-r-lg border-l-0 bg-white px-3 text-left text-sm font-bold dark:bg-slate-950"
                                />
                              </div>
                            )}

                            <label
                              className={`inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                                form.hasAssetTag === false
                                  ? 'border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200'
                                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                              }`}
                            >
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
                                className="h-4 w-4 rounded accent-amber-600"
                              />
                              <span>فاقد برچسب اموال</span>
                            </label>
                          </div>

                          {form.hasAssetTag !== false && prefixSuggestions.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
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
                                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                                        : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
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
                              setForm((prev) => ({
                                ...prev,
                                status: st,
                                ...(st === 'موجود در انبار' || st === 'اسقاطی'
                                  ? { currentEmployeeId: null, currentEmployeeName: '' }
                                  : {}),
                              }))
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
                              setForm({
                                ...form,
                                category: cat,
                                computerType: nextSub,
                                brand: cat === form.category ? form.brand : '',
                                model: cat === form.category ? form.model : '',
                                secondaryIpAddress: nextSupportsDual ? form.secondaryIpAddress : '',
                                isNetworkEnabled:
                                  editingId === null && cat !== form.category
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
                          placeholder="1500VA"
                          ltr
                        />
                      </div>
                    )}

                    {isVoip &&
                      (() => {
                        const assignedEmpExt = form.currentEmployeeId
                          ? employeeById.get(form.currentEmployeeId)?.extensionNumber?.trim()
                          : '';
                        return (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200/80 bg-teal-50/60 px-4 py-3 text-xs text-slate-700 dark:border-teal-900/50 dark:bg-teal-950/25 dark:text-slate-200">
                            {assignedEmpExt ? (
                              <>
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
                              </>
                            ) : (
                              <>
                                <div className="flex items-center gap-2 font-persian">
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300">
                                    <Phone className="h-3.5 w-3.5" />
                                  </span>
                                  <span>
                                    شماره داخلی به پروفایل همکار وابسته است (برای تلفن عمومی می‌توانید اختیاری وارد کنید):
                                  </span>
                                </div>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={form.voipExtension || ''}
                                  onChange={(e) => setForm({ ...form, voipExtension: toEnglishDigits(e.target.value) })}
                                  placeholder="210"
                                  className="input-field font-code h-9 w-32 rounded-lg px-2.5 text-center text-xs"
                                />
                              </>
                            )}
                          </div>
                        );
                      })()}
                  </div>
                )}

                {/* STAGE 3: Serial & Network */}
                {formStep === 3 && (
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
                          اتصال شبکه داخلی شعبه
                        </label>
                        <label
                          className={`flex h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                            form.isNetworkEnabled
                              ? 'border-[var(--tamin-primary)]/45 bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                              : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={Boolean(form.isNetworkEnabled)}
                              onChange={(e) => setForm({ ...form, isNetworkEnabled: e.target.checked ? 1 : 0 })}
                              className="h-4 w-4 rounded accent-[var(--tamin-primary)]"
                            />
                            متصل به شبکه داخلی شعبه
                          </span>
                          <span className="text-[11px] font-bold">
                            {form.isNetworkEnabled ? 'فعال' : 'غیرفعال'}
                          </span>
                        </label>
                      </div>
                    </div>

                    {!form.isNetworkEnabled ? (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-400">
                        در صورت اتصال این تجهیز به شبکه داخلی، گزینه «متصل به شبکه داخلی شعبه» را فعال کنید تا فیلدهای آدرس IP، نام سیستم و نود پچ‌پنل نمایش داده شوند.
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
                )}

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
                          واحد محل استقرار
                        </label>
                        <select
                          value={form.currentLocationName || ''}
                          onChange={(e) => setForm({ ...form, currentLocationName: e.target.value })}
                          className="input-field h-10 w-full rounded-lg px-3 text-sm"
                        >
                          <option value="">— انتخاب واحد —</option>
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
                  <span className="text-slate-500 dark:text-slate-400">آدرس IP شعبه اصلی</span>
                  <span className="font-code font-bold text-slate-800 dark:text-slate-100" dir="ltr">
                    {historyAsset.ipAddress || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">آدرس IP شعبه ادغامی</span>
                  <span className="font-code font-bold text-[var(--tamin-primary)]" dir="ltr">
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
              status: emp
                ? prev.status === 'موجود در انبار' || prev.status === 'اسقاطی'
                  ? 'فعال - تحویل'
                  : prev.status
                : prev.status === 'فعال - تحویل'
                  ? 'موجود در انبار'
                  : prev.status,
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
            { label: 'دسته‌بندی', value: viewingAsset.computerType ? `${viewingAsset.category} | ${viewingAsset.computerType}` : viewingAsset.category },
            { label: 'وضعیت', value: viewingAsset.status },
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
                        <span className="text-slate-500">نام سیستم (Hostname)</span>
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <span className="font-code font-bold">{viewingAsset.hostName}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(viewingAsset.hostName || '');
                              onToast(`نام سیستم ${viewingAsset.hostName} کپی شد.`);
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
                        تلفن VoIP هم‌نود (Pass-Through): {buildAssetDisplayTitle(sharedVoip)}
                      </span>
                      <span className="font-code font-bold" dir="ltr">
                        {formatIpDisplay(sharedVoip.ipAddress || 'DHCP')}
                      </span>
                    </div>
                  )}
                  {sharedPc && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
                      <span className="font-semibold">
                        تجهیز دیتای متصل به پورت PC این تلفن: {buildAssetDisplayTitle(sharedPc)}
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
