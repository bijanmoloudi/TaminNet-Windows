import os from 'os';
import { APP_VERSION, db, ensureConfigOption, getStorageConfigInfo, seedBranchDefaults } from './database';
import type {
  Asset,
  AssetTransfer,
  Branch,
  BranchBackupSnapshot,
  ConfigOption,
  Consumable,
  Employee,
  LocationItem,
  MaintenanceLog,
  MaintenanceTicket,
  NetworkNode,
  SyncMergeReport,
  SyncPolicy,
  TaminNetSyncPackage,
} from '../src/types/taminnet';
import {
  isDhcpIp,
  isVoipPhoneCategory,
  normalizeAssetCode,
  normalizeHostName,
  normalizeIpValue,
  normalizeSubnetPrefix,
  resolveLocationType,
  sanitizeAssetByCategory,
  supportsDualIp,
  supportsHostName,
  supportsVoipPassThrough,
} from '../src/utils/format';
import { toEnglishDigits } from '../src/utils/jalali';

function normalizeStr(s: unknown): string {
  return String(s ?? '').trim();
}

function stripBranchPrefix(name: string): string {
  return collapseSpaces(name).replace(/^شعبه\s+/, '').trim();
}

function normalizeOptionalSubnet(s: unknown): string {
  const t = normalizeStr(s);
  return t ? normalizeSubnetPrefix(t) : '';
}

function collapseSpaces(s: unknown): string {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}

const GENERAL_CONFIG_CATEGORIES = new Set([
  'JOB_ROLE',
  'RACK',
  'REPAIR_TYPE',
  'REPAIR_VENDOR',
  'TRANSFER_REASON',
  'CONSUMABLE_CAT',
  'CONSUMABLE_UNIT',
]);

function normalizeSyncConfigGroup(category: string, rawGroup: string): string {
  const cat = normalizeStr(category);
  const grp = normalizeStr(rawGroup);
  if (GENERAL_CONFIG_CATEGORIES.has(cat)) {
    if (!grp || grp.toUpperCase() === 'GENERAL' || grp === 'عمومی') {
      return 'ALL';
    }
    return grp;
  }
  if (cat === 'ASSET_SUBTYPE' && grp === 'تجهیزات شبکه') {
    return 'شبکه';
  }
  if (cat === 'BRAND') {
    if (grp === 'تجهیزات شبکه') return 'شبکه';
    if (grp.startsWith('تجهیزات شبکه | ')) {
      return `شبکه | ${grp.slice('تجهیزات شبکه | '.length)}`;
    }
  }
  if (cat === 'MODEL' && grp.includes('|')) {
    return grp
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean)
      .join(' | ');
  }
  return grp || 'ALL';
}

function normalizeSyncRepairLocation(raw: unknown): string {
  const v = collapseSpaces(raw);
  if (v === 'ارسال به بیرون' || v === 'تعمیرگاه مجاز' || v === 'اداره کل استان' || v === 'برون‌سپاری') {
    return 'برون‌سپاری';
  }
  if (v === 'در شعبه' || v === 'داخل شعبه' || v === 'درون‌سازمانی') {
    return 'درون‌سازمانی';
  }
  return v || 'درون‌سازمانی';
}

function normalizeSyncTicketStatus(raw: unknown): string {
  const v = collapseSpaces(raw);
  if (v === 'ثبت شده' || v === 'در حال بررسی' || v === 'ارسال به تعمیرگاه' || v === 'در انتظار قطعه') {
    return 'در انتظار تعمیر';
  }
  if (v === 'تعمیر شده' || v === 'تحویل شده') {
    return 'تکمیل شده';
  }
  return v || 'در انتظار تعمیر';
}

function normalizeSyncConsumableStatus(raw: unknown): string {
  const v = collapseSpaces(raw);
  if (v === 'مصرف‌شده / اسقاط' || v === 'خراب / اسقاط') return 'خراب / اسقاط';
  if (v === 'تحویل به همکار') return 'تحویل به همکار';
  return v || 'موجود در انبار';
}

function normalizeSyncWarehouseLabel(raw: unknown): string {
  const v = collapseSpaces(raw);
  if (v === 'انبار IT' || v === 'انبار آی‌تی') return 'انبار فناوری اطلاعات';
  return v;
}

function normalizeSyncConsumableActionType(raw: unknown): string {
  const v = collapseSpaces(raw);
  if (v === 'تحویل اولیه' || v === 'تحویل به همکار') return 'تحویل به همکار';
  if (v === 'جابجایی همکار' || v === 'جابجایی بین همکاران') return 'جابجایی بین همکاران';
  if (v === 'عودت (خراب / اسقاط)') return 'عودت (خراب / اسقاط)';
  if (v.startsWith('عودت')) return 'عودت به انبار';
  return v || 'تحویل به همکار';
}

function chooseValue<T extends string>(
  localVal: T,
  incomingVal: T,
  preferIncoming: boolean
): T {
  const l = (localVal || '').trim();
  const i = (incomingVal || '').trim();
  if (preferIncoming) {
    return (i || l) as T;
  }
  return (l || i) as T;
}

export function exportBranchSnapshot(branchId: number): BranchBackupSnapshot | null {
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return null;

  const rawLocations = db
    .prepare('SELECT name, floor, building, roomCode, isStorage, locationType, isDefault FROM locations WHERE branchId = ? ORDER BY id')
    .all(branchId) as Array<Omit<LocationItem, 'id' | 'branchId'>>;

  const locations: BranchBackupSnapshot['locations'] = rawLocations.map((l) => ({
    ...l,
    isStorage: Boolean(l.isStorage),
    locationType: resolveLocationType(l).toLowerCase(),
    isDefault: Boolean(l.isDefault),
  }));

  const employees = db
    .prepare(
      'SELECT fullName, personnelNumber, nationalCode, defaultLocation, roleTitle, phoneNumber, extensionNumber, createdAt FROM employees WHERE branchId = ? ORDER BY id'
    )
    .all(branchId) as BranchBackupSnapshot['employees'];

  const rawAssets = db
    .prepare(
      `SELECT assetCode, category, computerType, brand, model, screenSize, cpuType, cpuSeries, ramSize,
              storageDetails, motherboard, caseName, powerRating, serialNumber, networkNode, hostName, ipAddress,
              secondaryIpAddress, macAddress, voipExtension, isNetworkEnabled, hasAssetTag, status, currentEmployeeName,
              currentLocationName, assignedDate, lastMaintenanceDate, updatedAt, notes
       FROM assets WHERE branchId = ? ORDER BY id`
    )
    .all(branchId) as Array<
      Omit<Asset, 'id' | 'branchId' | 'currentEmployeeId' | 'hasAssetTag'> & { hasAssetTag?: boolean | number }
    >;

  const assets: BranchBackupSnapshot['assets'] = rawAssets.map((a) => ({
    ...a,
    isNetworkEnabled: Boolean(a.isNetworkEnabled),
    hasAssetTag: a.hasAssetTag !== 0 && a.hasAssetTag !== false,
    secondaryIpAddress: supportsDualIp(a.category, a.computerType) ? (a.secondaryIpAddress || '') : '',
  }));

  const transfers = db
    .prepare(
      `SELECT assetCode, fromEmployeeName, toEmployeeName, fromLocation, toLocation,
              transferDate, transferReason, documentNumber
       FROM asset_transfers WHERE branchId = ? ORDER BY transferDate ASC, id ASC`
    )
    .all(branchId) as BranchBackupSnapshot['transfers'];

  const tickets = db
    .prepare(
      `SELECT ticketNumber, assetCode, assetTitle, employeeName, locationName, issueDescription,
              repairType, repairLocation, vendorOrServiceCenter, priority, status, sentDate,
              returnDate, costAmount, solutionNotes
       FROM maintenance_tickets WHERE branchId = ? ORDER BY id`
    )
    .all(branchId) as BranchBackupSnapshot['tickets'];

  const maintenanceLogs = db
    .prepare(
      `SELECT assetCode, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed,
              costAmount, notes, loggedAt
       FROM maintenance_logs WHERE branchId = ? ORDER BY loggedAt ASC, id ASC`
    )
    .all(branchId) as BranchBackupSnapshot['maintenanceLogs'];

  const nodes = db
    .prepare(
      `SELECT n.patchPanel, n.portNumber, n.nodeCode, n.status, n.connectedAssetId,
              COALESCE(a.assetCode, '') AS connectedAssetCode,
              n.connectedDeviceTitle,
              COALESCE(v.assetCode, '') AS voipAssetCode,
              COALESCE(n.voipDeviceTitle, '') AS voipDeviceTitle,
              COALESCE(n.voipExtension, '') AS voipExtension,
              COALESCE(n.hostName, a.hostName, '') AS hostName,
              n.ipAddress, n.secondaryIpAddress,
              n.vlan, n.switchPort, n.locationOrUser, n.rackLocation
       FROM network_nodes n
       LEFT JOIN assets a ON a.id = n.connectedAssetId
       LEFT JOIN assets v ON v.id = n.voipAssetId
       WHERE n.branchId = ?
       ORDER BY n.patchPanel, n.portNumber`
    )
    .all(branchId) as BranchBackupSnapshot['nodes'];

  const rawConsumables = db
    .prepare(
      `SELECT name, category, compatibleModel, quantity, minThreshold, unit, notes, updatedAt,
              serialNumber, brand, model, connectionType, status, currentEmployeeId,
              currentEmployeeName, currentLocationName, currentAssetCode, currentAssetTitle
       FROM consumables WHERE branchId = ? ORDER BY id`
    )
    .all(branchId) as Array<Omit<Consumable, 'id' | 'branchId'>>;

  const consumables = rawConsumables.map((c) => ({
    ...c,
    lastRestockedAt: c.updatedAt,
  }));

  const consumableIssues = db
    .prepare(
      `SELECT consumableId, consumableName, category, unit, quantity, employeeId, employeeName,
              locationName, assetId, assetCode, assetTitle, issuedAt, notes,
              serialNumber, actionType, fromEmployeeName
       FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC`
    )
    .all(branchId) as NonNullable<BranchBackupSnapshot['consumableIssues']>;

  let parsedExtraPrefixes: Array<{ code: string; label: string; enabled: boolean; isCustom?: boolean }> = [];
  try {
    const rawExtra = (branch as unknown as { extraAssetPrefixes?: string }).extraAssetPrefixes;
    if (typeof rawExtra === 'string' && rawExtra.trim()) {
      const parsed = JSON.parse(rawExtra);
      if (Array.isArray(parsed)) parsedExtraPrefixes = parsed;
    }
  } catch {
    parsedExtraPrefixes = [];
  }

  return {
    schemaVersion: 9,
    exportedAt: Date.now(),
    branch: {
      branchCode: branch.branchCode,
      branchName: branch.branchName,
      province: branch.province || 'یزد',
      city: branch.city,
      orgTitle: branch.orgTitle,
      itOfficerName: branch.itOfficerName,
      subnetPrefix: branch.subnetPrefix,
      secondarySubnetPrefix: branch.secondarySubnetPrefix || '',
      secondaryBranchCode: branch.secondaryBranchCode || '',
      extraAssetPrefixes: parsedExtraPrefixes,
      createdAt: branch.createdAt,
      updatedAt: Number(branch.updatedAt) || Number(branch.createdAt) || Date.now(),
    },
    locations,
    employees,
    assets,
    transfers,
    tickets,
    maintenanceLogs,
    nodes,
    consumables,
    consumableIssues,
  };
}

