import express, { Request, Response } from 'express';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  authenticateSmbShare,
  checkActiveSharedStorageHealth,
  createPatchPanelPorts,
  db,
  ensureConfigOption,
  ensureHqNativeBranchExists,
  getAppEdition,
  getStorageConfigInfo,
  initDatabase,
  isSharedStorageBlocked,
  probeStorageDirectory,
  reconnectConfiguredStorage,
  resetConfigOptionsToDefaults,
  seedBranchDefaults,
  seedStandardLocationsForBranch,
  STANDARD_LOCATIONS,
  switchStorageDirectory,
} from './server/database';
import {
  canEditionPullFtp,
  canEditionPushFtp,
  checkFtpAppUpdate,
  downloadFtpAppUpdate,
  getSanitizedFtpSettings,
  getSyncAgentStatus,
  ingestPendingSyncInbox,
  initSyncAgentBridge,
  listRemoteFtpBranchFiles,
  pullBranchesFromFtp,
  pushBranchToFtp,
  runHeadlessFtpSyncWorker,
  startFtpAutoSyncScheduler,
  testFtpConnection,
  updateFtpSettings,
} from './server/ftpSyncService';
import {
  buildProvincialOverview,
  generateProvincialSpecExcel,
  generateProvincialSummaryExcel,
  getProvincialSpecOptions,
  queryProvincialSpecStats,
  searchProvincialAssets,
} from './server/provincialService';
import { resolveBrandItemGroup, resolveModelItemGroup } from './src/constants/branchPresets';
import { exportFullSyncPackage, mergeSyncPayload } from './server/syncEngine';
import {
  generateAssetsReportBuffer,
  generateBranchReportBuffer,
  generateConsumableIssuesReportBuffer,
  generateConsumablesReportBuffer,
  generateEmployeeCsvTemplateBuffer,
  generateEmployeesReportBuffer,
  generateEmployeeTemplateBuffer,
  generateHandoverReceiptBuffer,
  generateMaintenanceLogsReportBuffer,
  generateMaintenanceReportBuffer,
  generateNetworkReportBuffer,
  parseEmployeesFromCsv,
  parseEmployeesFromExcel,
} from './server/excelService';
import type {
  Asset,
  AssetPrefixOption,
  Branch,
  ConfigOption,
  Consumable,
  ConsumableIssue,
  Employee,
  LocationType,
  MaintenanceLog,
  MaintenanceTicket,
  NetworkNode,
  SyncPolicy,
} from './src/types/taminnet';
import {
  buildAssetDisplayTitle,
  canShareNetworkNode,
  classifyNodeRole,
  DHCP_IP_VALUE,
  evaluateNodeOccupancy,
  generateNextUnlabeledAssetCode,
  isDhcpIp,
  isNonPersonnelLocation,
  isVoipPhoneCategory,
  normalizeAssetCode,
  normalizeBranchCode,
  normalizeHostName,
  normalizeIpValue,
  normalizeSubnetPrefix,
  resolveBranchItOfficer,
  resolveLocationType,
  sanitizeAssetByCategory,
  supportsDualIp,
  supportsHostName,
} from './src/utils/format';
import { toEnglishDigits } from './src/utils/jalali';
import { sortJobRoleNamesByUnit } from './src/utils/jobRoles';

const CURRENT_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.raw({ type: 'application/octet-stream', limit: '15mb' }));

let runtimeServicesStarted = false;
function ensureRuntimeServicesStarted(): void {
  if (isSharedStorageBlocked()) return;
  initSyncAgentBridge();
  if (!runtimeServicesStarted) {
    startFtpAutoSyncScheduler();
    runtimeServicesStarted = true;
  }
}

// Guard: never serve or mutate data against a silent local fallback when Server 16 SMB share is offline
app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/storage/')) {
    return next();
  }
  if (isSharedStorageBlocked()) {
    return res.status(503).json({
      code: 'SHARED_STORAGE_OFFLINE',
      error: 'اتصال به پوشه اشتراکی سرور ۱۶ برقرار نیست. لطفاً ابتدا احراز هویت شبکه یا اتصال سرور را برقرار کنید.',
      storage: getStorageConfigInfo(),
    });
  }
  return next();
});

// Strict allowlisted loopback ports for Android ADB Bridge (v1.1-v1.4: 18475, legacy/v1.0: 8765)
const ADB_BRIDGE_PORT = 18475;
const ADB_BRIDGE_PORTS = [18475, 8765] as const;
const VALID_POLICIES = new Set<SyncPolicy>(['SMART', 'PREFER_WINDOWS', 'PREFER_ANDROID']);

function normalizeSyncPolicy(raw: unknown): SyncPolicy {
  const upper = String(raw || 'SMART').trim().toUpperCase();
  if (upper === 'PREFER_WINDOWS' || upper === 'WINDOWS_WINS') return 'PREFER_WINDOWS';
  if (upper === 'PREFER_ANDROID' || upper === 'ANDROID_WINS') return 'PREFER_ANDROID';
  return 'SMART';
}

function toAndroidSyncPolicy(policy: SyncPolicy): 'MERGE_LATEST' | 'WINDOWS_WINS' | 'ANDROID_WINS' {
  if (policy === 'PREFER_WINDOWS') return 'WINDOWS_WINS';
  if (policy === 'PREFER_ANDROID') return 'ANDROID_WINS';
  return 'MERGE_LATEST';
}

function parsePositiveInt(val: unknown): number | null {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function validatePin(pin: unknown): string | null {
  const cleaned = toEnglishDigits(String(pin ?? '')).trim();
  if (!/^\d{4}$/.test(cleaned)) return null;
  return cleaned;
}

function getBranchIdParam(req: Request, res: Response): number | null {
  const raw = req.query.branchId ?? req.body?.branchId ?? req.params?.branchId;
  const id = parsePositiveInt(raw);
  if (!id) {
    res.status(400).json({ error: 'شناسه شعبه معتبر نیست.' });
    return null;
  }
  return id;
}

// ---------------------------------------------------------------------------
// 1. Branches
// ---------------------------------------------------------------------------
function sanitizeExtraAssetPrefixes(raw: unknown): AssetPrefixOption[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: AssetPrefixOption[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { code?: unknown; label?: unknown; enabled?: unknown; isCustom?: unknown };
    const code = normalizeBranchCode(String(rec.code ?? ''));
    if (code.length !== 4 || seen.has(code)) continue;
    seen.add(code);
    const label = String(rec.label ?? '').trim() || `کد ${code}`;
    out.push({
      code,
      label,
      enabled: rec.enabled !== false,
      ...(rec.isCustom ? { isCustom: true } : {}),
    });
  }
  return out;
}

function normalizeBranchRow(row: unknown): Branch {
  const r = row as Omit<Branch, 'extraAssetPrefixes'> & { extraAssetPrefixes?: string | AssetPrefixOption[] };
  return {
    ...r,
    extraAssetPrefixes: sanitizeExtraAssetPrefixes(r.extraAssetPrefixes),
  };
}

app.get('/api/branches', (_req, res) => {
  const rows = db.prepare('SELECT * FROM branches ORDER BY id ASC').all();
  res.json(rows.map(normalizeBranchRow));
});

app.post('/api/branches/bootstrap-hq', (_req, res) => {
  const { edition } = getAppEdition();
  if (edition !== 'HQ' && edition !== 'DEV') {
    return res.status(403).json({ error: 'ایجاد خودکار اطلاعات اداره کل فقط در نسخه اداره کل مجاز است.' });
  }
  const branch = ensureHqNativeBranchExists();
  initSyncAgentBridge();
  return res.status(201).json(normalizeBranchRow(branch));
});

app.post('/api/branches', (req, res) => {
  const branchCode = normalizeBranchCode(String(req.body?.branchCode ?? ''));
  const branchName = String(req.body?.branchName ?? '').trim();
  if (!branchCode || branchCode.length !== 4) {
    return res.status(400).json({ error: 'کد شعبه باید دقیقاً ۴ رقم عددی باشد.' });
  }
  if (!branchName) {
    return res.status(400).json({ error: 'نام شعبه الزامی است.' });
  }
  const duplicate = db.prepare('SELECT id FROM branches WHERE branchCode = ?').get(branchCode);
  if (duplicate) {
    return res.status(409).json({ error: 'شعبه‌ای با این کد قبلاً ثبت شده است.' });
  }

  const province = String(req.body?.province ?? '').trim() || 'یزد';
  const city = String(req.body?.city ?? '').trim();
  const orgTitle = String(req.body?.orgTitle ?? '').trim() || 'سازمان تأمین اجتماعی';
  const itOfficerName = String(req.body?.itOfficerName ?? '').trim();
  const subnetPrefix = normalizeSubnetPrefix(String(req.body?.subnetPrefix ?? ''));
  const rawSecondarySubnet = String(req.body?.secondarySubnetPrefix ?? '').trim();
  const secondarySubnetPrefix = rawSecondarySubnet ? normalizeSubnetPrefix(rawSecondarySubnet) : '';
  const secondaryBranchCode = secondarySubnetPrefix
    ? normalizeBranchCode(String(req.body?.secondaryBranchCode ?? ''))
    : '';
  if (secondarySubnetPrefix && secondaryBranchCode && secondaryBranchCode.length !== 4) {
    return res.status(400).json({ error: 'کد شعبه ادغامی باید دقیقاً ۴ رقم عددی باشد.' });
  }
  const extraAssetPrefixes = sanitizeExtraAssetPrefixes(req.body?.extraAssetPrefixes);
  const seedStandardLocations = req.body?.seedStandardLocations !== false;
  const createdAt = Date.now();

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO branches (branchCode, branchName, province, city, orgTitle, itOfficerName, subnetPrefix, secondarySubnetPrefix, secondaryBranchCode, extraAssetPrefixes, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        branchCode,
        branchName,
        province,
        city,
        orgTitle,
        itOfficerName,
        subnetPrefix,
        secondarySubnetPrefix,
        secondaryBranchCode,
        JSON.stringify(extraAssetPrefixes),
        createdAt,
        createdAt
      );
    const branchId = Number(info.lastInsertRowid);
    // Optional 16 standard locations (همکف) + always 6 patch panels A..F (144 ports)
    seedBranchDefaults(branchId, seedStandardLocations);
    return branchId;
  });

  const branchId = tx();
  const created = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId);
  res.status(201).json(normalizeBranchRow(created));
});

app.put('/api/branches/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه شعبه معتبر نیست.' });
  const branchCode = normalizeBranchCode(String(req.body?.branchCode ?? ''));
  const branchName = String(req.body?.branchName ?? '').trim();
  if (!branchCode || branchCode.length !== 4 || !branchName) {
    return res.status(400).json({ error: 'کد شعبه ۴ رقمی و نام شعبه الزامی هستند.' });
  }
  const duplicate = db.prepare('SELECT id FROM branches WHERE branchCode = ? AND id != ?').get(branchCode, id);
  if (duplicate) {
    return res.status(409).json({ error: 'شعبه دیگری با این کد وجود دارد.' });
  }
  const rawSecondarySubnet = String(req.body?.secondarySubnetPrefix ?? '').trim();
  const secondarySubnetPrefix = rawSecondarySubnet ? normalizeSubnetPrefix(rawSecondarySubnet) : '';
  const secondaryBranchCode = secondarySubnetPrefix
    ? normalizeBranchCode(String(req.body?.secondaryBranchCode ?? ''))
    : '';
  if (secondarySubnetPrefix && secondaryBranchCode && secondaryBranchCode.length !== 4) {
    return res.status(400).json({ error: 'کد شعبه ادغامی باید دقیقاً ۴ رقم عددی باشد.' });
  }
  const now = Date.now();
  if (req.body?.extraAssetPrefixes !== undefined) {
    const cleanPrefixes = sanitizeExtraAssetPrefixes(req.body.extraAssetPrefixes);
    db.prepare(
      `UPDATE branches SET branchCode=?, branchName=?, province=?, city=?, orgTitle=?, itOfficerName=?, subnetPrefix=?, secondarySubnetPrefix=?, secondaryBranchCode=?, extraAssetPrefixes=?, updatedAt=? WHERE id=?`
    ).run(
      branchCode,
      branchName,
      String(req.body?.province ?? '').trim() || 'یزد',
      String(req.body?.city ?? '').trim(),
      String(req.body?.orgTitle ?? '').trim() || 'سازمان تأمین اجتماعی',
      String(req.body?.itOfficerName ?? '').trim(),
      normalizeSubnetPrefix(String(req.body?.subnetPrefix ?? '')),
      secondarySubnetPrefix,
      secondaryBranchCode,
      JSON.stringify(cleanPrefixes),
      now,
      id
    );
  } else {
    db.prepare(
      `UPDATE branches SET branchCode=?, branchName=?, province=?, city=?, orgTitle=?, itOfficerName=?, subnetPrefix=?, secondarySubnetPrefix=?, secondaryBranchCode=?, updatedAt=? WHERE id=?`
    ).run(
      branchCode,
      branchName,
      String(req.body?.province ?? '').trim() || 'یزد',
      String(req.body?.city ?? '').trim(),
      String(req.body?.orgTitle ?? '').trim() || 'سازمان تأمین اجتماعی',
      String(req.body?.itOfficerName ?? '').trim(),
      normalizeSubnetPrefix(String(req.body?.subnetPrefix ?? '')),
      secondarySubnetPrefix,
      secondaryBranchCode,
      now,
      id
    );
  }
  const updated = db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
  res.json(normalizeBranchRow(updated));
});

app.put('/api/branches/:id/asset-prefixes', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه شعبه معتبر نیست.' });
  const existing = db.prepare('SELECT id FROM branches WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'شعبه یافت نشد.' });
  const cleanPrefixes = sanitizeExtraAssetPrefixes(req.body?.extraAssetPrefixes);
  db.prepare('UPDATE branches SET extraAssetPrefixes = ?, updatedAt = ? WHERE id = ?').run(
    JSON.stringify(cleanPrefixes),
    Date.now(),
    id
  );
  const updated = db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
  res.json(normalizeBranchRow(updated));
});

app.delete('/api/branches/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه شعبه معتبر نیست.' });
  db.prepare('DELETE FROM branches WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 2. Dashboard Summary (strictly branch-isolated)
// ---------------------------------------------------------------------------
app.get('/api/dashboard', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;

  const assetStats = db
    .prepare(
      `SELECT
        COUNT(*) as totalAssets,
        SUM(CASE WHEN status IN ('فعال - تحویل', 'فعال') THEN 1 ELSE 0 END) as activeAssets,
        SUM(CASE WHEN status IN ('در انتظار تعمیر', 'در حال تعمیر') THEN 1 ELSE 0 END) as inRepairAssets,
        SUM(CASE WHEN status IN ('موجود در انبار', 'در انبار') THEN 1 ELSE 0 END) as storageAssets,
        SUM(CASE WHEN status IN ('اسقاطی', 'اسقاط و راکد') THEN 1 ELSE 0 END) as decommissionedAssets
       FROM assets WHERE branchId = ?`
    )
    .get(branchId) as Record<string, number>;

  const empCount = (db.prepare('SELECT COUNT(*) as c FROM employees WHERE branchId = ?').get(branchId) as { c: number }).c;
  const locCount = (db.prepare('SELECT COUNT(*) as c FROM locations WHERE branchId = ?').get(branchId) as { c: number }).c;
  const openTickets = (
    db
      .prepare("SELECT COUNT(*) as c FROM maintenance_tickets WHERE branchId = ? AND status NOT IN ('تکمیل شده', 'تعمیر شده', 'تحویل شده')")
      .get(branchId) as { c: number }
  ).c;

  const portStats = db
    .prepare(
      `SELECT
        COUNT(*) as totalPorts,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as activePorts,
        SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as reservedPorts
       FROM network_nodes WHERE branchId = ?`
    )
    .get(branchId) as Record<string, number>;

  const inStockConsumables = (
    db
      .prepare("SELECT COUNT(*) as c FROM consumables WHERE branchId = ? AND status = 'موجود در انبار'")
      .get(branchId) as { c: number }
  ).c;
  const faultyConsumables = (
    db
      .prepare("SELECT COUNT(*) as c FROM consumables WHERE branchId = ? AND status IN ('خراب / اسقاط', 'مصرف‌شده / اسقاط')")
      .get(branchId) as { c: number }
  ).c;
  const lowStockConsumables = inStockConsumables;

  const categoryCounts = db
    .prepare('SELECT category, COUNT(*) as count FROM assets WHERE branchId = ? GROUP BY category ORDER BY count DESC')
    .all(branchId);

  const recentTransfers = db
    .prepare('SELECT * FROM asset_transfers WHERE branchId = ? ORDER BY transferDate DESC, id DESC LIMIT 6')
    .all(branchId);

  const recentTickets = db
    .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC, id DESC LIMIT 6')
    .all(branchId);

  // Real-time IP conflict detection across BOTH ipAddress and secondaryIpAddress
  const ipMap = new Map<string, string[]>();
  const ipAssets = db
    .prepare(
      "SELECT id, assetCode, category, brand, model, ipAddress, secondaryIpAddress FROM assets WHERE branchId = ? AND (TRIM(ipAddress) != '' OR TRIM(secondaryIpAddress) != '')"
    )
    .all(branchId) as Array<{
      id: number;
      assetCode: string;
      category: string;
      brand: string;
      model: string;
      ipAddress: string;
      secondaryIpAddress: string;
    }>;
  const linkedAssetIdsByIp = new Set<string>();
  const pushIpEntry = (ip: string, label: string, assetId?: number) => {
    const clean = toEnglishDigits(ip || '').trim();
    if (!clean || isDhcpIp(clean)) return;
    const list = ipMap.get(clean) || [];
    list.push(label);
    ipMap.set(clean, list);
    if (assetId) linkedAssetIdsByIp.add(`${clean}::${assetId}`);
  };
  for (const a of ipAssets) {
    const baseLabel = `${a.assetCode} (${[a.category, a.brand, a.model].filter(Boolean).join(' ')})`;
    if (a.ipAddress?.trim() && !isDhcpIp(a.ipAddress)) {
      pushIpEntry(a.ipAddress, baseLabel, a.id);
    }
    if (a.secondaryIpAddress?.trim() && !isDhcpIp(a.secondaryIpAddress)) {
      pushIpEntry(a.secondaryIpAddress, `${baseLabel} [IP2]`, a.id);
    }
  }
  const ipNodes = db
    .prepare(
      "SELECT nodeCode, connectedAssetId, connectedDeviceTitle, ipAddress, secondaryIpAddress FROM network_nodes WHERE branchId = ? AND (TRIM(ipAddress) != '' OR TRIM(secondaryIpAddress) != '')"
    )
    .all(branchId) as Array<{
      nodeCode: string;
      connectedAssetId: number | null;
      connectedDeviceTitle: string;
      ipAddress: string;
      secondaryIpAddress: string;
    }>;
  for (const n of ipNodes) {
    const baseLabel = `نود ${n.nodeCode}${n.connectedDeviceTitle ? ` (${n.connectedDeviceTitle})` : ''}`;
    for (const [rawIp, suffix] of [
      [n.ipAddress, ''],
      [n.secondaryIpAddress, ' [IP2]'],
    ] as const) {
      const ip = toEnglishDigits(rawIp || '').trim();
      if (!ip || isDhcpIp(ip)) continue;
      // Do not count the same linked asset + port as a duplicate conflict
      if (n.connectedAssetId && linkedAssetIdsByIp.has(`${ip}::${n.connectedAssetId}`)) {
        continue;
      }
      pushIpEntry(ip, `${baseLabel}${suffix}`);
    }
  }
  const ipConflicts = Array.from(ipMap.entries())
    .filter(([, items]) => items.length > 1)
    .map(([ip, items]) => ({ ip, items }));

  res.json({
    totalAssets: assetStats.totalAssets || 0,
    activeAssets: assetStats.activeAssets || 0,
    inRepairAssets: assetStats.inRepairAssets || 0,
    storageAssets: assetStats.storageAssets || 0,
    decommissionedAssets: assetStats.decommissionedAssets || 0,
    totalEmployees: empCount,
    totalLocations: locCount,
    openTickets,
    totalPorts: portStats.totalPorts || 0,
    activePorts: portStats.activePorts || 0,
    reservedPorts: portStats.reservedPorts || 0,
    lowStockConsumables,
    inStockConsumables,
    faultyConsumables,
    categoryCounts,
    recentTransfers,
    recentTickets,
    ipConflicts,
  });
});

