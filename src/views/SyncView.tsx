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
  { key: 'SMART', label: 'ادغام هوشمند', desc: 'تکمیل فیلدهای خالی و اولویت با رکورد جدیدتر' },
  { key: 'PREFER_WINDOWS', label: 'اولویت با ویندوز', desc: 'حفظ اطلاعات دسکتاپ در صورت تعارض' },
  { key: 'PREFER_ANDROID', label: 'اولویت با مبدأ دریافتی', desc: 'جایگزینی اطلاعات فایل یا گوشی دریافتی' },
];

export function SyncView({
  branch,
  storageConfig,
  onNavigateSettings,
  onRefresh,
  onToast,
}: SyncViewProps) {
  const edition = storageConfig?.edition || 'DEV';
  const isHqEdition = edition === 'HQ';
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
  const [ftpRemoteDir, setFtpRemoteDir] = useState('/TaminNet-Sync');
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
        setFtpRemoteDir(cfg.remoteDir || '/TaminNet-Sync');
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
        remoteDir: ftpRemoteDir.trim() || '/TaminNet-Sync',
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
        remoteDir: ftpRemoteDir.trim() || '/TaminNet-Sync',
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
        text: `فایل شعبه ${toPersianDigits(branch.branchCode)} با نام ${res.fileName} (${toPersianDigits(Math.max(1, Math.round(res.bytes / 1024)))} کیلوبایت) با موفقیت به سرور FTP استان ارسال شد.`,
      });
      onToast(`اطلاعات شعبه ${toPersianDigits(branch.branchCode)} به FTP استان ارسال شد.`);
      const latest = await api.getFtpSettings().catch(() => null);
      if (latest) setFtpSettings(latest.settings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ارسال اطلاعات به FTP';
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
        text: `${toPersianDigits(res.files.length)} فایل شعبه روی سرور FTP شناسایی شد.`,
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
        title: `نتیجه دریافت اطلاعات شعب از FTP استان (${toPersianDigits(res.filesProcessed)} شعبه)`,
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
      const skippedCount = res.windowsReport?.branchesSkipped ?? 0;
      onToast(
        skippedCount > 0
          ? `همگام‌سازی شعبه ${toPersianDigits(branch.branchCode)} با گوشی انجام شد (${toPersianDigits(skippedCount)} شعبه دیگر روی گوشی بدون تغییر باقی ماند).`
          : 'همگام‌سازی کامل دوطرفه با گوشی اندروید با موفقیت انجام شد.'
      );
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
      const skippedCount = res.report?.branchesSkipped ?? 0;
      const matchedCount = res.report?.branchesMatched ?? 0;
      if (skippedCount > 0 && matchedCount === 0) {
        onToast(
          `فایل انتخاب‌شده متعلق به شعبه ${toPersianDigits(branch.branchCode)} نبود و برای جلوگیری از تداخل وارد دیتابیس نشد.`,
          'error'
        );
      } else if (skippedCount > 0) {
        onToast(
          `ادغام شعبه ${toPersianDigits(branch.branchCode)} انجام شد (${toPersianDigits(skippedCount)} شعبه غیرمرتبط نادیده گرفته شد).`
        );
      } else {
        onToast('ادغام هوشمند فایل همگام‌سازی با موفقیت انجام شد.');
      }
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
      ['تحویل مصرفی جدید', rep.consumableIssuesAdded ?? 0],
      ['تاریخچه انتقال جدید', rep.transfersAdded ?? 0],
      ['لاگ سرویس جدید', rep.maintenanceLogsAdded ?? 0],
      ['تعاریف پایه جدید', rep.optionsAdded ?? 0],
    ];
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {items.map(([label, val]) => (
          <div key={label} className="surface-subtle rounded-lg px-2.5 py-2">
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
            <div className="mt-0.5 text-sm font-bold tabular-nums">{toPersianDigits(val)}</div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Clean Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مرکز همگام‌سازی و FTP استان</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isHqEdition
              ? 'دریافت تجمیعی اطلاعات شعب تابعه از سرور FTP استان، اتصال تیمی روی سرور ۱۶ و همگام‌سازی با نسخه اندروید'
              : 'ارسال اطلاعات شعبه به سرور FTP استان، اتصال تیمی روی سرور ۱۶ و همگام‌سازی با نسخه اندروید'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {edition === 'HQ'
              ? 'نسخه اداره کل استان'
              : edition === 'BRANCH'
                ? 'نسخه شعبه'
                : 'محیط توسعه'}
          </span>
          {ftpSettings?.lastSyncAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                آخرین همگام‌سازی FTP: <strong className="text-slate-700 dark:text-slate-200">{formatJalaliDateTime(ftpSettings.lastSyncAt)}</strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Primary Section: Provincial FTP Connection & Operations (Unified 8/4 Split Panel) */}
      <section className="surface-panel overflow-hidden rounded-xl" data-tour="sync-ftp">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Right 8 cols: FTP Connection Settings Form */}
          <form onSubmit={handleSaveFtpSettings} className="space-y-5 p-6 lg:col-span-8">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--tamin-primary)' }}
              >
                <Server className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-base font-bold">
                  {isHqEdition ? 'تنظیمات اتصال به سرور FTP استان (اداره کل)' : 'تنظیمات اتصال به سرور FTP استان'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isHqEdition
                    ? 'مشخصات اتصال به پوشه دریافت اطلاعات شعب روی سرور FTP استان'
                    : 'مشخصات اتصال به سرور FTP استان برای ارسال منظم و شبانه اطلاعات شعبه'}
                </p>
              </div>
            </div>

            {/* Row 1: Host + Port + Remote Directory */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  آدرس سرور FTP استان
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={ftpHost}
                  onChange={(e) => setFtpHost(toEnglishDigits(e.target.value))}
                  placeholder="172.31.10.20"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">پورت</label>
                <input
                  type="text"
                  dir="ltr"
                  value={ftpPort}
                  onChange={(e) => setFtpPort(toEnglishDigits(e.target.value).replace(/\D/g, '').slice(0, 5))}
                  placeholder="21"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  مسیر پوشه روی FTP
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={ftpRemoteDir}
                  onChange={(e) => setFtpRemoteDir(e.target.value)}
                  placeholder="/TaminNet-Sync"
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
                />
              </div>
            </div>

            {/* Row 2: Username + Password (+ Protected HQ Code for HQ) */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div className={canPullFtp ? 'sm:col-span-5' : 'sm:col-span-6'}>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  نام کاربری FTP
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={ftpUser}
                  onChange={(e) => setFtpUser(e.target.value)}
                  placeholder={isHqEdition ? 'taminnet_hq_ro' : 'taminnet_branch_wo'}
                  className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
                />
              </div>

              <div className={canPullFtp ? 'sm:col-span-4' : 'sm:col-span-6'}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-200">رمز عبور FTP</label>
                  {ftpSettings?.hasPassword && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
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

              {canPullFtp && (
                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    کد محافظت‌شده اداره کل
                  </label>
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
            </div>

            {/* Row 3: Compact Inline Options (No nested boxes) */}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={ftpSecure}
                    onChange={(e) => setFtpSecure(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[var(--tamin-primary)]"
                  />
                  <span>اتصال رمزنگاری‌شده (FTPS / TLS)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={ftpAutoSync}
                    onChange={(e) => setFtpAutoSync(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[var(--tamin-primary)]"
                  />
                  <span>
                    {isHqEdition ? 'دریافت خودکار در پس‌زمینه' : 'ارسال خودکار در پس‌زمینه'}
                  </span>
                </label>

                {ftpAutoSync && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">بازه:</span>
                    <select
                      value={ftpInterval}
                      onChange={(e) => setFtpInterval(Number(e.target.value))}
                      className="input-field h-8 rounded-lg px-2 text-xs font-semibold"
                    >
                      <option value={15}>هر ۱۵ دقیقه</option>
                      <option value={30}>هر ۳۰ دقیقه</option>
                      <option value={60}>هر ۱ ساعت</option>
                      <option value={120}>هر ۲ ساعت</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestFtp}
                  disabled={testingFtp}
                  className="btn-secondary h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
                >
                  {testingFtp ? 'در حال تست...' : 'تست اتصال'}
                </button>
                <button
                  type="submit"
                  disabled={savingFtp}
                  className="btn-primary h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
                >
                  {savingFtp ? 'در حال ذخیره...' : 'ذخیره تنظیمات FTP'}
                </button>
              </div>
            </div>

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
          </form>

          {/* Left 4 cols: FTP Action Rail & Server 16 Nightly Agent Status */}
          <div className="flex flex-col justify-between gap-5 border-t border-slate-200 bg-slate-50/70 p-6 lg:col-span-4 lg:border-r lg:border-t-0 dark:border-slate-800 dark:bg-slate-900/35">
            <div className="space-y-4">
              {canPushFtp && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <CloudUpload className="h-4 w-4 text-[var(--tamin-primary)]" />
                    <span>ارسال اطلاعات شعبه به سرور FTP</span>
                  </div>
                  <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                    اطلاعات شعبه با نام استاندارد{' '}
                    <span className="font-code font-semibold text-slate-800 dark:text-slate-100">
                      Branch-{branch.branchCode}.json
                    </span>{' '}
                    در سرور FTP استان بارگذاری می‌شود.
                  </p>
                  <button
                    type="button"
                    disabled={pushingFtp}
                    onClick={handlePushFtp}
                    className="btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold"
                  >
                    <CloudUpload className="h-4 w-4" />
                    {pushingFtp
                      ? 'در حال ارسال به FTP...'
                      : `ارسال فوری شعبه ${toPersianDigits(branch.branchCode)} به FTP`}
                  </button>
                </div>
              )}

              {canPullFtp && (
                <div className={`space-y-3 ${canPushFtp ? 'border-t border-slate-200 pt-4 dark:border-slate-800' : ''}`}>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <CloudDownload className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>دریافت و ادغام اطلاعات شعب تابعه</span>
                  </div>
                  <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                    تمام فایل‌های <span className="font-code">Branch-XXXX.json</span> از سرور FTP خوانده و ادغام می‌شوند؛ اطلاعات اداره کل ({toPersianDigits(hqNativeCode || '8670')}) محافظت‌شده باقی می‌ماند.
                  </p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={pullingFtp}
                      onClick={handlePullFtp}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CloudDownload className="h-4 w-4" />
                      {pullingFtp ? 'در حال دریافت و ادغام...' : 'دریافت و ادغام فوری شعب تابعه'}
                    </button>
                    <button
                      type="button"
                      disabled={listingFtp}
                      onClick={handleListRemoteFtp}
                      className="btn-secondary inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${listingFtp ? 'animate-spin' : ''}`} />
                      {listingFtp ? 'در حال بررسی...' : 'مشاهده فایل‌های شعب در FTP'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quiet Nightly Agent Status & Hint */}
            <div className="space-y-2.5 border-t border-slate-200 pt-4 text-[11px] leading-5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {agentStatus && agentStatus.lastRunAt && (
                <div className="space-y-0.5 text-slate-700 dark:text-slate-200">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>آخرین اجرای شبانه سرور ۱۶</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      {formatJalaliDateTime(agentStatus.lastRunAt)}
                    </span>
                  </div>
                  <div
                    className={
                      agentStatus.status === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }
                  >
                    {agentStatus.message || 'اجرا شد'}
                  </div>
                </div>
              )}

              <p>
                برای همگام‌سازی خودکار شبانه روی سرور ۱۶ (بدون نیاز به باز بودن برنامه)، فایل‌های{' '}
                <span className="font-code font-semibold text-slate-700 dark:text-slate-200">TaminNet-Sync.exe</span> و{' '}
                <span className="font-code font-semibold text-slate-700 dark:text-slate-200">install-sync-service.bat</span>{' '}
                را داخل پوشه اشتراکی دیتابیس سرور ۱۶ قرار داده و یک‌بار اجرا کنید.
              </p>
            </div>
          </div>
        </div>

        {/* Remote Files Preview Table (HQ / DEV) */}
        {canPullFtp && remoteFiles.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <th className="px-4 py-2.5">فایل شعبه روی FTP</th>
                  <th className="px-4 py-2.5">کد شعبه</th>
                  <th className="px-4 py-2.5">حجم</th>
                  <th className="px-4 py-2.5">آخرین ارسال</th>
                  <th className="px-4 py-2.5">وضعیت در اداره کل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {remoteFiles.map((rf) => {
                  const isNativeProtected = hqNativeCode && rf.branchCode === hqNativeCode;
                  return (
                    <tr key={rf.fileName} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="font-code px-4 py-2.5 font-semibold" dir="ltr">
                        {rf.fileName}
                      </td>
                      <td className="font-code px-4 py-2.5 font-bold text-[var(--tamin-primary)]">
                        {rf.branchCode}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {toPersianDigits(Math.max(1, Math.round((rf.size || 0) / 1024)))} KB
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 tabular-nums">
                        {rf.modifiedAt ? formatJalaliDateTime(rf.modifiedAt) : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {isNativeProtected ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            محافظت‌شده (اداره کل)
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

      {/* Row 2: Shared Server 16 Status (5 cols) + Merge Conflict Policy (7 cols) */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <section
          className="surface-panel flex flex-col justify-between gap-4 rounded-xl p-5 lg:col-span-5"
          data-tour="sync-storage"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <FolderSync className="h-4.5 w-4.5 shrink-0 text-[var(--tamin-primary)]" />
              <h3 className="text-sm font-bold">ذخیره‌سازی تیمی روی سرور ۱۶</h3>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                <span>وضعیت فعلی:</span>
                <strong
                  className={
                    storageConfig?.isShared
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-700 dark:text-slate-200'
                  }
                >
                  {storageConfig?.isShared ? 'متصل به سرور ۱۶ (تیمی)' : 'حالت پورتابل / محلی'}
                </strong>
              </div>
              <div className="pt-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">مسیر فایل دیتابیس:</div>
                <div
                  dir="ltr"
                  title={storageConfig?.dbPath || 'data/taminnet.db'}
                  className="font-code mt-1 truncate rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-left text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200"
                >
                  {storageConfig?.dbPath || 'data/taminnet.db'}
                </div>
              </div>
            </div>
          </div>

          {onNavigateSettings && (
            <div className="border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
              <button
                type="button"
                onClick={onNavigateSettings}
                className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
              >
                <HardDrive className="h-3.5 w-3.5" />
                تغییر مسیر پوشه دیتابیس
              </button>
            </div>
          )}
        </section>

        <section
          className="surface-panel flex flex-col justify-between gap-3.5 rounded-xl p-5 lg:col-span-7"
          data-tour="sync-policy"
        >
          <div>
            <h3 className="text-sm font-bold">سیاست رفع تعارض در ادغام هوشمند</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              نحوه تصمیم‌گیری هنگام ادغام فایل‌های دریافتی از FTP، کابل USB یا فایل JSON
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {POLICIES.map((p) => {
              const active = policy === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPolicy(p.key)}
                  className={`flex flex-col justify-start rounded-xl border p-3.5 text-right transition-colors ${
                    active
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary-soft)]'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div
                    className={`text-xs font-bold ${
                      active ? 'text-[var(--tamin-primary)]' : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {p.label}
                  </div>
                  <div className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">{p.desc}</div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: Direct USB ADB + Offline JSON Exchange */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2" data-tour="sync-methods">
        {/* Direct ADB Loopback Bridge */}
        <section className="surface-panel flex flex-col justify-between rounded-xl p-6">
          <div>
            <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--tamin-primary)' }}
              >
                <Usb className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-base font-bold">اتصال مستقیم کابلی USB با نسخه اندروید</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">همگام‌سازی دوطرفه سریع با کابل USB</p>
              </div>
            </div>

            <ol className="mt-4 space-y-1.5 text-xs leading-6 text-slate-600 dark:text-slate-300">
              <li>۱. گوشی را با کابل USB وصل کرده و در اپلیکیشن موبایل، همگام‌سازی USB را روشن کنید.</li>
              <li>۲. دکمه «اتصال به گوشی» را بزنید و پیام تأیید روی گوشی را قبول کنید.</li>
              <li>۳. کد ۴ رقمی روی گوشی را وارد کرده و «همگام‌سازی کامل دوطرفه» را بزنید.</li>
            </ol>

            {edition === 'BRANCH' && (
              <p className="mt-3 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                اگر روی گوشی خود اطلاعات چند شعبه را نگهداری می‌کنید، هنگام همگام‌سازی در این سیستم فقط اطلاعات{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  شعبه {toPersianDigits(branch.branchCode)}
                </strong>{' '}
                تبادل می‌شود و سایر شعبه‌های روی گوشی بدون تغییر باقی می‌مانند.
              </p>
            )}

            {(pinging || syncingAdb) && (
              <div className="mt-3.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs leading-6 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                در حال اتصال به گوشی... در صورت نمایش پیام روی گوشی، گزینه OK را بزنید.
              </div>
            )}

            {phoneInfo && (
              <div className="mt-3.5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Smartphone className="h-4 w-4 shrink-0" />
                <span>
                  متصل به {phoneInfo.device} · {phoneInfo.platform}
                </span>
              </div>
            )}

            {adbError && (
              <div className="mt-3.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs leading-6 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                {adbError}
              </div>
            )}
          </div>

          <form onSubmit={handleAdbFullSync} className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="w-36">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  کد امنیتی ۴ رقمی <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(toEnglishDigits(e.target.value).replace(/\D/g, '').slice(0, 4))}
                  placeholder="1234"
                  className="input-field font-code h-9 w-full rounded-lg px-3 text-center text-sm font-bold tracking-widest"
                />
              </div>

              <button
                type="button"
                onClick={handleAdbPing}
                disabled={pinging}
                className="btn-secondary h-9 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {pinging ? 'در حال بررسی...' : 'اتصال به گوشی'}
              </button>

              <button
                type="submit"
                disabled={syncingAdb}
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAdb ? 'animate-spin' : ''}`} />
                {syncingAdb ? 'در حال همگام‌سازی...' : 'همگام‌سازی کامل دوطرفه'}
              </button>
            </div>
          </form>
        </section>

        {/* Offline JSON File Exchange */}
        <section className="surface-panel flex flex-col justify-between rounded-xl p-6">
          <div>
            <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--tamin-secondary)' }}
              >
                <FileJson className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-base font-bold">تبادل فایل آفلاین (بدون کابل USB)</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  انتقال دستی فایل <span className="font-code">TaminNet-Sync.json</span> با فلش یا شبکه داخلی
                </p>
              </div>
            </div>

            <ol className="mt-4 space-y-1.5 text-xs leading-6 text-slate-600 dark:text-slate-300">
              <li>
                ۱. فایل JSON دریافتی از گوشی یا سیستم دیگر را با دکمه زیر انتخاب کرده و با اطلاعات فعلی ادغام کنید.
              </li>
              <li>
                ۲. برای انتقال آفلاین، از خروجی استاندارد JSON تهیه کرده و در سیستم مقصد بازیابی نمایید.
              </li>
            </ol>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-primary inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap">
                <Upload className="h-3.5 w-3.5" />
                <span>{mergingFile ? 'در حال ادغام هوشمند...' : 'انتخاب و ادغام فایل JSON'}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportSyncFile}
                  disabled={mergingFile}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => handleExportSyncFile(true)}
                className="btn-secondary inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                {isHqEdition ? 'خروجی فقط اداره کل' : 'خروجی فقط شعبه فعال'}
              </button>

              <button
                type="button"
                onClick={() => handleExportSyncFile(false)}
                className="btn-secondary inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                {isHqEdition ? 'خروجی کل استان (JSON)' : 'خروجی کامل (JSON)'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Detailed Merge Report */}
      {lastReport && (
        <section className="surface-panel rounded-xl p-6">
          <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
            <h3 className="text-base font-bold">{lastReport.title}</h3>
          </div>
          {renderReportGrid(lastReport.windowsReport)}
          {(lastReport.windowsReport.branchesSkipped ?? 0) > 0 && (
            <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs leading-6 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/35 dark:text-sky-200">
              محافظت تفکیک شعبه فعال بود:{' '}
              <strong>{toPersianDigits(lastReport.windowsReport.branchesSkipped || 0)} شعبه غیرمرتبط</strong>
              {lastReport.windowsReport.skippedBranchCodes &&
              lastReport.windowsReport.skippedBranchCodes.length > 0
                ? ` (کد ${lastReport.windowsReport.skippedBranchCodes.map((c) => toPersianDigits(c)).join('، ')})`
                : ''}{' '}
              وارد دیتابیس این شعبه نشد و روی گوشی نیز دست‌نخورده باقی ماند.
            </div>
          )}
          {lastReport.androidReport && (
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                گزارش اعمال تغییرات روی گوشی اندروید
              </h4>
              {renderReportGrid(lastReport.androidReport)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
