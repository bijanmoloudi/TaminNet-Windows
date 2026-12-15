export type ThemeMode = 'LIGHT' | 'DARK' | 'SYSTEM';

export type ColorThemeKey =
  | 'TAMIN_BLUE'
  | 'EMERALD_GREEN'
  | 'ROYAL_INDIGO'
  | 'WARM_AMBER'
  | 'GRAPHITE_SLATE';

export type FontScaleKey = 'SMALL' | 'STANDARD' | 'LARGE' | 'EXTRA_LARGE';

export type SyncPolicy = 'SMART' | 'PREFER_WINDOWS' | 'PREFER_ANDROID';

export interface AppSettings {
  themeMode: ThemeMode;
  colorTheme: ColorThemeKey;
  fontScale: FontScaleKey;
}

export interface AssetPrefixOption {
  code: string;
  label: string;
  enabled: boolean;
  isCustom?: boolean;
}

export interface Branch {
  id: number;
  branchCode: string;
  branchName: string;
  province: string;
  city: string;
  orgTitle: string;
  itOfficerName: string;
  subnetPrefix: string;
  secondarySubnetPrefix: string;
  secondaryBranchCode?: string;
  extraAssetPrefixes?: AssetPrefixOption[];
  createdAt: number;
  updatedAt?: number;
}

export interface Employee {
  id: number;
  branchId: number;
  fullName: string;
  personnelNumber: string;
  nationalCode: string;
  defaultLocation: string;
  roleTitle: string;
  phoneNumber: string;
  extensionNumber: string;
  createdAt: number;
}

export type LocationType = 'PERSONNEL' | 'TECHNICAL' | 'STORAGE';

export interface LocationItem {
  id: number;
  branchId: number;
  name: string;
  floor: string;
  building: string;
  roomCode: string;
  isStorage: number;
  isDefault: number;
  locationType?: LocationType | '';
}

export interface Asset {
  id: number;
  branchId: number;
  assetCode: string;
  category: string;
  computerType: string;
  brand: string;
  model: string;
  screenSize: string;
  cpuType: string;
  cpuSeries: string;
  ramSize: string;
  storageDetails: string;
  motherboard: string;
  caseName: string;
  powerRating: string;
  serialNumber: string;
  networkNode: string;
  hostName?: string;
  ipAddress: string;
  secondaryIpAddress: string;
  macAddress: string;
  voipExtension: string;
  isNetworkEnabled: number;
  hasAssetTag: boolean;
  status: string;
  currentEmployeeId: number | null;
  currentEmployeeName: string;
  currentLocationName: string;
  assignedDate: number | null;
  lastMaintenanceDate: number | null;
  updatedAt?: number | null;
  notes: string;
}

export interface AssetTransfer {
  id: number;
  branchId: number;
  assetId: number;
  assetCode: string;
  fromEmployeeId: number | null;
  fromEmployeeName: string;
  toEmployeeId: number | null;
  toEmployeeName: string;
  fromLocation: string;
  toLocation: string;
  transferDate: number;
  transferReason: string;
  documentNumber: string;
}

export interface MaintenanceTicket {
  id: number;
  branchId: number;
  ticketNumber: string;
  assetId: number | null;
  assetCode: string;
  assetTitle: string;
  employeeName: string;
  locationName: string;
  issueDescription: string;
  repairType: string;
  repairLocation: string;
  vendorOrServiceCenter: string;
  priority: string;
  status: string;
  sentDate: number;
  returnDate: number | null;
  costAmount: number;
  solutionNotes: string;
}

export interface MaintenanceLog {
  id: number;
  branchId: number;
  assetId: number | null;
  assetCode: string;
  ticketId: number | null;
  ticketNumber: string;
  actionTitle: string;
  statusSnapshot: string;
  technicianName: string;
  partsUsed: string;
  costAmount: number;
  notes: string;
  loggedAt: number;
}

export interface NetworkNode {
  id: number;
  branchId: number;
  patchPanel: string;
  portNumber: number;
  nodeCode: string;
  status: 'idle' | 'active' | 'reserved' | 'faulty';
  connectedAssetId: number | null;
  connectedDeviceTitle: string;
  voipAssetId?: number | null;
  voipDeviceTitle?: string;
  voipExtension?: string;
  voipIpAddress?: string;
  hostName?: string;
  ipAddress: string;
  secondaryIpAddress: string;
  vlan: string;
  switchPort: string;
  locationOrUser: string;
  rackLocation: string;
}