// ---------------------------------------------------------------------------
// 3. Employees + Excel Import/Template
// ---------------------------------------------------------------------------
app.get('/api/employees', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM employees WHERE branchId = ? ORDER BY fullName ASC').all(branchId);
  res.json(rows);
});

app.post('/api/employees', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const fullName = String(req.body?.fullName ?? '').trim();
  if (!fullName) return res.status(400).json({ error: 'نام و نام خانوادگی الزامی است.' });

  const info = db
    .prepare(
      `INSERT INTO employees (branchId, fullName, personnelNumber, nationalCode, defaultLocation, roleTitle, phoneNumber, extensionNumber, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      branchId,
      fullName,
      toEnglishDigits(String(req.body?.personnelNumber ?? '')).trim(),
      toEnglishDigits(String(req.body?.nationalCode ?? '')).trim(),
      String(req.body?.defaultLocation ?? '').trim(),
      String(req.body?.roleTitle ?? '').trim(),
      toEnglishDigits(String(req.body?.phoneNumber ?? '')).trim(),
      toEnglishDigits(String(req.body?.extensionNumber ?? '')).trim(),
      Date.now()
    );
  const created = db.prepare('SELECT * FROM employees WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

app.put('/api/employees/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const fullName = String(req.body?.fullName ?? '').trim();
  if (!fullName) return res.status(400).json({ error: 'نام و نام خانوادگی الزامی است.' });

  const prev = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Employee | undefined;
  if (!prev) return res.status(404).json({ error: 'همکار یافت نشد.' });

  db.prepare(
    `UPDATE employees SET fullName=?, personnelNumber=?, nationalCode=?, defaultLocation=?, roleTitle=?, phoneNumber=?, extensionNumber=? WHERE id=?`
  ).run(
    fullName,
    toEnglishDigits(String(req.body?.personnelNumber ?? '')).trim(),
    toEnglishDigits(String(req.body?.nationalCode ?? '')).trim(),
    String(req.body?.defaultLocation ?? '').trim(),
    String(req.body?.roleTitle ?? '').trim(),
    toEnglishDigits(String(req.body?.phoneNumber ?? '')).trim(),
    toEnglishDigits(String(req.body?.extensionNumber ?? '')).trim(),
    id
  );
  // Keep asset, consumable, and linked network node display names synced
  if (prev.fullName !== fullName) {
    db.prepare('UPDATE assets SET currentEmployeeName = ? WHERE currentEmployeeId = ?').run(fullName, id);
    db.prepare('UPDATE consumables SET currentEmployeeName = ? WHERE currentEmployeeId = ?').run(fullName, id);
    const linkedNodes = db
      .prepare(
        `SELECT DISTINCT n.id, n.locationOrUser FROM network_nodes n
         JOIN assets a ON a.id = n.connectedAssetId OR a.id = n.voipAssetId
         WHERE a.currentEmployeeId = ?`
      )
      .all(id) as Array<{ id: number; locationOrUser: string }>;
    for (const node of linkedNodes) {
      if (node.locationOrUser && node.locationOrUser.includes(prev.fullName)) {
        db.prepare('UPDATE network_nodes SET locationOrUser = ? WHERE id = ?').run(
          node.locationOrUser.replace(prev.fullName, fullName),
          node.id
        );
      }
    }
  }
  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/employees/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const now = Date.now();
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE assets
       SET currentEmployeeId = NULL,
           currentEmployeeName = '',
           status = CASE WHEN status = 'فعال - تحویل' THEN 'موجود در انبار' ELSE status END,
           updatedAt = ?
       WHERE currentEmployeeId = ?`
    ).run(now, id);
    db.prepare(
      `UPDATE consumables
       SET currentEmployeeId = NULL,
           currentEmployeeName = '',
           currentLocationName = '',
           currentAssetCode = '',
           currentAssetTitle = '',
           status = CASE WHEN status = 'تحویل به همکار' THEN 'موجود در انبار' ELSE status END,
           quantity = CASE WHEN status = 'تحویل به همکار' THEN 1 ELSE quantity END,
           updatedAt = ?
       WHERE currentEmployeeId = ?`
    ).run(now, id);
    db.prepare('DELETE FROM employees WHERE id = ?').run(id);
  });
  tx();
  res.json({ ok: true });
});

app.get('/api/employees/template', async (req, res) => {
  try {
    let branchId = parsePositiveInt(req.query.branchId);
    if (!branchId) {
      const firstBranch = db.prepare('SELECT id FROM branches ORDER BY id ASC LIMIT 1').get() as
        | { id: number }
        | undefined;
      branchId = firstBranch?.id ?? null;
    }
    const locRows = branchId
      ? (db
          .prepare('SELECT name, isStorage, locationType FROM locations WHERE branchId = ? ORDER BY isStorage ASC, id ASC')
          .all(branchId) as Array<{ name: string; isStorage: number; locationType?: LocationType | '' }>)
      : [];
    const personnelLocRows = locRows.filter((l) => !isNonPersonnelLocation(l));
    const locations =
      personnelLocRows.length > 0
        ? personnelLocRows.map((l) => l.name)
        : locRows.length > 0
          ? locRows.map((l) => l.name)
          : STANDARD_LOCATIONS.filter((l) => !isNonPersonnelLocation(l)).map((l) => l.name);

    const roleRows = db
      .prepare("SELECT * FROM config_options WHERE category = 'JOB_ROLE' ORDER BY id ASC")
      .all() as ConfigOption[];
    const jobRoles = sortJobRoleNamesByUnit(roleRows);

    const buf = await generateEmployeeTemplateBuffer({ locations, jobRoles });
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="TaminNet-Employees-Template.xlsx"');
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید فایل نمونه اکسل' });
  }
});

app.get('/api/employees/template-csv', (_req, res) => {
  try {
    const buf = generateEmployeeCsvTemplateBuffer();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="TaminNet-Employees-Template.csv"');
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید فایل نمونه CSV' });
  }
});

