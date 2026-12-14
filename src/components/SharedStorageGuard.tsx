import React, { useState } from 'react';
import { AlertTriangle, FolderCog, HardDrive, KeyRound, RefreshCw, ServerOff, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import type { StorageConfigInfo } from '../types/taminnet';
import { NetworkAccessModal } from './NetworkAccessModal';

interface SharedStorageGuardProps {
  storageConfig: StorageConfigInfo;
  onRecovered: (nextConfig: StorageConfigInfo, message?: string) => Promise<void>;
}

export function SharedStorageGuard({ storageConfig, onRecovered }: SharedStorageGuardProps) {
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState(storageConfig.sharedError || '');
  const [showFallbackTools, setShowFallbackTools] = useState(false);
  const [newPath, setNewPath] = useState(storageConfig.configuredDataDir || storageConfig.dataDir || '');
  const [switching, setSwitching] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const configuredPath = storageConfig.configuredDataDir || storageConfig.dataDir;
  const server16Placeholder =
    storageConfig.edition === 'HQ'
      ? '\\\\172.31.0.16\\IT\\TaminNet-HQ-Data'
      : '\\\\172.31.11.16\\IT\\TaminNet-Data';

  const handleRetryReconnect = async () => {
    setError('');
    setReconnecting(true);
    try {
      const next = await api.reconnectStorage();
      await onRecovered(next, 'اتصال به پوشه اشتراکی سرور ۱۶ با موفقیت برقرار شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'اتصال به پوشه اشتراکی سرور ۱۶ هنوز برقرار نیست.');
    } finally {
      setReconnecting(false);
    }
  };

  const handleSwitchPath = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim()) {
      setError('مسیر جدید پوشه اشتراکی را وارد کنید.');
      return;
    }
    setError('');
    setSwitching(true);
    try {
      const next = await api.switchStorageDir({
        dataDir: newPath.trim(),
        mode: 'SHARED_SMB',
        copyCurrentIfMissing: false,
      });
      await onRecovered(next, 'مسیر پوشه اشتراکی جدید با موفقیت متصل شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'اتصال به مسیر جدید ناموفق بود.');
    } finally {
      setSwitching(false);
    }
  };

  const handleIntentionalLocalReset = async () => {
    setError('');
    setSwitching(true);
    try {
      const next = await api.switchStorageDir({
        dataDir: storageConfig.portableDefaultDir,
        mode: 'PORTABLE',
        copyCurrentIfMissing: false,
      });
      await onRecovered(next, 'حالت ذخیره‌سازی به‌صورت عمدی به پوشه محلی تغییر یافت.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'بازگشت به حالت محلی ناموفق بود.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100/80 p-6 dark:bg-slate-950">
      <div className="surface-panel w-full max-w-2xl rounded-2xl border border-amber-200/80 p-7 shadow-lg dark:border-amber-900/50">
        {/* Header */}
        <div className="flex items-start gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
            <ServerOff className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              اتصال به پوشه اشتراکی سرور ۱۶ برقرار نیست
            </h1>
            <p className="mt-1 text-xs leading-6 text-slate-600 dark:text-slate-300">
              برای جلوگیری از ثبت اشتباهی اطلاعات روی دیتابیس محلی و دوپاره شدن آمار{' '}
              {storageConfig.edition === 'HQ' ? 'اداره کل' : 'شعبه'}، ورود به سامانه تا زمان برقراری مجدد اتصال به سرور ۱۶ متوقف شده است.
            </p>
          </div>
        </div>

        {/* Target path & error details */}
        <div className="mt-4 space-y-3">
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">مسیر تنظیم‌شده سرور ۱۶:</span>
            <span className="font-code font-bold text-slate-900 dark:text-white" dir="ltr">
              {configuredPath}
            </span>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Primary Retry + AD Network Access Modal Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="min-w-0 flex-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
              اگر با VPN متصل هستید یا ویندوز اجازه باز کردن پوشه سرور ۱۶ را نمی‌دهد، دسترسی پوشه شبکه را تنظیم کرده یا اتصال را مجدداً بررسی کنید:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="btn-primary inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
              >
                <KeyRound className="h-3.5 w-3.5" />
                تنظیم دسترسی پوشه شبکه (AD / VPN)
              </button>
              <button
                type="button"
                disabled={reconnecting}
                onClick={handleRetryReconnect}
                className="btn-secondary inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
                {reconnecting ? 'در حال بررسی...' : 'تلاش مجدد برای اتصال'}
              </button>
            </div>
          </div>

          <NetworkAccessModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            targetPath={configuredPath}
            edition={storageConfig.edition}
            onAuthenticated={async (res) => {
              await onRecovered(res.storage, res.message);
            }}
          />
        </div>

        {/* Advanced / Explicit Escape Hatch */}
        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowFallbackTools((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <FolderCog className="h-3.5 w-3.5" />
            {showFallbackTools ? 'بستن گزینه‌های تغییر مسیر' : 'تغییر آدرس سرور ۱۶ یا بازگشت عمدی به حالت محلی'}
          </button>

          {showFallbackTools && (
            <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
              <form onSubmit={handleSwitchPath} className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  تغییر مسیر پوشه اشتراکی (در صورت تغییر IP یا نام پوشه روی سرور ۱۶)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={newPath}
                    onChange={(e) => setNewPath(e.target.value)}
                    placeholder={server16Placeholder}
                    className="input-field font-code h-[36px] min-w-[220px] flex-1 rounded-lg px-3 text-left text-xs font-semibold"
                  />
                  <button
                    type="submit"
                    disabled={switching}
                    className="btn-secondary h-[36px] rounded-lg px-3.5 text-xs font-semibold"
                  >
                    {switching ? 'در حال بررسی...' : 'اتصال به مسیر جدید'}
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex items-start gap-2 text-[11px] leading-5 text-slate-600 dark:text-slate-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    بازگشت به حالت محلی فقط برای کار تک‌کاربره و خارج از شبکه سرور ۱۶ توصیه می‌شود و تغییرات آن به سرور ۱۶ منتقل نمی‌گردد.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={switching}
                  onClick={handleIntentionalLocalReset}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  بازگشت عمدی به حالت محلی
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
