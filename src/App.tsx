import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  FileSpreadsheet,
  HardDrive,
  LayoutDashboard,
  ListChecks,
  Network,
  Package,
  Settings,
  Usb,
  Users,
  Wrench,
} from 'lucide-react';
import { api } from './api/client';
import { InitialSetupView } from './components/InitialSetupView';
import { ThemeProvider } from './context/ThemeContext';
import type {
  Asset,
  Branch,
  ConfigOption,
  Consumable,
  ConsumableIssue,
  DashboardSummary,
  Employee,
  LocationItem,
  MaintenanceLog,
  MaintenanceTicket,
  NetworkNode,
} from './types/taminnet';
import { formatBranchRanges } from './utils/format';
import { formatJalaliLong, toPersianDigits } from './utils/jalali';
import { AssetsView } from './views/AssetsView';
import { BranchesView } from './views/BranchesView';
import { ConsumablesView } from './views/ConsumablesView';
import { DashboardView } from './views/DashboardView';
import { MaintenanceView } from './views/MaintenanceView';
import { NetworkView } from './views/NetworkView';
import { PeopleUnitsView } from './views/PeopleUnitsView';
import { PresetsView } from './views/PresetsView';
import { SettingsView } from './views/SettingsView';
import { SyncView } from './views/SyncView';

const ACTIVE_BRANCH_STORAGE = 'taminnet_active_branch_id';

type NavKey =
  | 'dashboard'
  | 'assets'
  | 'network'
  | 'maintenance'
  | 'consumables'
  | 'people'
  | 'sync'
  | 'branches'
  | 'presets'
  | 'settings';

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section?: 'ops' | 'admin';
}> = [
  { key: 'dashboard', label: 'پیشخوان شعبه', icon: LayoutDashboard, section: 'ops' },
  { key: 'assets', label: 'اموال و تجهیزات', icon: HardDrive, section: 'ops' },
  { key: 'consumables', label: 'انبارداری قطعات مصرفی', icon: Package, section: 'ops' },
  { key: 'network', label: 'پچ‌پنل و شبکه', icon: Network, section: 'ops' },
  { key: 'maintenance', label: 'تعمیرات و سرویس', icon: Wrench, section: 'ops' },
  { key: 'people', label: 'پرسنل، واحدها و سمت‌ها', icon: Users, section: 'ops' },
  { key: 'sync', label: 'همگام‌سازی USB', icon: Usb, section: 'ops' },
  { key: 'branches', label: 'مدیریت شعبات', icon: Building2, section: 'admin' },
  { key: 'presets', label: 'تعاریف و انتخاب‌های سریع', icon: ListChecks, section: 'admin' },
  { key: 'settings', label: 'تنظیمات اپلیکیشن', icon: Settings, section: 'admin' },
];