app.post('/api/employees/import', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'فایل اکسل یا CSV ارسال نشده است.' });
    }
    const isZipXlsx = req.body.length >= 2 && req.body[0] === 0x50 && req.body[1] === 0x4b;
    const rows = isZipXlsx ? await parseEmployeesFromExcel(req.body) : parseEmployeesFromCsv(req.body);
    let added = 0;
    let updated = 0;

    const tx = db.transaction(() => {
      for (const r of rows) {
        const existing =
          (r.personnelNumber
            ? (db.prepare('SELECT id FROM employees WHERE branchId=? AND personnelNumber=?').get(branchId, r.personnelNumber) as { id: number } | undefined)
            : undefined) ||
          (r.nationalCode
            ? (db.prepare('SELECT id FROM employees WHERE branchId=? AND nationalCode=?').get(branchId, r.nationalCode) as { id: number } | undefined)
            : undefined) ||
          (db.prepare('SELECT id FROM employees WHERE branchId=? AND TRIM(fullName)=?').get(branchId, r.fullName) as { id: number } | undefined);

        if (!existing) {
          db.prepare(
            `INSERT INTO employees (branchId, fullName, personnelNumber, nationalCode, defaultLocation, roleTitle, phoneNumber, extensionNumber, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            branchId,
            r.fullName,
            r.personnelNumber,
            r.nationalCode,
            r.defaultLocation,
            r.roleTitle,
            r.phoneNumber,
            r.extensionNumber,
            Date.now()
          );
          added++;
        } else {
          db.prepare(
            `UPDATE employees SET
              fullName = COALESCE(NULLIF(?, ''), fullName),
              personnelNumber = COALESCE(NULLIF(?, ''), personnelNumber),
              nationalCode = COALESCE(NULLIF(?, ''), nationalCode),
              defaultLocation = COALESCE(NULLIF(?, ''), defaultLocation),
              roleTitle = COALESCE(NULLIF(?, ''), roleTitle),
              phoneNumber = COALESCE(NULLIF(?, ''), phoneNumber),
              extensionNumber = COALESCE(NULLIF(?, ''), extensionNumber)
             WHERE id = ?`
          ).run(
            r.fullName,
            r.personnelNumber,
            r.nationalCode,
            r.defaultLocation,
            r.roleTitle,
            r.phoneNumber,
            r.extensionNumber,
            existing.id
          );
          updated++;
        }
      }
    });
    tx();
    res.json({ totalParsed: rows.length, added, updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در خواندن فایل اکسل' });
  }
});

// ---------------------------------------------------------------------------
// 4. Locations
// ---------------------------------------------------------------------------
app.get('/api/locations', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM locations WHERE branchId = ? ORDER BY isStorage ASC, id ASC').all(branchId);
  res.json(rows);
});

app.post('/api/locations', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const name = String(req.body?.name ?? '').trim();
  if (!name) return res.status(400).json({ error: 'نام واحد الزامی است.' });
  const rawType = String(req.body?.locationType ?? '').trim().toUpperCase();
  const locationType: LocationType =
    rawType === 'PERSONNEL' || rawType === 'TECHNICAL' || rawType === 'STORAGE'
      ? (rawType as LocationType)
      : resolveLocationType({ name, isStorage: req.body?.isStorage });
  const isStorage = locationType === 'STORAGE' ? 1 : 0;
  const info = db
    .prepare(
      'INSERT INTO locations (branchId, name, floor, building, roomCode, isStorage, locationType, isDefault) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
    )
    .run(
      branchId,
      name,
      String(req.body?.floor ?? '').trim() || 'همکف',
      String(req.body?.building ?? '').trim(),
      String(req.body?.roomCode ?? '').trim(),
      isStorage,
      locationType
    );
  res.status(201).json(db.prepare('SELECT * FROM locations WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.put('/api/locations/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const name = String(req.body?.name ?? '').trim();
  if (!name) return res.status(400).json({ error: 'نام واحد الزامی است.' });
  const prev = db.prepare('SELECT branchId, name, locationType, isStorage FROM locations WHERE id = ?').get(id) as
    | { branchId: number; name: string; locationType?: LocationType | ''; isStorage: number }
    | undefined;
  if (!prev) return res.status(404).json({ error: 'واحد یافت نشد.' });
  const rawType = String(req.body?.locationType ?? '').trim().toUpperCase();
  const locationType: LocationType =
    rawType === 'PERSONNEL' || rawType === 'TECHNICAL' || rawType === 'STORAGE'
      ? (rawType as LocationType)
      : req.body?.isStorage !== undefined
        ? req.body.isStorage
          ? 'STORAGE'
          : resolveLocationType({ name, isStorage: 0, locationType: prev.locationType === 'STORAGE' ? 'PERSONNEL' : prev.locationType })
        : resolveLocationType({ name, isStorage: prev.isStorage, locationType: prev.locationType });
  const isStorage = locationType === 'STORAGE' ? 1 : 0;
  const now = Date.now();
  const tx = db.transaction(() => {
    db.prepare('UPDATE locations SET name=?, floor=?, building=?, roomCode=?, isStorage=?, locationType=? WHERE id=?').run(
      name,
      String(req.body?.floor ?? '').trim() || 'همکف',
      String(req.body?.building ?? '').trim(),
      String(req.body?.roomCode ?? '').trim(),
      isStorage,
      locationType,
      id
    );
    if (prev.name && prev.name !== name) {
      db.prepare('UPDATE employees SET defaultLocation = ? WHERE branchId = ? AND defaultLocation = ?').run(
        name,
        prev.branchId,
        prev.name
      );
      db.prepare(
        'UPDATE assets SET currentLocationName = ?, updatedAt = ? WHERE branchId = ? AND currentLocationName = ?'
      ).run(name, now, prev.branchId, prev.name);
      db.prepare(
        'UPDATE consumables SET currentLocationName = ?, updatedAt = ? WHERE branchId = ? AND currentLocationName = ?'
      ).run(name, now, prev.branchId, prev.name);
    }
  });
  tx();
  res.json(db.prepare('SELECT * FROM locations WHERE id = ?').get(id));
});

app.delete('/api/locations/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/locations/seed-defaults', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const added = seedStandardLocationsForBranch(branchId);
  res.json({ added });
});

// ---------------------------------------------------------------------------
// 5. Assets + Auto-Learn Brand/Model + Transfers + Handover Receipt Excel
// ---------------------------------------------------------------------------
function buildAssetNodeTitle(asset: Asset): string {
  if (asset.category === 'کامپیوتر' && asset.computerType === 'کیس') {
    return `کیس ${asset.caseName || asset.assetCode}`;
  }
  const title = [asset.category, asset.brand, asset.model].filter(Boolean).join(' ');
  return title || asset.assetCode;
}

/**
 * Recomputes a patch-panel node's Voice + Data state from all branch assets assigned to that node.
 * Supports:
 * - VoIP Phone + PC/Laptop pass-through sharing the same wall/patch-panel node
 * - Direct PC/Laptop without phone
 * - Direct Printer / Switch / Router (exclusive)
 * - Standalone VoIP Phone (no PC behind it)
 */
function resolveEffectiveVoipExtension(voipAsset?: { currentEmployeeId?: number | null; voipExtension?: string | null } | null): string {
  if (!voipAsset) return '';
  if (voipAsset.currentEmployeeId) {
    const emp = db
      .prepare('SELECT extensionNumber FROM employees WHERE id = ?')
      .get(voipAsset.currentEmployeeId) as { extensionNumber?: string } | undefined;
    const empExt = (emp?.extensionNumber || '').trim();
    if (empExt) return empExt;
  }
  return (voipAsset.voipExtension || '').trim();
}

function enrichNetworkNodeRow(node: NetworkNode): NetworkNode {
  if (!node.voipAssetId) {
    return { ...node, voipIpAddress: '' };
  }
  const voipAsset = db
    .prepare('SELECT ipAddress, voipExtension, currentEmployeeId FROM assets WHERE id = ?')
    .get(node.voipAssetId) as { ipAddress?: string; voipExtension?: string; currentEmployeeId?: number | null } | undefined;
  const resolvedExt = resolveEffectiveVoipExtension(voipAsset) || (node.voipExtension || '').trim();
  const resolvedVoipIp = voipAsset ? normalizeIpValue(voipAsset.ipAddress) || DHCP_IP_VALUE : '';
  return {
    ...node,
    voipExtension: resolvedExt,
    voipIpAddress: resolvedVoipIp,
  };
}

function reconcileNetworkNode(branchId: number, rawNodeCode: string): void {
  const nodeCode = rawNodeCode.trim().toUpperCase();
  if (!nodeCode) return;
  const existingNode = db
    .prepare('SELECT * FROM network_nodes WHERE branchId=? AND UPPER(nodeCode)=?')
    .get(branchId, nodeCode) as NetworkNode | undefined;
  if (!existingNode) return;

  const nodeAssets = (
    db
      .prepare(
        'SELECT * FROM assets WHERE branchId=? AND UPPER(TRIM(networkNode))=? ORDER BY COALESCE(updatedAt, 0) DESC, id DESC'
      )
      .all(branchId, nodeCode) as unknown[]
  ).map(normalizeAssetRow);

  const voipAsset = nodeAssets.find((a) => classifyNodeRole(a.category, a.computerType) === 'VOIP');
  const dataAsset = nodeAssets.find((a) => classifyNodeRole(a.category, a.computerType) !== 'VOIP');

  if (
    dataAsset &&
    voipAsset &&
    canShareNetworkNode(
      classifyNodeRole(dataAsset.category, dataAsset.computerType),
      classifyNodeRole(voipAsset.category, voipAsset.computerType)
    )
  ) {
    const locUser =
      [dataAsset.currentEmployeeName, dataAsset.currentLocationName].filter(Boolean).join(' | ') ||
      [voipAsset.currentEmployeeName, voipAsset.currentLocationName].filter(Boolean).join(' | ');
    const primaryIp = normalizeIpValue(dataAsset.ipAddress);
    const secIp =
      !isDhcpIp(primaryIp) && supportsDualIp(dataAsset.category, dataAsset.computerType)
        ? (dataAsset.secondaryIpAddress || '').trim()
        : '';
    const hostNameVal = supportsHostName(dataAsset.category, dataAsset.computerType)
      ? normalizeHostName(dataAsset.hostName)
      : '';
    db.prepare(
      `UPDATE network_nodes
       SET status='active', connectedAssetId=?, connectedDeviceTitle=?,
           voipAssetId=?, voipDeviceTitle=?, voipExtension=?, hostName=?,
           ipAddress=?, secondaryIpAddress=?, locationOrUser=?
       WHERE id=?`
    ).run(
      dataAsset.id,
      buildAssetNodeTitle(dataAsset),
      voipAsset.id,
      buildAssetNodeTitle(voipAsset),
      resolveEffectiveVoipExtension(voipAsset),
      hostNameVal,
      primaryIp,
      secIp,
      locUser,
      existingNode.id
    );
    return;
  }

  if (dataAsset) {
    const locUser = [dataAsset.currentEmployeeName, dataAsset.currentLocationName].filter(Boolean).join(' | ');
    const primaryIp = normalizeIpValue(dataAsset.ipAddress);
    const secIp =
      !isDhcpIp(primaryIp) && supportsDualIp(dataAsset.category, dataAsset.computerType)
        ? (dataAsset.secondaryIpAddress || '').trim()
        : '';
    const hostNameVal = supportsHostName(dataAsset.category, dataAsset.computerType)
      ? normalizeHostName(dataAsset.hostName)
      : '';
    db.prepare(
      `UPDATE network_nodes
       SET status='active', connectedAssetId=?, connectedDeviceTitle=?,
           voipAssetId=NULL, voipDeviceTitle='', voipExtension='', hostName=?,
           ipAddress=?, secondaryIpAddress=?, locationOrUser=?
       WHERE id=?`
    ).run(dataAsset.id, buildAssetNodeTitle(dataAsset), hostNameVal, primaryIp, secIp, locUser, existingNode.id);
    return;
  }

  if (voipAsset) {
    const locUser = [voipAsset.currentEmployeeName, voipAsset.currentLocationName].filter(Boolean).join(' | ');
    const voipIp = normalizeIpValue(voipAsset.ipAddress) || DHCP_IP_VALUE;
    const voipTitle = buildAssetNodeTitle(voipAsset);
    db.prepare(
      `UPDATE network_nodes
       SET status='active', connectedAssetId=?, connectedDeviceTitle=?,
           voipAssetId=?, voipDeviceTitle=?, voipExtension=?, hostName='',
           ipAddress=?, secondaryIpAddress='', locationOrUser=?
       WHERE id=?`
    ).run(
      voipAsset.id,
      voipTitle,
      voipAsset.id,
      voipTitle,
      resolveEffectiveVoipExtension(voipAsset),
      voipIp,
      locUser,
      existingNode.id
    );
    return;
  }

  // No assets remain on this node; only reset to idle if it was previously bound to an asset
  if (existingNode.connectedAssetId !== null || existingNode.voipAssetId != null) {
    db.prepare(
      `UPDATE network_nodes
       SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='',
           voipAssetId=NULL, voipDeviceTitle='', voipExtension='', hostName='',
           ipAddress='', secondaryIpAddress='', locationOrUser=''
       WHERE id=?`
    ).run(existingNode.id);
  }
}

function checkNodeOccupancyConflict(
  branchId: number,
  rawNodeCode: string,
  category: string,
  subType: string,
  excludeAssetId?: number
): {
  code: 'NODE_FAULTY' | 'NODE_OCCUPIED';
  error: string;
  conflictingAssets: Array<{
    id: number;
    assetCode: string;
    title: string;
    category: string;
    employeeName: string;
  }>;
} | null {
  const nodeCode = rawNodeCode.trim().toUpperCase();
  if (!nodeCode) return null;

  const nodeRow = db
    .prepare('SELECT * FROM network_nodes WHERE branchId=? AND UPPER(nodeCode)=?')
    .get(branchId, nodeCode) as NetworkNode | undefined;

  const existingOnNode = (
    db
      .prepare(
        excludeAssetId
          ? 'SELECT * FROM assets WHERE branchId=? AND UPPER(TRIM(networkNode))=? AND id != ?'
          : 'SELECT * FROM assets WHERE branchId=? AND UPPER(TRIM(networkNode))=?'
      )
      .all(...(excludeAssetId ? [branchId, nodeCode, excludeAssetId] : [branchId, nodeCode])) as unknown[]
  ).map(normalizeAssetRow);

  const evaluation = evaluateNodeOccupancy(
    nodeRow,
    existingOnNode,
    category,
    subType,
    excludeAssetId
  );

  if (evaluation.state === 'FAULTY') {
    return {
      code: 'NODE_FAULTY',
      error: `نود شبکه ${nodeCode} در وضعیت «معیوب» ثبت شده است و امکان اتصال تجهیز به آن وجود ندارد.`,
      conflictingAssets: [],
    };
  }

  if (evaluation.state === 'CONFLICT') {
    const conflictingAssets = evaluation.conflictingAssets.map((a) => ({
      id: a.id,
      assetCode: a.assetCode,
      title: buildAssetDisplayTitle(a),
      category: a.computerType ? `${a.category} (${a.computerType})` : a.category,
      employeeName: a.currentEmployeeName || a.currentLocationName || '',
    }));
    const first = conflictingAssets[0];
    const summary = first
      ? `${first.title}${first.assetCode ? ` (${first.assetCode})` : ''}${first.employeeName ? ` — ${first.employeeName}` : ''}`
      : 'تجهیز دیگر';
    return {
      code: 'NODE_OCCUPIED',
      error:
        evaluation.reason ||
        `نود ${nodeCode} هم‌اکنون توسط «${summary}» اشغال شده است. هر نود حداکثر یک کامپیوتر و یک تلفن VoIP را به‌صورت هم‌زمان پشتیبانی می‌کند و سایر تجهیزات نیازمند نود اختصاصی هستند.`,
      conflictingAssets,
    };
  }

  return null;
}

function syncNodeWithAsset(branchId: number, asset: Asset, prevNodeCode = ''): void {
  const nextCode = asset.networkNode.trim().toUpperCase();
  const prevCode = prevNodeCode.trim().toUpperCase();
  const nowTs = Date.now();

  // Also check any nodes previously pointing to this asset via connectedAssetId or voipAssetId
  const prevBoundNodes = db
    .prepare(
      'SELECT nodeCode FROM network_nodes WHERE branchId=? AND (connectedAssetId=? OR voipAssetId=?)'
    )
    .all(branchId, asset.id, asset.id) as Array<{ nodeCode: string }>;

  const codesToReconcile = new Set<string>();
  if (prevCode) codesToReconcile.add(prevCode);
  for (const row of prevBoundNodes) {
    if (row.nodeCode) codesToReconcile.add(row.nodeCode.trim().toUpperCase());
  }

  if (nextCode) {
    // Enforce strict Voice+Data slot rules on target node:
    // - ONLY (1 Computer + 1 VoIP Phone) can coexist on a single node via pass-through.
    // - Any other device (scanner, printer, fax, switch, server, UPS, etc.) requires an exclusive node.
    const existingOnTarget = (
      db
        .prepare('SELECT * FROM assets WHERE branchId=? AND UPPER(TRIM(networkNode))=? AND id != ?')
        .all(branchId, nextCode, asset.id) as unknown[]
    ).map(normalizeAssetRow);

    const incomingRole = classifyNodeRole(asset.category, asset.computerType);
    for (const other of existingOnTarget) {
      const canShare = canShareNetworkNode(incomingRole, classifyNodeRole(other.category, other.computerType));
      if (!canShare) {
        db.prepare("UPDATE assets SET networkNode='', updatedAt=? WHERE id=?").run(nowTs, other.id);
      }
    }
    codesToReconcile.add(nextCode);
  }

  for (const code of codesToReconcile) {
    reconcileNetworkNode(branchId, code);
  }
}

function autoLearnAssetOptions(asset: Partial<Asset>): void {
  const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
  if (!isCase) {
    if (asset.brand && asset.category) {
      const brandGroup = resolveBrandItemGroup(asset.category, asset.computerType);
      ensureConfigOption('BRAND', brandGroup, asset.brand);
      if (brandGroup !== asset.category) {
        ensureConfigOption('BRAND', asset.category, asset.brand);
      }
    }
    if (asset.brand && asset.model && asset.category) {
      const modelGroup = resolveModelItemGroup(asset.category, asset.brand, asset.computerType);
      ensureConfigOption('MODEL', modelGroup, asset.model);
    }
  }
  if (asset.category === 'کامپیوتر' || asset.category === 'تبلت و لپ‌تاپ') {
    if (asset.caseName) ensureConfigOption('HARDWARE', 'CASE_NAME', asset.caseName);
    if (asset.motherboard) ensureConfigOption('HARDWARE', 'MOTHERBOARD', asset.motherboard);
    if (asset.cpuType) ensureConfigOption('HARDWARE', 'CPU_TYPE', asset.cpuType);
    if (asset.cpuSeries) ensureConfigOption('HARDWARE', 'CPU_SERIES', asset.cpuSeries);
    if (asset.ramSize) ensureConfigOption('HARDWARE', 'RAM_SIZE', asset.ramSize);
    if (asset.storageDetails) ensureConfigOption('HARDWARE', 'STORAGE', asset.storageDetails);
  }
  if (asset.screenSize) ensureConfigOption('HARDWARE', 'MONITOR_SIZE', asset.screenSize);
  if (asset.powerRating) ensureConfigOption('HARDWARE', 'UPS_RATING', asset.powerRating);
}

function normalizeAssetRow(row: unknown): Asset {
  const r = row as Omit<Asset, 'hasAssetTag'> & { hasAssetTag?: boolean | number };
  return {
    ...r,
    hasAssetTag: r.hasAssetTag !== 0 && r.hasAssetTag !== false,
  };
}

app.get('/api/assets', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY id DESC').all(branchId);
  res.json(rows.map(normalizeAssetRow));
});

app.post('/api/assets', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const clean = sanitizeAssetByCategory(req.body || {});
  const cleanedCode = normalizeAssetCode(clean.assetCode || '');
  const rawHasTag = clean.hasAssetTag !== false && (clean.hasAssetTag as unknown) !== 0;
  const resolvedHasTag = rawHasTag && cleanedCode.length > 0 && !cleanedCode.endsWith('/');

  let assetCode: string;
  if (resolvedHasTag) {
    assetCode = cleanedCode;
  } else {
    const branchRow = db.prepare('SELECT branchCode FROM branches WHERE id = ?').get(branchId) as
      | { branchCode: string }
      | undefined;
    const existingCodes = (
      db.prepare('SELECT assetCode FROM assets WHERE branchId = ?').all(branchId) as Array<{ assetCode: string }>
    ).map((r) => r.assetCode);
    assetCode = generateNextUnlabeledAssetCode(branchRow?.branchCode || '0000', existingCodes);
  }

  const dup = db
    .prepare('SELECT id FROM assets WHERE branchId = ? AND assetCode = ?')
    .get(branchId, assetCode);
  if (dup) return res.status(409).json({ error: 'تجهیزی با این کد اموال در شعبه فعال ثبت شده است.' });

  const isNet = clean.isNetworkEnabled ? 1 : 0;
  const catVal = String(clean.category || 'کامپیوتر').trim();
  const subVal = String(clean.computerType || '').trim();
  const networkNodeVal = isNet ? String(clean.networkNode || '').trim().toUpperCase() : '';
  const empIdVal = clean.currentEmployeeId ? Number(clean.currentEmployeeId) : null;
  const empNameVal = String(clean.currentEmployeeName || '').trim();
  const statusVal = String(clean.status || (empNameVal ? 'فعال - تحویل' : 'موجود در انبار')).trim();

  if (networkNodeVal) {
    if (!empIdVal && !empNameVal) {
      return res.status(400).json({ error: 'تجهیزی که به نود شبکه متصل است حتماً باید دارای همکار تحویل‌گیرنده باشد.' });
    }
    if (statusVal === 'موجود در انبار' || statusVal === 'اسقاطی') {
      return res.status(400).json({ error: 'تجهیز موجود در انبار یا اسقاطی نمی‌تواند به نود شبکه متصل باشد.' });
    }
    const nodeConflict = checkNodeOccupancyConflict(branchId, networkNodeVal, catVal, subVal);
    if (nodeConflict) {
      if (nodeConflict.code === 'NODE_FAULTY' || !req.body?.forceReplaceNode) {
        return res.status(409).json(nodeConflict);
      }
    }
  }

  const secIpVal = isNet && supportsDualIp(catVal, subVal) ? String(clean.secondaryIpAddress || '').trim() : '';
  const hostNameVal = supportsHostName(catVal, subVal) ? normalizeHostName(clean.hostName) : '';

  const nowTs = Date.now();
  const info = db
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
      assetCode,
      catVal,
      subVal,
      String(clean.brand || '').trim(),
      String(clean.model || '').trim(),
      String(clean.screenSize || '').trim(),
      String(clean.cpuType || '').trim(),
      String(clean.cpuSeries || '').trim(),
      String(clean.ramSize || '').trim(),
      String(clean.storageDetails || '').trim(),
      String(clean.motherboard || '').trim(),
      String(clean.caseName || '').trim(),
      String(clean.powerRating || '').trim(),
      String(clean.serialNumber || '').trim(),
      String(clean.networkNode || '').trim().toUpperCase(),
      hostNameVal,
      String(clean.ipAddress || '').trim(),
      secIpVal,
      String(clean.macAddress || '').trim(),
      String(clean.voipExtension || '').trim(),
      isNet,
      resolvedHasTag ? 1 : 0,
      String(clean.status || (clean.currentEmployeeName ? 'فعال - تحویل' : 'موجود در انبار')).trim(),
      clean.currentEmployeeId ? Number(clean.currentEmployeeId) : null,
      String(clean.currentEmployeeName || '').trim(),
      String(clean.currentLocationName || '').trim(),
      clean.assignedDate ? Number(clean.assignedDate) : clean.currentEmployeeName ? nowTs : null,
      clean.lastMaintenanceDate ? Number(clean.lastMaintenanceDate) : null,
      nowTs,
      String(clean.notes || '').trim()
    );

  const created = normalizeAssetRow(
    db.prepare('SELECT * FROM assets WHERE id = ?').get(Number(info.lastInsertRowid))
  );
  autoLearnAssetOptions(created);
  syncNodeWithAsset(branchId, created);

  // Record initial registration / assignment transfer log
  if (created.currentEmployeeName || created.currentLocationName || !resolvedHasTag) {
    db.prepare(
      `INSERT INTO asset_transfers (branchId, assetId, assetCode, fromEmployeeId, fromEmployeeName, toEmployeeId, toEmployeeName, fromLocation, toLocation, transferDate, transferReason, documentNumber)
       VALUES (?, ?, ?, NULL, '', ?, ?, 'انبار فناوری اطلاعات', ?, ?, ?, '')`
    ).run(
      branchId,
      created.id,
      created.assetCode,
      created.currentEmployeeId,
      created.currentEmployeeName,
      created.currentLocationName || 'انبار فناوری اطلاعات',
      created.assignedDate || Date.now(),
      resolvedHasTag ? 'ثبت تجهیز جدید' : 'ثبت تجهیز فاقد برچسب'
    );
  }

  res.status(201).json(created);
});

app.put('/api/assets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const prevRaw = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
  if (!prevRaw) return res.status(404).json({ error: 'تجهیز یافت نشد.' });
  const prev = normalizeAssetRow(prevRaw);

  const clean = sanitizeAssetByCategory(req.body || {});
  const cleanedCode = normalizeAssetCode(clean.assetCode ?? '');
  const rawHasTag =
    clean.hasAssetTag !== undefined
      ? clean.hasAssetTag !== false && (clean.hasAssetTag as unknown) !== 0
      : prev.hasAssetTag;
  const resolvedHasTag = rawHasTag && cleanedCode.length > 0 && !cleanedCode.endsWith('/');

  let assetCode: string;
  if (resolvedHasTag) {
    assetCode = cleanedCode;
  } else if (prev.assetCode.trim().toUpperCase().startsWith('NT-')) {
    assetCode = prev.assetCode.trim().toUpperCase();
  } else if (cleanedCode.toUpperCase().startsWith('NT-')) {
    assetCode = cleanedCode.toUpperCase();
  } else {
    const branchRow = db.prepare('SELECT branchCode FROM branches WHERE id = ?').get(prev.branchId) as
      | { branchCode: string }
      | undefined;
    const existingCodes = (
      db.prepare('SELECT assetCode FROM assets WHERE branchId = ? AND id != ?').all(prev.branchId, id) as Array<{
        assetCode: string;
      }>
    ).map((r) => r.assetCode);
    assetCode = generateNextUnlabeledAssetCode(branchRow?.branchCode || '0000', existingCodes);
  }

  const dup = db
    .prepare('SELECT id FROM assets WHERE branchId = ? AND assetCode = ? AND id != ?')
    .get(prev.branchId, assetCode, id);
  if (dup) return res.status(409).json({ error: 'کد اموال تکراری است.' });

  const isNet = clean.isNetworkEnabled ? 1 : 0;
  const catVal = String(clean.category || prev.category).trim();
  const subVal = String(clean.computerType ?? '').trim();
  const networkNodeVal = isNet ? String(clean.networkNode ?? '').trim().toUpperCase() : '';
  const empIdVal = clean.currentEmployeeId ? Number(clean.currentEmployeeId) : null;
  const empNameVal = String(clean.currentEmployeeName ?? '').trim();
  const statusVal = String(clean.status || prev.status).trim();

  if (networkNodeVal) {
    if (!empIdVal && !empNameVal) {
      return res.status(400).json({ error: 'تجهیزی که به نود شبکه متصل است حتماً باید دارای همکار تحویل‌گیرنده باشد.' });
    }
    if (statusVal === 'موجود در انبار' || statusVal === 'اسقاطی') {
      return res.status(400).json({ error: 'تجهیز موجود در انبار یا اسقاطی نمی‌تواند به نود شبکه متصل باشد.' });
    }
    const nodeConflict = checkNodeOccupancyConflict(prev.branchId, networkNodeVal, catVal, subVal, id);
    if (nodeConflict) {
      if (nodeConflict.code === 'NODE_FAULTY' || !req.body?.forceReplaceNode) {
        return res.status(409).json(nodeConflict);
      }
    }
  }

  const secIpVal = isNet && supportsDualIp(catVal, subVal) ? String(clean.secondaryIpAddress ?? '').trim() : '';
  const hostNameVal = supportsHostName(catVal, subVal) ? normalizeHostName(clean.hostName ?? prev.hostName) : '';

  const updateTx = db.transaction(() => {
    db.prepare(
      `UPDATE assets SET
        assetCode=?, category=?, computerType=?, brand=?, model=?, screenSize=?,
        cpuType=?, cpuSeries=?, ramSize=?, storageDetails=?, motherboard=?, caseName=?, powerRating=?,
        serialNumber=?, networkNode=?, hostName=?, ipAddress=?, secondaryIpAddress=?, macAddress=?, voipExtension=?, isNetworkEnabled=?, hasAssetTag=?,
        status=?, currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?,
        assignedDate=?, lastMaintenanceDate=?, updatedAt=?, notes=?
       WHERE id=?`
    ).run(
      assetCode,
      catVal,
      subVal,
      String(clean.brand ?? '').trim(),
      String(clean.model ?? '').trim(),
      String(clean.screenSize ?? '').trim(),
      String(clean.cpuType ?? '').trim(),
      String(clean.cpuSeries ?? '').trim(),
      String(clean.ramSize ?? '').trim(),
      String(clean.storageDetails ?? '').trim(),
      String(clean.motherboard ?? '').trim(),
      String(clean.caseName ?? '').trim(),
      String(clean.powerRating ?? '').trim(),
      String(clean.serialNumber ?? '').trim(),
      String(clean.networkNode ?? '').trim().toUpperCase(),
      hostNameVal,
      String(clean.ipAddress ?? '').trim(),
      secIpVal,
      String(clean.macAddress ?? '').trim(),
      String(clean.voipExtension ?? '').trim(),
      isNet,
      resolvedHasTag ? 1 : 0,
      String(clean.status || prev.status).trim(),
      clean.currentEmployeeId ? Number(clean.currentEmployeeId) : null,
      String(clean.currentEmployeeName ?? '').trim(),
      String(clean.currentLocationName ?? '').trim(),
      clean.assignedDate !== undefined ? clean.assignedDate : prev.assignedDate,
      clean.lastMaintenanceDate !== undefined ? clean.lastMaintenanceDate : prev.lastMaintenanceDate,
      Date.now(),
      String(clean.notes ?? '').trim(),
      id
    );

    if (assetCode !== prev.assetCode) {
      db.prepare('UPDATE asset_transfers SET assetCode = ? WHERE assetId = ?').run(assetCode, id);
      db.prepare('UPDATE maintenance_tickets SET assetCode = ? WHERE assetId = ?').run(assetCode, id);
      db.prepare('UPDATE maintenance_logs SET assetCode = ? WHERE assetId = ?').run(assetCode, id);
      db.prepare('UPDATE consumables SET currentAssetCode = ? WHERE branchId = ? AND currentAssetCode = ?').run(
        assetCode,
        prev.branchId,
        prev.assetCode
      );
      db.prepare('UPDATE consumable_issues SET assetCode = ? WHERE assetId = ?').run(assetCode, id);
    }
  });
  updateTx();

  const updated = normalizeAssetRow(db.prepare('SELECT * FROM assets WHERE id = ?').get(id));
  autoLearnAssetOptions(updated);
  syncNodeWithAsset(prev.branchId, updated, prev.networkNode);
  res.json(updated);
});

app.delete('/api/assets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const prevRaw = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
  const prev = prevRaw ? normalizeAssetRow(prevRaw) : null;
  const boundNodes = prev
    ? (db
        .prepare('SELECT nodeCode FROM network_nodes WHERE branchId=? AND (connectedAssetId=? OR voipAssetId=?)')
        .all(prev.branchId, id, id) as Array<{ nodeCode: string }>)
    : [];
  db.prepare('DELETE FROM assets WHERE id = ?').run(id);
  if (prev) {
    const codes = new Set<string>();
    if (prev.networkNode) codes.add(prev.networkNode.trim().toUpperCase());
    boundNodes.forEach((n) => n.nodeCode && codes.add(n.nodeCode.trim().toUpperCase()));
    codes.forEach((code) => reconcileNetworkNode(prev.branchId, code));
  }
  res.json({ ok: true });
});

app.post('/api/assets/:id/transfer', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const assetRaw = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
  if (!assetRaw) return res.status(404).json({ error: 'تجهیز یافت نشد.' });
  const asset = normalizeAssetRow(assetRaw);

  const toEmployeeId = req.body?.toEmployeeId ? Number(req.body.toEmployeeId) : null;
  const toEmployeeName = String(req.body?.toEmployeeName ?? '').trim();
  const toLocation = String(req.body?.toLocation ?? '').trim();
  const baseTransferReason = String(req.body?.transferReason ?? '').trim() || 'جابجایی بین واحدها';
  const documentNumber = toEnglishDigits(String(req.body?.documentNumber ?? '')).trim();
  const newStatus = String(req.body?.status ?? asset.status).trim();
  const transferDate = Number(req.body?.transferDate) || Date.now();
  const returningToStorage = newStatus === 'موجود در انبار' || newStatus === 'اسقاطی';
  const isRepairTransfer = newStatus === 'در انتظار تعمیر' || newStatus === 'در حال تعمیر';

  const isNetAsset = Boolean(asset.isNetworkEnabled);
  const canHost = supportsHostName(asset.category, asset.computerType);
  const canDual = supportsDualIp(asset.category, asset.computerType);
  const isVoip = isVoipPhoneCategory(asset.category, asset.computerType);

  const rawNodeAction = String(req.body?.nodeAction ?? '').trim().toUpperCase();
  const nodeAction: 'KEEP' | 'RELEASE' | 'MOVE' = returningToStorage
    ? 'RELEASE'
    : rawNodeAction === 'RELEASE' || rawNodeAction === 'MOVE' || rawNodeAction === 'KEEP'
      ? (rawNodeAction as 'KEEP' | 'RELEASE' | 'MOVE')
      : isRepairTransfer
        ? 'KEEP'
        : 'KEEP';

  let nextNetworkNode = asset.networkNode || '';
  if (isNetAsset) {
    if (nodeAction === 'RELEASE') {
      nextNetworkNode = '';
    } else if (nodeAction === 'MOVE') {
      nextNetworkNode = String(req.body?.newNetworkNode ?? '').trim().toUpperCase();
    }
  } else {
    nextNetworkNode = '';
  }

  if (nextNetworkNode) {
    if (returningToStorage) {
      return res.status(400).json({ error: 'تجهیز موجود در انبار یا اسقاطی نمی‌تواند به نود شبکه متصل باشد.' });
    }
    if (!toEmployeeId && !toEmployeeName && !isRepairTransfer) {
      return res.status(400).json({ error: 'تجهیز متصل به نود شبکه باید دارای همکار تحویل‌گیرنده باشد.' });
    }
    const nodeConflict = checkNodeOccupancyConflict(
      asset.branchId,
      nextNetworkNode,
      asset.category,
      asset.computerType || '',
      asset.id
    );
    if (nodeConflict) {
      if (nodeConflict.code === 'NODE_FAULTY' || !req.body?.forceReplaceNode) {
        return res.status(409).json(nodeConflict);
      }
    }
  }

  const clearNetCreds =
    returningToStorage && req.body?.clearNetworkCredentials !== false;
  const updateNetFields = Boolean(req.body?.updateNetworkFields);

  let nextIp = asset.ipAddress || '';
  let nextSecondaryIp = canDual ? (asset.secondaryIpAddress || '') : '';
  let nextHostName = canHost ? (asset.hostName || '') : '';
  let nextVoipExt = isVoip ? (asset.voipExtension || '') : '';

  if (clearNetCreds) {
    nextIp = '';
    nextSecondaryIp = '';
    nextHostName = '';
    nextVoipExt = '';
  } else if (updateNetFields && isNetAsset) {
    if (req.body?.ipAddress !== undefined) {
      nextIp = normalizeIpValue(String(req.body.ipAddress));
    }
    if (canDual && req.body?.secondaryIpAddress !== undefined) {
      const cleanSec = toEnglishDigits(String(req.body.secondaryIpAddress)).trim();
      nextSecondaryIp = isDhcpIp(nextIp) || isDhcpIp(cleanSec) ? '' : cleanSec;
    } else if (isDhcpIp(nextIp)) {
      nextSecondaryIp = '';
    }
    if (canHost && req.body?.hostName !== undefined) {
      nextHostName = normalizeHostName(String(req.body.hostName));
    }
    if (isVoip && req.body?.voipExtension !== undefined) {
      nextVoipExt = toEnglishDigits(String(req.body.voipExtension)).trim();
    }
  }

  // Validate static IP conflicts against other assets in the same branch
  const checkStaticConflict = (ipVal: string): string | null => {
    const clean = ipVal.trim();
    if (!clean || isDhcpIp(clean)) return null;
    const conflict = db
      .prepare(
        'SELECT assetCode, currentEmployeeName FROM assets WHERE branchId = ? AND id != ? AND (TRIM(ipAddress) = ? OR TRIM(secondaryIpAddress) = ?)'
      )
      .get(asset.branchId, asset.id, clean, clean) as { assetCode: string; currentEmployeeName: string } | undefined;
    if (conflict) {
      return `آدرس IP ${clean} قبلاً به تجهیز ${conflict.assetCode}${conflict.currentEmployeeName ? ` (${conflict.currentEmployeeName})` : ''} اختصاص یافته است.`;
    }
    return null;
  };

  if (isNetAsset && !returningToStorage) {
    const ipErr = checkStaticConflict(nextIp) || checkStaticConflict(nextSecondaryIp);
    if (ipErr) {
      return res.status(409).json({ error: ipErr });
    }
  }

  // Build transparent audit summary of any network/node/hostname changes made during transfer
  const netNotes: string[] = [];
  if ((asset.networkNode || '') !== nextNetworkNode) {
    if (!nextNetworkNode) {
      netNotes.push(`آزادسازی نود ${asset.networkNode}`);
    } else if (!asset.networkNode) {
      netNotes.push(`اتصال به نود ${nextNetworkNode}`);
    } else {
      netNotes.push(`نود ${asset.networkNode} ← ${nextNetworkNode}`);
    }
  }
  if ((asset.ipAddress || '') !== nextIp) {
    netNotes.push(nextIp ? `IP: ${nextIp}` : 'پاکسازی IP');
  }
  if (canHost && (asset.hostName || '') !== nextHostName) {
    netNotes.push(nextHostName ? `نام سیستم: ${nextHostName}` : 'پاکسازی نام سیستم');
  }
  if (isVoip && (asset.voipExtension || '') !== nextVoipExt) {
    netNotes.push(nextVoipExt ? `داخلی: ${nextVoipExt}` : 'پاکسازی داخلی');
  }
  const fullReason =
    netNotes.length > 0 ? `${baseTransferReason} (${netNotes.join(' · ')})` : baseTransferReason;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO asset_transfers (branchId, assetId, assetCode, fromEmployeeId, fromEmployeeName, toEmployeeId, toEmployeeName, fromLocation, toLocation, transferDate, transferReason, documentNumber)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      asset.branchId,
      asset.id,
      asset.assetCode,
      asset.currentEmployeeId,
      asset.currentEmployeeName,
      returningToStorage ? null : toEmployeeId,
      returningToStorage ? '' : toEmployeeName,
      asset.currentLocationName,
      returningToStorage ? toLocation || 'انبار فناوری اطلاعات' : toLocation,
      transferDate,
      fullReason,
      documentNumber
    );

    if (returningToStorage) {
      db.prepare(
        `UPDATE assets
         SET currentEmployeeId=NULL, currentEmployeeName='', currentLocationName=?, assignedDate=?, updatedAt=?, status=?,
             networkNode='', ipAddress=?, secondaryIpAddress=?, hostName=?, voipExtension=?
         WHERE id=?`
      ).run(
        toLocation || 'انبار فناوری اطلاعات',
        transferDate,
        Date.now(),
        newStatus,
        nextIp,
        nextSecondaryIp,
        nextHostName,
        nextVoipExt,
        asset.id
      );
    } else {
      db.prepare(
        `UPDATE assets
         SET currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?, assignedDate=?, updatedAt=?, status=?,
             networkNode=?, ipAddress=?, secondaryIpAddress=?, hostName=?, voipExtension=?
         WHERE id=?`
      ).run(
        toEmployeeId,
        toEmployeeName,
        toLocation,
        transferDate,
        Date.now(),
        newStatus,
        nextNetworkNode,
        nextIp,
        nextSecondaryIp,
        nextHostName,
        nextVoipExt,
        asset.id
      );
    }
  });

  tx();
  const updated = normalizeAssetRow(db.prepare('SELECT * FROM assets WHERE id = ?').get(id));
  syncNodeWithAsset(asset.branchId, updated, asset.networkNode);
  res.json(updated);
});

app.get('/api/transfers', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const assetId = req.query.assetId ? parsePositiveInt(req.query.assetId) : null;
  const rows = assetId
    ? db
        .prepare('SELECT * FROM asset_transfers WHERE branchId = ? AND assetId = ? ORDER BY transferDate DESC, id DESC')
        .all(branchId, assetId)
    : db
        .prepare('SELECT * FROM asset_transfers WHERE branchId = ? ORDER BY transferDate DESC, id DESC LIMIT 200')
        .all(branchId);
  res.json(rows);
});

// ---------------------------------------------------------------------------
// 6. Maintenance Tickets & Logs
// ---------------------------------------------------------------------------
app.get('/api/tickets', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC, id DESC').all(branchId);
  res.json(rows);
});

app.post('/api/tickets', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const issueDescription = String(req.body?.issueDescription ?? '').trim();
  if (!issueDescription) return res.status(400).json({ error: 'شرح ایراد الزامی است.' });

  const branch = db.prepare('SELECT branchCode, itOfficerName FROM branches WHERE id = ?').get(branchId) as
    | { branchCode: string; itOfficerName: string }
    | undefined;
  const branchEmployees = db
    .prepare('SELECT fullName, roleTitle FROM employees WHERE branchId = ?')
    .all(branchId) as Array<{ fullName: string; roleTitle: string }>;
  const effectiveItOfficer = resolveBranchItOfficer(branch?.itOfficerName, branchEmployees);

  const count = (db.prepare('SELECT COUNT(*) as c FROM maintenance_tickets WHERE branchId = ?').get(branchId) as { c: number }).c;
  const ticketNumber =
    toEnglishDigits(String(req.body?.ticketNumber ?? '')).trim() ||
    `TK-${branch?.branchCode || '0000'}-${String(count + 1).padStart(4, '0')}`;

  const assetId = req.body?.assetId ? Number(req.body.assetId) : null;
  const sentDate = Number(req.body?.sentDate) || Date.now();
  const status = String(req.body?.status || 'در انتظار تعمیر').trim();
  const repairLocation = String(req.body?.repairLocation ?? 'درون‌سازمانی').trim();
  const vendorOrServiceCenter = String(req.body?.vendorOrServiceCenter ?? '').trim();

  const info = db
    .prepare(
      `INSERT INTO maintenance_tickets (
        branchId, ticketNumber, assetId, assetCode, assetTitle, employeeName, locationName,
        issueDescription, repairType, repairLocation, vendorOrServiceCenter, priority, status,
        sentDate, returnDate, costAmount, solutionNotes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      branchId,
      ticketNumber,
      assetId,
      normalizeAssetCode(String(req.body?.assetCode ?? '')),
      String(req.body?.assetTitle ?? '').trim(),
      String(req.body?.employeeName ?? '').trim(),
      String(req.body?.locationName ?? '').trim(),
      issueDescription,
      String(req.body?.repairType ?? '').trim(),
      repairLocation,
      vendorOrServiceCenter,
      String(req.body?.priority ?? 'عادی').trim(),
      status,
      sentDate,
      req.body?.returnDate ? Number(req.body.returnDate) : null,
      Number(req.body?.costAmount) || 0,
      String(req.body?.solutionNotes ?? '').trim()
    );

  const ticketId = Number(info.lastInsertRowid);
  const isClosedOnCreate = ['تکمیل شده', 'تعمیر شده', 'تحویل شده'].includes(status);
  if (assetId && !isClosedOnCreate) {
    const assetRepairStatus = status === 'در حال تعمیر' ? 'در حال تعمیر' : 'در انتظار تعمیر';
    db.prepare('UPDATE assets SET status=?, lastMaintenanceDate=?, updatedAt=? WHERE id=?').run(
      assetRepairStatus,
      sentDate,
      Date.now(),
      assetId
    );
  }
  const createNote = [
    issueDescription,
    vendorOrServiceCenter ? `مرکز تعمیر: ${vendorOrServiceCenter}` : `محل تعمیر: ${repairLocation}`,
  ]
    .filter(Boolean)
    .join(' | ');
  db.prepare(
    `INSERT INTO maintenance_logs (branchId, assetId, assetCode, ticketId, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed, costAmount, notes, loggedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
  ).run(
    branchId,
    assetId,
    normalizeAssetCode(String(req.body?.assetCode ?? '')),
    ticketId,
    ticketNumber,
    'ثبت خرابی و تیکت تعمیر',
    status,
    String(req.body?.technicianName ?? '').trim() || effectiveItOfficer,
    Number(req.body?.costAmount) || 0,
    createNote,
    Date.now()
  );

  res.status(201).json(db.prepare('SELECT * FROM maintenance_tickets WHERE id = ?').get(ticketId));
});

app.put('/api/tickets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM maintenance_tickets WHERE id = ?').get(id) as MaintenanceTicket | undefined;
  if (!prev) return res.status(404).json({ error: 'تیکت یافت نشد.' });

  const status = String(req.body?.status || prev.status).trim();
  const isClosed = ['تکمیل شده', 'تعمیر شده', 'تحویل شده'].includes(status);
  const returnDate = req.body?.returnDate !== undefined ? req.body.returnDate : isClosed ? Date.now() : prev.returnDate;
  const nextIssue = String(req.body?.issueDescription ?? prev.issueDescription).trim();
  const nextRepairType = String(req.body?.repairType ?? prev.repairType).trim();
  const nextRepairLoc = String(req.body?.repairLocation ?? prev.repairLocation).trim();
  const nextVendor = String(req.body?.vendorOrServiceCenter ?? prev.vendorOrServiceCenter).trim();
  const nextPriority = String(req.body?.priority ?? prev.priority).trim();
  const nextCost = Number(req.body?.costAmount ?? prev.costAmount) || 0;
  const nextSolution = String(req.body?.solutionNotes ?? prev.solutionNotes).trim();

  db.prepare(
    `UPDATE maintenance_tickets SET
      issueDescription=?, repairType=?, repairLocation=?, vendorOrServiceCenter=?,
      priority=?, status=?, returnDate=?, costAmount=?, solutionNotes=?
     WHERE id=?`
  ).run(
    nextIssue,
    nextRepairType,
    nextRepairLoc,
    nextVendor,
    nextPriority,
    status,
    returnDate,
    nextCost,
    nextSolution,
    id
  );

  let appliedAssetStatus = '';
  if (prev.assetId) {
    if (isClosed) {
      const targetAsset = db
        .prepare('SELECT currentEmployeeId, currentEmployeeName, networkNode FROM assets WHERE id = ?')
        .get(prev.assetId) as { currentEmployeeId: number | null; currentEmployeeName: string; networkNode: string } | undefined;
      const requestedStatus = String(req.body?.assetStatusAfterRepair ?? '').trim();
      const hasCustodian = Boolean(targetAsset && (targetAsset.currentEmployeeId || targetAsset.currentEmployeeName));
      let restoredStatus = hasCustodian ? 'فعال - تحویل' : 'موجود در انبار';
      if (requestedStatus === 'اسقاطی') {
        restoredStatus = 'اسقاطی';
      } else if (requestedStatus === 'موجود در انبار') {
        restoredStatus = 'موجود در انبار';
      } else if (requestedStatus === 'فعال - تحویل' && hasCustodian) {
        restoredStatus = 'فعال - تحویل';
      }
      appliedAssetStatus = restoredStatus;
      const now = Date.now();
      if (restoredStatus === 'اسقاطی' || restoredStatus === 'موجود در انبار') {
        const prevNode = targetAsset?.networkNode || '';
        db.prepare(
          `UPDATE assets SET status=?, currentEmployeeId=NULL, currentEmployeeName='', networkNode='', ipAddress='', secondaryIpAddress='', lastMaintenanceDate=?, updatedAt=? WHERE id=?`
        ).run(restoredStatus, now, now, prev.assetId);
        if (prevNode) reconcileNetworkNode(prev.branchId, prevNode);
      } else {
        db.prepare('UPDATE assets SET status=?, lastMaintenanceDate=?, updatedAt=? WHERE id=?').run(
          restoredStatus,
          now,
          now,
          prev.assetId
        );
      }
    } else {
      const assetRepairStatus = status === 'در حال تعمیر' ? 'در حال تعمیر' : 'در انتظار تعمیر';
      appliedAssetStatus = assetRepairStatus;
      db.prepare('UPDATE assets SET status=?, updatedAt=? WHERE id=?').run(assetRepairStatus, Date.now(), prev.assetId);
    }
  }

  const actionNote = String(req.body?.actionNote ?? '').trim();
  if (status !== prev.status || actionNote) {
    const branch = db.prepare('SELECT itOfficerName FROM branches WHERE id = ?').get(prev.branchId) as
      | { itOfficerName: string }
      | undefined;
    const branchEmployees = db
      .prepare('SELECT fullName, roleTitle FROM employees WHERE branchId = ?')
      .all(prev.branchId) as Array<{ fullName: string; roleTitle: string }>;
    const technicianName =
      String(req.body?.technicianName ?? '').trim() ||
      resolveBranchItOfficer(branch?.itOfficerName, branchEmployees);

    const actionTitle =
      status === 'در حال تعمیر' && prev.status !== 'در حال تعمیر'
        ? 'شروع عملیات تعمیر'
        : isClosed && prev.status !== status
          ? 'تکمیل تعمیر و تحویل تجهیز'
          : status !== prev.status
            ? `تغییر وضعیت به ${status}`
            : 'ثبت گزارش پیگیری تعمیر';

    const logNotes = [
      actionNote || nextSolution || (status === 'در حال تعمیر' ? `شروع تعمیر (${nextVendor || nextRepairLoc})` : ''),
      isClosed && appliedAssetStatus ? `وضعیت جدید تجهیز: ${appliedAssetStatus}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    db.prepare(
      `INSERT INTO maintenance_logs (branchId, assetId, assetCode, ticketId, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed, costAmount, notes, loggedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      prev.branchId,
      prev.assetId,
      prev.assetCode,
      prev.id,
      prev.ticketNumber,
      actionTitle,
      status,
      technicianName,
      String(req.body?.partsUsed ?? '').trim(),
      nextCost,
      logNotes,
      Date.now()
    );
  }

  res.json(db.prepare('SELECT * FROM maintenance_tickets WHERE id = ?').get(id));
});

app.delete('/api/tickets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare('DELETE FROM maintenance_tickets WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/maintenance-logs', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const ticketId = req.query.ticketId ? parsePositiveInt(req.query.ticketId) : null;
  const rows = ticketId
    ? db
        .prepare('SELECT * FROM maintenance_logs WHERE branchId = ? AND ticketId = ? ORDER BY loggedAt DESC, id DESC')
        .all(branchId, ticketId)
    : db
        .prepare('SELECT * FROM maintenance_logs WHERE branchId = ? ORDER BY loggedAt DESC, id DESC LIMIT 200')
        .all(branchId);
  res.json(rows);
});

app.post('/api/maintenance-logs', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const actionTitle = String(req.body?.actionTitle ?? '').trim();
  if (!actionTitle) return res.status(400).json({ error: 'عنوان اقدام الزامی است.' });
  const info = db
    .prepare(
      `INSERT INTO maintenance_logs (branchId, assetId, assetCode, ticketId, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed, costAmount, notes, loggedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      branchId,
      req.body?.assetId ? Number(req.body.assetId) : null,
      normalizeAssetCode(String(req.body?.assetCode ?? '')),
      req.body?.ticketId ? Number(req.body.ticketId) : null,
      String(req.body?.ticketNumber ?? '').trim(),
      actionTitle,
      String(req.body?.statusSnapshot ?? '').trim(),
      String(req.body?.technicianName ?? '').trim(),
      String(req.body?.partsUsed ?? '').trim(),
      Number(req.body?.costAmount) || 0,
      String(req.body?.notes ?? '').trim(),
      Date.now()
    );
  res.status(201).json(db.prepare('SELECT * FROM maintenance_logs WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.delete('/api/maintenance-logs/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare('DELETE FROM maintenance_logs WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 7. Network Nodes & Patch Panels (NO VLAN, NO SwitchPort)
// ---------------------------------------------------------------------------
app.get('/api/network-nodes', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db
    .prepare('SELECT * FROM network_nodes WHERE branchId = ? ORDER BY patchPanel ASC, portNumber ASC')
    .all(branchId) as NetworkNode[];
  res.json(rows.map(enrichNetworkNodeRow));
});

app.post('/api/network-nodes/panel', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const patchPanel = String(req.body?.patchPanel ?? '').trim().toUpperCase();
  if (!patchPanel || !/^[A-Z0-9_-]{1,6}$/.test(patchPanel)) {
    return res.status(400).json({ error: 'نام پچ‌پنل باید حروف یا عدد انگلیسی کوتاه باشد (مثلاً G).' });
  }
  const portCount = Number(req.body?.portCount) || 24;
  const rackLocation = String(req.body?.rackLocation ?? '').trim() || 'رک شعبه اصلی';
  const created = createPatchPanelPorts(branchId, patchPanel, portCount, rackLocation);
  res.status(201).json({ patchPanel, created });
});

app.put('/api/network-nodes/panel/:panel/rename', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const oldPanel = String(req.params.panel ?? '').trim().toUpperCase();
  const newPanel = String(req.body?.newPanel ?? '').trim().toUpperCase();
  if (!oldPanel || !newPanel || !/^[A-Z0-9_-]{1,6}$/.test(newPanel)) {
    return res.status(400).json({ error: 'نام جدید پچ‌پنل باید حروف یا عدد انگلیسی کوتاه باشد (مثلاً G).' });
  }
  if (oldPanel === newPanel) {
    return res.json({ ok: true, patchPanel: newPanel, updated: 0 });
  }

  const oldNodes = db
    .prepare('SELECT id, portNumber, nodeCode, connectedAssetId FROM network_nodes WHERE branchId = ? AND UPPER(patchPanel) = ?')
    .all(branchId, oldPanel) as Array<{ id: number; portNumber: number; nodeCode: string; connectedAssetId: number | null }>;
  if (oldNodes.length === 0) {
    return res.status(404).json({ error: 'پچ‌پنل مورد نظر در این شعبه یافت نشد.' });
  }

  const conflict = db
    .prepare('SELECT id FROM network_nodes WHERE branchId = ? AND UPPER(patchPanel) = ? LIMIT 1')
    .get(branchId, newPanel);
  if (conflict) {
    return res.status(409).json({ error: `پچ‌پنل «${newPanel}» هم‌اکنون در این شعبه وجود دارد.` });
  }

  const nowTs = Date.now();
  const renameTx = db.transaction(() => {
    const updNode = db.prepare('UPDATE network_nodes SET patchPanel = ?, nodeCode = ? WHERE id = ?');
    const updAssetByCode = db.prepare(
      'UPDATE assets SET networkNode = ?, updatedAt = ? WHERE branchId = ? AND UPPER(networkNode) = UPPER(?)'
    );
    for (const n of oldNodes) {
      const nextCode = `${newPanel}${String(n.portNumber).padStart(2, '0')}`;
      updNode.run(newPanel, nextCode, n.id);
      updAssetByCode.run(nextCode, nowTs, branchId, n.nodeCode);
    }
  });
  renameTx();

  res.json({ ok: true, patchPanel: newPanel, updated: oldNodes.length });
});

app.delete('/api/network-nodes/panel/:panel', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const panel = String(req.params.panel ?? '').trim().toUpperCase();
  const panelNodes = db
    .prepare('SELECT nodeCode FROM network_nodes WHERE branchId = ? AND UPPER(patchPanel) = ?')
    .all(branchId, panel) as Array<{ nodeCode: string }>;
  const delTx = db.transaction(() => {
    const nowTs = Date.now();
    for (const pn of panelNodes) {
      db.prepare(
        "UPDATE assets SET networkNode='', ipAddress='', secondaryIpAddress='', updatedAt=? WHERE branchId=? AND UPPER(networkNode)=UPPER(?)"
      ).run(nowTs, branchId, pn.nodeCode);
    }
    db.prepare('DELETE FROM network_nodes WHERE branchId = ? AND UPPER(patchPanel) = ?').run(branchId, panel);
  });
  delTx();
  res.json({ ok: true });
});

app.put('/api/network-nodes/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه پورت معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id) as NetworkNode | undefined;
  if (!prev) return res.status(404).json({ error: 'پورت یافت نشد.' });

  const status = ['idle', 'active', 'reserved', 'faulty'].includes(String(req.body?.status))
    ? String(req.body.status)
    : prev.status;
  const clearBinding = status === 'idle' || status === 'faulty';
  const rawConnectedId = clearBinding ? null : (req.body?.connectedAssetId ? Number(req.body.connectedAssetId) : null);
  const rawVoipId = clearBinding
    ? null
    : req.body?.voipAssetId !== undefined
      ? (req.body.voipAssetId ? Number(req.body.voipAssetId) : null)
      : (prev.voipAssetId ?? null);

  const connectedAsset = rawConnectedId
    ? (db.prepare('SELECT * FROM assets WHERE id = ?').get(rawConnectedId) as Asset | undefined)
    : undefined;
  let voipAsset = rawVoipId
    ? (db.prepare('SELECT * FROM assets WHERE id = ?').get(rawVoipId) as Asset | undefined)
    : undefined;

  if (!clearBinding) {
    if (connectedAsset && !connectedAsset.currentEmployeeId && !(connectedAsset.currentEmployeeName || '').trim()) {
      return res.status(400).json({
        error: `تجهیز ${connectedAsset.assetCode} فاقد همکار تحویل‌گیرنده است؛ ابتدا در بخش تجهیزات تحویل‌گیرنده آن را مشخص کنید.`,
      });
    }
    if (voipAsset && !voipAsset.currentEmployeeId && !(voipAsset.currentEmployeeName || '').trim()) {
      return res.status(400).json({
        error: `تلفن VoIP با کد ${voipAsset.assetCode} فاقد همکار تحویل‌گیرنده است؛ ابتدا تحویل‌گیرنده آن را مشخص کنید.`,
      });
    }
  }

  // If the primary connected asset IS a VoIP phone itself, mirror it into voipAsset
  if (connectedAsset && classifyNodeRole(connectedAsset.category, connectedAsset.computerType) === 'VOIP') {
    voipAsset = connectedAsset;
  } else if (connectedAsset && classifyNodeRole(connectedAsset.category, connectedAsset.computerType) !== 'COMPUTER') {
    // Only Computers can share a node with a pass-through VoIP phone; Scanners/Printers/Servers/Network devices are exclusive
    voipAsset = undefined;
  }

  let connectedAssetId = connectedAsset ? connectedAsset.id : (voipAsset ? voipAsset.id : null);
  const voipAssetId = voipAsset ? voipAsset.id : null;
  const connectedDeviceTitle = clearBinding
    ? ''
    : String(req.body?.connectedDeviceTitle ?? '').trim() ||
      (connectedAsset ? buildAssetNodeTitle(normalizeAssetRow(connectedAsset)) : voipAsset ? buildAssetNodeTitle(normalizeAssetRow(voipAsset)) : '');
  const voipDeviceTitle = clearBinding || !voipAsset ? '' : buildAssetNodeTitle(normalizeAssetRow(voipAsset));
  const voipExtension = clearBinding || !voipAsset ? '' : resolveEffectiveVoipExtension(voipAsset);

  const rawIp = clearBinding ? '' : toEnglishDigits(String(req.body?.ipAddress ?? '')).trim();
  const ipAddress = normalizeIpValue(rawIp);
  let secondaryIpAddress = clearBinding || isDhcpIp(ipAddress) ? '' : toEnglishDigits(String(req.body?.secondaryIpAddress ?? '')).trim();
  const locationOrUser = clearBinding ? '' : String(req.body?.locationOrUser ?? '').trim();
  const rackLocation = String(req.body?.rackLocation ?? prev.rackLocation).trim() || 'رک سوئیچ‌ها';
  const resolvedHostName = clearBinding
    ? ''
    : req.body?.hostName !== undefined
      ? normalizeHostName(String(req.body.hostName))
      : connectedAsset && supportsHostName(connectedAsset.category, connectedAsset.computerType)
        ? normalizeHostName(connectedAsset.hostName)
        : '';

  if (connectedAsset && !supportsDualIp(connectedAsset.category, connectedAsset.computerType)) {
    secondaryIpAddress = '';
  }

  const nowTs = Date.now();
  const updateNodeTx = db.transaction(() => {
    db.prepare(
      `UPDATE network_nodes
       SET status=?, connectedAssetId=?, connectedDeviceTitle=?,
           voipAssetId=?, voipDeviceTitle=?, voipExtension=?, hostName=?,
           ipAddress=?, secondaryIpAddress=?, vlan='', switchPort='', locationOrUser=?, rackLocation=?
       WHERE id=?`
    ).run(
      status,
      connectedAssetId,
      connectedDeviceTitle,
      voipAssetId,
      voipDeviceTitle,
      voipExtension,
      resolvedHostName,
      ipAddress,
      secondaryIpAddress,
      locationOrUser,
      rackLocation,
      id
    );

    const activeBoundIds = new Set<number>();
    if (connectedAssetId) activeBoundIds.add(connectedAssetId);
    if (voipAssetId) activeBoundIds.add(voipAssetId);

    // Detach any assets previously pointing to this node (by nodeCode OR by stored IDs) that are no longer bound to it
    const previouslyOnNode = db
      .prepare(
        `SELECT id, ipAddress FROM assets
         WHERE branchId=? AND (
           UPPER(TRIM(networkNode))=UPPER(?)
           OR id = ?
           OR id = ?
         )`
      )
      .all(prev.branchId, prev.nodeCode, prev.connectedAssetId ?? -1, prev.voipAssetId ?? -1) as Array<{
      id: number;
      ipAddress: string;
    }>;
    for (const oldA of previouslyOnNode) {
      if (!activeBoundIds.has(oldA.id)) {
        db.prepare(
          "UPDATE assets SET networkNode='', ipAddress='', secondaryIpAddress='', isNetworkEnabled=0, updatedAt=? WHERE id=?"
        ).run(nowTs, oldA.id);
      }
    }

    if (connectedAssetId) {
      const prevNodeOfPrimary = (
        db.prepare('SELECT networkNode FROM assets WHERE id=?').get(connectedAssetId) as { networkNode: string } | undefined
      )?.networkNode;
      if (connectedAsset && supportsHostName(connectedAsset.category, connectedAsset.computerType) && req.body?.hostName !== undefined) {
        db.prepare(
          'UPDATE assets SET networkNode=?, hostName=?, ipAddress=?, secondaryIpAddress=?, isNetworkEnabled=1, updatedAt=? WHERE id=?'
        ).run(prev.nodeCode, resolvedHostName, ipAddress, secondaryIpAddress, nowTs, connectedAssetId);
      } else {
        db.prepare(
          'UPDATE assets SET networkNode=?, ipAddress=?, secondaryIpAddress=?, isNetworkEnabled=1, updatedAt=? WHERE id=?'
        ).run(prev.nodeCode, ipAddress, secondaryIpAddress, nowTs, connectedAssetId);
      }
      if (prevNodeOfPrimary && prevNodeOfPrimary.trim().toUpperCase() !== prev.nodeCode.trim().toUpperCase()) {
        reconcileNetworkNode(prev.branchId, prevNodeOfPrimary);
      }
    }

    if (voipAssetId && voipAssetId !== connectedAssetId) {
      const prevVoipRow = db
        .prepare('SELECT networkNode, ipAddress FROM assets WHERE id=?')
        .get(voipAssetId) as { networkNode: string; ipAddress: string } | undefined;
      const nextVoipIp = normalizeIpValue(prevVoipRow?.ipAddress) || DHCP_IP_VALUE;
      db.prepare(
        'UPDATE assets SET networkNode=?, ipAddress=?, isNetworkEnabled=1, updatedAt=? WHERE id=?'
      ).run(prev.nodeCode, nextVoipIp, nowTs, voipAssetId);
      if (prevVoipRow?.networkNode && prevVoipRow.networkNode.trim().toUpperCase() !== prev.nodeCode.trim().toUpperCase()) {
        reconcileNetworkNode(prev.branchId, prevVoipRow.networkNode);
      }
    }
  });
  updateNodeTx();

  const refreshedNode = db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id) as NetworkNode;
  res.json(enrichNetworkNodeRow(refreshedNode));
});

app.delete('/api/network-nodes/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه پورت معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id) as NetworkNode | undefined;
  if (prev) {
    db.prepare(
      `UPDATE assets
       SET networkNode='', ipAddress='', secondaryIpAddress='', isNetworkEnabled=0, updatedAt=?
       WHERE branchId=? AND (UPPER(TRIM(networkNode))=UPPER(?) OR id=? OR id=?)`
    ).run(Date.now(), prev.branchId, prev.nodeCode, prev.connectedAssetId ?? -1, prev.voipAssetId ?? -1);
  }
  db.prepare('DELETE FROM network_nodes WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 8. Serial-Based Consumables Inventory & Lifecycle (Schema v7)
// ---------------------------------------------------------------------------
function buildConsumableAutoName(category: string, brand: string, model: string, connectionType: string, customName: string): string {
  const cleanCustom = customName.trim();
  if (cleanCustom) return cleanCustom;
  if (category === 'ماوس' || category === 'کیبورد') {
    return [category, brand, model, connectionType].filter(Boolean).join(' ');
  }
  if (category === 'کارتریج') {
    return [category, model || brand].filter(Boolean).join(' ');
  }
  return [category, brand, model].filter(Boolean).join(' ');
}

app.get('/api/consumables', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM consumables WHERE branchId = ? ORDER BY updatedAt DESC, id DESC').all(branchId);
  res.json(rows);
});

app.post('/api/consumables', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;

  const category = String(req.body?.category ?? 'ماوس').trim() || 'ماوس';
  const serialNumber = toEnglishDigits(String(req.body?.serialNumber ?? '')).trim();
  if (!serialNumber) {
    return res.status(400).json({ error: 'ثبت شماره سریال برای رهگیری قطعه مصرفی الزامی است.' });
  }

  const dup = db
    .prepare('SELECT id FROM consumables WHERE branchId = ? AND UPPER(serialNumber) = UPPER(?)')
    .get(branchId, serialNumber);
  if (dup) {
    return res.status(409).json({ error: 'قطعه‌ای با این شماره سریال قبلاً در انبار شعبه ثبت شده است.' });
  }

  const brand = String(req.body?.brand ?? '').trim();
  const model = String(req.body?.model ?? '').trim();
  const connectionType = (category === 'ماوس' || category === 'کیبورد')
    ? (String(req.body?.connectionType ?? '').trim() || 'باسیم')
    : '';
  const compatibleModel = String(req.body?.compatibleModel ?? '').trim();
  const name = buildConsumableAutoName(category, brand, model, connectionType, String(req.body?.name ?? ''));
  if (!name) return res.status(400).json({ error: 'نام قطعه مصرفی الزامی است.' });

  const status = ['موجود در انبار', 'تحویل به همکار', 'خراب / اسقاط'].includes(String(req.body?.status ?? ''))
    ? String(req.body?.status)
    : 'موجود در انبار';

  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO consumables (
        branchId, name, category, compatibleModel, quantity, minThreshold, unit, notes, updatedAt,
        serialNumber, brand, model, connectionType, status,
        currentEmployeeId, currentEmployeeName, currentLocationName, currentAssetCode, currentAssetTitle
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', '', '', '')`
    )
    .run(
      branchId,
      name,
      category,
      compatibleModel,
      status === 'موجود در انبار' ? 1 : 0,
      0,
      String(req.body?.unit ?? 'عدد').trim() || 'عدد',
      String(req.body?.notes ?? '').trim(),
      now,
      serialNumber,
      brand,
      model,
      connectionType,
      status
    );

  // Auto-learn consumable brand / cartridge model / custom category
  if (category) ensureConfigOption('CONSUMABLE_CAT', 'ALL', category);
  if ((category === 'ماوس' || category === 'کیبورد') && brand) {
    ensureConfigOption('BRAND', category, brand);
  }
  if (category === 'کارتریج' && model) {
    ensureConfigOption('MODEL', 'کارتریج', model);
  }

  res.status(201).json(db.prepare('SELECT * FROM consumables WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.put('/api/consumables/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM consumables WHERE id = ?').get(id) as Consumable | undefined;
  if (!prev) return res.status(404).json({ error: 'قطعه مصرفی یافت نشد.' });

  const category = String(req.body?.category ?? prev.category).trim() || 'ماوس';
  const serialNumber = toEnglishDigits(String(req.body?.serialNumber ?? prev.serialNumber ?? '')).trim();
  if (!serialNumber) {
    return res.status(400).json({ error: 'ثبت شماره سریال برای قطعه مصرفی الزامی است.' });
  }

  const dup = db
    .prepare('SELECT id FROM consumables WHERE branchId = ? AND UPPER(serialNumber) = UPPER(?) AND id != ?')
    .get(prev.branchId, serialNumber, id);
  if (dup) {
    return res.status(409).json({ error: 'قطعه دیگری با این شماره سریال در شعبه وجود دارد.' });
  }

  const brand = String(req.body?.brand ?? prev.brand ?? '').trim();
  const model = String(req.body?.model ?? prev.model ?? '').trim();
  const connectionType = (category === 'ماوس' || category === 'کیبورد')
    ? (String(req.body?.connectionType ?? prev.connectionType ?? '').trim() || 'باسیم')
    : '';
  const compatibleModel = String(req.body?.compatibleModel ?? prev.compatibleModel ?? '').trim();
  const name = buildConsumableAutoName(category, brand, model, connectionType, String(req.body?.name ?? ''));
  if (!name) return res.status(400).json({ error: 'نام قطعه مصرفی الزامی است.' });

  const nextStatus = ['موجود در انبار', 'تحویل به همکار', 'خراب / اسقاط'].includes(String(req.body?.status ?? ''))
    ? String(req.body?.status)
    : prev.status || 'موجود در انبار';

  const clearHolder = nextStatus !== 'تحویل به همکار';

  db.prepare(
    `UPDATE consumables SET
      name=?, category=?, compatibleModel=?, quantity=?, unit=?, notes=?, updatedAt=?,
      serialNumber=?, brand=?, model=?, connectionType=?, status=?,
      currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?, currentAssetCode=?, currentAssetTitle=?
     WHERE id=?`
  ).run(
    name,
    category,
    compatibleModel,
    nextStatus === 'موجود در انبار' ? 1 : 0,
    String(req.body?.unit ?? prev.unit ?? 'عدد').trim() || 'عدد',
    String(req.body?.notes ?? prev.notes ?? '').trim(),
    Date.now(),
    serialNumber,
    brand,
    model,
    connectionType,
    nextStatus,
    clearHolder ? null : prev.currentEmployeeId,
    clearHolder ? '' : prev.currentEmployeeName,
    clearHolder ? '' : prev.currentLocationName,
    clearHolder ? '' : prev.currentAssetCode,
    clearHolder ? '' : prev.currentAssetTitle,
    id
  );

  // Sync updated serialNumber onto historical issue entries for this consumable
  if (prev.serialNumber !== serialNumber) {
    db.prepare('UPDATE consumable_issues SET serialNumber = ? WHERE consumableId = ?').run(serialNumber, id);
  }

  if (category) {
    ensureConfigOption('CONSUMABLE_CAT', 'ALL', category);
  }
  if ((category === 'ماوس' || category === 'کیبورد') && brand) {
    ensureConfigOption('BRAND', category, brand);
  }
  if (category === 'کارتریج' && model) {
    ensureConfigOption('MODEL', 'کارتریج', model);
  }

  res.json(db.prepare('SELECT * FROM consumables WHERE id = ?').get(id));
});

/**
 * Transactional Issue / Transfer for a Serial-Tracked Consumable.
 * STRICTLY requires selecting an existing employee from the branch's employees table.
 */
app.post('/api/consumables/:id/issue', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه قطعه معتبر نیست.' });
  const item = db.prepare('SELECT * FROM consumables WHERE id = ?').get(id) as Consumable | undefined;
  if (!item) return res.status(404).json({ error: 'قطعه مصرفی یافت نشد.' });

  const employeeId = parsePositiveInt(req.body?.employeeId);
  if (!employeeId) {
    return res.status(400).json({ error: 'انتخاب همکار تحویل‌گیرنده از فهرست پرسنل شعبه الزامی است.' });
  }
  const emp = db
    .prepare('SELECT * FROM employees WHERE id = ? AND branchId = ?')
    .get(employeeId, item.branchId) as Employee | undefined;
  if (!emp) {
    return res.status(404).json({ error: 'همکار انتخاب‌شده در فهرست پرسنل این شعبه یافت نشد.' });
  }

  const isTransfer = item.status === 'تحویل به همکار' && Boolean(item.currentEmployeeName);
  if (isTransfer && item.currentEmployeeId === emp.id) {
    return res.status(400).json({ error: 'این قطعه هم‌اکنون در اختیار همین همکار است.' });
  }

  const actionType = isTransfer ? 'جابجایی بین همکاران' : 'تحویل به همکار';
  const fromEmployeeName = isTransfer ? item.currentEmployeeName : 'انبار فناوری اطلاعات';
  const locationName = String(req.body?.locationName ?? '').trim() || emp.defaultLocation || '';
  const assetId = req.body?.assetId ? parsePositiveInt(req.body.assetId) : null;
  const assetCode = normalizeAssetCode(String(req.body?.assetCode ?? ''));
  const assetTitle = String(req.body?.assetTitle ?? '').trim();
  const notes = String(req.body?.notes ?? '').trim();
  const issuedAt = Number(req.body?.issuedAt) || Date.now();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE consumables SET
        status='تحویل به همکار', quantity=0, updatedAt=?,
        currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?,
        currentAssetCode=?, currentAssetTitle=?
       WHERE id=?`
    ).run(issuedAt, emp.id, emp.fullName, locationName, assetCode, assetTitle, item.id);

    const info = db
      .prepare(
        `INSERT INTO consumable_issues (
          branchId, consumableId, consumableName, category, unit, quantity,
          employeeId, employeeName, locationName, assetId, assetCode, assetTitle,
          issuedAt, notes, serialNumber, actionType, fromEmployeeName
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.branchId,
        item.id,
        item.name,
        item.category,
        item.unit || 'عدد',
        emp.id,
        emp.fullName,
        locationName,
        assetId,
        assetCode,
        assetTitle,
        issuedAt,
        notes,
        item.serialNumber || '',
        actionType,
        fromEmployeeName
      );

    return Number(info.lastInsertRowid);
  });

  const issueId = tx();
  res.status(201).json({
    consumable: db.prepare('SELECT * FROM consumables WHERE id = ?').get(item.id),
    issue: db.prepare('SELECT * FROM consumable_issues WHERE id = ?').get(issueId),
  });
});

/**
 * Transactional Return to IT Storage for a Serial-Tracked Consumable.
 */
app.post('/api/consumables/:id/return', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه قطعه معتبر نیست.' });
  const item = db.prepare('SELECT * FROM consumables WHERE id = ?').get(id) as Consumable | undefined;
  if (!item) return res.status(404).json({ error: 'قطعه مصرفی یافت نشد.' });

  const fromEmployeeName = item.currentEmployeeName || 'نامشخص';
  const markFaulty = Boolean(req.body?.markFaulty);
  const nextStatus = markFaulty ? 'خراب / اسقاط' : 'موجود در انبار';
  const actionType = markFaulty ? 'عودت (خراب / اسقاط)' : 'عودت به انبار';
  const notes = String(req.body?.notes ?? '').trim();
  const returnedAt = Date.now();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE consumables SET
        status=?, quantity=?, updatedAt=?,
        currentEmployeeId=NULL, currentEmployeeName='', currentLocationName='',
        currentAssetCode='', currentAssetTitle=?
       WHERE id=?`
    ).run(nextStatus, nextStatus === 'موجود در انبار' ? 1 : 0, returnedAt, '', item.id);

    const info = db
      .prepare(
        `INSERT INTO consumable_issues (
          branchId, consumableId, consumableName, category, unit, quantity,
          employeeId, employeeName, locationName, assetId, assetCode, assetTitle,
          issuedAt, notes, serialNumber, actionType, fromEmployeeName
        ) VALUES (?, ?, ?, ?, ?, 1, NULL, 'انبار فناوری اطلاعات', 'انبار فناوری اطلاعات', NULL, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.branchId,
        item.id,
        item.name,
        item.category,
        item.unit || 'عدد',
        item.currentAssetCode || '',
        item.currentAssetTitle || '',
        returnedAt,
        notes,
        item.serialNumber || '',
        actionType,
        fromEmployeeName
      );
    return Number(info.lastInsertRowid);
  });

  const issueId = tx();
  res.json({
    consumable: db.prepare('SELECT * FROM consumables WHERE id = ?').get(item.id),
    issue: db.prepare('SELECT * FROM consumable_issues WHERE id = ?').get(issueId),
  });
});

