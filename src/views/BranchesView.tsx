import React, { useEffect, useState } from 'react';
import { Building2, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { Branch } from '../types/taminnet';
import { normalizeBranchCode, normalizeSubnetPrefix } from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface BranchesViewProps {
  branches: Branch[];
  activeBranch: Branch;
  onSwitchBranch: (id: number) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function BranchesView({
  branches,
  activeBranch,
  onSwitchBranch,
  onRefreshAll,
  onToast,
}: BranchesViewProps) {
  // Active branch inline editor
  const [activeForm, setActiveForm] = useState({
    branchCode: activeBranch.branchCode,
    branchName: activeBranch.branchName,
    province: activeBranch.province,
    city: activeBranch.city,
    orgTitle: activeBranch.orgTitle,
    itOfficerName: activeBranch.itOfficerName,
    subnetPrefix: activeBranch.subnetPrefix,
  });

  useEffect(() => {
    setActiveForm({
      branchCode: activeBranch.branchCode,
      branchName: activeBranch.branchName,
      province: activeBranch.province,
      city: activeBranch.city,
      orgTitle: activeBranch.orgTitle,
      itOfficerName: activeBranch.itOfficerName,
      subnetPrefix: activeBranch.subnetPrefix,
    });
  }, [activeBranch]);

  // Add / Edit Other Branch Modal (STRICTLY NO Patch Panel A checkbox)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [modalForm, setModalForm] = useState({
    branchCode: '',
    branchName: '',
    province: '',
    city: '',
    orgTitle: 'سازمان تأمین اجتماعی',
    itOfficerName: '',
    subnetPrefix: '172.31.11.',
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
    setSaving(true);
    try {
      await api.updateBranch(activeBranch.id, {
        ...activeForm,
        branchCode: code,
        branchName: activeForm.branchName.trim(),
        subnetPrefix: normalizeSubnetPrefix(activeForm.subnetPrefix),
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
      province: '',
      city: '',
      orgTitle: 'سازمان تأمین اجتماعی',
      itOfficerName: '',
      subnetPrefix: '172.31.11.',
    });
    setModalOpen(true);
  };

  const openEditBranch = (b: Branch) => {
    setEditingBranch(b);
    setModalForm({
      branchCode: b.branchCode,
      branchName: b.branchName,
      province: b.province,
      city: b.city,
      orgTitle: b.orgTitle,
      itOfficerName: b.itOfficerName,
      subnetPrefix: b.subnetPrefix,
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
    setSaving(true);
    try {
      const payload = {
        ...modalForm,
        branchCode: code,
        branchName: modalForm.branchName.trim(),
        subnetPrefix: normalizeSubnetPrefix(modalForm.subnetPrefix),
      };
      if (editingBranch) {
        await api.updateBranch(editingBranch.id, payload);
        onToast('مشخصات شعبه به‌روزرسانی شد.');
      } else {
        const created = await api.createBranch(payload);
        onSwitchBranch(created.id);
        onToast('شعبه جدید با ۱۶ واحد استاندارد و ۶ پچ‌پنل A تا F ایجاد شد.');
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
            {`${toPersianDigits(branches.length)} شعبه مستقل ثبت‌شده | ایزوله‌سازی کامل اطلاعات هر شعبه`}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewBranch}
          className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          تعریف شعبه جدید
        </button>
      </div>

      {/* Active Branch Settings Card */}
      <div className="surface-panel rounded-xl p-6">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-slate-800">
          <Building2 className="h-5 w-5 text-[var(--tamin-primary)]" />
          <div>
            <h3 className="text-[1.14rem] font-semibold">مشخصات شعبه فعال</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              این اطلاعات در سربرگ صورتجلسه‌ها، گزارش‌های اکسل و پیشوند IP شعبه استفاده می‌شود.
            </p>
          </div>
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
              className="input-field font-code w-full rounded-lg px-3.5 py-2 text-left text-sm font-bold"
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
              className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">مسئول فناوری اطلاعات</label>
            <input
              type="text"
              value={activeForm.itOfficerName}
              onChange={(e) => setActiveForm({ ...activeForm, itOfficerName: e.target.value })}
              className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">استان</label>
            <input
              type="text"
              value={activeForm.province}
              onChange={(e) => setActiveForm({ ...activeForm, province: e.target.value })}
              className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">شهرستان</label>
            <input
              type="text"
              value={activeForm.city}
              onChange={(e) => setActiveForm({ ...activeForm, city: e.target.value })}
              className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">رنج و پیشوند IP شعبه</label>
            <input
              type="text"
              dir="ltr"
              value={activeForm.subnetPrefix}
              onChange={(e) => setActiveForm({ ...activeForm, subnetPrefix: e.target.value })}
              placeholder="172.31.11."
              className="input-field font-code w-full rounded-lg px-3.5 py-2 text-left text-sm"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
            <input
              type="text"
              value={activeForm.orgTitle}
              onChange={(e) => setActiveForm({ ...activeForm, orgTitle: e.target.value })}
              className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex items-end justify-end">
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
                      <span className="text-base font-bold">{b.branchName}</span>
                      <span className="font-code text-xs font-semibold text-[var(--tamin-primary)]">
                        {b.branchCode}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {[b.province, b.city, b.itOfficerName ? `مسئول IT: ${b.itOfficerName}` : '']
                        .filter(Boolean)
                        .join(' | ') || b.orgTitle}
                    </div>
                    {b.subnetPrefix && (
                      <div className="font-code mt-1 text-xs text-slate-500 dark:text-slate-400">
                        IP: {b.subnetPrefix}x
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
      {modalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-panel w-full max-w-lg rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-[1.14rem] font-semibold">
                {editingBranch ? 'ویرایش مشخصات شعبه' : 'تعریف شعبه جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveModal} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                  className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm font-bold"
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
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">استان</label>
                <input
                  type="text"
                  value={modalForm.province}
                  onChange={(e) => setModalForm({ ...modalForm, province: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">شهرستان</label>
                <input
                  type="text"
                  value={modalForm.city}
                  onChange={(e) => setModalForm({ ...modalForm, city: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">مسئول فناوری اطلاعات</label>
                <input
                  type="text"
                  value={modalForm.itOfficerName}
                  onChange={(e) => setModalForm({ ...modalForm, itOfficerName: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">پیشوند شبکه IP شعبه</label>
                <input
                  type="text"
                  dir="ltr"
                  value={modalForm.subnetPrefix}
                  onChange={(e) => setModalForm({ ...modalForm, subnetPrefix: e.target.value })}
                  placeholder="172.31.11."
                  className="input-field font-code w-full rounded-lg px-3 py-2 text-left text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium">عنوان سازمان</label>
                <input
                  type="text"
                  value={modalForm.orgTitle}
                  onChange={(e) => setModalForm({ ...modalForm, orgTitle: e.target.value })}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 sm:col-span-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
                >
                  انصراف
                </button>
                <button type="submit" disabled={saving} className="btn-primary rounded-lg px-5 py-2 text-sm font-semibold">
                  ذخیره شعبه
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
