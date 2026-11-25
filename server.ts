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
} from './server/database';
import { exportFullSyncPackage, mergeSyncPayload } from './server/syncEngine';
import {
  generateAssetsReportBuffer,
  generateBranchReportBuffer,
  generateConsumableIssuesReportBuffer,
  generateConsumablesReportBuffer,
  generateEmployeeTemplateBuffer,
  generateHandoverReceiptBuffer,
  generateMaintenanceReportBuffer,
  generateNetworkReportBuffer,
  parseEmployeesFromExcel,
} from './server/excelService';
import type {
  Asset,
  Branch,
  Consumable,
  ConsumableIssue,
  Employee,
  MaintenanceTicket,
  NetworkNode,
  SyncPolicy,
} from './src/types/taminnet';
import {
  normalizeAssetCode,
  normalizeBranchCode,
  normalizeSubnetPrefix,
  sanitizeAssetByCategory,
} from './src/utils/format';
import { toEnglishDigits } from './src/utils/jalali';

const CURRENT_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.raw({ type: 'application/octet-stream', limit: '15mb' }));

// Strict allowlisted loopback URL for Android ADB Bridge (prevents SSRF)
const ADB_BRIDGE_BASE_URL = 'http://127.0.0.1:8765';
const VALID_POLICIES = new Set<SyncPolicy>(['SMART', 'PREFER_WINDOWS', 'PREFER_ANDROID']);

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

  const province = String(req.body?.province ?? '').trim();
  const city = String(req.body?.city ?? '').trim();
  const orgTitle = String(req.body?.orgTitle ?? '').trim() || 'سازمان تأمین اجتماعی';
  const itOfficerName = String(req.body?.itOfficerName ?? '').trim();
  const subnetPrefix = normalizeSubnetPrefix(String(req.body?.subnetPrefix ?? ''));
  const createdAt = Date.now();

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO branches (branchCode, branchName, province, city, orgTitle, itOfficerName, subnetPrefix, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(branchCode, branchName, province, city, orgTitle, itOfficerName, subnetPrefix, createdAt);
    const branchId = Number(info.lastInsertRowid);
    // Automatic 16 standard locations (همکف) + 6 patch panels A..F (144 ports)
    seedBranchDefaults(branchId);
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
  db.prepare(
    `UPDATE branches SET branchCode=?, branchName=?, province=?, city=?, orgTitle=?, itOfficerName=?, subnetPrefix=? WHERE id=?`
  ).run(
    branchCode,
    branchName,
    String(req.body?.province ?? '').trim(),
    String(req.body?.city ?? '').trim(),
    String(req.body?.orgTitle ?? '').trim() || 'سازمان تأمین اجتماعی',
    String(req.body?.itOfficerName ?? '').trim(),
    normalizeSubnetPrefix(String(req.body?.subnetPrefix ?? '')),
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
        SUM(CASE WHEN status = 'فعال' THEN 1 ELSE 0 END) as activeAssets,
        SUM(CASE WHEN status = 'در حال تعمیر' THEN 1 ELSE 0 END) as inRepairAssets,
        SUM(CASE WHEN status = 'در انبار' THEN 1 ELSE 0 END) as storageAssets,
        SUM(CASE WHEN status = 'اسقاط و راکد' THEN 1 ELSE 0 END) as decommissionedAssets
       FROM assets WHERE branchId = ?`
    )
    .get(branchId) as Record<string, number>;

  const empCount = (db.prepare('SELECT COUNT(*) as c FROM employees WHERE branchId = ?').get(branchId) as { c: number }).c;
  const locCount = (db.prepare('SELECT COUNT(*) as c FROM locations WHERE branchId = ?').get(branchId) as { c: number }).c;
  const openTickets = (
    db
      .prepare("SELECT COUNT(*) as c FROM maintenance_tickets WHERE branchId = ? AND status NOT IN ('تعمیر شده', 'تحویل شده')")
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

  const lowStockConsumables = (
    db.prepare('SELECT COUNT(*) as c FROM consumables WHERE branchId = ? AND quantity <= minThreshold').get(branchId) as {
      c: number;
    }
  ).c;

  const categoryCounts = db
    .prepare('SELECT category, COUNT(*) as count FROM assets WHERE branchId = ? GROUP BY category ORDER BY count DESC')
    .all(branchId);

  const recentTransfers = db
    .prepare('SELECT * FROM asset_transfers WHERE branchId = ? ORDER BY transferDate DESC, id DESC LIMIT 6')
    .all(branchId);

  const recentTickets = db
    .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC, id DESC LIMIT 6')
    .all(branchId);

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
    categoryCounts,
    recentTransfers,
    recentTickets,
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
  // Keep asset employee display name synced
  if (prev.fullName !== fullName) {
    db.prepare('UPDATE assets SET currentEmployeeName = ? WHERE currentEmployeeId = ?').run(fullName, id);
  }
  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/employees/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare('UPDATE assets SET currentEmployeeId = NULL WHERE currentEmployeeId = ?').run(id);
  db.prepare('DELETE FROM employees WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/employees/template', async (_req, res) => {
  const buf = await generateEmployeeTemplateBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="TaminNet-Employees-Template.xlsx"');
  res.send(buf);
});

app.post('/api/employees/import', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'فایل اکسل ارسال نشده است.' });
    }
    const rows = await parseEmployeesFromExcel(req.body);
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
  db.prepare('UPDATE locations SET name=?, floor=?, building=?, roomCode=?, isStorage=? WHERE id=?').run(
    name,
    String(req.body?.floor ?? '').trim() || 'همکف',
    String(req.body?.building ?? '').trim(),
    String(req.body?.roomCode ?? '').trim(),
    req.body?.isStorage ? 1 : 0,
    id
  );
  res.json(db.prepare('SELECT * FROM locations WHERE id = ?').get(id));
});

app.delete('/api/locations/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 5. Assets + Auto-Learn Brand/Model + Transfers + Handover Receipt Excel
// ---------------------------------------------------------------------------
function syncNodeWithAsset(branchId: number, asset: Asset): void {
  const nodeCode = asset.networkNode.trim().toUpperCase();
  // Disconnect any node previously pointing to this asset if nodeCode changed
  db.prepare(
    `UPDATE network_nodes
     SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='', ipAddress='', locationOrUser=''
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
      db.prepare(
        `UPDATE network_nodes
         SET status='active', connectedAssetId=?, connectedDeviceTitle=?, ipAddress=?, locationOrUser=?
         WHERE id=?`
      ).run(asset.id, title || asset.assetCode, asset.ipAddress, locUser, existingNode.id);
    }
  }
}