app.patch('/api/consumables/:id/adjust', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const delta = Number(req.body?.delta) || 0;
  db.prepare('UPDATE consumables SET quantity = MAX(0, quantity + ?), updatedAt = ? WHERE id = ?').run(
    delta,
    Date.now(),
    id
  );
  res.json(db.prepare('SELECT * FROM consumables WHERE id = ?').get(id));
});

app.delete('/api/consumables/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare('UPDATE consumable_issues SET consumableId = NULL WHERE consumableId = ?').run(id);
  db.prepare('DELETE FROM consumables WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 8b. Consumable Issues & Serial Timeline (Schema v7)
// ---------------------------------------------------------------------------
app.get('/api/consumable-issues', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db
    .prepare('SELECT * FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC')
    .all(branchId);
  res.json(rows);
});

app.post('/api/consumable-issues', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;

  const consumableId = req.body?.consumableId ? parsePositiveInt(req.body.consumableId) : null;
  let consumableName = String(req.body?.consumableName ?? '').trim();
  let category = String(req.body?.category ?? '').trim();
  let unit = String(req.body?.unit ?? 'عدد').trim() || 'عدد';
  let serialNumber = toEnglishDigits(String(req.body?.serialNumber ?? '')).trim();
  let fromEmployeeName = String(req.body?.fromEmployeeName ?? '').trim() || 'انبار فناوری اطلاعات';
  let actionType = String(req.body?.actionType ?? '').trim() || 'تحویل به همکار';

  if (consumableId) {
    const cons = db
      .prepare('SELECT * FROM consumables WHERE id = ? AND branchId = ?')
      .get(consumableId, branchId) as Consumable | undefined;
    if (cons) {
      if (!consumableName) consumableName = cons.name;
      if (!category) category = cons.category;
      if (!req.body?.unit) unit = cons.unit || 'عدد';
      if (!serialNumber) serialNumber = cons.serialNumber || '';
      if (!req.body?.fromEmployeeName) {
        fromEmployeeName = cons.currentEmployeeName || 'انبار فناوری اطلاعات';
      }
      if (!req.body?.actionType && cons.status === 'تحویل به همکار' && cons.currentEmployeeName) {
        actionType = 'جابجایی بین همکاران';
      }
    }
  }

  const employeeId = req.body?.employeeId ? parsePositiveInt(req.body.employeeId) : null;
  let employeeName = String(req.body?.employeeName ?? '').trim();
  let locationName = String(req.body?.locationName ?? '').trim();
  if (employeeId) {
    const emp = db
      .prepare('SELECT * FROM employees WHERE id = ? AND branchId = ?')
      .get(employeeId, branchId) as Employee | undefined;
    if (emp) {
      employeeName = emp.fullName;
      if (!locationName) locationName = emp.defaultLocation;
    }
  }
  if (!consumableName) return res.status(400).json({ error: 'نام کالای مصرفی الزامی است.' });
  if (!employeeName) return res.status(400).json({ error: 'انتخاب همکار تحویل‌گیرنده الزامی است.' });

  const quantity = Math.max(1, Math.floor(Number(req.body?.quantity) || 1));
  const assetId = req.body?.assetId ? parsePositiveInt(req.body.assetId) : null;
  const assetCode = normalizeAssetCode(String(req.body?.assetCode ?? ''));
  const assetTitle = String(req.body?.assetTitle ?? '').trim();
  const issuedAt = Number(req.body?.issuedAt) || Date.now();
  const notes = String(req.body?.notes ?? '').trim();

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO consumable_issues (
          branchId, consumableId, consumableName, category, unit, quantity,
          employeeId, employeeName, locationName, assetId, assetCode, assetTitle,
          issuedAt, notes, serialNumber, actionType, fromEmployeeName
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        branchId,
        consumableId,
        consumableName,
        category,
        unit,
        quantity,
        employeeId,
        employeeName,
        locationName,
        assetId,
        assetCode,
        assetTitle,
        issuedAt,
        notes,
        serialNumber,
        actionType,
        fromEmployeeName
      );

    if (consumableId) {
      db.prepare(
        `UPDATE consumables SET
          status='تحویل به همکار', quantity=0, updatedAt=?,
          currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?,
          currentAssetCode=?, currentAssetTitle=?
         WHERE id=? AND branchId=?`
      ).run(issuedAt, employeeId, employeeName, locationName, assetCode, assetTitle, consumableId, branchId);
    }

    return Number(info.lastInsertRowid);
  });

  const createdId = tx();
  res.status(201).json(db.prepare('SELECT * FROM consumable_issues WHERE id = ?').get(createdId));
});

