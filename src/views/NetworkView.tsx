import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, FileSpreadsheet, Pencil, Phone, Plus, Search, Trash2, User, UserSearch, X } from 'lucide-react';
import { api } from '../api/client';
import { AssetIcon } from '../components/AssetIcon';
import { ComboInput } from '../components/ComboInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DesktopModal } from '../components/DesktopModal';
import { EmployeePickerModal } from '../components/EmployeePickerModal';
import type { Asset, Branch, ConfigOption, Employee, NetworkNode } from '../types/taminnet';
import {
  buildAssetDisplayTitle,
  composeDhcpIp,
  composeIpAddress,
  defaultIpModeForAsset,
  extractDhcpOptionalIp,
  extractLastOctet,
  formatDualIpPair,
  formatIpDisplay,
  formatSubnetDisplay,
  isDhcpIp,
  isVoipPhoneCategory,
  normalizeHostName,
  normalizeLastOctet,
  normalizeSubnetPrefix,
  supportsDualIp,
  supportsHostName,
  supportsVoipPassThrough,
} from '../utils/format';
import { toEnglishDigits, toPersianDigits } from '../utils/jalali';

interface NetworkViewProps {
  branch: Branch;
  nodes: NetworkNode[];
  assets: Asset[];
  employees: Employee[];
  configOptions: ConfigOption[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
  initialSearch?: { query: string; token: number } | null;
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
  initialSearch,
}: NetworkViewProps) {
  const panels = useMemo(() => {
    const set = new Set<string>();
    nodes.forEach((n) => set.add(n.patchPanel));
    return Array.from(set).sort();
  }, [nodes]);

  const [activePanel, setActivePanel] = useState<string>('A');
  const [rackFilter, setRackFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | NetworkNode['status']>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!initialSearch?.query) return;
    const q = initialSearch.query.trim();
    const matchedNode = nodes.find((n) => n.nodeCode.toUpperCase() === q.toUpperCase());
    if (matchedNode) {
      setActivePanel(matchedNode.patchPanel);
    }
    setRackFilter('ALL');
    setStatusFilter('ALL');
    setSearch(q);
  }, [initialSearch?.token, initialSearch?.query]);

  const [inspectingNode, setInspectingNode] = useState<NetworkNode | null>(null);
  const [editingNode, setEditingNode] = useState<NetworkNode | null>(null);
  const [nodeForm, setNodeForm] = useState({
    status: 'idle' as NetworkNode['status'],
    connectedAssetId: null as number | null,
    connectedDeviceTitle: '',
    voipAssetId: null as number | null,
    hostName: '',
    ipMode: 'STATIC' as 'DHCP' | 'STATIC',
    lastOctet: '',
    fullIpMode: false,
    fullIpAddress: '',
    secondaryLastOctet: '',
    fullSecondaryIpMode: false,
    fullSecondaryIpAddress: '',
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
  const [renamePanelTarget, setRenamePanelTarget] = useState<string | null>(null);
  const [renamePanelValue, setRenamePanelValue] = useState('');
  const [saving, setSaving] = useState(false);

  const subnetPrefix = normalizeSubnetPrefix(branch.subnetPrefix || '172.31.11.');
  const secondarySubnetPrefix = normalizeSubnetPrefix(branch.secondarySubnetPrefix || '');
  const racks = useMemo(() => {
    const base = configOptions.filter((o) => o.category === 'RACK').map((o) => o.optionValue);
    return base.length > 0 ? base : ['رک شعبه اصلی', 'رک سوئیچ‌ها', 'رک شعبه ادغامی'];
  }, [configOptions]);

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

  // Real-time duplicate IP detection across BOTH ipAddress and secondaryIpAddress
  const duplicateIpMap = useMemo(() => {
    const ipOwners = new Map<string, string[]>();
    const linkedAssetIps = new Set<string>();

    const record = (rawIp: string | undefined, ownerLabel: string, linkedAssetId?: number | null) => {
      const ip = toEnglishDigits(rawIp || '').trim();
      if (!ip || isDhcpIp(ip)) return;
      if (linkedAssetId) linkedAssetIps.add(`${ip}::${linkedAssetId}`);
      const list = ipOwners.get(ip) || [];
      list.push(ownerLabel);
      ipOwners.set(ip, list);
    };

    nodes.forEach((n) => {
      record(n.ipAddress, `پورت ${n.nodeCode}`, n.connectedAssetId);
      record(n.secondaryIpAddress, `پورت ${n.nodeCode} [IP2]`, n.connectedAssetId);
    });

    assets.forEach((a) => {
      const ip1 = toEnglishDigits(a.ipAddress || '').trim();
      if (ip1 && !isDhcpIp(ip1) && !linkedAssetIps.has(`${ip1}::${a.id}`)) {
        record(ip1, `اموال ${a.assetCode}`);
      }
      const ip2 = toEnglishDigits(a.secondaryIpAddress || '').trim();
      if (ip2 && !isDhcpIp(ip2) && !linkedAssetIps.has(`${ip2}::${a.id}`)) {
        record(ip2, `اموال ${a.assetCode} [IP2]`);
      }
    });

    const conflicts = new Map<string, string[]>();
    ipOwners.forEach((owners, ip) => {
      if (owners.length > 1) conflicts.set(ip, owners);
    });
    return conflicts;
  }, [nodes, assets]);

  const filteredNodes = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return nodes.filter((n) => {
      if (!q && selectedPanel && n.patchPanel !== selectedPanel) return false;
      if (rackFilter !== 'ALL' && n.rackLocation !== rackFilter) return false;
      if (statusFilter !== 'ALL' && n.status !== statusFilter) return false;
      if (!q) return true;
      return [
        n.nodeCode,
        n.connectedDeviceTitle,
        n.hostName || '',
        n.voipDeviceTitle || '',
        n.voipExtension || '',
        n.ipAddress,
        n.secondaryIpAddress || '',
        n.locationOrUser,
        n.rackLocation,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [nodes, selectedPanel, rackFilter, statusFilter, search]);

  const hasActiveFilters = Boolean(search.trim() || rackFilter !== 'ALL' || statusFilter !== 'ALL');

  const handleDownloadNetworkExcel = async () => {
    if (filteredNodes.length === 0) {
      onToast('نودی برای خروجی اکسل وجود ندارد.', 'error');
      return;
    }
    try {
      const filterParts: string[] = [];
      if (rackFilter !== 'ALL') filterParts.push(`رک: ${rackFilter}`);
      if (statusFilter !== 'ALL') {
        const stLabel =
          statusFilter === 'active'
            ? 'فعال'
            : statusFilter === 'idle'
            ? 'آزاد'
            : statusFilter === 'reserved'
            ? 'رزرو'
            : 'معیوب';
        filterParts.push(`وضعیت: ${stLabel}`);
      }
      if (search.trim()) filterParts.push(`جستجو: «${search.trim()}»`);
      await api.downloadNetworkReport(
        branch.id,
        branch.branchCode,
        hasActiveFilters
          ? {
              ids: filteredNodes.map((n) => n.id),
              filterNote: filterParts.join(' | '),
            }
          : undefined
      );
      onToast(
        hasActiveFilters
          ? `گزارش اکسل ${toPersianDigits(filteredNodes.length)} نود فیلترشده دانلود شد.`
          : 'گزارش اکسل شبکه و پچ‌پنل دانلود شد.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل شبکه', 'error');
    }
  };

  const stats = useMemo(() => {
    const active = nodes.filter((n) => n.status === 'active').length;
    const reserved = nodes.filter((n) => n.status === 'reserved').length;
    const faulty = nodes.filter((n) => n.status === 'faulty').length;
    const idle = nodes.length - active - reserved - faulty;
    return { total: nodes.length, active, reserved, faulty, idle };
  }, [nodes]);

  const assetById = useMemo(() => {
    const map = new Map<number, Asset>();
    assets.forEach((a) => map.set(a.id, a));
    return map;
  }, [assets]);

  const selectedLinkedAsset = useMemo(
    () => (nodeForm.connectedAssetId ? assetById.get(nodeForm.connectedAssetId) || null : null),
    [assetById, nodeForm.connectedAssetId]
  );

  const voipAssets = useMemo(
    () => assets.filter((a) => isVoipPhoneCategory(a.category, a.computerType)),
    [assets]
  );

  const canAttachPassThroughVoip =
    !selectedLinkedAsset || supportsVoipPassThrough(selectedLinkedAsset.category);

  const nodeSupportsSecondaryIp =
    nodeForm.ipMode === 'STATIC' &&
    (selectedLinkedAsset
      ? supportsDualIp(selectedLinkedAsset.category, selectedLinkedAsset.computerType)
      : true);

  const showNodeSecondaryIp =
    nodeForm.status !== 'idle' &&
    nodeForm.status !== 'faulty' &&
    nodeSupportsSecondaryIp &&
    (Boolean(secondarySubnetPrefix) ||
      Boolean((editingNode?.secondaryIpAddress || '').trim()) ||
      Boolean(nodeForm.secondaryLastOctet.trim()) ||
      Boolean(nodeForm.fullSecondaryIpAddress.trim()));

  const openNodeEditor = (node: NetworkNode) => {
    setEditingNode(node);
    const rawIp1 = (node.ipAddress || '').trim();
    const ip2 = (node.secondaryIpAddress || '').trim();
    const nodeIsDhcp = isDhcpIp(rawIp1);
    const baseIp1 = extractDhcpOptionalIp(rawIp1);
    const customIp1 = Boolean(baseIp1) && !baseIp1.startsWith(subnetPrefix);
    const customIp2 = Boolean(ip2) && (!secondarySubnetPrefix || !ip2.startsWith(secondarySubnetPrefix));
    const linked = node.connectedAssetId ? assets.find((a) => a.id === node.connectedAssetId) : undefined;

    setNodeForm({
      status: node.status,
      connectedAssetId: node.connectedAssetId,
      connectedDeviceTitle: node.connectedDeviceTitle,
      voipAssetId:
        node.voipAssetId && node.voipAssetId !== node.connectedAssetId ? node.voipAssetId : null,
      hostName: node.hostName || linked?.hostName || '',
      ipMode: nodeIsDhcp ? 'DHCP' : 'STATIC',
      lastOctet: extractLastOctet(baseIp1, subnetPrefix),
      fullIpMode: customIp1,
      fullIpAddress: baseIp1,
      secondaryLastOctet: extractLastOctet(ip2, secondarySubnetPrefix),
      fullSecondaryIpMode: customIp2,
      fullSecondaryIpAddress: ip2,
      locationOrUser: node.locationOrUser,
      rackLocation: node.rackLocation || 'رک شعبه اصلی',
    });
  };

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNode) return;
    setSaving(true);
    try {
      const clearBinding = nodeForm.status === 'idle' || nodeForm.status === 'faulty';
      const isDhcp = !clearBinding && nodeForm.ipMode === 'DHCP';
      const enteredIp = nodeForm.fullIpMode
        ? extractDhcpOptionalIp(nodeForm.fullIpAddress)
        : composeIpAddress(subnetPrefix, nodeForm.lastOctet);
      const ipAddress = clearBinding
        ? ''
        : isDhcp
        ? composeDhcpIp(enteredIp)
        : enteredIp;
      const secondaryIpAddress =
        clearBinding || isDhcp || !nodeSupportsSecondaryIp
          ? ''
          : nodeForm.fullSecondaryIpMode || !secondarySubnetPrefix
          ? toEnglishDigits(nodeForm.fullSecondaryIpAddress).trim()
          : composeIpAddress(secondarySubnetPrefix, nodeForm.secondaryLastOctet);

      await api.updateNetworkNode(editingNode.id, {
        status: nodeForm.status,
        connectedAssetId: nodeForm.connectedAssetId,
        connectedDeviceTitle: nodeForm.connectedDeviceTitle,
        voipAssetId: clearBinding || !canAttachPassThroughVoip ? null : nodeForm.voipAssetId,
        hostName: clearBinding ? '' : normalizeHostName(nodeForm.hostName),
        ipAddress,
        secondaryIpAddress,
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

  const handleRenamePanel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamePanelTarget) return;
    const nextLabel = renamePanelValue.trim().toUpperCase();
    if (!nextLabel) return;
    setSaving(true);
    try {
      const res = await api.renamePatchPanel(branch.id, renamePanelTarget, nextLabel);
      onToast(`پچ‌پنل ${renamePanelTarget} به ${res.patchPanel} تغییر نام یافت (${toPersianDigits(res.updated)} پورت به‌روزرسانی شد).`);
      setActivePanel(res.patchPanel);
      setRenamePanelTarget(null);
      setRenamePanelValue('');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در تغییر نام پچ‌پنل', 'error');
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
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            {secondarySubnetPrefix ? (
              <>
                رنج اصلی:{' '}
                <span className="font-code font-semibold" dir="ltr">
                  {formatSubnetDisplay(subnetPrefix)}
                </span>
                <span className="mx-2 text-slate-400">·</span>
                رنج ادغامی:{' '}
                <span className="font-code font-semibold text-[var(--tamin-primary)]" dir="ltr">
                  {formatSubnetDisplay(secondarySubnetPrefix)}
                </span>
              </>
            ) : (
              <>
                رنج IP شعبه:{' '}
                <span className="font-code font-semibold" dir="ltr">
                  {formatSubnetDisplay(subnetPrefix)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5" data-tour="network-actions">
          <button
            type="button"
            onClick={handleDownloadNetworkExcel}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              hasActiveFilters
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            {hasActiveFilters
              ? `اکسل فیلترشده (${toPersianDigits(filteredNodes.length)})`
              : 'گزارش اکسل شبکه'}
          </button>
          {selectedPanel && (
            <>
              <button
                type="button"
                onClick={() => {
                  setRenamePanelTarget(selectedPanel);
                  setRenamePanelValue(selectedPanel);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                تغییر نام پنل {selectedPanel}
              </button>
              <button
                type="button"
                onClick={() => setDeletePanelTarget(selectedPanel)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                حذف پنل {selectedPanel}
              </button>
            </>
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

      {/* Controls: Panel Tabs + Rack/Status Filters + Global Node Search */}
      <div className="surface-panel rounded-xl p-3.5 space-y-3" data-tour="network-filters">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در همه پورت‌ها (کد نود، Hostname، IP، داخلی، دستگاه یا کاربر)..."
              className="input-field h-[38px] w-full rounded-lg pl-3 pr-9 text-xs"
            />
          </div>

          <select
            value={rackFilter}
            onChange={(e) => setRackFilter(e.target.value)}
            className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
          >
            <option value="ALL">همه رک‌ها</option>
            {racks.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | NetworkNode['status'])}
            className="input-field h-[38px] rounded-lg px-3 text-xs font-medium"
          >
            <option value="ALL">همه وضعیت‌ها</option>
            <option value="active">فعال</option>
            <option value="idle">آزاد</option>
            <option value="reserved">رزرو</option>
            <option value="faulty">معیوب</option>
          </select>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={() => {
              setSearch('');
              setRackFilter('ALL');
              setStatusFilter('ALL');
            }}
            className={`inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              hasActiveFilters
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50'
                : 'border-slate-200 bg-slate-50/70 text-slate-400 opacity-55 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-600'
            }`}
          >
            <X className="h-3.5 w-3.5" />
            پاک‌سازی
          </button>
        </div>

        {/* Sleek Patch Panel Selector Bar */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
          {panels.map((p) => {
            const pNodes = nodes.filter((n) => n.patchPanel === p);
            const pActive = pNodes.filter((n) => n.status === 'active').length;
            const pPct = pNodes.length > 0 ? Math.round((pActive / pNodes.length) * 100) : 0;
            const isSelected = selectedPanel === p && !search;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setActivePanel(p);
                  setSearch('');
                }}
                className={`group flex min-w-[118px] flex-col gap-1.5 rounded-xl border px-3 py-2 text-right transition-all whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'border-[var(--tamin-primary)]/40 bg-[var(--tamin-primary)] text-white shadow-sm ring-2 ring-[var(--tamin-primary)]/15'
                    : 'border-slate-200/90 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isSelected
                          ? 'bg-emerald-300'
                          : pActive > 0
                          ? 'bg-emerald-500'
                          : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    />
                    پچ‌پنل <span className="font-code">{p}</span>
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      isSelected
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {toPersianDigits(pActive)}/{toPersianDigits(pNodes.length)}
                  </span>
                </div>
                <div
                  className={`h-1 w-full overflow-hidden rounded-full ${
                    isSelected ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      isSelected ? 'bg-emerald-300' : 'bg-[var(--tamin-primary)]/75'
                    }`}
                    style={{ width: `${pPct}%` }}
                  />
                </div>
              </button>
            );
          })}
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {filteredNodes.map((node) => {
          const ip = (node.ipAddress || '').trim();
          const ip2 = (node.secondaryIpAddress || '').trim();
          const dhcp = isDhcpIp(ip);
          const hasConflict = Boolean((!dhcp && ip && duplicateIpMap.has(ip)) || (ip2 && duplicateIpMap.has(ip2)));
          const hasBothIps = Boolean(!dhcp && ip && ip2);
          const primaryAsset = node.connectedAssetId ? assetById.get(node.connectedAssetId) : undefined;
          const hasPassThroughVoip = Boolean(node.voipAssetId && node.voipAssetId !== node.connectedAssetId);
          const voipAsset = hasPassThroughVoip && node.voipAssetId ? assetById.get(node.voipAssetId) : undefined;
          const voipTitle = voipAsset
            ? `تلفن ${[voipAsset.brand, voipAsset.model].filter(Boolean).join(' ') || 'VoIP'}`
            : node.voipDeviceTitle || 'تلفن VoIP';
          const voipIpRaw = (node.voipIpAddress || voipAsset?.ipAddress || 'DHCP').trim();
          const voipIsDhcp = isDhcpIp(voipIpRaw);
          const primaryTypeLabel = primaryAsset
            ? primaryAsset.category === 'کامپیوتر' && primaryAsset.computerType
              ? primaryAsset.computerType
              : primaryAsset.category
            : '';
          const primaryTitle = node.connectedDeviceTitle || (primaryAsset ? buildAssetDisplayTitle(primaryAsset) : '');
          const hasDevice = Boolean(primaryTitle || node.status !== 'idle');

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setInspectingNode(node)}
              title={
                [
                  primaryTitle,
                  node.locationOrUser,
                  dhcp ? formatIpDisplay(ip) : hasBothIps ? formatDualIpPair(ip, ip2) : ip || ip2,
                  node.hostName,
                  hasPassThroughVoip ? `${voipTitle} (${formatIpDisplay(voipIpRaw)})` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || node.rackLocation
              }
              className={`flex flex-col justify-between rounded-xl border p-3.5 text-right transition-colors hover:border-[var(--tamin-primary)] ${portVisualStyle(
                node.status,
                hasConflict
              )}`}
            >
              {/* Header: Port Code & Status */}
              <div className="w-full">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-code text-sm font-bold">{node.nodeCode}</span>
                  <span
                    className={`shrink-0 text-[11px] font-semibold ${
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

                {/* Person & Unit */}
                {node.locationOrUser && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <User className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate font-medium">{node.locationOrUser}</span>
                  </div>
                )}

                {/* Connected Devices List (No click needed) */}
                {!hasDevice ? (
                  <div className="mt-2.5 text-xs text-slate-400 dark:text-slate-500">بدون اتصال</div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {/* Device 1: Primary */}
                    <div className="rounded-lg bg-white/75 px-2.5 py-2 dark:bg-slate-900/55">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AssetIcon
                          category={primaryAsset?.category}
                          computerType={primaryAsset?.computerType}
                          className="h-3.5 w-3.5"
                        />
                        <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {primaryTitle || '—'}
                        </span>
                      </div>
                      {primaryTypeLabel && !primaryTitle.includes(primaryTypeLabel) && (
                        <div className="mt-0.5 pr-5 text-[10px] text-slate-500 dark:text-slate-400">
                          {primaryTypeLabel}
                        </div>
                      )}
                      {(dhcp || ip || ip2) && (
                        <div className="mt-1 pr-5 font-code text-[11px] leading-tight" dir="ltr">
                          {dhcp ? (
                            <div className="truncate font-semibold text-teal-700 dark:text-teal-400">
                              {formatIpDisplay(ip)}
                            </div>
                          ) : hasBothIps ? (
                            <div className="space-y-0.5">
                              <div className="truncate font-semibold text-slate-700 dark:text-slate-200">{ip}</div>
                              <div className="truncate font-semibold text-[var(--tamin-primary)]">{ip2}</div>
                            </div>
                          ) : (
                            <div className="truncate font-semibold text-slate-700 dark:text-slate-200">
                              {ip || ip2}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Device 2: Pass-Through VoIP Phone */}
                    {hasPassThroughVoip && (
                      <div className="rounded-lg border border-teal-200/70 bg-teal-50/70 px-2.5 py-1.5 dark:border-teal-900/60 dark:bg-teal-950/35">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                          <span className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                            {voipTitle}
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 pr-5 truncate font-code text-[11px] font-semibold ${
                            voipIsDhcp
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                          dir="ltr"
                        >
                          {formatIpDisplay(voipIpRaw)}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Subtle Rack Footer only for idle/empty ports */}
              {!hasDevice && (
                <div className="mt-2 border-t border-slate-200/60 pt-1.5 dark:border-slate-800/70">
                  <div className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                    {node.rackLocation}
                  </div>
                </div>
              )}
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
            <div className="mt-2.5 grid grid-cols-1 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900/40 sm:grid-cols-2">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span>
                  <strong className="font-semibold text-slate-800 dark:text-slate-100">فعال:</strong> تجهیز متصل و در حال کار
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                <span>
                  <strong className="font-semibold text-slate-800 dark:text-slate-100">رزرو:</strong> کنار گذاشته‌شده برای استفاده آتی
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 shrink-0 rounded-full bg-slate-400" />
                <span>
                  <strong className="font-semibold text-slate-800 dark:text-slate-100">آزاد:</strong> بدون تخصیص و آماده اتصال
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                <span>
                  <strong className="font-semibold text-slate-800 dark:text-slate-100">معیوب:</strong> پورت خراب یا قطع‌شده
                </span>
              </div>
            </div>
          </div>

          {editingNode &&
            (editingNode.connectedAssetId || editingNode.voipAssetId) &&
            (nodeForm.status === 'idle' || nodeForm.status === 'faulty') && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1">
                  <div className="font-bold">
                    قطع خودکار اتصال شبکه تجهیزات متصل به این نود
                  </div>
                  <p className="leading-5">
                    با ذخیره وضعیت «{statusText(nodeForm.status)}»، اتصال شبکه (نود، آدرس IP و تیک متصل به شبکه) برای{' '}
                    <span className="font-semibold">
                      {[editingNode.connectedDeviceTitle, editingNode.voipDeviceTitle].filter(Boolean).join(' و ') ||
                        'تجهیز متصل'}
                    </span>{' '}
                    به‌صورت دوطرفه پاک خواهد شد.
                  </p>
                </div>
              </div>
            )}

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

          {editingNode &&
            (editingNode.hostName ||
              editingNode.ipAddress ||
              editingNode.secondaryIpAddress ||
              (editingNode.voipAssetId && editingNode.voipAssetId !== editingNode.connectedAssetId)) && (
              <div className="surface-subtle space-y-2 rounded-xl px-3.5 py-2.5 text-xs">
                {editingNode.hostName && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">نام سیستم (Hostname)</span>
                    <div className="flex items-center gap-1.5" dir="ltr">
                      <span className="font-code font-bold">{editingNode.hostName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(editingNode.hostName || '');
                          onToast(`نام سیستم ${editingNode.hostName} کپی شد.`);
                        }}
                        title="کپی نام سیستم"
                        className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-[var(--tamin-primary)] dark:hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
                {editingNode.secondaryIpAddress ? (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">آدرس IP شعبه اصلی</span>
                      <span className="font-code font-bold" dir="ltr">{formatIpDisplay(editingNode.ipAddress) || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">آدرس IP شعبه ادغامی</span>
                      <span className="font-code font-bold text-[var(--tamin-primary)]" dir="ltr">
                        {editingNode.secondaryIpAddress}
                      </span>
                    </div>
                  </>
                ) : editingNode.ipAddress ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">آدرس IP تجهیز اصلی</span>
                    <div className="flex items-center gap-1.5" dir="ltr">
                      <span className="font-code font-bold">{formatIpDisplay(editingNode.ipAddress)}</span>
                      {extractDhcpOptionalIp(editingNode.ipAddress) && (
                        <button
                          type="button"
                          onClick={() => {
                            const raw = extractDhcpOptionalIp(editingNode.ipAddress);
                            navigator.clipboard?.writeText(raw);
                            onToast(`آدرس ${raw} کپی شد.`);
                          }}
                          title="کپی IP"
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-[var(--tamin-primary)] dark:hover:bg-slate-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
                {editingNode.voipAssetId && editingNode.voipAssetId !== editingNode.connectedAssetId && (
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                    <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium">
                      <Phone className="h-3.5 w-3.5" />
                      IP تلفن VoIP عبوری{editingNode.voipExtension ? ` (داخلی ${toPersianDigits(editingNode.voipExtension)})` : ''}
                    </span>
                    <div className="flex items-center gap-1.5" dir="ltr">
                      <span className="font-code font-bold text-teal-700 dark:text-teal-400">
                        {formatIpDisplay(editingNode.voipIpAddress || 'DHCP')}
                      </span>
                      {extractDhcpOptionalIp(editingNode.voipIpAddress) && (
                        <button
                          type="button"
                          onClick={() => {
                            const raw = extractDhcpOptionalIp(editingNode.voipIpAddress);
                            navigator.clipboard?.writeText(raw);
                            onToast(`آدرس تلفن ${raw} کپی شد.`);
                          }}
                          title="کپی IP تلفن"
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-[var(--tamin-primary)] dark:hover:bg-slate-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

          {nodeForm.status !== 'idle' && nodeForm.status !== 'faulty' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium">اتصال به تجهیز ثبت‌شده (اصلی)</label>
                <select
                  value={nodeForm.connectedAssetId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const found = assets.find((a) => a.id === id);
                    setNodeForm((prev) => {
                      if (!found) {
                        return { ...prev, connectedAssetId: id };
                      }
                      const foundIp1 = (found.ipAddress || '').trim();
                      const foundDhcp =
                        isDhcpIp(foundIp1) ||
                        (!foundIp1 &&
                          !(found.secondaryIpAddress || '').trim() &&
                          defaultIpModeForAsset(found.category, Boolean(secondarySubnetPrefix), found.computerType) === 'DHCP');
                      const canDual = !foundDhcp && supportsDualIp(found.category, found.computerType);
                      const baseIp1 = extractDhcpOptionalIp(foundIp1);
                      const foundIp2 = canDual ? (found.secondaryIpAddress || '').trim() : '';
                      const custom1 = Boolean(baseIp1) && !baseIp1.startsWith(subnetPrefix);
                      const custom2 =
                        Boolean(foundIp2) && (!secondarySubnetPrefix || !foundIp2.startsWith(secondarySubnetPrefix));
                      return {
                        ...prev,
                        connectedAssetId: id,
                        connectedDeviceTitle: buildAssetDisplayTitle(found),
                        voipAssetId: supportsVoipPassThrough(found.category) ? prev.voipAssetId : null,
                        hostName: supportsHostName(found.category, found.computerType) ? (found.hostName || '') : '',
                        ipMode: foundDhcp ? 'DHCP' : 'STATIC',
                        fullIpMode: custom1,
                        fullIpAddress: baseIp1,
                        lastOctet: baseIp1 ? extractLastOctet(baseIp1, subnetPrefix) : '',
                        fullSecondaryIpMode: canDual ? custom2 : false,
                        fullSecondaryIpAddress: foundIp2,
                        secondaryLastOctet: canDual
                          ? foundIp2
                            ? extractLastOctet(foundIp2, secondarySubnetPrefix)
                            : ''
                          : '',
                        locationOrUser: [found.currentEmployeeName, found.currentLocationName]
                          .filter(Boolean)
                          .join(' | '),
                      };
                    });
                  }}
                  className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                >
                  <option value="">— انتخاب تجهیز —</option>
                  {assets.map((a) => {
                    const hasCustodian = Boolean(a.currentEmployeeId || (a.currentEmployeeName || '').trim());
                    const isAlreadyBound = nodeForm.connectedAssetId === a.id;
                    return (
                      <option key={a.id} value={a.id} disabled={!hasCustodian && !isAlreadyBound}>
                        {a.assetCode} | {buildAssetDisplayTitle(a)}
                        {a.currentEmployeeName ? ` — ${a.currentEmployeeName}` : ' — (فاقد تحویل‌گیرنده)'}
                      </option>
                    );
                  })}
                </select>
              </div>

              {canAttachPassThroughVoip && voipAssets.length > 0 && (
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                    <Phone className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                    تلفن VoIP عبوری روی همین نود (Pass-Through — اختیاری)
                  </label>
                  <select
                    value={nodeForm.voipAssetId ?? ''}
                    onChange={(e) =>
                      setNodeForm({
                        ...nodeForm,
                        voipAssetId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="input-field font-persian h-[38px] w-full rounded-lg px-3 text-sm"
                  >
                    <option value="">— بدون تلفن VoIP عبوری (اتصال مستقیم) —</option>
                    {voipAssets.map((v) => {
                      const hasCustodian = Boolean(v.currentEmployeeId || (v.currentEmployeeName || '').trim());
                      const isAlreadyBound = nodeForm.voipAssetId === v.id;
                      const empExt = v.currentEmployeeId
                        ? employees.find((emp) => emp.id === v.currentEmployeeId)?.extensionNumber?.trim()
                        : '';
                      const ext = empExt || v.voipExtension;
                      return (
                        <option key={v.id} value={v.id} disabled={!hasCustodian && !isAlreadyBound}>
                          {v.assetCode} | {buildAssetDisplayTitle(v)}
                          {ext ? ` (داخلی ${ext})` : ''}
                          {v.currentEmployeeName ? ` — ${v.currentEmployeeName}` : ' — (فاقد تحویل‌گیرنده)'}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium">عنوان تجهیز متصل</label>
                <input
                  type="text"
                  value={nodeForm.connectedDeviceTitle}
                  onChange={(e) => setNodeForm({ ...nodeForm, connectedDeviceTitle: e.target.value })}
                  className="input-field h-[38px] w-full rounded-lg px-3 text-sm"
                />
              </div>

              {(() => {
                const canNodeHost =
                  !selectedLinkedAsset ||
                  supportsHostName(selectedLinkedAsset.category, selectedLinkedAsset.computerType);
                return (
                  <div className={`grid grid-cols-1 items-end gap-3.5 ${canNodeHost ? 'sm:grid-cols-2' : ''}`}>
                    <div>
                      <div className="mb-1.5 flex h-5 items-center justify-between gap-2">
                        <label className="text-xs font-medium">نحوه دریافت IP</label>
                      </div>
                      <div className="grid h-[38px] grid-cols-2 rounded-lg border border-slate-200 bg-slate-50/80 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() => setNodeForm((prev) => ({ ...prev, ipMode: 'DHCP' }))}
                          className={`rounded-md text-xs font-semibold transition-colors ${
                            nodeForm.ipMode === 'DHCP'
                              ? 'bg-teal-600 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                        >
                          خودکار (DHCP)
                        </button>
                        <button
                          type="button"
                          onClick={() => setNodeForm((prev) => ({ ...prev, ipMode: 'STATIC' }))}
                          className={`rounded-md text-xs font-semibold transition-colors ${
                            nodeForm.ipMode === 'STATIC'
                              ? 'bg-[var(--tamin-primary)] text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                        >
                          دستی (Static)
                        </button>
                      </div>
                    </div>

                    {canNodeHost && (
                      <div>
                        <div className="mb-1.5 flex h-5 items-center justify-between gap-2">
                          <label className="block text-xs font-medium">نام سیستم (Hostname)</label>
                          {nodeForm.hostName && (
                            <button
                              type="button"
                              onClick={() => {
                                const clean = normalizeHostName(nodeForm.hostName);
                                navigator.clipboard?.writeText(clean);
                                onToast(`نام سیستم ${clean} کپی شد.`);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                            >
                              <Copy className="h-3 w-3" />
                              کپی
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          dir="ltr"
                          value={nodeForm.hostName}
                          onChange={(e) =>
                            setNodeForm({ ...nodeForm, hostName: toEnglishDigits(e.target.value).toUpperCase() })
                          }
                          placeholder="WS-کدملی"
                          className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-semibold"
                        />
                      </div>
                    )}
                  </div>
                );
              })()}

              {nodeForm.ipMode === 'DHCP' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium">آخرین IP فعلی / رزرو DHCP (اختیاری)</label>
                    <button
                      type="button"
                      onClick={() =>
                        setNodeForm((prev) => {
                          const next = !prev.fullIpMode;
                          return {
                            ...prev,
                            fullIpMode: next,
                            fullIpAddress:
                              next && !prev.fullIpAddress && prev.lastOctet
                                ? composeIpAddress(subnetPrefix, prev.lastOctet)
                                : prev.fullIpAddress,
                          };
                        })
                      }
                      className="text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                    >
                      {nodeForm.fullIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                    </button>
                  </div>
                  {nodeForm.fullIpMode ? (
                    <input
                      type="text"
                      dir="ltr"
                      value={nodeForm.fullIpAddress}
                      onChange={(e) => setNodeForm({ ...nodeForm, fullIpAddress: toEnglishDigits(e.target.value) })}
                      placeholder="172.31.11.45"
                      className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
                    />
                  ) : (
                    <div className="flex h-[38px] items-stretch" dir="ltr">
                      <span className="font-code flex items-center rounded-l-lg border border-r-0 border-teal-300 bg-teal-50 px-2.5 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
                        {subnetPrefix}
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={3}
                        value={nodeForm.lastOctet}
                        onChange={(e) => setNodeForm({ ...nodeForm, lastOctet: normalizeLastOctet(e.target.value) })}
                        placeholder="اختیاری"
                        className="input-field font-code min-w-0 flex-1 rounded-r-lg px-2.5 text-center text-sm font-bold"
                      />
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    اختیاری — در صورت تمایل برای دسترسی از راه دور، آخرین IP فعلی یا رزروشده را ثبت کنید.
                  </p>
                </div>
              ) : (
                <div className={`grid grid-cols-1 gap-3.5 ${showNodeSecondaryIp ? 'sm:grid-cols-2' : ''}`}>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="block text-xs font-medium">
                        {showNodeSecondaryIp ? 'آدرس IP شعبه اصلی' : 'آدرس IP'}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setNodeForm((prev) => {
                            const next = !prev.fullIpMode;
                            return {
                              ...prev,
                              fullIpMode: next,
                              fullIpAddress:
                                next && !prev.fullIpAddress && prev.lastOctet
                                  ? composeIpAddress(subnetPrefix, prev.lastOctet)
                                  : prev.fullIpAddress,
                            };
                          })
                        }
                        className="text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                      >
                        {nodeForm.fullIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                      </button>
                    </div>
                    {nodeForm.fullIpMode ? (
                      <input
                        type="text"
                        dir="ltr"
                        value={nodeForm.fullIpAddress}
                        onChange={(e) => setNodeForm({ ...nodeForm, fullIpAddress: toEnglishDigits(e.target.value) })}
                        placeholder="172.31.11.45"
                        className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
                      />
                    ) : (
                      <div className="flex h-[38px] items-stretch" dir="ltr">
                        <span className="font-code flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {subnetPrefix}
                        </span>
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={3}
                          value={nodeForm.lastOctet}
                          onChange={(e) => setNodeForm({ ...nodeForm, lastOctet: normalizeLastOctet(e.target.value) })}
                          placeholder="1..254"
                          className="input-field font-code min-w-0 flex-1 rounded-r-lg px-2.5 text-center text-sm font-bold"
                        />
                      </div>
                    )}
                  </div>

                  {showNodeSecondaryIp && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label className="block text-xs font-medium">آدرس IP شعبه ادغامی</label>
                        {secondarySubnetPrefix && (
                          <button
                            type="button"
                            onClick={() =>
                              setNodeForm((prev) => {
                                const next = !prev.fullSecondaryIpMode;
                                return {
                                  ...prev,
                                  fullSecondaryIpMode: next,
                                  fullSecondaryIpAddress:
                                    next && !prev.fullSecondaryIpAddress && prev.secondaryLastOctet
                                      ? composeIpAddress(secondarySubnetPrefix, prev.secondaryLastOctet)
                                      : prev.fullSecondaryIpAddress,
                                };
                              })
                            }
                            className="text-[11px] font-semibold text-[var(--tamin-primary)] hover:underline"
                          >
                            {nodeForm.fullSecondaryIpMode ? 'پیشوند خودکار' : 'تغییر کل IP'}
                          </button>
                        )}
                      </div>
                      {nodeForm.fullSecondaryIpMode || !secondarySubnetPrefix ? (
                        <input
                          type="text"
                          dir="ltr"
                          value={nodeForm.fullSecondaryIpAddress}
                          onChange={(e) =>
                            setNodeForm({ ...nodeForm, fullSecondaryIpAddress: toEnglishDigits(e.target.value) })
                          }
                          placeholder="172.31.14.88"
                          className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
                        />
                      ) : (
                        <div className="flex h-[38px] items-stretch" dir="ltr">
                          <span className="font-code flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {secondarySubnetPrefix}
                          </span>
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={3}
                            value={nodeForm.secondaryLastOctet}
                            onChange={(e) =>
                              setNodeForm({ ...nodeForm, secondaryLastOctet: normalizeLastOctet(e.target.value) })
                            }
                            placeholder="1..254"
                            className="input-field font-code min-w-0 flex-1 rounded-r-lg px-2.5 text-center text-sm font-bold"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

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

      {/* Rename Patch Panel Modal */}
      <DesktopModal
        open={Boolean(renamePanelTarget)}
        title={`تغییر نام پچ‌پنل ${renamePanelTarget || ''}`}
        subtitle="کد پورت‌ها و نود تجهیزات متصل به‌صورت خودکار به‌روزرسانی می‌شود"
        onClose={() => setRenamePanelTarget(null)}
        maxWidthClass="max-w-md"
        onSubmit={handleRenamePanel}
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenamePanelTarget(null)}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving || !renamePanelValue.trim()}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold"
            >
              {saving ? 'در حال ذخیره...' : 'ثبت نام جدید'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              حرف یا کد جدید پچ‌پنل <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              maxLength={6}
              value={renamePanelValue}
              onChange={(e) => setRenamePanelValue(e.target.value.toUpperCase())}
              placeholder="G"
              className="input-field font-code h-[38px] w-full rounded-lg px-3 text-left text-sm font-bold"
              required
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            مثلاً اگر پنل <span className="font-code font-semibold">{renamePanelTarget}</span> را به{' '}
            <span className="font-code font-semibold">{renamePanelValue.trim().toUpperCase() || 'H'}</span> تغییر دهید،
            نود <span className="font-code">{renamePanelTarget}01</span> به{' '}
            <span className="font-code">{renamePanelValue.trim().toUpperCase() || 'H'}01</span> تبدیل می‌شود.
          </p>
        </div>
      </DesktopModal>

      {/* Read-Only Port Inspector Modal (Data + Pass-Through Voice) */}
      <DesktopModal
        open={Boolean(inspectingNode)}
        title={
          inspectingNode ? (
            <>
              جزئیات پورت <span className="font-code text-[var(--tamin-primary)]">{inspectingNode.nodeCode}</span>
            </>
          ) : (
            'جزئیات پورت'
          )
        }
        subtitle={
          inspectingNode
            ? `پچ‌پنل ${inspectingNode.patchPanel} · پورت ${toPersianDigits(inspectingNode.portNumber)} · ${inspectingNode.rackLocation || 'رک شعبه اصلی'}`
            : undefined
        }
        onClose={() => setInspectingNode(null)}
        maxWidthClass="max-w-lg"
        footer={
          inspectingNode && (
            <>
              <button
                type="button"
                onClick={() => setInspectingNode(null)}
                className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
              >
                بستن
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = inspectingNode;
                  setInspectingNode(null);
                  openNodeEditor(target);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Pencil className="h-3.5 w-3.5" />
                ویرایش تنظیمات پورت
              </button>
            </>
          )
        }
      >
        {inspectingNode && (() => {
          const primaryAsset = inspectingNode.connectedAssetId
            ? assets.find((a) => a.id === inspectingNode.connectedAssetId)
            : undefined;
          const voipAsset =
            inspectingNode.voipAssetId && inspectingNode.voipAssetId !== inspectingNode.connectedAssetId
              ? assets.find((a) => a.id === inspectingNode.voipAssetId)
              : undefined;
          const isStandaloneVoip =
            Boolean(inspectingNode.voipAssetId) && inspectingNode.voipAssetId === inspectingNode.connectedAssetId;
          const primaryIpRaw = extractDhcpOptionalIp(inspectingNode.ipAddress);
          const voipIpFull = inspectingNode.voipIpAddress || voipAsset?.ipAddress || 'DHCP';
          const voipIpRaw = extractDhcpOptionalIp(voipIpFull);

          return (
            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="surface-subtle rounded-xl px-3 py-2">
                  <div className="text-[11px] text-slate-500">وضعیت پورت</div>
                  <div className="mt-0.5 text-sm font-bold">{statusText(inspectingNode.status)}</div>
                </div>
                <div className="surface-subtle rounded-xl px-3 py-2">
                  <div className="text-[11px] text-slate-500">کاربر / واحد</div>
                  <div className="mt-0.5 truncate text-sm font-semibold">
                    {inspectingNode.locationOrUser || '—'}
                  </div>
                </div>
              </div>

              {inspectingNode.status === 'idle' && !inspectingNode.connectedDeviceTitle ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-slate-500 dark:border-slate-800">
                  این پورت آزاد است و هیچ تجهیزی به آن متصل نیست.
                </div>
              ) : (
                <>
                  {/* Primary Device Card */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[var(--tamin-primary)]">
                        {isStandaloneVoip ? (
                          <Phone className="h-3.5 w-3.5" />
                        ) : (
                          <AssetIcon
                            category={primaryAsset?.category}
                            computerType={primaryAsset?.computerType}
                            className="h-3.5 w-3.5"
                            colored={false}
                          />
                        )}
                        {isStandaloneVoip
                          ? 'تلفن VoIP (اتصال مستقیم)'
                          : voipAsset
                          ? 'بخش دیتا — تجهیز اصلی (عبوری از تلفن VoIP)'
                          : 'تجهیز متصل به پورت'}
                      </span>
                      {primaryAsset && (
                        <span className="font-code rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {primaryAsset.assetCode}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {inspectingNode.connectedDeviceTitle || '—'}
                    </div>
                    <div className="space-y-1.5 pt-1">
                      {inspectingNode.hostName && (
                        <div className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 dark:bg-slate-900">
                          <span className="text-slate-500">نام سیستم (Hostname)</span>
                          <div className="flex items-center gap-1.5" dir="ltr">
                            <span className="font-code font-bold">{inspectingNode.hostName}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(inspectingNode.hostName || '');
                                onToast(`نام سیستم ${inspectingNode.hostName} کپی شد.`);
                              }}
                              className="rounded p-0.5 text-slate-400 hover:text-[var(--tamin-primary)]"
                              title="کپی"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                      {inspectingNode.ipAddress && (
                        <div className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 dark:bg-slate-900">
                          <span className="text-slate-500">
                            {inspectingNode.secondaryIpAddress ? 'آدرس IP شعبه اصلی' : 'آدرس IP'}
                          </span>
                          <div className="flex items-center gap-1.5" dir="ltr">
                            <span
                              className={`font-code font-bold ${
                                isDhcpIp(inspectingNode.ipAddress) ? 'text-teal-700 dark:text-teal-400' : ''
                              }`}
                            >
                              {formatIpDisplay(inspectingNode.ipAddress)}
                            </span>
                            {primaryIpRaw && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(primaryIpRaw);
                                  onToast(`آدرس ${primaryIpRaw} کپی شد.`);
                                }}
                                className="rounded p-0.5 text-slate-400 hover:text-[var(--tamin-primary)]"
                                title="کپی IP"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {inspectingNode.secondaryIpAddress && !isDhcpIp(inspectingNode.ipAddress) && (
                        <div className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 dark:bg-slate-900">
                          <span className="text-slate-500">آدرس IP شعبه ادغامی</span>
                          <div className="flex items-center gap-1.5" dir="ltr">
                            <span className="font-code font-bold text-[var(--tamin-primary)]">
                              {inspectingNode.secondaryIpAddress}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(inspectingNode.secondaryIpAddress);
                                onToast(`آدرس ${inspectingNode.secondaryIpAddress} کپی شد.`);
                              }}
                              className="rounded p-0.5 text-slate-400 hover:text-[var(--tamin-primary)]"
                              title="کپی IP"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pass-Through VoIP Phone Card (shown ONLY when shared) */}
                  {inspectingNode.voipAssetId && inspectingNode.voipAssetId !== inspectingNode.connectedAssetId && (
                    <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-3.5 dark:border-teal-900/60 dark:bg-teal-950/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-teal-800 dark:text-teal-300">
                          <Phone className="h-3.5 w-3.5" />
                          بخش صوت — تلفن VoIP عبوری (Pass-Through)
                        </span>
                        {voipAsset && (
                          <span className="font-code rounded bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-slate-900 dark:text-teal-300">
                            {voipAsset.assetCode}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {inspectingNode.voipDeviceTitle || (voipAsset ? buildAssetDisplayTitle(voipAsset) : 'تلفن VoIP')}
                        {inspectingNode.voipExtension ? ` · داخلی ${toPersianDigits(inspectingNode.voipExtension)}` : ''}
                      </div>
                      <div className="flex items-center justify-between rounded-lg bg-white/90 px-3 py-1.5 dark:bg-slate-900">
                        <span className="text-slate-500">آدرس IP تلفن</span>
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <span className="font-code font-bold text-teal-700 dark:text-teal-400">
                            {formatIpDisplay(voipIpFull)}
                          </span>
                          {voipIpRaw && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(voipIpRaw);
                                onToast(`آدرس تلفن ${voipIpRaw} کپی شد.`);
                              }}
                              className="rounded p-0.5 text-slate-400 hover:text-[var(--tamin-primary)]"
                              title="کپی IP تلفن"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}
      </DesktopModal>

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
