import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderLock,
  Info,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api/client';
import type { AppEdition } from '../types/taminnet';
import { DesktopModal } from './DesktopModal';

type SmbAuthResponse = Awaited<ReturnType<typeof api.authenticateSmbShare>>;

interface NetworkAccessModalProps {
  open: boolean;
  onClose: () => void;
  targetPath: string;
  edition?: AppEdition;
  onAuthenticated: (result: SmbAuthResponse, usedPath: string) => void;
}

export function NetworkAccessModal({
  open,
  onClose,
  targetPath,
  edition = 'BRANCH',
  onAuthenticated,
}: NetworkAccessModalProps) {
  const defaultPlaceholder =
    edition === 'HQ'
      ? '\\\\172.31.0.16\\IT\\TaminNet-HQ-Data'
      : '\\\\172.31.11.16\\IT\\TaminNet-Data';

  const [uncPath, setUncPath] = useState(targetPath || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberInWindows, setRememberInWindows] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (open) {
      setUncPath((targetPath || '').trim());
      setError('');
      setSuccessMsg('');
      setPassword('');
    }
  }, [open, targetPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanPath = uncPath.trim();
    const cleanUser = username.trim();
    if (!cleanPath) {
      setError(`مسیر پوشه اشتراکی سرور ۱۶ را وارد کنید (مثلاً ${defaultPlaceholder}).`);
      return;
    }
    if (!cleanUser) {
      setError('نام کاربری شبکه (Active Directory) را وارد کنید.');
      return;
    }
    if (!password) {
      setError('رمز عبور شبکه را وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.authenticateSmbShare({
        targetPath: cleanPath,
        username: cleanUser,
        password,
        rememberInWindows,
      });
      setPassword('');
      setSuccessMsg(res.message || 'دسترسی به پوشه شبکه با موفقیت برقرار شد.');
      onAuthenticated(res, cleanPath);
      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'اتصال به پوشه اشتراکی سرور ۱۶ ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DesktopModal
      open={open}
      onClose={() => !submitting && onClose()}
      maxWidthClass="max-w-lg"
      title={
        <span className="flex items-center gap-2">
          <FolderLock className="h-5 w-5 text-[#004F9E]" />
          <span>تنظیم دسترسی پوشه شبکه (Active Directory)</span>
        </span>
      }
      subtitle="معرفی کاربری مجاز ویندوز برای باز کردن پوشه اشتراکی سرور ۱۶"
      onSubmit={handleSubmit}
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#004F9E] px-5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#003D7A] disabled:opacity-60"
          >
            {submitting ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <KeyRound className="h-3.5 w-3.5" />
            )}
            <span>{submitting ? 'در حال برقراری دسترسی...' : 'برقراری دسترسی و تست پوشه'}</span>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Clear 2-line purpose explanation so users never confuse this with app login */}
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/90 p-3 text-xs leading-6 text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <div>
            <div className="font-bold">این پنجره برای ورود (لاگین) به نرم‌افزار تأمین‌نت نیست.</div>
            <p className="mt-0.5 text-[11.5px] text-sky-800/90 dark:text-sky-200/85">
              فقط زمانی از این بخش استفاده کنید که هنگام اتصال با VPN یا کار با سیستم خارج از دامنه، ویندوز اجازه دسترسی به پوشه اشتراکی سرور ۱۶ را ندهد.
            </p>
          </div>
        </div>

        {/* UNC Path */}
        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            مسیر پوشه اشتراکی روی سرور ۱۶
          </label>
          <input
            type="text"
            dir="ltr"
            value={uncPath}
            onChange={(e) => setUncPath(e.target.value)}
            placeholder={defaultPlaceholder}
            disabled={submitting}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left font-mono text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {/* AD Username & Password */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
              نام کاربری شبکه (Active Directory)
            </label>
            <input
              type="text"
              dir="ltr"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="DOMAIN\username"
              disabled={submitting}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-left font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
              رمز عبور شبکه
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={submitting}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-left font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                className="absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-700 select-none dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
          <input
            type="checkbox"
            checked={rememberInWindows}
            onChange={(e) => setRememberInWindows(e.target.checked)}
            disabled={submitting}
            className="h-4 w-4 rounded border-slate-300 text-[#004F9E] focus:ring-[#004F9E]"
          />
          <span>ذخیره در Windows Credential Manager (در مراجعات بعدی نیاز به ورود مجدد نباشد)</span>
        </label>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-5 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>
    </DesktopModal>
  );
}
