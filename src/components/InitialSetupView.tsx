import React, { useState } from 'react';
import { Upload, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from './ComboInput';
import { IP_PREFIX_PRESETS } from '../constants/branchPresets';
import type { Branch } from '../types/taminnet';
import { normalizeBranchCode, normalizeSubnetPrefix } from '../utils/format';

interface InitialSetupViewProps {
  onBranchCreated: (branch: Branch) => void;
  onSyncImported: () => void;
}

export function InitialSetupView({ onBranchCreated, onSyncImported }: InitialSetupViewProps) {
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [city, setCity] = useState('');
  const [orgTitle, setOrgTitle] = useState('سازمان تأمین اجتماعی');
  const [itOfficerName, setItOfficerName] = useState('');
  const [subnetPrefix, setSubnetPrefix] = useState('172.31.');
  const [isMergedBranch, setIsMergedBranch] = useState(false);
  const [secondarySubnetPrefix, setSecondarySubnetPrefix] = useState('');
  const [seedStandardLocations, setSeedStandardLocations] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = normalizeBranchCode(branchCode);
    if (code.length !== 4) {
      setError('کد شعبه باید دقیقاً ۴ رقم عددی باشد.');
      return;
    }
    if (!branchName.trim()) {
      setError('نام شعبه الزامی است.');
      return;
    }
    const cleanSecondary = isMergedBranch ? normalizeSubnetPrefix(secondarySubnetPrefix) : '';
    if (isMergedBranch && !cleanSecondary) {
      setError('در حالت شعبه ادغامی، وارد کردن رنج IP دوم ویندوز الزامی است.');
      return;
    }
    setSaving(true);
    try {
      const created = await api.createBranch({
        branchCode: code,
        branchName: branchName.trim(),
        province: 'یزد',
        city: city.trim(),
        orgTitle: orgTitle.trim() || 'سازمان تأمین اجتماعی',
        itOfficerName: itOfficerName.trim(),
        subnetPrefix: normalizeSubnetPrefix(subnetPrefix),
        secondarySubnetPrefix: cleanSecondary,
        seedStandardLocations,
      });
      onBranchCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت شعبه');
    } finally {
      setSaving(false);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await api.mergeSyncJson(parsed, 'SMART');
      onSyncImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در خواندن فایل پشتیبان');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="surface-panel w-full max-w-2xl rounded-xl p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            <img
              src="/icon.png"
              alt="تأمین نت"
              className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm"
            />
            <div>
              <h1 className="text-[1.43rem] font-bold">راه‌اندازی اولیه سامانه تأمین نت</h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                سازمان تأمین اجتماعی | واحد فناوری اطلاعات شعبه
              </p>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" />
            <span>{importing ? 'در حال بازیابی...' : 'بازیابی از بسته USB'}</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              disabled={importing}
              className="hidden"
            />
          </label>
        </div>

        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          برای شروع کار با دیتابیس محلی آفلاین، مشخصات شعبه خود را وارد کنید. پس از ثبت، ۱۶ واحد استاندارد شعبه و ۶ پچ‌پنل A تا F به‌صورت خودکار ایجاد می‌شوند.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              کد ۴ رقمی شعبه <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              maxLength={4}
              value={branchCode}
              onChange={(e) => setBranchCode(normalizeBranchCode(e.target.value))}
              placeholder="6810"
              className="input-field font-code w-full rounded-lg px-3.5 py-2.5 text-left text-sm font-semibold"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">
              نام شعبه <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="شعبه اردکان"
              className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">شهرستان</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="اردکان"
              className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">مسئول فناوری اطلاعات شعبه</label>
            <input
              type="text"
              value={itOfficerName}
              onChange={(e) => setItOfficerName(e.target.value)}
              placeholder="نام و نام خانوادگی"
              className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
            <input
              type="text"
              value={orgTitle}
              onChange={(e) => setOrgTitle(e.target.value)}
              className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">رنج IP اصلی شعبه</label>
            <ComboInput
              value={subnetPrefix}
              onChange={setSubnetPrefix}
              options={IP_PREFIX_PRESETS}
              placeholder="172.31."
              ltr
            />
          </div>

          <div className="surface-subtle space-y-3 rounded-xl p-4 sm:col-span-2">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  این شعبه ادغامی است
                </div>
                <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                  با فعال‌سازی، رنج IP دوم فقط هنگام ثبت تجهیزات ویندوزی روی همان یک نود شبکه نمایش داده می‌شود
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isMergedBranch}
                onClick={() => {
                  setIsMergedBranch((prev) => {
                    const next = !prev;
                    if (next && !secondarySubnetPrefix.trim()) {
                      setSecondarySubnetPrefix('172.31.');
                    }
                    return next;
                  });
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  isMergedBranch ? 'bg-[#4F46E5]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    isMergedBranch ? '-translate-x-6' : '-translate-x-1'
                  }`}
                />
              </button>
            </div>

            {isMergedBranch && (
              <div className="sm:w-1/2">
                <label className="mb-1.5 block text-xs font-semibold text-[#3730A3] dark:text-indigo-300">
                  رنج IP دوم ویندوز
                </label>
                <ComboInput
                  value={secondarySubnetPrefix}
                  onChange={setSecondarySubnetPrefix}
                  options={IP_PREFIX_PRESETS}
                  placeholder="172.31.14."
                  ltr
                />
              </div>
            )}
          </div>

          <div className="surface-subtle flex items-center justify-between gap-4 rounded-xl p-4 sm:col-span-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                ایجاد ۱۶ واحد استاندارد شعبه
              </div>
              <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                در صورت فعال بودن، ۱۶ واحد اداری استاندارد شعبه (همکف) به‌صورت خودکار ایجاد می‌شوند (۶ پچ‌پنل A تا F همیشه ساخته می‌شوند)
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={seedStandardLocations}
              onClick={() => setSeedStandardLocations((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                seedStandardLocations ? 'bg-[var(--tamin-primary)]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                  seedStandardLocations ? '-translate-x-6' : '-translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-5 sm:col-span-2 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>ذخیره‌سازی کاملاً آفلاین و محلی در SQLite</span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-6 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {saving ? 'در حال ایجاد شعبه...' : 'ثبت شعبه و ورود به سامانه'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
