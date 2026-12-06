import React, { useMemo, useState } from 'react';
import { Filter, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { BRANDS_BY_SUBTYPE, MODELS_BY_GROUP } from '../constants/branchPresets';
import { ASSET_CATEGORIES, type ConfigOption } from '../types/taminnet';
import { toPersianDigits } from '../utils/jalali';

interface PresetsViewProps {
  configOptions: ConfigOption[];
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const ALL_GROUPS_VALUE = '__ALL__';

const CONFIG_CATEGORIES: Array<{ key: string; label: string; groups: string[]; ltrValue?: boolean }> = [
  {
    key: 'BRAND',
    label: 'برند تجهیزات و مصرفی',
    groups: [...ASSET_CATEGORIES, 'ماوس', 'کیبورد', ...Object.keys(BRANDS_BY_SUBTYPE)],
    ltrValue: true,
  },
  {
    key: 'MODEL',
    label: 'مدل تجهیزات و کارتریج',
    groups: [...Object.keys(MODELS_BY_GROUP), 'کارتریج'],
    ltrValue: true,
  },
  {
    key: 'HARDWARE',
    label: 'مشخصات سخت‌افزاری',
    groups: ['CPU_TYPE', 'CPU_SERIES', 'RAM_SIZE', 'STORAGE', 'MOTHERBOARD', 'CASE_NAME', 'MONITOR_SIZE', 'UPS_RATING'],
    ltrValue: true,
  },
  { key: 'RACK', label: 'رک‌های شبکه', groups: ['ALL'] },
  { key: 'REPAIR_TYPE', label: 'انواع تعمیرات', groups: ['ALL'] },
  { key: 'REPAIR_VENDOR', label: 'مراکز تعمیرات و پیمانکاران', groups: ['ALL'] },
  { key: 'TRANSFER_REASON', label: 'علل انتقال اموال', groups: ['ALL'] },
  { key: 'CONSUMABLE_CAT', label: 'دسته‌های قطعات مصرفی', groups: ['ALL'] },
  { key: 'CONSUMABLE_UNIT', label: 'واحدهای شمارش مصرفی', groups: ['ALL'] },
];

const HARDWARE_GROUP_LABELS: Record<string, string> = {
  CPU_TYPE: 'نوع پردازنده (CPU_TYPE)',
  CPU_SERIES: 'نسل پردازنده (CPU_SERIES)',
  RAM_SIZE: 'ظرفیت رم (RAM_SIZE)',
  STORAGE: 'حافظه / هارد (STORAGE)',
  MOTHERBOARD: 'مادربورد (MOTHERBOARD)',
  CASE_NAME: 'مدل کیس (CASE_NAME)',
  MONITOR_SIZE: 'سایز نمایشگر (MONITOR_SIZE)',
  UPS_RATING: 'توان UPS (UPS_RATING)',
};

export function PresetsView({ configOptions, onRefreshAll, onToast }: PresetsViewProps) {
  const [activeCat, setActiveCat] = useState<string>('BRAND');
  const [selectedGroup, setSelectedGroup] = useState<string>('کامپیوتر');
  const [showAllGroups, setShowAllGroups] = useState<boolean>(false);
  const [newOptValue, setNewOptValue] = useState('');
  const [search, setSearch] = useState('');
  const [deleteOptTarget, setDeleteOptTarget] = useState<ConfigOption | null>(null);
  const [editOptTarget, setEditOptTarget] = useState<ConfigOption | null>(null);
  const [editOptValue, setEditOptValue] = useState('');
  const [resetConfirmCat, setResetConfirmCat] = useState<string | 'ALL' | null>(null);
  const [saving, setSaving] = useState(false);

  const activeCatMeta = CONFIG_CATEGORIES.find((c) => c.key === activeCat) || CONFIG_CATEGORIES[0];
  const hasSubGroups = activeCatMeta.groups[0] !== 'ALL';

  const availableGroups = useMemo(() => {
    const existing = new Set<string>(activeCatMeta.groups);
    configOptions
      .filter((o) => o.category === activeCat)
      .forEach((o) => {
        if (o.itemGroup && o.itemGroup !== 'ALL') existing.add(o.itemGroup);
      });
    return Array.from(existing);
  }, [activeCat, activeCatMeta, configOptions]);

  const effectiveGroup = useMemo(() => {
    if (!hasSubGroups) return 'ALL';
    if (showAllGroups) return ALL_GROUPS_VALUE;
    const clean = selectedGroup.trim();
    return clean || activeCatMeta.groups[0];
  }, [hasSubGroups, showAllGroups, selectedGroup, activeCatMeta]);

  const totalInCat = useMemo(
    () => configOptions.filter((o) => o.category === activeCat).length,
    [configOptions, activeCat]
  );

  // Filter strictly by active category AND selected subgroup (unless user explicitly clicks "همه زیرگروه‌ها")
  const optionsInCat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return configOptions.filter((o) => {
      if (o.category !== activeCat) return false;
      if (hasSubGroups && !showAllGroups) {
        const target = selectedGroup.trim();
        if (target && o.itemGroup.trim().toLowerCase() !== target.toLowerCase()) {
          return false;
        }
      }
      if (!q) return true;
      return `${o.optionValue} ${o.itemGroup}`.toLowerCase().includes(q);
    });
  }, [configOptions, activeCat, hasSubGroups, showAllGroups, selectedGroup, search]);

  const handleSelectCategory = (catKey: string, firstGroup: string) => {
    setActiveCat(catKey);
    setSelectedGroup(firstGroup);
    setShowAllGroups(false);
    setSearch('');
  };

  const handleGroupChange = (val: string) => {
    setSelectedGroup(val);
    if (val.trim()) {
      setShowAllGroups(false);
    }
  };

  const handleAddOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOptValue.trim()) return;
    const targetGroup = hasSubGroups
      ? selectedGroup.trim() || activeCatMeta.groups[0]
      : 'ALL';
    if (hasSubGroups && showAllGroups && !selectedGroup.trim()) {
      onToast('لطفاً ابتدا زیرگروه مورد نظر را انتخاب کنید.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.createConfigOption({
        category: activeCat,
        itemGroup: targetGroup,
        optionValue: newOptValue.trim(),
      });
      setNewOptValue('');
      if (hasSubGroups) setShowAllGroups(false);
      onToast(`گزینه جدید در زیرگروه «${targetGroup}» ذخیره شد.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در افزودن گزینه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOptTarget) return;
    const clean = editOptValue.trim();
    if (!clean) return;
    setSaving(true);
    try {
      await api.updateConfigOption(editOptTarget.id, { optionValue: clean });
      onToast('گزینه پایه با موفقیت ویرایش شد.');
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مدیریت تعاریف و انتخاب‌های سریع</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`۹ دسته قابل ویرایش · ${toPersianDigits(
              configOptions.filter((o) => o.category !== 'JOB_ROLE').length
            )} گزینه ثبت‌شده برای تکمیل خودکار فرم‌ها`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setResetConfirmCat('ALL')}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-400 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          بازنشانی کل تعاریف به پیش‌فرض
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Category List */}
        <div className="surface-panel rounded-xl p-3 lg:col-span-4 space-y-1 self-start">
          <div className="px-3 pb-1.5 pt-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            دسته‌بندی تعاریف پایه
          </div>
          {CONFIG_CATEGORIES.map((c) => {
            const count = configOptions.filter((o) => o.category === c.key).length;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => handleSelectCategory(c.key, c.groups[0])}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-right text-xs font-semibold transition-colors ${
                  activeCat === c.key
                    ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <span>{c.label}</span>
                <span className="tabular-nums opacity-85">{toPersianDigits(count)}</span>
              </button>
            );
          })}
        </div>

        {/* Right Detail & Filtered Options Workspace */}
        <div className="surface-panel rounded-xl p-5 lg:col-span-8 space-y-4">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5 dark:border-slate-800">
            <div>
              <h3 className="text-[1.1rem] font-bold">{activeCatMeta.label}</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {hasSubGroups && !showAllGroups
                  ? `نمایش ${toPersianDigits(optionsInCat.length)} گزینه در زیرگروه «${
                      HARDWARE_GROUP_LABELS[selectedGroup] || selectedGroup
                    }» از مجموع ${toPersianDigits(totalInCat)} گزینه`
                  : `نمایش ${toPersianDigits(optionsInCat.length)} گزینه از مجموع ${toPersianDigits(totalInCat)} گزینه`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="جستجو در گزینه‌ها..."
                  className="input-field h-9 w-full rounded-lg pl-3 pr-8 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setResetConfirmCat(activeCat)}
                className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                بازنشانی دسته
              </button>
            </div>
          </div>

          {/* Subgroup Filter & Add Form */}
          <form
            onSubmit={handleAddOption}
            className="surface-subtle rounded-xl p-4 space-y-3"
          >
            {hasSubGroups && (
              <div className="flex flex-wrap items-end gap-3 border-b border-slate-200/80 pb-3.5 dark:border-slate-800">
                <div className="min-w-[240px] flex-1">
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Filter className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
                    انتخاب و فیلتر زیرگروه
                  </label>
                  <ComboInput
                    value={showAllGroups ? '' : selectedGroup}
                    onChange={handleGroupChange}
                    options={availableGroups}
                    placeholder="انتخاب زیرگروه برای فیلتر گزینه‌ها..."
                    ltr={activeCat === 'HARDWARE'}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllGroups((prev) => !prev)}
                  className={`h-[38px] rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    showAllGroups
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {showAllGroups ? 'فیلتر روی زیرگروه فعال' : 'نمایش همه زیرگروه‌ها'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-end gap-2.5">
              <div className="min-w-[220px] flex-1">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {hasSubGroups && !showAllGroups
                    ? `افزودن مقدار جدید به زیرگروه «${selectedGroup || activeCatMeta.groups[0]}»`
                    : 'افزودن مقدار جدید'}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  dir={activeCatMeta.ltrValue ? 'ltr' : 'rtl'}
                  value={newOptValue}
                  onChange={(e) => setNewOptValue(e.target.value)}
                  placeholder="مقدار گزینه جدید را وارد کنید..."
                  className={`input-field h-[38px] w-full rounded-lg px-3.5 text-sm ${
                    activeCatMeta.ltrValue ? 'font-code text-left' : 'text-right'
                  }`}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex h-[38px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                افزودن گزینه
              </button>
            </div>
          </form>

          {/* Filtered Options Grid */}
          {optionsInCat.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {hasSubGroups && !showAllGroups
                ? `هنوز هیچ گزینه‌ای برای زیرگروه «${effectiveGroup}» ثبت نشده است. می‌توانید از کادر بالا مقدار جدید اضافه کنید.`
                : 'هیچ گزینه‌ای مطابق جستجوی شما یافت نشد.'}
            </div>
          ) : (
            <div className="grid max-h-[430px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
              {optionsInCat.map((opt) => (
                <div
                  key={opt.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 text-sm transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700"
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate font-medium ${
                        activeCatMeta.ltrValue ? 'font-code text-left' : 'text-right'
                      }`}
                    >
                      {opt.optionValue}
                    </div>
                    {(showAllGroups || !hasSubGroups) && opt.itemGroup !== 'ALL' && (
                      <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.itemGroup}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditOptTarget(opt);
                        setEditOptValue(opt.optionValue);
                      }}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      aria-label="ویرایش گزینه"
                      title="ویرایش"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteOptTarget(opt)}
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      aria-label="حذف گزینه"
                      title="حذف"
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

      <DesktopModal
        open={Boolean(editOptTarget)}
        title="ویرایش گزینه پایه"
        subtitle={
          editOptTarget && editOptTarget.itemGroup !== 'ALL'
            ? `زیرگروه: ${HARDWARE_GROUP_LABELS[editOptTarget.itemGroup] || editOptTarget.itemGroup}`
            : activeCatMeta.label
        }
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
              {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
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
            dir={activeCatMeta.ltrValue ? 'ltr' : 'rtl'}
            value={editOptValue}
            onChange={(e) => setEditOptValue(e.target.value)}
            className={`input-field h-[38px] w-full rounded-lg px-3.5 text-sm ${
              activeCatMeta.ltrValue ? 'font-code text-left' : 'text-right'
            }`}
            required
          />
        </div>
      </DesktopModal>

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
            ? 'آیا از بازنشانی تمام ۹ دسته تعاریف پایه به مقادیر استاندارد پیش‌فرض مطمئن هستید؟'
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