app.delete('/api/consumable-issues/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });

  const issue = db.prepare('SELECT * FROM consumable_issues WHERE id = ?').get(id) as ConsumableIssue | undefined;
  if (!issue) return res.status(404).json({ error: 'سابقه تحویل یافت نشد.' });

  const restoreStock = req.query.restoreStock === '1' || req.query.restoreStock === 'true';

  const tx = db.transaction(() => {
    if (restoreStock && issue.consumableId) {
      db.prepare(
        `UPDATE consumables SET
          status='موجود در انبار', quantity=1, updatedAt=?,
          currentEmployeeId=NULL, currentEmployeeName='', currentLocationName='',
          currentAssetCode='', currentAssetTitle=''
         WHERE id=? AND branchId=?`
      ).run(Date.now(), issue.consumableId, issue.branchId);
    }
    db.prepare('DELETE FROM consumable_issues WHERE id = ?').run(id);
  });

  tx();
  res.json({ ok: true, restoredStock: restoreStock && Boolean(issue.consumableId) });
});

// ---------------------------------------------------------------------------
// 9. Config Options (10 editable categories + Reset to Defaults)
// ---------------------------------------------------------------------------
app.get('/api/config-options', (_req, res) => {
  const rows = db.prepare('SELECT * FROM config_options ORDER BY category ASC, itemGroup ASC, optionValue ASC').all();
  res.json(rows);
});