export interface Consumable {
  id: number;
  branchId: number;
  name: string;
  category: string;
  compatibleModel: string;
  quantity: number;
  minThreshold: number;
  unit: string;
  notes: string;
  updatedAt: number;
  lastRestockedAt?: number;
  // Schema v7 serial tracking fields
  serialNumber: string;
  brand: string;
  model: string;
  connectionType: string;
  status: string;
  currentEmployeeId: number | null;
  currentEmployeeName: string;
  currentLocationName: string;
  currentAssetCode: string;
  currentAssetTitle: string;
}

export type ConsumableActionType =
  | 'تحویل به همکار'
  | 'جابجایی بین همکاران'
  | 'عودت به انبار'
  | 'عودت (خراب / اسقاط)';

export interface ConsumableIssue {
  id: number;
  branchId: number;
  consumableId: number | null;
  consumableName: string;
  category: string;
  unit: string;
  quantity: number;
  employeeId: number | null;
  employeeName: string;
  locationName: string;
  assetId: number | null;
  assetCode: string;
  assetTitle: string;
  issuedAt: number;
  notes: string;
  // Schema v7 serial timeline fields
  serialNumber: string;
  actionType: string;
  fromEmployeeName: string;
}

export interface ConfigOption {
  id: number;
  category: string;
  itemGroup: string;
  optionValue: string;
}

export interface BranchBackupSnapshot {
  schemaVersion: number;
  exportedAt: number;
  branch: Omit<Branch, 'id'> & { id?: number };
  locations: Array<
    Omit<LocationItem, 'id' | 'branchId' | 'isStorage' | 'isDefault' | 'locationType'> & {
      isStorage: number | boolean;
      isDefault: number | boolean;
      locationType?: string;
    }
  >;
  employees: Array<Omit<Employee, 'id' | 'branchId'>>;
  assets: Array<Omit<Asset, 'id' | 'branchId' | 'currentEmployeeId' | 'isNetworkEnabled'> & { isNetworkEnabled: number | boolean }>;
  transfers: Array<Omit<AssetTransfer, 'id' | 'branchId' | 'assetId' | 'fromEmployeeId' | 'toEmployeeId'>>;
  tickets: Array<Omit<MaintenanceTicket, 'id' | 'branchId' | 'assetId'>>;
  maintenanceLogs: Array<Omit<MaintenanceLog, 'id' | 'branchId' | 'assetId' | 'ticketId'>>;
  nodes: Array<
    Omit<NetworkNode, 'id' | 'branchId' | 'connectedAssetId' | 'voipAssetId'> & {
      connectedAssetCode?: string;
      voipAssetCode?: string;
    }
  >;
  consumables: Array<Omit<Consumable, 'id' | 'branchId'>>;
  consumableIssues?: Array<Omit<ConsumableIssue, 'id' | 'branchId'>>;
}

export interface TaminNetSyncPackage {
  packageType: 'TAMIN_NET_USB_SYNC' | 'taminnet_sync';
  schemaVersion: 9 | 8 | 7;
  appVersion?: string;
  storageMode?: StorageMode;
  lastDataChangedAt?: number | null;
  exportedAt: number;
  sourcePlatform: 'WINDOWS' | 'ANDROID';
  sourceDevice: string;
  platform?: 'windows' | 'android';
  deviceName?: string;
  branches: BranchBackupSnapshot[];
  configOptions: Array<{ category: string; itemGroup: string; optionValue: string }>;
}

export interface SyncMergeReport {
  branchesMatched?: number;
  branchesCreated?: number;
  branchesSkipped?: number;
  skippedBranchCodes?: string[];
  branchesProcessed?: number;
  branchesAdded?: number;
  locationsAdded: number;
  employeesAdded: number;
  employeesUpdated: number;
  assetsAdded: number;
  assetsUpdated: number;
  nodesUpdated: number;
  nodesAdded?: number;
  ticketsAdded: number;
  ticketsUpdated: number;
  consumablesAdded: number;
  consumablesUpdated: number;
  consumableIssuesAdded?: number;
  transfersAdded?: number;
  maintenanceLogsAdded?: number;
  optionsAdded: number;
}

