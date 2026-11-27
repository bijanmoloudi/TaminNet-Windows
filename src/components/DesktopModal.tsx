import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface DesktopModalProps {
  open: boolean;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  maxWidthClass?: string;
  onSubmit?: (e: React.FormEvent) => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Windows-native desktop dialog shell:
 * Pinned title bar + independently scrollable body + always-visible sticky footer bar.
 * Ensures primary action buttons are never clipped off-screen.
 */
export function DesktopModal({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-2xl',
  onSubmit,
  footer,
  children,
}: DesktopModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <>
      {/* Pinned Title Bar */}
      <div className="dialog-chrome flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-6 py-3.5 dark:border-slate-800">
        <div className="min-w-0">
          <h3 className="truncate text-[1.08rem] font-bold text-slate-900 dark:text-slate-100">{title}</h3>
          {subtitle && (
            <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن پنجره"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

      {/* Pinned Action Footer */}
      {footer && (
        <div className="dialog-chrome flex shrink-0 items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          {footer}
        </div>
      )}
    </>
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      {onSubmit ? (
        <form
          onSubmit={onSubmit}
          className={`surface-dialog flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl ${maxWidthClass}`}
        >
          {content}
        </form>
      ) : (
        <div
          className={`surface-dialog flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl ${maxWidthClass}`}
        >
          {content}
        </div>
      )}
    </div>
  );
}
