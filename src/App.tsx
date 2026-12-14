import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  Globe2,
  HardDrive,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Network,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Settings,
  Usb,
  Users,
  Wrench,
} from 'lucide-react';
import { api, subscribeFileDownload } from './api/client';
import { DesktopModal } from './components/DesktopModal';
import { DesktopTour } from './components/DesktopTour';
import { InitialSetupView } from './components/InitialSetupView';
import { SharedStorageGuard } from './components/SharedStorageGuard';
import { TruncatedTooltipLayer } from './components/TruncatedTooltipLayer';
import { ThemeProvider } from './context/ThemeContext';
import type {
  AppUpdateCheckResult,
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
  StorageConfigInfo,
} from './types/taminnet';
import { buildAssetDisplayTitle, formatBranchTitle, isUnlabeledAsset } from './utils/format';
import { formatJalaliLong, toEnglishDigits, toPersianDigits } from './utils/jalali';
import { AssetsView } from './views/AssetsView';
import { BranchesView } from './views/BranchesView';
import { ConsumablesView } from './views/ConsumablesView';
import { DashboardView } from './views/DashboardView';
import { MaintenanceView } from './views/MaintenanceView';
import { NetworkView } from './views/NetworkView';
import { PeopleUnitsView } from './views/PeopleUnitsView';
import { PresetsView } from './views/PresetsView';
import { ProvincialOverviewView } from './views/ProvincialOverviewView';
import { SettingsView } from './views/SettingsView';
import { SyncView } from './views/SyncView';

const ACTIVE_BRANCH_STORAGE = 'taminnet_active_branch_id';
const SIDEBAR_COLLAPSED_STORAGE = 'taminnet_sidebar_collapsed';