export interface IpConflict {
  ip: string;
  items: string[];
}

export interface DashboardSummary {
  totalAssets: number;
  activeAssets: number;
  inRepairAssets: number;
  storageAssets: number;
  decommissionedAssets: number;
  totalEmployees: number;
  totalLocations: number;
  openTickets: number;
  totalPorts: number;
  activePorts: number;
  reservedPorts: number;
  lowStockConsumables: number;
  inStockConsumables?: number;
  faultyConsumables?: number;
  ipConflicts: IpConflict[];
  categoryCounts: Array<{ category: string; count: number }>;
  recentTransfers: AssetTransfer[];
  recentTickets: MaintenanceTicket[];
}

export const ASSET_CATEGORIES = [
  'کامپیوتر',
  'مانیتور',
  'چاپگر',
  'اسکنر',
  'فکس',
  'تلفن',
  'موبایل و تبلت',
  'ذخیره‌ساز',
  'نظارتی',
  'شبکه',
  'یو‌پی‌اس',
] as const;

export const COMPUTER_TYPES = [
  'کیس',
  'مینی‌کیس',
  'آل‌این‌وان',
  'تین‌کلاینت',
  'لپ‌تاپ',
  'سرور',
] as const;

export const ASSET_STATUSES = [
  'فعال - تحویل',
  'موجود در انبار',
  'در انتظار تعمیر',
  'در حال تعمیر',
  'اسقاطی',
] as const;

export const CONSUMABLE_STATUSES = [
  'موجود در انبار',
  'تحویل به همکار',
  'خراب / اسقاط',
] as const;

export const CONNECTION_TYPES = ['باسیم', 'بی‌سیم'] as const;

export const ISSUE_ACTION_TYPES = [
  'تحویل به همکار',
  'جابجایی بین همکاران',
  'عودت به انبار',
  'عودت (خراب / اسقاط)',
] as const;

export const TICKET_STATUSES = [
  'در انتظار تعمیر',
  'در حال تعمیر',
  'تکمیل شده',
] as const;

export const TICKET_PRIORITIES = ['عادی', 'فوری', 'حیاتی'] as const;

export type AppEdition = 'BRANCH' | 'HQ' | 'DEV';
export type StorageMode = 'PORTABLE' | 'SHARED_SMB' | 'APPDATA';

export interface StorageConfigInfo {
  dataDir: string;
  dbPath: string;
  configFilePath: string;
  mode: StorageMode;
  isPortable: boolean;
  isShared: boolean;
  hasExistingDb: boolean;
  branchCount: number;
  lastDbMtime: number;
  edition: AppEdition;
  editionLocked: boolean;
  portableDefaultDir: string;
  configuredDataDir: string;
  sharedOffline: boolean;
  sharedError?: string;
  sharedServerHost?: string;
  platform: string;
}

export interface FtpSyncSettings {
  host: string;
  port: number;
  username: string;
  hasPassword: boolean;
  remoteDir: string;
  updateRemoteDir: string;
  secure: boolean;
  autoSyncEnabled: boolean;
  autoSyncIntervalMinutes: number;
  hqNativeBranchCode: string;
  lastSyncAt: number | null;
  lastSyncStatus: 'idle' | 'success' | 'error';
  lastSyncMessage: string;
  lastSyncByBranch: Record<
    string,
    {
      syncedAt: number;
      fileName: string;
      status: 'success' | 'error';
      appVersion?: string;
      storageMode?: StorageMode;
      lastDataChangedAt?: number | null;
    }
  >;
}

export interface AppUpdateCheckResult {
  currentVersion: string;
  edition: AppEdition;
  updateAvailable: boolean;
  mandatoryUpdate: boolean;
  minRequiredVersion?: string;
  latestVersion: string;
  fileName: string;
  releaseDate?: string;
  notes?: string;
  sha256?: string;
  updateRemoteDir: string;
}

export interface SyncAgentStatusInfo {
  configured: boolean;
  lastRunAt: number | null;
  status: 'never' | 'success' | 'skipped' | 'error';
  mode: '' | 'branch' | 'hq';
  message: string;
  filesCount: number;
}

