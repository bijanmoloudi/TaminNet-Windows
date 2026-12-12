import ExcelJS from 'exceljs';
import { APP_VERSION, db } from './database';
import { readStoredFtpConfig } from './ftpSyncService';
import type {
  Branch,
  ProvincialBranchStat,
  ProvincialGlobalAssetHit,
  ProvincialOverviewData,
} from '../src/types/taminnet';
import { formatBranchTitle } from '../src/utils/format';
import { formatJalali, toPersianDigits } from '../src/utils/jalali';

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
    totals,
    categoryTotals,
    branches: scopedBranches,
  };
}

export function searchProvincialAssets(
  query: string,
  limit = 60,
  selectedBranchIds?: number[]
): ProvincialGlobalAssetHit[] {
  const q = String(query || '').trim();
  if (!q) return [];
  const like = `%${q}%`;
  const cleanIds = sanitizeBranchIds(selectedBranchIds);
  const safeLimit = Math.min(200, Math.max(10, limit));

  if (cleanIds.length > 0) {
    const placeholders = cleanIds.map(() => '?').join(',');
    return db
      .prepare(
        `SELECT
          a.branchId, b.branchCode, b.branchName,
          a.id AS assetId, a.assetCode, a.category, a.computerType,
          a.brand, a.model, a.serialNumber, a.ipAddress, a.hostName,
          a.status, a.currentEmployeeName, a.currentLocationName
         FROM assets a
         JOIN branches b ON b.id = a.branchId
         WHERE a.branchId IN (${placeholders})
           AND (a.assetCode LIKE ? OR a.serialNumber LIKE ? OR a.ipAddress LIKE ?
                OR a.hostName LIKE ? OR a.brand LIKE ? OR a.model LIKE ?
                OR a.currentEmployeeName LIKE ? OR a.currentLocationName LIKE ?)
         ORDER BY b.branchCode ASC, a.id DESC
         LIMIT ?`
      )
      .all(...cleanIds, like, like, like, like, like, like, like, like, safeLimit) as ProvincialGlobalAssetHit[];
  }

  return db
    .prepare(
      `SELECT
        a.branchId, b.branchCode, b.branchName,
        a.id AS assetId, a.assetCode, a.category, a.computerType,
        a.brand, a.model, a.serialNumber, a.ipAddress, a.hostName,
        a.status, a.currentEmployeeName, a.currentLocationName
       FROM assets a
       JOIN branches b ON b.id = a.branchId
       WHERE a.assetCode LIKE ? OR a.serialNumber LIKE ? OR a.ipAddress LIKE ?
          OR a.hostName LIKE ? OR a.brand LIKE ? OR a.model LIKE ?
          OR a.currentEmployeeName LIKE ? OR a.currentLocationName LIKE ?
       ORDER BY b.branchCode ASC, a.id DESC
       LIMIT ?`
    )
    .all(like, like, like, like, like, like, like, like, safeLimit) as ProvincialGlobalAssetHit[];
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
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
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
    { key: 'appVersion', width: 11 },
    { key: 'lastSync', width: 16 },
  ];

  ws.mergeCells('A1:N1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `سازمان تأمین اجتماعی — ${scopeTitle}`;
  titleCell.font = { name: 'B Titr', size: 14, bold: true, color: { argb: 'FF003B73' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:N2');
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
    'نسخه برنامه',
    'آخرین دریافت FTP',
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
      appVersion: b.appVersion ? `v${b.appVersion}` : '—',
      lastSync: b.lastFtpSyncAt ? formatJalali(b.lastFtpSyncAt, true) : b.isNativeHq ? 'محلی' : '—',
    });
    r.height = 22;
    r.eachCell((cell, colNumber) => {
      const isLatin = colNumber === 2 || colNumber === 5 || colNumber === 11 || colNumber === 13;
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
    appVersion: '',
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