export function computeBranchLastDataChangedAt(branchId: number): number | null {
  const candidates: number[] = [];
  const collectMax = (sql: string) => {
    try {
      const row = db.prepare(sql).get(branchId) as { ts?: number | null } | undefined;
      const val = Number(row?.ts ?? 0);
      if (Number.isFinite(val) && val > 1577836800000) {
        candidates.push(val);
      }
    } catch {
      // ignore missing column or table
    }
  };
  collectMax('SELECT MAX(updatedAt) as ts FROM assets WHERE branchId = ?');
  collectMax('SELECT MAX(createdAt) as ts FROM employees WHERE branchId = ?');
  collectMax('SELECT MAX(transferDate) as ts FROM asset_transfers WHERE branchId = ?');
  collectMax('SELECT MAX(updatedAt) as ts FROM consumables WHERE branchId = ?');
  collectMax('SELECT MAX(issuedAt) as ts FROM consumable_issues WHERE branchId = ?');
  collectMax('SELECT createdAt as ts FROM branches WHERE id = ?');
  collectMax('SELECT updatedAt as ts FROM branches WHERE id = ?');
  if (candidates.length === 0) return null;
  return Math.max(...candidates);
}

export function exportFullSyncPackage(branchId?: number): TaminNetSyncPackage {
  const branchRows = branchId
    ? (db.prepare('SELECT id FROM branches WHERE id = ?').all(branchId) as Array<{ id: number }>)
    : (db.prepare('SELECT id FROM branches ORDER BY id').all() as Array<{ id: number }>);

  const branches: BranchBackupSnapshot[] = [];
  let maxDataChangedAt: number | null = null;
  for (const row of branchRows) {
    const snap = exportBranchSnapshot(row.id);
    if (snap) branches.push(snap);
    const branchTs = computeBranchLastDataChangedAt(row.id);
    if (branchTs && (!maxDataChangedAt || branchTs > maxDataChangedAt)) {
      maxDataChangedAt = branchTs;
    }
  }

  const configOptions = db
    .prepare('SELECT category, itemGroup, optionValue FROM config_options ORDER BY category, itemGroup, optionValue')
    .all() as Array<{ category: string; itemGroup: string; optionValue: string }>;

  const storageInfo = getStorageConfigInfo();
  const deviceName = os.hostname() || 'Windows-PC';
  return {
    packageType: 'TAMIN_NET_USB_SYNC',
    schemaVersion: 9,
    appVersion: APP_VERSION,
    storageMode: storageInfo.isShared ? 'SHARED_SMB' : storageInfo.mode,
    lastDataChangedAt: maxDataChangedAt,
    exportedAt: Date.now(),
    sourcePlatform: 'WINDOWS',
    sourceDevice: deviceName,
    platform: 'windows',
    deviceName,
    branches,
    configOptions,
  };
}

export interface SyncMergeOptions {
  /**
   * In BRANCH edition, once this database already contains its own branch,
   * skip any incoming branch snapshots that do not match an existing branch.
   * This lets a single IT officer carry multiple branches on one phone while
   * syncing safely with each branch's isolated Server 16 database.
   */
  restrictToExistingBranches?: boolean;
}

/**
 * Deterministic Smart Merge supporting both TaminNetSyncPackage (multi-branch)
 * and BranchBackupSnapshot (single-branch).
 */
