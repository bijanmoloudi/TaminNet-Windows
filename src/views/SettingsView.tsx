import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { COLOR_THEMES, FONT_SCALES, useTheme } from '../context/ThemeContext';
import { ASSET_CATEGORIES, type Branch, type ConfigOption, type ThemeMode } from '../types/taminnet';
import { normalizeBranchCode, normalizeSubnetPrefix } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface SettingsViewProps {
  branches: Branch[];
  activeBranch: Branch;
  configOptions: ConfigOption[];
  onSwitchBranch: (id: number) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const CONFIG_CATEGORIES: Array<{ key: string; label: string; groups: string[] }> = [
  { key: 'BRAND', label: 'برند تجهیزات', groups: [...ASSET_CATEGORIES] },
  { key: 'MODEL', label: 'مدل تجهیزات', groups: ['HP', 'Canon', 'Brother', 'Kodak', 'LG', 'Samsung', 'ASUS', 'Lenovo', 'Dell', 'Cisco', 'Faran', 'APC', 'MikroTik'] },
  {
    key: 'HARDWARE',
    label: 'مشخصات سخت‌افزاری',
    groups: ['CPU_TYPE', 'CPU_SERIES', 'RAM_SIZE', 'STORAGE', 'MOTHERBOARD', 'CASE_NAME', 'MONITOR_SIZE', 'UPS_RATING'],
  },
  { key: 'JOB_ROLE', label: 'سمت‌های سازمانی', groups: ['ALL'] },
  { key: 'RACK', label: 'رک‌های شبکه', groups: ['ALL'] },
  { key: 'REPAIR_TYPE', label: 'انواع تعمیرات', groups: ['ALL'] },
  { key: 'REPAIR_VENDOR', label: 'مراکز تعمیرات و پیمانکاران', groups: ['ALL'] },
  { key: 'TRANSFER_REASON', label: 'علل انتقال اموال', groups: ['ALL'] },
  { key: 'CONSUMABLE_CAT', label: 'دسته‌های قطعات مصرفی', groups: ['ALL'] },
  { key: 'CONSUMABLE_UNIT', label: 'واحدهای شمارش مصرفی', groups: ['ALL'] },
];

export function SettingsView({
  branches,
  activeBranch,
  configOptions,
  onSwitchBranch,
  onRefreshAll,
  onToast,
}: SettingsViewProps) {
  const { settings, setThemeMode, setColorTheme, setFontScale } = useTheme();
  const [section, setSection] = useState<'app' | 'branches' | 'options'>('app');

  // Branch CRUD Modal (NO Patch Panel A checkbox!)
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [branchForm, setBranchForm] = useState({
    branchCode: '',
    branchName: '',
    province: '',
    city: '',
    orgTitle: 'سازمان تأمین اجتماعی',
    itOfficerName: '',
    subnetPrefix: '172.31.11.',
  });
  const [deleteBranchTarget, setDeleteBranchTarget] = useState<Branch | null>(null);

  // Config Options CRUD
  const [activeCat, setActiveCat] = useState<string>('BRAND');
  const [newOptGroup, setNewOptGroup] = useState<string>('کامپیوتر');
  const [newOptValue, setNewOptValue] = useState('');
  const [deleteOptTarget, setDeleteOptTarget] = useState<ConfigOption | null>(null);
  const [resetConfirmCat, setResetConfirmCat] = useState<string | 'ALL' | null>(null);
  const [saving, setSaving] = useState(false);

  const activeCatMeta = CONFIG_CATEGORIES.find((c) => c.key === activeCat) || CONFIG_CATEGORIES[0];

  const availableGroups = useMemo(() => {
    const existing = new Set<string>(activeCatMeta.groups);
    configOptions
      .filter((o) => o.category === activeCat)
      .forEach((o) => existing.add(o.itemGroup));
    return Array.from(existing);
  }, [activeCat, activeCatMeta, configOptions]);

  const optionsInCat = useMemo(
    () => configOptions.filter((o) => o.category === activeCat),
    [configOptions, activeCat]
  );

  const openNewBranch = () => {
    setEditingBranch(null);
    setBranchForm({
      branchCode: '',
      branchName: '',
      province: '',
      city: '',
      orgTitle: 'سازمان تأمین اجتماعی',
      itOfficerName: '',
      subnetPrefix: '172.31.11.',
    });
    setBranchModalOpen(true);
  };

  const openEditBranch = (b: Branch) => {
    setEditingBranch(b);
    setBranchForm({
      branchCode: b.branchCode,
      branchName: b.branchName,
      province: b.province,
      city: b.city,
      orgTitle: b.orgTitle,
      itOfficerName: b.itOfficerName,
      subnetPrefix: b.subnetPrefix,
    });
    setBranchModalOpen(true);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeBranchCode(branchForm.branchCode);
    if (code.length !== 4 || !branchForm.branchName.trim()) {
      onToast('کد شعبه ۴ رقمی و نام شعبه الزامی هستند.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...branchForm,
        branchCode: code,
        branchName: branchForm.branchName.trim(),
        subnetPrefix: normalizeSubnetPrefix(branchForm.subnetPrefix),
      };
      if (editingBranch) {
        await api.updateBranch(editingBranch.id, payload);
        onToast('مشخصات شعبه به‌روزرسانی شد.');
      } else {
        const created = await api.createBranch(payload);
        onSwitchBranch(created.id);
        onToast('شعبه جدید با ۱۶ واحد استاندارد و ۶ پچ‌پنل A تا F ایجاد شد.');
      }
      setBranchModalOpen(false);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره شعبه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBranch = async () => {
    if (!deleteBranchTarget) return;
    setSaving(true);
    try {
      await api.deleteBranch(deleteBranchTarget.id);
      onToast('شعبه و تمامی داده‌های مرتبط با آن حذف شد.');
      setDeleteBranchTarget(null);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف شعبه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOptValue.trim()) return;
    setSaving(true);
    try {
      await api.createConfigOption({
        category: activeCat,
        itemGroup: activeCatMeta.groups[0] === 'ALL' ? 'ALL' : newOptGroup.trim() || activeCatMeta.groups[0],
        optionValue: newOptValue.trim(),
      });
      setNewOptValue('');
      onToast('گزینه جدید به لیست انتخاب سریع اضافه شد.');
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن گزینه', 'error');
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

  const themeModes: Array<{ key: ThemeMode; label: string; icon: React.ReactNode }> = [
    { key: 'LIGHT', label: 'روشن', icon: <Sun className="h-4 w-4" /> },
    { key: 'DARK', label: 'تاریک / شب', icon: <Moon className="h-4 w-4" /> },
    { key: 'SYSTEM', label: 'خودکار سیستم', icon: <Monitor className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[1.43rem] font-bold">تنظیمات و مدیریت پایه</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          تنظیمات اپلیکیشن | مدیریت شعبات مستقل | تعاریف پایه انتخاب سریع
        </p>
      </div>

      {/* Section Switcher */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => setSection('app')}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap ${
            section === 'app'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
          تنظیمات اپلیکیشن
        </button>
        <button
          type="button"
          onClick={() => setSection('branches')}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap ${
            section === 'branches'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          مدیریت شعبات ({toPersianDigits(branches.length)})
        </button>
        <button
          type="button"
          onClick={() => setSection('options')}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap ${
            section === 'options'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          تعاریف پایه و انتخاب سریع
        </button>
      </div>

      {/* 1. تنظیمات اپلیکیشن */}
      {section === 'app' && (
        <div className="space-y-5">
          {/* Display Mode */}
          <div className="surface-panel rounded-xl p-6">
            <h3 className="text-[1.14rem] font-semibold">حالت نمایش</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              انتخاب ظاهر روشن، شب یا پیروی خودکار از تم ویندوز
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {themeModes.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setThemeMode(m.key)}
                  className={`flex items-center justify-center gap-2.5 rounded-xl border px-4 py-3.5 text-sm font-semibold transition-colors ${
                    settings.themeMode === m.key
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 5 Color Themes */}
          <div className="surface-panel rounded-xl p-6">
            <h3 className="text-[1.14rem] font-semibold">تم رنگی سامانه</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              پنج تم رنگی استاندارد با نسخه روشن و شب اختصاصی
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {COLOR_THEMES.map((t) => {
                const active = settings.colorTheme === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setColorTheme(t.key)}
                    className={`flex flex-col items-start gap-3 rounded-xl border p-4 text-right transition-colors ${
                      active
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="h-6 w-6 rounded-md" style={{ backgroundColor: t.primary }} />
                        <span className="h-6 w-6 rounded-md" style={{ backgroundColor: t.secondary }} />
                      </div>
                      {active && <Check className="h-4 w-4 text-[var(--tamin-primary)]" />}
                    </div>
                    <div className="text-sm font-semibold">{t.label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4 Font Scale Levels */}
          <div className="surface-panel rounded-xl p-6">
            <div className="flex items-center gap-2">
              <Type className="h-4 w-4 text-[var(--tamin-primary)]" />
              <h3 className="text-[1.14rem] font-semibold">اندازه فونت سامانه</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              تغییر مقیاس فونت بلافاصله روی تمام صفحات و جداول اعمال می‌شود
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {FONT_SCALES.map((fs) => {
                const active = settings.fontScale === fs.key;
                return (
                  <button
                    key={fs.key}
                    type="button"
                    onClick={() => setFontScale(fs.key)}
                    className={`rounded-xl border px-4 py-3 text-center transition-colors ${
                      active
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-semibold">{fs.label}</div>
                    <div className="font-code mt-1 text-xs text-slate-500 dark:text-slate-400">{fs.factor.toFixed(2)}x</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. مدیریت شعبات */}
      {section === 'branches' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              هر شعبه دارای دیتابیس ایزوله‌شده شامل اموال، پرسنل، واحدها، پچ‌پنل‌ها و تیکت‌های مستقل است.
            </p>
            <button
              type="button"
              onClick={openNewBranch}
              className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              افزودن شعبه جدید
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {branches.map((b) => {
              const isActive = b.id === activeBranch.id;
              return (
                <div
                  key={b.id}
                  className={`surface-panel rounded-xl p-5 ${
                    isActive ? 'ring-1 ring-[var(--tamin-primary)]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold">{b.branchName}</span>
                        <span className="font-code text-xs font-semibold text-[var(--tamin-primary)]">
                          {b.branchCode}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {[b.province, b.city, b.itOfficerName ? `مسئول فناوری: ${b.itOfficerName}` : '']
                          .filter(Boolean)
                          .join(' | ') || b.orgTitle}
                      </div>
                      {b.subnetPrefix && (
                        <div className="font-code mt-1 text-xs text-slate-500 dark:text-slate-400">
                          IP: {b.subnetPrefix}x
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditBranch(b)}
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteBranchTarget(b)}
                        className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                    <span className="text-xs font-semibold text-[var(--tamin-primary)]">
                      {isActive ? 'شعبه فعال فعلی' : ''}
                    </span>
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onSwitchBranch(b.id)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        انتخاب به‌عنوان شعبه فعال
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. تعاریف پایه (10 categories) */}
      {section === 'options' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="surface-panel rounded-xl p-3 lg:col-span-4 space-y-1">
            {CONFIG_CATEGORIES.map((c) => {
              const count = configOptions.filter((o) => o.category === c.key).length;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    setActiveCat(c.key);
                    setNewOptGroup(c.groups[0]);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-right text-xs font-semibold transition-colors ${
                    activeCat === c.key
                      ? 'bg-[var(--tamin-primary)] text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{c.label}</span>
                  <span className="tabular-nums opacity-80">{toPersianDigits(count)}</span>
                </button>
              );
            })}

            <div className="border-t border-slate-200 pt-2 mt-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setResetConfirmCat('ALL')}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 dark:hover:bg-amber-950/30"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                بازنشانی کل تعاریف به پیش‌فرض
              </button>
            </div>
          </div>

          <div className="surface-panel rounded-xl p-5 lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-[1.14rem] font-semibold">{activeCatMeta.label}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {toPersianDigits(optionsInCat.length)} گزینه قابل انتخاب سریع
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetConfirmCat(activeCat)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                بازنشانی این دسته
              </button>
            </div>

            <form onSubmit={handleAddOption} className="flex flex-wrap items-end gap-2.5">
              {activeCatMeta.groups[0] !== 'ALL' && (
                <div className="w-44">
                  <label className="mb-1 block text-xs font-medium">زیرگروه</label>
                  <input
                    type="text"
                    list="config-group-list"
                    value={newOptGroup}
                    onChange={(e) => setNewOptGroup(e.target.value)}
                    className="input-field w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <datalist id="config-group-list">
                    {availableGroups.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>
              )}
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-xs font-medium">
                  مقدار جدید <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={newOptValue}
                  onChange={(e) => setNewOptValue(e.target.value)}
                  placeholder="مقدار گزینه را وارد کنید..."
                  className="input-field w-full rounded-lg px-3 py-2 text-xs"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                افزودن
              </button>
            </form>

            <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {optionsInCat.map((opt) => (
                <div key={opt.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-medium">{opt.optionValue}</span>
                    {opt.itemGroup !== 'ALL' && (
                      <span className="mr-2 text-xs text-slate-500 dark:text-slate-400">
                        | {opt.itemGroup}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteOptTarget(opt)}
                    className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    aria-label="حذف گزینه"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Branch Modal (STRICTLY NO Patch Panel A Checkbox) */}
      {branchModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-lg rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editingBranch ? 'ویرایش مشخصات شعبه' : 'افزودن شعبه جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setBranchModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBranch} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  کد ۴ رقمی شعبه <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={4}
                  value={branchForm.branchCode}
                  onChange={(e) => setBranchForm({ ...branchForm, branchCode: normalizeBranchCode(e.target.value) })}
                  placeholder="6810"
                  className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm font-bold"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  نام شعبه <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={branchForm.branchName}
                  onChange={(e) => setBranchForm({ ...branchForm, branchName: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">استان</label>
                <input
                  type="text"
                  value={branchForm.province}
                  onChange={(e) => setBranchForm({ ...branchForm, province: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">شهرستان</label>
                <input
                  type="text"
                  value={branchForm.city}
                  onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">مسئول فناوری اطلاعات</label>
                <input
                  type="text"
                  value={branchForm.itOfficerName}
                  onChange={(e) => setBranchForm({ ...branchForm, itOfficerName: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">پیشوند شبکه IP شعبه</label>
                <input
                  type="text"
                  dir="ltr"
                  value={branchForm.subnetPrefix}
                  onChange={(e) => setBranchForm({ ...branchForm, subnetPrefix: e.target.value })}
                  placeholder="172.31.11."
                  className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
                <input
                  type="text"
                  value={branchForm.orgTitle}
                  onChange={(e) => setBranchForm({ ...branchForm, orgTitle: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 sm:col-span-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setBranchModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
                >
                  انصراف
                </button>
                <button type="submit" disabled={saving} className="btn-primary rounded-lg px-5 py-2 text-sm font-semibold">
                  ذخیره شعبه
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={Boolean(deleteBranchTarget)}
        title="حذف کامل شعبه"
        message={
          deleteBranchTarget
            ? `آیا از حذف «${deleteBranchTarget.branchName}» و تمامی اموال، پرسنل، پچ‌پنل‌ها و تیکت‌های آن مطمئن هستید؟`
            : ''
        }
        confirmLabel="حذف قطعی شعبه"
        loading={saving}
        onConfirm={handleDeleteBranch}
        onCancel={() => setDeleteBranchTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteOptTarget)}
        title="حذف گزینه پایه"
        message={deleteOptTarget ? `آیا از حذف «${deleteOptTarget.optionValue}» مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDeleteOption}
        onCancel={() => setDeleteOptTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(resetConfirmCat)}
        title="بازنشانی به حالت استاندارد"
        message={
          resetConfirmCat === 'ALL'
            ? 'آیا از بازنشانی تمام ۱۰ دسته تعاریف پایه به مقادیر استاندارد پیش‌فرض مطمئن هستید؟ تغییرات دستی شما جایگزین خواهد شد.'
            : 'آیا از بازنشانی این دسته به مقادیر استاندارد پیش‌فرض مطمئن هستید؟'
        }
        confirmLabel="تأیید بازنشانی"
        danger={false}
        loading={saving}
        onConfirm={handleResetOptions}
        onCancel={() => setResetConfirmCat(null)}
      />
    </div>
  );
}