function TaminNetShell() {
  const [initializing, setInitializing] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<number | null>(() => {
    const saved = localStorage.getItem(ACTIVE_BRANCH_STORAGE);
    return saved ? Number(saved) : null;
  });
  const [activeTab, setActiveTab] = useState<NavKey>('dashboard');

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [nodes, setNodes] = useState<NetworkNode[]>([]);
  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [consumables, setConsumables] = useState<Consumable[]>([]);
  const [consumableIssues, setConsumableIssues] = useState<ConsumableIssue[]>([]);
  const [configOptions, setConfigOptions] = useState<ConfigOption[]>([]);
  const [loadingBranchData, setLoadingBranchData] = useState(false);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadBranchesAndOptions = useCallback(async () => {
    const [bList, opts] = await Promise.all([api.getBranches(), api.getConfigOptions()]);
    setBranches(bList);
    setConfigOptions(opts);
    if (bList.length === 0) {
      setActiveBranchId(null);
      localStorage.removeItem(ACTIVE_BRANCH_STORAGE);
    } else {
      setActiveBranchId((prev) => {
        const exists = prev && bList.some((b) => b.id === prev);
        const chosen = exists ? prev : bList[0].id;
        localStorage.setItem(ACTIVE_BRANCH_STORAGE, String(chosen));
        return chosen;
      });
    }
    return bList;
  }, []);

  const loadBranchData = useCallback(async (branchId: number) => {
    setLoadingBranchData(true);
    try {
      const [sum, aList, eList, lList, nList, tList, mlList, cList, ciList, opts] = await Promise.all([
        api.getDashboard(branchId),
        api.getAssets(branchId),
        api.getEmployees(branchId),
        api.getLocations(branchId),
        api.getNetworkNodes(branchId),
        api.getTickets(branchId),
        api.getMaintenanceLogs(branchId),
        api.getConsumables(branchId),
        api.getConsumableIssues(branchId),
        api.getConfigOptions(),
      ]);
      setSummary(sum);
      setAssets(aList);
      setEmployees(eList);
      setLocations(lList);
      setNodes(nList);
      setTickets(tList);
      setLogs(mlList);
      setConsumables(cList);
      setConsumableIssues(ciList);
      setConfigOptions(opts);
    } finally {
      setLoadingBranchData(false);
    }
  }, []);

  useEffect(() => {
    loadBranchesAndOptions()
      .catch(() => showToast('خطا در اتصال به دیتابیس محلی', 'error'))
      .finally(() => setInitializing(false));
  }, [loadBranchesAndOptions, showToast]);

  useEffect(() => {
    if (activeBranchId) {
      loadBranchData(activeBranchId).catch(() => showToast('خطا در بارگذاری اطلاعات شعبه', 'error'));
    }
  }, [activeBranchId, loadBranchData, showToast]);

  const handleSwitchBranch = (id: number) => {
    setActiveBranchId(id);
    localStorage.setItem(ACTIVE_BRANCH_STORAGE, String(id));
  };

  const refreshActiveBranch = async () => {
    const bList = await loadBranchesAndOptions();
    const targetId = activeBranchId && bList.some((b) => b.id === activeBranchId) ? activeBranchId : bList[0]?.id;
    if (targetId) {
      await loadBranchData(targetId);
    }
  };

  const activeBranch = branches.find((b) => b.id === activeBranchId) || null;

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        در حال بارگذاری سامانه تأمین نت...
      </div>
    );
  }

  // Zero Fake Data: Show clean Initial Setup when no branch exists yet
  if (branches.length === 0 || !activeBranch) {
    return (
      <>
        <InitialSetupView
          onBranchCreated={(created) => {
            setBranches([created]);
            handleSwitchBranch(created.id);
            showToast(`شعبه ${created.branchName} با ۱۶ واحد استاندارد و ۶ پچ‌پنل A تا F ایجاد شد.`);
          }}
          onSyncImported={async () => {
            await loadBranchesAndOptions();
            showToast('بسته همگام‌سازی USB با موفقیت بازیابی شد.');
          }}
        />
        {toast && (
          <div
            className={`fixed bottom-5 left-5 z-50 rounded-lg px-4 py-3 text-xs font-semibold text-white shadow-lg ${
              toast.type === 'error' ? 'bg-red-600' : 'bg-emerald-700'
            }`}
          >
            {toast.message}
          </div>
        )}
      </>
    );
  }

  const handleDownloadBranchExcel = async () => {
    try {
      await api.downloadBranchReport(activeBranch.id, activeBranch.branchCode);
      showToast('گزارش جامع اکسل شعبه دانلود شد.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل', 'error');
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar Navigation (256px) */}
      <aside className="surface-panel sticky top-0 flex h-screen w-[256px] shrink-0 flex-col rounded-none border-y-0 border-r-0">
        {/* Brand */}
        <div className="border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <img
              src="/icon.png"
              alt="تأمین نت"
              className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm"
            />
            <div className="min-w-0">
              <div className="truncate text-base font-bold tracking-tight">تأمین نت</div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                فناوری اطلاعات شعبه
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3.5">
          <div className="mb-1.5 px-3 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            عملیات شعبه
          </div>
          <div className="space-y-0.5">
            {NAV_ITEMS.filter((i) => i.section === 'ops').map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--tamin-primary)] font-semibold text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="my-3.5 border-t border-slate-200/80 dark:border-slate-800" />

          <div className="mb-1.5 px-3 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            مدیریت و تنظیمات
          </div>
          <div className="space-y-0.5">
            {NAV_ITEMS.filter((i) => i.section === 'admin').map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--tamin-primary)] font-semibold text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Quiet Jalali Date & Version Footer */}
        <div className="dialog-chrome flex items-center justify-between border-t border-slate-200/80 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>{formatJalaliLong(Date.now())}</span>
          <span className="font-code text-[11px]">v1.3</span>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Unified Top Application Bar */}
        <header className="surface-panel sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 rounded-none border-x-0 border-t-0 px-6 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 truncate text-sm">
              <span className="font-bold text-slate-900 dark:text-white">{activeBranch.branchName}</span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span className="font-medium text-slate-600 dark:text-slate-300">
                {NAV_ITEMS.find((n) => n.key === activeTab)?.label}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {[
                `کد شعبه ${toPersianDigits(activeBranch.branchCode)}`,
                activeBranch.itOfficerName ? `مسئول IT: ${activeBranch.itOfficerName}` : '',
                formatBranchRanges(activeBranch.subnetPrefix, activeBranch.secondarySubnetPrefix),
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="header-branch-switcher"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                شعبه فعال
              </label>
              <select
                id="header-branch-switcher"
                value={activeBranch.id}
                onChange={(e) => handleSwitchBranch(Number(e.target.value))}
                className="input-field h-9 rounded-lg px-3 text-xs font-semibold"
              >
                {branches.map((b) => {
                  const ranges = b.secondarySubnetPrefix
                    ? formatBranchRanges(b.subnetPrefix, b.secondarySubnetPrefix)
                    : '';
                  return (
                    <option key={b.id} value={b.id}>
                      {b.branchName} · {toPersianDigits(b.branchCode)}
                      {ranges ? ` (${ranges})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <button
              type="button"
              onClick={handleDownloadBranchExcel}
              className="btn-secondary inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              خروجی اکسل شعبه
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-6">
          {activeTab === 'dashboard' && (
            <DashboardView
              branch={activeBranch}
              summary={summary}
              loading={loadingBranchData}
              onNavigate={(t) => setActiveTab(t as NavKey)}
              onDownloadReport={handleDownloadBranchExcel}
            />
          )}

          {activeTab === 'assets' && (
            <AssetsView
              branch={activeBranch}
              assets={assets}
              employees={employees}
              locations={locations}
              nodes={nodes}
              tickets={tickets}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'network' && (
            <NetworkView
              branch={activeBranch}
              nodes={nodes}
              assets={assets}
              employees={employees}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceView
              branch={activeBranch}
              assets={assets}
              tickets={tickets}
              logs={logs}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'consumables' && (
            <ConsumablesView
              branch={activeBranch}
              consumables={consumables}
              consumableIssues={consumableIssues}
              employees={employees}
              locations={locations}
              assets={assets}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'people' && (
            <PeopleUnitsView
              branch={activeBranch}
              employees={employees}
              locations={locations}
              assets={assets}
              consumables={consumables}
              consumableIssues={consumableIssues}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'sync' && (
            <SyncView
              branch={activeBranch}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'branches' && (
            <BranchesView
              branches={branches}
              activeBranch={activeBranch}
              onSwitchBranch={handleSwitchBranch}
              onRefreshAll={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'presets' && (
            <PresetsView
              configOptions={configOptions}
              onRefreshAll={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              activeBranch={activeBranch}
              onNavigateSync={() => setActiveTab('sync')}
              onRefreshAll={refreshActiveBranch}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Toast Banner */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 rounded-lg px-4 py-3 text-xs font-semibold text-white shadow-lg ${
            toast.type === 'error' ? 'bg-red-600' : 'bg-emerald-700'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TaminNetShell />
    </ThemeProvider>
  );
}
