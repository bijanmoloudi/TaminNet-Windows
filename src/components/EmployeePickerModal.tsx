import React, { useMemo, useState } from 'react';
import { Search, UserCheck, UserX, X } from 'lucide-react';
import type { Employee } from '../types/taminnet';
import { toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface EmployeePickerModalProps {
  open: boolean;
  employees: Employee[];
  selectedEmployeeId?: number | null;
  title?: string;
  allowClear?: boolean;
  onSelect: (employee: Employee | null) => void;
  onClose: () => void;
}

export function EmployeePickerModal({
  open,
  employees,
  selectedEmployeeId,
  title = 'انتخاب همکار',
  allowClear = true,
  onSelect,
  onClose,
}: EmployeePickerModalProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = toEnglishDigits(query).trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) => {
      const haystack = [
        e.fullName,
        toEnglishDigits(e.personnelNumber),
        toEnglishDigits(e.nationalCode),
        e.defaultLocation,
        e.roleTitle,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [employees, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="surface-panel flex max-h-[82vh] w-full max-w-2xl flex-col rounded-xl shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-[1.14rem] font-semibold">{title}</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {toPersianDigits(employees.length)} همکار ثبت‌شده در شعبه فعال
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="بستن"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو با نام، کد پرسنلی، کد ملی یا واحد..."
              className="input-field w-full rounded-lg py-2.5 pl-4 pr-10 text-sm"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              همکاری مطابق با عبارت جستجو یافت نشد.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((emp) => {
                const isSelected = selectedEmployeeId === emp.id;
                const meta = [
                  emp.personnelNumber ? `پرسنلی ${toPersianDigits(emp.personnelNumber)}` : '',
                  emp.nationalCode ? `کد ملی ${toPersianDigits(emp.nationalCode)}` : '',
                  emp.defaultLocation || '',
                  emp.roleTitle || '',
                ]
                  .filter(Boolean)
                  .join(' | ');
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      onSelect(emp);
                      setQuery('');
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-3 text-right transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                      isSelected ? 'bg-slate-100/80 dark:bg-slate-800' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{emp.fullName}</div>
                      {meta && (
                        <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {meta}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <UserCheck className="h-4 w-4 shrink-0 text-[var(--tamin-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          {allowClear ? (
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                setQuery('');
                onClose();
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <UserX className="h-3.5 w-3.5" />
              بدون تحویل‌گیرنده
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              انتخاب همکار از لیست پرسنل الزامی است
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
}
