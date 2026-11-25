import type {
  Asset,
  AssetTransfer,
  Branch,
  ConfigOption,
  Consumable,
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
  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export const api = {
  // Branches
  getBranches: () => request<Branch[]>('/api/branches'),
  createBranch: (payload: Omit<Branch, 'id' | 'createdAt'>) =>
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
  downloadEmployeeTemplate: () =>
    downloadFile('/api/employees/template', 'TaminNet-Employees-Template.xlsx'),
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

  // Network Nodes
  getNetworkNodes: (branchId: number) => request<NetworkNode[]>(`/api/network-nodes?branchId=${branchId}`),
  createPatchPanel: (branchId: number, payload: { patchPanel: string; portCount: number; rackLocation: string }) =>
    request<{ patchPanel: string; created: number }>('/api/network-nodes/panel', {
      method: 'POST',
      body: JSON.stringify({ ...payload, branchId }),
    }),
  deletePatchPanel: (branchId: number, panel: string) =>
    request<{ ok: boolean }>(`/api/network-nodes/panel/${encodeURIComponent(panel)}?branchId=${branchId}`, {
      method: 'DELETE',
    }),
  updateNetworkNode: (id: number, payload: Partial<NetworkNode>) =>
    request<NetworkNode>(`/api/network-nodes/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteNetworkNode: (id: number) => request<{ ok: boolean }>(`/api/network-nodes/${id}`, { method: 'DELETE' }),

  // Consumables
  getConsumables: (branchId: number) => request<Consumable[]>(`/api/consumables?branchId=${branchId}`),
  createConsumable: (branchId: number, payload: Partial<Consumable>) =>
    request<Consumable>('/api/consumables', { method: 'POST', body: JSON.stringify({ ...payload, branchId }) }),
  updateConsumable: (id: number, payload: Partial<Consumable>) =>
    request<Consumable>(`/api/consumables/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  adjustConsumable: (id: number, delta: number) =>
    request<Consumable>(`/api/consumables/${id}/adjust`, { method: 'PATCH', body: JSON.stringify({ delta }) }),
  deleteConsumable: (id: number) => request<{ ok: boolean }>(`/api/consumables/${id}`, { method: 'DELETE' }),

  // Config Options
  getConfigOptions: () => request<ConfigOption[]>('/api/config-options'),
  createConfigOption: (payload: { category: string; itemGroup: string; optionValue: string }) =>
    request<ConfigOption>('/api/config-options', { method: 'POST', body: JSON.stringify(payload) }),
  deleteConfigOption: (id: number) => request<{ ok: boolean }>(`/api/config-options/${id}`, { method: 'DELETE' }),
  resetConfigOptions: (category?: string) =>
    request<ConfigOption[]>('/api/config-options/reset', {
      method: 'POST',
      body: JSON.stringify({ category }),
    }),

  // Reports (RTL Excel)
  downloadHandoverReceipt: (branchId: number, employeeId: number, assetIds?: number[], documentNumber?: string) =>
    downloadFile('/api/reports/handover-receipt', `Handover-Receipt-${employeeId}.xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId, employeeId, assetIds, documentNumber }),
    }),
  downloadBranchReport: (branchId: number, branchCode: string) =>
    downloadFile(`/api/reports/branch-excel?branchId=${branchId}`, `TaminNet-Report-${branchCode}.xlsx`),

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
      phone?: { app: string; platform: string; schemaVersion: number; device: string; pinRequired: boolean };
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