app.post('/api/config-options', (req, res) => {
  const category = String(req.body?.category ?? '').trim();
  const itemGroup = String(req.body?.itemGroup ?? 'ALL').trim() || 'ALL';
  const optionValue = String(req.body?.optionValue ?? '').trim();
  if (!category || !optionValue) {
    return res.status(400).json({ error: 'دسته و مقدار گزینه الزامی است.' });
  }
  const existing = db
    .prepare('SELECT * FROM config_options WHERE category=? AND itemGroup=? AND LOWER(optionValue)=LOWER(?)')
    .get(category, itemGroup, optionValue);
  if (existing) return res.status(409).json({ error: 'این گزینه قبلاً ثبت شده است.' });
  const info = db
    .prepare('INSERT INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)')
    .run(category, itemGroup, optionValue);
  res.status(201).json(db.prepare('SELECT * FROM config_options WHERE id = ?').get(Number(info.lastInsertRowid)));
});

const PROTECTED_CONSUMABLE_CATS = new Set(['کارتریج', 'ماوس', 'کیبورد']);

app.put('/api/config-options/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const optionValue = String(req.body?.optionValue ?? '').trim();
  if (!optionValue) {
    return res.status(400).json({ error: 'عنوان گزینه نمی‌تواند خالی باشد.' });
  }
  const existing = db.prepare('SELECT * FROM config_options WHERE id = ?').get(id) as
    | { id: number; category: string; itemGroup: string; optionValue: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'گزینه مورد نظر یافت نشد.' });

  if (existing.category === 'CONSUMABLE_CAT' && PROTECTED_CONSUMABLE_CATS.has(existing.optionValue.trim())) {
    return res.status(403).json({
      error: `دسته پیش‌فرض «${existing.optionValue}» قابل ویرایش یا تغییر نام نیست.`,
    });
  }

  const duplicate = db
    .prepare(
      'SELECT id FROM config_options WHERE category=? AND itemGroup=? AND LOWER(optionValue)=LOWER(?) AND id != ?'
    )
    .get(existing.category, existing.itemGroup, optionValue, id);
  if (duplicate) {
    return res.status(409).json({ error: 'این عنوان قبلاً ثبت شده است.' });
  }

  db.prepare('UPDATE config_options SET optionValue = ? WHERE id = ?').run(optionValue, id);
  if (existing.category === 'JOB_ROLE' && existing.optionValue !== optionValue) {
    db.prepare('UPDATE employees SET roleTitle = ? WHERE roleTitle = ?').run(optionValue, existing.optionValue);
  }
  if (existing.category === 'CONSUMABLE_CAT' && existing.optionValue !== optionValue) {
    db.prepare("UPDATE OR IGNORE config_options SET itemGroup = ? WHERE category = 'BRAND' AND itemGroup = ?").run(
      optionValue,
      existing.optionValue
    );
    db.prepare('UPDATE consumables SET category = ? WHERE category = ?').run(optionValue, existing.optionValue);
  }
  res.json(db.prepare('SELECT * FROM config_options WHERE id = ?').get(id));
});

app.delete('/api/config-options/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const existing = db.prepare('SELECT * FROM config_options WHERE id = ?').get(id) as
    | { id: number; category: string; itemGroup: string; optionValue: string }
    | undefined;
  if (existing && existing.category === 'CONSUMABLE_CAT' && PROTECTED_CONSUMABLE_CATS.has(existing.optionValue.trim())) {
    return res.status(403).json({
      error: `دسته پیش‌فرض «${existing.optionValue}» قابل حذف نیست.`,
    });
  }
  db.prepare('DELETE FROM config_options WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/config-options/reset', (req, res) => {
  const category = req.body?.category ? String(req.body.category).trim() : undefined;
  resetConfigOptionsToDefaults(category);
  const rows = db.prepare('SELECT * FROM config_options ORDER BY category ASC, itemGroup ASC, optionValue ASC').all();
  res.json(rows);
});

// ---------------------------------------------------------------------------
// 10. Official RTL Excel Exports
// ---------------------------------------------------------------------------
function sendExcelBuffer(res: Response, buf: Buffer, filename: string): void {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'no-store');
  res.end(buf);
}

function getEffectiveBranchForReport(branchId: number): Branch | undefined {
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return undefined;
  if (!branch.itOfficerName?.trim()) {
    const branchEmployees = db
      .prepare('SELECT fullName, roleTitle FROM employees WHERE branchId = ?')
      .all(branchId) as Array<{ fullName: string; roleTitle: string }>;
    const resolved = resolveBranchItOfficer(branch.itOfficerName, branchEmployees);
    if (resolved) {
      return { ...branch, itOfficerName: resolved };
    }
  }
  return branch;
}

function parseFilterIdsFromReq(req: Request): Set<number> | null {
  const rawBodyIds = req.body?.ids;
  if (Array.isArray(rawBodyIds)) {
    return new Set(rawBodyIds.map(Number).filter((n) => Number.isInteger(n) && n > 0));
  }
  if (typeof req.query.ids === 'string') {
    const trimmed = req.query.ids.trim();
    if (!trimmed) return new Set<number>();
    return new Set(
      trimmed
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    );
  }
  return null;
}

function parseFilterNoteFromReq(req: Request): string | undefined {
  const raw = req.body?.filterNote ?? req.query.filterNote;
  const clean = typeof raw === 'string' ? raw.trim() : '';
  return clean || undefined;
}

app.post('/api/reports/handover-receipt', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const employeeId = parsePositiveInt(req.body?.employeeId);
    if (!employeeId) return res.status(400).json({ error: 'انتخاب همکار الزامی است.' });

    const branch = getEffectiveBranchForReport(branchId);
    const employee = db.prepare('SELECT * FROM employees WHERE id = ? AND branchId = ?').get(employeeId, branchId) as
      | Employee
      | undefined;
    if (!branch || !employee) return res.status(404).json({ error: 'شعبه یا همکار یافت نشد.' });

    const requestedAssetIds = Array.isArray(req.body?.assetIds)
      ? req.body.assetIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    let assets: Asset[];
    if (requestedAssetIds.length > 0) {
      const placeholders = requestedAssetIds.map(() => '?').join(',');
      assets = db
        .prepare(`SELECT * FROM assets WHERE branchId = ? AND id IN (${placeholders}) ORDER BY assetCode ASC`)
        .all(branchId, ...requestedAssetIds) as Asset[];
    } else {
      assets = db
        .prepare('SELECT * FROM assets WHERE branchId = ? AND currentEmployeeId = ? ORDER BY assetCode ASC')
        .all(branchId, employeeId) as Asset[];
    }

    const buf = await generateHandoverReceiptBuffer(
      branch,
      employee,
      assets,
      req.body?.documentNumber ? String(req.body.documentNumber) : undefined
    );
    sendExcelBuffer(res, buf, `TaminNet_Handover_${branch.branchCode}_${employee.id}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید صورتجلسه اکسل' });
  }
});

async function handleAssetsExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let assets = (
      db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY assetCode ASC').all(branchId) as unknown[]
    ).map(normalizeAssetRow);
    if (idFilter !== null) {
      assets = assets.filter((a) => idFilter.has(a.id));
    }
    const buf = await generateAssetsReportBuffer(branch, assets, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_Assets_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل اموال' });
  }
}
app.get('/api/reports/assets-excel', handleAssetsExcelReport);
app.post('/api/reports/assets-excel', handleAssetsExcelReport);

async function handleEmployeesExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let employees = db
      .prepare('SELECT * FROM employees WHERE branchId = ? ORDER BY fullName ASC')
      .all(branchId) as Employee[];
    if (idFilter !== null) {
      employees = employees.filter((e) => idFilter.has(e.id));
    }
    const assets = (
      db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY assetCode ASC').all(branchId) as unknown[]
    ).map(normalizeAssetRow);
    const assetCountByEmployeeId = new Map<number, number>();
    for (const a of assets) {
      if (a.currentEmployeeId) {
        assetCountByEmployeeId.set(
          a.currentEmployeeId,
          (assetCountByEmployeeId.get(a.currentEmployeeId) || 0) + 1
        );
      }
    }
    const buf = await generateEmployeesReportBuffer(branch, employees, assetCountByEmployeeId, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_Employees_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل پرسنل' });
  }
}
app.get('/api/reports/employees-excel', handleEmployeesExcelReport);
app.post('/api/reports/employees-excel', handleEmployeesExcelReport);

async function handleNetworkExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let nodes = (
      db
        .prepare('SELECT * FROM network_nodes WHERE branchId = ? ORDER BY patchPanel ASC, portNumber ASC')
        .all(branchId) as NetworkNode[]
    ).map(enrichNetworkNodeRow);
    if (idFilter !== null) {
      nodes = nodes.filter((n) => idFilter.has(n.id));
    }
    const buf = await generateNetworkReportBuffer(branch, nodes, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_Network_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل شبکه' });
  }
}
app.get('/api/reports/network-excel', handleNetworkExcelReport);
app.post('/api/reports/network-excel', handleNetworkExcelReport);

async function handleMaintenanceExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let tickets = db
      .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC')
      .all(branchId) as MaintenanceTicket[];
    if (idFilter !== null) {
      tickets = tickets.filter((t) => idFilter.has(t.id));
    }
    const buf = await generateMaintenanceReportBuffer(branch, tickets, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_Maintenance_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل تعمیرات' });
  }
}
app.get('/api/reports/maintenance-excel', handleMaintenanceExcelReport);
app.post('/api/reports/maintenance-excel', handleMaintenanceExcelReport);

async function handleMaintenanceLogsExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let logs = db
      .prepare('SELECT * FROM maintenance_logs WHERE branchId = ? ORDER BY loggedAt DESC, id DESC')
      .all(branchId) as MaintenanceLog[];
    if (idFilter !== null) {
      logs = logs.filter((l) => idFilter.has(l.id));
    }
    const assets = (
      db.prepare('SELECT * FROM assets WHERE branchId = ?').all(branchId) as unknown[]
    ).map(normalizeAssetRow);
    const tickets = db
      .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ?')
      .all(branchId) as MaintenanceTicket[];
    const assetMetaByKey = new Map<string, { title: string; holder: string }>();
    for (const t of tickets) {
      const holder = [t.employeeName, t.locationName].filter(Boolean).join(' · ');
      const meta = { title: t.assetTitle || '', holder };
      if (t.assetId) assetMetaByKey.set(`id:${t.assetId}`, meta);
      if (t.assetCode) assetMetaByKey.set(`code:${t.assetCode.trim().toLowerCase()}`, meta);
    }
    for (const a of assets) {
      const holder = [a.currentEmployeeName, a.currentLocationName].filter(Boolean).join(' · ');
      const meta = { title: buildAssetDisplayTitle(a), holder };
      assetMetaByKey.set(`id:${a.id}`, meta);
      if (a.assetCode) assetMetaByKey.set(`code:${a.assetCode.trim().toLowerCase()}`, meta);
    }
    const buf = await generateMaintenanceLogsReportBuffer(branch, logs, assetMetaByKey, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_MaintenanceLogs_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل سوابق سرویس' });
  }
}
app.get('/api/reports/maintenance-logs-excel', handleMaintenanceLogsExcelReport);
app.post('/api/reports/maintenance-logs-excel', handleMaintenanceLogsExcelReport);

async function handleConsumablesExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let consumables = db
      .prepare('SELECT * FROM consumables WHERE branchId = ? ORDER BY name ASC')
      .all(branchId) as Consumable[];
    if (idFilter !== null) {
      consumables = consumables.filter((c) => idFilter.has(c.id));
    }
    const buf = await generateConsumablesReportBuffer(branch, consumables, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_Consumables_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل قطعات مصرفی' });
  }
}
app.get('/api/reports/consumables-excel', handleConsumablesExcelReport);
app.post('/api/reports/consumables-excel', handleConsumablesExcelReport);

async function handleConsumableIssuesExcelReport(req: Request, res: Response) {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const rawEmp = req.body?.employeeName ?? req.query.employeeName;
    const employeeName = typeof rawEmp === 'string' ? rawEmp.trim() : undefined;
    const idFilter = parseFilterIdsFromReq(req);
    const filterNote = parseFilterNoteFromReq(req);
    let issues = db
      .prepare('SELECT * FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC')
      .all(branchId) as ConsumableIssue[];
    if (idFilter !== null) {
      issues = issues.filter((i) => idFilter.has(i.id));
    }
    const buf = await generateConsumableIssuesReportBuffer(branch, issues, employeeName, filterNote);
    const suffix = idFilter !== null ? '_Filtered' : '';
    sendExcelBuffer(res, buf, `TaminNet_ConsumableIssues_${branch.branchCode}${suffix}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش سوابق تحویل مصرفی' });
  }
}
app.get('/api/reports/consumable-issues-excel', handleConsumableIssuesExcelReport);
app.post('/api/reports/consumable-issues-excel', handleConsumableIssuesExcelReport);

