import React, { useState } from 'react';
import { Building2, Upload, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import type { Branch } from '../types/taminnet';
import { normalizeBranchCode, normalizeSubnetPrefix } from '../utils/format';

interface InitialSetupViewProps {
  onBranchCreated: (branch: Branch) => void;
  onSyncImported: () => void;
}

export function InitialSetupView({ onBranchCreated, onSyncImported }: InitialSetupViewProps) {
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [orgTitle, setOrgTitle] = useState('سازمان تأمین اجتماعی');
  const [itOfficerName, setItOfficerName] = useState('');
  const [subnetPrefix, setSubnetPrefix] = useState('172.31.11.');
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
    setSaving(true);
    try {
      const created = await api.createBranch({
        branchCode: code,
        branchName: branchName.trim(),
        province: province.trim(),
        city: city.trim(),
        orgTitle: orgTitle.trim() || 'سازمان تأمین اجتماعی',
        itOfficerName: itOfficerName.trim(),
        subnetPrefix: normalizeSubnetPrefix(subnetPrefix),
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
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: 'var(--tamin-primary)' }}
            >
              <Building2 className="h-6 w-6" />
            </div>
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
            <label className="mb-1.5 block text-xs font-medium">استان</label>
            <input
              type="text"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              placeholder="یزد"
              className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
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
            <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
            <input
              type="text"
              value={orgTitle}
              onChange={(e) => setOrgTitle(e.target.value)}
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

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium">پیشوند شبکه IP شعبه</label>
            <input
              type="text"
              dir="ltr"
              value={subnetPrefix}
              onChange={(e) => setSubnetPrefix(e.target.value)}
              placeholder="172.31.11."
              className="input-field font-code w-full rounded-lg px-3.5 py-2.5 text-left text-sm"
            />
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
