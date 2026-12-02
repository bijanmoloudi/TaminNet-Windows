import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileJson,
  RefreshCw,
  Smartphone,
  Upload,
  Usb,
} from 'lucide-react';
import { api } from '../api/client';
import type { Branch, SyncMergeReport, SyncPolicy } from '../types/taminnet';
import { toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface SyncViewProps {
  branch: Branch;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const POLICIES: Array<{ key: SyncPolicy; label: string; desc: string }> = [
  { key: 'SMART', label: 'ادغام هوشمند', desc: 'تکمیل خودکار فیلدهای خالی و اولویت با رکورد جدیدتر' },
  { key: 'PREFER_WINDOWS', label: 'اولویت با ویندوز', desc: 'در صورت تعارض، داده‌های نسخه دسکتاپ حفظ شوند' },
  { key: 'PREFER_ANDROID', label: 'اولویت با اندروید', desc: 'در صورت تعارض، داده‌های گوشی موبایل جایگزین شوند' },
];

export function SyncView({ branch, onRefresh, onToast }: SyncViewProps) {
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
      ['شعبه منطبق‌شده', rep.branchesMatched],
      ['شعبه ایجادشده', rep.branchesCreated],
      ['واحد افزوده‌شده', rep.locationsAdded],
      ['همکار جدید', rep.employeesAdded],
      ['همکار بروزرسانی‌شده', rep.employeesUpdated],
      ['تجهیز جدید', rep.assetsAdded],
      ['تجهیز بروزرسانی‌شده', rep.assetsUpdated],
      ['پورت شبکه بروزرسانی‌شده', rep.nodesUpdated],
      ['تیکت جدید', rep.ticketsAdded],
      ['تیکت بروزرسانی‌شده', rep.ticketsUpdated],
      ['مصرفی جدید', rep.consumablesAdded],
      ['مصرفی بروزرسانی‌شده', rep.consumablesUpdated],
      ['سابقه تحویل مصرفی جدید', rep.consumableIssuesAdded ?? 0],
      ['تاریخچه انتقال جدید', rep.transfersAdded],
      ['لاگ سرویس جدید', rep.maintenanceLogsAdded],
      ['تعاریف پایه جدید', rep.optionsAdded],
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
      <div>
        <h2 className="text-[1.43rem] font-bold">همگام‌سازی دوطرفه USB با نسخه اندروید</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          پروتکل استاندارد TaminNetSyncPackage | نسخه ۱.۳ | دیتابیس Schema v8 | کاملاً آفلاین بدون نیاز به اینترنت
        </p>
      </div>

      {/* Conflict Policy Selector */}
      <div className="surface-panel rounded-xl p-5">
        <h3 className="text-sm font-semibold">سیاست رفع تعارض در ادغام هوشمند</h3>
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

      {/* Two Methods Side by Side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Method 1: Direct ADB Loopback Bridge */}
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
                <h3 className="text-[1.14rem] font-semibold">روش اول | اتصال مستقیم با کابل USB</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  پل امن محلی روی <span className="font-code">127.0.0.1:18475</span> از طریق ADB Forward و هدر <span className="font-code">X-Sync-Token</span>
                </p>
              </div>
            </div>

            <ol className="mt-4 space-y-2 text-xs leading-6 text-slate-600 dark:text-slate-300">
              <li>۱. گوشی را با کابل USB به رایانه وصل کرده و در اپلیکیشن اندروید پل همگام‌سازی USB را روشن کنید.</li>
              <li>۲. دکمه «اتصال به گوشی» را بزنید و در صورت نمایش پیام <span className="font-code">Allow USB debugging</span> روی گوشی، گزینه <span className="font-semibold">OK</span> (و تیک Always allow) را بزنید.</li>
              <li>۳. کد امنیتی ۴ رقمی نمایش‌داده‌شده در گوشی را وارد کرده و «همگام‌سازی کامل دوطرفه» را اجرا کنید.</li>
            </ol>

            {(pinging || syncingAdb) && (
              <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-6 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                در حال برقراری ارتباط با گوشی... اگر پیام «Allow USB debugging» روی صفحه گوشی ظاهر شد، گزینه OK را بزنید؛ برنامه تا ۲۰ ثانیه منتظر تأیید شما می‌ماند.
              </div>
            )}

            {phoneInfo && (
              <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Smartphone className="h-4 w-4 shrink-0" />
                <span>
                  متصل به {phoneInfo.device} | {phoneInfo.platform} | نسخه دیتابیس v{phoneInfo.schemaVersion}
                  {phoneInfo.port ? ` | پورت ${phoneInfo.port}` : ''}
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

        {/* Method 2: MTP File USB Sync */}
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
                <h3 className="text-[1.14rem] font-semibold">روش دوم | انتقال فایل USB بدون USB Debugging</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تبادل مستقیم فایل استاندارد <span className="font-code">TaminNet-Sync.json</span> از طریق MTP
                </p>
              </div>
            </div>

            <ol className="mt-4 space-y-2 text-xs leading-6 text-slate-600 dark:text-slate-300">
              <li>۱. در گوشی دکمه «ذخیره بسته همگام‌سازی برای ویندوز» را بزنید و فایل JSON را از طریق کابل USB روی سیستم انتخاب کنید.</li>
              <li>۲. پس از ادغام هوشمند در ویندوز، نسخه ادغام‌شده را ذخیره کرده و روی گوشی کپی کنید.</li>
              <li>۳. از هر دو فرمت چندشعبه‌ای <span className="font-code">TAMIN_NET_USB_SYNC</span> و تک‌شعبه‌ای <span className="font-code">BranchBackupSnapshot</span> پشتیبانی می‌شود.</li>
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