app.get('/api/reports/branch-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = getEffectiveBranchForReport(branchId);
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });

    const assets = (
      db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY assetCode ASC').all(branchId) as unknown[]
    ).map(normalizeAssetRow);
    const nodes = (
      db
        .prepare('SELECT * FROM network_nodes WHERE branchId = ? ORDER BY patchPanel ASC, portNumber ASC')
        .all(branchId) as NetworkNode[]
    ).map(enrichNetworkNodeRow);
    const tickets = db
      .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC')
      .all(branchId) as MaintenanceTicket[];
    const consumables = db
      .prepare('SELECT * FROM consumables WHERE branchId = ? ORDER BY name ASC')
      .all(branchId) as Consumable[];
    const consumableIssues = db
      .prepare('SELECT * FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC')
      .all(branchId) as ConsumableIssue[];
    const employeesCount = (
      db.prepare('SELECT COUNT(*) as c FROM employees WHERE branchId = ?').get(branchId) as { c: number }
    ).c;
    const locationsCount = (
      db.prepare('SELECT COUNT(*) as c FROM locations WHERE branchId = ?').get(branchId) as { c: number }
    ).c;

    const buf = await generateBranchReportBuffer(
      branch,
      assets,
      nodes,
      tickets,
      consumables,
      consumableIssues,
      { employeesCount, locationsCount }
    );
    sendExcelBuffer(res, buf, `TaminNet_Report_${branch.branchCode}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش جامع اکسل شعبه' });
  }
});

// ---------------------------------------------------------------------------
// 10b. Admin Cleanup & Factory Reset (protected by two-step confirmation in UI)
// ---------------------------------------------------------------------------
app.post('/api/admin/clear-branch-data', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM asset_transfers WHERE branchId = ?').run(branchId);
    db.prepare('DELETE FROM maintenance_logs WHERE branchId = ?').run(branchId);
    db.prepare('DELETE FROM maintenance_tickets WHERE branchId = ?').run(branchId);
    db.prepare('DELETE FROM consumable_issues WHERE branchId = ?').run(branchId);
    db.prepare('DELETE FROM assets WHERE branchId = ?').run(branchId);
    db.prepare('DELETE FROM employees WHERE branchId = ?').run(branchId);
    db.prepare('DELETE FROM consumables WHERE branchId = ?').run(branchId);
    db.prepare(
      "UPDATE network_nodes SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='', ipAddress='', secondaryIpAddress='', locationOrUser='' WHERE branchId = ?"
    ).run(branchId);
  });
  tx();
  res.json({ ok: true });
});

// Persistent UI & Appearance settings stored in SQLite app_meta (survives Electron random ports & restarts)
const VALID_THEME_MODES = new Set(['LIGHT', 'DARK', 'SYSTEM']);
const VALID_COLOR_THEMES = new Set([
  'TAMIN_BLUE',
  'EMERALD_GREEN',
  'ROYAL_INDIGO',
  'WARM_AMBER',
  'GRAPHITE_SLATE',
]);
const VALID_FONT_SCALES = new Set(['SMALL', 'STANDARD', 'LARGE', 'EXTRA_LARGE']);

interface PersistedUiSettings {
  themeMode: 'LIGHT' | 'DARK' | 'SYSTEM';
  colorTheme: 'TAMIN_BLUE' | 'EMERALD_GREEN' | 'ROYAL_INDIGO' | 'WARM_AMBER' | 'GRAPHITE_SLATE';
  fontScale: 'SMALL' | 'STANDARD' | 'LARGE' | 'EXTRA_LARGE';
  activeBranchId: number | null;
  sidebarCollapsed: boolean;
}

const DEFAULT_UI_SETTINGS: PersistedUiSettings = {
  themeMode: 'LIGHT',
  colorTheme: 'TAMIN_BLUE',
  fontScale: 'STANDARD',
  activeBranchId: null,
  sidebarCollapsed: false,
};

function readUiSettings(): PersistedUiSettings {
  try {
    const row = db.prepare("SELECT value FROM app_meta WHERE key = 'ui_settings_json'").get() as
      | { value?: string }
      | undefined;
    if (!row?.value) return { ...DEFAULT_UI_SETTINGS };
    const parsed = JSON.parse(row.value) as Partial<PersistedUiSettings>;
    return {
      themeMode:
        typeof parsed.themeMode === 'string' && VALID_THEME_MODES.has(parsed.themeMode)
          ? (parsed.themeMode as PersistedUiSettings['themeMode'])
          : DEFAULT_UI_SETTINGS.themeMode,
      colorTheme:
        typeof parsed.colorTheme === 'string' && VALID_COLOR_THEMES.has(parsed.colorTheme)
          ? (parsed.colorTheme as PersistedUiSettings['colorTheme'])
          : DEFAULT_UI_SETTINGS.colorTheme,
      fontScale:
        typeof parsed.fontScale === 'string' && VALID_FONT_SCALES.has(parsed.fontScale)
          ? (parsed.fontScale as PersistedUiSettings['fontScale'])
          : DEFAULT_UI_SETTINGS.fontScale,
      activeBranchId:
        typeof parsed.activeBranchId === 'number' && Number.isInteger(parsed.activeBranchId) && parsed.activeBranchId > 0
          ? parsed.activeBranchId
          : null,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
    };
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

app.get('/api/ui-settings', (_req, res) => {
  res.json(readUiSettings());
});

app.put('/api/ui-settings', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const current = readUiSettings();
  const next: PersistedUiSettings = {
    themeMode:
      typeof body.themeMode === 'string' && VALID_THEME_MODES.has(body.themeMode)
        ? (body.themeMode as PersistedUiSettings['themeMode'])
        : current.themeMode,
    colorTheme:
      typeof body.colorTheme === 'string' && VALID_COLOR_THEMES.has(body.colorTheme)
        ? (body.colorTheme as PersistedUiSettings['colorTheme'])
        : current.colorTheme,
    fontScale:
      typeof body.fontScale === 'string' && VALID_FONT_SCALES.has(body.fontScale)
        ? (body.fontScale as PersistedUiSettings['fontScale'])
        : current.fontScale,
    activeBranchId:
      body.activeBranchId === null
        ? null
        : typeof body.activeBranchId === 'number' &&
            Number.isInteger(body.activeBranchId) &&
            body.activeBranchId > 0
          ? body.activeBranchId
          : current.activeBranchId,
    sidebarCollapsed:
      typeof body.sidebarCollapsed === 'boolean' ? body.sidebarCollapsed : current.sidebarCollapsed,
  };
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
    'ui_settings_json',
    JSON.stringify(next)
  );
  res.json(next);
});

app.post('/api/admin/factory-reset', (_req, res) => {
  const savedUiSettings = db.prepare("SELECT value FROM app_meta WHERE key = 'ui_settings_json'").get() as
    | { value?: string }
    | undefined;
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM asset_transfers').run();
    db.prepare('DELETE FROM maintenance_logs').run();
    db.prepare('DELETE FROM maintenance_tickets').run();
    db.prepare('DELETE FROM consumable_issues').run();
    db.prepare('DELETE FROM assets').run();
    db.prepare('DELETE FROM network_nodes').run();
    db.prepare('DELETE FROM consumables').run();
    db.prepare('DELETE FROM employees').run();
    db.prepare('DELETE FROM locations').run();
    db.prepare('DELETE FROM branches').run();
    db.prepare('DELETE FROM app_meta').run();
  });
  tx();
  resetConfigOptionsToDefaults();
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('presets_v1_6_applied', '1');
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('presets_v1_6_hw_applied', '1');
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('presets_v1_6_roles13_applied', '1');
  if (savedUiSettings?.value) {
    try {
      const parsed = JSON.parse(savedUiSettings.value) as Partial<PersistedUiSettings>;
      parsed.activeBranchId = null;
      db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
        'ui_settings_json',
        JSON.stringify(parsed)
      );
    } catch {
      // ignore invalid legacy JSON
    }
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 11. USB Sync Protocol v1.6 (Schema v9) — MTP File & Direct ADB Bridge (Port 18475)
// ---------------------------------------------------------------------------
function getLocalSyncStatus() {
  const branchCount = (db.prepare('SELECT COUNT(*) as c FROM branches').get() as { c: number }).c;
  const assetCount = (db.prepare('SELECT COUNT(*) as c FROM assets').get() as { c: number }).c;
  return {
    app: 'TaminNet',
    version: '1.6',
    platform: 'WINDOWS',
    schemaVersion: 9,
    device: os.hostname() || 'Windows-PC',
    branchCount,
    assetCount,
    pinRequired: false,
  };
}

app.get('/api/ping', (_req, res) => {
  res.json(getLocalSyncStatus());
});

app.get('/api/v1/status', (_req, res) => {
  res.json(getLocalSyncStatus());
});

app.get(['/api/sync/export', '/api/v1/export'], (req, res) => {
  const branchId = req.query.branchId ? parsePositiveInt(req.query.branchId) : undefined;
  const pkg = exportFullSyncPackage(branchId || undefined);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="TaminNet-Sync.json"');
  }
  res.json(pkg);
});

app.post(['/api/sync/merge', '/api/v1/sync'], (req, res) => {
  const policy = normalizeSyncPolicy(req.query.policy);
  const { edition } = getAppEdition();
  try {
    const report = mergeSyncPayload(req.body, policy, {
      restrictToExistingBranches: edition === 'BRANCH',
    });
    const mergedPackage = req.path === '/api/v1/sync' ? exportFullSyncPackage() : undefined;
    res.json({ status: 'ok', policy, report, ...(mergedPackage ? { data: mergedPackage } : {}) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ادغام بسته همگام‌سازی' });
  }
});

// Safe ADB discovery, authorization wait, and port forwarding (fixed allowlisted loopback ports)
function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findAdbBinary(): string {
  const exeName = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const candidates = [
    path.resolve(process.cwd(), 'platform-tools', exeName),
    path.resolve(path.dirname(process.execPath), 'platform-tools', exeName),
    path.resolve(path.dirname(process.execPath), 'resources', 'platform-tools', exeName),
  ];
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) {
      candidates.push(path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe'));
    }
    candidates.push('C:\\platform-tools\\adb.exe');
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'adb';
}

function execAdb(
  binary: string,
  args: string[],
  timeoutMs = 8000
): Promise<{ ok: boolean; stdout: string; stderr: string; notFound: boolean }> {
  return new Promise((resolve) => {
    execFile(binary, args, { timeout: timeoutMs, shell: false, windowsHide: true }, (err, stdout, stderr) => {
      const out = String(stdout ?? '');
      const errOut = String(stderr ?? '');
      if (err) {
        const code = (err as NodeJS.ErrnoException).code;
        resolve({
          ok: false,
          stdout: out,
          stderr: errOut || err.message,
          notFound: code === 'ENOENT',
        });
      } else {
        resolve({ ok: true, stdout: out, stderr: errOut, notFound: false });
      }
    });
  });
}

function parseAdbDevices(stdout: string): {
  authorized: string[];
  unauthorized: string[];
  offline: string[];
} {
  const authorized: string[] = [];
  const unauthorized: string[] = [];
  const offline: string[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices') || line.startsWith('*')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const [serial, state] = parts;
    if (state === 'device') authorized.push(serial);
    else if (state === 'unauthorized') unauthorized.push(serial);
    else if (state === 'offline') offline.push(serial);
  }
  return { authorized, unauthorized, offline };
}

type AdbReadyResult = {
  ok: boolean;
  reason: 'OK' | 'ADB_NOT_FOUND' | 'NO_DEVICE' | 'UNAUTHORIZED' | 'FORWARD_FAILED';
  serial?: string;
  detail: string;
};

async function ensureAdbBridgeReady(waitForAuthMs = 20000): Promise<AdbReadyResult> {
  const binary = findAdbBinary();
  const startedAt = Date.now();
  let lastDevices = { authorized: [] as string[], unauthorized: [] as string[], offline: [] as string[] };
  let lastStderr = '';

  while (true) {
    const res = await execAdb(binary, ['devices'], 8000);
    if (res.notFound) {
      return {
        ok: false,
        reason: 'ADB_NOT_FOUND',
        detail: 'ابزار adb.exe در سیستم یافت نشد.',
      };
    }
    lastStderr = res.stderr;
    lastDevices = parseAdbDevices(res.stdout);

    if (lastDevices.authorized.length > 0) {
      break;
    }

    // Wait while user is tapping "Allow USB debugging?" on the phone screen
    if ((lastDevices.unauthorized.length > 0 || lastDevices.offline.length > 0) && Date.now() - startedAt < waitForAuthMs) {
      await sleepMs(800);
      continue;
    }

    if (lastDevices.unauthorized.length > 0) {
      return {
        ok: false,
        reason: 'UNAUTHORIZED',
        detail: 'دسترسی USB Debugging روی گوشی هنوز تأیید نشده است. پیام «Allow USB debugging» روی گوشی را تأیید (OK) کرده و دوباره تلاش کنید.',
      };
    }

    return {
      ok: false,
      reason: 'NO_DEVICE',
      detail: lastStderr || 'هیچ گوشی اندرویدی با USB Debugging متصل شناسایی نشد.',
    };
  }

  const serial = lastDevices.authorized[0];
  const safeSerialArgs = /^[A-Za-z0-9._:-]+$/.test(serial) ? ['-s', serial] : [];

  let anyForwarded = false;
  let forwardErr = '';
  for (const port of ADB_BRIDGE_PORTS) {
    const fwd = await execAdb(binary, [...safeSerialArgs, 'forward', `tcp:${port}`, `tcp:${port}`], 6000);
    if (fwd.ok) {
      anyForwarded = true;
    } else {
      forwardErr = fwd.stderr;
    }
  }

  if (!anyForwarded) {
    return {
      ok: false,
      reason: 'FORWARD_FAILED',
      serial,
      detail: forwardErr || 'خطا در هدایت پورت ADB Forward.',
    };
  }

  // Give Windows loopback tunnel a brief moment to settle after adb forward
  await sleepMs(250);
  return { ok: true, reason: 'OK', serial, detail: 'ADB Forward برقرار شد.' };
}

interface DetectedBridge {
  port: (typeof ADB_BRIDGE_PORTS)[number];
  baseUrl: string;
  style: 'v1' | 'legacy';
  statusData: Record<string, unknown>;
}

const BRIDGE_PROBE_CANDIDATES: ReadonlyArray<{
  port: (typeof ADB_BRIDGE_PORTS)[number];
  baseUrl: string;
  statusPath: '/api/v1/status' | '/api/ping';
  style: 'v1' | 'legacy';
}> = [
  { port: 18475, baseUrl: 'http://127.0.0.1:18475', statusPath: '/api/v1/status', style: 'v1' },
  { port: 18475, baseUrl: 'http://127.0.0.1:18475', statusPath: '/api/ping', style: 'legacy' },
  { port: 8765, baseUrl: 'http://127.0.0.1:8765', statusPath: '/api/ping', style: 'legacy' },
  { port: 8765, baseUrl: 'http://127.0.0.1:8765', statusPath: '/api/v1/status', style: 'v1' },
];

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

type BridgeProbeResult =
  | { ok: true; bridge: DetectedBridge }
  | { ok: false; authError: true; status: number }
  | { ok: false; authError: false };

async function probeAndroidBridge(pin?: string): Promise<BridgeProbeResult> {
  const headers: Record<string, string> = pin
    ? { 'X-Sync-Token': pin, 'X-TaminNet-Pin': pin }
    : {};
  let sawAuthError = false;
  let lastAuthStatus = 401;

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const candidate of BRIDGE_PROBE_CANDIDATES) {
      try {
        const resp = await fetchWithTimeout(
          `${candidate.baseUrl}${candidate.statusPath}`,
          { headers },
          3000
        );
        if (resp.status === 401 || resp.status === 403) {
          if (pin) {
            return { ok: false, authError: true, status: resp.status };
          }
          sawAuthError = true;
          lastAuthStatus = resp.status;
          continue;
        }
        if (!resp.ok) continue;
        const text = await resp.text();
        if (!text.trim().startsWith('{')) continue;
        const data = JSON.parse(text) as Record<string, unknown>;
        return {
          ok: true,
          bridge: {
            port: candidate.port,
            baseUrl: candidate.baseUrl,
            style: candidate.style,
            statusData: data,
          },
        };
      } catch {
        // try next candidate
      }
    }
    if (attempt === 0) await sleepMs(450);
  }
  if (sawAuthError) {
    return { ok: false, authError: true, status: lastAuthStatus };
  }
  return { ok: false, authError: false };
}

function formatAdbDisconnectedMessage(adbReady: AdbReadyResult): string {
  if (adbReady.reason === 'UNAUTHORIZED') {
    return adbReady.detail;
  }
  if (adbReady.reason === 'OK') {
    return 'کابل USB و USB Debugging متصل است اما پل همگام‌سازی در اپلیکیشن اندروید روشن نیست یا پاسخ نمی‌دهد. در گوشی وارد «همگام‌سازی USB با ویندوز» شده، پل را روشن نگه دارید و دوباره تلاش کنید.';
  }
  if (adbReady.reason === 'ADB_NOT_FOUND') {
    return `ابزار adb.exe یافت نشد و پل محلی روی پورت ${ADB_BRIDGE_PORT} در دسترس نیست. می‌توانید از «روش دوم (انتقال فایل TaminNet-Sync.json)» بدون نیاز به ADB استفاده کنید.`;
  }
  return `اتصال مستقیم ADB روی پورت ${ADB_BRIDGE_PORT} برقرار نشد. از فعال بودن USB Debugging، تأیید پیام روی گوشی و روشن بودن پل USB در اپلیکیشن اندروید مطمئن شوید.`;
}

app.post('/api/sync/adb/ping', async (_req, res) => {
  const adbReady = await ensureAdbBridgeReady(20000);
  const probe = await probeAndroidBridge();

  if (probe.ok) {
    const detected = probe.bridge;
    const raw = detected.statusData;
    const normalizedPhone = {
      ...raw,
      app: String(raw.app || 'TaminNet'),
      platform: String(raw.platform || 'ANDROID'),
      schemaVersion: Number(raw.schemaVersion || 9),
      device: String(raw.device || raw.deviceName || 'گوشی اندروید'),
      pinRequired: Boolean(raw.pinRequired ?? true),
    };
    return res.json({
      connected: true,
      adbForwardOk: adbReady.ok,
      port: detected.port,
      phone: normalizedPhone,
    });
  }

  if (probe.authError) {
    return res.json({
      connected: true,
      adbForwardOk: adbReady.ok,
      port: ADB_BRIDGE_PORT,
      phone: {
        app: 'TaminNet',
        platform: 'ANDROID',
        schemaVersion: 9,
        device: 'گوشی اندروید',
        pinRequired: true,
      },
    });
  }

  return res.status(503).json({
    connected: false,
    adbForwardOk: adbReady.ok,
    error: formatAdbDisconnectedMessage(adbReady),
  });
});

app.post('/api/sync/adb/full-sync', async (req, res) => {
  const pin = validatePin(req.body?.pin);
  if (!pin) {
    return res.status(400).json({ error: 'کد امنیتی (PIN) باید دقیقاً ۴ رقم عددی باشد.' });
  }
  const rawPolicy = String(req.body?.policy || 'SMART').toUpperCase() as SyncPolicy;
  const policy: SyncPolicy = VALID_POLICIES.has(rawPolicy) ? rawPolicy : normalizeSyncPolicy(rawPolicy);
  const androidPolicy = toAndroidSyncPolicy(policy);

  const adbReady = await ensureAdbBridgeReady(22000);
  const probe = await probeAndroidBridge(pin);

  if (!probe.ok) {
    if (probe.authError) {
      return res.status(401).json({
        error: 'کد امنیتی ۴ رقمی (PIN) نادرست است. کد نمایش‌داده‌شده در گوشی را بررسی کنید.',
      });
    }
    return res.status(503).json({
      error: formatAdbDisconnectedMessage(adbReady),
    });
  }
  const detected = probe.bridge;

  const pinHeaders: Record<string, string> = {
    'X-Sync-Token': pin,
    'X-TaminNet-Pin': pin,
  };

  try {
    // Step 1 (Pull from Android: auto-supports both /api/v1/export and /api/sync/export)
    const exportPaths =
      detected.style === 'v1' ? ['/api/v1/export', '/api/sync/export'] : ['/api/sync/export', '/api/v1/export'];

    let pullResp: globalThis.Response | null = null;
    for (const exportPath of exportPaths) {
      const resp = await fetchWithTimeout(`${detected.baseUrl}${exportPath}`, { headers: pinHeaders }, 30000);
      pullResp = resp;
      if (resp.status !== 404) break;
    }

    if (!pullResp) {
      return res.status(502).json({ error: 'دریافت داده از گوشی اندروید ناموفق بود.' });
    }
    if (pullResp.status === 401 || pullResp.status === 403) {
      return res.status(401).json({ error: 'کد امنیتی ۴ رقمی (PIN) نادرست است. کد نمایش‌داده‌شده در گوشی را بررسی کنید.' });
    }
    if (!pullResp.ok) {
      const errText = await pullResp.text().catch(() => '');
      return res.status(502).json({
        error: `دریافت داده از گوشی اندروید ناموفق بود (کد ${pullResp.status}${errText ? `: ${errText.slice(0, 120)}` : ''}).`,
      });
    }

    let androidPkg: unknown;
    try {
      androidPkg = await pullResp.json();
    } catch {
      return res.status(502).json({ error: 'پاسخ دریافتی از گوشی قالب معتبر JSON نداشت.' });
    }

    let windowsReport;
    const { edition } = getAppEdition();
    try {
      windowsReport = mergeSyncPayload(androidPkg, policy, {
        restrictToExistingBranches: edition === 'BRANCH',
      });
    } catch (mergeErr) {
      return res.status(400).json({
        error: mergeErr instanceof Error ? `خطا در ادغام داده‌های گوشی در ویندوز: ${mergeErr.message}` : 'خطا در ادغام داده‌های گوشی در ویندوز.',
      });
    }

    // Step 2 (Push merged state back to Android: auto-supports both /api/v1/sync and /api/sync/merge)
    const mergedWindowsPkg = exportFullSyncPackage();
    const syncTargets: Array<{ path: string; policyParam: string }> =
      detected.style === 'v1'
        ? [
            { path: '/api/v1/sync', policyParam: androidPolicy },
            { path: '/api/sync/merge', policyParam: policy },
          ]
        : [
            { path: '/api/sync/merge', policyParam: policy },
            { path: '/api/v1/sync', policyParam: androidPolicy },
          ];

    let pushResp: globalThis.Response | null = null;
    for (const target of syncTargets) {
      const resp = await fetchWithTimeout(
        `${detected.baseUrl}${target.path}?policy=${encodeURIComponent(target.policyParam)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...pinHeaders,
          },
          body: JSON.stringify(mergedWindowsPkg),
        },
        30000
      );
      pushResp = resp;
      if (resp.status !== 404) break;
    }

    if (!pushResp || !pushResp.ok) {
      const errCode = pushResp ? pushResp.status : 0;
      return res.status(502).json({
        error: `داده‌های گوشی در ویندوز ادغام شد اما ارسال نسخه به‌روز به گوشی ناموفق بود${errCode ? ` (کد ${errCode})` : ''}.`,
        windowsReport,
      });
    }

    let androidPushResult: Record<string, unknown> | null = null;
    try {
      const text = await pushResp.text();
      if (text.trim().startsWith('{')) {
        androidPushResult = JSON.parse(text) as Record<string, unknown>;
      }
    } catch {
      // 200 OK with non-JSON body is still a successful push
    }

    return res.json({
      status: 'ok',
      policy,
      windowsReport,
      androidReport: (androidPushResult?.report ?? androidPushResult?.stats ?? null) as unknown,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    return res.status(503).json({
      error: `ارتباط با گوشی روی پورت ${detected.port} حین انتقال داده قطع شد. صفحه گوشی را روشن و اپلیکیشن تأمین نت را باز نگه دارید و دوباره تلاش کنید.${detail ? ` (${detail})` : ''}`,
    });
  }
});

