import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, FolderOpen, HardDrive, KeyRound, Network, Shield, Upload } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from './ComboInput';
import { SmbAuthInlineForm } from './SmbAuthInlineForm';
import { IP_PREFIX_PRESETS } from '../constants/branchPresets';
import type { Branch, StorageConfigInfo } from '../types/taminnet';
import { normalizeBranchCode, normalizeSubnetPrefix } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface InitialSetupViewProps {
  storageConfig?: StorageConfigInfo | null;
  onBranchCreated: (branch: Branch) => void;
  onSyncImported: () => void;
  onStorageSwitched?: () => Promise<void>;
}

export function InitialSetupView({
  storageConfig,
  onBranchCreated,
  onSyncImported,
  onStorageSwitched,
}: InitialSetupViewProps) {
  const [step, setStep] = useState<'storage' | 'branch'>('storage');
  const [storageChoice, setStorageChoice] = useState<'shared' | 'portable'>('shared');
  const [sharedPath, setSharedPath] = useState(
    storageConfig?.isShared && storageConfig?.dataDir ? storageConfig.dataDir : ''
  );
  const [testingPath, setTestingPath] = useState(false);
  const [switchingPath, setSwitchingPath] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    valid: boolean;
    writable: boolean;
    hasExistingDb: boolean;
    needsAuth?: boolean;
    serverHost?: string;
    error?: string;
  } | null>(null);
  const [showSmbAuth, setShowSmbAuth] = useState(false);

  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [city, setCity] = useState('');
  const [orgTitle, setOrgTitle] = useState('سازمان تأمین اجتماعی');
  const [subnetPrefix, setSubnetPrefix] = useState('172.31.');
  const [isMergedBranch, setIsMergedBranch] = useState(false);
  const [secondarySubnetPrefix, setSecondarySubnetPrefix] = useState('');
  const [secondaryBranchCode, setSecondaryBranchCode] = useState('');
  const [seedStandardLocations, setSeedStandardLocations] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (storageConfig?.isShared && storageConfig.dataDir && !sharedPath) {
      setSharedPath(storageConfig.dataDir);
    }
  }, [storageConfig, sharedPath]);

  const isHqEdition = storageConfig?.edition === 'HQ';

  const editionLabel =
    isHqEdition
      ? 'فناوری اطلاعات اداره کل'
      : storageConfig?.edition === 'BRANCH'
      ? 'فناوری اطلاعات شعبه'
      : 'نسخه توسعه و آزمایش';

  const handleTestSharedFolder = async () => {
    setError('');
    setProbeResult(null);
    if (!sharedPath.trim()) {
      setError('لطفاً مسیر پوشه اشتراکی روی سرور 16 را وارد کنید (مثلاً \\\\172.31.11.16\\IT\\TaminNet-Data).');
      return;
    }
    setTestingPath(true);
    try {
      const res = await api.testStorageDir(sharedPath.trim());
      setProbeResult(res);
      if (!res.valid || !res.writable) {
        setError(res.error || 'دسترسی خواندن و نوشتن به پوشه انتخاب‌شده برقرار نشد.');
        if (res.needsAuth || res.isShared) {
          setShowSmbAuth(true);
        }
      } else {
        setShowSmbAuth(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در بررسی پوشه شبکه');
      if (sharedPath.trim().startsWith('\\\\') || sharedPath.trim().startsWith('//')) {
        setShowSmbAuth(true);
      }
    } finally {
      setTestingPath(false);
    }
  };

  const handleBootstrapHq = async () => {
    setError('');
    setSaving(true);
    try {
      const created = await api.bootstrapHqBranch();
      onBranchCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در راه‌اندازی خودکار اداره کل');
    } finally {
      setSaving(false);
    }
  };

  const handleConnectSharedFolder = async () => {
    setError('');
    if (!sharedPath.trim()) {
      setError('مسیر پوشه اشتراکی را وارد کنید.');
      return;
    }
    setSwitchingPath(true);
    try {
      const res = await api.switchStorageDir({
        mode: 'SHARED_SMB',
        dataDir: sharedPath.trim(),
        copyCurrentIfMissing: false,
      });
      if (onStorageSwitched) {
        await onStorageSwitched();
      }
      if (res.branchCount > 0) {
        onSyncImported();
      } else if (isHqEdition) {
        await handleBootstrapHq();
      } else {
        setStep('branch');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در اتصال به پوشه اشتراکی');
      if (sharedPath.trim().startsWith('\\\\') || sharedPath.trim().startsWith('//')) {
        setShowSmbAuth(true);
      }
    } finally {
      setSwitchingPath(false);
    }
  };

  const handleContinuePortable = async () => {
    setError('');
    if (isHqEdition) {
      await handleBootstrapHq();
      return;
    }
    setStep('branch');
  };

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
    const cleanSecondaryCode = isMergedBranch ? normalizeBranchCode(secondaryBranchCode) : '';
    if (isMergedBranch && !cleanSecondary) {
      setError('وارد کردن رنج IP شعبه ادغامی الزامی است.');
      return;
    }
    if (isMergedBranch && cleanSecondaryCode.length !== 4) {
      setError('کد شعبه ادغامی باید دقیقاً ۴ رقم عددی باشد.');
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
        itOfficerName: '',
        subnetPrefix: normalizeSubnetPrefix(subnetPrefix),
        secondarySubnetPrefix: cleanSecondary,
        secondaryBranchCode: cleanSecondaryCode,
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
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            <img
              src="/icon.png"
              alt="تأمین نت"
              className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm"
            />
            <div>
              <h1 className="text-[1.43rem] font-bold">راه‌اندازی اولیه سامانه تأمین نت</h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>سازمان تأمین اجتماعی · نسخه ۱.۶</span>
                <span>|</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--tamin-primary)]">
                  <Shield className="h-3.5 w-3.5" />
                  {editionLabel}
                </span>
              </div>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" />
            <span>{importing ? 'در حال بازیابی...' : 'بازیابی از فایل پشتیبان'}</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              disabled={importing}
              className="hidden"
            />
          </label>
        </div>

        {/* Step Indicator */}
        {!isHqEdition && (
          <div className="mt-5 flex items-center justify-center gap-2.5 text-xs">
            <span
              className={`rounded-lg px-3 py-1.5 font-semibold ${
                step === 'storage'
                  ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              }`}
            >
              ۱. انتخاب محل ذخیره دیتابیس
            </span>
            <span className="text-slate-400">←</span>
            <span
              className={`rounded-lg px-3 py-1.5 font-semibold ${
                step === 'branch'
                  ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              ۲. ثبت مشخصات شعبه
            </span>
          </div>
        )}

        {isHqEdition && (
          <div className="mt-4 rounded-xl border border-[var(--tamin-primary)]/20 bg-[var(--tamin-primary-soft)] px-4 py-3 text-xs leading-6 text-slate-700 dark:text-slate-200">
            <div className="font-bold text-[var(--tamin-primary)]">
              پیکربندی خودکار فناوری اطلاعات اداره کل
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                نام: <strong className="font-bold text-slate-900 dark:text-white">اداره کل</strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                کد:{' '}
                <strong className="font-persian font-bold text-slate-900 tabular-nums dark:text-white">
                  {toPersianDigits('8670')}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                شهرستان: <strong className="font-bold text-slate-900 dark:text-white">یزد</strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                سازمان: <strong className="font-bold text-slate-900 dark:text-white">سازمان تأمین اجتماعی</strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                رنج شبکه:{' '}
                <strong className="font-code font-bold text-slate-900 dark:text-white" dir="ltr">
                  172.31.0
                </strong>
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs leading-6 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {step === 'storage' ? (
          <div className="mt-5 space-y-5">
            <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
              {isHqEdition ? (
                <>
                  پیش از شروع، محل نگهداری فایل دیتابیس (<span className="font-code">taminnet.db</span>) را انتخاب کنید. اگر چند کارشناس فناوری اطلاعات در اداره کل به‌صورت هم‌زمان کار می‌کنند، «حالت تیمی (سرور ۱۶)» را انتخاب نمایید.
                </>
              ) : (
                <>
                  پیش از شروع، محل نگهداری فایل دیتابیس (<span className="font-code">taminnet.db</span>) را انتخاب کنید. اگر چند کارشناس فناوری اطلاعات در شعبه به‌صورت هم‌زمان کار می‌کنند، «حالت تیمی (سرور ۱۶)» را انتخاب نمایید.
                </>
              )}
            </p>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setStorageChoice('shared');
                  setError('');
                }}
                className={`rounded-xl border p-4 text-right transition-colors ${
                  storageChoice === 'shared'
                    ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Network className="h-4 w-4 text-[var(--tamin-primary)]" />
                  حالت تیمی · پوشه اشتراکی (سرور ۱۶)
                </div>
                <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {isHqEdition
                    ? 'مناسب کار هم‌زمان چند کارشناس فناوری اطلاعات اداره کل بدون نصب برنامه روی سرور. اگر همکار اول قبلاً سامانه را راه‌اندازی کرده باشد، مستقیماً وارد همان اطلاعات می‌شوید.'
                    : 'مناسب کار هم‌زمان چند کارشناس فناوری اطلاعات شعبه بدون نصب برنامه روی سرور. اگر همکار اول قبلاً شعبه را ثبت کرده باشد، مستقیماً وارد همان اطلاعات می‌شوید.'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStorageChoice('portable');
                  setError('');
                }}
                className={`rounded-xl border p-4 text-right transition-colors ${
                  storageChoice === 'portable'
                    ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <HardDrive className="h-4 w-4 text-[var(--tamin-primary)]" />
                  حالت پورتابل / محلی (تک‌کاربره)
                </div>
                <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  ذخیره فایل دیتابیس در پوشه <span className="font-code">data</span> کنار فایل اجرایی پورتابل روی همین سیستم یا فلش. هر زمان خواستید از تنظیمات قابل تغییر است.
                </p>
              </button>
            </div>

            {storageChoice === 'shared' ? (
              <div className="surface-subtle space-y-3.5 rounded-xl p-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    مسیر پوشه اشتراکی شبکه (UNC یا درایو مپ‌شده روی سرور 16)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={sharedPath}
                      onChange={(e) => {
                        setSharedPath(e.target.value);
                        setProbeResult(null);
                      }}
                      placeholder="\\172.31.11.16\IT\TaminNet-Data"
                      className="input-field font-code h-[38px] min-w-[220px] flex-1 rounded-lg px-3 text-left text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={handleTestSharedFolder}
                      disabled={testingPath}
                      className="btn-secondary inline-flex h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      {testingPath ? 'در حال بررسی...' : 'بررسی دسترسی پوشه'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    مطمئن شوید کاربران فناوری اطلاعات به این پوشه دسترسی خواندن و نوشتن (Read / Write) دارند.
                  </p>
                </div>

                {probeResult?.valid && probeResult?.writable && (
                  <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      {probeResult.hasExistingDb ? (
                        <span>
                          دیتابیس آماده (<span className="font-code">taminnet.db</span>) در این پوشه شناسایی شد. با کلیک بر دکمه اتصال، مستقیماً وارد اطلاعات{' '}
                          {isHqEdition ? 'اداره کل' : 'شعبه'} می‌شوید.
                        </span>
                      ) : (
                        <span>
                          دسترسی خواندن و نوشتن تأیید شد. دیتابیس جدید در این پوشه ساخته می‌شود و وارد{' '}
                          {isHqEdition ? 'سامانه اداره کل' : 'مرحله ثبت شعبه'} می‌شوید.
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {showSmbAuth && (sharedPath.trim().startsWith('\\\\') || sharedPath.trim().startsWith('//')) && (
                  <SmbAuthInlineForm
                    targetPath={sharedPath.trim()}
                    serverHost={probeResult?.serverHost}
                    compact
                    submitLabel="احراز هویت و بررسی مجدد پوشه"
                    onAuthenticated={async (res) => {
                      setError('');
                      setShowSmbAuth(false);
                      setProbeResult({
                        valid: true,
                        writable: true,
                        hasExistingDb: res.hasExistingDb,
                      });
                    }}
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowSmbAuth((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tamin-primary)] hover:underline"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {showSmbAuth ? 'بستن فرم احراز هویت شبکه' : 'ورود با کاربری Active Directory (در صورت اتصال VPN)'}
                  </button>
                  <button
                    type="button"
                    disabled={switchingPath || saving}
                    onClick={handleConnectSharedFolder}
                    className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
                  >
                    {switchingPath || saving
                      ? 'در حال آماده‌سازی...'
                      : isHqEdition
                        ? 'اتصال به پوشه اشتراکی و ورود به سامانه'
                        : 'اتصال به پوشه اشتراکی و ادامه'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="surface-subtle space-y-3 rounded-xl p-4">
                <div className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                  مسیر فعلی دیتابیس محلی:{' '}
                  <span className="font-code font-semibold text-slate-800 dark:text-slate-100" dir="ltr">
                    {storageConfig?.dbPath || 'data/taminnet.db'}
                  </span>
                </div>
                <div className="flex items-center justify-end border-t border-slate-200/80 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleContinuePortable}
                    className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
                  >
                    {saving
                      ? 'در حال آماده‌سازی...'
                      : isHqEdition
                        ? 'شروع با حالت پورتابل و ورود به سامانه'
                        : 'ادامه با حالت پورتابل / محلی'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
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
                placeholder={storageConfig?.edition === 'HQ' ? '8670' : '6810'}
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
                placeholder={storageConfig?.edition === 'HQ' ? 'مثلاً: اداره کل استان یزد' : 'مثلاً: اردکان'}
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
              <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
              <input
                type="text"
                value={orgTitle}
                onChange={(e) => setOrgTitle(e.target.value)}
                className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium">رنج IP شعبه اصلی</label>
              <ComboInput
                value={subnetPrefix}
                onChange={setSubnetPrefix}
                options={IP_PREFIX_PRESETS}
                placeholder="172.31.11."
                ltr
              />
            </div>

            <div className="surface-subtle rounded-xl p-4 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-100">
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
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      isMergedBranch ? 'bg-[var(--tamin-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                        isMergedBranch ? '-translate-x-6' : '-translate-x-1'
                      }`}
                    />
                  </button>
                  <span>شعبه ادغامی</span>
                </label>

                {isMergedBranch && (
                  <div className="grid w-full grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                        کد ۴ رقمی شعبه ادغامی <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={4}
                        value={secondaryBranchCode}
                        onChange={(e) => setSecondaryBranchCode(normalizeBranchCode(e.target.value))}
                        placeholder="6814"
                        className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                        رنج IP شعبه ادغامی <span className="text-red-600">*</span>
                      </label>
                      <ComboInput
                        value={secondarySubnetPrefix}
                        onChange={setSecondarySubnetPrefix}
                        options={IP_PREFIX_PRESETS}
                        placeholder="172.31.14."
                        ltr
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="surface-subtle flex items-center justify-between gap-4 rounded-xl p-4 sm:col-span-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  ایجاد واحدهای استاندارد شعبه
                </div>
                <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                  ایجاد خودکار واحدهای اداری پیش‌فرض شعبه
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
              <button
                type="button"
                onClick={() => setStep('storage')}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                تغییر محل دیتابیس
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary rounded-lg px-6 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                {saving ? 'در حال ایجاد شعبه...' : 'ثبت شعبه و ورود به سامانه'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
