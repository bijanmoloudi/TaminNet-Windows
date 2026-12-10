import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipState {
  text: string;
  x: number;
  y: number;
  placeBelow: boolean;
}

/**
 * Global delegated tooltip layer for truncated text across all tables, cards, and lists.
 * Automatically activates on hover ONLY when an element with `.truncate` (or `[data-overflow-tooltip]`)
 * actually overflows its container (`scrollWidth > clientWidth`), displaying the full text in a crisp
 * non-clipped floating portal without cluttering non-truncated cells.
 */
export function TruncatedTooltipLayer() {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clear = () => {
      activeElRef.current = null;
      setTip(null);
    };

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;

      const candidate = target.closest('.truncate, [data-overflow-tooltip]') as HTMLElement | null;
      if (!candidate) {
        if (activeElRef.current) clear();
        return;
      }

      if (candidate === activeElRef.current) return;

      const isOverflowing = candidate.scrollWidth > candidate.clientWidth + 1;
      if (!isOverflowing) {
        if (activeElRef.current) clear();
        return;
      }

      const fullText = (
        candidate.getAttribute('data-overflow-tooltip') ||
        candidate.textContent ||
        ''
      ).trim();

      if (!fullText) {
        clear();
        return;
      }

      const rect = candidate.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const placeBelow = rect.top < 72;
      const centerX = Math.max(24, Math.min(rect.left + rect.width / 2, viewportW - 24));

      activeElRef.current = candidate;
      setTip({
        text: fullText,
        x: centerX,
        y: placeBelow ? rect.bottom + 8 : rect.top - 8,
        placeBelow,
      });
    };

    const handleMouseOut = (e: MouseEvent) => {
      const current = activeElRef.current;
      if (!current) return;
      const related = e.relatedTarget as Node | null;
      if (!related || !current.contains(related)) {
        clear();
      }
    };

    document.addEventListener('mouseover', handleMouseOver);
    document.addEventListener('mouseout', handleMouseOut);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('mousedown', clear, true);
    return () => {
      document.removeEventListener('mouseover', handleMouseOver);
      document.removeEventListener('mouseout', handleMouseOut);
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('mousedown', clear, true);
    };
  }, []);

  if (!tip || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        left: tip.x,
        top: tip.y,
        transform: tip.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
        zIndex: 10000,
      }}
      className="pointer-events-none max-w-md break-words rounded-lg border border-slate-700/80 bg-slate-900/95 px-3 py-2 text-xs leading-5 font-medium text-slate-50 shadow-xl backdrop-blur-xs dark:border-slate-600 dark:bg-slate-800/95"
    >
      {tip.text}
    </div>,
    document.body
  );
}
