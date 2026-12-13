import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import type { StorageConfigInfo } from '../types/taminnet';

interface SmbAuthInlineFormProps {
  targetPath: string;
  serverHost?: string;
  submitLabel?: string;
  compact?: boolean;
  onAuthenticated: (result: {
    message: string;
    reconnected: boolean;
    rememberedInWindows: boolean;
    hasExistingDb: boolean;
    storage: StorageConfigInfo;
  }) => Promise<void> | void;
}

export function SmbAuthInlineForm({
  targetPath,
  serverHost,
  submitLabel = 'احراز هویت و اتصال به سرور ۱۶',
  compact = false,
  onAuthenticated,
}: SmbAuthInlineFormProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberInWindows, setRememberInWindows] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim()) {
      setError('لطفاً نام کاربری Active Directory را وارد کنید (مثلاً DOMAIN\\username).');
      return;
    }
    if (!password) {
      setError('لطفاً رمز عبور را وارد کنید.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.authenticateSmbShare({
        targetPath: targetPath.trim() || undefined,
        username: username.trim(),
        password,
        rememberInWindows,
      });
      setPassword('');
      await onAuthenticated({
        message: res.message,
        reconnected: res.reconnected,
        rememberedInWindows: res.rememberedInWindows,
        hasExistingDb: res.probe.hasExistingDb,
        storage: res.storage,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'احراز هویت به سرور ۱۶ ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-xl border border-[var(--tamin-primary)]/25 bg-slate-50/90 dark:border-slate-700 dark:bg-slate-900/60 ${
        compact ? 'space-y-3 p-4' : 'space-y-4 p-5'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]">
          <KeyRound className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            احراز هویت شبکه (کاربری Active Directory)
          </div>
          <p className="mt-0.5 text-[11px] leading-5 text-slate-600 dark:text-slate-300">
            برای باز کردن دسترسی به{' '}
            <span className="font-code font-semibold text-slate-800 dark:text-slate-100" dir="ltr">
              {serverHost || targetPath}
            </span>{' '}
            (به‌ویژه هنگام اتصال VPN با کاربری متفاوت)، نام کاربری و رمز عبور عضو گروه مجاز پوشه اشتراکی را وارد کنید.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
            نام کاربری Active Directory
          </label>
          <input
            type="text"
            dir="ltr"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="DOMAIN\username یا username"
            className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-xs font-semibold"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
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
              className="input-field font-code h-[38px] w-full rounded-lg pl-9 pr-3 text-left text-xs"
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 left-2 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-slate-700 dark:text-slate-200">
        <input
          type="checkbox"
          checked={rememberInWindows}
          onChange={(e) => setRememberInWindows(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300"
        />
        <span>
          ذخیره در <span className="font-code font-semibold">Windows Credential Manager</span> (توصیه‌شده؛ تا در اجراهای بعدی حتی هنگام اتصال VPN نیازی به ورود مجدد نباشد)
        </span>
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          رمز عبور در فایل‌های تأمین نت ذخیره نمی‌شود.
        </span>
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
        >
          <KeyRound className="h-3.5 w-3.5" />
          {submitting ? 'در حال احراز هویت...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
