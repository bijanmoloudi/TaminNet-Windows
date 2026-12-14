import ExcelJS from 'exceljs';
import { APP_VERSION, db, getStorageConfigInfo } from './database';
import { readStoredFtpConfig } from './ftpSyncService';
import { computeBranchLastDataChangedAt } from './syncEngine';
import type {
  Branch,
  ProvincialBranchStat,
  ProvincialGlobalAssetHit,
  ProvincialOverviewData,
  ProvincialSpecAssetRow,
  ProvincialSpecBranchRow,
  ProvincialSpecFilter,
  ProvincialSpecOptions,
  ProvincialSpecStatsResult,
} from '../src/types/taminnet';
import { formatBranchTitle, formatIpDisplay, stripBidiControls } from '../src/utils/format';
import { formatJalali, toPersianDigits } from '../src/utils/jalali';

const PROVINCIAL_PRINT_MARGINS = {
  left: 0.3,
  right: 0.3,
  top: 0.45,
  bottom: 0.5,
  header: 0.2,
  footer: 0.25,
};

const PROVINCIAL_FOOTER = '&Cصفحه &P از &N&Rسامانه مدیریت اموال و شبکه تأمین‌نت';

export type ProvincialScope = 'ALL' | 'SUBORDINATE';

function sanitizeBranchIds(branchIds?: number[]): number[] {
  if (!Array.isArray(branchIds)) return [];
  return Array.from(
    new Set(
      branchIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
}

export function buildProvincialOverview(
  scope: ProvincialScope = 'ALL',
  selectedBranchIds?: number[]
): ProvincialOverviewData {
  const ftpCfg = readStoredFtpConfig();
  const hqNativeBranchCode = (ftpCfg.hqNativeBranchCode || '8670').trim();
  const allBranches = db.prepare('SELECT * FROM branches ORDER BY branchCode ASC, id ASC').all() as Branch[];

  const branchStats: ProvincialBranchStat[] = [];
  for (const br of allBranches) {
    const cleanCode = String(br.branchCode || '').replace(/\D/g, '');
    const isNativeHq = Boolean(hqNativeBranchCode && cleanCode === hqNativeBranchCode);

    const totalAssets = Number(
      (db.prepare('SELECT COUNT(*) as c FROM assets WHERE branchId = ?').get(br.id) as { c?: number })?.c ?? 0
    );
    const activeAssets = Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM assets WHERE branchId = ? AND status = 'فعال - تحویل'")
          .get(br.id) as { c?: number }
      )?.c ?? 0
    );
    const repairAssets = Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM assets WHERE branchId = ? AND status IN ('در انتظار تعمیر', 'در حال تعمیر')")
          .get(br.id) as { c?: number }
      )?.c ?? 0
    );
    const storageAssets = Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM assets WHERE branchId = ? AND status = 'موجود در انبار'")
          .get(br.id) as { c?: number }
      )?.c ?? 0
    );
    const totalEmployees = Number(
      (db.prepare('SELECT COUNT(*) as c FROM employees WHERE branchId = ?').get(br.id) as { c?: number })?.c ?? 0
    );
    const totalNodes = Number(
      (db.prepare('SELECT COUNT(*) as c FROM network_nodes WHERE branchId = ?').get(br.id) as { c?: number })?.c ?? 0
    );
    const activeNodes = Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM network_nodes WHERE branchId = ? AND status = 'active'")
          .get(br.id) as { c?: number }
      )?.c ?? 0
    );
    const openTickets = Number(
      (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM maintenance_tickets WHERE branchId = ? AND status NOT IN ('تکمیل شده', 'تعمیر شده', 'تحویل شده')"
          )
          .get(br.id) as { c?: number }
      )?.c ?? 0
    );
    const lowStockConsumables = Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM consumables WHERE branchId = ? AND status = 'موجود در انبار'")
          .get(br.id) as { c?: number }
      )?.c ?? 0
    );

    const syncInfo = ftpCfg.lastSyncByBranch[cleanCode];
    const hqStorageInfo = isNativeHq ? getStorageConfigInfo() : null;
    const computedLastChanged = computeBranchLastDataChangedAt(br.id);

    branchStats.push({
      branchId: br.id,
      branchCode: br.branchCode,
      branchName: br.branchName,
      city: br.city || '',
      subnetPrefix: br.subnetPrefix || '',
      secondaryBranchCode: br.secondaryBranchCode || '',
      secondarySubnetPrefix: br.secondarySubnetPrefix || '',
      isNativeHq,
      totalAssets,
      activeAssets,
      repairAssets,
      storageAssets,
      totalEmployees,
      totalNodes,
      activeNodes,
      openTickets,
      lowStockConsumables,
      lastFtpSyncAt: syncInfo?.syncedAt ?? null,
      lastDataChangedAt: syncInfo?.lastDataChangedAt ?? computedLastChanged,
      storageMode:
        syncInfo?.storageMode ||
        (isNativeHq && hqStorageInfo ? (hqStorageInfo.isShared ? 'SHARED_SMB' : hqStorageInfo.mode) : undefined),
      appVersion: syncInfo?.appVersion || (isNativeHq ? APP_VERSION : undefined),
    });
  }

  const scopedBranches = branchStats.filter((b) => (scope === 'SUBORDINATE' ? !b.isNativeHq : true));
  const cleanSelection = sanitizeBranchIds(selectedBranchIds);
  const selectedSet = cleanSelection.length > 0 ? new Set(cleanSelection) : null;
  const activeBranchesForAgg = selectedSet
    ? scopedBranches.filter((b) => selectedSet.has(b.branchId))
    : scopedBranches;

  const aggIds = activeBranchesForAgg.map((b) => b.branchId);
  const categoryTotals: Array<{ category: string; count: number }> = [];
  if (aggIds.length > 0) {
    const placeholders = aggIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT category, COUNT(*) as count FROM assets WHERE branchId IN (${placeholders}) GROUP BY category ORDER BY count DESC`
      )
      .all(...aggIds) as Array<{ category: string; count: number }>;
    for (const r of rows) {
      categoryTotals.push({ category: r.category || 'سایر', count: Number(r.count) || 0 });
    }
  }

  const totals = activeBranchesForAgg.reduce(
    (acc, b) => {
      acc.branchCount += 1;
      if (!b.isNativeHq) acc.subordinateBranchCount += 1;
      acc.totalAssets += b.totalAssets;
      acc.activeAssets += b.activeAssets;
      acc.repairAssets += b.repairAssets;
      acc.storageAssets += b.storageAssets;
      acc.totalEmployees += b.totalEmployees;
      acc.totalNodes += b.totalNodes;
      acc.activeNodes += b.activeNodes;
      acc.openTickets += b.openTickets;
      acc.lowStockConsumables += b.lowStockConsumables;
      return acc;
    },
    {
      branchCount: 0,
      subordinateBranchCount: 0,
      totalAssets: 0,
      activeAssets: 0,
      repairAssets: 0,
      storageAssets: 0,
      totalEmployees: 0,
      totalNodes: 0,
      activeNodes: 0,
      openTickets: 0,
      lowStockConsumables: 0,
    }
  );

  return {
    hqNativeBranchCode,
    hqAppVersion: APP_VERSION,
    totals,
    categoryTotals,
    branches: scopedBranches,
  };
}

function resolveTargetBranches(
  scope: ProvincialScope = 'ALL',
  selectedBranchIds?: number[]
): {
  hqNativeBranchCode: string;
  targetIds: number[];
  branchMetaById: Map<number, { branchCode: string; branchName: string; isNativeHq: boolean }>;
} {
  const ftpCfg = readStoredFtpConfig();
  const hqNativeBranchCode = (ftpCfg.hqNativeBranchCode || '8670').trim();
  const allBranches = db
    .prepare('SELECT id, branchCode, branchName FROM branches ORDER BY branchCode ASC, id ASC')
    .all() as Array<{ id: number; branchCode: string; branchName: string }>;

  const cleanSelection = sanitizeBranchIds(selectedBranchIds);
  const selectedSet = cleanSelection.length > 0 ? new Set(cleanSelection) : null;
  const branchMetaById = new Map<number, { branchCode: string; branchName: string; isNativeHq: boolean }>();
  const targetIds: number[] = [];

  for (const br of allBranches) {
    const cleanCode = String(br.branchCode || '').replace(/\D/g, '');
    const isNativeHq = Boolean(hqNativeBranchCode && cleanCode === hqNativeBranchCode);
    if (scope === 'SUBORDINATE' && isNativeHq) continue;
    if (selectedSet && !selectedSet.has(br.id)) continue;
    targetIds.push(br.id);
    branchMetaById.set(br.id, { branchCode: br.branchCode, branchName: br.branchName, isNativeHq });
  }

  return { hqNativeBranchCode, targetIds, branchMetaById };
}

function buildSpecWhereClauses(filter?: ProvincialSpecFilter): { clauses: string[]; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (!filter) return { clauses, params };

  const specColumns: Array<[keyof ProvincialSpecFilter, string]> = [
    ['category', 'a.category'],
    ['computerType', 'a.computerType'],
    ['brand', 'a.brand'],
    ['cpuType', 'a.cpuType'],
    ['ramSize', 'a.ramSize'],
    ['storageDetails', 'a.storageDetails'],
    ['screenSize', 'a.screenSize'],
    ['powerRating', 'a.powerRating'],
    ['status', 'a.status'],
  ];

  for (const [key, col] of specColumns) {
    const val = String(filter[key] || '').trim();
    if (!val || val === 'ALL') continue;
    clauses.push(`LOWER(TRIM(COALESCE(${col}, ''))) = LOWER(TRIM(?))`);
    params.push(val);
  }

  return { clauses, params };
}

function distinctSortedStrings(rows: Array<{ v?: string | null }>): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    const clean = String(row.v || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'fa', { numeric: true }));
}

export function searchProvincialAssets(
  query: string,
  limit = 60,
  selectedBranchIds?: number[],
  scope: ProvincialScope = 'ALL'
): ProvincialGlobalAssetHit[] {
  const q = String(query || '').trim();
  if (!q) return [];
  const like = `%${q}%`;
  const { targetIds } = resolveTargetBranches(scope, selectedBranchIds);
  if (targetIds.length === 0) return [];
  const safeLimit = Math.min(200, Math.max(10, limit));
  const placeholders = targetIds.map(() => '?').join(',');

  return db
    .prepare(
      `SELECT
        a.branchId, b.branchCode, b.branchName,
        a.id AS assetId, a.assetCode, a.category, a.computerType,
        a.brand, a.model, a.cpuType, a.ramSize, a.storageDetails, a.screenSize, a.powerRating,
        a.serialNumber, a.ipAddress, a.hostName,
        a.status, a.currentEmployeeName, a.currentLocationName
       FROM assets a
       JOIN branches b ON b.id = a.branchId
       WHERE a.branchId IN (${placeholders})
         AND (a.assetCode LIKE ? OR a.serialNumber LIKE ? OR a.ipAddress LIKE ?
              OR a.hostName LIKE ? OR a.category LIKE ? OR a.computerType LIKE ?
              OR a.brand LIKE ? OR a.model LIKE ?
              OR a.cpuType LIKE ? OR a.cpuSeries LIKE ? OR a.ramSize LIKE ?
              OR a.storageDetails LIKE ? OR a.screenSize LIKE ? OR a.powerRating LIKE ?
              OR a.currentEmployeeName LIKE ? OR a.currentLocationName LIKE ?)
       ORDER BY b.branchCode ASC, a.id DESC
       LIMIT ?`
    )
    .all(
      ...targetIds,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      like,
      safeLimit
    ) as ProvincialGlobalAssetHit[];
}

export function getProvincialSpecOptions(
  scope: ProvincialScope = 'ALL',
  selectedBranchIds?: number[],
  category?: string
): ProvincialSpecOptions {
  const empty: ProvincialSpecOptions = {
    categories: [],
    computerTypes: [],
    brands: [],
    cpuTypes: [],
    ramSizes: [],
    storageDetails: [],
    screenSizes: [],
    powerRatings: [],
    statuses: [],
  };

  const { targetIds } = resolveTargetBranches(scope, selectedBranchIds);
  if (targetIds.length === 0) return empty;
  const placeholders = targetIds.map(() => '?').join(',');

  const categories = distinctSortedStrings(
    db
      .prepare(`SELECT DISTINCT category AS v FROM assets WHERE branchId IN (${placeholders})`)
      .all(...targetIds) as Array<{ v?: string | null }>
  );

  const cleanCat = String(category || '').trim();
  const useCat = Boolean(cleanCat && cleanCat !== 'ALL');
  const baseWhere = useCat
    ? `branchId IN (${placeholders}) AND LOWER(TRIM(COALESCE(category, ''))) = LOWER(TRIM(?))`
    : `branchId IN (${placeholders})`;
  const baseParams: unknown[] = useCat ? [...targetIds, cleanCat] : [...targetIds];

  const fetchDistinct = (col: 'computerType' | 'brand' | 'cpuType' | 'ramSize' | 'storageDetails' | 'screenSize' | 'powerRating' | 'status') =>
    distinctSortedStrings(
      db
        .prepare(`SELECT DISTINCT ${col} AS v FROM assets WHERE ${baseWhere}`)
        .all(...baseParams) as Array<{ v?: string | null }>
    );

  return {
    categories,
    computerTypes: fetchDistinct('computerType'),
    brands: fetchDistinct('brand'),
    cpuTypes: fetchDistinct('cpuType'),
    ramSizes: fetchDistinct('ramSize'),
    storageDetails: fetchDistinct('storageDetails'),
    screenSizes: fetchDistinct('screenSize'),
    powerRatings: fetchDistinct('powerRating'),
    statuses: fetchDistinct('status'),
  };
}

export function queryProvincialSpecStats(
  scope: ProvincialScope = 'ALL',
  selectedBranchIds?: number[],
  filter?: ProvincialSpecFilter,
  itemLimit = 300
): ProvincialSpecStatsResult {
  const { targetIds, branchMetaById } = resolveTargetBranches(scope, selectedBranchIds);
  if (targetIds.length === 0) {
    return {
      totalMatched: 0,
      activeMatched: 0,
      storageMatched: 0,
      repairMatched: 0,
      matchedBranchCount: 0,
      byBranch: [],
      items: [],
      itemsTruncated: false,
    };
  }

  const placeholders = targetIds.map(() => '?').join(',');
  const { clauses, params } = buildSpecWhereClauses(filter);
  const whereSql = [`a.branchId IN (${placeholders})`, ...clauses].join(' AND ');
  const allParams = [...targetIds, ...params];

  const groupedRows = db
    .prepare(
      `SELECT
        a.branchId,
        COUNT(*) AS count,
        SUM(CASE WHEN a.status = 'فعال - تحویل' THEN 1 ELSE 0 END) AS activeCount,
        SUM(CASE WHEN a.status = 'موجود در انبار' THEN 1 ELSE 0 END) AS storageCount,
        SUM(CASE WHEN a.status IN ('در انتظار تعمیر', 'در حال تعمیر') THEN 1 ELSE 0 END) AS repairCount
       FROM assets a
       WHERE ${whereSql}
       GROUP BY a.branchId`
    )
    .all(...allParams) as Array<{
    branchId: number;
    count: number;
    activeCount: number;
    storageCount: number;
    repairCount: number;
  }>;

  const byBranch: ProvincialSpecBranchRow[] = groupedRows
    .map((r) => {
      const meta = branchMetaById.get(r.branchId);
      return {
        branchId: r.branchId,
        branchCode: meta?.branchCode || '',
        branchName: meta?.branchName || '',
        isNativeHq: Boolean(meta?.isNativeHq),
        count: Number(r.count) || 0,
        activeCount: Number(r.activeCount) || 0,
        storageCount: Number(r.storageCount) || 0,
        repairCount: Number(r.repairCount) || 0,
      };
    })
    .sort((a, b) => b.count - a.count || a.branchCode.localeCompare(b.branchCode, 'en', { numeric: true }));

  let totalMatched = 0;
  let activeMatched = 0;
  let storageMatched = 0;
  let repairMatched = 0;
  for (const b of byBranch) {
    totalMatched += b.count;
    activeMatched += b.activeCount;
    storageMatched += b.storageCount;
    repairMatched += b.repairCount;
  }

  const safeLimit = itemLimit > 0 ? Math.min(5000, itemLimit) : 0;
  const limitSql = safeLimit > 0 ? 'LIMIT ?' : '';
  const itemsParams = safeLimit > 0 ? [...allParams, safeLimit] : allParams;

  const items = db
    .prepare(
      `SELECT
        a.branchId, b.branchCode, b.branchName,
        a.id AS assetId, a.assetCode, a.category, a.computerType,
        a.brand, a.model, a.cpuType, a.ramSize, a.storageDetails,
        a.screenSize, a.powerRating, a.serialNumber, a.ipAddress,
        a.status, a.currentEmployeeName, a.currentLocationName
       FROM assets a
       JOIN branches b ON b.id = a.branchId
       WHERE ${whereSql}
       ORDER BY b.branchCode ASC, a.assetCode ASC, a.id DESC
       ${limitSql}`
    )
    .all(...itemsParams) as ProvincialSpecAssetRow[];

  return {
    totalMatched,
    activeMatched,
    storageMatched,
    repairMatched,
    matchedBranchCount: byBranch.length,
    byBranch,
    items,
    itemsTruncated: safeLimit > 0 && totalMatched > items.length,
  };
}

export async function generateProvincialSummaryExcel(
  scope: ProvincialScope = 'ALL',
  selectedBranchIds?: number[]
): Promise<Buffer> {
  const cleanSelection = sanitizeBranchIds(selectedBranchIds);
  const overview = buildProvincialOverview(scope, cleanSelection);
  const selectedSet = cleanSelection.length > 0 ? new Set(cleanSelection) : null;
  const rowsToExport = selectedSet
    ? overview.branches.filter((b) => selectedSet.has(b.branchId))
    : overview.branches;

  const wb = new ExcelJS.Workbook();
  wb.creator = `TaminNet Desktop v${APP_VERSION}`;
  wb.created = new Date();

  const scopeTitle = selectedSet
    ? `گزارش تجمیعی شعب منتخب استان (${toPersianDigits(rowsToExport.length)} واحد)`
    : scope === 'SUBORDINATE'
      ? 'گزارش تجمیعی شعب تابعه استان'
      : 'گزارش جامع تجمیعی کل استان (اداره کل و شعب تابعه)';

  // Sheet 1: Branch Comparison Matrix
  const ws = wb.addWorksheet('تجمیع شعب استان', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4, showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: PROVINCIAL_PRINT_MARGINS,
      printTitlesRow: '1:4',
    },
    headerFooter: { oddFooter: PROVINCIAL_FOOTER },
  });

  ws.columns = [
    { key: 'row', width: 7 },
    { key: 'code', width: 11 },
    { key: 'name', width: 25 },
    { key: 'type', width: 14 },
    { key: 'subnet', width: 17 },
    { key: 'totalAssets', width: 12 },
    { key: 'activeAssets', width: 12 },
    { key: 'repairAssets', width: 11 },
    { key: 'storageAssets', width: 12 },
    { key: 'employees', width: 11 },
    { key: 'activeNodes', width: 13 },
    { key: 'openTickets', width: 11 },
    { key: 'storageMode', width: 13 },
    { key: 'appVersion', width: 11 },
    { key: 'lastDataChanged', width: 16 },
    { key: 'lastSync', width: 16 },
  ];

  ws.mergeCells('A1:P1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `سازمان تأمین اجتماعی — ${scopeTitle}`;
  titleCell.font = { name: 'B Titr', size: 14, bold: true, color: { argb: 'FF003B73' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:P2');
  const metaCell = ws.getCell('A2');
  metaCell.value = `تاریخ تهیه گزارش: ${formatJalali(Date.now(), true)} | تعداد واحدها: ${toPersianDigits(overview.totals.branchCount)} | کل تجهیزات: ${toPersianDigits(overview.totals.totalAssets)} | کل پرسنل: ${toPersianDigits(overview.totals.totalEmployees)}`;
  metaCell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FF334155' } };
  metaCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 22;

  ws.addRow([]);

  const headerRow = ws.addRow([
    'ردیف',
    'کد',
    'نام واحد / شعبه',
    'نوع',
    'رنج IP',
    'کل تجهیزات',
    'فعال / تحویل',
    'در تعمیر',
    'موجود انبار',
    'پرسنل',
    'پورت فعال',
    'تیکت باز',
    'حالت استقرار',
    'نسخه برنامه',
    'آخرین تغییر داده',
    'آخرین ارسال FTP',
  ]);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'B Titr', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004F9E' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  rowsToExport.forEach((b, idx) => {
    const storageLabel =
      b.storageMode === 'SHARED_SMB'
        ? 'سرور ۱۶'
        : b.storageMode === 'PORTABLE' || b.storageMode === 'APPDATA'
        ? 'محلی'
        : '—';
    const r = ws.addRow({
      row: toPersianDigits(idx + 1),
      code: b.branchCode,
      name: formatBranchTitle(b.branchName),
      type: b.isNativeHq ? 'اداره کل' : 'شعبه تابعه',
      subnet: b.secondarySubnetPrefix ? `${b.subnetPrefix} / ${b.secondarySubnetPrefix}` : b.subnetPrefix || '—',
      totalAssets: b.totalAssets,
      activeAssets: b.activeAssets,
      repairAssets: b.repairAssets,
      storageAssets: b.storageAssets,
      employees: b.totalEmployees,
      activeNodes: `${b.activeNodes} / ${b.totalNodes}`,
      openTickets: b.openTickets,
      storageMode: storageLabel,
      appVersion: b.appVersion ? `v${b.appVersion}` : '—',
      lastDataChanged: b.lastDataChangedAt ? formatJalali(b.lastDataChangedAt, true) : '—',
      lastSync: b.lastFtpSyncAt ? formatJalali(b.lastFtpSyncAt, true) : b.isNativeHq ? 'بومی' : '—',
    });
    r.height = 22;
    r.eachCell((cell, colNumber) => {
      const isLatin = colNumber === 2 || colNumber === 5 || colNumber === 11 || colNumber === 14;
      cell.font = { name: isLatin ? 'Calibri' : 'B Nazanin', size: isLatin ? 10 : 11 };
      cell.alignment = { horizontal: colNumber === 3 ? 'right' : 'center', vertical: 'middle' };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Totals Footer Row
  const sumRow = ws.addRow({
    row: '',
    code: 'جمع کل',
    name: `${toPersianDigits(overview.totals.branchCount)} واحد`,
    type: '',
    subnet: '',
    totalAssets: overview.totals.totalAssets,
    activeAssets: overview.totals.activeAssets,
    repairAssets: overview.totals.repairAssets,
    storageAssets: overview.totals.storageAssets,
    employees: overview.totals.totalEmployees,
    activeNodes: `${overview.totals.activeNodes} / ${overview.totals.totalNodes}`,
    openTickets: overview.totals.openTickets,
    storageMode: '',
    appVersion: '',
    lastDataChanged: '',
    lastSync: '',
  });
  sumRow.height = 25;
  sumRow.eachCell((cell) => {
    cell.font = { name: 'B Titr', size: 10, bold: true, color: { argb: 'FF003B73' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF004F9E' } },
      bottom: { style: 'medium', color: { argb: 'FF004F9E' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  // Sheet 2: Category Distribution across selected scope
  const wsCat = wb.addWorksheet('تفکیک دسته‌بندی تجهیزات', {
    views: [{ rightToLeft: true }],
  });
  wsCat.columns = [
    { header: 'ردیف', key: 'row', width: 8 },
    { header: 'دسته‌بندی تجهیز', key: 'cat', width: 28 },
    { header: 'تعداد کل', key: 'count', width: 20 },
  ];
  const catHeader = wsCat.getRow(1);
  catHeader.height = 24;
  catHeader.eachCell((cell) => {
    cell.font = { name: 'B Titr', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004F9E' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  overview.categoryTotals.forEach((item, idx) => {
    const r = wsCat.addRow({ row: toPersianDigits(idx + 1), cat: item.category, count: item.count });
    r.height = 22;
    r.eachCell((cell) => {
      cell.font = { name: 'B Nazanin', size: 11 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateProvincialSpecExcel(
  scope: ProvincialScope = 'ALL',
  selectedBranchIds?: number[],
  filter?: ProvincialSpecFilter
): Promise<Buffer> {
  const stats = queryProvincialSpecStats(scope, selectedBranchIds, filter, 0);
  const wb = new ExcelJS.Workbook();
  wb.creator = `TaminNet Desktop v${APP_VERSION}`;
  wb.created = new Date();

  const filterSummaryParts: string[] = [];
  if (filter?.category && filter.category !== 'ALL') filterSummaryParts.push(`دسته: ${filter.category}`);
  if (filter?.computerType && filter.computerType !== 'ALL') filterSummaryParts.push(`نوع: ${filter.computerType}`);
  if (filter?.screenSize && filter.screenSize !== 'ALL') filterSummaryParts.push(`سایز نمایشگر: ${filter.screenSize}`);
  if (filter?.cpuType && filter.cpuType !== 'ALL') filterSummaryParts.push(`پردازنده: ${filter.cpuType}`);
  if (filter?.ramSize && filter.ramSize !== 'ALL') filterSummaryParts.push(`رم: ${filter.ramSize}`);
  if (filter?.storageDetails && filter.storageDetails !== 'ALL') filterSummaryParts.push(`حافظه: ${filter.storageDetails}`);
  if (filter?.powerRating && filter.powerRating !== 'ALL') filterSummaryParts.push(`توان یو‌پی‌اس: ${filter.powerRating}`);
  if (filter?.brand && filter.brand !== 'ALL') filterSummaryParts.push(`برند: ${filter.brand}`);
  if (filter?.status && filter.status !== 'ALL') filterSummaryParts.push(`وضعیت: ${filter.status}`);
  const filterNote = filterSummaryParts.length > 0 ? filterSummaryParts.join(' | ') : 'همه تجهیزات بدون فیلتر فنی';

  const cleanSelection = sanitizeBranchIds(selectedBranchIds);
  const scopeLabel =
    cleanSelection.length > 0
      ? `${toPersianDigits(cleanSelection.length)} واحد منتخب استان`
      : scope === 'SUBORDINATE'
        ? 'شعب تابعه استان'
        : 'کل استان (اداره کل و شعب)';

  // Sheet 1: Per-branch technical breakdown
  const ws = wb.addWorksheet('آمار فنی به تفکیک شعبه', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4, showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: PROVINCIAL_PRINT_MARGINS,
      printTitlesRow: '1:4',
    },
    headerFooter: { oddFooter: PROVINCIAL_FOOTER },
  });

  ws.columns = [
    { key: 'row', width: 8 },
    { key: 'code', width: 12 },
    { key: 'name', width: 28 },
    { key: 'type', width: 14 },
    { key: 'count', width: 16 },
    { key: 'active', width: 14 },
    { key: 'storage', width: 14 },
    { key: 'repair', width: 14 },
  ];

  ws.mergeCells('A1:H1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `سازمان تأمین اجتماعی — گزارش آمارگیری فنی تجهیزات (${scopeLabel})`;
  titleCell.font = { name: 'B Titr', size: 13, bold: true, color: { argb: 'FF003B73' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:H2');
  const metaCell = ws.getCell('A2');
  metaCell.value = `فیلترهای فعال: ${filterNote} | مجموع کل: ${toPersianDigits(stats.totalMatched)} دستگاه | تاریخ: ${formatJalali(Date.now(), true)}`;
  metaCell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FF334155' } };
  metaCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 22;

  ws.addRow([]);

  const headerRow = ws.addRow([
    'ردیف',
    'کد',
    'نام واحد / شعبه',
    'نوع واحد',
    'تعداد کل منطبق',
    'فعال / تحویل',
    'موجود در انبار',
    'در تعمیر',
  ]);
  headerRow.height = 25;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'B Titr', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004F9E' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  stats.byBranch.forEach((b, idx) => {
    const r = ws.addRow({
      row: toPersianDigits(idx + 1),
      code: b.branchCode,
      name: formatBranchTitle(b.branchName),
      type: b.isNativeHq ? 'اداره کل' : 'شعبه تابعه',
      count: b.count,
      active: b.activeCount,
      storage: b.storageCount,
      repair: b.repairCount,
    });
    r.height = 22;
    r.eachCell((cell, colNumber) => {
      const isLatin = colNumber === 2;
      cell.font = { name: isLatin ? 'Calibri' : 'B Nazanin', size: isLatin ? 10 : 11, bold: colNumber === 5 };
      cell.alignment = { horizontal: colNumber === 3 ? 'right' : 'center', vertical: 'middle' };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  const sumRow = ws.addRow({
    row: '',
    code: 'جمع کل',
    name: `${toPersianDigits(stats.matchedBranchCount)} واحد دارای تجهیز منطبق`,
    type: '',
    count: stats.totalMatched,
    active: stats.activeMatched,
    storage: stats.storageMatched,
    repair: stats.repairMatched,
  });
  sumRow.height = 25;
  sumRow.eachCell((cell) => {
    cell.font = { name: 'B Titr', size: 10, bold: true, color: { argb: 'FF003B73' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF004F9E' } },
      bottom: { style: 'medium', color: { argb: 'FF004F9E' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  // Sheet 2: Detailed Matching Assets
  const wsItems = wb.addWorksheet('فهرست ریز تجهیزات منطبق', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 3, showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: PROVINCIAL_PRINT_MARGINS,
      printTitlesRow: '1:3',
    },
    headerFooter: { oddFooter: PROVINCIAL_FOOTER },
  });

  wsItems.columns = [
    { key: 'row', width: 7 },
    { key: 'branchCode', width: 10 },
    { key: 'branchName', width: 22 },
    { key: 'assetCode', width: 14 },
    { key: 'category', width: 14 },
    { key: 'computerType', width: 14 },
    { key: 'brand', width: 14 },
    { key: 'model', width: 18 },
    { key: 'cpuType', width: 16 },
    { key: 'ramSize', width: 10 },
    { key: 'storageDetails', width: 18 },
    { key: 'screenSize', width: 12 },
    { key: 'powerRating', width: 12 },
    { key: 'serialNumber', width: 16 },
    { key: 'ipAddress', width: 16 },
    { key: 'status', width: 15 },
    { key: 'employee', width: 18 },
    { key: 'location', width: 18 },
  ];

  wsItems.mergeCells('A1:R1');
  const t2 = wsItems.getCell('A1');
  t2.value = `فهرست ریز تجهیزات منطبق (${toPersianDigits(stats.items.length)} دستگاه) — ${filterNote}`;
  t2.font = { name: 'B Titr', size: 12, bold: true, color: { argb: 'FF003B73' } };
  t2.alignment = { horizontal: 'center', vertical: 'middle' };
  wsItems.getRow(1).height = 26;

  wsItems.addRow([]);

  const h2 = wsItems.addRow([
    'ردیف',
    'کد شعبه',
    'نام واحد / شعبه',
    'کد اموال',
    'دسته‌بندی',
    'نوع',
    'برند',
    'مدل',
    'پردازنده',
    'رم',
    'حافظه',
    'سایز نمایشگر',
    'توان یو‌پی‌اس',
    'سریال',
    'آدرس IP',
    'وضعیت',
    'تحویل‌گیرنده',
    'واحد / اتاق',
  ]);
  h2.height = 24;
  h2.eachCell((cell) => {
    cell.font = { name: 'B Titr', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004F9E' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  stats.items.forEach((it, idx) => {
    const r = wsItems.addRow({
      row: toPersianDigits(idx + 1),
      branchCode: stripBidiControls(it.branchCode),
      branchName: stripBidiControls(formatBranchTitle(it.branchName)),
      assetCode: stripBidiControls(it.assetCode),
      category: stripBidiControls(it.category || '—'),
      computerType: stripBidiControls(it.computerType || '—'),
      brand: stripBidiControls(it.brand || '—'),
      model: stripBidiControls(it.model || '—'),
      cpuType: stripBidiControls(it.cpuType || '—'),
      ramSize: stripBidiControls(it.ramSize || '—'),
      storageDetails: stripBidiControls(it.storageDetails || '—'),
      screenSize: stripBidiControls(it.screenSize || '—'),
      powerRating: stripBidiControls(it.powerRating || '—'),
      serialNumber: stripBidiControls(it.serialNumber || '—'),
      ipAddress: stripBidiControls(it.ipAddress ? formatIpDisplay(it.ipAddress) : '—'),
      status: stripBidiControls(it.status || '—'),
      employee: stripBidiControls(it.currentEmployeeName || '—'),
      location: stripBidiControls(it.currentLocationName || '—'),
    });
    r.height = 21;
    r.eachCell((cell, colNumber) => {
      const isLatin = [2, 4, 8, 9, 10, 11, 12, 13, 14, 15].includes(colNumber);
      cell.font = { name: isLatin ? 'Calibri' : 'B Nazanin', size: isLatin ? 9.5 : 10.5 };
      cell.alignment = { horizontal: colNumber === 3 ? 'right' : 'center', vertical: 'middle', wrapText: true };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
