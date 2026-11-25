import React, { useMemo, useState } from 'react';
import { AlertTriangle, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { Branch, ConfigOption, Consumable } from '../types/taminnet';
import { formatJalali, toPersianDigits } from '../utils/jalali';

interface ConsumablesViewProps {
  branch: Branch;
  consumables: Consumable[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function ConsumablesView({
  branch,
  consumables,
  configOptions,
  onRefresh,
  onToast,
}: ConsumablesViewProps) {
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Consumable | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'کارتریج و تونر',
    compatibleModel: '',
    quantity: 1,
    minThreshold: 2,
    unit: 'عدد',
    notes: '',
  });

  const [deleteTarget, setDeleteTarget] = useState<Consumable | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = configOptions.filter((o) => o.category === 'CONSUMABLE_CAT').map((o) => o.optionValue);
  const units = configOptions.filter((o) => o.category === 'CONSUMABLE_UNIT').map((o) => o.optionValue);

  const lowStockCount = useMemo(
    () => consumables.filter((c) => c.quantity <= c.minThreshold).length,
    [consumables]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return consumables.filter((c) => {
      if (onlyLowStock && c.quantity > c.minThreshold) return false;
      if (!q) return true;
      return [c.name, c.category, c.compatibleModel, c.notes].join(' ').toLowerCase().includes(q);
    });
  }, [consumables, search, onlyLowStock]);

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      category: categories[0] || 'کارتریج و تونر',
      compatibleModel: '',
      quantity: 1,
      minThreshold: 2,
      unit: units[0] || 'عدد',
      notes: '',
    });
    setFormOpen(true);
  };

  const openEdit = (c: Consumable) => {
    setEditing(c);
    setForm({
      name: c.name,
      category: c.category,
      compatibleModel: c.compatibleModel,
      quantity: c.quantity,
      minThreshold: c.minThreshold,
      unit: c.unit,
      notes: c.notes,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      onToast('نام قطعه مصرفی الزامی است.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.updateConsumable(editing.id, form);
        onToast('قطعه مصرفی به‌روزرسانی شد.');
      } else {
        await api.createConsumable(branch.id, form);
        onToast('قطعه مصرفی جدید ثبت شد.');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره قطعه مصرفی', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (item: Consumable, delta: number) => {
    try {
      await api.adjustConsumable(item.id, delta);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تغییر موجودی', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteConsumable(deleteTarget.id);
      onToast('قطعه مصرفی حذف شد.');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">انبار قطعات مصرفی</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`${toPersianDigits(consumables.length)} قلم کالا | ${toPersianDigits(lowStockCount)} قلم در آستانه اتمام`}
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          افزودن قطعه مصرفی
        </button>
      </div>

      <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو با نام کالا، مدل سازگار یا دسته..."
            className="input-field w-full rounded-lg py-2 pl-4 pr-10 text-sm"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setOnlyLowStock(false)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              !onlyLowStock
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            همه اقلام
          </button>
          <button
            type="button"
            onClick={() => setOnlyLowStock(true)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              onlyLowStock
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            کسری موجودی ({toPersianDigits(lowStockCount)})
          </button>
        </div>
      </div>

      <div className="surface-panel overflow-hidden rounded-xl">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
            قطعه مصرفی ثبت نشده است.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-right text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <th className="px-4 py-3 whitespace-nowrap">نام کالا</th>
                  <th className="px-4 py-3 whitespace-nowrap">دسته و مدل سازگار</th>
                  <th className="px-4 py-3 whitespace-nowrap">موجودی فعلی</th>
                  <th className="px-4 py-3 whitespace-nowrap">وضعیت انبار</th>
                  <th className="px-4 py-3 whitespace-nowrap">بروزرسانی</th>
                  <th className="px-4 py-3 text-left whitespace-nowrap">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((item) => {
                  const isLow = item.quantity <= item.minThreshold;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-medium">{item.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {[item.category, item.compatibleModel].filter(Boolean).join(' | ') || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdjust(item, -1)}
                            disabled={item.quantity <= 0}
                            className="rounded border border-slate-300 p-1 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                            aria-label="کاهش موجودی"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[60px] text-center font-semibold tabular-nums">
                            {toPersianDigits(item.quantity)} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjust(item, 1)}
                            className="rounded border border-slate-300 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                            aria-label="افزایش موجودی"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {isLow ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            نیازمند شارژ (حداقل {toPersianDigits(item.minThreshold)})
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">موجودی کافی</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatJalali(item.updatedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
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

      {formOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-lg rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editing ? 'ویرایش قطعه مصرفی' : 'افزودن قطعه مصرفی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  نام قطعه مصرفی <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="کارتریج تونر 26A"
                  className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">دسته‌بندی</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">مدل سازگار</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.compatibleModel}
                    onChange={(e) => setForm({ ...form, compatibleModel: e.target.value })}
                    placeholder="HP M402dn"
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">موجودی</label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">حداقل هشدار</label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={form.minThreshold}
                    onChange={(e) => setForm({ ...form, minThreshold: Number(e.target.value) })}
                    className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">واحد شمارش</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  >
                    {units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">توضیحات</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
                >
                  انصراف
                </button>
                <button type="submit" disabled={saving} className="btn-primary rounded-lg px-5 py-2 text-sm font-semibold">
                  ذخیره
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف قطعه مصرفی"
        message={deleteTarget ? `آیا از حذف «${deleteTarget.name}» از انبار مصرفی مطمئن هستید؟` : ''}
        confirmLabel="حذف"
        loading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
