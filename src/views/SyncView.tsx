import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Download,
  FileJson,
  FolderSync,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  Shield,
  Smartphone,
  Upload,
  Usb,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  Branch,
  FtpRemoteBranchFile,
  FtpSyncSettings,
  StorageConfigInfo,
  SyncAgentStatusInfo,
  SyncMergeReport,
  SyncPolicy,
} from '../types/taminnet';
import { formatJalaliDateTime, toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface SyncViewProps {
  branch: Branch;
  storageConfig?: StorageConfigInfo | null;
  onNavigateSettings?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const POLICIES: Array<{ key: SyncPolicy; label: string; desc: string }> = [
  { key: 'SMART', label: 'ادغام هوشمند', desc: 'تکمیل خودکار فیلدهای خالی و اولویت با رکورد جدیدتر' },
  { key: 'PREFER_WINDOWS', label: 'اولویت با ویندوز', desc: 'در صورت تعارض، داده‌های نسخه دسکتاپ حفظ شوند' },
  { key: 'PREFER_ANDROID', label: 'اولویت با مبدأ دریافتی', desc: 'در صورت تعارض، داده‌های فایل دریافتی یا گوشی جایگزین شوند' },
];

export function SyncView({
  branch,
  storageConfig,
  onNavigateSettings,
  onRefresh,
  onToast,
}: SyncViewProps) {
  const edition = storageConfig?.edition || 'DEV';
  const canPushFtp = edition === 'BRANCH' || edition === 'DEV';
  const canPullFtp = edition === 'HQ' || edition === 'DEV';

  const [policy, setPolicy] = useState<SyncPolicy>('SMART');
  const [pin, setPin] = useState('');
  const [pinging, setPinging] = useState(false);
  const [syncingAdb, setSyncingAdb] = useState(false);
  const [mergingFile, setMergingFile] = useState(false);
  const [phoneInfo, setPhoneInfo] = useState<{
    device: string;
    schemaVersion: number;
    platform: string;
    port?: number;
  } | null>(null);
  const [adbError, setAdbError] = useState('');
  const [lastReport, setLastReport] = useState<{
    title: string;
    windowsReport: SyncMergeReport;
    androidReport?: SyncMergeReport | null;
  } | null>(null);

  // Provincial FTP state
  const [ftpSettings, setFtpSettings] = useState<FtpSyncSettings | null>(null);
  const [agentStatus, setAgentStatus] = useState<SyncAgentStatusInfo | null>(null);
  const [ftpHost, setFtpHost] = useState('');
  const [ftpPort, setFtpPort] = useState('21');
  const [ftpUser, setFtpUser] = useState('');
  const [ftpPassword, setFtpPassword] = useState('');
  const [ftpRemoteDir, setFtpRemoteDir] = useState('/TaminNet-Branches');
  const [ftpSecure, setFtpSecure] = useState(false);
  const [ftpAutoSync, setFtpAutoSync] = useState(false);
  const [ftpInterval, setFtpInterval] = useState(60);
  const [hqNativeCode, setHqNativeCode] = useState('8670');
  const [savingFtp, setSavingFtp] = useState(false);
  const [testingFtp, setTestingFtp] = useState(false);
  const [pushingFtp, setPushingFtp] = useState(false);
  const [pullingFtp, setPullingFtp] = useState(false);
  const [listingFtp, setListingFtp] = useState(false);
  const [remoteFiles, setRemoteFiles] = useState<FtpRemoteBranchFile[]>([]);
  const [ftpNotice, setFtpNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    api
      .getFtpSettings()
      .then((resp) => {
        const cfg = resp.settings;
        setFtpSettings(cfg);
        if (resp.agentStatus) setAgentStatus(resp.agentStatus);
        setFtpHost(cfg.host || '');
        setFtpPort(String(cfg.port || 21));
        setFtpUser(cfg.username || '');
        setFtpRemoteDir(cfg.remoteDir || '/TaminNet-Branches');
        setFtpSecure(Boolean(cfg.secure));
        setFtpAutoSync(Boolean(cfg.autoSyncEnabled));
        setFtpInterval(cfg.autoSyncIntervalMinutes || 60);
        setHqNativeCode(cfg.hqNativeBranchCode || (edition === 'HQ' ? branch.branchCode : '8670'));
      })
      .catch(() => {});
  }, [edition, branch.branchCode]);

  const handleSaveFtpSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFtp(true);
    setFtpNotice(null);
    try {
      const updated = await api.updateFtpSettings({
        host: ftpHost.trim(),
        port: Number(toEnglishDigits(ftpPort)) || 21,
        username: ftpUser.trim(),
        ...(ftpPassword.trim() ? { password: ftpPassword } : {}),
        remoteDir: ftpRemoteDir.trim() || '/TaminNet-Branches',
        secure: ftpSecure,
        autoSyncEnabled: ftpAutoSync,
        autoSyncIntervalMinutes: ftpInterval,
        hqNativeBranchCode: toEnglishDigits(hqNativeCode).replace(/\D/g, '').slice(0, 4),
      });
      setFtpSettings(updated.settings);
      setFtpPassword('');
      setFtpNotice({ type: 'success', text: 'تنظیمات سرور FTP استان با موفقیت ذخیره شد.' });
      onToast('تنظیمات FTP ذخیره شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات FTP';
      setFtpNotice({ type: 'error', text: msg });
      onToast(msg, 'error');
    } finally {
      setSavingFtp(false);
    }
  };

  const handleTestFtp = async () => {
    setTestingFtp(true);
    setFtpNotice(null);
    try {
      const res = await api.testFtpConnection({
        host: ftpHost.trim(),
        port: Number(toEnglishDigits(ftpPort)) || 21,
        username: ftpUser.trim(),
        ...(ftpPassword.trim() ? { password: ftpPassword } : {}),
        remoteDir: ftpRemoteDir.trim() || '/TaminNet-Branches',
        secure: ftpSecure,
      });
      if (res.ok) {
        setFtpNotice({
          type: 'success',
          text: res.message || 'اتصال به سرور FTP با موفقیت برقرار شد.',
        });
        onToast('اتصال FTP با موفقیت برقرار شد.');
      } else {
        setFtpNotice({ type: 'error', text: res.message || 'اتصال FTP ناموفق بود.' });
        onToast(res.message || 'اتصال FTP ناموفق بود.', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در تست اتصال FTP';
      setFtpNotice({ type: 'error', text: msg });
      onToast(msg, 'error');
    } finally {
      setTestingFtp(false);
    }
  };

  const handlePushFtp = async () => {
    setPushingFtp(true);
    setFtpNotice(null);
    try {
      const res = await api.pushBranchToFtp(branch.id);
      setFtpNotice({
        type: 'success',
        text: `بکاپ شعبه ${branch.branchCode} با نام ${res.fileName} (${toPersianDigits(Math.max(1, Math.round(res.bytes / 1024)))} کیلوبایت) با موفقیت به سرور FTP استان ارسال شد.`,
      });
      onToast(`اطلاعات شعبه ${branch.branchCode} به FTP استان ارسال شد.`);
      const latest = await api.getFtpSettings().catch(() => null);
      if (latest) setFtpSettings(latest.settings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ارسال بکاپ به FTP';
      setFtpNotice({ type: 'error', text: msg });
      onToast(msg, 'error');
    } finally {
      setPushingFtp(false);
    }
  };

  const handleListRemoteFtp = async () => {
    setListingFtp(true);
    setFtpNotice(null);
    try {
      const res = await api.listRemoteFtpBranchFiles();
      setRemoteFiles(res.files);
      setFtpNotice({
        type: 'success',
        text: `${toPersianDigits(res.files.length)} فایل بکاپ شعبه در سرور FTP شناسایی شد.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در خواندن فهرست فایل‌های FTP';
      setFtpNotice({ type: 'error', text: msg });
      onToast(msg, 'error');
    } finally {
      setListingFtp(false);
    }
  };

  const handlePullFtp = async () => {
    setPullingFtp(true);
    setFtpNotice(null);
    try {
      const res = await api.pullBranchesFromFtp();
      setLastReport({
        title: `نتیجه دریافت یک‌طرفه از FTP استان (${toPersianDigits(res.filesProcessed)} شعبه)`,
        windowsReport: res.report,
      });
      const skipMsg =
        res.skippedNativeFiles.length > 0
          ? ` | ${toPersianDigits(res.skippedNativeFiles.length)} فایل بومی اداره کل جهت محافظت رد شد.`
          : '';
      const errMsg = res.errors.length > 0 ? ` | ${toPersianDigits(res.errors.length)} خطا.` : '';
      setFtpNotice({
        type: res.errors.length > 0 ? 'error' : 'success',
        text: `دریافت و ادغام ${toPersianDigits(res.filesProcessed)} شعبه با موفقیت انجام شد${skipMsg}${errMsg}`,
      });
      onToast(`اطلاعات ${toPersianDigits(res.filesProcessed)} شعبه از FTP استان ادغام شد.`);
      await onRefresh();
      const latest = await api.getFtpSettings().catch(() => null);
      if (latest) setFtpSettings(latest.settings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در دریافت از FTP';
      setFtpNotice({ type: 'error', text: msg });
      onToast(msg, 'error');
    } finally {
      setPullingFtp(false);
    }
  };

  const handleAdbPing = async () => {
    setPinging(true);
    setAdbError('');
    setPhoneInfo(null);
    try {
      const res = await api.adbPing();
      if (res.connected && res.phone) {
        setPhoneInfo({
          device: res.phone.device || res.phone.deviceName || 'گوشی اندروید',
          schemaVersion: res.phone.schemaVersion,
          platform: res.phone.platform,
          port: res.port,
        });
        onToast('اتصال USB با گوشی اندروید برقرار شد.');
      } else {
        setAdbError(res.error || 'گوشی اندروید شناسایی نشد.');
      }
    } catch (err) {
      setAdbError(err instanceof Error ? err.message : 'ارتباط با گوشی برقرار نشد.');
    } finally {
      setPinging(false);
    }
  };

  const handleAdbFullSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = toEnglishDigits(pin).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      onToast('کد امنیتی ۴ رقمی (PIN) نمایش‌داده‌شده در گوشی را وارد کنید.', 'error');
      return;
    }
    setSyncingAdb(true);
    setAdbError('');
    try {
      const res = await api.adbFullSync(cleanPin, policy);
      setLastReport({
        title: 'نتیجه همگام‌سازی مستقیم کابلی (ADB Bridge)',
        windowsReport: res.windowsReport,
        androidReport: res.androidReport,
      });
      onToast('همگام‌سازی کامل دوطرفه با گوشی اندروید با موفقیت انجام شد.');
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در همگام‌سازی کابلی';
      setAdbError(msg);
      onToast(msg, 'error');
    } finally {
      setSyncingAdb(false);
    }
  };

  const handleExportSyncFile = async (onlyActiveBranch: boolean) => {
    try {
      await api.downloadSyncPackage(onlyActiveBranch ? branch.id : undefined);
      onToast('بسته استاندارد TaminNet-Sync.json دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تولید بسته همگام‌سازی', 'error');
    }
  };

  const handleImportSyncFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMergingFile(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.mergeSyncJson(parsed, policy);
      setLastReport({
        title: `نتیجه ادغام فایل ${file.name}`,
        windowsReport: res.report,
      });
      onToast('ادغام هوشمند فایل همگام‌سازی با موفقیت انجام شد.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'فایل انتخاب‌شده معتبر نیست.', 'error');
    } finally {
      setMergingFile(false);
      e.target.value = '';
    }
  };

  const renderReportGrid = (rep: SyncMergeReport) => {
    const items: Array<[string, number]> = [
      ['شعبه منطبق‌شده', rep.branchesMatched ?? rep.branchesProcessed ?? 0],
      ['شعبه ایجادشده', rep.branchesCreated ?? rep.branchesAdded ?? 0],
      ['واحد افزوده‌شده', rep.locationsAdded ?? 0],
      ['همکار جدید', rep.employeesAdded ?? 0],
      ['همکار بروزرسانی‌شده', rep.employeesUpdated ?? 0],
      ['تجهیز جدید', rep.assetsAdded ?? 0],
      ['تجهیز بروزرسانی‌شده', rep.assetsUpdated ?? 0],
      ['پورت شبکه بروزرسانی‌شده', (rep.nodesUpdated ?? 0) + (rep.nodesAdded ?? 0)],
      ['تیکت جدید', rep.ticketsAdded ?? 0],
      ['تیکت بروزرسانی‌شده', rep.ticketsUpdated ?? 0],
      ['مصرفی جدید', rep.consumablesAdded ?? 0],
      ['مصرفی بروزرسانی‌شده', rep.consumablesUpdated ?? 0],
      ['سابقه تحویل مصرفی جدید', rep.consumableIssuesAdded ?? 0],
      ['تاریخچه انتقال جدید', rep.transfersAdded ?? 0],
      ['لاگ سرویس جدید', rep.maintenanceLogsAdded ?? 0],
      ['تعاریف پایه جدید', rep.optionsAdded ?? 0],
    ];
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {items.map(([label, val]) => (
          <div key={label} className="surface-subtle rounded-lg px-3 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
            <div className="mt-0.5 text-base font-bold tabular-nums">{toPersianDigits(val)}</div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Build-Locked Edition Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مرکز همگام‌سازی، شبکه تیمی و FTP استان</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            مدیریت تبادل یک‌طرفه با اداره کل استان، اشتراک‌گذاری تیمی روی سرور 16 و همگام‌سازی با نسخه اندروید (۱.۶)
          </p>
        </div>

        <div className="surface-subtle inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold dark:border-slate-700">
          <Shield className="h-4 w-4 text-[var(--tamin-primary)]" />
          <span>
            {edition === 'BRANCH'
              ? 'نسخه شعب · ارسال یک‌طرفه (قفل‌شده)'
              : edition === 'HQ'
              ? 'نسخه اداره کل استان · دریافت تجمیعی (قفل‌شده)'
              : 'محیط توسعه · دسترسی کامل شعب و اداره کل'}
          </span>
        </div>
      </div>

      {/* Channel 1: Provincial One-Way FTP Synchronization */}
      <section className="surface-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: 'var(--tamin-primary)' }}
            >
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[1.14rem] font-semibold">
                ۱. تبادل یک‌طرفه با سرور FTP استان (شعب ← FTP ← اداره کل)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {edition === 'BRANCH'
                  ? 'نسخه شعب فقط مجاز به ارسال بکاپ شعبه به FTP استان است و هیچ دسترسی برای مشاهده یا دریافت اطلاعات سایر شعب ندارد.'
                  : edition === 'HQ'
                  ? 'دیتابیس اداره کل روی پوشه اشتراکی سرور 16 اداره کل نگهداری می‌شود و فایل‌های شعب تابعه به‌صورت یک‌طرفه از FTP دریافت و ادغام می‌شوند.'
                  : 'ارسال تک‌کلیکی از شعب، دریافت تجمیعی در اداره کل و پشتیبانی از تسک زمان‌بندی خودکار روی سرور 16'}
              </p>
            </div>
          </div>

          {ftpSettings?.lastSyncAt && (
            <div className="text-left text-[11px] text-slate-500 dark:text-slate-400">
              <div>آخرین همگام‌سازی FTP:</div>
              <div className="mt-0.5 font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                {formatJalaliDateTime(ftpSettings.lastSyncAt)}
              </div>
            </div>
          )}
        </div>

        {/* FTP Connection Form */}
        <form onSubmit={handleSaveFtpSettings} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium">آدرس سرور FTP استان</label>
              <input
                type="text"
                dir="ltr"
                value={ftpHost}
                onChange={(e) => setFtpHost(toEnglishDigits(e.target.value))}
                placeholder="172.31.10.20"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">پورت</label>
              <input
                type="text"
                dir="ltr"
                value={ftpPort}
                onChange={(e) => setFtpPort(toEnglishDigits(e.target.value).replace(/\D/g, '').slice(0, 5))}
                placeholder="21"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">نام کاربری FTP</label>
              <input
                type="text"
                dir="ltr"
                value={ftpUser}
                onChange={(e) => setFtpUser(e.target.value)}
                placeholder={edition === 'HQ' ? 'taminnet_hq_ro' : 'taminnet_branch_wo'}
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="text-xs font-medium">رمز عبور FTP</label>
                {ftpSettings?.hasPassword && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <Lock className="h-3 w-3" />
                    ذخیره شده
                  </span>
                )}
              </div>
              <input
                type="password"
                dir="ltr"
                value={ftpPassword}
                onChange={(e) => setFtpPassword(e.target.value)}
                placeholder={ftpSettings?.hasPassword ? '•••••••• (بدون تغییر)' : 'رمز عبور سرور FTP'}
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium">مسیر پوشه روی FTP</label>
              <input
                type="text"
                dir="ltr"
                value={ftpRemoteDir}
                onChange={(e) => setFtpRemoteDir(e.target.value)}
                placeholder="/TaminNet-Branches"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
              />
            </div>

            {canPullFtp && (
              <div>
                <label className="mb-1.5 block text-xs font-medium">کد اداره کل (محافظت‌شده)</label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={4}
                  value={hqNativeCode}
                  onChange={(e) => setHqNativeCode(toEnglishDigits(e.target.value).replace(/\D/g, '').slice(0, 4))}
                  placeholder="8670"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-bold"
                />
              </div>
            )}

            <div className="flex flex-col justify-end gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={ftpSecure}
                  onChange={(e) => setFtpSecure(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>اتصال رمزنگاری‌شده (FTPS / TLS)</span>
              </label>
            </div>
          </div>

          {/* Automatic Background Sync Controls */}
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={ftpAutoSync}
                onChange={(e) => setFtpAutoSync(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>
                {edition === 'HQ'
                  ? 'دریافت خودکار شعب تابعه از FTP در پس‌زمینه (زمان‌بندی داخل برنامه)'
                  : 'ارسال خودکار بکاپ شعبه به FTP استان در پس‌زمینه'}
              </span>
            </label>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">بازه اجرا:</span>
              <select
                value={ftpInterval}
                onChange={(e) => setFtpInterval(Number(e.target.value))}
                disabled={!ftpAutoSync}
                className="input-field h-8 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-50"
              >
                <option value={15}>هر ۱۵ دقیقه</option>
                <option value={30}>هر ۳۰ دقیقه</option>
                <option value={60}>هر ۱ ساعت</option>
                <option value={120}>هر ۲ ساعت</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={savingFtp}
                className="btn-primary h-9 rounded-lg px-4 text-xs font-semibold"
              >
                {savingFtp ? 'در حال ذخیره...' : 'ذخیره تنظیمات FTP'}
              </button>
              <button
                type="button"
                onClick={handleTestFtp}
                disabled={testingFtp}
                className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold"
              >
                {testingFtp ? 'در حال تست اتصال...' : 'تست اتصال به FTP'}
              </button>
            </div>

            <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
              همگام‌سازی خودکار داخل برنامه هنگام باز بودن سیستم به‌صورت مستقل و ایمن عمل می‌کند. برای ارسال یا دریافت کاملاً خودکار در ساعت مشخص (مثلاً هر شب ساعت ۲۲ روی سرور 16 بدون نیاز به باز بودن برنامه یا کپی کل نرم‌افزار روی سرور)، فایل سبک{' '}
              <span className="font-code font-semibold">TaminNet-Sync.exe</span> و{' '}
              <span className="font-code font-semibold">install-sync-service.bat</span> را در پوشه اشتراکی دیتابیس روی سرور 16 قرار داده و یک‌بار اجرا کنید.
            </p>

            {agentStatus && agentStatus.lastRunAt && (
              <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-[11px] dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      agentStatus.status === 'error'
                        ? 'bg-red-500'
                        : agentStatus.status === 'skipped'
                        ? 'bg-sky-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    آخرین اجرای عامل همگام‌سازی سرور 16 (TaminNet-Sync.exe):
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">{agentStatus.message || 'اجرا شد'}</span>
                </div>
                <span className="font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                  {formatJalaliDateTime(agentStatus.lastRunAt)}
                </span>
              </div>
            )}
          </div>
        </form>

        {ftpNotice && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs leading-6 ${
              ftpNotice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
            }`}
          >
            {ftpNotice.text}
          </div>
        )}

        {/* Role-Specific FTP Operations */}
        <div className={`grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 dark:border-slate-800 ${canPushFtp && canPullFtp ? 'lg:grid-cols-2' : ''}`}>
          {canPushFtp && (
            <div className="surface-subtle flex flex-col justify-between gap-3 rounded-xl p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                  <CloudUpload className="h-4 w-4 text-[var(--tamin-primary)]" />
                  ارسال یک‌طرفه بکاپ شعبه به FTP استان
                </div>
                <p className="mt-1 text-xs leading-6 text-slate-600 dark:text-slate-300">
                  فایل بکاپ استاندارد با نام <span className="font-code font-semibold">Branch-{branch.branchCode}.json</span> روی سرور FTP بارگذاری می‌شود. توصیه می‌شود اکانت FTP شعب فقط دسترسی نوشتن (Write-Only) داشته باشد.
                </p>
              </div>
              <button
                type="button"
                disabled={pushingFtp}
                onClick={handlePushFtp}
                className="btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg text-xs font-semibold"
              >
                <CloudUpload className="h-4 w-4" />
                {pushingFtp ? 'در حال ارسال به FTP استان...' : `ارسال فوری اطلاعات شعبه ${toPersianDigits(branch.branchCode)} به FTP استان`}
              </button>
            </div>
          )}

          {canPullFtp && (
            <div className="surface-subtle flex flex-col justify-between gap-3 rounded-xl p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                  <CloudDownload className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  دریافت و ادغام یک‌طرفه شعب تابعه (مخصوص اداره کل)
                </div>
                <p className="mt-1 text-xs leading-6 text-slate-600 dark:text-slate-300">
                  تمام فایل‌های <span className="font-code">Branch-XXXX.json</span> از سرور FTP خوانده و در دیتابیس محلی یا سرور 16 اداره کل ادغام می‌شوند. اطلاعات اداره کل ({toPersianDigits(hqNativeCode || '8670')}) هرگز بازنویسی نمی‌شود.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={listingFtp}
                  onClick={handleListRemoteFtp}
                  className="btn-secondary inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${listingFtp ? 'animate-spin' : ''}`} />
                  {listingFtp ? 'در حال بررسی...' : 'مشاهده فایل‌های شعب در FTP'}
                </button>
                <button
                  type="button"
                  disabled={pullingFtp}
                  onClick={handlePullFtp}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                >
                  <CloudDownload className="h-4 w-4" />
                  {pullingFtp ? 'در حال دریافت و ادغام...' : 'دریافت و ادغام فوری شعب تابعه'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Remote Files Preview Table (HQ / DEV) */}
        {canPullFtp && remoteFiles.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <th className="px-3.5 py-2.5">فایل شعبه روی FTP</th>
                  <th className="px-3.5 py-2.5">کد شعبه</th>
                  <th className="px-3.5 py-2.5">حجم</th>
                  <th className="px-3.5 py-2.5">آخرین ارسال</th>
                  <th className="px-3.5 py-2.5">وضعیت در اداره کل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {remoteFiles.map((rf) => {
                  const isNativeProtected = hqNativeCode && rf.branchCode === hqNativeCode;
                  return (
                    <tr key={rf.fileName}>
                      <td className="font-code px-3.5 py-2 font-semibold" dir="ltr">
                        {rf.fileName}
                      </td>
                      <td className="font-code px-3.5 py-2 font-bold text-[var(--tamin-primary)]">
                        {rf.branchCode}
                      </td>
                      <td className="px-3.5 py-2 tabular-nums">
                        {toPersianDigits(Math.max(1, Math.round((rf.size || 0) / 1024)))} KB
                      </td>
                      <td className="px-3.5 py-2 text-slate-500">
                        {rf.modifiedAt ? formatJalaliDateTime(rf.modifiedAt) : '—'}
                      </td>
                      <td className="px-3.5 py-2">
                        {isNativeProtected ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            رد خودکار (کد محافظت‌شده اداره کل)
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            آماده دریافت و ادغام
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Channel 2: Multi-User Shared Folder on Branch .16 Server */}
      <section className="surface-panel rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[var(--tamin-primary)] dark:bg-slate-800">
              <FolderSync className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">۲. کار تیمی هم‌زمان کارشناسان روی پوشه اشتراکی سرور 16</h3>
              <p className="mt-1 text-xs leading-6 text-slate-600 dark:text-slate-300">
                مسیر فعلی دیتابیس:{' '}
                <span className="font-code font-semibold text-slate-800 dark:text-slate-100" dir="ltr">
                  {storageConfig?.dbPath || 'data/taminnet.db'}
                </span>{' '}
                · وضعیت:{' '}
                <strong className={storageConfig?.isShared ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}>
                  {storageConfig?.isShared
                    ? 'متصل به پوشه اشتراکی سرور 16 (قفل فایل اتمی و بروزرسانی خودکار فعال)'
                    : 'حالت پورتابل / محلی (تک‌کاربره)'}
                </strong>
              </p>
            </div>
          </div>

          {onNavigateSettings && (
            <button
              type="button"
              onClick={onNavigateSettings}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
            >
              <HardDrive className="h-3.5 w-3.5" />
              تغییر مسیر پوشه دیتابیس
            </button>
          )}
        </div>
      </section>

      {/* Conflict Policy Selector */}
      <div className="surface-panel rounded-xl p-5" data-tour="sync-policy">
        <h3 className="text-sm font-semibold">سیاست رفع تعارض در ادغام هوشمند (FTP، USB و فایل JSON)</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {POLICIES.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPolicy(p.key)}
              className={`rounded-xl border p-3.5 text-right transition-colors ${
                policy === p.key
                  ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="text-sm font-semibold">{p.label}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Channels 3 & 4: Direct USB ADB + Offline JSON */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" data-tour="sync-methods">
        {/* Channel 3: Direct ADB Loopback Bridge */}
        <div className="surface-panel flex flex-col justify-between rounded-xl p-6">
          <div>
            <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--tamin-primary)' }}
              >
                <Usb className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-[1.14rem] font-semibold">۳. اتصال مستقیم کابلی USB با نسخه اندروید</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">همگام‌سازی دوطرفه سریع با کابل USB</p>
              </div>
            </div>

            <ol className="mt-4 space-y-2 text-xs leading-6 text-slate-600 dark:text-slate-300">
              <li>۱. گوشی را با کابل USB وصل کرده و در اپلیکیشن موبایل، همگام‌سازی USB را روشن کنید.</li>
              <li>۲. دکمه «اتصال به گوشی» را بزنید و پیام تأیید روی گوشی را قبول کنید.</li>
              <li>۳. کد ۴ رقمی روی گوشی را وارد کرده و «همگام‌سازی کامل دوطرفه» را بزنید.</li>
            </ol>

            {(pinging || syncingAdb) && (
              <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-6 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                در حال اتصال به گوشی... در صورت نمایش پیام روی گوشی، گزینه OK را بزنید.
              </div>
            )}

            {phoneInfo && (
              <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Smartphone className="h-4 w-4 shrink-0" />
                <span>
                  متصل به {phoneInfo.device} | {phoneInfo.platform}
                </span>
              </div>
            )}

            {adbError && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-6 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                {adbError}
              </div>
            )}
          </div>

          <form onSubmit={handleAdbFullSync} className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label className="mb-1.5 block text-xs font-medium">
                  کد امنیتی ۴ رقمی <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(toEnglishDigits(e.target.value).replace(/\D/g, '').slice(0, 4))}
                  placeholder="1234"
                  className="input-field font-code w-full rounded-lg px-3 py-2 text-center text-base font-bold tracking-widest"
                />
              </div>

              <button
                type="button"
                onClick={handleAdbPing}
                disabled={pinging}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {pinging ? 'در حال بررسی...' : 'اتصال به گوشی از طریق USB'}
              </button>
            </div>

            <button
              type="submit"
              disabled={syncingAdb}
              className="btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
            >
              <RefreshCw className={`h-4 w-4 ${syncingAdb ? 'animate-spin' : ''}`} />
              {syncingAdb ? 'در حال همگام‌سازی دوطرفه...' : 'همگام‌سازی کامل دوطرفه'}
            </button>
          </form>
        </div>

        {/* Channel 4: Offline JSON File Exchange */}
        <div className="surface-panel flex flex-col justify-between rounded-xl p-6">
          <div>
            <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--tamin-secondary)' }}
              >
                <FileJson className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-[1.14rem] font-semibold">۴. تبادل فایل آفلاین (بدون نیاز به USB Debugging)</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  انتقال دستی فایل <span className="font-code">TaminNet-Sync.json</span> بین موبایل، شعب و اداره کل
                </p>
              </div>
            </div>

            <ol className="mt-4 space-y-2 text-xs leading-6 text-slate-600 dark:text-slate-300">
              <li>۱. فایل JSON دریافتی از گوشی یا شعبه دیگر را با دکمه زیر انتخاب و ادغام کنید.</li>
              <li>۲. برای انتقال به سیستم دیگر، از خروجی کل شعب یا فقط شعبه فعال استفاده نمایید.</li>
            </ol>
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="btn-primary flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold">
              <Upload className="h-4 w-4" />
              <span>{mergingFile ? 'در حال ادغام هوشمند...' : 'انتخاب و ادغام فایل TaminNet-Sync.json'}</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportSyncFile}
                disabled={mergingFile}
                className="hidden"
              />
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleExportSyncFile(false)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                خروجی همه شعبات (JSON)
              </button>
              <button
                type="button"
                onClick={() => handleExportSyncFile(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                خروجی فقط شعبه فعال
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Merge Report */}
      {lastReport && (
        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
            <h3 className="text-[1.14rem] font-semibold">{lastReport.title}</h3>
          </div>
          {renderReportGrid(lastReport.windowsReport)}
          {lastReport.androidReport && (
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                گزارش اعمال تغییرات روی گوشی اندروید
              </h4>
              {renderReportGrid(lastReport.androidReport)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
