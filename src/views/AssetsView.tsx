import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Barcode,
  FileSpreadsheet,
  History,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserSearch,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
import { PlateScannerModal } from '../components/PlateScannerModal';
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  COMPUTER_TYPES,
  type Asset,
  type AssetTransfer,
  type Branch,
  type ConfigOption,
  type Employee,
  type LocationItem,
  type NetworkNode,
} from '../types/taminnet';
import {
  buildAssetDisplayTitle,
  buildAssetSpecSummary,
  composeIpAddress,
  extractLastOctet,
  normalizeAssetCode,
  normalizeLastOctet,
  normalizeSubnetPrefix,
} from '../utils/format';
import { formatJalali, toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface AssetsViewProps {
  branch: Branch;
  assets: Asset[];
  employees: Employee[];
  locations: LocationItem[];
  nodes: NetworkNode[];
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
  macAddress: '',
  voipExtension: '',
  isNetworkEnabled: 1,
  status: 'فعال',
  currentEmployeeId: null,
  currentEmployeeName: '',
  currentLocationName: '',
  notes: '',
});

export function AssetsView({
  branch,
  assets,
  employees,
  locations,
  nodes,
  configOptions,
  onRefresh,
  onToast,
}: AssetsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<Partial<Asset>>(() => emptyAssetForm(branch.branchCode));
  const [lastOctet, setLastOctet] = useState('');
  const [saving, setSaving] = useState(false);

  const [empPickerTarget, setEmpPickerTarget] = useState<'form' | 'transfer' | null>(null);
  const [scannerTarget, setScannerTarget] = useState<'search' | 'form' | null>(null);

  const [transferAsset, setTransferAsset] = useState<Asset | null>(null);
  const [transferForm, setTransferForm] = useState({
    toEmployeeId: null as number | null,
    toEmployeeName: '',
    toLocation: '',
    transferReason: 'تحویل اولیه به همکار',
    documentNumber: '',
    status: 'فعال',
  });

  const [historyAsset, setHistoryAsset] = useState<Asset | null>(null);
  const [assetTransfers, setAssetTransfers] = useState<AssetTransfer[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);

  const subnetPrefix = normalizeSubnetPrefix(branch.subnetPrefix || '172.31.11.');

  const getOptions = (category: string, itemGroup: string): string[] =>
    configOptions
      .filter((o) => o.category === category && o.itemGroup.toLowerCase() === itemGroup.toLowerCase())
      .map((o) => o.optionValue);

  const filteredAssets = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return assets.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        a.assetCode,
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
        a.currentEmployeeName,
        a.currentLocationName,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [assets, search, categoryFilter, statusFilter]);

  const openNewForm = () => {
    setEditingId(null);
    setForm(emptyAssetForm(branch.branchCode));
    setLastOctet('');
    setFormOpen(true);
  };

  const openEditForm = (asset: Asset) => {
    setEditingId(asset.id);
    setForm({ ...asset });
    setLastOctet(extractLastOctet(asset.ipAddress, subnetPrefix));
    setFormOpen(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeAssetCode(form.assetCode || '');
    if (!code) {
      onToast('کد اموال الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      const ipAddress = form.isNetworkEnabled ? composeIpAddress(subnetPrefix, lastOctet) : '';
      const payload: Partial<Asset> = {
        ...form,
        assetCode: code,
        ipAddress,
        networkNode: form.isNetworkEnabled ? (form.networkNode || '').trim().toUpperCase() : '',
      };
      if (editingId) {
        await api.updateAsset(editingId, payload);
        onToast('مشخصات تجهیز به‌روزرسانی شد.');
      } else {
        await api.createAsset(branch.id, payload);
        onToast('تجهیز جدید با موفقیت ثبت شد.');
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
      transferReason: 'جابجایی داخلی واحد',
      documentNumber: '',
      status: asset.status,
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
    try {
      const list = await api.getTransfers(branch.id, asset.id);
      setAssetTransfers(list);
    } catch {
      setAssetTransfers([]);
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

  const isComputer = form.category === 'کامپیوتر';
  const isCase = isComputer && form.computerType === 'کیس';
  const isMonitor = form.category === 'مانیتور';
  const isUps = form.category === 'یو‌پی‌اس';
  const isVoip = form.category === 'تلفن VoIP';

  const brandsForCategory = getOptions('BRAND', form.category || 'کامپیوتر');
  const modelsForBrand = form.brand ? getOptions('MODEL', form.brand) : [];
  const transferReasons = getOptions('TRANSFER_REASON', 'ALL');

  const statusColorClass = (status: string) => {
    if (status === 'فعال') return 'text-emerald-700 dark:text-emerald-400';
    if (status === 'در حال تعمیر') return 'text-amber-700 dark:text-amber-400';
    if (status === 'اسقاط و راکد') return 'text-red-700 dark:text-red-400';
    return 'text-sky-700 dark:text-sky-400';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مدیریت اموال و تجهیزات</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`نمایش ${toPersianDigits(filteredAssets.length)} از ${toPersianDigits(assets.length)} تجهیز ثبت‌شده در شعبه`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setScannerTarget('search')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Barcode className="h-4 w-4" />
            جستجو با بارکد / پلاک
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            ثبت تجهیز جدید
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="surface-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو با کد اموال، برند، مدل، IP، نود، همکار یا واحد..."
              className="input-field w-full rounded-lg py-2 pl-4 pr-10 text-sm"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
            {['ALL', ...ASSET_STATUSES].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
                  <th className="px-4 py-3 whitespace-nowrap">کد اموال</th>
                  <th className="px-4 py-3 whitespace-nowrap">شرح و مشخصات</th>
                  <th className="px-4 py-3 whitespace-nowrap">شبکه و IP</th>
                  <th className="px-4 py-3 whitespace-nowrap">تحویل‌گیرنده و واحد</th>
                  <th className="px-4 py-3 whitespace-nowrap">وضعیت</th>
                  <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredAssets.map((asset) => (
                  <tr
                    key={asset.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="font-code text-sm font-semibold text-[var(--tamin-primary)]">
                        {asset.assetCode}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {asset.category === 'کامپیوتر' && asset.computerType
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
                      {asset.ipAddress || asset.networkNode ? (
                        <div className="font-code space-y-0.5">
                          <div>{asset.ipAddress || '—'}</div>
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
                          onClick={() => openHistoryModal(asset)}
                          title="تاریخچه نقل‌وانتقال"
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Asset Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editingId ? 'ویرایش مشخصات تجهیز' : 'ثبت تجهیز جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAsset} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Row 1: Asset Code + Status */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    کد اموال <span className="text-red-600">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={form.assetCode || ''}
                      onChange={(e) => setForm({ ...form, assetCode: normalizeAssetCode(e.target.value) })}
                      placeholder={`${branch.branchCode}/1234`}
                      className="input-field font-code flex-1 rounded-lg px-3 py-2 text-left text-sm font-semibold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setScannerTarget('form')}
                      title="اسکن بارکد یا پلاک"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Barcode className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    وضعیت <span className="text-red-600">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {ASSET_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setForm({ ...form, status: st })}
                        className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                          form.status === st
                            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Category quick-select */}
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  دسته‌بندی <span className="text-red-600">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ASSET_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          category: cat,
                          computerType: cat === 'کامپیوتر' ? form.computerType || 'کیس' : '',
                          brand: cat === form.category ? form.brand : '',
                          model: cat === form.category ? form.model : '',
                        })
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        form.category === cat
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Computer Subtype */}
              {isComputer && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    نوع کامپیوتر <span className="text-red-600">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {COMPUTER_TYPES.map((ct) => (
                      <button
                        key={ct}
                        type="button"
                        onClick={() => setForm({ ...form, computerType: ct })}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          form.computerType === ct
                            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                            : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {ct}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Brand & Model (HIDDEN when Computer -> Case) */}
              {!isCase && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium">برند</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.brand || ''}
                      onChange={(e) => setForm({ ...form, brand: e.target.value, model: '' })}
                      placeholder="HP"
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                    {brandsForCategory.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {brandsForCategory.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setForm({ ...form, brand: b, model: form.brand === b ? form.model : '' })}
                            className={`rounded border px-2 py-0.5 text-xs font-code ${
                              form.brand === b
                                ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium">مدل</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.model || ''}
                      onChange={(e) => setForm({ ...form, model: e.target.value })}
                      placeholder="LaserJet Pro M404dn"
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                    {modelsForBrand.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {modelsForBrand.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setForm({ ...form, model: m })}
                            className={`rounded border px-2 py-0.5 text-xs font-code ${
                              form.model === m
                                ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Computer Hardware Specifications (ONLY for کامپیوتر) */}
              {isComputer && (
                <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
                  {isCase && (
                    <>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium">نام کیس</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.caseName || ''}
                          onChange={(e) => setForm({ ...form, caseName: e.target.value })}
                          placeholder="Green Ava"
                          className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {getOptions('HARDWARE', 'CASE_NAME').map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setForm({ ...form, caseName: opt })}
                              className="rounded border border-slate-200 px-2 py-0.5 text-xs font-code text-slate-600 hover:border-[var(--tamin-primary)] dark:border-slate-700 dark:text-slate-300"
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium">مادربورد</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.motherboard || ''}
                          onChange={(e) => setForm({ ...form, motherboard: e.target.value })}
                          placeholder="ASUS PRIME H610M-K"
                          className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {getOptions('HARDWARE', 'MOTHERBOARD').map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setForm({ ...form, motherboard: opt })}
                              className="rounded border border-slate-200 px-2 py-0.5 text-xs font-code text-slate-600 hover:border-[var(--tamin-primary)] dark:border-slate-700 dark:text-slate-300"
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-medium">پردازنده</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.cpuType || ''}
                      onChange={(e) => setForm({ ...form, cpuType: e.target.value })}
                      placeholder="Core i5"
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {getOptions('HARDWARE', 'CPU_TYPE').map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setForm({ ...form, cpuType: opt })}
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs font-code text-slate-600 hover:border-[var(--tamin-primary)] dark:border-slate-700 dark:text-slate-300"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium">نسل پردازنده</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.cpuSeries || ''}
                      onChange={(e) => setForm({ ...form, cpuSeries: e.target.value })}
                      placeholder="Gen 12"
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {getOptions('HARDWARE', 'CPU_SERIES').map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setForm({ ...form, cpuSeries: opt })}
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs font-code text-slate-600 hover:border-[var(--tamin-primary)] dark:border-slate-700 dark:text-slate-300"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium">حافظه RAM</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.ramSize || ''}
                      onChange={(e) => setForm({ ...form, ramSize: e.target.value })}
                      placeholder="8 GB"
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {getOptions('HARDWARE', 'RAM_SIZE').map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setForm({ ...form, ramSize: opt })}
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs font-code text-slate-600 hover:border-[var(--tamin-primary)] dark:border-slate-700 dark:text-slate-300"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium">هارد / SSD</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.storageDetails || ''}
                      onChange={(e) => setForm({ ...form, storageDetails: e.target.value })}
                      placeholder="256 GB SSD"
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {getOptions('HARDWARE', 'STORAGE').map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setForm({ ...form, storageDetails: opt })}
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs font-code text-slate-600 hover:border-[var(--tamin-primary)] dark:border-slate-700 dark:text-slate-300"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Category-Specific Single Fields */}
              {isMonitor && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium">سایز نمایشگر</label>
                  <div className="flex flex-wrap gap-1.5">
                    {getOptions('HARDWARE', 'MONITOR_SIZE').map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setForm({ ...form, screenSize: sz })}
                        className={`rounded-lg border px-3 py-1.5 text-xs ${
                          form.screenSize === sz
                            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isUps && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium">توان خروجی</label>
                  <div className="flex flex-wrap gap-1.5">
                    {getOptions('HARDWARE', 'UPS_RATING').map((rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => setForm({ ...form, powerRating: rt })}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-code ${
                          form.powerRating === rt
                            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {rt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isVoip && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium">شماره داخلی VoIP</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.voipExtension || ''}
                    onChange={(e) => setForm({ ...form, voipExtension: toEnglishDigits(e.target.value) })}
                    placeholder="104"
                    className="input-field font-code w-48 rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
              )}

              {/* Serial + Network Smart IP */}
              <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium">شماره سریال</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.serialNumber || ''}
                      onChange={(e) => setForm({ ...form, serialNumber: toEnglishDigits(e.target.value) })}
                      className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium">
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
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium">نشانی IP شعبه</label>
                      <div className="flex items-stretch" dir="ltr">
                        <span className="font-code flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 px-3 text-base font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                          {subnetPrefix}
                        </span>
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={3}
                          value={lastOctet}
                          onChange={(e) => setLastOctet(normalizeLastOctet(e.target.value))}
                          placeholder="1..254"
                          className="input-field font-code w-24 rounded-r-lg px-2.5 py-2 text-center text-base font-bold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium">نود پچ‌پنل</label>
                      <select
                        value={form.networkNode || ''}
                        onChange={(e) => setForm({ ...form, networkNode: e.target.value })}
                        className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                      >
                        <option value="">— انتخاب نود —</option>
                        {nodes.map((n) => (
                          <option key={n.id} value={n.nodeCode}>
                            {n.nodeCode} ({n.status === 'idle' ? 'آزاد' : n.status === 'active' ? 'فعال' : 'رزرو'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium">نشانی MAC</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={form.macAddress || ''}
                        onChange={(e) => setForm({ ...form, macAddress: e.target.value.toUpperCase() })}
                        placeholder="AA:BB:CC:DD:EE:FF"
                        className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Assignment: Searchable Employee Picker + Unit */}
              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">همکار تحویل‌گیرنده</label>
                  <button
                    type="button"
                    onClick={() => setEmpPickerTarget('form')}
                    className="input-field flex w-full items-center justify-between rounded-lg px-3.5 py-2 text-right text-sm"
                  >
                    <span className={form.currentEmployeeName ? 'font-medium' : 'text-slate-400'}>
                      {form.currentEmployeeName || 'انتخاب همکار با جستجو...'}
                    </span>
                    <UserSearch className="h-4 w-4 text-slate-400" />
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium">واحد محل استقرار</label>
                  <select
                    value={form.currentLocationName || ''}
                    onChange={(e) => setForm({ ...form, currentLocationName: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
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
                  <label className="mb-1.5 block text-xs font-medium">توضیحات</label>
                  <textarea
                    rows={2}
                    value={form.notes || ''}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary rounded-lg px-5 py-2 text-sm font-semibold"
                >
                  {saving ? 'در حال ذخیره...' : editingId ? 'ذخیره تغییرات' : 'ثبت تجهیز'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {transferAsset && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-lg rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-[1.14rem] font-semibold">تحویل و جابجایی تجهیز</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-code">{transferAsset.assetCode}</span> | {buildAssetDisplayTitle(transferAsset)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferAsset(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmTransfer} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium">تحویل‌گیرنده جدید</label>
                <button
                  type="button"
                  onClick={() => setEmpPickerTarget('transfer')}
                  className="input-field flex w-full items-center justify-between rounded-lg px-3.5 py-2 text-right text-sm"
                >
                  <span className={transferForm.toEmployeeName ? 'font-medium' : 'text-slate-400'}>
                    {transferForm.toEmployeeName || 'انتخاب همکار با جستجو...'}
                  </span>
                  <UserSearch className="h-4 w-4 text-slate-400" />
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">واحد مقصد</label>
                <select
                  value={transferForm.toLocation}
                  onChange={(e) => setTransferForm({ ...transferForm, toLocation: e.target.value })}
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
                <label className="mb-1.5 block text-xs font-medium">علت انتقال</label>
                <select
                  value={transferForm.transferReason}
                  onChange={(e) => setTransferForm({ ...transferForm, transferReason: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                >
                  {transferReasons.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">شماره سند یا صورتجلسه</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={transferForm.documentNumber}
                    onChange={(e) => setTransferForm({ ...transferForm, documentNumber: toEnglishDigits(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">وضعیت جدید</label>
                  <select
                    value={transferForm.status}
                    onChange={(e) => setTransferForm({ ...transferForm, status: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  >
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferAsset(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  انصراف
                </button>
                <button type="submit" disabled={saving} className="btn-primary rounded-lg px-5 py-2 text-sm font-semibold">
                  ثبت انتقال
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Asset Transfer History Modal */}
      {historyAsset && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel flex max-h-[82vh] w-full max-w-xl flex-col rounded-xl shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-[1.14rem] font-semibold">تاریخچه نقل‌وانتقال تجهیز</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-code">{historyAsset.assetCode}</span> | {buildAssetDisplayTitle(historyAsset)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryAsset(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {assetTransfers.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">سابقه نقلی برای این تجهیز ثبت نشده است.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {assetTransfers.map((tr) => (
                    <div key={tr.id} className="py-3 text-sm">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatJalali(tr.transferDate)}</span>
                        <span>{tr.documentNumber ? `سند ${toPersianDigits(tr.documentNumber)}` : tr.transferReason}</span>
                      </div>
                      <div className="mt-1 font-medium">
                        {`${tr.fromEmployeeName || tr.fromLocation || 'انبار'}  ←  ${tr.toEmployeeName || tr.toLocation || 'انبار'}`}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {[tr.toLocation, tr.transferReason].filter(Boolean).join(' | ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
            }));
          } else if (empPickerTarget === 'transfer') {
            setTransferForm((prev) => ({
              ...prev,
              toEmployeeId: emp ? emp.id : null,
              toEmployeeName: emp ? emp.fullName : '',
              toLocation: emp?.defaultLocation || prev.toLocation,
            }));
          }
        }}
        onClose={() => setEmpPickerTarget(null)}
      />

      {/* USB Barcode & Green-Ink Plate Scanner */}
      <PlateScannerModal
        open={scannerTarget !== null}
        branchCode={branch.branchCode}
        onDetected={(code) => {
          if (scannerTarget === 'search') {
            setSearch(code);
          } else if (scannerTarget === 'form') {
            setForm((prev) => ({ ...prev, assetCode: code }));
          }
        }}
        onClose={() => setScannerTarget(null)}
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
