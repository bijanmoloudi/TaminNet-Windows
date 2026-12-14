import type {
  AppEdition,
  AppSettings,
  AppUpdateCheckResult,
  Asset,
  AssetPrefixOption,
  AssetTransfer,
  AssetTransferPayload,
  Branch,
  ConfigOption,
  Consumable,
  ConsumableIssue,
  DashboardSummary,
  Employee,
  FtpRemoteBranchFile,
  FtpSyncSettings,
  LocationItem,
  MaintenanceLog,
  MaintenanceTicket,
  NetworkNode,
  ProvincialGlobalAssetHit,
  ProvincialOverviewData,
  ProvincialSpecFilter,
  ProvincialSpecOptions,
  ProvincialSpecStatsResult,
  StorageConfigInfo,
  StorageMode,
  SyncAgentStatusInfo,
  SyncMergeReport,
  SyncPolicy,
  TaminNetSyncPackage,
} from '../types/taminnet';

export interface PersistedUiSettings extends AppSettings {
  activeBranchId: number | null;
  sidebarCollapsed: boolean;
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  conflictingAssets?: Array<{
    id: number;
    assetCode: string;
    title: string;
    category: string;
    employeeName: string;
  }>;

  constructor(
    message: string,
    status: number,
    code?: string,
    conflictingAssets?: ApiRequestError['conflictingAssets']
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.conflictingAssets = conflictingAssets;
  }
}

export interface FileDownloadEvent {
  phase: 'start' | 'done' | 'error';
  fileName: string;
  message?: string;
}

const downloadListeners = new Set<(event: FileDownloadEvent) => void>();
const inFlightDownloads = new Set<string>();

export function subscribeFileDownload(listener: (event: FileDownloadEvent) => void): () => void {
  downloadListeners.add(listener);
  return () => {
    downloadListeners.delete(listener);
  };
}

function emitFileDownload(event: FileDownloadEvent): void {
  downloadListeners.forEach((fn) => {
    try {
      fn(event);
    } catch {
      // ignore listener errors
    }
  });
}

async function request<T>(url: string, options?: RequestInit, attempt = 0): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options?.body && !(options.body instanceof ArrayBuffer) && !(options.body instanceof Uint8Array)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options?.headers || {}),
    },
  });

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const rawText = await resp.text();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^\s*<!doctype\s+html/i.test(rawText) ||
    /^\s*<html/i.test(rawText);

  if (looksLikeHtml) {
    // Transient proxy/dev-server/session HTML response — retry once cleanly before surfacing an error
    if (attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return request<T>(url, options, 1);
    }
    throw new Error('پاسخ نامعتبر (صفحه وب به‌جای داده) از سرور دریافت شد. لطفاً صفحه را یک‌بار تازه‌سازی (F5) کنید.');
  }

  let parsed: unknown = null;
  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      if (!resp.ok) {
        throw new ApiRequestError(`خطای سرور (${resp.status})`, resp.status);
      }
      throw new Error('پاسخ دریافتی از سرور ساختار معتبر JSON ندارد. لطفاً مجدداً تلاش کنید.');
    }
  }

  if (!resp.ok) {
    const errObj = parsed as {
      error?: string;
      code?: string;
      conflictingAssets?: ApiRequestError['conflictingAssets'];
    } | null;
    throw new ApiRequestError(
      errObj?.error || `خطای سرور (${resp.status})`,
      resp.status,
      errObj?.code,
      errObj?.conflictingAssets
    );
  }

  return parsed as T;
}