function autoLearnAssetOptions(asset: Partial<Asset>): void {
  const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
  if (!isCase) {
    if (asset.brand && asset.category) {
      ensureConfigOption('BRAND', asset.category, asset.brand);
    }
    if (asset.brand && asset.model) {
      ensureConfigOption('MODEL', asset.brand, asset.model);
    }
  }
  if (asset.category === 'کامپیوتر') {
    if (asset.caseName) ensureConfigOption('HARDWARE', 'CASE_NAME', asset.caseName);
    if (asset.motherboard) ensureConfigOption('HARDWARE', 'MOTHERBOARD', asset.motherboard);
    if (asset.cpuType) ensureConfigOption('HARDWARE', 'CPU_TYPE', asset.cpuType);
    if (asset.cpuSeries) ensureConfigOption('HARDWARE', 'CPU_SERIES', asset.cpuSeries);
    if (asset.ramSize) ensureConfigOption('HARDWARE', 'RAM_SIZE', asset.ramSize);
    if (asset.storageDetails) ensureConfigOption('HARDWARE', 'STORAGE', asset.storageDetails);
  }
}

app.get('/api/assets', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY id DESC').all(branchId);
  res.json(rows);
});

app.post('/api/assets', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const clean = sanitizeAssetByCategory(req.body || {});
  const assetCode = normalizeAssetCode(clean.assetCode || '');
  if (!assetCode) return res.status(400).json({ error: 'کد اموال الزامی است.' });

  const dup = db
    .prepare('SELECT id FROM assets WHERE branchId = ? AND assetCode = ?')
    .get(branchId, assetCode);
  if (dup) return res.status(409).json({ error: 'تجهیزی با این کد اموال در شعبه فعال ثبت شده است.' });

  const info = db
    .prepare(
      `INSERT INTO assets (
        branchId, assetCode, category, computerType, brand, model, screenSize,
        cpuType, cpuSeries, ramSize, storageDetails, motherboard, caseName, powerRating,
        serialNumber, networkNode, ipAddress, macAddress, voipExtension, isNetworkEnabled,
        status, currentEmployeeId, currentEmployeeName, currentLocationName,
        assignedDate, lastMaintenanceDate, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      branchId,
      assetCode,
      String(clean.category || 'کامپیوتر').trim(),
      String(clean.computerType || '').trim(),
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
      String(clean.macAddress || '').trim(),
      String(clean.voipExtension || '').trim(),
      clean.isNetworkEnabled ? 1 : 0,
      String(clean.status || 'فعال').trim(),
      clean.currentEmployeeId ? Number(clean.currentEmployeeId) : null,
      String(clean.currentEmployeeName || '').trim(),
      String(clean.currentLocationName || '').trim(),
      clean.assignedDate ? Number(clean.assignedDate) : clean.currentEmployeeName ? Date.now() : null,
      clean.lastMaintenanceDate ? Number(clean.lastMaintenanceDate) : null,
      String(clean.notes || '').trim()
    );

  const created = db.prepare('SELECT * FROM assets WHERE id = ?').get(Number(info.lastInsertRowid)) as Asset;
  autoLearnAssetOptions(created);
  syncNodeWithAsset(branchId, created);

  // Record initial assignment transfer if assigned to someone
  if (created.currentEmployeeName || created.currentLocationName) {
    db.prepare(
      `INSERT INTO asset_transfers (branchId, assetId, assetCode, fromEmployeeId, fromEmployeeName, toEmployeeId, toEmployeeName, fromLocation, toLocation, transferDate, transferReason, documentNumber)
       VALUES (?, ?, ?, NULL, '', ?, ?, 'انبار فناوری اطلاعات', ?, ?, 'تحویل اولیه به همکار', '')`
    ).run(
      branchId,
      created.id,
      created.assetCode,
      created.currentEmployeeId,
      created.currentEmployeeName,
      created.currentLocationName,
      created.assignedDate || Date.now()
    );
  }

  res.status(201).json(created);
});

app.put('/api/assets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset | undefined;
  if (!prev) return res.status(404).json({ error: 'تجهیز یافت نشد.' });

  const clean = sanitizeAssetByCategory(req.body || {});
  const assetCode = normalizeAssetCode(clean.assetCode || prev.assetCode);
  if (!assetCode) return res.status(400).json({ error: 'کد اموال الزامی است.' });

  const dup = db
    .prepare('SELECT id FROM assets WHERE branchId = ? AND assetCode = ? AND id != ?')
    .get(prev.branchId, assetCode, id);
  if (dup) return res.status(409).json({ error: 'کد اموال تکراری است.' });

  db.prepare(
    `UPDATE assets SET
      assetCode=?, category=?, computerType=?, brand=?, model=?, screenSize=?,
      cpuType=?, cpuSeries=?, ramSize=?, storageDetails=?, motherboard=?, caseName=?, powerRating=?,
      serialNumber=?, networkNode=?, ipAddress=?, macAddress=?, voipExtension=?, isNetworkEnabled=?,
      status=?, currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?,
      assignedDate=?, lastMaintenanceDate=?, notes=?
     WHERE id=?`
  ).run(
    assetCode,
    String(clean.category || prev.category).trim(),
    String(clean.computerType ?? '').trim(),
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
    String(clean.macAddress ?? '').trim(),
    String(clean.voipExtension ?? '').trim(),
    clean.isNetworkEnabled ? 1 : 0,
    String(clean.status || prev.status).trim(),
    clean.currentEmployeeId ? Number(clean.currentEmployeeId) : null,
    String(clean.currentEmployeeName ?? '').trim(),
    String(clean.currentLocationName ?? '').trim(),
    clean.assignedDate !== undefined ? clean.assignedDate : prev.assignedDate,
    clean.lastMaintenanceDate !== undefined ? clean.lastMaintenanceDate : prev.lastMaintenanceDate,
    String(clean.notes ?? '').trim(),
    id
  );

  const updated = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset;
  autoLearnAssetOptions(updated);
  syncNodeWithAsset(prev.branchId, updated);
  res.json(updated);
});

app.delete('/api/assets/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  db.prepare(
    "UPDATE network_nodes SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='', ipAddress='', locationOrUser='' WHERE connectedAssetId=?"
  ).run(id);
  db.prepare('DELETE FROM assets WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/assets/:id/transfer', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const asset = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset | undefined;
  if (!asset) return res.status(404).json({ error: 'تجهیز یافت نشد.' });

  const toEmployeeId = req.body?.toEmployeeId ? Number(req.body.toEmployeeId) : null;
  const toEmployeeName = String(req.body?.toEmployeeName ?? '').trim();
  const toLocation = String(req.body?.toLocation ?? '').trim();
  const transferReason = String(req.body?.transferReason ?? '').trim() || 'جابجایی داخلی واحد';
  const documentNumber = toEnglishDigits(String(req.body?.documentNumber ?? '')).trim();
  const newStatus = String(req.body?.status ?? asset.status).trim();
  const transferDate = Number(req.body?.transferDate) || Date.now();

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

    db.prepare(
      `UPDATE assets SET currentEmployeeId=?, currentEmployeeName=?, currentLocationName=?, assignedDate=?, status=? WHERE id=?`
    ).run(toEmployeeId, toEmployeeName, toLocation, transferDate, newStatus, asset.id);
  });

  tx();
  const updated = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset;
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
  const status = String(req.body?.status || 'ثبت شده').trim();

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
      String(req.body?.repairLocation ?? 'داخل شعبه').trim(),
      String(req.body?.vendorOrServiceCenter ?? '').trim(),
      String(req.body?.priority ?? 'عادی').trim(),
      status,
      sentDate,
      req.body?.returnDate ? Number(req.body.returnDate) : null,
      Number(req.body?.costAmount) || 0,
      String(req.body?.solutionNotes ?? '').trim()
    );

  const ticketId = Number(info.lastInsertRowid);
  if (assetId && status !== 'تعمیر شده' && status !== 'تحویل شده') {
    db.prepare("UPDATE assets SET status='در حال تعمیر', lastMaintenanceDate=? WHERE id=?").run(sentDate, assetId);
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
  const isClosed = status === 'تعمیر شده' || status === 'تحویل شده';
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
      db.prepare("UPDATE assets SET status='فعال', lastMaintenanceDate=? WHERE id=?").run(Date.now(), prev.assetId);
    } else {
      db.prepare("UPDATE assets SET status='در حال تعمیر' WHERE id=?").run(prev.assetId);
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

app.delete('/api/network-nodes/panel/:panel', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const panel = String(req.params.panel ?? '').trim().toUpperCase();
  db.prepare('DELETE FROM network_nodes WHERE branchId = ? AND UPPER(patchPanel) = ?').run(branchId, panel);
  res.json({ ok: true });
});

app.put('/api/network-nodes/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه پورت معتبر نیست.' });
  const prev = db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id) as NetworkNode | undefined;
  if (!prev) return res.status(404).json({ error: 'پورت یافت نشد.' });

  const status = ['idle', 'active', 'reserved'].includes(String(req.body?.status))
    ? String(req.body.status)
    : prev.status;
  const connectedAssetId = status === 'idle' ? null : (req.body?.connectedAssetId ? Number(req.body.connectedAssetId) : null);
  const connectedDeviceTitle = status === 'idle' ? '' : String(req.body?.connectedDeviceTitle ?? '').trim();
  const ipAddress = status === 'idle' ? '' : toEnglishDigits(String(req.body?.ipAddress ?? '')).trim();
  const locationOrUser = status === 'idle' ? '' : String(req.body?.locationOrUser ?? '').trim();
  const rackLocation = String(req.body?.rackLocation ?? prev.rackLocation).trim() || 'رک شعبه اصلی';

  db.prepare(
    `UPDATE network_nodes
     SET status=?, connectedAssetId=?, connectedDeviceTitle=?, ipAddress=?, vlan='', switchPort='', locationOrUser=?, rackLocation=?
     WHERE id=?`
  ).run(status, connectedAssetId, connectedDeviceTitle, ipAddress, locationOrUser, rackLocation, id);

  if (connectedAssetId) {
    db.prepare('UPDATE assets SET networkNode=?, ipAddress=?, isNetworkEnabled=1 WHERE id=?').run(
      prev.nodeCode,
      ipAddress,
      connectedAssetId
    );
  }
  res.json(db.prepare('SELECT * FROM network_nodes WHERE id = ?').get(id));
});

app.delete('/api/network-nodes/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه پورت معتبر نیست.' });
  db.prepare('DELETE FROM network_nodes WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 8. Consumables
// ---------------------------------------------------------------------------
app.get('/api/consumables', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const rows = db.prepare('SELECT * FROM consumables WHERE branchId = ? ORDER BY name ASC').all(branchId);
  res.json(rows);
});

app.post('/api/consumables', (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const name = String(req.body?.name ?? '').trim();
  if (!name) return res.status(400).json({ error: 'نام قطعه مصرفی الزامی است.' });
  const info = db
    .prepare(
      `INSERT INTO consumables (branchId, name, category, compatibleModel, quantity, minThreshold, unit, notes, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      branchId,
      name,
      String(req.body?.category ?? '').trim(),
      String(req.body?.compatibleModel ?? '').trim(),
      Math.max(0, Number(req.body?.quantity) || 0),
      Math.max(0, Number(req.body?.minThreshold) || 2),
      String(req.body?.unit ?? 'عدد').trim() || 'عدد',
      String(req.body?.notes ?? '').trim(),
      Date.now()
    );
  res.status(201).json(db.prepare('SELECT * FROM consumables WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.put('/api/consumables/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const name = String(req.body?.name ?? '').trim();
  if (!name) return res.status(400).json({ error: 'نام قطعه مصرفی الزامی است.' });
  db.prepare(
    `UPDATE consumables SET name=?, category=?, compatibleModel=?, quantity=?, minThreshold=?, unit=?, notes=?, updatedAt=? WHERE id=?`
  ).run(
    name,
    String(req.body?.category ?? '').trim(),
    String(req.body?.compatibleModel ?? '').trim(),
    Math.max(0, Number(req.body?.quantity) || 0),
    Math.max(0, Number(req.body?.minThreshold) || 2),
    String(req.body?.unit ?? 'عدد').trim() || 'عدد',
    String(req.body?.notes ?? '').trim(),
    Date.now(),
    id
  );
  res.json(db.prepare('SELECT * FROM consumables WHERE id = ?').get(id));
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
// 8b. Consumable Issues (سوابق تحویل اقلام مصرفی به پرسنل — Schema v6)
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

  if (consumableId) {
    const cons = db
      .prepare('SELECT * FROM consumables WHERE id = ? AND branchId = ?')
      .get(consumableId, branchId) as Consumable | undefined;
    if (cons) {
      if (!consumableName) consumableName = cons.name;
      if (!category) category = cons.category;
      if (!req.body?.unit) unit = cons.unit || 'عدد';
    }
  }

  const employeeName = String(req.body?.employeeName ?? '').trim();
  if (!consumableName) return res.status(400).json({ error: 'نام کالای مصرفی الزامی است.' });
  if (!employeeName) return res.status(400).json({ error: 'نام همکار تحویل‌گیرنده الزامی است.' });

  const quantity = Math.max(1, Math.floor(Number(req.body?.quantity) || 1));
  const employeeId = req.body?.employeeId ? parsePositiveInt(req.body.employeeId) : null;
  const locationName = String(req.body?.locationName ?? '').trim();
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
          issuedAt, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        notes
      );

    // Automatically deduct stock (clamped at 0)
    if (consumableId) {
      db.prepare('UPDATE consumables SET quantity = MAX(0, quantity - ?), updatedAt = ? WHERE id = ? AND branchId = ?').run(
        quantity,
        Date.now(),
        consumableId,
        branchId
      );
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
      db.prepare('UPDATE consumables SET quantity = quantity + ?, updatedAt = ? WHERE id = ? AND branchId = ?').run(
        Math.max(1, issue.quantity),
        Date.now(),
        issue.consumableId,
        issue.branchId
      );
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
app.post('/api/reports/handover-receipt', async (req, res) => {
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
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_Handover_${branch.branchCode}_${employee.id}.xlsx"`);
  res.send(buf);
});

app.get('/api/reports/assets-excel', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
  const assets = db.prepare('SELECT * FROM assets WHERE branchId = ? ORDER BY assetCode ASC').all(branchId) as Asset[];
  const buf = await generateAssetsReportBuffer(branch, assets);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_Assets_${branch.branchCode}.xlsx"`);
  res.send(buf);
});

app.get('/api/reports/network-excel', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
  const nodes = db
    .prepare('SELECT * FROM network_nodes WHERE branchId = ? ORDER BY patchPanel ASC, portNumber ASC')
    .all(branchId) as NetworkNode[];
  const buf = await generateNetworkReportBuffer(branch, nodes);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_Network_${branch.branchCode}.xlsx"`);
  res.send(buf);
});

app.get('/api/reports/maintenance-excel', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
  const tickets = db
    .prepare('SELECT * FROM maintenance_tickets WHERE branchId = ? ORDER BY sentDate DESC')
    .all(branchId) as MaintenanceTicket[];
  const buf = await generateMaintenanceReportBuffer(branch, tickets);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_Maintenance_${branch.branchCode}.xlsx"`);
  res.send(buf);
});

app.get('/api/reports/consumables-excel', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
  const consumables = db
    .prepare('SELECT * FROM consumables WHERE branchId = ? ORDER BY name ASC')
    .all(branchId) as Consumable[];
  const issues = db
    .prepare('SELECT * FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC')
    .all(branchId) as ConsumableIssue[];
  const buf = await generateConsumablesReportBuffer(branch, consumables, issues);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_Consumables_${branch.branchCode}.xlsx"`);
  res.send(buf);
});

