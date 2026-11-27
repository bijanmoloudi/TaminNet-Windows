import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileSpreadsheet, Plus, Search, Trash2, UserSearch } from 'lucide-react';
import { api } from '../api/client';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
import type { Asset, Branch, ConfigOption, Employee, NetworkNode } from '../types/taminnet';
import {
  buildAssetDisplayTitle,
  composeIpAddress,
  extractLastOctet,
  normalizeLastOctet,
  normalizeSubnetPrefix,
} from '../utils/format';
import { toPersianDigits } from '../utils/jalali';

interface NetworkViewProps {
  branch: Branch;
  nodes: NetworkNode[];
  assets: Asset[];
  employees: Employee[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

/**
 * Patch panel and network node manager (A..F x 24 ports by default + custom panels).
 * Strictly omits VLAN and Switch Port fields/columns per specification.
 */
export function NetworkView({
  branch,
  nodes,
  assets,
  employees,
  configOptions,
  onRefresh,
  onToast,
}: NetworkViewProps) {
  const panels = useMemo(() => {
    const set = new Set<string>();
    nodes.forEach((n) => set.add(n.patchPanel));
    return Array.from(set).sort();
  }, [nodes]);

  const [activePanel, setActivePanel] = useState<string>('A');
  const [rackFilter, setRackFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const [editingNode, setEditingNode] = useState<NetworkNode | null>(null);
  const [nodeForm, setNodeForm] = useState({
    status: 'idle' as NetworkNode['status'],
    connectedAssetId: null as number | null,
    connectedDeviceTitle: '',
    lastOctet: '',
    locationOrUser: '',
    rackLocation: 'رک شعبه اصلی',
  });
  const [empPickerOpen, setEmpPickerOpen] = useState(false);

  const [newPanelOpen, setNewPanelOpen] = useState(false);
  const [newPanelForm, setNewPanelForm] = useState({
    patchPanel: '',
    portCount: 24,
    rackLocation: 'رک شعبه اصلی',
  });
  const [deletePanelTarget, setDeletePanelTarget] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const subnetPrefix = normalizeSubnetPrefix(branch.subnetPrefix || '172.31.11.');
  const racks = useMemo(() => {
    const base = configOptions.filter((o) => o.category === 'RACK').map((o) => o.optionValue);
    return base.length > 0 ? base : ['رک شعبه اصلی', 'رک سوئیچ‌ها', 'رک شعبه ادغامی'];
  }, [configOptions]);

  const handleDownloadNetworkExcel = async () => {
    try {
      await api.downloadNetworkReport(branch.id, branch.branchCode);
      onToast('گزارش اکسل شبکه و پچ‌پنل دانلود شد.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل شبکه', 'error');
    }
  };

  const handleSaveRackOption = async (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    try {
      await api.createConfigOption({ category: 'RACK', itemGroup: 'ALL', optionValue: trimmed });
      onToast(`رک «${trimmed}» در تعاریف پایه ذخیره شد.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره نام رک', 'error');
    }
  };

  const selectedPanel = panels.includes(activePanel) ? activePanel : panels[0] || '';

  // Real-time duplicate IP detection across network nodes and unlinked assets
  const duplicateIpMap = useMemo(() => {
    const ipOwners = new Map<string, string[]>();
    const linkedAssetIds = new Set<number>();

    nodes.forEach((n) => {
      const ip = (n.ipAddress || '').trim();
      if (!ip) return;
      if (n.connectedAssetId) linkedAssetIds.add(n.connectedAssetId);
      const list = ipOwners.get(ip) || [];
      list.push(`پورت ${n.nodeCode}`);
      ipOwners.set(ip, list);
    });

    assets.forEach((a) => {
      const ip = (a.ipAddress || '').trim();
      if (!ip || linkedAssetIds.has(a.id)) return;
      const list = ipOwners.get(ip) || [];
      list.push(`اموال ${a.assetCode}`);
      ipOwners.set(ip, list);
    });

    const conflicts = new Map<string, string[]>();
    ipOwners.forEach((owners, ip) => {
      if (owners.length > 1) conflicts.set(ip, owners);
    });
    return conflicts;
  }, [nodes, assets]);

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return nodes.filter((n) => {
      if (!q && selectedPanel && n.patchPanel !== selectedPanel) return false;
      if (rackFilter !== 'ALL' && n.rackLocation !== rackFilter) return false;
      if (!q) return true;
      return [n.nodeCode, n.connectedDeviceTitle, n.ipAddress, n.locationOrUser, n.rackLocation]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [nodes, selectedPanel, rackFilter, search]);

  const stats = useMemo(() => {
    const active = nodes.filter((n) => n.status === 'active').length;
    const reserved = nodes.filter((n) => n.status === 'reserved').length;
    const faulty = nodes.filter((n) => n.status === 'faulty').length;
    const idle = nodes.length - active - reserved - faulty;
    return { total: nodes.length, active, reserved, faulty, idle };
  }, [nodes]);

  const openNodeEditor = (node: NetworkNode) => {
    setEditingNode(node);
    setNodeForm({
      status: node.status,
      connectedAssetId: node.connectedAssetId,
      connectedDeviceTitle: node.connectedDeviceTitle,
      lastOctet: extractLastOctet(node.ipAddress, subnetPrefix),
      locationOrUser: node.locationOrUser,
      rackLocation: node.rackLocation || 'رک شعبه اصلی',
    });
  };

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNode) return;
    setSaving(true);
    try {
      const ipAddress = nodeForm.status === 'idle' ? '' : composeIpAddress(subnetPrefix, nodeForm.lastOctet);
      await api.updateNetworkNode(editingNode.id, {
        status: nodeForm.status,
        connectedAssetId: nodeForm.connectedAssetId,
        connectedDeviceTitle: nodeForm.connectedDeviceTitle,
        ipAddress,
        locationOrUser: nodeForm.locationOrUser,
        rackLocation: nodeForm.rackLocation,
      });
      onToast(`پورت ${editingNode.nodeCode} با موفقیت ذخیره شد.`);
      setEditingNode(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ذخیره پورت', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPanel = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPanelForm.patchPanel.trim().toUpperCase();
    if (!label) return;
    setSaving(true);
    try {
      const res = await api.createPatchPanel(branch.id, {
        patchPanel: label,
        portCount: newPanelForm.portCount,
        rackLocation: newPanelForm.rackLocation,
      });
      onToast(`پچ‌پنل ${res.patchPanel} با ${toPersianDigits(res.created)} پورت ایجاد شد.`);
      setActivePanel(res.patchPanel);
      setNewPanelOpen(false);
      setNewPanelForm({ patchPanel: '', portCount: 24, rackLocation: 'رک شعبه اصلی' });
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در ایجاد پچ‌پنل', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePanel = async () => {
    if (!deletePanelTarget) return;
    setSaving(true);
    try {
      await api.deletePatchPanel(branch.id, deletePanelTarget);
      onToast(`پچ‌پنل ${deletePanelTarget} حذف شد.`);
      setDeletePanelTarget(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در حذف پچ‌پنل', 'error');
    } finally {
      setSaving(false);
    }
  };

  const portVisualStyle = (status: NetworkNode['status'], hasConflict: boolean) => {
    if (hasConflict) {
      return 'border-red-400 bg-red-50/85 ring-1 ring-red-400/70 dark:border-red-700 dark:bg-red-950/45';
    }
    if (status === 'active') {
      return 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/35';
    }
    if (status === 'reserved') {
      return 'border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/35';
    }
    if (status === 'faulty') {
      return 'border-red-300 bg-red-50/70 dark:border-red-800/70 dark:bg-red-950/35';
    }
    return 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/50';
  };

  const statusText = (st: NetworkNode['status']) =>
    st === 'active' ? 'فعال' : st === 'reserved' ? 'رزرو' : st === 'faulty' ? 'معیوب' : 'آزاد';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[1.43rem] font-bold">پچ‌پنل و نودهای شبکه</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {`کل پورت‌ها ${toPersianDigits(stats.total)} | فعال ${toPersianDigits(stats.active)} | رزرو ${toPersianDigits(stats.reserved)} | معیوب ${toPersianDigits(stats.faulty)} | آزاد ${toPersianDigits(stats.idle)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadNetworkExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            گزارش اکسل شبکه
          </button>
          {selectedPanel && (
            <button
              type="button"
              onClick={() => setDeletePanelTarget(selectedPanel)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              حذف پنل {selectedPanel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setNewPanelOpen(true)}
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            افزودن پچ‌پنل جدید
          </button>
        </div>
      </div>

      {/* Controls: Panel Tabs + Rack Filter + Global Node Search */}
      <div className="surface-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {panels.map((p) => {
              const pNodes = nodes.filter((n) => n.patchPanel === p);
              const pActive = pNodes.filter((n) => n.status === 'active').length;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setActivePanel(p);
                    setSearch('');
                  }}
                  className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedPanel === p && !search
                      ? 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  پچ‌پنل <span className="font-code">{p}</span> | {toPersianDigits(pActive)}/{toPersianDigits(pNodes.length)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={rackFilter}
              onChange={(e) => setRackFilter(e.target.value)}
              className="input-field rounded-lg px-3 py-2 text-xs"
            >
              <option value="ALL">همه رک‌ها</option>
              {racks.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <div className="relative w-60">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو در همه پورت‌ها..."
                className="input-field w-full rounded-lg py-2 pl-3 pr-9 text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* IP Conflict Alert Banner */}
      {duplicateIpMap.size > 0 && (
        <div className="rounded-xl border border-red-300 bg-red-50/90 p-4 dark:border-red-900/70 dark:bg-red-950/35">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="text-sm font-bold text-red-800 dark:text-red-300">
                هشدار تداخل نشانی IP ({toPersianDigits(duplicateIpMap.size)} مورد تکراری شناسایی شد)
              </div>
              <div className="flex flex-wrap gap-2">
                {Array.from(duplicateIpMap.entries()).map(([ip, owners]) => (
                  <button
                    key={ip}
                    type="button"
                    onClick={() => setSearch(ip)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-800/60 dark:bg-slate-900 dark:text-red-300"
                  >
                    <span className="font-code font-bold">{ip}</span>
                    <span>({owners.join('، ')})</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 24-Port Visual Patch Panel Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {filteredNodes.map((node) => {
          const ip = (node.ipAddress || '').trim();
          const hasConflict = Boolean(ip && duplicateIpMap.has(ip));
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => openNodeEditor(node)}
              className={`rounded-xl border p-3.5 text-right transition-colors hover:border-[var(--tamin-primary)] ${portVisualStyle(
                node.status,
                hasConflict
              )}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-code text-sm font-bold">{node.nodeCode}</span>
                <span
                  className={`text-[11px] font-semibold ${
                    hasConflict
                      ? 'text-red-700 dark:text-red-400'
                      : node.status === 'active'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : node.status === 'reserved'
                      ? 'text-amber-700 dark:text-amber-400'
                      : node.status === 'faulty'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {hasConflict ? 'تداخل IP' : statusText(node.status)}
                </span>
              </div>

              <div className="mt-2 truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                {node.connectedDeviceTitle || node.locationOrUser || 'بدون اتصال'}
              </div>
              <div className="mt-1 truncate font-code text-[11px] text-slate-500 dark:text-slate-400">
                {node.ipAddress || node.rackLocation}
              </div>
            </button>
          );
        })}
      </div>

      {/* Edit Node Modal (NO VLAN / NO Switch Port) */}
      <DesktopModal
        open={Boolean(editingNode)}
        title={
          editingNode ? (
            <>
              تنظیم پورت <span className="font-code">{editingNode.nodeCode}</span>
            </>
          ) : (
            'تنظیم پورت'
          )
        }
        subtitle={
          editingNode
            ? `پچ‌پنل ${editingNode.patchPanel} · پورت ${toPersianDigits(editingNode.portNumber)}`
            : undefined
        }
        onClose={() => setEditingNode(null)}
        maxWidthClass="max-w-lg"
        onSubmit={handleSaveNode}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingNode(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره پورت'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              وضعیت پورت <span className="text-red-600">*</span>
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['idle', 'active', 'reserved', 'faulty'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setNodeForm({ ...nodeForm, status: st })}
                  className={`h-[38px] rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                    nodeForm.status === st
                      ? st === 'faulty'
                        ? 'border-red-600 bg-red-600 text-white'
                        : 'border-[var(--tamin-primary)] bg-[var(--tamin-primary)] text-white'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  {statusText(st)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">رک محل استقرار</label>
            <ComboInput
              value={nodeForm.rackLocation}
              onChange={(val) => setNodeForm({ ...nodeForm, rackLocation: val })}
              onCreateOption={handleSaveRackOption}
              options={racks}
              placeholder="انتخاب یا تایپ نام رک"
            />
          </div>

          {nodeForm.status !== 'idle' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium">اتصال به تجهیز ثبت‌شده</label>
                <select
                  value={nodeForm.connectedAssetId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const found = assets.find((a) => a.id === id);
                    setNodeForm((prev) => ({
                      ...prev,
                      connectedAssetId: id,
                      connectedDeviceTitle: found ? buildAssetDisplayTitle(found) : prev.connectedDeviceTitle,
                      lastOctet: found?.ipAddress
                        ? extractLastOctet(found.ipAddress, subnetPrefix)
                        : prev.lastOctet,
                      locationOrUser: found
                        ? [found.currentEmployeeName, found.currentLocationName].filter(Boolean).join(' | ')
                        : prev.locationOrUser,
                    }));
                  }}
                  className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                >
                  <option value="">— انتخاب تجهیز —</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.assetCode} | {buildAssetDisplayTitle(a)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">عنوان تجهیز متصل</label>
                <input
                  type="text"
                  value={nodeForm.connectedDeviceTitle}
                  onChange={(e) => setNodeForm({ ...nodeForm, connectedDeviceTitle: e.target.value })}
                  className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">نشانی IP</label>
                <div className="flex h-[38px] items-stretch" dir="ltr">
                  <span className="font-code flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 px-3 text-sm font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {subnetPrefix}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={3}
                    value={nodeForm.lastOctet}
                    onChange={(e) => setNodeForm({ ...nodeForm, lastOctet: normalizeLastOctet(e.target.value) })}
                    placeholder="1..254"
                    className="input-field font-code flex-1 rounded-r-lg px-3 text-center text-sm font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">کاربر یا واحد</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={nodeForm.locationOrUser}
                    onChange={(e) => setNodeForm({ ...nodeForm, locationOrUser: e.target.value })}
                    className="input-field h-[38px] flex-1 rounded-lg px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setEmpPickerOpen(true)}
                    title="جستجوی همکار"
                    className="btn-secondary flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg"
                  >
                    <UserSearch className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </DesktopModal>

      {/* Add Patch Panel Modal */}
      <DesktopModal
        open={newPanelOpen}
        title="افزودن پچ‌پنل جدید"
        subtitle="ایجاد خودکار پورت‌های پچ‌پنل در رک انتخابی"
        onClose={() => setNewPanelOpen(false)}
        maxWidthClass="max-w-md"
        onSubmit={handleAddPanel}
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewPanelOpen(false)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ایجاد...' : 'ایجاد پچ‌پنل'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="mb-1.5 block text-xs font-medium">
                حرف یا کد پچ‌پنل <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                dir="ltr"
                maxLength={6}
                value={newPanelForm.patchPanel}
                onChange={(e) => setNewPanelForm({ ...newPanelForm, patchPanel: e.target.value.toUpperCase() })}
                placeholder="G"
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
                required
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium">تعداد پورت</label>
              <input
                type="number"
                min={1}
                max={48}
                dir="ltr"
                value={newPanelForm.portCount}
                onChange={(e) => setNewPanelForm({ ...newPanelForm, portCount: Number(e.target.value) })}
                className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium">رک محل استقرار</label>
            <ComboInput
              value={newPanelForm.rackLocation}
              onChange={(val) => setNewPanelForm({ ...newPanelForm, rackLocation: val })}
              onCreateOption={handleSaveRackOption}
              options={racks}
              placeholder="انتخاب یا تایپ نام رک"
            />
          </div>
        </div>
      </DesktopModal>

      <EmployeePickerModal
        open={empPickerOpen}
        employees={employees}
        onSelect={(emp) => {
          if (emp) {
            setNodeForm((prev) => ({
              ...prev,
              locationOrUser: [emp.fullName, emp.defaultLocation].filter(Boolean).join(' | '),
            }));
          }
        }}
        onClose={() => setEmpPickerOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deletePanelTarget)}
        title="حذف پچ‌پنل شبکه"
        message={`آیا از حذف کامل پچ‌پنل ${deletePanelTarget} و تمامی پورت‌های آن مطمئن هستید؟`}
        confirmLabel="حذف پچ‌پنل"
        loading={saving}
        onConfirm={handleDeletePanel}
        onCancel={() => setDeletePanelTarget(null)}
      />
    </div>
  );
}