async function downloadFile(url: string, fallbackName: string, options?: RequestInit): Promise<void> {
  const lockKey = `${options?.method || 'GET'}:${url.split('&_t=')[0].split('?_t=')[0]}:${fallbackName}`;
  if (inFlightDownloads.has(lockKey)) {
    emitFileDownload({
      phase: 'start',
      fileName: fallbackName,
      message: 'در حال آماده‌سازی و دانلود فایل... لطفاً چند لحظه صبر کنید.',
    });
    return;
  }
  inFlightDownloads.add(lockKey);
  emitFileDownload({
    phase: 'start',
    fileName: fallbackName,
    message: 'در حال آماده‌سازی فایل برای دانلود...',
  });

  try {
    const resp = await fetch(url, options);
    if (!resp.ok) {
      let msg = 'خطا در دریافت فایل';
      try {
        const data = await resp.json();
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const disposition = resp.headers.get('content-disposition') || '';
    let resolvedName = fallbackName;
    const utf8Match = disposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
    if (utf8Match && utf8Match[1]) {
      try {
        resolvedName = decodeURIComponent(utf8Match[1].trim());
      } catch {
        resolvedName = fallbackName;
      }
    } else {
      const asciiMatch = disposition.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
      if (asciiMatch && asciiMatch[1]?.trim()) {
        resolvedName = asciiMatch[1].trim();
      }
    }
    const ab = await resp.arrayBuffer();
    const isExcel = resolvedName.toLowerCase().endsWith('.xlsx');
    if (isExcel) {
      const bytes = new Uint8Array(ab);
      if (bytes.byteLength < 100 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        throw new Error('فایل اکسل دریافتی معتبر نیست. لطفاً مجدداً تلاش کنید.');
      }
    }
    const mimeType = isExcel
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : resp.headers.get('content-type') || 'application/octet-stream';
    const blob = new Blob([ab], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = resolvedName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Keep ObjectURL alive for 5 minutes so Windows/Electron Save As dialogs never truncate or corrupt the file
    setTimeout(() => URL.revokeObjectURL(objectUrl), 300_000);
    emitFileDownload({
      phase: 'done',
      fileName: resolvedName,
      message: isExcel
        ? `فایل اکسل «${resolvedName}» با موفقیت دانلود شد.`
        : `فایل «${resolvedName}» با موفقیت دانلود شد.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطا در دانلود فایل';
    emitFileDownload({ phase: 'error', fileName: fallbackName, message: msg });
    throw err;
  } finally {
    inFlightDownloads.delete(lockKey);
  }
}

export const api = {
  // Branches
  getBranches: () => request<Branch[]>('/api/branches'),
  bootstrapHqBranch: () => request<Branch>('/api/branches/bootstrap-hq', { method: 'POST' }),
  createBranch: (payload: Omit<Branch, 'id' | 'createdAt'> & { seedStandardLocations?: boolean }) =>
    request<Branch>('/api/branches', { method: 'POST', body: JSON.stringify(payload) }),
  updateBranch: (id: number, payload: Omit<Branch, 'id' | 'createdAt'>) =>
    request<Branch>(`/api/branches/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateBranchAssetPrefixes: (id: number, extraAssetPrefixes: AssetPrefixOption[]) =>
    request<Branch>(`/api/branches/${id}/asset-prefixes`, {
      method: 'PUT',
      body: JSON.stringify({ extraAssetPrefixes }),
    }),
  deleteBranch: (id: number) => request<{ ok: boolean }>(`/api/branches/${id}`, { method: 'DELETE' }),

  // Dashboard
  getDashboard: (branchId: number) => request<DashboardSummary>(`/api/dashboard?branchId=${branchId}`),

  // Employees
  getEmployees: (branchId: number) => request<Employee[]>(`/api/employees?branchId=${branchId}`),
  createEmployee: (branchId: number, payload: Partial<Employee>) =>
    request<Employee>('/api/employees', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateEmployee: (id: number, payload: Partial<Employee>) =>
    request<Employee>(`/api/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteEmployee: (id: number) => request<{ ok: boolean }>(`/api/employees/${id}`, { method: 'DELETE' }),
  downloadEmployeeTemplate: (branchId?: number) =>
    downloadFile(
      `/api/employees/template?${branchId ? `branchId=${branchId}&` : ''}_t=${Date.now()}`,
      'TaminNet-Employees-Template.xlsx'
    ),
  downloadEmployeeCsvTemplate: () =>
    downloadFile(`/api/employees/template-csv?_t=${Date.now()}`, 'TaminNet-Employees-Template.csv'),
  importEmployeesExcel: async (branchId: number, file: File) => {
    const buffer = await file.arrayBuffer();
    return request<{ totalParsed: number; added: number; updated: number }>(
      `/api/employees/import?branchId=${branchId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: buffer,
      }
    );
  },

  // Locations
  getLocations: (branchId: number) => request<LocationItem[]>(`/api/locations?branchId=${branchId}`),
  createLocation: (branchId: number, payload: Partial<LocationItem>) =>
    request<LocationItem>('/api/locations', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateLocation: (id: number, payload: Partial<LocationItem>) =>
    request<LocationItem>(`/api/locations/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteLocation: (id: number) => request<{ ok: boolean }>(`/api/locations/${id}`, { method: 'DELETE' }),
  seedDefaultLocations: (branchId: number) =>
    request<{ added: number }>('/api/locations/seed-defaults', {
      method: 'POST',
      body: JSON.stringify({ branchId }),
    }),

  // Assets & Transfers
  getAssets: (branchId: number) => request<Asset[]>(`/api/assets?branchId=${branchId}`),
  createAsset: (branchId: number, payload: Partial<Asset> & { forceReplaceNode?: boolean }) =>
    request<Asset>('/api/assets', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateAsset: (id: number, payload: Partial<Asset> & { forceReplaceNode?: boolean }) =>
    request<Asset>(`/api/assets/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAsset: (id: number) => request<{ ok: boolean }>(`/api/assets/${id}`, { method: 'DELETE' }),
  transferAsset: (id: number, payload: AssetTransferPayload) =>
    request<Asset>(`/api/assets/${id}/transfer`, { method: 'POST', body: JSON.stringify(payload) }),
  getTransfers: (branchId: number, assetId?: number) =>
    request<AssetTransfer[]>(`/api/transfers?branchId=${branchId}${assetId ? `&assetId=${assetId}` : ''}`),

  // Tickets & Logs
  getTickets: (branchId: number) => request<MaintenanceTicket[]>(`/api/tickets?branchId=${branchId}`),
  createTicket: (branchId: number, payload: Partial<MaintenanceTicket>) =>
    request<MaintenanceTicket>('/api/tickets', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateTicket: (
    id: number,
    payload: Partial<MaintenanceTicket> & {
      partsUsed?: string;
      technicianName?: string;
      assetStatusAfterRepair?: string;
      actionNote?: string;
    }
  ) => request<MaintenanceTicket>(`/api/tickets/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteTicket: (id: number) => request<{ ok: boolean }>(`/api/tickets/${id}`, { method: 'DELETE' }),
  getMaintenanceLogs: (branchId: number, ticketId?: number) =>
    request<MaintenanceLog[]>(`/api/maintenance-logs?branchId=${branchId}${ticketId ? `&ticketId=${ticketId}` : ''}`),
  createMaintenanceLog: (branchId: number, payload: Partial<MaintenanceLog>) =>
    request<MaintenanceLog>('/api/maintenance-logs', {
      method: 'POST',
      body: JSON.stringify({ ...payload, branchId }),
    }),
  deleteMaintenanceLog: (id: number) =>
    request<{ ok: boolean }>(`/api/maintenance-logs/${id}`, { method: 'DELETE' }),

  // Network Nodes
  getNetworkNodes: (branchId: number) => request<NetworkNode[]>(`/api/network-nodes?branchId=${branchId}`),
  createPatchPanel: (branchId: number, payload: { patchPanel: string; portCount: number; rackLocation: string }) =>
    request<{ patchPanel: string; created: number }>('/api/network-nodes/panel', {
      method: 'POST',
      body: JSON.stringify({ ...payload, branchId }),
    }),
  renamePatchPanel: (branchId: number, panel: string, newPanel: string) =>
    request<{ ok: boolean; patchPanel: string; updated: number }>(
      `/api/network-nodes/panel/${encodeURIComponent(panel)}/rename?branchId=${branchId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ newPanel }),
      }
    ),
  deletePatchPanel: (branchId: number, panel: string) =>
    request<{ ok: boolean }>(`/api/network-nodes/panel/${encodeURIComponent(panel)}?branchId=${branchId}`, {
      method: 'DELETE',
    }),
  updateNetworkNode: (id: number, payload: Partial<NetworkNode>) =>
    request<NetworkNode>(`/api/network-nodes/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteNetworkNode: (id: number) => request<{ ok: boolean }>(`/api/network-nodes/${id}`, { method: 'DELETE' }),

  // Consumables & Consumable Issues (Schema v7 - Serial Based)
  getConsumables: (branchId: number) => request<Consumable[]>(`/api/consumables?branchId=${branchId}`),
  createConsumable: (branchId: number, payload: Partial<Consumable>) =>
    request<Consumable>('/api/consumables', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateConsumable: (id: number, payload: Partial<Consumable>) =>
    request<Consumable>(`/api/consumables/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  issueConsumable: (
    id: number,
    payload: {
      employeeId: number;
      locationName?: string;
      assetId?: number | null;
      assetCode?: string;
      assetTitle?: string;
      notes?: string;
      issuedAt?: number;
    }
  ) =>
    request<{ consumable: Consumable; issue: ConsumableIssue }>(`/api/consumables/${id}/issue`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  returnConsumable: (id: number, payload?: { notes?: string; markFaulty?: boolean }) =>
    request<{ consumable: Consumable; issue: ConsumableIssue }>(`/api/consumables/${id}/return`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  adjustConsumable: (id: number, delta: number) =>
    request<Consumable>(`/api/consumables/${id}/adjust`, { method: 'PATCH', body: JSON.stringify({ delta }) }),
  deleteConsumable: (id: number) => request<{ ok: boolean }>(`/api/consumables/${id}`, { method: 'DELETE' }),

  getConsumableIssues: (branchId: number) =>
    request<ConsumableIssue[]>(`/api/consumable-issues?branchId=${branchId}`),
  createConsumableIssue: (branchId: number, payload: Partial<ConsumableIssue>) =>
    request<ConsumableIssue>('/api/consumable-issues', {
      method: 'POST',
      body: JSON.stringify({ ...payload, branchId }),
    }),
  deleteConsumableIssue: (id: number, restoreStock: boolean) =>
    request<{ ok: boolean; restoredStock: boolean }>(
      `/api/consumable-issues/${id}?restoreStock=${restoreStock ? '1' : '0'}`,
      { method: 'DELETE' }
    ),

  // Config Options
  getConfigOptions: () => request<ConfigOption[]>('/api/config-options'),
  createConfigOption: (payload: { category: string; itemGroup: string; optionValue: string }) =>
    request<ConfigOption>('/api/config-options', { method: 'POST', body: JSON.stringify(payload) }),
  updateConfigOption: (id: number, payload: { optionValue: string }) =>
    request<ConfigOption>(`/api/config-options/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteConfigOption: (id: number) => request<{ ok: boolean }>(`/api/config-options/${id}`, { method: 'DELETE' }),
  resetConfigOptions: (category?: string) =>
    request<ConfigOption[]>('/api/config-options/reset', {
      method: 'POST',
      body: JSON.stringify({ category }),
    }),

  // Reports (Official RTL A4 .xlsx Reports — all support optional filtered export)
  downloadHandoverReceipt: (branchId: number, employeeId: number, assetIds?: number[], documentNumber?: string) =>
    downloadFile('/api/reports/handover-receipt', `TaminNet_Handover_${employeeId}.xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId, employeeId, assetIds, documentNumber }),
    }),
  downloadAssetsReport: (branchId: number, branchCode: string, filter?: { ids?: number[]; filterNote?: string }) =>
    filter?.ids
      ? downloadFile('/api/reports/assets-excel', `TaminNet_Assets_${branchCode}_Filtered.xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId, ids: filter.ids, filterNote: filter.filterNote }),
        })
      : downloadFile(`/api/reports/assets-excel?branchId=${branchId}`, `TaminNet_Assets_${branchCode}.xlsx`),
  downloadEmployeesReport: (branchId: number, branchCode: string, filter?: { ids?: number[]; filterNote?: string }) =>
    filter?.ids
      ? downloadFile('/api/reports/employees-excel', `TaminNet_Employees_${branchCode}_Filtered.xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId, ids: filter.ids, filterNote: filter.filterNote }),
        })
      : downloadFile(`/api/reports/employees-excel?branchId=${branchId}`, `TaminNet_Employees_${branchCode}.xlsx`),
  downloadNetworkReport: (branchId: number, branchCode: string, filter?: { ids?: number[]; filterNote?: string }) =>
    filter?.ids
      ? downloadFile('/api/reports/network-excel', `TaminNet_Network_${branchCode}_Filtered.xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId, ids: filter.ids, filterNote: filter.filterNote }),
        })
      : downloadFile(`/api/reports/network-excel?branchId=${branchId}`, `TaminNet_Network_${branchCode}.xlsx`),
  downloadMaintenanceReport: (branchId: number, branchCode: string, filter?: { ids?: number[]; filterNote?: string }) =>
    filter?.ids
      ? downloadFile('/api/reports/maintenance-excel', `TaminNet_Maintenance_${branchCode}_Filtered.xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId, ids: filter.ids, filterNote: filter.filterNote }),
        })
      : downloadFile(`/api/reports/maintenance-excel?branchId=${branchId}`, `TaminNet_Maintenance_${branchCode}.xlsx`),
  downloadMaintenanceLogsReport: (
    branchId: number,
    branchCode: string,
    filter?: { ids?: number[]; filterNote?: string }
  ) =>
    filter?.ids
      ? downloadFile('/api/reports/maintenance-logs-excel', `TaminNet_MaintenanceLogs_${branchCode}_Filtered.xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId, ids: filter.ids, filterNote: filter.filterNote }),
        })
      : downloadFile(
          `/api/reports/maintenance-logs-excel?branchId=${branchId}`,
          `TaminNet_MaintenanceLogs_${branchCode}.xlsx`
        ),
  downloadConsumablesReport: (branchId: number, branchCode: string, filter?: { ids?: number[]; filterNote?: string }) =>
    filter?.ids
      ? downloadFile('/api/reports/consumables-excel', `TaminNet_Consumables_${branchCode}_Filtered.xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId, ids: filter.ids, filterNote: filter.filterNote }),
        })
      : downloadFile(`/api/reports/consumables-excel?branchId=${branchId}`, `TaminNet_Consumables_${branchCode}.xlsx`),
  downloadConsumableIssuesReport: (
    branchId: number,
    branchCode: string,
    employeeName?: string,
    filter?: { ids?: number[]; filterNote?: string }
  ) => {
    const cleanEmp = employeeName?.trim() || '';
    const fileTag = cleanEmp ? `${branchCode}_${cleanEmp.replace(/\s+/g, '_')}` : branchCode;
    if (filter?.ids) {
      return downloadFile(
        '/api/reports/consumable-issues-excel',
        `TaminNet_ConsumableIssues_${fileTag}_Filtered.xlsx`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            branchId,
            employeeName: cleanEmp || undefined,
            ids: filter.ids,
            filterNote: filter.filterNote,
          }),
        }
      );
    }
    const qs = cleanEmp ? `&employeeName=${encodeURIComponent(cleanEmp)}` : '';
    return downloadFile(
      `/api/reports/consumable-issues-excel?branchId=${branchId}${qs}`,
      `TaminNet_ConsumableIssues_${fileTag}.xlsx`
    );
  },
  downloadBranchReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/branch-excel?branchId=${branchId}`, `TaminNet_Report_${branchCode}.xlsx`),

  // Persistent UI & Appearance Settings (SQLite app_meta)
  getUiSettings: () => request<PersistedUiSettings>('/api/ui-settings'),
  updateUiSettings: (patch: Partial<PersistedUiSettings>) =>
    request<PersistedUiSettings>('/api/ui-settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  // Admin Reset / Cleanup
  clearBranchData: (branchId: number) =>
    request<{ ok: boolean }>('/api/admin/clear-branch-data', {
      method: 'POST',
      body: JSON.stringify({ branchId }),
    }),
  factoryReset: () =>
    request<{ ok: boolean }>('/api/admin/factory-reset', { method: 'POST' }),

  // USB Sync
  downloadSyncPackage: (branchId?: number) =>
    downloadFile(
      `/api/sync/export?download=1${branchId ? `&branchId=${branchId}` : ''}`,
      'TaminNet-Sync.json'
    ),
  exportSyncPackageJson: (branchId?: number) =>
    request<TaminNetSyncPackage>(`/api/sync/export${branchId ? `?branchId=${branchId}` : ''}`),
  mergeSyncJson: (payload: unknown, policy: SyncPolicy) =>
    request<{ status: string; policy: SyncPolicy; report: SyncMergeReport }>(
      `/api/sync/merge?policy=${encodeURIComponent(policy)}`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  adbPing: () =>
    request<{
      connected: boolean;
      adbForwardOk: boolean;
      port?: number;
      phone?: {
        app: string;
        platform: string;
        schemaVersion: number;
        device?: string;
        deviceName?: string;
        pinRequired?: boolean;
      };
      error?: string;
    }>('/api/sync/adb/ping', { method: 'POST' }),
  adbFullSync: (pin: string, policy: SyncPolicy) =>
    request<{
      status: string;
      policy: SyncPolicy;
      windowsReport: SyncMergeReport;
      androidReport: SyncMergeReport | null;
    }>('/api/sync/adb/full-sync', {
      method: 'POST',
      body: JSON.stringify({ pin, policy }),
    }),

  // Storage & Shared SMB Folder Configuration
  getStorageConfig: () => request<StorageConfigInfo>('/api/storage/config'),
  testStorageDir: (dataDir: string) =>
    request<{
      valid: boolean;
      normalizedPath: string;
      writable: boolean;
      hasExistingDb: boolean;
      isShared: boolean;
      needsAuth?: boolean;
      serverHost?: string;
      error?: string;
    }>('/api/storage/test', {
      method: 'POST',
      body: JSON.stringify({ dataDir }),
    }),
  switchStorageDir: (payload: { dataDir: string; mode?: StorageMode; copyCurrentIfMissing?: boolean }) =>
    request<StorageConfigInfo>('/api/storage/switch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reconnectStorage: () =>
    request<StorageConfigInfo>('/api/storage/reconnect', {
      method: 'POST',
    }),
  authenticateSmbShare: (payload: {
    targetPath?: string;
    username: string;
    password: string;
    rememberInWindows?: boolean;
  }) =>
    request<{
      ok: boolean;
      message: string;
      reconnected: boolean;
      rememberedInWindows: boolean;
      probe: {
        valid: boolean;
        normalizedPath: string;
        writable: boolean;
        hasExistingDb: boolean;
        isShared: boolean;
      };
      storage: StorageConfigInfo;
    }>('/api/storage/smb-connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getStorageHeartbeat: () =>
    request<{
      changed: boolean;
      lastDbMtime: number;
      isShared: boolean;
      branchCount: number;
      sharedOffline: boolean;
      sharedError?: string;
    }>('/api/storage/heartbeat'),

  // Provincial FTP Sync (One-Way Branch Push / HQ Pull)
  getFtpSettings: () =>
    request<{
      settings: FtpSyncSettings;
      agentStatus?: SyncAgentStatusInfo;
      edition: AppEdition;
      editionLocked: boolean;
      canPush: boolean;
      canPull: boolean;
    }>('/api/ftp/settings'),
  getSyncAgentStatus: () => request<SyncAgentStatusInfo>('/api/ftp/agent-status'),
  updateFtpSettings: (payload: {
    host?: string;
    port?: number;
    username?: string;
    password?: string;
    clearPassword?: boolean;
    remoteDir?: string;
    updateRemoteDir?: string;
    secure?: boolean;
    autoSyncEnabled?: boolean;
    autoSyncIntervalMinutes?: number;
    hqNativeBranchCode?: string;
  }) =>
    request<{
      settings: FtpSyncSettings;
      agentStatus?: SyncAgentStatusInfo;
      edition: AppEdition;
      editionLocked: boolean;
      canPush: boolean;
      canPull: boolean;
    }>('/api/ftp/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testFtpConnection: (payload?: {
    host?: string;
    port?: number;
    username?: string;
    password?: string;
    remoteDir?: string;
    secure?: boolean;
  }) =>
    request<{ ok: boolean; message: string }>('/api/ftp/test', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  pushBranchToFtp: (branchId: number) =>
    request<{
      ok: boolean;
      fileName: string;
      branchCode: string;
      branchName: string;
      bytes: number;
      syncedAt: number;
    }>('/api/ftp/push', {
      method: 'POST',
      body: JSON.stringify({ branchId }),
    }),
  listRemoteFtpBranchFiles: () => request<{ files: FtpRemoteBranchFile[] }>('/api/ftp/remote-files'),
  pullBranchesFromFtp: (fileNames?: string[]) =>
    request<{
      ok: boolean;
      filesProcessed: number;
      skippedNativeFiles: string[];
      errors: Array<{ fileName: string; error: string }>;
      report: SyncMergeReport;
      syncedAt: number;
    }>('/api/ftp/pull', {
      method: 'POST',
      body: JSON.stringify({ fileNames }),
    }),

  // FTP App Update Checker & Downloader
  checkFtpUpdate: () => request<AppUpdateCheckResult>('/api/updates/check'),
  downloadFtpUpdate: () =>
    request<{
      ok: boolean;
      version: string;
      fileName: string;
      savedPath: string;
      bytes: number;
      sha256Verified: boolean;
    }>('/api/updates/download', { method: 'POST' }),

  // Provincial HQ Overview & Global Search (supports multi-branch selection)
  getProvincialOverview: (scope: 'ALL' | 'SUBORDINATE' = 'ALL', branchIds?: number[]) => {
    const qs = new URLSearchParams({ scope });
    if (branchIds && branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
    return request<ProvincialOverviewData>(`/api/provincial/overview?${qs.toString()}`);
  },
  searchProvincialAssets: (query: string, branchIds?: number[], scope: 'ALL' | 'SUBORDINATE' = 'ALL') => {
    const qs = new URLSearchParams({ q: query, scope });
    if (branchIds && branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
    return request<{ results: ProvincialGlobalAssetHit[] }>(`/api/provincial/search?${qs.toString()}`);
  },
  getProvincialSpecOptions: (
    scope: 'ALL' | 'SUBORDINATE' = 'ALL',
    branchIds?: number[],
    category?: string
  ) => {
    const qs = new URLSearchParams({ scope });
    if (branchIds && branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
    if (category && category !== 'ALL') qs.set('category', category);
    return request<ProvincialSpecOptions>(`/api/provincial/spec-options?${qs.toString()}`);
  },
  getProvincialSpecStats: (
    scope: 'ALL' | 'SUBORDINATE' = 'ALL',
    branchIds?: number[],
    filter?: ProvincialSpecFilter
  ) => {
    const qs = new URLSearchParams({ scope });
    if (branchIds && branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
    if (filter) {
      for (const [k, v] of Object.entries(filter)) {
        if (v && v !== 'ALL') qs.set(k, v);
      }
    }
    return request<ProvincialSpecStatsResult>(`/api/provincial/spec-stats?${qs.toString()}`);
  },
  downloadProvincialSpecReport: (
    scope: 'ALL' | 'SUBORDINATE' = 'ALL',
    branchIds?: number[],
    filter?: ProvincialSpecFilter
  ) => {
    const qs = new URLSearchParams({ scope });
    if (branchIds && branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
    if (filter) {
      for (const [k, v] of Object.entries(filter)) {
        if (v && v !== 'ALL') qs.set(k, v);
      }
    }
    const suffix = branchIds && branchIds.length > 0 ? `SELECTED_${branchIds.length}` : scope;
    return downloadFile(
      `/api/reports/provincial-spec-excel?${qs.toString()}`,
      `TaminNet_Provincial_TechStats_${suffix}.xlsx`
    );
  },
  downloadProvincialReport: (scope: 'ALL' | 'SUBORDINATE' = 'ALL', branchIds?: number[]) => {
    const qs = new URLSearchParams({ scope });
    if (branchIds && branchIds.length > 0) qs.set('branchIds', branchIds.join(','));
    const suffix = branchIds && branchIds.length > 0 ? `SELECTED_${branchIds.length}` : scope;
    return downloadFile(
      `/api/reports/provincial-excel?${qs.toString()}`,
      `TaminNet_Provincial_Summary_${suffix}.xlsx`
    );
  },
};