type NavKey =
  | 'dashboard'
  | 'provincial'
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
  hqLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  section?: 'ops' | 'admin';
  hqOnly?: boolean;
  hideInHq?: boolean;
}> = [
  { key: 'dashboard', label: 'پیشخوان شعبه', hqLabel: 'پیشخوان اداره کل', icon: LayoutDashboard, section: 'ops' },
  { key: 'provincial', label: 'تجمیعی استان', icon: Globe2, section: 'ops', hqOnly: true },
  { key: 'assets', label: 'تجهیزات', icon: HardDrive, section: 'ops' },
  { key: 'consumables', label: 'انبارداری قطعات مصرفی', icon: Package, section: 'ops' },
  { key: 'network', label: 'پچ‌پنل و شبکه', icon: Network, section: 'ops' },
  { key: 'maintenance', label: 'تعمیرات و سرویس', icon: Wrench, section: 'ops' },
  { key: 'sync', label: 'همگام‌سازی و FTP', icon: Usb, section: 'ops' },
  { key: 'presets', label: 'تعاریف پایه', icon: ListChecks, section: 'admin' },
  { key: 'people', label: 'پرسنل، واحدها و سمت‌ها', icon: Users, section: 'admin' },
  { key: 'branches', label: 'مدیریت شعبات', icon: Building2, section: 'admin', hideInHq: true },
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE) === '1';
  });

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE, next ? '1' : '0');
      api.updateUiSettings({ sidebarCollapsed: next }).catch(() => {});
      return next;
    });
  }, []);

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
  const [storageConfig, setStorageConfig] = useState<StorageConfigInfo | null>(null);
  const [branchSyncReminder, setBranchSyncReminder] = useState<string | null>(null);
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const [mandatoryUpdateInfo, setMandatoryUpdateInfo] = useState<AppUpdateCheckResult | null>(null);
  const [loadingBranchData, setLoadingBranchData] = useState(false);

  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [pendingNavigationSearch, setPendingNavigationSearch] = useState<{
    tab: NavKey;
    query: string;
    token: number;
  } | null>(null);

  const navigateWithSearch = useCallback((tab: NavKey, query: string) => {
    setActiveTab(tab);
    setPendingNavigationSearch({ tab, query: query.trim(), token: Date.now() });
    setQuickSearchOpen(false);
    setQuickSearchQuery('');
  }, []);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    return subscribeFileDownload((evt) => {
      if (evt.phase === 'start') {
        showToast(evt.message || `در حال آماده‌سازی و دانلود فایل ${evt.fileName}...`, 'info');
      } else if (evt.phase === 'done') {
        showToast(evt.message || `دانلود فایل ${evt.fileName} با موفقیت تکمیل شد.`, 'success');
      } else if (evt.phase === 'error') {
        showToast(evt.message || `خطا در دانلود فایل ${evt.fileName}`, 'error');
      }
    });
  }, [showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.type === 'info' ? 8000 : 4500;
    const t = setTimeout(() => setToast(null), duration);
    return () => clearTimeout(t);
  }, [toast]);

  const loadBranchesAndOptions = useCallback(async () => {
    const storageCfg = await api.getStorageConfig().catch(() => null);
    if (storageCfg) setStorageConfig(storageCfg);
    if (storageCfg?.sharedOffline) {
      return [];
    }
    const [bList, opts, uiSettings] = await Promise.all([
      api.getBranches(),
      api.getConfigOptions(),
      api.getUiSettings().catch(() => null),
    ]);
    setBranches(bList);
    setConfigOptions(opts);
    if (uiSettings && typeof uiSettings.sidebarCollapsed === 'boolean') {
      setSidebarCollapsed(uiSettings.sidebarCollapsed);
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE, uiSettings.sidebarCollapsed ? '1' : '0');
    }
    if (bList.length === 0) {
      setActiveBranchId(null);
      localStorage.removeItem(ACTIVE_BRANCH_STORAGE);
    } else {
      setActiveBranchId((prev) => {
        const preferred = uiSettings?.activeBranchId ?? prev;
        const exists = preferred && bList.some((b) => b.id === preferred);
        const chosen = exists ? preferred : bList[0].id;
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
      .catch(() => showToast('خطا در بارگذاری اطلاعات برنامه', 'error'))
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
    api.updateUiSettings({ activeBranchId: id }).catch(() => {});
  };

  const refreshActiveBranch = useCallback(async () => {
    const bList = await loadBranchesAndOptions();
    const targetId = activeBranchId && bList.some((b) => b.id === activeBranchId) ? activeBranchId : bList[0]?.id;
    if (targetId) {
      await loadBranchData(targetId);
    }
  }, [activeBranchId, loadBranchesAndOptions, loadBranchData]);

  // Multi-user SMB (.16) live auto-refresh heartbeat & mid-session disconnect guard
  useEffect(() => {
    if (!storageConfig?.isShared || storageConfig.sharedOffline || !activeBranchId) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const hb = await api.getStorageHeartbeat();
        if (cancelled) return;
        if (hb.sharedOffline) {
          setStorageConfig((prev) =>
            prev ? { ...prev, sharedOffline: true, sharedError: hb.sharedError } : prev
          );
          return;
        }
        if (hb.changed) {
          await refreshActiveBranch();
        }
      } catch {
        // Ignore transient SMB network hiccups during background poll
      }
    }, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [storageConfig?.isShared, storageConfig?.sharedOffline, activeBranchId, refreshActiveBranch]);

  const isHqEdition = storageConfig?.edition === 'HQ';
  const isHqCapable = isHqEdition || storageConfig?.edition === 'DEV';
  const brandSubtitle = isHqEdition ? 'فناوری اطلاعات اداره کل' : 'فناوری اطلاعات شعبه';

  // Soft 7-day FTP sync reminder for Branch edition + silent check for mandatory FTP update
  useEffect(() => {
    if (!storageConfig || storageConfig.sharedOffline || !activeBranchId) return;
    let cancelled = false;
    api
      .getFtpSettings()
      .then((res) => {
        if (cancelled) return;
        const ftp = res.settings;
        const agent = res.agentStatus;
        if (storageConfig.edition === 'BRANCH') {
          if (!ftp.host || !ftp.host.trim()) {
            setBranchSyncReminder(
              'اتصال سرور FTP استان هنوز تنظیم نشده است. برای ارسال شبانه آمار شعبه به اداره کل، تنظیمات FTP را تکمیل کنید.'
            );
          } else {
            const lastOkSync = Math.max(
              ftp.lastSyncStatus === 'success' && ftp.lastSyncAt ? ftp.lastSyncAt : 0,
              agent && agent.status === 'success' && agent.lastRunAt ? agent.lastRunAt : 0
            );
            const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
            if (!lastOkSync || Date.now() - lastOkSync > sevenDaysMs) {
              setBranchSyncReminder(
                'بیش از ۷ روز از آخرین ارسال موفق آمار شعبه به سرور FTP استان گذشته است. لطفاً وضعیت ارسال یا تسک سرور ۱۶ را بررسی کنید.'
              );
            } else {
              setBranchSyncReminder(null);
            }
          }
        } else {
          setBranchSyncReminder(null);
        }

        if (ftp.host && ftp.host.trim()) {
          api
            .checkFtpUpdate()
            .then((upd) => {
              if (!cancelled && upd.mandatoryUpdate) {
                setMandatoryUpdateInfo(upd);
              }
            })
            .catch(() => {
              // Silent background check; ignore if update manifest is not published yet
            });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [storageConfig, activeBranchId]);

  useEffect(() => {
    document.title = `تأمین نت | ${brandSubtitle}`;
  }, [brandSubtitle]);

  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.hqOnly && !isHqCapable) return false;
        if (item.hideInHq && isHqEdition) return false;
        return true;
      }).map((item) => ({
        ...item,
        label: isHqEdition && item.hqLabel ? item.hqLabel : item.label,
      })),
    [isHqCapable, isHqEdition]
  );

  useEffect(() => {
    if (isHqEdition && activeTab === 'branches') {
      setActiveTab('dashboard');
    }
  }, [isHqEdition, activeTab]);

  const activeBranch = branches.find((b) => b.id === activeBranchId) || null;

  const globalSearchResults = useMemo(() => {
    const raw = quickSearchQuery.trim();
    if (!raw) {
      return { assets: [], employees: [], nodes: [], tickets: [], consumables: [], total: 0 };
    }
    const q = toEnglishDigits(raw).toLowerCase();
    const matchText = (...parts: Array<string | number | null | undefined>) =>
      toEnglishDigits(parts.filter(Boolean).join(' ')).toLowerCase().includes(q);

    const matchedAssets = assets
      .filter((a) =>
        matchText(
          a.assetCode,
          a.category,
          a.computerType,
          a.brand,
          a.model,
          a.caseName,
          a.motherboard,
          a.serialNumber,
          a.networkNode,
          a.hostName,
          a.ipAddress,
          a.secondaryIpAddress,
          a.currentEmployeeName,
          a.currentLocationName
        )
      )
      .slice(0, 8);

    const matchedEmployees = employees
      .filter((e) =>
        matchText(
          e.fullName,
          e.personnelNumber,
          e.nationalCode,
          e.defaultLocation,
          e.roleTitle,
          e.phoneNumber,
          e.extensionNumber
        )
      )
      .slice(0, 6);

    const matchedNodes = nodes
      .filter((n) =>
        matchText(
          n.nodeCode,
          n.patchPanel,
          n.ipAddress,
          n.secondaryIpAddress,
          n.connectedDeviceTitle,
          n.locationOrUser,
          n.rackLocation
        )
      )
      .slice(0, 6);

    const matchedTickets = tickets
      .filter((t) =>
        matchText(
          t.ticketNumber,
          t.assetCode,
          t.assetTitle,
          t.issueDescription,
          t.employeeName,
          t.vendorOrServiceCenter,
          t.status
        )
      )
      .slice(0, 6);

    const matchedConsumables = consumables
      .filter((c) =>
        matchText(
          c.serialNumber,
          c.name,
          c.category,
          c.brand,
          c.model,
          c.currentEmployeeName,
          c.currentAssetCode
        )
      )
      .slice(0, 6);

    return {
      assets: matchedAssets,
      employees: matchedEmployees,
      nodes: matchedNodes,
      tickets: matchedTickets,
      consumables: matchedConsumables,
      total:
        matchedAssets.length +
        matchedEmployees.length +
        matchedNodes.length +
        matchedTickets.length +
        matchedConsumables.length,
    };
  }, [quickSearchQuery, assets, employees, nodes, tickets, consumables]);

  const alertsData = useMemo(() => {
    const ipConflicts = summary?.ipConflicts || [];
    const openTickets = tickets.filter((t) => t.status !== 'تکمیل شده');
    const faultyConsumables = consumables.filter((c) => c.status === 'خراب / اسقاط');
    const inStockConsumables = consumables.filter((c) => (c.status || 'موجود در انبار') === 'موجود در انبار').length;
    const unlabeledAssets = assets.filter((a) => isUnlabeledAsset(a));
    const badgeCount = ipConflicts.length + openTickets.length + faultyConsumables.length;
    return {
      ipConflicts,
      openTickets,
      faultyConsumables,
      inStockConsumables,
      unlabeledAssets,
      badgeCount,
    };
  }, [summary, tickets, consumables, assets]);

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        در حال بارگذاری سامانه تأمین نت...
      </div>
    );
  }

  // Zero Silent Fallback: Protect against split-brain local edits when Server 16 SMB share requires AD/VPN auth
  if (storageConfig?.sharedOffline) {
    return (
      <>
        <SharedStorageGuard
          storageConfig={storageConfig}
          onRecovered={async (nextCfg, msg) => {
            setStorageConfig(nextCfg);
            const bList = await loadBranchesAndOptions();
            if (bList.length > 0) {
              const targetId = activeBranchId && bList.some((b) => b.id === activeBranchId) ? activeBranchId : bList[0].id;
              await loadBranchData(targetId);
            }
            if (msg) showToast(msg);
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

  // Zero Fake Data: Show clean Initial Setup when no branch exists yet
  if (branches.length === 0 || !activeBranch) {
    return (
      <>
        <InitialSetupView
          storageConfig={storageConfig}
          onBranchCreated={(created) => {
            setBranches([created]);
            handleSwitchBranch(created.id);
            showToast(`${formatBranchTitle(created.branchName)} با موفقیت ایجاد شد.`);
          }}
          onSyncImported={async () => {
            await loadBranchesAndOptions();
            showToast('اطلاعات سامانه با موفقیت بارگذاری شد.');
          }}
          onStorageSwitched={async () => {
            await loadBranchesAndOptions();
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
      showToast(isHqEdition ? 'گزارش جامع اکسل اداره کل دانلود شد.' : 'گزارش جامع اکسل شعبه دانلود شد.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در تهیه گزارش اکسل', 'error');
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Desktop Collapsible Sidebar Navigation */}
      <aside
        data-tour="app-sidebar"
        className={`surface-panel sticky top-0 flex h-screen shrink-0 flex-col rounded-none border-y-0 border-r-0 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        {/* Brand & Collapse Toggle */}
        <div
          className={`border-b border-slate-200/80 dark:border-slate-800 ${
            sidebarCollapsed ? 'flex flex-col items-center gap-2.5 px-2 py-3.5' : 'px-4 py-4'
          }`}
        >
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
            <div className="flex min-w-0 items-center gap-3">
              <img
                src="/icon.png"
                alt="تأمین نت"
                className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm"
              />
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-base font-bold tracking-tight">تأمین نت</div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {brandSubtitle}
                  </div>
                </div>
              )}
            </div>

            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={toggleSidebar}
                title="جمع کردن منو"
                aria-label="جمع کردن منو"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="باز کردن منو"
              aria-label="باز کردن منو"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelRightOpen className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className={`flex-1 overflow-y-auto py-3.5 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}>
          {!sidebarCollapsed && (
            <div className="mb-1.5 px-3 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              {isHqEdition ? 'عملیات اداره کل' : 'عملیات شعبه'}
            </div>
          )}
          <div className="space-y-0.5">
            {visibleNavItems.filter((i) => i.section === 'ops').map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={`flex w-full items-center rounded-lg py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
                  } ${
                    active
                      ? 'bg-[var(--tamin-primary)] font-semibold text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>

          <div className="my-3.5 border-t border-slate-200/80 dark:border-slate-800" />

          {!sidebarCollapsed && (
            <div className="mb-1.5 px-3 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              مدیریت و تنظیمات
            </div>
          )}
          <div className="space-y-0.5">
            {visibleNavItems.filter((i) => i.section === 'admin').map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={`flex w-full items-center rounded-lg py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
                  } ${
                    active
                      ? 'bg-[var(--tamin-primary)] font-semibold text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Quiet Jalali Date & Version Footer */}
        <div
          className={`dialog-chrome flex items-center border-t border-slate-200/80 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!sidebarCollapsed && <span className="truncate text-[11px]">{formatJalaliLong(Date.now())}</span>}
          <span className="shrink-0 text-[11px] font-semibold text-[var(--tamin-primary)]">
            {sidebarCollapsed ? '۱.۶' : `نسخه ۱.۶ · ${isHqEdition ? 'اداره کل' : 'شعبه'}`}
          </span>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Minimal Top Application Bar */}
        <header className="surface-panel sticky top-0 z-20 flex items-center justify-between gap-4 rounded-none border-x-0 border-t-0 px-6 py-3">
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <span className="truncate font-bold text-slate-900 dark:text-white">
              {visibleNavItems.find((n) => n.key === activeTab)?.label || NAV_ITEMS.find((n) => n.key === activeTab)?.label}
            </span>
            <span className="text-slate-300 dark:text-slate-600">/</span>
            <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              {formatBranchTitle(activeBranch.branchName)}
              {branches.length <= 1 ? ` (${toPersianDigits(activeBranch.branchCode)})` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-tour="header-search"
              onClick={() => setQuickSearchOpen(true)}
              className="btn-secondary inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 shrink-0"
              title="جستجوی سریع سراسری (Ctrl+K)"
              aria-label="جستجوی سریع سراسری"
            >
              <Search className="h-4 w-4 animate-search-attention" />
            </button>

            <button
              type="button"
              data-tour="header-alerts"
              onClick={() => setAlertsOpen(true)}
              className="btn-secondary relative inline-flex h-9 w-9 items-center justify-center rounded-lg shrink-0"
              title="مرکز هشدارها"
              aria-label="مرکز هشدارها"
            >
              <Bell
                className={`h-4 w-4 ${
                  alertsData.badgeCount > 0
                    ? 'animate-bell-ring text-amber-600 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              />
              {alertsData.badgeCount > 0 && (
                <span className="absolute -top-1 -left-1 flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white shadow-xs">
                  {toPersianDigits(alertsData.badgeCount > 99 ? 99 : alertsData.badgeCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              data-tour="header-tour-btn"
              onClick={() => setTourOpen(true)}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
              title="راهنمای تعاملی این صفحه"
              aria-label="راهنمای صفحه"
            >
              <HelpCircle className="h-4 w-4 text-[var(--tamin-primary)]" />
              <span className="hidden lg:inline">راهنمای صفحه</span>
            </button>

            {branches.length > 1 && (
              <select
                id="header-branch-switcher"
                data-tour="header-branch"
                aria-label="واحد فعال"
                value={activeBranch.id}
                onChange={(e) => handleSwitchBranch(Number(e.target.value))}
                className="input-field h-9 max-w-[220px] rounded-lg px-3 text-xs font-semibold"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {formatBranchTitle(b.branchName)} ({toPersianDigits(b.branchCode)})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              data-tour="header-excel"
              onClick={handleDownloadBranchExcel}
              className="btn-secondary inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0"
              title={isHqEdition ? 'گزارش جامع اکسل اداره کل' : 'گزارش جامع اکسل شعبه'}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span className="hidden sm:inline">گزارش جامع اکسل</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-6">
          {mandatoryUpdateInfo && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span className="font-semibold leading-5">
                  به‌روزرسانی الزامی به نسخه <span className="font-code font-bold">{mandatoryUpdateInfo.latestVersion}</span> در سرور FTP استان منتشر شده است (حداقل نسخه مجاز:{' '}
                  <span className="font-code font-bold">{mandatoryUpdateInfo.minRequiredVersion}</span>).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
              >
                دریافت نسخه جدید
              </button>
            </div>
          )}

          {branchSyncReminder && !reminderDismissed && activeTab !== 'sync' && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="leading-5">{branchSyncReminder}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('sync')}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
                >
                  بررسی و ارسال به استان
                </button>
                <button
                  type="button"
                  onClick={() => setReminderDismissed(true)}
                  className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-900/40 whitespace-nowrap"
                >
                  بعداً بررسی می‌کنم
                </button>
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              branch={activeBranch}
              assets={assets}
              employees={employees}
              summary={summary}
              loading={loadingBranchData}
              onNavigate={(t) => setActiveTab(t as NavKey)}
            />
          )}

          {activeTab === 'provincial' && isHqCapable && (
            <ProvincialOverviewView
              onSwitchToBranch={(branchId) => {
                handleSwitchBranch(branchId);
                setActiveTab('dashboard');
              }}
              onNavigateSync={() => setActiveTab('sync')}
              onToast={showToast}
            />
          )}

          {activeTab === 'assets' && (
            <AssetsView
              branch={activeBranch}
              edition={storageConfig?.edition}
              assets={assets}
              employees={employees}
              locations={locations}
              nodes={nodes}
              tickets={tickets}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
              initialSearch={pendingNavigationSearch?.tab === 'assets' ? pendingNavigationSearch : null}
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
              initialSearch={pendingNavigationSearch?.tab === 'network' ? pendingNavigationSearch : null}
            />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceView
              branch={activeBranch}
              assets={assets}
              employees={employees}
              tickets={tickets}
              logs={logs}
              configOptions={configOptions}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
              initialSearch={pendingNavigationSearch?.tab === 'maintenance' ? pendingNavigationSearch : null}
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
              initialSearch={pendingNavigationSearch?.tab === 'consumables' ? pendingNavigationSearch : null}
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
              initialSearch={pendingNavigationSearch?.tab === 'people' ? pendingNavigationSearch : null}
            />
          )}

          {activeTab === 'sync' && (
            <SyncView
              branch={activeBranch}
              storageConfig={storageConfig}
              onNavigateSettings={() => setActiveTab('settings')}
              onRefresh={refreshActiveBranch}
              onToast={showToast}
            />
          )}

          {activeTab === 'branches' && !isHqEdition && (
            <BranchesView
              branches={branches}
              activeBranch={activeBranch}
              employees={employees}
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
              storageConfig={storageConfig}
              onStorageSwitched={async () => {
                await loadBranchesAndOptions();
              }}
              onNavigateSync={() => setActiveTab('sync')}
              onRefreshAll={refreshActiveBranch}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Global Quick Search Modal */}
      <DesktopModal
        open={quickSearchOpen}
        title="جستجوی سریع سراسری"
        subtitle={formatBranchTitle(activeBranch.branchName)}
        onClose={() => {
          setQuickSearchOpen(false);
          setQuickSearchQuery('');
        }}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={quickSearchQuery}
              onChange={(e) => setQuickSearchQuery(e.target.value)}
              placeholder="کد اموال، نام همکار، کد نود، آدرس IP، شماره سریال یا شماره تیکت را تایپ کنید..."
              className="input-field h-11 w-full rounded-xl pl-4 pr-10 text-sm"
            />
          </div>

          {!quickSearchQuery.trim() ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              عبارتی برای جستجو وارد کنید.
            </div>
          ) : globalSearchResults.total === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              هیچ موردی مطابق با «{quickSearchQuery.trim()}» در {isHqEdition ? 'اداره کل' : 'این شعبه'} یافت نشد.
            </div>
          ) : (
            <div className="max-h-[420px] space-y-4 overflow-y-auto pl-1">
              {globalSearchResults.assets.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <HardDrive className="h-3.5 w-3.5" />
                    تجهیزات ({toPersianDigits(globalSearchResults.assets.length)})
                  </div>
                  <div className="space-y-1">
                    {globalSearchResults.assets.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => navigateWithSearch('assets', a.assetCode || a.brand || a.model || quickSearchQuery)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 text-right text-xs transition-colors hover:border-[var(--tamin-primary)] dark:border-slate-800 dark:bg-slate-900/60"
                      >
                        <div className="min-w-0">
                          <span className="font-code font-bold text-[var(--tamin-primary)]">{a.assetCode}</span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {buildAssetDisplayTitle(a)}
                          </span>
                          {a.currentEmployeeName && (
                            <span className="mr-2 text-slate-500 dark:text-slate-400">
                              ({a.currentEmployeeName})
                            </span>
                          )}
                        </div>
                        <span className="font-code shrink-0 text-[11px] text-slate-500">
                          {a.ipAddress || a.networkNode || a.status}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {globalSearchResults.employees.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <Users className="h-3.5 w-3.5" />
                    پرسنل ({toPersianDigits(globalSearchResults.employees.length)})
                  </div>
                  <div className="space-y-1">
                    {globalSearchResults.employees.map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => navigateWithSearch('people', emp.personnelNumber || emp.fullName)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 text-right text-xs transition-colors hover:border-[var(--tamin-primary)] dark:border-slate-800 dark:bg-slate-900/60"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">{emp.fullName}</span>
                          {emp.defaultLocation && (
                            <span className="mr-2 text-slate-500 dark:text-slate-400">· {emp.defaultLocation}</span>
                          )}
                        </div>
                        <span className="font-code shrink-0 text-[11px] text-slate-500">
                          {emp.personnelNumber || emp.extensionNumber || emp.roleTitle}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {globalSearchResults.nodes.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <Network className="h-3.5 w-3.5" />
                    پورت‌های شبکه ({toPersianDigits(globalSearchResults.nodes.length)})
                  </div>
                  <div className="space-y-1">
                    {globalSearchResults.nodes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => navigateWithSearch('network', n.nodeCode)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 text-right text-xs transition-colors hover:border-[var(--tamin-primary)] dark:border-slate-800 dark:bg-slate-900/60"
                      >
                        <div className="min-w-0">
                          <span className="font-code font-bold text-[var(--tamin-primary)]">{n.nodeCode}</span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="text-slate-700 dark:text-slate-200">
                            {n.connectedDeviceTitle || n.locationOrUser || 'پورت آزاد'}
                          </span>
                        </div>
                        <span className="font-code shrink-0 text-[11px] text-slate-500">
                          {n.ipAddress || n.rackLocation}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {globalSearchResults.tickets.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <Wrench className="h-3.5 w-3.5" />
                    تیکت‌های تعمیرات ({toPersianDigits(globalSearchResults.tickets.length)})
                  </div>
                  <div className="space-y-1">
                    {globalSearchResults.tickets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => navigateWithSearch('maintenance', t.ticketNumber || t.assetCode || t.issueDescription)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 text-right text-xs transition-colors hover:border-[var(--tamin-primary)] dark:border-slate-800 dark:bg-slate-900/60"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-code font-bold text-[var(--tamin-primary)]">{t.ticketNumber}</span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="text-slate-700 dark:text-slate-200">{t.issueDescription}</span>
                        </div>
                        <span className="shrink-0 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          {t.status}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {globalSearchResults.consumables.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <Package className="h-3.5 w-3.5" />
                    قطعات مصرفی ({toPersianDigits(globalSearchResults.consumables.length)})
                  </div>
                  <div className="space-y-1">
                    {globalSearchResults.consumables.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => navigateWithSearch('consumables', c.serialNumber || c.name)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 text-right text-xs transition-colors hover:border-[var(--tamin-primary)] dark:border-slate-800 dark:bg-slate-900/60"
                      >
                        <div className="min-w-0">
                          <span className="font-code font-bold text-[var(--tamin-primary)]">
                            {c.serialNumber || '—'}
                          </span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">{c.name}</span>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">{c.status}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DesktopModal>

      {/* Alerts Center Modal */}
      <DesktopModal
        open={alertsOpen}
        title="مرکز هشدارها و وضعیت شعبه"
        subtitle={formatBranchTitle(activeBranch.branchName)}
        onClose={() => setAlertsOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3.5">
          {alertsData.badgeCount === 0 && alertsData.unlabeledAssets.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 py-8 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
              <div className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                همه شاخص‌های شعبه در وضعیت عادی است
              </div>
              <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">
                تداخل IP، تیکت باز یا قطعه مصرفی معیوب ثبت نشده است.
              </p>
            </div>
          ) : (
            <>
              {/* IP Conflicts */}
              {alertsData.ipConflicts.length > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 dark:border-red-900/60 dark:bg-red-950/30">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-300">
                      <AlertTriangle className="h-4 w-4" />
                      تداخل آدرس IP ({toPersianDigits(alertsData.ipConflicts.length)} مورد)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('network');
                        setAlertsOpen(false);
                      }}
                      className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                    >
                      بررسی در شبکه
                    </button>
                  </div>
                  <div className="mt-2 space-y-1 text-xs text-red-800 dark:text-red-200">
                    {alertsData.ipConflicts.slice(0, 5).map((cf) => (
                      <div key={cf.ip} className="truncate">
                        <span className="font-code font-bold">{cf.ip}</span>: {cf.items.join(' · ')}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Open Maintenance Tickets */}
              {alertsData.openTickets.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <Wrench className="h-4 w-4" />
                      تیکت‌های باز تعمیرات ({toPersianDigits(alertsData.openTickets.length)} مورد)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('maintenance');
                        setAlertsOpen(false);
                      }}
                      className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                    >
                      مشاهده تعمیرات
                    </button>
                  </div>
                  <div className="mt-2 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                    {alertsData.openTickets.slice(0, 4).map((t) => (
                      <div key={t.id} className="truncate">
                        <span className="font-code font-semibold">{t.ticketNumber}</span> · {t.assetTitle || t.assetCode || 'تجهیز'} — {t.status}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Consumables Alerts */}
              {alertsData.faultyConsumables.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/30">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                      <Package className="h-4 w-4" />
                      قطعات مصرفی خراب / اسقاط ({toPersianDigits(alertsData.faultyConsumables.length)} قلم)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('consumables');
                        setAlertsOpen(false);
                      }}
                      className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                    >
                      انبار مصرفی
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-rose-800/90 dark:text-rose-200/90">
                    موجودی سالم در انبار مصرفی: {toPersianDigits(alertsData.inStockConsumables)} قلم
                  </p>
                </div>
              )}

              {/* Unlabeled Assets Summary */}
              {alertsData.unlabeledAssets.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                      <HardDrive className="h-4 w-4 text-amber-600" />
                      تجهیزات فاقد برچسب اموال ({toPersianDigits(alertsData.unlabeledAssets.length)} قلم)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('assets');
                        setAlertsOpen(false);
                      }}
                      className="btn-secondary rounded-md px-2.5 py-1 text-[11px] font-semibold"
                    >
                      مشاهده تجهیزات
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    این تجهیزات با شناسه موقت <span className="font-code">NT-</span> ثبت شده‌اند و پس از دریافت پلاک اموال قابل به‌روزرسانی هستند.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </DesktopModal>

      {/* Desktop Interactive Page Tour */}
      <DesktopTour
        open={tourOpen}
        tabKey={activeTab}
        tabLabel={visibleNavItems.find((n) => n.key === activeTab)?.label || 'سامانه'}
        edition={storageConfig?.edition}
        onClose={() => setTourOpen(false)}
      />

      {/* Toast Banner */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 flex items-center gap-2 rounded-lg px-4 py-3 text-xs font-semibold text-white shadow-lg ${
            toast.type === 'error'
              ? 'bg-red-600'
              : toast.type === 'info'
                ? 'bg-[#004F9E]'
                : 'bg-emerald-700'
          }`}
        >
          {toast.type === 'info' ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : toast.type === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TaminNetShell />
      <TruncatedTooltipLayer />
    </ThemeProvider>
  );
}
