import React, { useState } from 'react';
import {
  Check,
  DatabaseBackup,
  Download,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldAlert,
  Sun,
  Trash2,
  Type,
  Upload,
  Usb,
} from 'lucide-react';
import { api } from '../api/client';
import { TwoStepConfirmDialog } from '../components/TwoStepConfirmDialog';
import { COLOR_THEMES, FONT_SCALES, useTheme } from '../context/ThemeContext';
import type { Branch, ThemeMode } from '../types/taminnet';
import { formatBranchTitle } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface SettingsViewProps {
  activeBranch: Branch;
  onNavigateSync: () => void;
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type DangerAction = 'reset_presets' | 'clear_branch' | 'factory_reset' | null;

/**
 * Application Settings (v1.6):
 * Strictly 3 clean cards (Branch IP & Merged Branch live exclusively in BranchesView):
 * 1. ظاهر و نمایش برنامه
 * 2. پشتیبان‌گیری و بازیابی اطلاعات
 * 3. بازگردانی به پیش‌فرض و پاکسازی
 */
export function SettingsView({
  activeBranch,
  onNavigateSync,
  onRefreshAll,
  onToast,
}: SettingsViewProps) {
  const { settings, setThemeMode, setColorTheme, setFontScale } = useTheme();
  const [restoring, setRestoring] = useState(false);
  const [dangerAction, setDangerAction] = useState<DangerAction>(null);
  const [executingDanger, setExecutingDanger] = useState(false);

  const branchTitle = formatBranchTitle(activeBranch.branchName);

  const themeModes: Array<{ key: ThemeMode; label: string; icon: React.ReactNode }> = [
    { key: 'LIGHT', label: 'روشن', icon: <Sun className="h-4 w-4" /> },
    { key: 'DARK', label: 'تاریک / شب', icon: <Moon className="h-4 w-4" /> },
    { key: 'SYSTEM', label: 'خودکار سیستم', icon: <Monitor className="h-4 w-4" /> },
  ];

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
            تنظیمات ظاهر، پشتیبان‌گیری و پاکسازی
          </p>
        </div>
        <div className="surface-subtle rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
          نسخه ۱.۶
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

      {/* Card 2: پشتیبان‌گیری و بازیابی اطلاعات */}
      <section className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <DatabaseBackup className="h-5 w-5 text-[var(--tamin-secondary)]" />
          <div>
            <h3 className="text-[1.14rem] font-semibold">۲. پشتیبان‌گیری و بازیابی اطلاعات</h3>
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
            تهیه پشتیبان کل شعبات (JSON)
          </button>

          <button
            type="button"
            onClick={() => handleBackupDownload(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            پشتیبان فقط شعبه فعال (JSON)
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
            ورود به همگام‌سازی USB با اندروید
          </button>
        </div>
      </section>

      {/* Card 3: بازگردانی به پیش‌فرض و پاکسازی */}
      <section className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
          <div>
            <h3 className="text-[1.14rem] font-semibold">۳. بازگردانی به پیش‌فرض و پاکسازی</h3>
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