export interface FtpRemoteBranchFile {
  fileName: string;
  branchCode: string;
  size: number;
  modifiedAt: number | null;
  isNativeHqBranch: boolean;
}

export interface ProvincialBranchStat {
  branchId: number;
  branchCode: string;
  branchName: string;
  city: string;
  subnetPrefix: string;
  secondaryBranchCode?: string;
  secondarySubnetPrefix?: string;
  isNativeHq: boolean;
  totalAssets: number;
  activeAssets: number;
  repairAssets: number;
  storageAssets: number;
  totalEmployees: number;
  totalNodes: number;
  activeNodes: number;
  openTickets: number;
  lowStockConsumables: number;
  lastFtpSyncAt: number | null;
  lastDataChangedAt: number | null;
  storageMode?: StorageMode;
  appVersion?: string;
}

export interface ProvincialGlobalAssetHit {
  branchId: number;
  branchCode: string;
  branchName: string;
  assetId: number;
  assetCode: string;
  category: string;
  computerType: string;
  brand: string;
  model: string;
  cpuType?: string;
  ramSize?: string;
  storageDetails?: string;
  screenSize?: string;
  powerRating?: string;
  serialNumber: string;
  ipAddress: string;
  hostName: string;
  status: string;
  currentEmployeeName: string;
  currentLocationName: string;
}

export interface ProvincialSpecFilter {
  category?: string;
  computerType?: string;
  brand?: string;
  cpuType?: string;
  ramSize?: string;
  storageDetails?: string;
  screenSize?: string;
  powerRating?: string;
  status?: string;
}

export interface ProvincialSpecOptions {
  categories: string[];
  computerTypes: string[];
  brands: string[];
  cpuTypes: string[];
  ramSizes: string[];
  storageDetails: string[];
  screenSizes: string[];
  powerRatings: string[];
  statuses: string[];
}

export interface ProvincialSpecBranchRow {
  branchId: number;
  branchCode: string;
  branchName: string;
  isNativeHq: boolean;
  count: number;
  activeCount: number;
  storageCount: number;
  repairCount: number;
}

export interface ProvincialSpecAssetRow {
  branchId: number;
  branchCode: string;
  branchName: string;
  assetId: number;
  assetCode: string;
  category: string;
  computerType: string;
  brand: string;
  model: string;
  cpuType: string;
  ramSize: string;
  storageDetails: string;
  screenSize: string;
  powerRating: string;
  serialNumber: string;
  ipAddress: string;
  status: string;
  currentEmployeeName: string;
  currentLocationName: string;
}

export interface ProvincialSpecStatsResult {
  totalMatched: number;
  activeMatched: number;
  storageMatched: number;
  repairMatched: number;
  matchedBranchCount: number;
  byBranch: ProvincialSpecBranchRow[];
  items: ProvincialSpecAssetRow[];
  itemsTruncated: boolean;
}

export interface ProvincialOverviewData {
  hqNativeBranchCode: string;
  hqAppVersion: string;
  totals: {
    branchCount: number;
    subordinateBranchCount: number;
    totalAssets: number;
    activeAssets: number;
    repairAssets: number;
    storageAssets: number;
    totalEmployees: number;
    totalNodes: number;
    activeNodes: number;
    openTickets: number;
    lowStockConsumables: number;
  };
  categoryTotals: Array<{ category: string; count: number }>;
  branches: ProvincialBranchStat[];
}

export type TransferNodeAction = 'KEEP' | 'RELEASE' | 'MOVE';

export interface AssetTransferPayload {
  toEmployeeId: number | null;
  toEmployeeName: string;
  toLocation: string;
  transferReason: string;
  documentNumber: string;
  status: string;
  transferDate?: number;
  nodeAction?: TransferNodeAction;
  newNetworkNode?: string;
  updateNetworkFields?: boolean;
  ipAddress?: string;
  secondaryIpAddress?: string;
  hostName?: string;
  voipExtension?: string;
  clearNetworkCredentials?: boolean;
  forceReplaceNode?: boolean;
}


export const REPAIR_LOCATIONS = ['درون‌سازمانی', 'برون‌سپاری'] as const;
