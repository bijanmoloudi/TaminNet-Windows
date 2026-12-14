import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Plus, RefreshCw, Save, Tag, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { YAZD_ORG_BRANCH_CODES } from '../constants/branchPresets';
import type { AppEdition, AssetPrefixOption, Branch } from '../types/taminnet';
import { normalizeBranchCode } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';
import { DesktopModal } from './DesktopModal';

interface AssetPrefixManagerModalProps {
  open: boolean;
  onClose: () => void;
  branch: Branch;
  edition?: AppEdition;
  onSaved: (updatedBranch: Branch) => void;
}

export function buildLockedAssetPrefixes(branch: Branch, edition?: AppEdition): Array<{ code: string; label: string }> {
  const isHq =
    edition === 'HQ' ||
    normalizeBranchCode(branch.branchCode) === '8670' ||
    String(branch.branchName || '').includes('اداره کل');

  if (isHq) {
    return [{ code: '8670', label: 'اداره کل' }];
  }

  const locked: Array<{ code: string; label: string }> = [];
  const seen = new Set<string>();
  const add = (rawCode: string | undefined, fallbackLabel: string) => {
    const code = normalizeBranchCode(rawCode || '');
    if (code.length !== 4 || seen.has(code)) return;
    seen.add(code);
    const official = YAZD_ORG_BRANCH_CODES.find((c) => c.code === code);
    locked.push({ code, label: official?.label || fallbackLabel });
  };

  add(branch.branchCode, branch.branchName || 'شعبه اصلی');
  if (branch.secondaryBranchCode) {
    add(branch.secondaryBranchCode, 'شعبه ادغامی');
  }
  add('8670', 'اداره کل');

  return locked;
}