// ---------------------------------------------------------------------------
// 12. Portable / Shared SMB Storage Management & External Change Heartbeat
// ---------------------------------------------------------------------------
app.get('/api/storage/config', (_req, res) => {
  res.json(getStorageConfigInfo());
});

app.post('/api/storage/test', (req, res) => {
  const dataDir = String(req.body?.dataDir ?? '').trim();
  const result = probeStorageDirectory(dataDir);
  if (!result.valid) {
    return res.status(400).json(result);
  }
  return res.json(result);
});

app.post('/api/storage/switch', async (req, res) => {
  try {
    const dataDir = String(req.body?.dataDir ?? '').trim();
    const mode = req.body?.mode === 'SHARED_SMB' || req.body?.mode === 'PORTABLE' || req.body?.mode === 'APPDATA'
      ? req.body.mode
      : undefined;
    const copyCurrentIfMissing = req.body?.copyCurrentIfMissing !== false;
    const info = await switchStorageDirectory(dataDir, { mode, copyCurrentIfMissing });
    ensureRuntimeServicesStarted();
    return res.json(info);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'تغییر مسیر ذخیره‌سازی ناموفق بود.',
    });
  }
});

app.post('/api/storage/reconnect', async (_req, res) => {
  try {
    const info = await reconnectConfiguredStorage();
    ensureRuntimeServicesStarted();
    return res.json(info);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'اتصال مجدد به پوشه اشتراکی سرور ۱۶ برقرار نشد.',
      storage: getStorageConfigInfo(),
    });
  }
});

app.post('/api/storage/smb-connect', async (req, res) => {
  try {
    const targetPath = typeof req.body?.targetPath === 'string' ? req.body.targetPath.trim() : undefined;
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const rememberInWindows = Boolean(req.body?.rememberInWindows);
    const result = await authenticateSmbShare({
      targetPath,
      username,
      password,
      rememberInWindows,
    });
    if (result.reconnected) {
      ensureRuntimeServicesStarted();
    }
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'احراز هویت شبکه به سرور ۱۶ ناموفق بود.',
      storage: getStorageConfigInfo(),
    });
  }
});

app.get('/api/storage/heartbeat', (_req, res) => {
  const health = checkActiveSharedStorageHealth();
  if (health.offline) {
    const info = getStorageConfigInfo();
    return res.json({
      changed: false,
      lastDbMtime: info.lastDbMtime,
      isShared: info.isShared,
      branchCount: info.branchCount,
      sharedOffline: true,
      sharedError: health.error || info.sharedError,
    });
  }
  const changed = db.syncFromDiskIfChanged(true);
  const info = getStorageConfigInfo();
  res.json({
    changed,
    lastDbMtime: info.lastDbMtime,
    isShared: info.isShared,
    branchCount: info.branchCount,
    sharedOffline: false,
  });
});

// ---------------------------------------------------------------------------
// 13. One-Way Provincial FTP Sync (Branch Push Only / HQ Pull Only)
// ---------------------------------------------------------------------------
app.get('/api/ftp/settings', (_req, res) => {
  const { edition, locked } = getAppEdition();
  if (canEditionPullFtp(edition)) {
    ingestPendingSyncInbox();
  }
  res.json({
    settings: getSanitizedFtpSettings(),
    agentStatus: getSyncAgentStatus(),
    edition,
    editionLocked: locked,
    canPush: canEditionPushFtp(edition),
    canPull: canEditionPullFtp(edition),
  });
});

app.get('/api/ftp/agent-status', (_req, res) => {
  const { edition } = getAppEdition();
  if (canEditionPullFtp(edition)) {
    ingestPendingSyncInbox();
  }
  res.json(getSyncAgentStatus());
});

app.put('/api/ftp/settings', (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = updateFtpSettings({
      host: typeof body.host === 'string' ? body.host : undefined,
      port: body.port !== undefined ? Number(body.port) : undefined,
      username: typeof body.username === 'string' ? body.username : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      clearPassword: Boolean(body.clearPassword),
      remoteDir: typeof body.remoteDir === 'string' ? body.remoteDir : undefined,
      updateRemoteDir: typeof body.updateRemoteDir === 'string' ? body.updateRemoteDir : undefined,
      secure: typeof body.secure === 'boolean' ? body.secure : undefined,
      autoSyncEnabled: typeof body.autoSyncEnabled === 'boolean' ? body.autoSyncEnabled : undefined,
      autoSyncIntervalMinutes:
        body.autoSyncIntervalMinutes !== undefined ? Number(body.autoSyncIntervalMinutes) : undefined,
      hqNativeBranchCode: typeof body.hqNativeBranchCode === 'string' ? body.hqNativeBranchCode : undefined,
    });
    const { edition, locked } = getAppEdition();
    return res.json({
      settings: updated,
      agentStatus: getSyncAgentStatus(),
      edition,
      editionLocked: locked,
      canPush: canEditionPushFtp(edition),
      canPull: canEditionPullFtp(edition),
    });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات FTP' });
  }
});

app.post('/api/ftp/test', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await testFtpConnection({
      host: typeof body.host === 'string' ? body.host : undefined,
      port: body.port !== undefined ? Number(body.port) : undefined,
      username: typeof body.username === 'string' ? body.username : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      remoteDir: typeof body.remoteDir === 'string' ? body.remoteDir : undefined,
      secure: typeof body.secure === 'boolean' ? body.secure : undefined,
    });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'اتصال به سرور FTP برقرار نشد.',
    });
  }
});

app.post('/api/ftp/push', async (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPushFtp(edition)) {
    return res.status(403).json({
      error: 'در نسخه اداره کل استان، ارسال اطلاعات به FTP شعب مجاز نیست.',
    });
  }
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  try {
    const result = await pushBranchToFtp(branchId);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'ارسال به سرور FTP ناموفق بود.',
    });
  }
});

app.get('/api/ftp/remote-files', async (_req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'دسترسی مشاهده فایل‌های شعب در سرور FTP فقط در نسخه اداره کل استان مجاز است.',
    });
  }
  try {
    const files = await listRemoteFtpBranchFiles();
    return res.json({ files });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'خواندن فهرست فایل‌های FTP ناموفق بود.',
    });
  }
});

app.post('/api/ftp/pull', async (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'دریافت و ادغام اطلاعات شعب فقط در نسخه اداره کل استان مجاز است.',
    });
  }
  try {
    const fileNames = Array.isArray(req.body?.fileNames)
      ? req.body.fileNames.map((f: unknown) => String(f))
      : undefined;
    const result = await pullBranchesFromFtp(fileNames);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'دریافت از سرور FTP ناموفق بود.',
    });
  }
});

// ---------------------------------------------------------------------------
// 13b. FTP Application Update Checker & Downloader (Option 2)
// ---------------------------------------------------------------------------
app.get('/api/updates/check', async (_req, res) => {
  try {
    const result = await checkFtpAppUpdate();
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'بررسی نسخه جدید از سرور FTP ناموفق بود.',
    });
  }
});

app.post('/api/updates/download', async (_req, res) => {
  try {
    const result = await downloadFtpAppUpdate();
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'دانلود نسخه جدید از سرور FTP ناموفق بود.',
    });
  }
});

// ---------------------------------------------------------------------------
// 14. Provincial HQ Overview, Cross-Branch Search & Aggregated Excel (HQ Only)
// ---------------------------------------------------------------------------
function parseSelectedBranchIdsParam(raw: unknown): number[] | undefined {
  const str = String(raw || '').trim();
  if (!str) return undefined;
  const ids = str
    .split(',')
    .map((part) => parsePositiveInt(part.trim()))
    .filter((id): id is number => id !== null);
  return ids.length > 0 ? Array.from(new Set(ids)) : undefined;
}

app.get('/api/provincial/overview', (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'گزارش تجمیعی استان فقط در نسخه اداره کل استان فعال است.',
    });
  }
  ingestPendingSyncInbox();
  const rawScope = String(req.query.scope || 'ALL').toUpperCase();
  const scope = rawScope === 'SUBORDINATE' ? 'SUBORDINATE' : 'ALL';
  const branchIds = parseSelectedBranchIdsParam(req.query.branchIds);
  res.json(buildProvincialOverview(scope, branchIds));
});

function parseSpecFilterFromQuery(query: express.Request['query']) {
  const clean = (val: unknown) => {
    const s = String(val || '').trim();
    return s && s !== 'ALL' ? s : undefined;
  };
  return {
    category: clean(query.category),
    computerType: clean(query.computerType),
    brand: clean(query.brand),
    cpuType: clean(query.cpuType),
    ramSize: clean(query.ramSize),
    storageDetails: clean(query.storageDetails),
    screenSize: clean(query.screenSize),
    powerRating: clean(query.powerRating),
    status: clean(query.status),
  };
}

app.get('/api/provincial/search', (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'جستجوی سراسری استان فقط در نسخه اداره کل استان فعال است.',
    });
  }
  const q = String(req.query.q || '').trim();
  const limit = Number(req.query.limit) || 60;
  const rawScope = String(req.query.scope || 'ALL').toUpperCase();
  const scope = rawScope === 'SUBORDINATE' ? 'SUBORDINATE' : 'ALL';
  const branchIds = parseSelectedBranchIdsParam(req.query.branchIds);
  res.json({ results: searchProvincialAssets(q, limit, branchIds, scope) });
});

app.get('/api/provincial/spec-options', (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'آمارگیری فنی استان فقط در نسخه اداره کل استان فعال است.',
    });
  }
  const rawScope = String(req.query.scope || 'ALL').toUpperCase();
  const scope = rawScope === 'SUBORDINATE' ? 'SUBORDINATE' : 'ALL';
  const branchIds = parseSelectedBranchIdsParam(req.query.branchIds);
  const category = String(req.query.category || '').trim() || undefined;
  res.json(getProvincialSpecOptions(scope, branchIds, category));
});

app.get('/api/provincial/spec-stats', (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'آمارگیری فنی استان فقط در نسخه اداره کل استان فعال است.',
    });
  }
  const rawScope = String(req.query.scope || 'ALL').toUpperCase();
  const scope = rawScope === 'SUBORDINATE' ? 'SUBORDINATE' : 'ALL';
  const branchIds = parseSelectedBranchIdsParam(req.query.branchIds);
  const filter = parseSpecFilterFromQuery(req.query);
  res.json(queryProvincialSpecStats(scope, branchIds, filter, 300));
});

app.get('/api/reports/provincial-spec-excel', async (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'خروجی اکسل آمار فنی استان فقط در نسخه اداره کل استان فعال است.',
    });
  }
  try {
    const rawScope = String(req.query.scope || 'ALL').toUpperCase();
    const scope = rawScope === 'SUBORDINATE' ? 'SUBORDINATE' : 'ALL';
    const branchIds = parseSelectedBranchIdsParam(req.query.branchIds);
    const filter = parseSpecFilterFromQuery(req.query);
    const buf = await generateProvincialSpecExcel(scope, branchIds, filter);
    const suffix = branchIds && branchIds.length > 0 ? `SELECTED_${branchIds.length}` : scope;
    const filename = `TaminNet_Provincial_TechStats_${suffix}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل آمار فنی استان.',
    });
  }
});

app.get('/api/reports/provincial-excel', async (req, res) => {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    return res.status(403).json({
      error: 'خروجی اکسل تجمیعی استان فقط در نسخه اداره کل استان فعال است.',
    });
  }
  try {
    const rawScope = String(req.query.scope || 'ALL').toUpperCase();
    const scope = rawScope === 'SUBORDINATE' ? 'SUBORDINATE' : 'ALL';
    const branchIds = parseSelectedBranchIdsParam(req.query.branchIds);
    const buf = await generateProvincialSummaryExcel(scope, branchIds);
    const suffix = branchIds && branchIds.length > 0 ? `SELECTED_${branchIds.length}` : scope;
    const filename = `TaminNet_Provincial_Summary_${suffix}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل تجمیعی استان.',
    });
  }
});

// JSON 404 guard for unknown API routes (prevents SPA HTML fallback on bad /api/* calls)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'مسیر API یافت نشد.' });
});

// Global Express JSON error handler for /api/* routes (prevents default HTML error pages)
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api')) {
    return next(err);
  }
  const message =
    err instanceof SyntaxError && 'body' in err
      ? 'ساختار داده ارسالی (JSON) معتبر نیست.'
      : err instanceof Error && err.message
      ? err.message
      : 'خطای داخلی سرور در پردازش درخواست.';
  if (res.headersSent) return next(err);
  return res.status(500).json({ error: message });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Serving / Headless .16 Sync Worker
// ---------------------------------------------------------------------------
export async function startServer(requestedPort?: number): Promise<{ port: number }> {
  if (!isSharedStorageBlocked()) {
    await initDatabase();
    ensureRuntimeServicesStarted();
  }
  const port = requestedPort ?? (Number(process.env.PORT) || 3000);

  if (process.env.NODE_ENV !== 'production' && process.env.TAMINNET_EMBEDDED !== '1') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.TAMINNET_DIST_DIR
      ? path.resolve(process.env.TAMINNET_DIST_DIR)
      : path.resolve(CURRENT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return new Promise((resolve, reject) => {
    const host = process.env.TAMINNET_EMBEDDED === '1' ? '127.0.0.1' : '0.0.0.0';
    const server = app.listen(port, host, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`TaminNet Desktop server running on http://127.0.0.1:${boundPort}`);
      resolve({ port: boundPort });
    });
    server.on('error', reject);
  });
}

export async function runSyncWorker(mode: 'branch' | 'hq'): Promise<void> {
  await initDatabase();
  await runHeadlessFtpSyncWorker(mode);
}

const syncWorkerArg = process.argv.find((a) => a.startsWith('--sync-worker='));
if (syncWorkerArg && process.env.TAMINNET_EMBEDDED !== '1') {
  const modeVal = syncWorkerArg.split('=')[1]?.trim().toLowerCase();
  if (modeVal === 'branch' || modeVal === 'hq') {
    process.env.TAMINNET_EDITION = modeVal === 'hq' ? 'HQ' : 'BRANCH';
    process.env.TAMINNET_EDITION_LOCKED = '1';
    runSyncWorker(modeVal)
      .then(() => process.exit(0))
      .catch((err) => {
        console.error('[TaminNet Sync Worker] Error:', err instanceof Error ? err.message : err);
        process.exit(1);
      });
  } else {
    console.error('Invalid --sync-worker mode. Use --sync-worker=branch or --sync-worker=hq');
    process.exit(1);
  }
} else if (process.env.TAMINNET_EMBEDDED !== '1') {
  startServer();
}
