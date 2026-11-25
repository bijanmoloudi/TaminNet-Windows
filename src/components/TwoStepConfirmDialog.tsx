import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';

interface TwoStepConfirmDialogProps {
  open: boolean;
  title: string;
  step1Message: string;
  step2Prompt: string;
  confirmKeyword: string;
  finalActionLabel: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Two-step confirmation warning dialog for sensitive reset and wipe actions.
 */
export function TwoStepConfirmDialog({
  open,
  title,
  step1Message,
  step2Prompt,
  confirmKeyword,
  finalActionLabel,
  loading = false,
  onConfirm,
  onCancel,
}: TwoStepConfirmDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) {
      setStep(1);
      setTyped('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const isMatch = typed.trim() === confirmKeyword.trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="surface-panel w-full max-w-md rounded-xl p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
              {step === 1 ? <AlertTriangle className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-[1.14rem] font-semibold">{title}</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {step === 1 ? 'مرحله ۱ از ۲ | هشدار اولیه' : 'مرحله ۲ از ۲ | تأیید نهایی'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === 1 ? (
          <>
            <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">{step1Message}</p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                ادامه به مرحله تأیید نهایی
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isMatch && !loading) onConfirm();
            }}
            className="mt-4 space-y-4"
          >
            <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">{step2Prompt}</p>
            <div>
              <label className="mb-1.5 block text-xs font-medium">
                برای تأیید عبارت <span className="font-bold text-red-600 dark:text-red-400">{confirmKeyword}</span> را وارد کنید <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={confirmKeyword}
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                disabled={loading}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={!isMatch || loading}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-45"
              >
                {loading ? 'در حال اجرا...' : finalActionLabel}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