export function AssetPrefixManagerModal({
  open,
  onClose,
  branch,
  edition,
  onSaved,
}: AssetPrefixManagerModalProps) {
  const lockedPrefixes = useMemo(() => buildLockedAssetPrefixes(branch, edition), [branch, edition]);
  const lockedCodeSet = useMemo(() => new Set(lockedPrefixes.map((p) => p.code)), [lockedPrefixes]);

  const [enabledCodes, setEnabledCodes] = useState<Set<string>>(new Set());
  const [customItems, setCustomItems] = useState<AssetPrefixOption[]>([]);
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [addError, setAddError] = useState('');
  const [saving, setSaving] = useState(false);

  const officialExtras = useMemo(
    () => YAZD_ORG_BRANCH_CODES.filter((item) => !lockedCodeSet.has(item.code)),
    [lockedCodeSet]
  );

  const officialCodeSet = useMemo(() => new Set(YAZD_ORG_BRANCH_CODES.map((c) => c.code)), []);

  useEffect(() => {
    if (!open) return;
    const saved = Array.isArray(branch.extraAssetPrefixes) ? branch.extraAssetPrefixes : [];
    const nextEnabled = new Set<string>();
    const nextCustom: AssetPrefixOption[] = [];
    for (const item of saved) {
      const code = normalizeBranchCode(item.code);
      if (code.length !== 4 || lockedCodeSet.has(code)) continue;
      if (item.enabled !== false) {
        nextEnabled.add(code);
      }
      if (!officialCodeSet.has(code)) {
        nextCustom.push({
          code,
          label: item.label || `کد ${code}`,
          enabled: item.enabled !== false,
          isCustom: true,
        });
      }
    }
    setEnabledCodes(nextEnabled);
    setCustomItems(nextCustom);
    setNewCode('');
    setNewLabel('');
    setAddError('');
  }, [open, branch, lockedCodeSet, officialCodeSet]);

  const toggleCode = (code: string) => {
    setEnabledCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handleAddCustom = () => {
    setAddError('');
    const code = normalizeBranchCode(newCode);
    const label = newLabel.trim();
    if (code.length !== 4) {
      setAddError('کد پیشوند باید دقیقاً ۴ رقم عددی باشد.');
      return;
    }
    if (lockedCodeSet.has(code)) {
      setAddError('این کد جزو پیشوندهای پیش‌فرض و همیشه فعال است.');
      return;
    }
    if (officialCodeSet.has(code)) {
      setEnabledCodes((prev) => new Set(prev).add(code));
      setNewCode('');
      setNewLabel('');
      return;
    }
    if (customItems.some((c) => c.code === code)) {
      setAddError('این کد قبلاً در لیست پیشوندهای دلخواه اضافه شده است.');
      return;
    }
    const item: AssetPrefixOption = {
      code,
      label: label || `کد ${code}`,
      enabled: true,
      isCustom: true,
    };
    setCustomItems((prev) => [...prev, item]);
    setEnabledCodes((prev) => new Set(prev).add(code));
    setNewCode('');
    setNewLabel('');
  };

  const handleRemoveCustom = (code: string) => {
    setCustomItems((prev) => prev.filter((c) => c.code !== code));
    setEnabledCodes((prev) => {
      const next = new Set(prev);
      next.delete(code);
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: AssetPrefixOption[] = [];
      for (const off of officialExtras) {
        if (enabledCodes.has(off.code)) {
          payload.push({ code: off.code, label: off.label, enabled: true });
        }
      }
      for (const custom of customItems) {
        payload.push({
          code: custom.code,
          label: custom.label,
          enabled: enabledCodes.has(custom.code),
          isCustom: true,
        });
      }
      const updated = await api.updateBranchAssetPrefixes(branch.id, payload);
      onSaved(updated);
      onClose();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'ذخیره پیشوندهای کد اموال ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DesktopModal
      open={open}
      onClose={() => !saving && onClose()}
      maxWidthClass="max-w-xl"
      title={
        <span className="flex items-center gap-2">
          <Tag className="h-5 w-5 text-[#004F9E]" />
          <span>مدیریت پیشوندهای شماره اموال</span>
        </span>
      }
      subtitle="پیشوندهای پیش‌فرض ثابت هستند؛ در صورت نیاز می‌توانید کد سایر شعب استان را فعال کنید."
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-lg bg-[#004F9E] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#003D7A] disabled:opacity-60"
          >
            {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>ذخیره پیشوندها</span>
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Section 1: Locked Defaults */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            <span>پیشوندهای پیش‌فرض (همیشه فعال و غیرقابل حذف)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {lockedPrefixes.map((p) => (
              <div
                key={p.code}
                className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-bold text-[#004F9E] dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-sky-300"
              >
                <span dir="ltr" className="font-mono font-extrabold">
                  {p.code}/
                </span>
                <span>{p.label}</span>
                <Lock className="h-3 w-3 opacity-60" />
              </div>
            ))}
          </div>
        </div>

        {/* Section 2: Toggleable Official Yazd Branches */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              سایر واحدها و شعب استان یزد (قابل فعال‌سازی)
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {toPersianDigits(enabledCodes.size)} پیشوند اضافه فعال است
            </span>
          </div>

          <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/50">
            {officialExtras.map((item) => {
              const checked = enabledCodes.has(item.code);
              return (
                <label
                  key={item.code}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-all select-none ${
                    checked
                      ? 'border-blue-300 bg-white shadow-sm ring-1 ring-blue-500/15 dark:border-blue-700 dark:bg-slate-900'
                      : 'border-slate-200/80 bg-white/60 text-slate-600 hover:bg-white dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCode(item.code)}
                      className="h-4 w-4 rounded border-slate-300 text-[#004F9E] focus:ring-[#004F9E]"
                    />
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                      {item.label}
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                      checked
                        ? 'bg-[#004F9E] text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {item.code}/
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Section 3: Custom 4-digit codes */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-300">
            افزودن کد پیشوند دلخواه (در صورت انتقال تجهیز از خارج فهرست بالا)
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              dir="ltr"
              maxLength={4}
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="کد ۴ رقمی"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center font-mono text-xs sm:w-28 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="عنوان واحد (اختیاری، مثلاً مدیریت درمان)"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleAddCustom}
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>افزودن</span>
            </button>
          </div>

          {addError && <p className="mt-1.5 text-[11.5px] font-medium text-rose-600">{addError}</p>}

          {customItems.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              {customItems.map((c) => {
                const checked = enabledCodes.has(c.code);
                return (
                  <div
                    key={c.code}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCode(c.code)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#004F9E]"
                    />
                    <span dir="ltr" className="font-mono font-bold text-slate-800 dark:text-slate-100">
                      {c.code}/
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">{c.label}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustom(c.code)}
                      className="text-slate-400 hover:text-rose-600"
                      title="حذف پیشوند دلخواه"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DesktopModal>
  );
}
