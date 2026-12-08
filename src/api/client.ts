import type {
  Asset,
  AssetTransfer,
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
  SyncMergeReport,
  SyncPolicy,
  TaminNetSyncPackage,
} from '../types/taminnet';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body && !(options.body instanceof ArrayBuffer) && !(options.body instanceof Uint8Array)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options?.headers || {}),
    },
  });
  if (!resp.ok) {
    let msg = `خطای سرور (${resp.status})`;
    try {
      const data = await resp.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return resp.json() as Promise<T>;
}

async function downloadFile(url: string, fallbackName: string, options?: RequestInit): Promise<void> {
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
}

export const api = {
  // Branches
  getBranches: () => request<Branch[]>('/api/branches'),
  createBranch: (payload: Omit<Branch, 'id' | 'createdAt'> & { seedStandardLocations?: boolean }) =>
    request<Branch>('/api/branches', { method: 'POST', body: JSON.stringify(payload) }),
  updateBranch: (id: number, payload: Omit<Branch, 'id' | 'createdAt'>) =>
    request<Branch>(`/api/branches/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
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
      `/api/employees/template${branchId ? `?branchId=${branchId}` : ''}`,
      'TaminNet-Employees-Template.xlsx'
    ),
  downloadEmployeeCsvTemplate: () =>
    downloadFile('/api/employees/template-csv', 'TaminNet-Employees-Template.csv'),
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
  createAsset: (branchId: number, payload: Partial<Asset>) =>
    request<Asset>('/api/assets', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateAsset: (id: number, payload: Partial<Asset>) =>
    request<Asset>(`/api/assets/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAsset: (id: number) => request<{ ok: boolean }>(`/api/assets/${id}`, { method: 'DELETE' }),
  transferAsset: (
    id: number,
    payload: {
      toEmployeeId: number | null;
      toEmployeeName: string;
      toLocation: string;
      transferReason: string;
      documentNumber: string;
      status: string;
      transferDate?: number;
    }
  ) => request<Asset>(`/api/assets/${id}/transfer`, { method: 'POST', body: JSON.stringify(payload) }),
  getTransfers: (branchId: number, assetId?: number) =>
    request<AssetTransfer[]>(`/api/transfers?branchId=${branchId}${assetId ? `&assetId=${assetId}` : ''}`),

  // Tickets & Logs
  getTickets: (branchId: number) => request<MaintenanceTicket[]>(`/api/tickets?branchId=${branchId}`),
  createTicket: (branchId: number, payload: Partial<MaintenanceTicket>) =>
    request<MaintenanceTicket>('/api/tickets', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateTicket: (id: number, payload: Partial<MaintenanceTicket> & { partsUsed?: string }) =>
    request<MaintenanceTicket>(`/api/tickets/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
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

  // Reports (All 6 Official RTL A4 .xlsx Reports)
  downloadHandoverReceipt: (branchId: number, employeeId: number, assetIds?: number[], documentNumber?: string) =>
    downloadFile('/api/reports/handover-receipt', `TaminNet_Handover_${employeeId}.xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId, employeeId, assetIds, documentNumber }),
    }),
  downloadAssetsReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/assets-excel?branchId=${branchId}`, `TaminNet_Assets_${branchCode}.xlsx`),
  downloadNetworkReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/network-excel?branchId=${branchId}`, `TaminNet_Network_${branchCode}.xlsx`),
  downloadMaintenanceReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/maintenance-excel?branchId=${branchId}`, `TaminNet_Maintenance_${branchCode}.xlsx`),
  downloadConsumablesReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/consumables-excel?branchId=${branchId}`, `TaminNet_Consumables_${branchCode}.xlsx`),
  downloadConsumableIssuesReport: (branchId: number, branchCode: string, employeeName?: string) => {
    const cleanEmp = employeeName?.trim() || '';
    const qs = cleanEmp ? `&employeeName=${encodeURIComponent(cleanEmp)}` : '';
    const fileTag = cleanEmp ? `${branchCode}_${cleanEmp.replace(/\s+/g, '_')}` : branchCode;
    return downloadFile(
      `/api/reports/consumable-issues-excel?branchId=${branchId}${qs}`,
      `TaminNet_ConsumableIssues_${fileTag}.xlsx`
    );
  },
  downloadBranchReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/branch-excel?branchId=${branchId}`, `TaminNet_Report_${branchCode}.xlsx`),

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
};