app.get('/api/reports/consumable-issues-excel', async (req, res) => {
  const branchId = getBranchIdParam(req, res);
  if (!branchId) return;
  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) return res.status(404).json({ error: 'شعبه یافت نشد.' });
  const employeeName = typeof req.query.employeeName === 'string' ? req.query.employeeName.trim() : undefined;
  const issues = db
    .prepare('SELECT * FROM consumable_issues WHERE branchId = ? ORDER BY issuedAt DESC, id DESC')
    .all(branchId) as ConsumableIssue[];
  const buf = await generateConsumableIssuesReportBuffer(branch, issues, employeeName);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_ConsumableIssues_${branch.branchCode}.xlsx"`);
  res.send(buf);
});

app.get('/api/reports/branch-excel', async (req, res) => {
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

  const buf = await generateBranchReportBuffer(branch, assets, nodes, tickets, consumables, consumableIssues);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="TaminNet_Report_${branch.branchCode}.xlsx"`);
  res.send(buf);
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
      "UPDATE network_nodes SET status='idle', connectedAssetId=NULL, connectedDeviceTitle='', ipAddress='', locationOrUser='' WHERE branchId = ?"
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
  });
  tx();
  resetConfigOptionsToDefaults();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 11. USB Sync Protocol (Schema v6) — MTP File & Direct ADB Loopback Bridge
// ---------------------------------------------------------------------------
app.get('/api/ping', (_req, res) => {
  res.json({
    app: 'TaminNet',
    platform: 'WINDOWS',
    schemaVersion: 6,
    device: os.hostname() || 'Windows-PC',
    pinRequired: false,
  });
});

app.get('/api/sync/export', (req, res) => {
  const branchId = req.query.branchId ? parsePositiveInt(req.query.branchId) : undefined;
  const pkg = exportFullSyncPackage(branchId || undefined);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="TaminNet-Sync.json"');
  }
  res.json(pkg);
});

app.post('/api/sync/merge', (req, res) => {
  const rawPolicy = String(req.query.policy || 'SMART').toUpperCase() as SyncPolicy;
  const policy: SyncPolicy = VALID_POLICIES.has(rawPolicy) ? rawPolicy : 'SMART';
  try {
    const report = mergeSyncPayload(req.body, policy);
    res.json({ status: 'ok', policy, report });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ادغام بسته همگام‌سازی' });
  }
});

// Safe ADB forward command (fixed static arguments, shell: false)
function runAdbForward(): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    const localAdb = path.resolve(process.cwd(), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
    const binary = fs.existsSync(localAdb) ? localAdb : 'adb';
    execFile(binary, ['forward', 'tcp:8765', 'tcp:8765'], { timeout: 5000, shell: false }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, output: stderr || err.message });
      } else {
        resolve({ ok: true, output: stdout.trim() || '8765' });
      }
    });
  });
}

app.post('/api/sync/adb/ping', async (_req, res) => {
  const fwd = await runAdbForward();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`${ADB_BRIDGE_BASE_URL}/api/ping`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      return res.status(502).json({
        connected: false,
        adbForwardOk: fwd.ok,
        error: 'پاسخ معتبری از پل USB گوشی دریافت نشد.',
      });
    }
    const data = await resp.json();
    res.json({ connected: true, adbForwardOk: fwd.ok, phone: data });
  } catch {
    res.status(503).json({
      connected: false,
      adbForwardOk: fwd.ok,
      error: fwd.ok
        ? 'کابل USB متصل است اما پل همگام‌سازی در اپلیکیشن اندروید روشن نیست.'
        : 'اتصال مستقیم ADB روی پورت 8765 برقرار نشد. از فعال بودن USB Debugging و روشن بودن پل USB روی گوشی مطمئن شوید یا از روش فایل USB (MTP) استفاده کنید.',
    });
  }
});

app.post('/api/sync/adb/full-sync', async (req, res) => {
  const pin = validatePin(req.body?.pin);
  if (!pin) {
    return res.status(400).json({ error: 'کد امنیتی (PIN) باید دقیقاً ۴ رقم عددی باشد.' });
  }
  const rawPolicy = String(req.body?.policy || 'SMART').toUpperCase() as SyncPolicy;
  const policy: SyncPolicy = VALID_POLICIES.has(rawPolicy) ? rawPolicy : 'SMART';

  await runAdbForward();

  try {
    // Step 1 (Pull from Android)
    const pullResp = await fetch(`${ADB_BRIDGE_BASE_URL}/api/sync/export`, {
      headers: { 'X-TaminNet-Pin': pin },
    });
    if (pullResp.status === 401 || pullResp.status === 403) {
      return res.status(401).json({ error: 'کد امنیتی ۴ رقمی (PIN) نادرست است.' });
    }
    if (!pullResp.ok) {
      return res.status(502).json({ error: 'دریافت داده از گوشی اندروید ناموفق بود.' });
    }
    const androidPkg = await pullResp.json();
    const windowsReport = mergeSyncPayload(androidPkg, policy);

    // Step 2 (Push merged state back to Android)
    const mergedWindowsPkg = exportFullSyncPackage();
    const pushResp = await fetch(`${ADB_BRIDGE_BASE_URL}/api/sync/merge?policy=${encodeURIComponent(policy)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TaminNet-Pin': pin,
      },
      body: JSON.stringify(mergedWindowsPkg),
    });
    if (!pushResp.ok) {
      return res.status(502).json({
        error: 'داده‌های گوشی در ویندوز ادغام شد اما ارسال نسخه به‌روز به گوشی ناموفق بود.',
        windowsReport,
      });
    }
    const androidPushResult = await pushResp.json();
    res.json({
      status: 'ok',
      policy,
      windowsReport,
      androidReport: androidPushResult?.report ?? null,
    });
  } catch {
    res.status(503).json({
      error: 'ارتباط با گوشی روی 127.0.0.1:8765 برقرار نشد. از اتصال کابل USB و روشن بودن پل USB در گوشی اطمینان حاصل کنید.',
    });
  }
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
