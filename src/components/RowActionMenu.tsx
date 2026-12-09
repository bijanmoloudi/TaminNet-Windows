import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, MoreVertical } from 'lucide-react';

export interface RowActionItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger';
  dividerBefore?: boolean;
  disabled?: boolean;
}

interface RowActionMenuProps {
  items: RowActionItem[];
  buttonLabel?: string;
  compact?: boolean;
}

/**
 * Portal-based RTL action dropdown menu for table rows.
 * Renders all actions with clear icons and labels so tables stay uncluttered and self-explanatory,
 * and positions itself dynamically via fixed coordinates so it never clips inside scrollable tables.
 */
export function RowActionMenu({ items, buttonLabel = 'عملیات', compact = false }: RowActionMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const visibleItems = items.filter(Boolean);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 204;
    const estimatedHeight = visibleItems.length * 36 + 16;
    const margin = 8;

    let left = rect.left;
    if (left + menuWidth > window.innerWidth - margin) {
      left = window.innerWidth - menuWidth - margin;
    }
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= estimatedHeight + margin || spaceBelow >= rect.top
        ? rect.bottom + 6
        : Math.max(margin, rect.top - estimatedHeight - 6);

    setCoords({ top, left, ready: true });
  }, [open, visibleItems.length]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScroll = () => setOpen(false);

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [open]);

  const toneClass = (tone?: RowActionItem['tone']) => {
    if (tone === 'danger') {
      return 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40';
    }
    if (tone === 'primary') {
      return 'text-[var(--tamin-primary)] hover:bg-sky-50/80 dark:hover:bg-sky-950/40';
    }
    if (tone === 'success') {
      return 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40';
    }
    if (tone === 'warning') {
      return 'text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40';
    }
    return 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800';
  };

  return (
    <div className="inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap ${
          compact ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        {compact ? (
          <MoreVertical className="h-3.5 w-3.5" />
        ) : (
          <>
            <span>{buttonLabel}</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>

      {open &&
        coords.ready &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            dir="rtl"
            style={{ top: coords.top, left: coords.left, width: 204 }}
            className="fixed z-[120] overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            {visibleItems.map((item) => (
              <React.Fragment key={item.key}>
                {item.dividerBefore && <div className="my-1 border-t border-slate-100 dark:border-slate-800" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-right text-xs font-medium transition-colors disabled:opacity-45 ${toneClass(
                    item.tone
                  )}`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              </React.Fragment>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