export function mergeSyncPayload(
  rawPayload: unknown,
  policy: SyncPolicy = 'SMART',
  options?: SyncMergeOptions
): SyncMergeReport {
  const skippedBranchCodes: string[] = [];
  const report: Required<
    Omit<SyncMergeReport, 'branchesProcessed' | 'branchesAdded' | 'nodesAdded' | 'skippedBranchCodes'>
  > & { skippedBranchCodes: string[] } = {
    branchesMatched: 0,
    branchesCreated: 0,
    branchesSkipped: 0,
    skippedBranchCodes,
    locationsAdded: 0,
    employeesAdded: 0,
    employeesUpdated: 0,
    assetsAdded: 0,
    assetsUpdated: 0,
    nodesUpdated: 0,
    ticketsAdded: 0,
    ticketsUpdated: 0,
    consumablesAdded: 0,
    consumablesUpdated: 0,
    consumableIssuesAdded: 0,
    transfersAdded: 0,
    maintenanceLogsAdded: 0,
    optionsAdded: 0,
  };

  if (!rawPayload || typeof rawPayload !== 'object') {
    throw new Error('ساختار فایل همگام‌سازی معتبر نیست.');
  }

  let obj = rawPayload as Record<string, unknown>;
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.branches) && !obj.branch) {
    obj = obj.data as Record<string, unknown>;
  }
  let snapshots: BranchBackupSnapshot[] = [];
  let incomingOptions: Array<{ category: string; itemGroup: string; optionValue: string }> = [];

  if (Array.isArray(obj.branches)) {
    snapshots = obj.branches as BranchBackupSnapshot[];
    if (Array.isArray(obj.configOptions)) {
      incomingOptions = obj.configOptions as Array<{ category: string; itemGroup: string; optionValue: string }>;
    }
  } else if (obj.branch && typeof obj.branch === 'object') {
    // Single-branch BranchBackupSnapshot compatibility
    snapshots = [obj as unknown as BranchBackupSnapshot];
  } else {
    throw new Error('فایل انتخاب‌شده قالب استاندارد تأمین نت (Schema v7/v8/v9) را ندارد.');
  }

  // Incoming wins on conflict if PREFER_ANDROID (since this server is Windows)
  const incomingAlwaysWins = policy === 'PREFER_ANDROID';
  const localAlwaysWins = policy === 'PREFER_WINDOWS';

  const findExistingBranch = (code: string, name: string): Branch | undefined => {
    let existingBranch: Branch | undefined;
    if (code) {
      existingBranch = db.prepare('SELECT * FROM branches WHERE branchCode = ?').get(code) as Branch | undefined;
      if (!existingBranch) {
        const allBranches = db.prepare('SELECT * FROM branches').all() as Branch[];
        existingBranch = allBranches.find((br) => toEnglishDigits(normalizeStr(br.branchCode)) === code);
      }
    }
    if (!existingBranch && name) {
      existingBranch = db.prepare('SELECT * FROM branches WHERE TRIM(branchName) = ?').get(name) as Branch | undefined;
      if (!existingBranch) {
        const strippedInc = stripBranchPrefix(name);
        const allBranches = db.prepare('SELECT * FROM branches').all() as Branch[];
        existingBranch = allBranches.find((br) => stripBranchPrefix(br.branchName) === strippedInc);
      }
    }
    return existingBranch;
  };

  const tx = db.transaction(() => {
    const existingBranchCount =
      (db.prepare('SELECT COUNT(*) as c FROM branches').get() as { c?: number } | undefined)?.c ?? 0;
    const restrictToExisting = Boolean(options?.restrictToExistingBranches && existingBranchCount > 0);

    // Pre-check whether at least one snapshot will be accepted before merging global config options
    const hasAnyAcceptedSnapshot =
      !restrictToExisting ||
      snapshots.length === 0 ||
      snapshots.some((snap) => {
        if (!snap || !snap.branch) return false;
        const code = toEnglishDigits(normalizeStr(snap.branch.branchCode));
        const name = collapseSpaces(snap.branch.branchName);
        if (!name && !code) return false;
        return Boolean(findExistingBranch(code, name));
      });

    // 1. Merge config options without duplicates (normalizing GENERAL/عمومی -> ALL & MODEL pipe spacing)
    if (hasAnyAcceptedSnapshot) {
      for (const opt of incomingOptions) {
        if (opt && opt.category && opt.optionValue) {
          const cleanCat = normalizeStr(opt.category);
          const cleanGroup = normalizeSyncConfigGroup(cleanCat, normalizeStr(opt.itemGroup || 'ALL'));
          const rawVal = normalizeStr(opt.optionValue);
          const cleanVal = cleanCat === 'ASSET_CATEGORY' && rawVal === 'تجهیزات شبکه' ? 'شبکه' : rawVal;
          if (ensureConfigOption(cleanCat, cleanGroup, cleanVal)) {
            report.optionsAdded++;
          }
        }
      }
    }

    // 2. Merge each branch snapshot
    for (const snap of snapshots) {
      if (!snap || !snap.branch) continue;
      const b = snap.branch;
      const code = toEnglishDigits(normalizeStr(b.branchCode));
      const name = collapseSpaces(b.branchName);
      if (!name && !code) continue;

      const existingBranch = findExistingBranch(code, name);

      if (!existingBranch && restrictToExisting) {
        report.branchesSkipped++;
        const label = code || name;
        if (label && !skippedBranchCodes.includes(label)) {
          skippedBranchCodes.push(label);
        }
        continue;
      }

      const normalizePrefixItem = (
        raw: unknown
      ): { code: string; label: string; enabled: boolean; isCustom?: boolean } | null => {
        if (!raw || typeof raw !== 'object') return null;
        const obj = raw as { code?: unknown; label?: unknown; enabled?: unknown; isCustom?: unknown };
        const digits = toEnglishDigits(String(obj.code ?? '')).replace(/\D/g, '');
        if (digits.length !== 4) return null;
        const label = normalizeStr(String(obj.label ?? '')) || `کد ${digits}`;
        const enabled = obj.enabled !== false && obj.enabled !== 0 && obj.enabled !== 'false';
        const out: { code: string; label: string; enabled: boolean; isCustom?: boolean } = {
          code: digits,
          label,
          enabled,
        };
        if (obj.isCustom) out.isCustom = true;
        return out;
      };

      const incomingPrefixesRaw = (b as { extraAssetPrefixes?: unknown }).extraAssetPrefixes;
      const incomingPrefixes = Array.isArray(incomingPrefixesRaw)
        ? incomingPrefixesRaw
            .map(normalizePrefixItem)
            .filter((p): p is { code: string; label: string; enabled: boolean; isCustom?: boolean } => p !== null)
        : [];
      const incomingCreatedAt = Number(b.createdAt) || Date.now();
      const incomingUpdatedAt = Number((b as { updatedAt?: unknown }).updatedAt) || incomingCreatedAt;

      let branchId: number;
      if (!existingBranch) {
        const res = db
          .prepare(
            `INSERT INTO branches (branchCode, branchName, province, city, orgTitle, itOfficerName, subnetPrefix, secondarySubnetPrefix, secondaryBranchCode, extraAssetPrefixes, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            name || `شعبه ${code}`,
            normalizeStr(b.province) || 'یزد',
            normalizeStr(b.city),
            normalizeStr(b.orgTitle) || 'سازمان تأمین اجتماعی',
            normalizeStr(b.itOfficerName),
            normalizeStr(b.subnetPrefix) || '172.31.',
            normalizeOptionalSubnet(b.secondarySubnetPrefix),
            normalizeStr((b as { secondaryBranchCode?: string }).secondaryBranchCode),
            JSON.stringify(incomingPrefixes),
            incomingCreatedAt,
            incomingUpdatedAt
          );
        branchId = Number(res.lastInsertRowid);
        seedBranchDefaults(branchId);
        report.branchesCreated++;
      } else {
        branchId = existingBranch.id;
        report.branchesMatched++;
        const preferInc = incomingAlwaysWins;
        const localUpdatedAt = Number(existingBranch.updatedAt) || Number(existingBranch.createdAt) || 0;
        const nextBranchCode = chooseValue(existingBranch.branchCode, code, preferInc);
        const nextSecondaryBranchCode = chooseValue(
          existingBranch.secondaryBranchCode || '',
          normalizeStr((b as { secondaryBranchCode?: string }).secondaryBranchCode),
          preferInc
        );
        const lockedCodes = new Set<string>(['8670']);
        const normPrimary = toEnglishDigits(nextBranchCode).replace(/\D/g, '');
        if (normPrimary.length === 4) lockedCodes.add(normPrimary);
        const normSecondary = toEnglishDigits(nextSecondaryBranchCode).replace(/\D/g, '');
        if (normSecondary.length === 4) lockedCodes.add(normSecondary);

        let existingPrefixes: Array<{ code: string; label: string; enabled: boolean; isCustom?: boolean }> = [];
        try {
          const rawEx = (existingBranch as unknown as { extraAssetPrefixes?: string }).extraAssetPrefixes;
          if (typeof rawEx === 'string' && rawEx.trim()) {
            const parsed = JSON.parse(rawEx);
            if (Array.isArray(parsed)) {
              existingPrefixes = parsed
                .map(normalizePrefixItem)
                .filter(
                  (p): p is { code: string; label: string; enabled: boolean; isCustom?: boolean } =>
                    p !== null && !lockedCodes.has(p.code)
                );
            }
          }
        } catch {
          existingPrefixes = [];
        }
        const cleanIncomingPrefixes = incomingPrefixes.filter((p) => !lockedCodes.has(p.code));
        const incomingPrefixesNewer = incomingAlwaysWins || (!localAlwaysWins && incomingUpdatedAt > localUpdatedAt);
        const mergedByCode = new Map<string, { code: string; label: string; enabled: boolean; isCustom?: boolean }>();
        if (incomingPrefixesNewer) {
          for (const p of existingPrefixes) mergedByCode.set(p.code, p);
          for (const p of cleanIncomingPrefixes) mergedByCode.set(p.code, p);
        } else {
          for (const p of cleanIncomingPrefixes) mergedByCode.set(p.code, p);
          for (const p of existingPrefixes) mergedByCode.set(p.code, p);
        }
        const mergedPrefixes = Array.from(mergedByCode.values());
        const nextBranchUpdatedAt = Math.max(localUpdatedAt, incomingUpdatedAt) || Date.now();

        db.prepare(
          `UPDATE branches SET branchCode = ?, branchName = ?, province = ?, city = ?, orgTitle = ?, itOfficerName = ?, subnetPrefix = ?, secondarySubnetPrefix = ?, secondaryBranchCode = ?, extraAssetPrefixes = ?, updatedAt = ?
           WHERE id = ?`
        ).run(
          nextBranchCode,
          chooseValue(existingBranch.branchName, name, preferInc),
          chooseValue(existingBranch.province, normalizeStr(b.province), preferInc),
          chooseValue(existingBranch.city, normalizeStr(b.city), preferInc),
          chooseValue(existingBranch.orgTitle, normalizeStr(b.orgTitle), preferInc),
          chooseValue(existingBranch.itOfficerName, normalizeStr(b.itOfficerName), preferInc),
          chooseValue(existingBranch.subnetPrefix, normalizeStr(b.subnetPrefix), preferInc),
          chooseValue(
            existingBranch.secondarySubnetPrefix || '',
            normalizeOptionalSubnet(b.secondarySubnetPrefix),
            preferInc
          ),
          nextSecondaryBranchCode,
          JSON.stringify(mergedPrefixes),
          nextBranchUpdatedAt,
          branchId
        );
      }

      // 2a. Locations (match by trimmed/collapsed name)
      const localLocations = db.prepare('SELECT * FROM locations WHERE branchId = ?').all(branchId) as LocationItem[];
      const locByName = new Map<string, LocationItem>();
      for (const l of localLocations) {
        locByName.set(collapseSpaces(l.name), l);
      }
      for (const incLoc of snap.locations || []) {
        const locName = collapseSpaces(incLoc.name);
        if (!locName) continue;
        const resolvedType = resolveLocationType({
          name: locName,
          isStorage: incLoc.isStorage,
          locationType: incLoc.locationType,
        });
        const isStorageInt = resolvedType === 'STORAGE' || incLoc.isStorage ? 1 : 0;
        if (!locByName.has(locName)) {
          const res = db
            .prepare(
              'INSERT INTO locations (branchId, name, floor, building, roomCode, isStorage, locationType, isDefault) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )
            .run(
              branchId,
              locName,
              normalizeStr(incLoc.floor) || 'همکف',
              normalizeStr(incLoc.building),
              normalizeStr(incLoc.roomCode),
              isStorageInt,
              resolvedType,
              incLoc.isDefault ? 1 : 0
            );
          locByName.set(locName, {
            id: Number(res.lastInsertRowid),
            branchId,
            name: locName,
            floor: normalizeStr(incLoc.floor) || 'همکف',
            building: normalizeStr(incLoc.building),
            roomCode: normalizeStr(incLoc.roomCode),
            isStorage: isStorageInt,
            locationType: resolvedType,
            isDefault: incLoc.isDefault ? 1 : 0,
          });
          report.locationsAdded++;
        } else if (incLoc.locationType) {
          const existingLoc = locByName.get(locName)!;
          if (!existingLoc.locationType || incomingAlwaysWins) {
            db.prepare('UPDATE locations SET locationType = ?, isStorage = ? WHERE id = ?').run(
              resolvedType,
              isStorageInt,
              existingLoc.id
            );
          }
        }
      }

      // 2b. Employees (match personnelNumber -> nationalCode -> fullName)
      const localEmps = db.prepare('SELECT * FROM employees WHERE branchId = ?').all(branchId) as Employee[];
      const empByPers = new Map<string, Employee>();
      const empByNat = new Map<string, Employee>();
      const empByName = new Map<string, Employee>();
      const indexEmp = (e: Employee) => {
        if (e.personnelNumber.trim()) empByPers.set(e.personnelNumber.trim(), e);
        if (e.nationalCode.trim()) empByNat.set(e.nationalCode.trim(), e);
        if (e.fullName.trim()) empByName.set(collapseSpaces(e.fullName), e);
      };
      localEmps.forEach(indexEmp);

      for (const incEmp of snap.employees || []) {
        const fullName = collapseSpaces(incEmp.fullName);
        if (!fullName) continue;
        const pNum = normalizeStr(incEmp.personnelNumber);
        const nCode = normalizeStr(incEmp.nationalCode);
        const existing =
          (pNum ? empByPers.get(pNum) : undefined) ||
          (nCode ? empByNat.get(nCode) : undefined) ||
          empByName.get(fullName);

        if (!existing) {
          const res = db
            .prepare(
              `INSERT INTO employees (branchId, fullName, personnelNumber, nationalCode, defaultLocation, roleTitle, phoneNumber, extensionNumber, createdAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              branchId,
              fullName,
              pNum,
              nCode,
              normalizeStr(incEmp.defaultLocation),
              normalizeStr(incEmp.roleTitle),
              normalizeStr(incEmp.phoneNumber),
              normalizeStr(incEmp.extensionNumber),
              Number(incEmp.createdAt) || Date.now()
            );
          const created: Employee = {
            id: Number(res.lastInsertRowid),
            branchId,
            fullName,
            personnelNumber: pNum,
            nationalCode: nCode,
            defaultLocation: normalizeStr(incEmp.defaultLocation),
            roleTitle: normalizeStr(incEmp.roleTitle),
            phoneNumber: normalizeStr(incEmp.phoneNumber),
            extensionNumber: normalizeStr(incEmp.extensionNumber),
            createdAt: Number(incEmp.createdAt) || Date.now(),
          };
          indexEmp(created);
          report.employeesAdded++;
        } else {
          const preferInc = incomingAlwaysWins;
          const incRole = normalizeStr(incEmp.roleTitle);
          const localRole = normalizeStr(existing.roleTitle);
          const shouldFillDefaultRole =
            !localAlwaysWins && (!localRole || localRole === 'کارشناس اداری') && Boolean(incRole);

          const prevFullName = existing.fullName;
          const nextFullName = chooseValue(existing.fullName, fullName, preferInc);
          const nextPNum = chooseValue(existing.personnelNumber, pNum, preferInc);
          const nextNCode = chooseValue(existing.nationalCode, nCode, preferInc);
          const nextLoc = chooseValue(existing.defaultLocation, normalizeStr(incEmp.defaultLocation), preferInc);
          const nextRole = shouldFillDefaultRole ? incRole : chooseValue(existing.roleTitle, incRole, preferInc);
          const nextPhone = chooseValue(existing.phoneNumber, normalizeStr(incEmp.phoneNumber), preferInc);
          const nextExt = chooseValue(existing.extensionNumber, normalizeStr(incEmp.extensionNumber), preferInc);

          const changed =
            nextFullName !== existing.fullName ||
            nextPNum !== existing.personnelNumber ||
            nextNCode !== existing.nationalCode ||
            nextLoc !== existing.defaultLocation ||
            nextRole !== existing.roleTitle ||
            nextPhone !== existing.phoneNumber ||
            nextExt !== existing.extensionNumber;

          if (changed) {
            db.prepare(
              `UPDATE employees SET fullName=?, personnelNumber=?, nationalCode=?, defaultLocation=?, roleTitle=?, phoneNumber=?, extensionNumber=? WHERE id=?`
            ).run(nextFullName, nextPNum, nextNCode, nextLoc, nextRole, nextPhone, nextExt, existing.id);

            if (prevFullName !== nextFullName) {
              db.prepare('UPDATE assets SET currentEmployeeName = ? WHERE currentEmployeeId = ?').run(
                nextFullName,
                existing.id
              );
              db.prepare('UPDATE consumables SET currentEmployeeName = ? WHERE currentEmployeeId = ?').run(
                nextFullName,
                existing.id
              );
              const linkedNodes = db
                .prepare(
                  `SELECT n.id, n.locationOrUser FROM network_nodes n
                   JOIN assets a ON a.id = n.connectedAssetId
                   WHERE a.currentEmployeeId = ?`
                )
                .all(existing.id) as Array<{ id: number; locationOrUser: string }>;
              for (const node of linkedNodes) {
                if (node.locationOrUser && node.locationOrUser.includes(prevFullName)) {
                  db.prepare('UPDATE network_nodes SET locationOrUser = ? WHERE id = ?').run(
                    node.locationOrUser.replace(prevFullName, nextFullName),
                    node.id
                  );
                }
              }
            }

            existing.fullName = nextFullName;
            existing.personnelNumber = nextPNum;
            existing.nationalCode = nextNCode;
            existing.defaultLocation = nextLoc;
            existing.roleTitle = nextRole;
            existing.phoneNumber = nextPhone;
            existing.extensionNumber = nextExt;
            indexEmp(existing);
            report.employeesUpdated++;
          }
        }
      }

      // 2c. Assets (match by normalized assetCode)
      const localAssets = db.prepare('SELECT * FROM assets WHERE branchId = ?').all(branchId) as Asset[];
      const assetByCode = new Map<string, Asset>();
      for (const a of localAssets) {
        assetByCode.set(normalizeAssetCode(a.assetCode), a);
      }

      for (const rawIncAsset of snap.assets || []) {
        const incAsset = sanitizeAssetByCategory({
          ...rawIncAsset,
          isNetworkEnabled: rawIncAsset.isNetworkEnabled ? 1 : 0,
        });
        const codeKey = normalizeAssetCode(incAsset.assetCode || '');
        if (!codeKey) continue;

        const rawTag = (rawIncAsset as { hasAssetTag?: unknown }).hasAssetTag;
        const parsedHasTag =
          typeof rawTag === 'boolean'
            ? rawTag
            : typeof rawTag === 'number'
              ? rawTag !== 0
              : !codeKey.toUpperCase().startsWith('NT-');
        const incCat = normalizeStr(incAsset.category) || 'کامپیوتر';
        const incSub = normalizeStr(incAsset.computerType);
        const incSecIp = supportsDualIp(incCat, incSub) ? normalizeStr(incAsset.secondaryIpAddress) : '';

        const empMatch = incAsset.currentEmployeeName
          ? empByName.get(collapseSpaces(incAsset.currentEmployeeName))
          : undefined;
        const existing = assetByCode.get(codeKey);

        if (!existing) {
          const initialUpdatedAt =
            Number(incAsset.updatedAt || 0) ||
            Math.max(Number(incAsset.assignedDate || 0), Number(incAsset.lastMaintenanceDate || 0)) ||
            Date.now();
          const incHostName = supportsHostName(incCat, incSub) ? normalizeHostName(incAsset.hostName) : '';
          const res = db
            .prepare(
              `INSERT INTO assets (
                branchId, assetCode, category, computerType, brand, model, screenSize,
                cpuType, cpuSeries, ramSize, storageDetails, motherboard, caseName, powerRating,
                serialNumber, networkNode, hostName, ipAddress, secondaryIpAddress, macAddress, voipExtension, isNetworkEnabled, hasAssetTag,
                status, currentEmployeeId, currentEmployeeName, currentLocationName,
                assignedDate, lastMaintenanceDate, updatedAt, notes
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              branchId,
              codeKey,
              incCat,
              incSub,
              normalizeStr(incAsset.brand),
              normalizeStr(incAsset.model),
              normalizeStr(incAsset.screenSize),
              normalizeStr(incAsset.cpuType),
              normalizeStr(incAsset.cpuSeries),
              normalizeStr(incAsset.ramSize),
              normalizeStr(incAsset.storageDetails),
              normalizeStr(incAsset.motherboard),
              normalizeStr(incAsset.caseName),
              normalizeStr(incAsset.powerRating),
              normalizeStr(incAsset.serialNumber),
              normalizeStr(incAsset.networkNode),
              incHostName,
              normalizeIpValue(incAsset.ipAddress),
              incSecIp,
              normalizeStr(incAsset.macAddress),
              normalizeStr(incAsset.voipExtension),
              incAsset.isNetworkEnabled ? 1 : 0,
              parsedHasTag ? 1 : 0,
              normalizeStr(incAsset.status) || (normalizeStr(incAsset.currentEmployeeName) ? 'فعال - تحویل' : 'موجود در انبار'),
              empMatch ? empMatch.id : null,
              normalizeStr(incAsset.currentEmployeeName),
              normalizeStr(incAsset.currentLocationName),
              incAsset.assignedDate ?? null,
              incAsset.lastMaintenanceDate ?? null,
              initialUpdatedAt,
              normalizeStr(incAsset.notes)
            );
          const inserted = db.prepare('SELECT * FROM assets WHERE id = ?').get(Number(res.lastInsertRowid)) as Asset;
          assetByCode.set(codeKey, inserted);
          report.assetsAdded++;
        } else {
          const localFresh = Math.max(
            Number(existing.updatedAt || 0),
            Number(existing.assignedDate || 0),
            Number(existing.lastMaintenanceDate || 0)
          );
          const incFresh = Math.max(
            Number(incAsset.updatedAt || 0),
            Number(incAsset.assignedDate || 0),
            Number(incAsset.lastMaintenanceDate || 0)
          );
          const preferInc = incomingAlwaysWins || (!localAlwaysWins && incFresh > localFresh);
          const incStatusStr = normalizeStr(incAsset.status);
          const incReturnedOrScrap = incStatusStr.includes('انبار') || incStatusStr.includes('اسقاط');
          const incEmpStr = normalizeStr(incAsset.currentEmployeeName);
          const incLocStr = normalizeStr(incAsset.currentLocationName);
          const incNodeStr = normalizeStr(incAsset.networkNode);
          const incIpStr = normalizeStr(incAsset.ipAddress);
          const incNetEnabled = Boolean(incAsset.isNetworkEnabled);

          const nextIsNet = preferInc
            ? (incNetEnabled ? 1 : 0)
            : (existing.isNetworkEnabled || (incNetEnabled ? 1 : 0));
          const existingHasTag = (existing.hasAssetTag as unknown) !== 0 && existing.hasAssetTag !== false;
          const nextHasTag = preferInc ? parsedHasTag : existingHasTag;

          // When incoming record is preferred (newer in SMART or PREFER_ANDROID), honor explicit clears
          // such as returning an asset to warehouse, unassigning an employee, or clearing network fields.
          const resolvedEmpName = preferInc
            ? (incReturnedOrScrap ? '' : incEmpStr)
            : chooseValue(existing.currentEmployeeName, incEmpStr, false);
          const resolvedLocName = preferInc
            ? (incLocStr || (incReturnedOrScrap ? '' : existing.currentLocationName))
            : chooseValue(existing.currentLocationName, incLocStr, false);
          const resolvedNode = preferInc
            ? (nextIsNet ? incNodeStr : '')
            : chooseValue(existing.networkNode, incNodeStr, false);
          const resolvedIp = preferInc
            ? (nextIsNet ? incIpStr : '')
            : chooseValue(existing.ipAddress, incIpStr, false);
          const resolvedSecIp = preferInc
            ? (nextIsNet ? incSecIp : '')
            : chooseValue(existing.secondaryIpAddress || '', incSecIp, false);
          const resolvedHostName = preferInc
            ? (nextIsNet ? normalizeHostName(incAsset.hostName) : '')
            : chooseValue(existing.hostName || '', normalizeHostName(incAsset.hostName), false);
          const resolvedMac = preferInc
            ? (nextIsNet ? normalizeStr(incAsset.macAddress) : '')
            : chooseValue(existing.macAddress, normalizeStr(incAsset.macAddress), false);
          const resolvedVoipExt = preferInc
            ? (nextIsNet ? normalizeStr(incAsset.voipExtension) : '')
            : chooseValue(existing.voipExtension, normalizeStr(incAsset.voipExtension), false);

          const merged = sanitizeAssetByCategory({
            category: chooseValue(existing.category, normalizeStr(incAsset.category), preferInc),
            computerType: chooseValue(existing.computerType, normalizeStr(incAsset.computerType), preferInc),
            brand: chooseValue(existing.brand, normalizeStr(incAsset.brand), preferInc),
            model: chooseValue(existing.model, normalizeStr(incAsset.model), preferInc),
            screenSize: chooseValue(existing.screenSize, normalizeStr(incAsset.screenSize), preferInc),
            cpuType: chooseValue(existing.cpuType, normalizeStr(incAsset.cpuType), preferInc),
            cpuSeries: chooseValue(existing.cpuSeries, normalizeStr(incAsset.cpuSeries), preferInc),
            ramSize: chooseValue(existing.ramSize, normalizeStr(incAsset.ramSize), preferInc),
            storageDetails: chooseValue(existing.storageDetails, normalizeStr(incAsset.storageDetails), preferInc),
            motherboard: chooseValue(existing.motherboard, normalizeStr(incAsset.motherboard), preferInc),
            caseName: chooseValue(existing.caseName, normalizeStr(incAsset.caseName), preferInc),
            powerRating: chooseValue(existing.powerRating, normalizeStr(incAsset.powerRating), preferInc),
            serialNumber: chooseValue(existing.serialNumber, normalizeStr(incAsset.serialNumber), preferInc),
            networkNode: resolvedNode,
            hostName: resolvedHostName,
            ipAddress: resolvedIp,
            secondaryIpAddress: resolvedSecIp,
            macAddress: resolvedMac,
            voipExtension: resolvedVoipExt,
            isNetworkEnabled: nextIsNet,
            status: chooseValue(existing.status, incStatusStr, preferInc),
            currentEmployeeName: resolvedEmpName,
            currentLocationName: resolvedLocName,
            notes: chooseValue(existing.notes, normalizeStr(incAsset.notes), preferInc),
          });
          const nextAssigned = preferInc
            ? (incReturnedOrScrap ? null : (incAsset.assignedDate ?? existing.assignedDate))
            : (existing.assignedDate ?? incAsset.assignedDate ?? null);
          const nextMaint = Math.max(existing.lastMaintenanceDate || 0, incAsset.lastMaintenanceDate || 0) || null;
          const nextEmpId = merged.currentEmployeeName
            ? (empByName.get(collapseSpaces(merged.currentEmployeeName))?.id ?? existing.currentEmployeeId)
            : null;
          const nextSecIp = supportsDualIp(merged.category || 'کامپیوتر', merged.computerType || '')
            ? (merged.secondaryIpAddress || '')
            : '';
          const nextHostName = supportsHostName(merged.category || 'کامپیوتر', merged.computerType || '')
            ? normalizeHostName(merged.hostName)
            : '';

          const nextUpdatedAt = Math.max(Number(existing.updatedAt || 0), Number(incAsset.updatedAt || 0)) || Date.now();

          const changed =
            merged.category !== existing.category ||
            merged.computerType !== existing.computerType ||
            merged.brand !== existing.brand ||
            merged.model !== existing.model ||
            merged.screenSize !== existing.screenSize ||
            merged.cpuType !== existing.cpuType ||
            merged.cpuSeries !== existing.cpuSeries ||
            merged.ramSize !== existing.ramSize ||
            merged.storageDetails !== existing.storageDetails ||
            merged.caseName !== existing.caseName ||
            merged.motherboard !== existing.motherboard ||
            merged.powerRating !== existing.powerRating ||
            merged.serialNumber !== existing.serialNumber ||
            merged.networkNode !== existing.networkNode ||
            nextHostName !== (existing.hostName || '') ||
            merged.ipAddress !== existing.ipAddress ||
            nextSecIp !== (existing.secondaryIpAddress || '') ||
            merged.macAddress !== existing.macAddress ||
            merged.voipExtension !== existing.voipExtension ||
            nextIsNet !== existing.isNetworkEnabled ||
            nextHasTag !== existingHasTag ||
            merged.status !== existing.status ||
            merged.currentEmployeeName !== existing.currentEmployeeName ||
            merged.currentLocationName !== existing.currentLocationName ||
            nextAssigned !== existing.assignedDate ||
            nextMaint !== existing.lastMaintenanceDate ||
            merged.notes !== existing.notes;

          if (changed) {
            db.prepare(
              `UPDATE assets SET
                category=?, computerType=?, brand=?, model=?, screenSize=?,
                cpuType=?, cpuSeries=?, ramSize=?, storageDetails=?, motherboard=?, caseName=?, powerRating=?,
                serialNumber=?, networkNode=?, hostName=?, ipAddress=?, secondaryIpAddress=?, macAddress=?, voipExtension=?, isNetworkEnabled=?, hasAssetTag=?,
                status=?, currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?,
                assignedDate=?, lastMaintenanceDate=?, updatedAt=?, notes=?
               WHERE id=?`
            ).run(
              merged.category || 'کامپیوتر',
              merged.computerType || '',
              merged.brand || '',
              merged.model || '',
              merged.screenSize || '',
              merged.cpuType || '',
              merged.cpuSeries || '',
              merged.ramSize || '',
              merged.storageDetails || '',
              merged.motherboard || '',
              merged.caseName || '',
              merged.powerRating || '',
              merged.serialNumber || '',
              merged.networkNode || '',
              nextHostName,
              merged.ipAddress || '',
              nextSecIp,
              merged.macAddress || '',
              merged.voipExtension || '',
              nextIsNet,
              nextHasTag ? 1 : 0,
              merged.status || (merged.currentEmployeeName ? 'فعال - تحویل' : 'موجود در انبار'),
              nextEmpId,
              merged.currentEmployeeName || '',
              merged.currentLocationName || '',
              nextAssigned,
              nextMaint,
              nextUpdatedAt,
              merged.notes || '',
              existing.id
            );
            report.assetsUpdated++;
          }
        }
      }

      // 2d. Network Nodes (match by nodeCode; active > faulty > reserved > idle in SMART; preserve connectedAssetId)
      const localNodes = db.prepare('SELECT * FROM network_nodes WHERE branchId = ?').all(branchId) as NetworkNode[];
      const nodeByCode = new Map<string, NetworkNode>();
      for (const n of localNodes) {
        nodeByCode.set(n.nodeCode.toUpperCase(), n);
      }

      // Build reverse maps from asset.networkNode -> Data asset & VoIP asset (supporting Voice+Data pass-through)
      const latestAssets = db.prepare('SELECT * FROM assets WHERE branchId = ?').all(branchId) as Asset[];
      const dataAssetByNodeCode = new Map<string, Asset>();
      const voipAssetByNodeCode = new Map<string, Asset>();
      for (const a of latestAssets) {
        assetByCode.set(normalizeAssetCode(a.assetCode), a);
        const nCode = normalizeStr(a.networkNode).toUpperCase();
        if (!nCode) continue;
        if (isVoipPhoneCategory(a.category, a.computerType)) {
          if (!voipAssetByNodeCode.has(nCode)) voipAssetByNodeCode.set(nCode, a);
        } else {
          if (!dataAssetByNodeCode.has(nCode)) dataAssetByNodeCode.set(nCode, a);
        }
      }
      const primaryAssetForNode = (code: string): Asset | undefined =>
        dataAssetByNodeCode.get(code) || voipAssetByNodeCode.get(code);

      const rankNodeStatus = (st: string) =>
        st === 'active' ? 4 : st === 'faulty' ? 3 : st === 'reserved' ? 2 : 1;

      for (const incNode of snap.nodes || []) {
        const code = normalizeStr(incNode.nodeCode).toUpperCase();
        if (!code) continue;
        const incStatus = (
          incNode.status === 'active' || incNode.status === 'reserved' || incNode.status === 'faulty'
            ? incNode.status
            : 'idle'
        ) as NetworkNode['status'];
        const incConnectedCode = normalizeAssetCode(incNode.connectedAssetCode || '');
        const incVoipCode = normalizeAssetCode(incNode.voipAssetCode || '');
        const resolvedLinkedAsset =
          dataAssetByNodeCode.get(code) ||
          (incConnectedCode ? assetByCode.get(incConnectedCode) : undefined) ||
          voipAssetByNodeCode.get(code);
        const resolvedVoipAsset =
          voipAssetByNodeCode.get(code) ||
          (incVoipCode ? assetByCode.get(incVoipCode) : undefined) ||
          (resolvedLinkedAsset && isVoipPhoneCategory(resolvedLinkedAsset.category, resolvedLinkedAsset.computerType)
            ? resolvedLinkedAsset
            : undefined);
        const canAttachVoip =
          Boolean(resolvedVoipAsset) &&
          (!resolvedLinkedAsset ||
            isVoipPhoneCategory(resolvedLinkedAsset.category, resolvedLinkedAsset.computerType) ||
            supportsVoipPassThrough(resolvedLinkedAsset.category));
        const resolvedAssetId = incStatus === 'idle' ? null : (resolvedLinkedAsset?.id ?? null);
        const resolvedVoipId = incStatus === 'idle' || !canAttachVoip ? null : (resolvedVoipAsset?.id ?? null);
        const resolvedVoipTitle =
          resolvedVoipId && resolvedVoipAsset
            ? normalizeStr(incNode.voipDeviceTitle) ||
              [resolvedVoipAsset.category, resolvedVoipAsset.brand, resolvedVoipAsset.model].filter(Boolean).join(' ')
            : '';
        const resolvedVoipExt =
          resolvedVoipId && resolvedVoipAsset
            ? normalizeStr(incNode.voipExtension) || normalizeStr(resolvedVoipAsset.voipExtension)
            : '';
        const cleanIncIp = normalizeIpValue(incNode.ipAddress);
        const cleanIncSecIp = isDhcpIp(cleanIncIp) ? '' : normalizeStr(incNode.secondaryIpAddress);
        const cleanIncHost =
          incStatus === 'idle'
            ? ''
            : normalizeHostName(incNode.hostName) ||
              (resolvedLinkedAsset && supportsHostName(resolvedLinkedAsset.category, resolvedLinkedAsset.computerType)
                ? normalizeHostName(resolvedLinkedAsset.hostName)
                : '');

        const existing = nodeByCode.get(code);
        if (!existing) {
          db.prepare(
            `INSERT INTO network_nodes (branchId, patchPanel, portNumber, nodeCode, status, connectedAssetId, connectedDeviceTitle, voipAssetId, voipDeviceTitle, voipExtension, hostName, ipAddress, secondaryIpAddress, vlan, switchPort, locationOrUser, rackLocation)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?)`
          ).run(
            branchId,
            normalizeStr(incNode.patchPanel).toUpperCase() || code.slice(0, 1),
            Number(incNode.portNumber) || Number(code.replace(/\D/g, '')) || 1,
            code,
            incStatus,
            resolvedAssetId,
            normalizeStr(incNode.connectedDeviceTitle),
            resolvedVoipId,
            resolvedVoipTitle,
            resolvedVoipExt,
            cleanIncHost,
            cleanIncIp,
            cleanIncSecIp,
            normalizeStr(incNode.locationOrUser),
            normalizeStr(incNode.rackLocation) || 'رک سوئیچ‌ها'
          );
          report.nodesUpdated++;
        } else {
          const assetDetached =
            incStatus === 'idle' &&
            (existing.connectedAssetId !== null || existing.voipAssetId != null) &&
            !primaryAssetForNode(code);
          const preferInc =
            incomingAlwaysWins ||
            (!localAlwaysWins && (rankNodeStatus(incStatus) > rankNodeStatus(existing.status) || assetDetached));
          const nextStatus = preferInc ? incStatus : existing.status;
          const clearIdleFields = preferInc && nextStatus === 'idle';
          const nextTitle = clearIdleFields
            ? ''
            : chooseValue(existing.connectedDeviceTitle, normalizeStr(incNode.connectedDeviceTitle), preferInc);
          const nextIp = clearIdleFields
            ? ''
            : chooseValue(existing.ipAddress, cleanIncIp, preferInc);
          const nextSecIp =
            clearIdleFields || isDhcpIp(nextIp)
              ? ''
              : chooseValue(existing.secondaryIpAddress || '', cleanIncSecIp, preferInc);
          const nextHost = clearIdleFields
            ? ''
            : chooseValue(existing.hostName || '', cleanIncHost, preferInc);
          const nextLoc = clearIdleFields
            ? ''
            : chooseValue(existing.locationOrUser, normalizeStr(incNode.locationOrUser), preferInc);
          const nextRack =
            chooseValue(existing.rackLocation, normalizeStr(incNode.rackLocation), preferInc) || 'رک سوئیچ‌ها';
          const nextAssetId =
            nextStatus === 'idle'
              ? null
              : preferInc
                ? (resolvedAssetId ?? existing.connectedAssetId ?? null)
                : (existing.connectedAssetId ?? resolvedAssetId ?? null);
          const nextVoipId =
            nextStatus === 'idle'
              ? null
              : resolvedVoipId ?? existing.voipAssetId ?? null;
          const nextVoipTitle =
            nextStatus === 'idle'
              ? ''
              : resolvedVoipTitle || existing.voipDeviceTitle || '';
          const nextVoipExt =
            nextStatus === 'idle'
              ? ''
              : resolvedVoipExt || existing.voipExtension || '';

          if (
            nextStatus !== existing.status ||
            nextAssetId !== existing.connectedAssetId ||
            nextVoipId !== (existing.voipAssetId ?? null) ||
            nextVoipTitle !== (existing.voipDeviceTitle || '') ||
            nextVoipExt !== (existing.voipExtension || '') ||
            nextHost !== (existing.hostName || '') ||
            nextTitle !== existing.connectedDeviceTitle ||
            nextIp !== existing.ipAddress ||
            nextSecIp !== (existing.secondaryIpAddress || '') ||
            nextLoc !== existing.locationOrUser ||
            nextRack !== existing.rackLocation
          ) {
            db.prepare(
              `UPDATE network_nodes SET status=?, connectedAssetId=?, connectedDeviceTitle=?, voipAssetId=?, voipDeviceTitle=?, voipExtension=?, hostName=?, ipAddress=?, secondaryIpAddress=?, locationOrUser=?, rackLocation=? WHERE id=?`
            ).run(
              nextStatus,
              nextAssetId,
              nextTitle,
              nextVoipId,
              nextVoipTitle,
              nextVoipExt,
              nextHost,
              nextIp,
              nextSecIp,
              nextLoc,
              nextRack,
              existing.id
            );
            report.nodesUpdated++;
          }
        }
      }

      // Auto-reconcile Voice+Data pass-through pairs and hostNames from merged assets onto branch nodes
      const refreshedNodes = db.prepare('SELECT * FROM network_nodes WHERE branchId = ?').all(branchId) as NetworkNode[];
      for (const n of refreshedNodes) {
        const code = n.nodeCode.trim().toUpperCase();
        const dAsset = dataAssetByNodeCode.get(code);
        const vAsset = voipAssetByNodeCode.get(code);
        if (!dAsset && !vAsset) continue;
        if (dAsset && vAsset && supportsVoipPassThrough(dAsset.category)) {
          const dTitle =
            dAsset.category === 'کامپیوتر' && dAsset.computerType === 'کیس'
              ? `کیس ${dAsset.caseName || dAsset.assetCode}`
              : [dAsset.category, dAsset.brand, dAsset.model].filter(Boolean).join(' ') || dAsset.assetCode;
          const vTitle = [vAsset.category, vAsset.brand, vAsset.model].filter(Boolean).join(' ') || vAsset.assetCode;
          const vExt = normalizeStr(vAsset.voipExtension);
          const primaryIp = normalizeIpValue(dAsset.ipAddress);
          const secIp =
            !isDhcpIp(primaryIp) && supportsDualIp(dAsset.category, dAsset.computerType)
              ? normalizeStr(dAsset.secondaryIpAddress)
              : '';
          const dHost = supportsHostName(dAsset.category, dAsset.computerType)
            ? normalizeHostName(dAsset.hostName)
            : '';
          const locUser =
            [dAsset.currentEmployeeName, dAsset.currentLocationName].filter(Boolean).join(' | ') ||
            [vAsset.currentEmployeeName, vAsset.currentLocationName].filter(Boolean).join(' | ');
          if (
            n.connectedAssetId !== dAsset.id ||
            (n.voipAssetId ?? null) !== vAsset.id ||
            (n.voipExtension || '') !== vExt ||
            (n.hostName || '') !== dHost ||
            n.ipAddress !== primaryIp ||
            (n.secondaryIpAddress || '') !== secIp
          ) {
            db.prepare(
              `UPDATE network_nodes
               SET status='active', connectedAssetId=?, connectedDeviceTitle=?,
                   voipAssetId=?, voipDeviceTitle=?, voipExtension=?, hostName=?,
                   ipAddress=?, secondaryIpAddress=?, locationOrUser=?
               WHERE id=?`
            ).run(dAsset.id, dTitle, vAsset.id, vTitle, vExt, dHost, primaryIp, secIp, locUser, n.id);
          }
        } else if (dAsset && supportsHostName(dAsset.category, dAsset.computerType)) {
          const dHost = normalizeHostName(dAsset.hostName);
          if (dHost && (n.hostName || '') !== dHost) {
            db.prepare('UPDATE network_nodes SET hostName=? WHERE id=?').run(dHost, n.id);
          }
        }
      }

      // 2e. Maintenance Tickets (match by ticketNumber)
      const localTickets = db.prepare('SELECT * FROM maintenance_tickets WHERE branchId = ?').all(branchId) as MaintenanceTicket[];
      const ticketByNum = new Map<string, MaintenanceTicket>();
      for (const t of localTickets) {
        ticketByNum.set(t.ticketNumber.trim(), t);
      }

      for (const incT of snap.tickets || []) {
        const tNum = normalizeStr(incT.ticketNumber);
        if (!tNum) continue;
        const linkedAsset = incT.assetCode ? assetByCode.get(normalizeAssetCode(incT.assetCode)) : undefined;
        const existing = ticketByNum.get(tNum);

        const normalizedRepairLoc = normalizeSyncRepairLocation(incT.repairLocation);
        const normalizedTicketStatus = normalizeSyncTicketStatus(incT.status);

        if (!existing) {
          const res = db
            .prepare(
              `INSERT INTO maintenance_tickets (
                branchId, ticketNumber, assetId, assetCode, assetTitle, employeeName, locationName,
                issueDescription, repairType, repairLocation, vendorOrServiceCenter, priority, status,
                sentDate, returnDate, costAmount, solutionNotes
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              branchId,
              tNum,
              linkedAsset?.id ?? null,
              normalizeAssetCode(incT.assetCode || ''),
              normalizeStr(incT.assetTitle),
              normalizeStr(incT.employeeName),
              normalizeStr(incT.locationName),
              normalizeStr(incT.issueDescription),
              normalizeStr(incT.repairType),
              normalizedRepairLoc,
              normalizeStr(incT.vendorOrServiceCenter),
              normalizeStr(incT.priority) || 'عادی',
              normalizedTicketStatus,
              Number(incT.sentDate) || Date.now(),
              incT.returnDate ?? null,
              Number(incT.costAmount) || 0,
              normalizeStr(incT.solutionNotes)
            );
          const inserted = db.prepare('SELECT * FROM maintenance_tickets WHERE id = ?').get(Number(res.lastInsertRowid)) as MaintenanceTicket;
          ticketByNum.set(tNum, inserted);
          report.ticketsAdded++;
        } else {
          const rankTicketStatus = (st: string) =>
            st === 'تکمیل شده' ? 3 : st === 'در حال تعمیر' ? 2 : 1;
          const incReturn = Number(incT.returnDate || 0);
          const localReturn = Number(existing.returnDate || 0);
          const incRank = rankTicketStatus(normalizedTicketStatus);
          const localRank = rankTicketStatus(existing.status);
          const preferInc =
            incomingAlwaysWins ||
            (!localAlwaysWins && (incReturn > localReturn || (incReturn === localReturn && incRank > localRank)));

          const nextIssueDesc = chooseValue(existing.issueDescription, normalizeStr(incT.issueDescription), preferInc);
          const nextRepairType = chooseValue(existing.repairType, normalizeStr(incT.repairType), preferInc);
          const nextRepairLoc = chooseValue(existing.repairLocation, normalizedRepairLoc, preferInc);
          const nextVendor = chooseValue(existing.vendorOrServiceCenter, normalizeStr(incT.vendorOrServiceCenter), preferInc);
          const nextPriority = chooseValue(existing.priority, normalizeStr(incT.priority) || 'عادی', preferInc);
          const nextStatus = chooseValue(existing.status, normalizedTicketStatus, preferInc);
          const nextSolution = chooseValue(existing.solutionNotes, normalizeStr(incT.solutionNotes), preferInc);
          const nextReturn = preferInc ? (incT.returnDate ?? existing.returnDate) : (existing.returnDate ?? incT.returnDate ?? null);
          const nextCost = preferInc ? (Number(incT.costAmount) || existing.costAmount) : (existing.costAmount || Number(incT.costAmount) || 0);

          if (
            nextIssueDesc !== existing.issueDescription ||
            nextRepairType !== existing.repairType ||
            nextRepairLoc !== existing.repairLocation ||
            nextVendor !== existing.vendorOrServiceCenter ||
            nextPriority !== existing.priority ||
            nextStatus !== existing.status ||
            nextSolution !== existing.solutionNotes ||
            nextReturn !== existing.returnDate ||
            nextCost !== existing.costAmount
          ) {
            db.prepare(
              `UPDATE maintenance_tickets
               SET issueDescription=?, repairType=?, repairLocation=?, vendorOrServiceCenter=?,
                   priority=?, status=?, returnDate=?, costAmount=?, solutionNotes=?
               WHERE id=?`
            ).run(
              nextIssueDesc,
              nextRepairType,
              nextRepairLoc,
              nextVendor,
              nextPriority,
              nextStatus,
              nextReturn,
              nextCost,
              nextSolution,
              existing.id
            );
            report.ticketsUpdated++;
          }
        }
      }

      // 2f. Consumables (Schema v7: match by SN:<serialNumber> when serialNumber non-empty, else name+category)
      const localCons = db.prepare('SELECT * FROM consumables WHERE branchId = ?').all(branchId) as Consumable[];
      const consByKey = new Map<string, Consumable>();
      const consBySerial = new Map<string, Consumable>();
      const consByName = new Map<string, Consumable>();
      const makeConsKey = (serial: string, name: string, cat: string) => {
        const cleanSn = normalizeStr(serial).toUpperCase();
        if (cleanSn) return `SN:${cleanSn}`;
        return `${collapseSpaces(name).toLowerCase()}||${collapseSpaces(cat).toLowerCase()}`;
      };
      for (const c of localCons) {
        const key = makeConsKey(c.serialNumber || '', c.name, c.category);
        consByKey.set(key, c);
        if (c.serialNumber && c.serialNumber.trim()) {
          consBySerial.set(c.serialNumber.trim().toUpperCase(), c);
        }
        consByName.set(collapseSpaces(c.name).toLowerCase(), c);
      }

      for (const incC of snap.consumables || []) {
        const cName = collapseSpaces(incC.name);
        const cSerial = normalizeStr(incC.serialNumber);
        const cCat = normalizeStr(incC.category) || 'ماوس';
        if (!cName && !cSerial) continue;
        const effectiveName = cName || [cCat, normalizeStr(incC.brand), normalizeStr(incC.model)].filter(Boolean).join(' ') || cSerial;
        const cModel = collapseSpaces(incC.compatibleModel);
        const incUpdatedAt = Number(incC.updatedAt ?? incC.lastRestockedAt) || Date.now();
        const key = makeConsKey(cSerial, effectiveName, cCat);
        const existing = consByKey.get(key);

        const incEmpName = collapseSpaces(incC.currentEmployeeName);
        const incEmpMatch = incEmpName ? empByName.get(incEmpName) : undefined;
        const incStatus = normalizeSyncConsumableStatus(incC.status);

        if (!existing) {
          const clearedInit = incStatus !== 'تحویل به همکار';
          const res = db.prepare(
            `INSERT INTO consumables (
              branchId, name, category, compatibleModel, quantity, minThreshold, unit, notes, updatedAt,
              serialNumber, brand, model, connectionType, status,
              currentEmployeeId, currentEmployeeName, currentLocationName, currentAssetCode, currentAssetTitle
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            branchId,
            effectiveName,
            cCat,
            cModel,
            Number(incC.quantity ?? 1),
            Number(incC.minThreshold ?? 0),
            normalizeStr(incC.unit) || 'عدد',
            normalizeStr(incC.notes),
            incUpdatedAt,
            cSerial,
            normalizeStr(incC.brand),
            normalizeStr(incC.model),
            normalizeStr(incC.connectionType),
            incStatus,
            clearedInit ? null : (incEmpMatch?.id ?? null),
            clearedInit ? '' : incEmpName,
            clearedInit ? '' : normalizeStr(incC.currentLocationName),
            clearedInit ? '' : normalizeAssetCode(incC.currentAssetCode || ''),
            clearedInit ? '' : normalizeStr(incC.currentAssetTitle)
          );
          const createdCons = db.prepare('SELECT * FROM consumables WHERE id = ?').get(Number(res.lastInsertRowid)) as Consumable;
          consByKey.set(key, createdCons);
          if (cSerial) consBySerial.set(cSerial.toUpperCase(), createdCons);
          consByName.set(effectiveName.toLowerCase(), createdCons);
          report.consumablesAdded++;
        } else {
          const preferInc =
            incomingAlwaysWins ||
            (!localAlwaysWins && incUpdatedAt > (existing.updatedAt || 0));
          if (preferInc) {
            const nextEmpName = chooseValue(existing.currentEmployeeName || '', incEmpName, true);
            const nextStatus = incC.status ? normalizeSyncConsumableStatus(incC.status) : (existing.status || 'موجود در انبار');
            const clearedHolder = nextStatus !== 'تحویل به همکار';
            const resolvedEmpName = clearedHolder ? '' : nextEmpName;
            const resolvedEmpId = resolvedEmpName ? (empByName.get(collapseSpaces(resolvedEmpName))?.id ?? null) : null;
            db.prepare(
              `UPDATE consumables SET
                name=?, category=?, compatibleModel=?, quantity=?, minThreshold=?, unit=?, notes=?, updatedAt=?,
                serialNumber=?, brand=?, model=?, connectionType=?, status=?,
                currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?, currentAssetCode=?, currentAssetTitle=?
               WHERE id=?`
            ).run(
              effectiveName,
              chooseValue(existing.category, cCat, true),
              chooseValue(existing.compatibleModel, cModel, true),
              Number(incC.quantity ?? existing.quantity),
              Number(incC.minThreshold ?? existing.minThreshold),
              chooseValue(existing.unit, normalizeStr(incC.unit), true),
              chooseValue(existing.notes, normalizeStr(incC.notes), true),
              incUpdatedAt,
              chooseValue(existing.serialNumber || '', cSerial, true),
              chooseValue(existing.brand || '', normalizeStr(incC.brand), true),
              chooseValue(existing.model || '', normalizeStr(incC.model), true),
              chooseValue(existing.connectionType || '', normalizeStr(incC.connectionType), true),
              nextStatus,
              resolvedEmpId,
              resolvedEmpName,
              clearedHolder ? '' : chooseValue(existing.currentLocationName || '', normalizeStr(incC.currentLocationName), true),
              clearedHolder ? '' : chooseValue(existing.currentAssetCode || '', normalizeAssetCode(incC.currentAssetCode || ''), true),
              clearedHolder ? '' : chooseValue(existing.currentAssetTitle || '', normalizeStr(incC.currentAssetTitle), true),
              existing.id
            );
            report.consumablesUpdated++;
          }
        }
      }

      // 2f-bis. Consumable Issues (Schema v7: dedup by serialNumber + consumableName + employeeName + issuedAt + actionType + quantity)
      const existingIssues = db
        .prepare('SELECT serialNumber, consumableName, employeeName, issuedAt, actionType, quantity FROM consumable_issues WHERE branchId = ?')
        .all(branchId) as Array<{
          serialNumber: string;
          consumableName: string;
          employeeName: string;
          issuedAt: number;
          actionType: string;
          quantity: number;
        }>;
      const issueKeys = new Set(
        existingIssues.map(
          (iss) =>
            `${normalizeStr(iss.serialNumber).toUpperCase()}|${collapseSpaces(iss.consumableName).toLowerCase()}|${normalizeSyncWarehouseLabel(iss.employeeName).toLowerCase()}|${iss.issuedAt}|${normalizeSyncConsumableActionType(iss.actionType)}|${iss.quantity}`
        )
      );

      for (const incIss of snap.consumableIssues || []) {
        const cName = collapseSpaces(incIss.consumableName);
        const empName = normalizeSyncWarehouseLabel(incIss.employeeName);
        const effectiveIssuedAt = Number(incIss.issuedAt) || Date.now();
        const qty = Math.max(1, Number(incIss.quantity) || 1);
        const serial = normalizeStr(incIss.serialNumber);
        const actionType = normalizeSyncConsumableActionType(incIss.actionType);
        const fromEmp = normalizeSyncWarehouseLabel(incIss.fromEmployeeName) || 'انبار فناوری اطلاعات';
        if (!cName || !empName) continue;

        const key = `${serial.toUpperCase()}|${cName.toLowerCase()}|${empName.toLowerCase()}|${effectiveIssuedAt}|${actionType}|${qty}`;
        if (issueKeys.has(key)) continue;

        const linkedCons = (serial ? consBySerial.get(serial.toUpperCase()) : undefined) || consByName.get(cName.toLowerCase());
        const linkedEmp = empByName.get(empName);
        const aCode = normalizeAssetCode(incIss.assetCode || '');
        const linkedAsset = aCode ? assetByCode.get(aCode) : undefined;

        db.prepare(
          `INSERT INTO consumable_issues (
            branchId, consumableId, consumableName, category, unit, quantity,
            employeeId, employeeName, locationName, assetId, assetCode, assetTitle,
            issuedAt, notes, serialNumber, actionType, fromEmployeeName
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          branchId,
          linkedCons?.id ?? null,
          cName,
          normalizeStr(incIss.category) || linkedCons?.category || '',
          normalizeStr(incIss.unit) || linkedCons?.unit || 'عدد',
          qty,
          linkedEmp?.id ?? null,
          empName,
          normalizeStr(incIss.locationName) || linkedEmp?.defaultLocation || '',
          linkedAsset?.id ?? null,
          aCode,
          normalizeStr(incIss.assetTitle),
          effectiveIssuedAt,
          normalizeStr(incIss.notes),
          serial || linkedCons?.serialNumber || '',
          actionType,
          fromEmp
        );
        issueKeys.add(key);
        report.consumableIssuesAdded = (report.consumableIssuesAdded ?? 0) + 1;
      }

      // 2g. Asset Transfers (dedup by (assetCode, transferDate, toLocation, transferReason))
      const existingTransfers = db
        .prepare('SELECT assetCode, transferDate, toLocation, transferReason FROM asset_transfers WHERE branchId = ?')
        .all(branchId) as Array<{ assetCode: string; transferDate: number; toLocation: string; transferReason: string }>;
      const transferKeys = new Set(
        existingTransfers.map(
          (t) =>
            `${normalizeAssetCode(t.assetCode)}|${t.transferDate}|${collapseSpaces(t.toLocation)}|${collapseSpaces(t.transferReason)}`
        )
      );

      for (const incTr of snap.transfers || []) {
        const aCode = normalizeAssetCode(incTr.assetCode || '');
        const tDate = Number(incTr.transferDate) || 0;
        const toLoc = collapseSpaces(incTr.toLocation);
        const reason = collapseSpaces(incTr.transferReason);
        const key = `${aCode}|${tDate}|${toLoc}|${reason}`;
        if (!aCode || transferKeys.has(key)) continue;
        const linkedAsset = assetByCode.get(aCode);
        if (!linkedAsset) continue;
        const fromEmp = incTr.fromEmployeeName ? empByName.get(collapseSpaces(incTr.fromEmployeeName)) : undefined;
        const toEmp = incTr.toEmployeeName ? empByName.get(collapseSpaces(incTr.toEmployeeName)) : undefined;

        db.prepare(
          `INSERT INTO asset_transfers (branchId, assetId, assetCode, fromEmployeeId, fromEmployeeName, toEmployeeId, toEmployeeName, fromLocation, toLocation, transferDate, transferReason, documentNumber)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          branchId,
          linkedAsset.id,
          aCode,
          fromEmp?.id ?? null,
          normalizeStr(incTr.fromEmployeeName),
          toEmp?.id ?? null,
          normalizeStr(incTr.toEmployeeName),
          normalizeStr(incTr.fromLocation),
          normalizeStr(incTr.toLocation),
          tDate || Date.now(),
          reason,
          normalizeStr(incTr.documentNumber)
        );
        transferKeys.add(key);
        report.transfersAdded++;
      }

      // 2h. Maintenance Logs (dedup by (assetCode, loggedAt, actionTitle))
      const existingLogs = db
        .prepare('SELECT assetCode, loggedAt, actionTitle FROM maintenance_logs WHERE branchId = ?')
        .all(branchId) as Array<{ assetCode: string; loggedAt: number; actionTitle: string }>;
      const logKeys = new Set(
        existingLogs.map((l) => `${normalizeAssetCode(l.assetCode)}|${l.loggedAt}|${collapseSpaces(l.actionTitle)}`)
      );

      for (const incLog of snap.maintenanceLogs || []) {
        const aCode = normalizeAssetCode(incLog.assetCode || '');
        const loggedAt = Number(incLog.loggedAt) || 0;
        const actionTitle = collapseSpaces(incLog.actionTitle);
        const key = `${aCode}|${loggedAt}|${actionTitle}`;
        if (!actionTitle || logKeys.has(key)) continue;
        const linkedAsset = aCode ? assetByCode.get(aCode) : undefined;
        const linkedTicket = incLog.ticketNumber ? ticketByNum.get(normalizeStr(incLog.ticketNumber)) : undefined;

        db.prepare(
          `INSERT INTO maintenance_logs (branchId, assetId, assetCode, ticketId, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed, costAmount, notes, loggedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          branchId,
          linkedAsset?.id ?? null,
          aCode,
          linkedTicket?.id ?? null,
          normalizeStr(incLog.ticketNumber),
          actionTitle,
          normalizeStr(incLog.statusSnapshot),
          normalizeStr(incLog.technicianName),
          normalizeStr(incLog.partsUsed),
          Number(incLog.costAmount) || 0,
          normalizeStr(incLog.notes),
          loggedAt || Date.now()
        );
        logKeys.add(key);
        report.maintenanceLogsAdded++;
      }
    }
  });

  tx();
  return report;
}
