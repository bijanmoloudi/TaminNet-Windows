import express, { Request, Response } from 'express';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createPatchPanelPorts,
  db,
  ensureConfigOption,
  initDatabase,
  resetConfigOptionsToDefaults,
  seedBranchDefaults,
  seedStandardLocationsForBranch,
  STANDARD_LOCATIONS,
} from './server/database';
import { resolveBrandItemGroup, resolveModelItemGroup } from './src/constants/branchPresets';
import { exportFullSyncPackage, mergeSyncPayload } from './server/syncEngine';
import {
  generateAssetsReportBuffer,
  generateBranchReportBuffer,
  generateConsumableIssuesReportBuffer,
  generateConsumablesReportBuffer,
  generateEmployeeCsvTemplateBuffer,
  generateEmployeeTemplateBuffer,
  generateHandoverReceiptBuffer,
  generateMaintenanceReportBuffer,
  generateNetworkReportBuffer,
  parseEmployeesFromCsv,
  parseEmployeesFromExcel,
} from './server/excelService';
import type {
  Asset,
  Branch,
  ConfigOption,
  Consumable,
  ConsumableIssue,
  Employee,
  MaintenanceTicket,
  NetworkNode,
  SyncPolicy,
} from './src/types/taminnet';
import {
  generateNextUnlabeledAssetCode,
  normalizeAssetCode,
  normalizeBranchCode,
  normalizeSubnetPrefix,
  sanitizeAssetByCategory,
  supportsDualIp,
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
app.get('/api/branches', (_req, res) => {
  const rows = db.prepare('SELECT * FROM branches ORDER BY id ASC').all();
  res.json(rows);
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
  const seedStandardLocations = req.body?.seedStandardLocations !== false;
  const createdAt = Date.now();

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO branches (branchCode, branchName, province, city, orgTitle, itOfficerName, subnetPrefix, secondarySubnetPrefix, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        createdAt
      );
    const branchId = Number(info.lastInsertRowid);
    // Optional 16 standard locations (همکف) + always 6 patch panels A..F (144 ports)
    seedBranchDefaults(branchId, seedStandardLocations);
    return branchId;
  });

  const branchId = tx();
  const created = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId);
  res.status(201).json(created);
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
  db.prepare(
    `UPDATE branches SET branchCode=?, branchName=?, province=?, city=?, orgTitle=?, itOfficerName=?, subnetPrefix=?, secondarySubnetPrefix=? WHERE id=?`
  ).run(
    branchCode,
    branchName,
    String(req.body?.province ?? '').trim() || 'یزد',
    String(req.body?.city ?? '').trim(),
    String(req.body?.orgTitle ?? '').trim() || 'سازمان تأمین اجتماعی',
    String(req.body?.itOfficerName ?? '').trim(),
    normalizeSubnetPrefix(String(req.body?.subnetPrefix ?? '')),
    secondarySubnetPrefix,
    id
  );
  const updated = db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
  res.json(updated);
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
    if (!clean) return;
    const list = ipMap.get(clean) || [];
    list.push(label);
    ipMap.set(clean, list);
    if (assetId) linkedAssetIdsByIp.add(`${clean}::${assetId}`);
  };
  for (const a of ipAssets) {
    const baseLabel = `${a.assetCode} (${[a.category, a.brand, a.model].filter(Boolean).join(' ')})`;
    if (a.ipAddress?.trim()) {
      pushIpEntry(a.ipAddress, baseLabel, a.id);
    }
    if (a.secondaryIpAddress?.trim()) {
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
      if (!ip) continue;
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
        `SELECT n.id, n.locationOrUser FROM network_nodes n
         JOIN assets a ON a.id = n.connectedAssetId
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
          .prepare('SELECT name FROM locations WHERE branchId = ? ORDER BY isStorage ASC, id ASC')
          .all(branchId) as Array<{ name: string }>)
      : [];
    const locations =
      locRows.length > 0 ? locRows.map((l) => l.name) : STANDARD_LOCATIONS.map((l) => l.name);

    const roleRows = db
      .prepare("SELECT * FROM config_options WHERE category = 'JOB_ROLE' ORDER BY id ASC")
      .all() as ConfigOption[];
    const jobRoles = sortJobRoleNamesByUnit(roleRows);

    const buf = await generateEmployeeTemplateBuffer({ locations, jobRoles });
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
  const info = db
    .prepare(
      'INSERT INTO locations (branchId, name, floor, building, roomCode, isStorage, isDefault) VALUES (?, ?, ?, ?, ?, ?, 0)'
    )
    .run(
      branchId,
      name,
      String(req.body?.floor ?? '').trim() || 'همکف',
      String(req.body?.building ?? '').trim(),
      String(req.body?.roomCode ?? '').trim(),
      req.body?.isStorage ? 1 : 0
    );
  res.status(201).json(db.prepare('SELECT * FROM locations WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.put('/api/locations/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const name = String(req.body?.name ?? '').trim();
  if (!name) return res.status(400).json({ error: 'نام واحد الزامی است.' });
  const prev = db.prepare('SELECT branchId, name FROM locations WHERE id = ?').get(id) as
    | { branchId: number; name: string }
    | undefined;
  if (!prev) return res.status(404).json({ error: 'واحد یافت نشد.' });
  const now = Date.now();
  const tx = db.transaction(() => {
    db.prepare('UPDATE locations SET name=?, floor=?, building=?, roomCode=?, isStorage=? WHERE id=?').run(
      name,
      String(req.body?.floor ?? '').trim() || 'همکف',
      String(req.body?.building ?? '').trim(),
      String(req.body?.roomCode ?? '').trim(),
      req.body?.isStorage ? 1 : 0,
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
function syncNodeWithAsset(branchId: number, asset: Asset): void {
  const nodeCode = asset.networkNode.trim().toUpperCase();
  // Disconnect any node previously pointing to this asset if nodeCode changed
  db.prepare(
    `UPDATE network_nodes
     SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='', ipAddress='', secondaryIpAddress='', locationOrUser=''
     WHERE branchId=? AND connectedAssetId=? AND UPPER(nodeCode) != ?`
  ).run(branchId, asset.id, nodeCode);

  if (nodeCode) {
    const existingNode = db
      .prepare('SELECT * FROM network_nodes WHERE branchId=? AND UPPER(nodeCode)=?')
      .get(branchId, nodeCode) as NetworkNode | undefined;
    if (existingNode) {
      const title =
        asset.category === 'کامپیوتر' && asset.computerType === 'کیس'
          ? `کیس ${asset.caseName || asset.assetCode}`
          : [asset.category, asset.brand, asset.model].filter(Boolean).join(' ');
      const locUser = [asset.currentEmployeeName, asset.currentLocationName].filter(Boolean).join(' | ');
      const secIp = supportsDualIp(asset.category, asset.computerType) ? (asset.secondaryIpAddress || '') : '';
      db.prepare(
        `UPDATE network_nodes
         SET status='active', connectedAssetId=?, connectedDeviceTitle=?, ipAddress=?, secondaryIpAddress=?, locationOrUser=?
         WHERE id=?`
      ).run(asset.id, title || asset.assetCode, asset.ipAddress, secIp, locUser, existingNode.id);
    }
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
  const secIpVal = isNet && supportsDualIp(catVal, subVal) ? String(clean.secondaryIpAddress || '').trim() : '';

  const nowTs = Date.now();
  const info = db
    .prepare(
      `INSERT INTO assets (
        branchId, assetCode, category, computerType, brand, model, screenSize,
        cpuType, cpuSeries, ramSize, storageDetails, motherboard, caseName, powerRating,
        serialNumber, networkNode, ipAddress, secondaryIpAddress, macAddress, voipExtension, isNetworkEnabled, hasAssetTag,
        status, currentEmployeeId, currentEmployeeName, currentLocationName,
        assignedDate, lastMaintenanceDate, updatedAt, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
  const secIpVal = isNet && supportsDualIp(catVal, subVal) ? String(clean.secondaryIpAddress ?? '').trim() : '';

  const updateTx = db.transaction(() => {
    db.prepare(
      `UPDATE assets SET
        assetCode=?, category=?, computerType=?, brand=?, model=?, screenSize=?,
        cpuType=?, cpuSeries=?, ramSize=?, storageDetails=?, motherboard=?, caseName=?, powerRating=?,
        serialNumber=?, networkNode=?, ipAddress=?, secondaryIpAddress=?, macAddress=?, voipExtension=?, isNetworkEnabled=?, hasAssetTag=?,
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
  syncNodeWithAsset(prev.branchId, updated);
  res.json(updated);
});

app.delete('/api/assets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare(
    "UPDATE network_nodes SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='', ipAddress='', secondaryIpAddress='', locationOrUser='' WHERE connectedAssetId=?"
  ).run(id);
  db.prepare('DELETE FROM assets WHERE id = ?').run(id);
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
  const transferReason = String(req.body?.transferReason ?? '').trim() || 'جابجایی بین واحدها';
  const documentNumber = toEnglishDigits(String(req.body?.documentNumber ?? '')).trim();
  const newStatus = String(req.body?.status ?? asset.status).trim();
  const transferDate = Number(req.body?.transferDate) || Date.now();
  const returningToStorage = !toEmployeeId && !toEmployeeName && (newStatus === 'موجود در انبار' || newStatus === 'اسقاطی');
  const nextSecondaryIp = supportsDualIp(asset.category, asset.computerType) ? (asset.secondaryIpAddress || '') : '';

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
      toEmployeeId,
      toEmployeeName,
      asset.currentLocationName,
      toLocation,
      transferDate,
      transferReason,
      documentNumber
    );

    if (returningToStorage) {
      db.prepare(
        `UPDATE assets SET currentEmployeeId=NULL, currentEmployeeName='', currentLocationName=?, assignedDate=?, updatedAt=?, status=?, networkNode='', secondaryIpAddress='' WHERE id=?`
      ).run(toLocation || 'انبار فناوری اطلاعات', transferDate, Date.now(), newStatus, asset.id);
    } else {
      db.prepare(
        `UPDATE assets SET currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?, assignedDate=?, updatedAt=?, status=?, secondaryIpAddress=? WHERE id=?`
      ).run(toEmployeeId, toEmployeeName, toLocation, transferDate, Date.now(), newStatus, nextSecondaryIp, asset.id);
    }
  });

  tx();
  const updated = normalizeAssetRow(db.prepare('SELECT * FROM assets WHERE id = ?').get(id));
  syncNodeWithAsset(asset.branchId, updated);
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
  const count = (db.prepare('SELECT COUNT(*) as c FROM maintenance_tickets WHERE branchId = ?').get(branchId) as { c: number }).c;
  const ticketNumber =
    toEnglishDigits(String(req.body?.ticketNumber ?? '')).trim() ||
    `TK-${branch?.branchCode || '0000'}-${String(count + 1).padStart(4, '0')}`;

  const assetId = req.body?.assetId ? Number(req.body.assetId) : null;
  const sentDate = Number(req.body?.sentDate) || Date.now();
  const status = String(req.body?.status || 'در انتظار تعمیر').trim();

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
      String(req.body?.repairLocation ?? 'درون‌سازمانی').trim(),
      String(req.body?.vendorOrServiceCenter ?? '').trim(),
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
  db.prepare(
    `INSERT INTO maintenance_logs (branchId, assetId, assetCode, ticketId, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed, costAmount, notes, loggedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
  ).run(
    branchId,
    assetId,
    normalizeAssetCode(String(req.body?.assetCode ?? '')),
    ticketId,
    ticketNumber,
    'ثبت تیکت تعمیر',
    status,
    branch?.itOfficerName || '',
    Number(req.body?.costAmount) || 0,
    issueDescription,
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

  db.prepare(
    `UPDATE maintenance_tickets SET
      issueDescription=?, repairType=?, repairLocation=?, vendorOrServiceCenter=?,
      priority=?, status=?, returnDate=?, costAmount=?, solutionNotes=?
     WHERE id=?`
  ).run(
    String(req.body?.issueDescription ?? prev.issueDescription).trim(),
    String(req.body?.repairType ?? prev.repairType).trim(),
    String(req.body?.repairLocation ?? prev.repairLocation).trim(),
    String(req.body?.vendorOrServiceCenter ?? prev.vendorOrServiceCenter).trim(),
    String(req.body?.priority ?? prev.priority).trim(),
    status,
    returnDate,
    Number(req.body?.costAmount ?? prev.costAmount) || 0,
    String(req.body?.solutionNotes ?? prev.solutionNotes).trim(),
    id
  );

  if (prev.assetId) {
    if (isClosed) {
      const targetAsset = db
        .prepare('SELECT currentEmployeeId, currentEmployeeName FROM assets WHERE id = ?')
        .get(prev.assetId) as { currentEmployeeId: number | null; currentEmployeeName: string } | undefined;
      const restoredStatus =
        targetAsset && (targetAsset.currentEmployeeId || targetAsset.currentEmployeeName)
          ? 'فعال - تحویل'
          : 'موجود در انبار';
      const now = Date.now();
      db.prepare('UPDATE assets SET status=?, lastMaintenanceDate=?, updatedAt=? WHERE id=?').run(
        restoredStatus,
        now,
        now,
        prev.assetId
      );
    } else {
      const assetRepairStatus = status === 'در حال تعمیر' ? 'در حال تعمیر' : 'در انتظار تعمیر';
      db.prepare('UPDATE assets SET status=?, updatedAt=? WHERE id=?').run(assetRepairStatus, Date.now(), prev.assetId);
    }
  }

  if (status !== prev.status) {
    const branch = db.prepare('SELECT itOfficerName FROM branches WHERE id = ?').get(prev.branchId) as
      | { itOfficerName: string }
      | undefined;
    db.prepare(
      `INSERT INTO maintenance_logs (branchId, assetId, assetCode, ticketId, ticketNumber, actionTitle, statusSnapshot, technicianName, partsUsed, costAmount, notes, loggedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      prev.branchId,
      prev.assetId,
      prev.assetCode,
      prev.id,
      prev.ticketNumber,
      `تغییر وضعیت به ${status}`,
      status,
      branch?.itOfficerName || '',
      String(req.body?.partsUsed ?? '').trim(),
      Number(req.body?.costAmount ?? prev.costAmount) || 0,
      String(req.body?.solutionNotes ?? '').trim(),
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
    .all(branchId);
  res.json(rows);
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
  const connectedAssetId = clearBinding ? null : (req.body?.connectedAssetId ? Number(req.body.connectedAssetId) : null);
  const connectedDeviceTitle = clearBinding ? '' : String(req.body?.connectedDeviceTitle ?? '').trim();
  const ipAddress = clearBinding ? '' : toEnglishDigits(String(req.body?.ipAddress ?? '')).trim();
  let secondaryIpAddress = clearBinding ? '' : toEnglishDigits(String(req.body?.secondaryIpAddress ?? '')).trim();
  const locationOrUser = clearBinding ? '' : String(req.body?.locationOrUser ?? '').trim();
  const rackLocation = String(req.body?.rackLocation ?? prev.rackLocation).trim() || 'رک سوئیچ‌ها';

  if (connectedAssetId) {
    const linkedAsset = db
      .prepare('SELECT category, computerType FROM assets WHERE id = ?')
      .get(connectedAssetId) as { category: string; computerType: string } | undefined;
    if (linkedAsset && !supportsDualIp(linkedAsset.category, linkedAsset.computerType)) {
      secondaryIpAddress = '';
    }
  }

  const nowTs = Date.now();
  const updateNodeTx = db.transaction(() => {
    db.prepare(
      `UPDATE network_nodes
       SET status=?, connectedAssetId=?, connectedDeviceTitle=?, ipAddress=?, secondaryIpAddress=?, vlan='', switchPort='', locationOrUser=?, rackLocation=?
       WHERE id=?`
    ).run(status, connectedAssetId, connectedDeviceTitle, ipAddress, secondaryIpAddress, locationOrUser, rackLocation, id);

    if (prev.connectedAssetId && prev.connectedAssetId !== connectedAssetId) {
      db.prepare(
        "UPDATE assets SET networkNode='', ipAddress='', secondaryIpAddress='', updatedAt=? WHERE id=? AND UPPER(networkNode)=UPPER(?)"
      ).run(nowTs, prev.connectedAssetId, prev.nodeCode);
    }

    if (connectedAssetId) {
      db.prepare(
        'UPDATE assets SET networkNode=?, ipAddress=?, secondaryIpAddress=?, isNetworkEnabled=1, updatedAt=? WHERE id=?'
      ).run(prev.nodeCode, ipAddress, secondaryIpAddress, nowTs, connectedAssetId);
    }
  });
  updateNodeTx();

  res.json(db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id));
});

app.delete('/api/network-nodes/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه پورت معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id) as NetworkNode | undefined;
  if (prev?.connectedAssetId) {
    db.prepare(
      "UPDATE assets SET networkNode='', ipAddress='', secondaryIpAddress='', updatedAt=? WHERE id=? AND UPPER(networkNode)=UPPER(?)"
    ).run(Date.now(), prev.connectedAssetId, prev.nodeCode);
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
  res.json(db.prepare('SELECT * FROM config_options WHERE id = ?').get(id));
});

app.delete('/api/config-options/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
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

app.post('/api/reports/handover-receipt', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const employeeId = parsePositiveInt(req.body?.employeeId);
    if (!employeeId) return res.status(400).json({ error: 'انتخاب همکار الزامی است.' });

    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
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

app.get('/api/reports/assets-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const assets = db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY assetCode ASC').all(branchId) as Asset[];
    const buf = await generateAssetsReportBuffer(branch, assets);
    sendExcelBuffer(res, buf, `TaminNet_Assets_${branch.branchCode}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل اموال' });
  }
});

app.get('/api/reports/network-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const nodes = db
      .prepare('SELECT * FROM network_nodes WHERE branchId = ? ORDER BY patchPanel ASC, portNumber ASC')
      .all(branchId) as NetworkNode[];
    const buf = await generateNetworkReportBuffer(branch, nodes);
    sendExcelBuffer(res, buf, `TaminNet_Network_${branch.branchCode}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل شبکه' });
  }
});

app.get('/api/reports/maintenance-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const tickets = db
      .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC')
      .all(branchId) as MaintenanceTicket[];
    const buf = await generateMaintenanceReportBuffer(branch, tickets);
    sendExcelBuffer(res, buf, `TaminNet_Maintenance_${branch.branchCode}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل تعمیرات' });
  }
});

app.get('/api/reports/consumables-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const consumables = db
      .prepare('SELECT * FROM consumables WHERE branchId = ? ORDER BY name ASC')
      .all(branchId) as Consumable[];
    const buf = await generateConsumablesReportBuffer(branch, consumables);
    sendExcelBuffer(res, buf, `TaminNet_Consumables_${branch.branchCode}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش اکسل قطعات مصرفی' });
  }
});

app.get('/api/reports/consumable-issues-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
    const employeeName = typeof req.query.employeeName === 'string' ? req.query.employeeName.trim() : undefined;
    const issues = db
      .prepare('SELECT * FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC')
      .all(branchId) as ConsumableIssue[];
    const buf = await generateConsumableIssuesReportBuffer(branch, issues, employeeName);
    sendExcelBuffer(res, buf, `TaminNet_ConsumableIssues_${branch.branchCode}.xlsx`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در تولید گزارش سوابق تحویل مصرفی' });
  }
});

app.get('/api/reports/branch-excel', async (req, res) => {
  try {
    const branchId = getBranchIdParam(req, res);
    if (!branchId) return;
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
    if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });

    const assets = db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY assetCode ASC').all(branchId) as Asset[];
    const nodes = db
      .prepare('SELECT * FROM network_nodes WHERE branchId = ? ORDER BY patchPanel ASC, portNumber ASC')
      .all(branchId) as NetworkNode[];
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

app.post('/api/admin/factory-reset', (_req, res) => {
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
  try {
    const report = mergeSyncPayload(req.body, policy);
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
    try {
      windowsReport = mergeSyncPayload(androidPkg, policy);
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

// JSON 404 guard for unknown API routes (prevents SPA HTML fallback on bad /api/* calls)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'مسیر API یافت نشد.' });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Serving
// ---------------------------------------------------------------------------
export async function startServer(requestedPort?: number): Promise<{ port: number }> {
  await initDatabase();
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

if (process.env.TAMINNET_EMBEDDED !== '1') {
  startServer();
}
