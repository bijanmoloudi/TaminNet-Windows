import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ASSET_CATEGORIES, type ConfigOption } from '../types/taminnet';
import { toPersianDigits } from '../utils/jalali';

interface PresetsViewProps {
  configOptions: ConfigOption[];
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const CONFIG_CATEGORIES: Array<{ key: string; label: string; groups: string[]; ltrValue?: boolean }> = [
  { key: 'BRAND', label: 'برند تجهیزات', groups: [...ASSET_CATEGORIES], ltrValue: true },
  {
    key: 'MODEL',
    label: 'مدل تجهیزات',
    groups: ['HP', 'Canon', 'Brother', 'Kodak', 'LG', 'Samsung', 'ASUS', 'Lenovo', 'Dell', 'Cisco', 'Faran', 'APC', 'MikroTik'],
    ltrValue: true,
  },
  {
    key: 'HARDWARE',
    label: 'مشخصات سخت‌افزاری',
    groups: ['CPU_TYPE', 'CPU_SERIES', 'RAM_SIZE', 'STORAGE', 'MOTHERBOARD', 'CASE_NAME', 'MONITOR_SIZE', 'UPS_RATING'],
    ltrValue: true,
  },
  { key: 'JOB_ROLE', label: 'سمت‌های سازمانی', groups: ['ALL'] },
  { key: 'RACK', label: 'رک‌های شبکه', groups: ['ALL'] },
  { key: 'REPAIR_TYPE', label: 'انواع تعمیرات', groups: ['ALL'] },
  { key: 'REPAIR_VENDOR', label: 'مراکز تعمیرات و پیمانکاران', groups: ['ALL'] },
  { key: 'TRANSFER_REASON', label: 'علل انتقال اموال', groups: ['ALL'] },
  { key: 'CONSUMABLE_CAT', label: 'دسته‌های قطعات مصرفی', groups: ['ALL'] },
  { key: 'CONSUMABLE_UNIT', label: 'واحدهای شمارش مصرفی', groups: ['ALL'] },
];

export function PresetsView({ configOptions, onRefreshAll, onToast }: PresetsViewProps) {
  const [activeCat, setActiveCat] = useState<string>('BRAND');
  const [newOptGroup, setNewOptGroup] = useState<string>('کامپیوتر');
  const [newOptValue, setNewOptValue] = useState('');
  const [search, setSearch] = useState('');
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

  const optionsInCat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return configOptions.filter((o) => {
      if (o.category !== activeCat) return false;
      if (!q) return true;
      return `${o.optionValue} ${o.itemGroup}`.toLowerCase().includes(q);
    });
  }, [configOptions, activeCat, search]);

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
      onToast('گزینه جدید به لیست تعاریف پایه اضافه شد.');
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مدیریت تعاریف و انتخاب‌های سریع</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`۱۰ دسته قابل ویرایش | ${toPersianDigits(configOptions.length)} گزینه ثبت‌شده برای تکمیل خودکار فرم‌ها`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setResetConfirmCat('ALL')}
          className="inline-flex items-center gap-2 rounded-lg border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          بازنشانی کل تعاریف به پیش‌فرض
        </button>
      </div>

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
                  setSearch('');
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
        </div>

        <div className="surface-panel rounded-xl p-5 lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-[1.14rem] font-semibold">{activeCatMeta.label}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {toPersianDigits(optionsInCat.length)} گزینه در این دسته
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="فیلتر گزینه‌ها..."
                  className="input-field w-full rounded-lg py-1.5 pl-3 pr-8 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setResetConfirmCat(activeCat)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                بازنشانی دسته
              </button>
            </div>
          </div>

          <form onSubmit={handleAddOption} className="flex flex-wrap items-end gap-2.5">
            {activeCatMeta.groups[0] !== 'ALL' && (
              <div className="w-48">
                <label className="mb-1 block text-xs font-medium">زیرگروه</label>
                <ComboInput
                  value={newOptGroup}
                  onChange={setNewOptGroup}
                  options={availableGroups}
                  ltr={activeCat === 'MODEL' || activeCat === 'HARDWARE'}
                />
              </div>
            )}
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs font-medium">
                مقدار جدید <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                dir={activeCatMeta.ltrValue ? 'ltr' : 'rtl'}
                value={newOptValue}
                onChange={(e) => setNewOptValue(e.target.value)}
                placeholder="مقدار گزینه را وارد کنید..."
                className={`input-field w-full rounded-lg px-3 py-2 text-sm ${
                  activeCatMeta.ltrValue ? 'font-code text-left' : 'text-right'
                }`}
                required
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              افزودن
            </button>
          </form>

          <div className="max-h-[430px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {optionsInCat.map((opt) => (
              <div key={opt.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className={activeCatMeta.ltrValue ? 'font-code font-medium' : 'font-medium'}>
                    {opt.optionValue}
                  </span>
                  {opt.itemGroup !== 'ALL' && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      | {opt.itemGroup}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteOptTarget(opt)}
                  className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  aria-label="حذف گزینه"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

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
            ? 'آیا از بازنشانی تمام ۱۰ دسته تعاریف پایه به مقادیر استاندارد پیش‌فرض مطمئن هستید؟'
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
