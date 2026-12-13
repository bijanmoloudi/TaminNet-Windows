import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CloudDownload,
  DatabaseBackup,
  Download,
  FolderOpen,
  HardDrive,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sun,
  Trash2,
  Type,
  Upload,
  Usb,
} from 'lucide-react';
import { api } from '../api/client';
import { SmbAuthInlineForm } from '../components/SmbAuthInlineForm';
import { TwoStepConfirmDialog } from '../components/TwoStepConfirmDialog';
import { COLOR_THEMES, FONT_SCALES, useTheme } from '../context/ThemeContext';
import type { AppUpdateCheckResult, Branch, StorageConfigInfo, ThemeMode } from '../types/taminnet';
import { formatBranchTitle } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface SettingsViewProps {
  activeBranch: Branch;
  storageConfig?: StorageConfigInfo | null;
  onStorageSwitched?: () => Promise<void>;
  onNavigateSync: () => void;
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type DangerAction = 'reset_presets' | 'clear_branch' | 'factory_reset' | null;

export function SettingsView({
  activeBranch,
  storageConfig,
  onStorageSwitched,
  onNavigateSync,
  onRefreshAll,
  onToast,
}: SettingsViewProps) {
  const { settings, setThemeMode, setColorTheme, setFontScale } = useTheme();
  const [restoring, setRestoring] = useState(false);
  const [dangerAction, setDangerAction] = useState<DangerAction>(null);
  const [executingDanger, setExecutingDanger] = useState(false);

  // Storage path management (Server 16 Shared SMB vs Portable Local)
  const [sharedPathInput, setSharedPathInput] = useState(
    storageConfig?.isShared ? storageConfig.dataDir : ''
  );
  const [copyExistingOnSwitch, setCopyExistingOnSwitch] = useState(true);
  const [testingPath, setTestingPath] = useState(false);
  const [switchingStorage, setSwitchingStorage] = useState(false);
  const [probeMsg, setProbeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSmbAuth, setShowSmbAuth] = useState(false);

  // FTP App Update Checker & Downloader (Option 2)
  const [updateRemoteDir, setUpdateRemoteDir] = useState('/TaminNet-Updates');
  const [savingUpdateDir, setSavingUpdateDir] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateCheckResult, setUpdateCheckResult] = useState<AppUpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState('');
  const [downloadedUpdate, setDownloadedUpdate] = useState<{
    version: string;
    fileName: string;
    savedPath: string;
    bytes: number;
    sha256Verified: boolean;
  } | null>(null);

  useEffect(() => {
    if (storageConfig?.isShared && storageConfig.dataDir) {
      setSharedPathInput(storageConfig.dataDir);
    }
  }, [storageConfig]);

  useEffect(() => {
    api
      .getFtpSettings()
      .then((resp) => {
        if (resp.settings?.updateRemoteDir) {
          setUpdateRemoteDir(resp.settings.updateRemoteDir);
        }
      })
      .catch(() => {});
  }, []);

  const branchTitle = formatBranchTitle(activeBranch.branchName);

  const themeModes: Array<{ key: ThemeMode; label: string; icon: React.ReactNode }> = [
    { key: 'LIGHT', label: 'روشن', icon: <Sun className="h-4 w-4" /> },
    { key: 'DARK', label: 'تاریک / شب', icon: <Moon className="h-4 w-4" /> },
    { key: 'SYSTEM', label: 'خودکار سیستم', icon: <Monitor className="h-4 w-4" /> },
  ];

  const handleTestSharedStorage = async () => {
    if (!sharedPathInput.trim()) {
      onToast('لطفاً مسیر پوشه اشتراکی سرور 16 را وارد کنید.', 'error');
      return;
    }
    setTestingPath(true);
    setProbeMsg(null);
    try {
      const res = await api.testStorageDir(sharedPathInput.trim());
      if (res.valid && res.writable) {
        const text = res.hasExistingDb
          ? 'اتصال موفق · فایل دیتابیس آماده (taminnet.db) در این پوشه شناسایی شد.'
          : 'اتصال و مجوز نوشتن در پوشه تأیید شد. دیتابیس در این مسیر ذخیره خواهد شد.';
        setProbeMsg({ ok: true, text });
        setShowSmbAuth(false);
        onToast('دسترسی به پوشه شبکه تأیید شد.');
      } else {
        setProbeMsg({ ok: false, text: res.error || 'دسترسی به پوشه برقرار نشد.' });
        if (res.needsAuth || res.isShared) setShowSmbAuth(true);
        onToast(res.error || 'خطا در دسترسی به پوشه', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در بررسی پوشه';
      setProbeMsg({ ok: false, text: msg });
      if (sharedPathInput.trim().startsWith('\\\\') || sharedPathInput.trim().startsWith('//')) {
        setShowSmbAuth(true);
      }
      onToast(msg, 'error');
    } finally {
      setTestingPath(false);
    }
  };

  const handleSwitchToSharedStorage = async () => {
    if (!sharedPathInput.trim()) {
      onToast('مسیر پوشه اشتراکی را وارد کنید.', 'error');
      return;
    }
    setSwitchingStorage(true);
    try {
      await api.switchStorageDir({
        mode: 'SHARED_SMB',
        dataDir: sharedPathInput.trim(),
        copyCurrentIfMissing: copyExistingOnSwitch,
      });
      setShowSmbAuth(false);
      onToast('مسیر دیتابیس به پوشه اشتراکی سرور 16 تغییر یافت.');
      if (onStorageSwitched) await onStorageSwitched();
      await onRefreshAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در تغییر مسیر دیتابیس';
      setProbeMsg({ ok: false, text: msg });
      if (sharedPathInput.trim().startsWith('\\\\') || sharedPathInput.trim().startsWith('//')) {
        setShowSmbAuth(true);
      }
      onToast(msg, 'error');
    } finally {
      setSwitchingStorage(false);
    }
  };

  const handleResetToPortableStorage = async () => {
    setSwitchingStorage(true);
    try {
      await api.switchStorageDir({
        mode: 'PORTABLE',
        dataDir: storageConfig?.portableDefaultDir || '',
        copyCurrentIfMissing: copyExistingOnSwitch,
      });
      setSharedPathInput('');
      setProbeMsg(null);
      onToast('مسیر دیتابیس به پوشه پورتابل / محلی بازگردانده شد.');
      if (onStorageSwitched) await onStorageSwitched();
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در بازگشت به حالت پورتابل', 'error');
    } finally {
      setSwitchingStorage(false);
    }
  };

  const handleSaveUpdateDir = async () => {
    setSavingUpdateDir(true);
    setUpdateError('');
    try {
      const resp = await api.updateFtpSettings({
        updateRemoteDir: updateRemoteDir.trim() || '/TaminNet-Updates',
      });
      if (resp.settings.updateRemoteDir) setUpdateRemoteDir(resp.settings.updateRemoteDir);
      onToast('مسیر پوشه به‌روزرسانی روی FTP ذخیره شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ذخیره مسیر پوشه آپدیت';
      setUpdateError(msg);
      onToast(msg, 'error');
    } finally {
      setSavingUpdateDir(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError('');
    setDownloadedUpdate(null);
    try {
      if (updateRemoteDir.trim()) {
        await api.updateFtpSettings({ updateRemoteDir: updateRemoteDir.trim() }).catch(() => {});
      }
      const res = await api.checkFtpUpdate();
      setUpdateCheckResult(res);
      if (res.updateAvailable) {
        onToast(`نسخه جدید ${res.latestVersion} روی سرور FTP آماده دانلود است.`);
      } else {
        onToast('نرم‌افزار شما به آخرین نسخه موجود به‌روز است.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'بررسی نسخه جدید ناموفق بود.';
      setUpdateError(msg);
      setUpdateCheckResult(null);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleDownloadUpdate = async () => {
    setDownloadingUpdate(true);
    setUpdateError('');
    try {
      const res = await api.downloadFtpUpdate();
      setDownloadedUpdate(res);
      onToast(`فایل ${res.fileName} با موفقیت دانلود شد.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'دانلود نسخه جدید ناموفق بود.';
      setUpdateError(msg);
      onToast(msg, 'error');
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleBackupDownload = async (onlyActiveBranch: boolean) => {
    try {
      await api.downloadSyncPackage(onlyActiveBranch ? activeBranch.id : undefined);
      onToast('فایل پشتیبان استاندارد JSON با موفقیت ذخیره شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه پشتیبان', 'error');
    }
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.mergeSyncJson(parsed, 'SMART');
      onToast(
        `بازیابی انجام شد | ${toPersianDigits(res.report.assetsAdded + res.report.assetsUpdated)} تجهیز | ${toPersianDigits(res.report.employeesAdded + res.report.employeesUpdated)} همکار`
      );
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'فایل پشتیبان معتبر نیست.', 'error');
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  const executeDangerAction = async () => {
    if (!dangerAction) return;
    setExecutingDanger(true);
    try {
      if (dangerAction === 'reset_presets') {
        await api.resetConfigOptions();
        onToast('تمام تعاریف پایه به مقادیر استاندارد پیش‌فرض بازگردانی شد.');
      } else if (dangerAction === 'clear_branch') {
        await api.clearBranchData(activeBranch.id);
        onToast(`اطلاعات عملیاتی ${branchTitle} پاکسازی شد.`);
      } else if (dangerAction === 'factory_reset') {
        await api.factoryReset();
        onToast('سامانه به وضعیت اولیه بازگردانی شد.');
      }
      setDangerAction(null);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در اجرای عملیات', 'error');
    } finally {
      setExecutingDanger(false);
    }
  };

  const dangerDialogConfig = (() => {
    if (dangerAction === 'reset_presets') {
      return {
        title: 'بازگردانی تعاریف پایه به پیش‌فرض',
        step1Message:
          'تمام برندها، مدل‌ها و مشخصات سخت‌افزاری که دستی اضافه کرده‌اید حذف شده و فهرست استاندارد پیش‌فرض جایگزین می‌شود.',
        step2Prompt: 'این عملیات لیست انتخاب سریع فرم‌ها را به حالت پیش‌فرض برمی‌گرداند.',
        confirmKeyword: 'بازنشانی',
        finalActionLabel: 'بازگردانی تعاریف پایه',
      };
    }
    if (dangerAction === 'clear_branch') {
      return {
        title: `پاکسازی داده‌های ${branchTitle}`,
        step1Message:
          'تمام اموال، پرسنل، تاریخچه انتقال‌ها، تیکت‌های تعمیرات و قطعات مصرفی این شعبه حذف و تمام پورت‌های پچ‌پنل آزاد می‌شوند. خود شعبه و واحدها حفظ می‌گردند.',
        step2Prompt: 'پیش از ادامه مطمئن شوید از اطلاعات شعبه فایل پشتیبان JSON تهیه کرده‌اید.',
        confirmKeyword: activeBranch.branchCode,
        finalActionLabel: 'پاکسازی کامل شعبه',
      };
    }
    return {
      title: 'بازگردانی کامل سامانه به حالت اولیه',
      step1Message:
        'تمامی شعبات، اموال، پرسنل، شبکه، تیکت‌ها و قطعات مصرفی حذف شده و برنامه به صفحه راه‌اندازی اولیه برمی‌گردد.',
      step2Prompt: 'این عملیات غیرقابل بازگشت است. تنها در صورتی ادامه دهید که پشتیبان کامل دارید.',
      confirmKeyword: 'حذف کامل',
      finalActionLabel: 'پاکسازی و بازگردانی کامل',
    };
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[1.43rem] font-bold">تنظیمات اپلیکیشن</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            تنظیمات ظاهر، مسیر دیتابیس (پورتابل / سرور 16)، پشتیبان‌گیری و پاکسازی
          </p>
        </div>
        <div className="surface-subtle rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
          نسخه ۱.۶.۰
          {storageConfig?.edition === 'HQ'
            ? ' · فناوری اطلاعات اداره کل'
            : storageConfig?.edition === 'BRANCH'
            ? ' · فناوری اطلاعات شعبه'
            : ''}
        </div>
      </div>

      {/* Card 1: ظاهر و نمایش برنامه */}
      <section className="surface-panel rounded-xl p-6 space-y-6" data-tour="settings-appearance">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <Palette className="h-5 w-5 text-[var(--tamin-primary)]" />
          <div>
            <h3 className="text-[1.14rem] font-semibold">۱. ظاهر و نمایش برنامه</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تنظیم حالت نمایش، تم رنگی و اندازه فونت
            </p>
          </div>
        </div>

        {/* Display Mode */}
        <div>
          <label className="mb-2.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            حالت نمایش
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {themeModes.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setThemeMode(m.key)}
                className={`flex items-center justify-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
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
        <div>
          <label className="mb-2.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            تم رنگی استاندارد
          </label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {COLOR_THEMES.map((t) => {
              const active = settings.colorTheme === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setColorTheme(t.key)}
                  className={`flex flex-col items-start gap-2.5 rounded-xl border p-3.5 text-right transition-colors ${
                    active
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="h-5 w-5 rounded" style={{ backgroundColor: t.primary }} />
                      <span className="h-5 w-5 rounded" style={{ backgroundColor: t.secondary }} />
                    </div>
                    {active && <Check className="h-4 w-4 text-[var(--tamin-primary)]" />}
                  </div>
                  <div className="text-xs font-semibold">{t.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 Font Scale Levels + Live Preview */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <label className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Type className="h-3.5 w-3.5" />
              اندازه فونت
            </label>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {FONT_SCALES.map((fs) => {
                const active = settings.fontScale === fs.key;
                return (
                  <button
                    key={fs.key}
                    type="button"
                    onClick={() => setFontScale(fs.key)}
                    className={`rounded-xl border px-3 py-3 text-center transition-colors ${
                      active
                        ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-semibold">{fs.label}</div>
                    <div className="font-code mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {fs.factor.toFixed(2)}x
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="surface-subtle rounded-xl p-4 lg:col-span-5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">پیش‌نمایش زنده</div>
            <div className="mt-2 text-[1.14rem] font-bold">
              {branchTitle} · کد {toPersianDigits(activeBranch.branchCode)}
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              نمونه نمایش متن استاندارد جداول و فرم‌های مدیریت اموال در اندازه فونت انتخابی.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-code font-semibold text-[var(--tamin-primary)]" dir="ltr">
                {activeBranch.branchCode}/3533
              </span>
              <span className="text-slate-400">|</span>
              <span className="font-code text-slate-600 dark:text-slate-300" dir="ltr">
                {activeBranch.subnetPrefix || '172.31.11.'}45
              </span>
              <span className="text-slate-400">|</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">فعال</span>
            </div>
          </div>
        </div>
      </section>

      {/* Card 2: مسیر ذخیره‌سازی دیتابیس (پورتابل / پوشه اشتراکی سرور 16) */}
      <section className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-[var(--tamin-primary)]" />
            <div>
              <h3 className="text-[1.14rem] font-semibold">۲. مسیر ذخیره‌سازی دیتابیس (پورتابل / سرور اشتراکی 16)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                انتخاب پوشه محلی کنار نسخه پورتابل یا اتصال تیمی به پوشه اشتراکی سرور 16
              </p>
            </div>
          </div>
          <span
            className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
              storageConfig?.isShared
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {storageConfig?.isShared ? 'حالت تیمی · پوشه اشتراکی سرور 16' : 'حالت پورتابل / محلی'}
          </span>
        </div>

        <div className="surface-subtle space-y-2 rounded-xl p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-500">مسیر فعال فایل دیتابیس:</span>
            <span className="font-code font-bold text-slate-800 dark:text-slate-100" dir="ltr">
              {storageConfig?.dbPath || 'data/taminnet.db'}
            </span>
          </div>
          <div className="border-t border-slate-200/80 pt-2 leading-6 text-slate-600 dark:border-slate-800 dark:text-slate-300">
            <strong>نکته جابجایی نسخه پورتابل:</strong> برای انتقال برنامه به کامپیوتر دیگر یا فلش، فقط فایل اجرایی (
            <span className="font-code">TaminNet-Portable-1.6.0.exe</span>)، پوشه{' '}
            <span className="font-code">data</span> و در صورت وجود فایل{' '}
            <span className="font-code">taminnet-storage.json</span> را همراه هم کپی کنید.
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              مسیر پوشه اشتراکی سرور 16 (UNC یا درایو مپ‌شده)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                dir="ltr"
                value={sharedPathInput}
                onChange={(e) => {
                  setSharedPathInput(e.target.value);
                  setProbeMsg(null);
                }}
                placeholder="\\172.31.11.16\IT\TaminNet-Data"
                className="input-field font-code h-[38px] min-w-[240px] flex-1 rounded-lg px-3 text-left text-xs font-semibold"
              />
              <button
                type="button"
                disabled={testingPath}
                onClick={handleTestSharedStorage}
                className="btn-secondary inline-flex h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {testingPath ? 'در حال بررسی...' : 'بررسی دسترسی'}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={copyExistingOnSwitch}
              onChange={(e) => setCopyExistingOnSwitch(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>در صورت نبود فایل taminnet.db در پوشه مقصد، دیتابیس فعلی به‌صورت خودکار به آنجا کپی شود</span>
          </label>

          {probeMsg && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                probeMsg.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
              }`}
            >
              {probeMsg.ok && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              <span>{probeMsg.text}</span>
            </div>
          )}

          {showSmbAuth && (sharedPathInput.trim().startsWith('\\\\') || sharedPathInput.trim().startsWith('//')) && (
            <SmbAuthInlineForm
              targetPath={sharedPathInput.trim()}
              compact
              submitLabel="احراز هویت و تأیید دسترسی پوشه"
              onAuthenticated={async (res) => {
                setShowSmbAuth(false);
                setProbeMsg({
                  ok: true,
                  text: res.hasExistingDb
                    ? 'احراز هویت شبکه موفق · فایل دیتابیس آماده (taminnet.db) در این پوشه شناسایی شد.'
                    : 'احراز هویت شبکه و مجوز نوشتن در پوشه تأیید شد.',
                });
                onToast(res.message);
              }}
            />
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={switchingStorage || !sharedPathInput.trim()}
              onClick={handleSwitchToSharedStorage}
              className="btn-primary h-9 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
            >
              {switchingStorage ? 'در حال اعمال...' : 'اتصال به پوشه اشتراکی سرور 16'}
            </button>
            <button
              type="button"
              onClick={() => setShowSmbAuth((prev) => !prev)}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {showSmbAuth ? 'بستن فرم احراز هویت شبکه' : 'احراز هویت شبکه (AD / VPN)'}
            </button>
            {storageConfig?.isShared && (
              <button
                type="button"
                disabled={switchingStorage}
                onClick={handleResetToPortableStorage}
                className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
              >
                بازگشت به حالت پورتابل / محلی
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Card 3: بررسی و دانلود نسخه جدید از سرور FTP */}
      <section className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <CloudDownload className="h-5 w-5 text-[var(--tamin-primary)]" />
            <div>
              <h3 className="text-[1.14rem] font-semibold">۳. بررسی و دانلود نسخه جدید برنامه از FTP استان</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                بررسی نسخه جدید در پوشه اختصاصی آپدیت روی FTP (بکاپ خودکار دیتابیس پیش از هر ارتقا به‌صورت خودکار گرفته می‌شود)
              </p>
            </div>
          </div>
          <span className="surface-subtle rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
            نسخه فعلی: ۱.۶.۰
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              مسیر پوشه آپدیت روی سرور FTP
            </label>
            <input
              type="text"
              dir="ltr"
              value={updateRemoteDir}
              onChange={(e) => setUpdateRemoteDir(e.target.value)}
              placeholder="/TaminNet-Updates"
              className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
            />
          </div>
          <button
            type="button"
            disabled={savingUpdateDir}
            onClick={handleSaveUpdateDir}
            className="btn-secondary h-[38px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
          >
            {savingUpdateDir ? 'در حال ذخیره...' : 'ذخیره مسیر'}
          </button>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={handleCheckUpdate}
            className="btn-primary inline-flex h-[38px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'در حال بررسی سرور FTP...' : 'بررسی نسخه جدید'}
          </button>
        </div>

        {updateError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-6 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {updateError}
          </div>
        )}

        {updateCheckResult && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-3 ${
              updateCheckResult.mandatoryUpdate
                ? 'border-red-300 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30'
                : updateCheckResult.updateAvailable
                  ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/25'
                  : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
                <CheckCircle2
                  className={`h-4 w-4 ${
                    updateCheckResult.mandatoryUpdate
                      ? 'text-red-600'
                      : updateCheckResult.updateAvailable
                        ? 'text-emerald-600'
                        : 'text-[var(--tamin-primary)]'
                  }`}
                />
                <span>
                  {updateCheckResult.mandatoryUpdate
                    ? `به‌روزرسانی الزامی به نسخه ${updateCheckResult.latestVersion} (حداقل نسخه مجاز: ${updateCheckResult.minRequiredVersion})`
                    : updateCheckResult.updateAvailable
                      ? `نسخه جدید ${updateCheckResult.latestVersion} آماده دانلود است`
                      : `برنامه به‌روز است (آخرین نسخه منتشرشده: ${updateCheckResult.latestVersion})`}
                </span>
                {updateCheckResult.mandatoryUpdate && (
                  <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    الزامی
                  </span>
                )}
              </div>
              {updateCheckResult.releaseDate && (
                <span className="text-[11px] text-slate-500">تاریخ انتشار: {updateCheckResult.releaseDate}</span>
              )}
            </div>

            {updateCheckResult.notes && (
              <p className="leading-6 text-slate-600 dark:text-slate-300">{updateCheckResult.notes}</p>
            )}

            {(updateCheckResult.updateAvailable || updateCheckResult.mandatoryUpdate) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-200/70 pt-3 dark:border-emerald-900/50">
                <span className="font-code text-[11px] font-semibold text-slate-700 dark:text-slate-200" dir="ltr">
                  {updateCheckResult.fileName}
                </span>
                <button
                  type="button"
                  disabled={downloadingUpdate}
                  onClick={handleDownloadUpdate}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white disabled:opacity-60 ${
                    updateCheckResult.mandatoryUpdate
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloadingUpdate ? 'در حال دانلود از FTP...' : 'دانلود نسخه جدید در پوشه downloads'}
                </button>
              </div>
            )}
          </div>
        )}

        {downloadedUpdate && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 text-xs leading-6 text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100">
            <div className="font-bold">
              فایل نسخه {downloadedUpdate.version} با موفقیت دانلود شد (
              {toPersianDigits(Math.max(1, Math.round(downloadedUpdate.bytes / 1024 / 1024)))} مگابایت
              {downloadedUpdate.sha256Verified ? ' · اصالت فایل تأیید شد' : ''})
            </div>
            <div className="mt-1">
              مسیر فایل دانلودشده:{' '}
              <span className="font-code font-bold" dir="ltr">
                {downloadedUpdate.savedPath}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] opacity-90">
              برای اعمال آپدیت: برنامه فعلی را ببندید، فایل EXE جدید را از مسیر بالا جایگزین فایل پورتابل قبلی کنید و برنامه را باز نمایید. تمام اطلاعات دیتابیس شما کاملاً حفظ می‌شود.
            </div>
          </div>
        )}
      </section>

      {/* Card 4: پشتیبان‌گیری و بازیابی اطلاعات */}
      <section className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <DatabaseBackup className="h-5 w-5 text-[var(--tamin-secondary)]" />
          <div>
            <h3 className="text-[1.14rem] font-semibold">۴. پشتیبان‌گیری و بازیابی اطلاعات</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تهیه و بازیابی فایل پشتیبان (JSON)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => handleBackupDownload(false)}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            تهیه پشتیبان کامل (JSON)
          </button>

          <button
            type="button"
            onClick={() => handleBackupDownload(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            پشتیبان فقط {branchTitle} (JSON)
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
            <Upload className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <span>{restoring ? 'در حال بازیابی...' : 'بازیابی از فایل پشتیبان JSON'}</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreJson}
              disabled={restoring}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={onNavigateSync}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--tamin-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--tamin-primary)] hover:bg-[var(--tamin-primary-soft)] whitespace-nowrap shrink-0"
          >
            <Usb className="h-4 w-4" />
            ورود به مرکز همگام‌سازی و FTP
          </button>
        </div>
      </section>

      {/* Card 5: بازگردانی به پیش‌فرض و پاکسازی */}
      <section className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
          <div>
            <h3 className="text-[1.14rem] font-semibold">۵. بازگردانی به پیش‌فرض و پاکسازی</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              عملیات این بخش با تأیید دو مرحله‌ای انجام می‌شود.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="surface-subtle flex flex-col justify-between rounded-xl p-4">
            <div>
              <div className="text-sm font-semibold">بازگردانی تعاریف پایه</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                بازنشانی لیست برندها، مدل‌ها و قطعات سخت‌افزاری به حالت استاندارد اولیه
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDangerAction('reset_presets')}
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 dark:hover:bg-amber-950/30"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              بازنشانی تعاریف پایه
            </button>
          </div>

          <div className="surface-subtle flex flex-col justify-between rounded-xl p-4">
            <div>
              <div className="text-sm font-semibold">پاکسازی داده‌های شعبه فعال</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                حذف اموال، پرسنل، تیکت‌ها و آزادسازی پورت‌های {branchTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDangerAction('clear_branch')}
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              پاکسازی شعبه فعال
            </button>
          </div>

          <div className="surface-subtle flex flex-col justify-between rounded-xl p-4">
            <div>
              <div className="text-sm font-semibold">بازگردانی کارخانه‌ای سامانه</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                حذف کل اطلاعات و بازگشت به صفحه راه‌اندازی اولیه
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDangerAction('factory_reset')}
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              پاکسازی کامل سامانه
            </button>
          </div>
        </div>
      </section>

      <TwoStepConfirmDialog
        open={dangerAction !== null}
        title={dangerDialogConfig.title}
        step1Message={dangerDialogConfig.step1Message}
        step2Prompt={dangerDialogConfig.step2Prompt}
        confirmKeyword={dangerDialogConfig.confirmKeyword}
        finalActionLabel={dangerDialogConfig.finalActionLabel}
        loading={executingDanger}
        onConfirm={executeDangerAction}
        onCancel={() => setDangerAction(null)}
      />
    </div>
  );
}
