import React, { useEffect, useState } from 'react';
import { Building2, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { IP_PREFIX_PRESETS } from '../constants/branchPresets';
import type { Branch, Employee } from '../types/taminnet';
import {
  formatBranchRanges,
  formatBranchTitle,
  normalizeBranchCode,
  normalizeSubnetPrefix,
  resolveBranchItOfficer,
} from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface BranchesViewProps {
  branches: Branch[];
  activeBranch: Branch;
  employees: Employee[];
  onSwitchBranch: (id: number) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function BranchesView({
  branches,
  activeBranch,
  employees,
  onSwitchBranch,
  onRefreshAll,
  onToast,
}: BranchesViewProps) {
  const autoDetectedItOfficer = resolveBranchItOfficer('', employees);
  const employeeNames = employees.map((e) => e.fullName).filter(Boolean);
  // Active branch inline editor
  const [activeForm, setActiveForm] = useState({
    branchCode: activeBranch.branchCode,
    branchName: activeBranch.branchName,
    province: activeBranch.province || 'یزد',
    city: activeBranch.city,
    orgTitle: activeBranch.orgTitle,
    itOfficerName: activeBranch.itOfficerName,
    subnetPrefix: activeBranch.subnetPrefix,
    isMergedBranch: Boolean((activeBranch.secondarySubnetPrefix || '').trim()),
    secondarySubnetPrefix: activeBranch.secondarySubnetPrefix || '',
    secondaryBranchCode: activeBranch.secondaryBranchCode || '',
  });

  useEffect(() => {
    const sec = (activeBranch.secondarySubnetPrefix || '').trim();
    setActiveForm({
      branchCode: activeBranch.branchCode,
      branchName: activeBranch.branchName,
      province: activeBranch.province || 'یزد',
      city: activeBranch.city,
      orgTitle: activeBranch.orgTitle,
      itOfficerName: activeBranch.itOfficerName,
      subnetPrefix: activeBranch.subnetPrefix,
      isMergedBranch: Boolean(sec),
      secondarySubnetPrefix: sec,
      secondaryBranchCode: (activeBranch.secondaryBranchCode || '').trim(),
    });
  }, [activeBranch]);

  // Add / Edit Other Branch Modal (STRICTLY NO Patch Panel A checkbox)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [modalForm, setModalForm] = useState({
    branchCode: '',
    branchName: '',
    province: 'یزد',
    city: '',
    orgTitle: 'سازمان تأمین اجتماعی',
    itOfficerName: '',
    subnetPrefix: '172.31.',
    isMergedBranch: false,
    secondarySubnetPrefix: '',
    secondaryBranchCode: '',
    seedStandardLocations: true,
  });

  const [deleteTarget, setDeleteTarget] = useState<Branch | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSaveActiveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeBranchCode(activeForm.branchCode);
    if (code.length !== 4 || !activeForm.branchName.trim()) {
      onToast('کد شعبه ۴ رقمی و نام شعبه الزامی هستند.', 'error');
      return;
    }
    const cleanSecondary = activeForm.isMergedBranch ? normalizeSubnetPrefix(activeForm.secondarySubnetPrefix) : '';
    const cleanSecondaryCode = activeForm.isMergedBranch ? normalizeBranchCode(activeForm.secondaryBranchCode) : '';
    if (activeForm.isMergedBranch && !cleanSecondary) {
      onToast('وارد کردن رنج IP شعبه ادغامی الزامی است.', 'error');
      return;
    }
    if (activeForm.isMergedBranch && cleanSecondaryCode.length !== 4) {
      onToast('کد شعبه ادغامی باید دقیقاً ۴ رقم عددی باشد.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.updateBranch(activeBranch.id, {
        branchCode: code,
        branchName: activeForm.branchName.trim(),
        province: activeForm.province || 'یزد',
        city: activeForm.city,
        orgTitle: activeForm.orgTitle,
        itOfficerName: activeForm.itOfficerName,
        subnetPrefix: normalizeSubnetPrefix(activeForm.subnetPrefix),
        secondarySubnetPrefix: cleanSecondary,
        secondaryBranchCode: cleanSecondaryCode,
      });
      onToast('مشخصات شعبه فعال ذخیره شد.');
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره مشخصات شعبه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openNewBranch = () => {
    setEditingBranch(null);
    setModalForm({
      branchCode: '',
      branchName: '',
      province: 'یزد',
      city: '',
      orgTitle: 'سازمان تأمین اجتماعی',
      itOfficerName: '',
      subnetPrefix: '172.31.',
      isMergedBranch: false,
      secondarySubnetPrefix: '',
      secondaryBranchCode: '',
      seedStandardLocations: true,
    });
    setModalOpen(true);
  };

  const openEditBranch = (b: Branch) => {
    setEditingBranch(b);
    const sec = (b.secondarySubnetPrefix || '').trim();
    setModalForm({
      branchCode: b.branchCode,
      branchName: b.branchName,
      province: b.province || 'یزد',
      city: b.city,
      orgTitle: b.orgTitle,
      itOfficerName: b.itOfficerName,
      subnetPrefix: b.subnetPrefix,
      isMergedBranch: Boolean(sec),
      secondarySubnetPrefix: sec,
      secondaryBranchCode: (b.secondaryBranchCode || '').trim(),
      seedStandardLocations: true,
    });
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeBranchCode(modalForm.branchCode);
    if (code.length !== 4 || !modalForm.branchName.trim()) {
      onToast('کد شعبه ۴ رقمی و نام شعبه الزامی هستند.', 'error');
      return;
    }
    const cleanSecondary = modalForm.isMergedBranch ? normalizeSubnetPrefix(modalForm.secondarySubnetPrefix) : '';
    const cleanSecondaryCode = modalForm.isMergedBranch ? normalizeBranchCode(modalForm.secondaryBranchCode) : '';
    if (modalForm.isMergedBranch && !cleanSecondary) {
      onToast('وارد کردن رنج IP شعبه ادغامی الزامی است.', 'error');
      return;
    }
    if (modalForm.isMergedBranch && cleanSecondaryCode.length !== 4) {
      onToast('کد شعبه ادغامی باید دقیقاً ۴ رقم عددی باشد.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        branchCode: code,
        branchName: modalForm.branchName.trim(),
        province: modalForm.province || 'یزد',
        city: modalForm.city,
        orgTitle: modalForm.orgTitle,
        itOfficerName: modalForm.itOfficerName,
        subnetPrefix: normalizeSubnetPrefix(modalForm.subnetPrefix),
        secondarySubnetPrefix: cleanSecondary,
        secondaryBranchCode: cleanSecondaryCode,
      };
      if (editingBranch) {
        await api.updateBranch(editingBranch.id, payload);
        onToast('مشخصات شعبه به‌روزرسانی شد.');
      } else {
        const created = await api.createBranch({
          ...payload,
          seedStandardLocations: modalForm.seedStandardLocations,
        });
        onSwitchBranch(created.id);
        onToast('شعبه جدید با موفقیت ایجاد شد.');
      }
      setModalOpen(false);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت شعبه', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBranch = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteBranch(deleteTarget.id);
      onToast('شعبه و داده‌های مرتبط با آن حذف شد.');
      setDeleteTarget(null);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف شعبه', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">مدیریت شعبات</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`${toPersianDigits(branches.length)} شعبه ثبت‌شده`}
          </p>
        </div>

        <button
          type="button"
          data-tour="branches-actions"
          onClick={openNewBranch}
          className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          تعریف شعبه جدید
        </button>
      </div>

      {/* Active Branch Settings Card */}
      <div className="surface-panel rounded-xl p-6" data-tour="branches-active-form">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <Building2 className="h-5 w-5 text-[var(--tamin-primary)]" />
          <h3 className="text-[1.1rem] font-semibold">مشخصات شعبه فعال</h3>
        </div>

        <form onSubmit={handleSaveActiveBranch} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              کد ۴ رقمی شعبه <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              maxLength={4}
              value={activeForm.branchCode}
              onChange={(e) => setActiveForm({ ...activeForm, branchCode: normalizeBranchCode(e.target.value) })}
              className="input-field font-code h-[38px] w-full rounded-lg px-3.5 text-left text-sm font-bold"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">
              نام شعبه <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={activeForm.branchName}
              onChange={(e) => setActiveForm({ ...activeForm, branchName: e.target.value })}
              placeholder="مثلاً: اردکان"
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">مسئول فناوری اطلاعات (اختیاری)</label>
            <ComboInput
              value={activeForm.itOfficerName}
              onChange={(val) => setActiveForm({ ...activeForm, itOfficerName: val })}
              options={employeeNames}
              placeholder={
                autoDetectedItOfficer
                  ? `خودکار از پرسنل: ${autoDetectedItOfficer}`
                  : 'انتخاب از پرسنل شعبه یا ورود دستی'
              }
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">شهرستان</label>
            <input
              type="text"
              value={activeForm.city}
              onChange={(e) => setActiveForm({ ...activeForm, city: e.target.value })}
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
            <input
              type="text"
              value={activeForm.orgTitle}
              onChange={(e) => setActiveForm({ ...activeForm, orgTitle: e.target.value })}
              className="input-field h-[38px] w-full rounded-lg px-3.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">رنج IP شعبه اصلی</label>
            <ComboInput
              value={activeForm.subnetPrefix}
              onChange={(val) => setActiveForm({ ...activeForm, subnetPrefix: val })}
              options={IP_PREFIX_PRESETS}
              placeholder="172.31.11."
              ltr
            />
          </div>

          <div className="surface-subtle flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3.5 sm:col-span-2 lg:col-span-3">
            <label className="inline-flex items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <button
                type="button"
                role="switch"
                aria-checked={activeForm.isMergedBranch}
                onClick={() =>
                  setActiveForm((prev) => {
                    const next = !prev.isMergedBranch;
                    return {
                      ...prev,
                      isMergedBranch: next,
                      secondarySubnetPrefix:
                        next && !prev.secondarySubnetPrefix.trim() ? '172.31.' : prev.secondarySubnetPrefix,
                    };
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  activeForm.isMergedBranch ? 'bg-[var(--tamin-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    activeForm.isMergedBranch ? '-translate-x-6' : '-translate-x-1'
                  }`}
                />
              </button>
              <span>شعبه ادغامی</span>
            </label>

            {activeForm.isMergedBranch && (
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    کد ۴ رقمی شعبه ادغامی <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={4}
                    value={activeForm.secondaryBranchCode}
                    onChange={(e) =>
                      setActiveForm({ ...activeForm, secondaryBranchCode: normalizeBranchCode(e.target.value) })
                    }
                    placeholder="6814"
                    className="input-field font-code h-[38px] w-28 rounded-lg px-3 text-center text-sm font-bold"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    رنج IP شعبه ادغامی <span className="text-red-600">*</span>
                  </label>
                  <div className="w-48">
                    <ComboInput
                      value={activeForm.secondarySubnetPrefix}
                      onChange={(val) => setActiveForm({ ...activeForm, secondarySubnetPrefix: val })}
                      options={IP_PREFIX_PRESETS}
                      placeholder="172.31.14."
                      ltr
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-end justify-end sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold whitespace-nowrap"
            >
              <Check className="h-4 w-4" />
              ذخیره مشخصات شعبه فعال
            </button>
          </div>
        </form>
      </div>

      {/* All Branches List */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold">فهرست شعبات ثبت‌شده</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {branches.map((b) => {
            const isActive = b.id === activeBranch.id;
            return (
              <div
                key={b.id}
                className={`surface-panel flex flex-col justify-between rounded-xl p-5 ${
                  isActive ? 'ring-1 ring-[var(--tamin-primary)]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold">{formatBranchTitle(b.branchName)}</span>
                      <span className="font-code text-xs font-semibold text-[var(--tamin-primary)]">
                        {b.branchCode}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {[
                        `کد ${toPersianDigits(b.branchCode)}`,
                        b.secondaryBranchCode ? `ادغامی ${toPersianDigits(b.secondaryBranchCode)}` : '',
                        (isActive ? resolveBranchItOfficer(b.itOfficerName, employees) : b.itOfficerName)
                          ? `مسئول IT: ${isActive ? resolveBranchItOfficer(b.itOfficerName, employees) : b.itOfficerName}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {(b.subnetPrefix || b.secondarySubnetPrefix) && (
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        رنج IP: <span className="font-medium">{formatBranchRanges(b.subnetPrefix, b.secondarySubnetPrefix)}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditBranch(b)}
                      title="ویرایش"
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(b)}
                      title="حذف"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="text-xs font-semibold text-[var(--tamin-primary)]">
                    {isActive ? 'شعبه فعال فعلی' : ''}
                  </span>
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => onSwitchBranch(b.id)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      جابجایی به این شعبه
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Branch Modal */}
      <DesktopModal
        open={modalOpen}
        title={editingBranch ? 'ویرایش مشخصات شعبه' : 'تعریف شعبه جدید'}
        subtitle={editingBranch ? `کد شعبه ${editingBranch.branchCode}` : undefined}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-lg"
        onSubmit={handleSaveModal}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره شعبه'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              کد ۴ رقمی شعبه <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              maxLength={4}
              value={modalForm.branchCode}
              onChange={(e) => setModalForm({ ...modalForm, branchCode: normalizeBranchCode(e.target.value) })}
              placeholder="6810"
              className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              نام شعبه <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={modalForm.branchName}
              onChange={(e) => setModalForm({ ...modalForm, branchName: e.target.value })}
              placeholder="مثلاً: اردکان"
              className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium">شهرستان</label>
            <input
              type="text"
              value={modalForm.city}
              onChange={(e) => setModalForm({ ...modalForm, city: e.target.value })}
              className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
            />
          </div>
          {editingBranch && (
            <div>
              <label className="mb-1.5 block text-xs font-medium">
                مسئول فناوری اطلاعات
                <span className="mr-1 text-[10px] font-normal text-slate-400">(اختیاری · تشخیص خودکار از پرسنل)</span>
              </label>
              <ComboInput
                value={modalForm.itOfficerName}
                onChange={(val) => setModalForm({ ...modalForm, itOfficerName: val })}
                options={editingBranch.id === activeBranch.id ? employeeNames : []}
                placeholder="خالی = تشخیص خودکار از لیست پرسنل شعبه"
              />
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-medium">رنج IP شعبه اصلی</label>
            <ComboInput
              value={modalForm.subnetPrefix}
              onChange={(val) => setModalForm({ ...modalForm, subnetPrefix: val })}
              options={IP_PREFIX_PRESETS}
              placeholder="172.31.11."
              ltr
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
            <input
              type="text"
              value={modalForm.orgTitle}
              onChange={(e) => setModalForm({ ...modalForm, orgTitle: e.target.value })}
              className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
            />
          </div>
          <div className="surface-subtle space-y-3 rounded-xl p-3.5 sm:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <button
                  type="button"
                  role="switch"
                  aria-checked={modalForm.isMergedBranch}
                  onClick={() =>
                    setModalForm((prev) => {
                      const next = !prev.isMergedBranch;
                      return {
                        ...prev,
                        isMergedBranch: next,
                        secondarySubnetPrefix:
                          next && !prev.secondarySubnetPrefix.trim() ? '172.31.' : prev.secondarySubnetPrefix,
                      };
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    modalForm.isMergedBranch ? 'bg-[var(--tamin-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                      modalForm.isMergedBranch ? '-translate-x-6' : '-translate-x-1'
                    }`}
                  />
                </button>
                <span>شعبه ادغامی</span>
              </label>
            </div>
            {modalForm.isMergedBranch && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    کد ۴ رقمی شعبه ادغامی <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={4}
                    value={modalForm.secondaryBranchCode}
                    onChange={(e) =>
                      setModalForm({ ...modalForm, secondaryBranchCode: normalizeBranchCode(e.target.value) })
                    }
                    placeholder="6814"
                    className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-200">
                    رنج IP شعبه ادغامی <span className="text-red-600">*</span>
                  </label>
                  <ComboInput
                    value={modalForm.secondarySubnetPrefix}
                    onChange={(val) => setModalForm({ ...modalForm, secondarySubnetPrefix: val })}
                    options={IP_PREFIX_PRESETS}
                    placeholder="172.31.14."
                    ltr
                  />
                </div>
              </div>
            )}
          </div>
          {!editingBranch && (
            <div className="surface-subtle flex items-center justify-between gap-3 rounded-xl p-3.5 sm:col-span-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  ایجاد واحدهای استاندارد شعبه
                </div>
                <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                  ایجاد خودکار واحدهای اداری پیش‌فرض شعبه
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={modalForm.seedStandardLocations}
                onClick={() =>
                  setModalForm((prev) => ({ ...prev, seedStandardLocations: !prev.seedStandardLocations }))
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  modalForm.seedStandardLocations ? 'bg-[var(--tamin-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    modalForm.seedStandardLocations ? '-translate-x-6' : '-translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}
        </div>
      </DesktopModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف کامل شعبه"
        message={
          deleteTarget
            ? `آیا از حذف «${deleteTarget.branchName}» و تمامی اموال، پرسنل، پچ‌پنل‌ها و تیکت‌های آن مطمئن هستید؟`
            : ''
        }
        confirmLabel="حذف قطعی شعبه"
        loading={saving}
        onConfirm={handleDeleteBranch}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
