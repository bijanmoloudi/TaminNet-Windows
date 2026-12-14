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
  Tag,
  Trash2,
  Type,
  Upload,
  Usb,
} from 'lucide-react';
import { api } from '../api/client';
import { AssetPrefixManagerModal } from '../components/AssetPrefixManagerModal';
import { NetworkAccessModal } from '../components/NetworkAccessModal';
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
  const isHqEdition = storageConfig?.edition === 'HQ';
  const server16Placeholder = isHqEdition
    ? '\\\\172.31.0.16\\IT\\TaminNet-HQ-Data'
    : '\\\\172.31.11.16\\IT\\TaminNet-Data';
  const portableExeName = isHqEdition
    ? 'TaminNet-HQ-Portable-1.6.0.exe'
    : 'TaminNet-Branch-Portable-1.6.0.exe';

  const [restoring, setRestoring] = useState(false);
  const [dangerAction, setDangerAction] = useState<DangerAction>(null);
  const [executingDanger, setExecutingDanger] = useState(false);
  const [prefixManagerOpen, setPrefixManagerOpen] = useState(false);

  // Storage path management (Server 16 Shared SMB vs Portable Local)
  const [sharedPathInput, setSharedPathInput] = useState(
    storageConfig?.isShared ? storageConfig.dataDir : ''
  );
  const [copyExistingOnSwitch, setCopyExistingOnSwitch] = useState(true);
  const [testingPath, setTestingPath] = useState(false);
  const [switchingStorage, setSwitchingStorage] = useState(false);
  const [probeMsg, setProbeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSmbAuth, setShowSmbAuth] = useState(false);

  // FTP App Update Checker & Downloader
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
      onToast('لطفاً مسیر پوشه اشتراکی سرور ۱۶ را وارد کنید.', 'error');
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
      onToast('مسیر دیتابیس به پوشه اشتراکی سرور ۱۶ تغییر یافت.');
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
          `تمام اموال، پرسنل، تاریخچه انتقال‌ها، تیکت‌های تعمیرات و قطعات مصرفی ${branchTitle} حذف و تمام پورت‌های پچ‌پنل آزاد می‌شوند. خود واحد و اتاق‌ها حفظ می‌گردند.`,
        step2Prompt: `پیش از ادامه مطمئن شوید از اطلاعات ${branchTitle} فایل پشتیبان JSON تهیه کرده‌اید.`,
        confirmKeyword: activeBranch.branchCode,
        finalActionLabel: `پاکسازی داده‌های ${branchTitle}`,
      };
    }
    return {
      title: 'بازگردانی کامل سامانه به حالت اولیه',
      step1Message:
        'تمامی اطلاعات، اموال، پرسنل، شبکه، تیکت‌ها و قطعات مصرفی حذف شده و برنامه به صفحه راه‌اندازی اولیه برمی‌گردد.',
      step2Prompt: 'این عملیات غیرقابل بازگشت است. تنها در صورتی ادامه دهید که پشتیبان کامل دارید.',
      confirmKeyword: 'حذف کامل',
      finalActionLabel: 'پاکسازی و بازگردانی کامل',
    };
  })();

  return (
    <div className="space-y-6">
      {/* Clean Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[1.43rem] font-bold">تنظیمات اپلیکیشن</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            تنظیمات ظاهر، مسیر دیتابیس (سرور ۱۶ / محلی)، بروزرسانی، پشتیبان‌گیری و نگهداری سامانه
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-200">نسخه ۱.۶.۰</span>
          {storageConfig?.edition && storageConfig.edition !== 'DEV' && (
            <>
              <span aria-hidden="true">·</span>
              <span>{isHqEdition ? 'فناوری اطلاعات اداره کل' : 'فناوری اطلاعات شعبه'}</span>
            </>
          )}
        </div>
      </div>

      {/* Row 1: Appearance & Live Preview (Unified 8/4 Split Panel) */}
      <section className="surface-panel overflow-hidden rounded-xl" data-tour="settings-appearance">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Right 8 cols: Theme, Color, Font Controls */}
          <div className="space-y-5 p-6 lg:col-span-8">
            <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
              <Palette className="h-5 w-5 text-[var(--tamin-primary)]" />
              <div>
                <h3 className="text-base font-bold">ظاهر و نمایش برنامه</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تنظیم حالت نمایش، تم رنگی و اندازه فونت
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              {/* Display Mode */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  حالت نمایش
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {themeModes.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setThemeMode(m.key)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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

              {/* Font Scale */}
              <div>
                <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Type className="h-3.5 w-3.5" />
                  اندازه فونت
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {FONT_SCALES.map((fs) => {
                    const active = settings.fontScale === fs.key;
                    return (
                      <button
                        key={fs.key}
                        type="button"
                        onClick={() => setFontScale(fs.key)}
                        className={`rounded-lg border px-2 py-2 text-center transition-colors ${
                          active
                            ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]'
                            : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="text-xs font-semibold">{fs.label}</div>
                        <div className="font-code mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {fs.factor.toFixed(2)}x
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 5 Color Themes */}
            <div>
              <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                تم رنگی استاندارد
              </label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {COLOR_THEMES.map((t) => {
                  const active = settings.colorTheme === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setColorTheme(t.key)}
                      className={`flex flex-col items-start gap-2 rounded-lg border p-3 text-right transition-colors ${
                        active
                          ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="h-4 w-4 rounded-sm" style={{ backgroundColor: t.primary }} />
                          <span className="h-4 w-4 rounded-sm" style={{ backgroundColor: t.secondary }} />
                        </div>
                        {active && <Check className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />}
                      </div>
                      <div className="text-xs font-semibold">{t.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Left 4 cols: Live Preview Side Rail */}
          <div className="flex flex-col justify-between gap-4 border-t border-slate-200 bg-slate-50/70 p-6 lg:col-span-4 lg:border-r lg:border-t-0 dark:border-slate-800 dark:bg-slate-900/35">
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">پیش‌نمایش زنده</div>
              <div className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                {branchTitle} · کد {toPersianDigits(activeBranch.branchCode)}
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                نمونه نمایش متن استاندارد جداول، کارت‌ها و فرم‌های مدیریت اموال در اندازه فونت و تم انتخابی شما.
              </p>
            </div>

            <div className="space-y-2.5 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">نمونه کد اموال</span>
                <span className="font-code font-bold text-[var(--tamin-primary)]" dir="ltr">
                  {activeBranch.branchCode}/3533
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">نمونه آدرس IP</span>
                <span className="font-code text-slate-700 dark:text-slate-200" dir="ltr">
                  {activeBranch.subnetPrefix || '172.31.11.'}45
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">وضعیت تجهیز</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">فعال</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Row 2: Database Storage (7 cols) + FTP App Update (5 cols) */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Database Storage Path */}
        <section
          className="surface-panel flex flex-col justify-between gap-4 rounded-xl p-6 lg:col-span-7"
          data-tour="settings-storage"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <HardDrive className="h-5 w-5 text-[var(--tamin-primary)]" />
                <div>
                  <h3 className="text-base font-bold">مسیر ذخیره‌سازی دیتابیس (سرور ۱۶ / محلی)</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    اتصال تیمی به پوشه اشتراکی سرور ۱۶ یا نگهداری محلی کنار فایل اجرایی
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold ${
                  storageConfig?.isShared
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {storageConfig?.isShared ? 'حالت تیمی · سرور ۱۶' : 'حالت پورتابل / محلی'}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">مسیر فعال دیتابیس:</span>
                <span
                  className="font-code max-w-full truncate font-semibold text-slate-800 dark:text-slate-100"
                  dir="ltr"
                  title={storageConfig?.dbPath || 'data/taminnet.db'}
                >
                  {storageConfig?.dbPath || 'data/taminnet.db'}
                </span>
              </div>
              <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                در حالت پورتابل، برای جابجایی یا تعویض ویندوز کافی است فایل{' '}
                <span className="font-code font-semibold text-slate-700 dark:text-slate-200">{portableExeName}</span>، پوشه{' '}
                <span className="font-code font-semibold text-slate-700 dark:text-slate-200">data</span> و در صورت وجود{' '}
                <span className="font-code font-semibold text-slate-700 dark:text-slate-200">taminnet-storage.json</span>{' '}
                را کنار هم نگه دارید.
              </p>
            </div>

            <div className="space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  مسیر پوشه اشتراکی سرور ۱۶ (UNC یا درایو مپ‌شده)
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
                    placeholder={server16Placeholder}
                    className="input-field font-code h-[38px] min-w-[200px] flex-1 rounded-lg px-3 text-left text-xs font-semibold"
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

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={copyExistingOnSwitch}
                  onChange={(e) => setCopyExistingOnSwitch(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[var(--tamin-primary)]"
                />
                <span>در صورت نبود فایل taminnet.db در پوشه مقصد، دیتابیس فعلی به‌صورت خودکار کپی شود</span>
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
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={switchingStorage || !sharedPathInput.trim()}
              onClick={handleSwitchToSharedStorage}
              className="btn-primary h-9 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
            >
              {switchingStorage ? 'در حال اعمال...' : 'اتصال به پوشه اشتراکی سرور ۱۶'}
            </button>
            <button
              type="button"
              onClick={() => setShowSmbAuth(true)}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
            >
              <KeyRound className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
              تنظیم دسترسی پوشه شبکه (AD / VPN)
            </button>
            {storageConfig?.isShared && (
              <button
                type="button"
                disabled={switchingStorage}
                onClick={handleResetToPortableStorage}
                className="btn-secondary h-9 rounded-lg px-3.5 text-xs font-semibold"
              >
                بازگشت به حالت محلی
              </button>
            )}
          </div>

          <NetworkAccessModal
            open={showSmbAuth}
            onClose={() => setShowSmbAuth(false)}
            targetPath={sharedPathInput.trim()}
            edition={storageConfig?.edition}
            onAuthenticated={(res, usedPath) => {
              if (usedPath && usedPath !== sharedPathInput.trim()) {
                setSharedPathInput(usedPath);
              }
              setProbeMsg({
                ok: true,
                text: res.probe.hasExistingDb
                  ? 'دسترسی پوشه شبکه برقرار شد · فایل دیتابیس آماده (taminnet.db) در این پوشه شناسایی شد.'
                  : 'دسترسی پوشه شبکه و مجوز نوشتن در پوشه تأیید شد.',
              });
              onToast(res.message);
            }}
          />
        </section>

        {/* FTP App Update Checker */}
        <section
          className="surface-panel flex flex-col justify-between gap-4 rounded-xl p-6 lg:col-span-5"
          data-tour="settings-updates"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <CloudDownload className="h-5 w-5 shrink-0 text-[var(--tamin-primary)]" />
                <div>
                  <h3 className="text-base font-bold">به‌روزرسانی برنامه از FTP استان</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    بررسی و دریافت نسخه جدید از سرور FTP
                  </p>
                </div>
              </div>
              <span className="font-persian text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                نسخه ۱.۶.۰
              </span>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                مسیر پوشه آپدیت روی سرور FTP
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={updateRemoteDir}
                  onChange={(e) => setUpdateRemoteDir(e.target.value)}
                  placeholder="/TaminNet-Updates"
                  className="input-field font-code h-[38px] min-w-0 flex-1 rounded-lg px-3 text-left text-xs font-semibold"
                />
                <button
                  type="button"
                  disabled={savingUpdateDir}
                  onClick={handleSaveUpdateDir}
                  className="btn-secondary h-[38px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                >
                  {savingUpdateDir ? '...' : 'ذخیره'}
                </button>
              </div>
              <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                پیش از اعمال هر نسخه جدید، بکاپ خودکار از دیتابیس گرفته می‌شود و اطلاعات شما کاملاً حفظ می‌گردد.
              </p>
            </div>

            {updateError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-6 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {updateError}
              </div>
            )}

            {updateCheckResult && (
              <div
                className={`space-y-2.5 rounded-xl border p-3.5 text-xs ${
                  updateCheckResult.mandatoryUpdate
                    ? 'border-red-300 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30'
                    : updateCheckResult.updateAvailable
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/25'
                      : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-start gap-2 font-bold text-slate-800 dark:text-slate-100">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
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
                        : `برنامه به‌روز است (آخرین نسخه: ${updateCheckResult.latestVersion})`}
                  </span>
                </div>

                {updateCheckResult.notes && (
                  <p className="leading-5 text-slate-600 dark:text-slate-300">{updateCheckResult.notes}</p>
                )}

                {(updateCheckResult.updateAvailable || updateCheckResult.mandatoryUpdate) && (
                  <button
                    type="button"
                    disabled={downloadingUpdate}
                    onClick={handleDownloadUpdate}
                    className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white disabled:opacity-60 ${
                      updateCheckResult.mandatoryUpdate
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingUpdate ? 'در حال دانلود از FTP...' : `دانلود ${updateCheckResult.fileName}`}
                  </button>
                )}
              </div>
            )}

            {downloadedUpdate && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs leading-6 text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100">
                <div className="font-bold">
                  نسخه {downloadedUpdate.version} دانلود شد (
                  {toPersianDigits(Math.max(1, Math.round(downloadedUpdate.bytes / 1024 / 1024)))} مگابایت
                  {downloadedUpdate.sha256Verified ? ' · اصالت فایل تأیید شد' : ''})
                </div>
                <div className="mt-1 break-all font-code text-[11px] font-semibold" dir="ltr">
                  {downloadedUpdate.savedPath}
                </div>
                <div className="mt-1 text-[11px] opacity-90">
                  برنامه را ببندید، فایل EXE جدید را جایگزین فایل قبلی کنید و دوباره اجرا نمایید.
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdate}
              className="btn-primary inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? 'در حال بررسی سرور FTP...' : 'بررسی وجود نسخه جدید'}
            </button>
          </div>
        </section>
      </div>

      {/* Row 3: Backup & Restore (5 cols) + Reset & Maintenance (7 cols) */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Backup & Restore */}
        <section
          className="surface-panel flex flex-col justify-between gap-4 rounded-xl p-6 lg:col-span-5"
          data-tour="settings-backup"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
              <DatabaseBackup className="h-5 w-5 text-[var(--tamin-secondary)]" />
              <div>
                <h3 className="text-base font-bold">پشتیبان‌گیری و بازیابی اطلاعات</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تهیه نسخه پشتیبان استاندارد JSON یا بازیابی روی سیستم جدید
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleBackupDownload(false)}
                className="btn-primary inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                تهیه پشتیبان کامل
              </button>

              <button
                type="button"
                onClick={() => handleBackupDownload(true)}
                className="btn-secondary inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                پشتیبان فقط {branchTitle}
              </button>

              <label className="btn-secondary inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap">
                <Upload className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>{restoring ? 'در حال بازیابی...' : 'بازیابی از فایل JSON'}</span>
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
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--tamin-primary)] px-3.5 text-xs font-semibold text-[var(--tamin-primary)] transition-colors hover:bg-[var(--tamin-primary-soft)] whitespace-nowrap"
              >
                <Usb className="h-4 w-4" />
                همگام‌سازی و FTP
              </button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setPrefixManagerOpen(true)}
              className="btn-secondary inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold"
            >
              <Tag className="h-3.5 w-3.5 text-[var(--tamin-primary)]" />
              مدیریت پیشوندهای کد اموال ({toPersianDigits((activeBranch.extraAssetPrefixes || []).filter((p) => p.enabled).length)} پیشوند اضافه فعال)
            </button>
            <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
              پیش از تعویض ویندوز یا جابجایی سیستم در حالت محلی، تهیه یک فایل پشتیبان JSON توصیه می‌شود.
            </p>
          </div>

          <AssetPrefixManagerModal
            open={prefixManagerOpen}
            onClose={() => setPrefixManagerOpen(false)}
            branch={activeBranch}
            edition={storageConfig?.edition}
            onSaved={async () => {
              await onRefreshAll();
              onToast('فهرست پیشوندهای شماره اموال با موفقیت ذخیره شد.');
            }}
          />
        </section>

        {/* Danger Zone / Maintenance (Clean Hairline-Divided Rows, NO Nested Cards) */}
        <section className="surface-panel rounded-xl p-6 lg:col-span-7" data-tour="settings-maintenance">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
            <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
            <div>
              <h3 className="text-base font-bold">بازگردانی به پیش‌فرض و پاکسازی</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تمام عملیات این بخش با تأیید دو مرحله‌ای امنیتی انجام می‌شوند.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  بازگردانی تعاریف پایه
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  بازنشانی لیست برندها، مدل‌ها و قطعات سخت‌افزاری به حالت استاندارد اولیه
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDangerAction('reset_presets')}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 px-3.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 dark:hover:bg-amber-950/30 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                بازنشانی تعاریف پایه
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  پاکسازی داده‌های {isHqEdition ? 'اداره کل' : 'شعبه فعال'}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  حذف اموال، پرسنل، تیکت‌ها و آزادسازی پورت‌های {branchTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDangerAction('clear_branch')}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-red-200 px-3.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                پاکسازی {isHqEdition ? 'داده‌های اداره کل' : 'شعبه فعال'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  بازگردانی کارخانه‌ای سامانه
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  حذف کل اطلاعات دیتابیس و بازگشت به صفحه راه‌اندازی اولیه
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDangerAction('factory_reset')}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                پاکسازی کامل سامانه
              </button>
            </div>
          </div>
        </section>
      </div>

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
