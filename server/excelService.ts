import ExcelJS from 'exceljs';
import type {
  Asset,
  Branch,
  Consumable,
  ConsumableIssue,
  Employee,
  MaintenanceLog,
  MaintenanceTicket,
  NetworkNode,
} from '../src/types/taminnet';
import { formatJalali, formatJalaliDateTime, toEnglishDigits, toPersianDigits } from '../src/utils/jalali';
import {
  buildAssetDisplayTitle,
  formatBranchTitle,
  formatDualIpPair,
  formatIpDisplay,
  isUnlabeledAsset,
  stripBidiControls,
  supportsDualIp,
} from '../src/utils/format';

const FONT_TITLE = 'B Titr';
const FONT_BODY = 'B Nazanin';
const FONT_LATIN = 'Calibri';

/**
 * Windows Excel requires family=2 & charset=178 (Windows-1256 Arabic/Persian)
 * so legacy Persian fonts (B Titr, B Nazanin) actually render instead of falling back to Calibri/Arial.
 */
function fontTitle(size: number, colorArgb = 'FF0F172A'): Partial<ExcelJS.Font> {
  return { name: FONT_TITLE, size, bold: true, family: 2, charset: 178, color: { argb: colorArgb } };
}

function fontBody(size: number, opts?: { bold?: boolean; italic?: boolean; colorArgb?: string }): Partial<ExcelJS.Font> {
  return {
    name: FONT_BODY,
    size,
    bold: opts?.bold ?? false,
    italic: opts?.italic ?? false,
    family: 2,
    charset: 178,
    color: { argb: opts?.colorArgb ?? 'FF0F172A' },
  };
}

/**
 * Clean Latin/English font (Calibri, standard ANSI charset) so English brands, models,
 * hardware specs, serial numbers, and IPs never distort under Persian-only fonts.
 */
function fontLatin(size = 10.5, opts?: { bold?: boolean; italic?: boolean; colorArgb?: string }): Partial<ExcelJS.Font> {
  return {
    name: FONT_LATIN,
    size,
    bold: opts?.bold ?? false,
    italic: opts?.italic ?? false,
    family: 2,
    color: { argb: opts?.colorArgb ?? 'FF0F172A' },
  };
}

function fontCode(size = 10, opts?: { bold?: boolean; italic?: boolean; colorArgb?: string }): Partial<ExcelJS.Font> {
  return fontLatin(size, { bold: opts?.bold ?? true, italic: opts?.italic ?? false, colorArgb: opts?.colorArgb });
}

const PERSIAN_CHAR_RE = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

/**
 * Applies script-aware fonts to a cell:
 * - Pure Latin/English text -> Calibri (LTR)
 * - Pure Persian text -> B Nazanin / B Titr (RTL)
 * - Mixed Persian + English text -> ExcelJS RichText splitting Persian runs (B Nazanin/B Titr) and Latin runs (Calibri)
 */
function applyBidiCellContent(
  cell: ExcelJS.Cell,
  rawText: string,
  persianFont: Partial<ExcelJS.Font>,
  latinFont: Partial<ExcelJS.Font>
): 'rtl' | 'ltr' {
  const text = stripBidiControls(String(rawText ?? ''));
  const hasPersian = PERSIAN_CHAR_RE.test(text);
  const hasLatin = LATIN_CHAR_RE.test(text);

  if (hasLatin && !hasPersian) {
    cell.value = text;
    cell.font = latinFont;
    return 'ltr';
  }
  if (!hasLatin) {
    cell.value = text;
    cell.font = persianFont;
    return 'rtl';
  }

  // Mixed Persian + English: tokenize into contiguous runs keeping digits/symbols attached to Latin terms
  const tokenRe = /([A-Za-z][A-Za-z0-9._/:+\-()&"]*|[0-9]+(?:\.[0-9]+)*(?:\s*(?:GB|TB|MB|VA|KVA|SSD|HDD|SAS|ECC|DDR[0-9]|G[0-9]+|MHz|GHz))?)/g;
  const runs: ExcelJS.RichText[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(text)) !== null) {
    const start = match.index;
    const token = match[0];
    // Treat pure standalone numbers without Latin units as Persian context unless adjacent to Latin
    const isLatinToken = LATIN_CHAR_RE.test(token);
    if (!isLatinToken) continue;

    if (start > lastIdx) {
      runs.push({ text: text.slice(lastIdx, start), font: persianFont });
    }
    runs.push({ text: token, font: latinFont });
    lastIdx = start + token.length;
  }
  if (lastIdx < text.length) {
    runs.push({ text: text.slice(lastIdx), font: persianFont });
  }

  if (runs.length <= 1) {
    cell.value = text;
    cell.font = hasPersian ? persianFont : latinFont;
    return hasPersian ? 'rtl' : 'ltr';
  }

  cell.value = { richText: runs };
  cell.font = persianFont;
  return 'rtl';
}

function extractCellPlainText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return stripBidiControls(String(value));
  }
  if (typeof value === 'object' && 'richText' in value && Array.isArray(value.richText)) {
    return stripBidiControls(value.richText.map((r) => r.text || '').join(''));
  }
  if (typeof value === 'object' && 'text' in value) {
    return stripBidiControls(String((value as { text?: unknown }).text ?? ''));
  }
  return stripBidiControls(String(value));
}

/**
 * Builds a clean, print-ready technical specification line for Excel exports:
 * - Zero BiDi control characters (prevents [LRI]/[PDI] boxes in Excel)
 * - No redundant motherboard (already in column G for Case) or serialNumber (already in column H)
 * - English digits for technical specs (Gen 3, 8GB, 240GB SSD)
 * - Clean dot separator (' · ') with no leading separators
 */
function buildExcelAssetSpecs(a: Asset, includeMotherboard = false): string {
  const parts: string[] = [];
  const cpuText = [a.cpuType, a.cpuSeries].map((s) => toEnglishDigits(stripBidiControls(s || '')).trim()).filter(Boolean).join(' ');
  if (cpuText) parts.push(cpuText);

  const ramText = toEnglishDigits(stripBidiControls(a.ramSize || '')).trim();
  if (ramText) parts.push(ramText.toUpperCase().includes('RAM') ? ramText : `RAM ${ramText}`);

  const storageText = toEnglishDigits(stripBidiControls(a.storageDetails || '')).trim();
  if (storageText) parts.push(storageText);

  const screenText = toEnglishDigits(stripBidiControls(a.screenSize || '')).trim();
  if (screenText) parts.push(screenText);

  const powerText = toEnglishDigits(stripBidiControls(a.powerRating || '')).trim();
  if (powerText) parts.push(powerText);

  if (includeMotherboard) {
    const mbText = toEnglishDigits(stripBidiControls(a.motherboard || '')).trim();
    if (mbText) parts.push(`MB ${mbText}`);
  }

  return parts.join(' · ');
}

function isHqBranch(branch: Branch): boolean {
  const code = toEnglishDigits(String(branch.branchCode || '')).trim();
  return code === '8670' || String(branch.branchName || '').includes('اداره کل');
}

function formatExcelBranchHeader(reportTitle: string, branch: Branch): string {
  const hq = isHqBranch(branch);
  const cleanTitle = hq ? reportTitle.replace(/\s*شعبه$/u, '').trim() : reportTitle;
  const unitName = formatBranchTitle(branch.branchName || (hq ? 'اداره کل' : 'شعبه'));
  const codeLabel = hq
    ? `کد ${toPersianDigits(branch.branchCode || '—')}`
    : `کد شعبه ${toPersianDigits(branch.branchCode || '—')}`;
  return `${cleanTitle} | ${unitName} | ${codeLabel}`;
}

/**
 * Estimates wrapped line count across all cells in a row based on actual column widths
 * and sets a crisp, print-friendly row height without bloated blank vertical margins.
 */
function autoFitRowHeight(row: ExcelJS.Row, minHeight = 21): void {
  const ws = row.worksheet;
  let maxLines = 1;

  row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const text = extractCellPlainText(cell.value).trim();
    if (!text || text === '—') return;
    const colWidth = Number(ws.getColumn(colNumber)?.width || 16);
    const charsPerLine = Math.max(9, Math.floor(colWidth * 1.12));
    const paragraphs = text.split(/\r?\n/);
    let totalLines = 0;
    for (const para of paragraphs) {
      const len = para.trim().length;
      totalLines += Math.max(1, Math.ceil(len / charsPerLine));
    }
    if (totalLines > maxLines) {
      maxLines = totalLines;
    }
  });

  row.height = Math.max(minHeight, Math.min(72, Math.round(maxLines * 14.5 + 7)));
}


const OFFICIAL_PRINT_MARGINS = {
  left: 0.3,
  right: 0.3,
  top: 0.45,
  bottom: 0.5,
  header: 0.2,
  footer: 0.25,
};

const OFFICIAL_FOOTER = '&Cصفحه &P از &N&Rسامانه مدیریت اموال و شبکه تأمین‌نت';

const BORDER_THIN: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const BORDER_HEADER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: 'FF053D70' } },
  left: { style: 'thin', color: { argb: 'FF053D70' } },
  bottom: { style: 'medium', color: { argb: 'FF053D70' } },
  right: { style: 'thin', color: { argb: 'FF053D70' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF053D70' },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFEFF6FF' },
};

function getStatusStyle(status: string): { fill: string; color: string } | null {
  if (status === 'دارای برچسب') {
    return { fill: 'FFECFDF5', color: 'FF047857' };
  }
  if (
    [
      'فعال',
      'فعال - تحویل',
      'تکمیل شده',
      'تعمیر شده',
      'تحویل شده',
      'موجودی کافی',
      'موجود در انبار',
      'عودت به انبار',
    ].includes(status)
  ) {
    return { fill: 'FFDCFCE7', color: 'FF15803D' };
  }
  if (
    [
      'فاقد برچسب',
      'در انتظار تعمیر',
      'در حال تعمیر',
      'رزرو',
      'نیازمند شارژ',
      'فوری',
      'در انتظار قطعه',
      'ارسال به تعمیرگاه',
      'جابجایی همکار',
      'جابجایی بین همکاران',
    ].includes(status)
  ) {
    return { fill: 'FFFEF3C7', color: 'FFB45309' };
  }
  if (['اسقاطی', 'اسقاط و راکد', 'خراب / اسقاط', 'عودت (خراب / اسقاط)', 'بحرانی', 'حیاتی', 'معیوب'].includes(status)) {
    return { fill: 'FFFEE2E2', color: 'FFDC2626' };
  }
  if (['در انبار', 'آزاد', 'ثبت شده', 'در حال بررسی', 'تحویل به همکار', 'تحویل اولیه'].includes(status)) {
    return { fill: 'FFE0F2FE', color: 'FF0369A1' };
  }
  return null;
}

function colLetter(index1Based: number): string {
  let n = index1Based;
  let str = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    n = Math.floor((n - 1) / 26);
  }
  return str;
}

/**
 * Sets up official RTL print-ready A4 landscape worksheet with merged organizational header,
 * frozen column header row, repeating print titles, and Persian page number footer.
 */
function initOfficialLandscapeSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  reportTitle: string,
  branch: Branch,
  columns: Array<{ header: string; key: string; width: number }>,
  extraSubtitle = ''
): { ws: ExcelJS.Worksheet; headerRowIndex: number } {
  const headerRowIndex = 5;
  const lastCol = colLetter(columns.length);

  const ws = wb.addWorksheet(sheetName, {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: headerRowIndex, showGridLines: true }],
    properties: { defaultRowHeight: 22 },
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      showGridLines: true,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: OFFICIAL_PRINT_MARGINS,
      printTitlesRow: `1:${headerRowIndex}`,
    },
    headerFooter: {
      oddFooter: OFFICIAL_FOOTER,
    },
  });

  ws.columns = columns.map((c) => ({ key: c.key, width: c.width }));

  // Row 1: Organization Title (B Titr)
  ws.mergeCells(`A1:${lastCol}1`);
  const c1 = ws.getCell('A1');
  c1.value = stripBidiControls(branch.orgTitle || 'سازمان تأمین اجتماعی');
  c1.font = fontTitle(14, 'FF053D70');
  c1.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(1).height = 28;

  // Row 2: Report Title + Branch/HQ (B Titr)
  ws.mergeCells(`A2:${lastCol}2`);
  const c2 = ws.getCell('A2');
  c2.value = stripBidiControls(formatExcelBranchHeader(reportTitle, branch));
  c2.font = fontTitle(11.5, 'FF0F172A');
  c2.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(2).height = 24;

  // Row 3: Branch Metadata (B Nazanin)
  ws.mergeCells(`A3:${lastCol}3`);
  const c3 = ws.getCell('A3');
  c3.value = stripBidiControls(
    [
      branch.itOfficerName ? `مسئول فناوری اطلاعات: ${branch.itOfficerName}` : '',
      `تاریخ گزارش: ${formatJalali(Date.now(), true)}`,
      extraSubtitle,
    ]
      .filter(Boolean)
      .join('  |  ')
  );
  c3.font = fontBody(10.5, { bold: true, colorArgb: 'FF334155' });
  c3.fill = SUBHEADER_FILL;
  c3.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
  c3.border = BORDER_THIN;
  ws.getRow(3).height = 22;

  ws.getRow(4).height = 6;

  // Row 5: Table Headers (B Titr for Persian + Calibri Bold for English terms like IP / VoIP / Hostname)
  const hRow = ws.getRow(headerRowIndex);
  hRow.height = 26;
  columns.forEach((col, i) => {
    const cell = hRow.getCell(i + 1);
    applyBidiCellContent(
      cell,
      col.header,
      fontTitle(9.5, 'FFFFFFFF'),
      fontLatin(9, { bold: true, colorArgb: 'FFFFFFFF' })
    );
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    cell.border = BORDER_HEADER;
  });

  return { ws, headerRowIndex };
}

function styleDataRow(
  row: ExcelJS.Row,
  rowIdxZeroBased: number,
  codeColIndexes: number[],
  statusColIndexes: number[]
): void {
  const bodyFont = fontBody(10.5, { colorArgb: 'FF0F172A' });
  const latinBodyFont = fontLatin(9.5, { colorArgb: 'FF0F172A' });

  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.border = BORDER_THIN;
    const isCode = codeColIndexes.includes(colNumber);
    const isStatus = statusColIndexes.includes(colNumber);
    const rawStr = extractCellPlainText(cell.value);

    if (rowIdxZeroBased % 2 === 1) {
      cell.fill = ZEBRA_FILL;
    }

    if (isStatus) {
      const stStyle = getStatusStyle(rawStr.trim());
      if (stStyle) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.fill } };
        cell.font = fontBody(10.5, { bold: true, colorArgb: stStyle.color });
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
      } else {
        cell.font = bodyFont;
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
      }
      return;
    }

    if (isCode) {
      const hasPersian = PERSIAN_CHAR_RE.test(rawStr);
      if (hasPersian) {
        applyBidiCellContent(
          cell,
          rawStr,
          fontBody(10, { bold: true, colorArgb: 'FF0F172A' }),
          fontCode(9.5, { bold: true, colorArgb: 'FF0F172A' })
        );
      } else {
        cell.value = rawStr;
        cell.font = fontCode(9.5, { bold: true, colorArgb: 'FF0F172A' });
      }
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
        readingOrder: hasPersian ? 'rtl' : 'ltr',
      };
      return;
    }

    const readingOrder = applyBidiCellContent(cell, rawStr, bodyFont, latinBodyFont);
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
      readingOrder,
    };
  });

  autoFitRowHeight(row, 21);
}

// ---------------------------------------------------------------------------
// 1. TaminNet_Assets_*.xlsx — گزارش جامع اموال و تجهیزات شعبه
// ---------------------------------------------------------------------------
export async function generateAssetsReportBuffer(
  branch: Branch,
  assets: Asset[],
  filterNote = ''
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const hasDualIp =
    Boolean((branch.secondarySubnetPrefix || '').trim()) ||
    assets.some((a) => supportsDualIp(a.category, a.computerType) && Boolean((a.secondaryIpAddress || '').trim()));

  const unlabeledCount = assets.filter((a) => isUnlabeledAsset(a)).length;
  const assetsSummaryNote = [
    unlabeledCount > 0
      ? `تعداد: ${toPersianDigits(assets.length)} قلم | فاقد برچسب: ${toPersianDigits(unlabeledCount)}`
      : `تعداد: ${toPersianDigits(assets.length)} قلم`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const columns = hasDualIp
    ? [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد اموال / شناسه', key: 'assetCode', width: 16 },
        { header: 'وضعیت برچسب', key: 'tagStatus', width: 14 },
        { header: 'دسته', key: 'category', width: 15 },
        { header: 'زیرگروه', key: 'subCategory', width: 13 },
        { header: 'برند / برند کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'آدرس IP اول', key: 'ipAddress', width: 17 },
        { header: 'آدرس IP دوم', key: 'secondaryIpAddress', width: 15 },
        { header: 'داخلی VoIP', key: 'voipExtension', width: 11 },
        { header: 'وضعیت فعلی', key: 'status', width: 15 },
        { header: 'تاریخ تحویل', key: 'assignedDate', width: 13 },
        { header: 'توضیحات', key: 'notes', width: 22 },
      ]
    : [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد اموال / شناسه', key: 'assetCode', width: 16 },
        { header: 'وضعیت برچسب', key: 'tagStatus', width: 14 },
        { header: 'دسته', key: 'category', width: 15 },
        { header: 'زیرگروه', key: 'subCategory', width: 13 },
        { header: 'برند / برند کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'آدرس IP', key: 'ipAddress', width: 17 },
        { header: 'داخلی VoIP', key: 'voipExtension', width: 11 },
        { header: 'وضعیت فعلی', key: 'status', width: 15 },
        { header: 'تاریخ تحویل', key: 'assignedDate', width: 13 },
        { header: 'توضیحات', key: 'notes', width: 22 },
      ];

  const { ws } = initOfficialLandscapeSheet(
    wb,
    isHqBranch(branch) ? 'تجهیزات اداره کل' : 'تجهیزات شعبه',
    isHqBranch(branch) ? 'گزارش جامع تجهیزات و اموال فناوری اطلاعات' : 'گزارش جامع تجهیزات و اموال فناوری اطلاعات شعبه',
    branch,
    columns,
    assetsSummaryNote
  );

  assets.forEach((a, idx) => {
    const isCase = a.category === 'کامپیوتر' && a.computerType === 'کیس';
    const unlabeled = isUnlabeledAsset(a);
    const secIpDisplay = supportsDualIp(a.category, a.computerType) ? a.secondaryIpAddress || '—' : '—';
    const baseRow: Record<string, string> = {
      rowNum: toPersianDigits(idx + 1),
      assetCode: a.assetCode,
      tagStatus: unlabeled ? 'فاقد برچسب' : 'دارای برچسب',
      category: a.category || '—',
      subCategory: a.computerType || '—',
      brandOrCase: (isCase ? a.caseName : a.brand) || '—',
      modelOrBoard: (isCase ? a.motherboard : a.model) || '—',
      serialNumber: a.serialNumber || '—',
      specs: buildExcelAssetSpecs(a, !isCase) || '—',
      currentLocationName: a.currentLocationName || '—',
      currentEmployeeName: a.currentEmployeeName || '—',
      networkNode: a.networkNode || '—',
      hostName: a.hostName || '—',
      ipAddress: formatIpDisplay(a.ipAddress) || '—',
      ...(hasDualIp ? { secondaryIpAddress: secIpDisplay } : {}),
      voipExtension: a.voipExtension || '—',
      status: a.status,
      assignedDate: formatJalali(a.assignedDate, true),
      notes: a.notes || '—',
    };
    const r = ws.addRow(baseRow);
    styleDataRow(
      r,
      idx,
      hasDualIp ? [2, 8, 12, 13, 14, 15, 16] : [2, 8, 12, 13, 14, 15],
      hasDualIp ? [3, 17] : [3, 16]
    );
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// 2. TaminNet_Handover_*.xlsx — صورتجلسه رسمی تحویل اموال به همکار
// ---------------------------------------------------------------------------
export async function generateHandoverReceiptBuffer(
  branch: Branch,
  employee: Employee,
  assets: Asset[],
  documentNumber?: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const headerRowIdx = 10;
  const ws = wb.addWorksheet('صورتجلسه تحویل اموال', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: headerRowIdx, showGridLines: true }],
    properties: { defaultRowHeight: 26 },
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      showGridLines: true,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: OFFICIAL_PRINT_MARGINS,
      printTitlesRow: `${headerRowIdx}:${headerRowIdx}`,
    },
    headerFooter: {
      oddFooter: OFFICIAL_FOOTER,
    },
  });

  ws.columns = [
    { key: 'rowNum', width: 7 },
    { key: 'assetCode', width: 18 },
    { key: 'category', width: 16 },
    { key: 'title', width: 24 },
    { key: 'specs', width: 28 },
    { key: 'serial', width: 17 },
    { key: 'networkNode', width: 12 },
    { key: 'ipAddress', width: 18 },
    { key: 'status', width: 15 },
  ];

  // Official Org Header (B Titr)
  ws.mergeCells('A1:I1');
  const r1 = ws.getCell('A1');
  r1.value = stripBidiControls(branch.orgTitle || 'سازمان تأمین اجتماعی');
  r1.font = fontTitle(14, 'FF053D70');
  r1.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:I2');
  const r2 = ws.getCell('A2');
  r2.value = stripBidiControls(formatExcelBranchHeader('صورتجلسه تحویل تجهیزات و اموال فناوری اطلاعات', branch));
  r2.font = fontTitle(11.5, 'FF0F172A');
  r2.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(2).height = 24;

  ws.mergeCells('A3:E3');
  ws.getCell('A3').value = `تاریخ تنظیم: ${formatJalali(Date.now(), true)}`;
  ws.getCell('A3').font = fontBody(12, { bold: true });
  ws.getCell('A3').alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };

  ws.mergeCells('F3:I3');
  ws.getCell('F3').value = `شماره صورتجلسه: ${toPersianDigits(documentNumber || `${branch.branchCode}-${Date.now().toString().slice(-5)}`)}`;
  ws.getCell('F3').font = fontBody(12, { bold: true });
  ws.getCell('F3').alignment = { horizontal: 'left', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(3).height = 24;

  // Recipient Info Box
  ws.mergeCells('A5:I5');
  const sec1 = ws.getCell('A5');
  sec1.value = 'مشخصات همکار تحویل‌گیرنده';
  sec1.font = fontTitle(11, 'FFFFFFFF');
  sec1.fill = HEADER_FILL;
  sec1.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(5).height = 28;

  const infoRows: Array<[string, string, string, string]> = [
    ['نام و نام خانوادگی:', employee.fullName, 'شماره پرسنلی:', toPersianDigits(employee.personnelNumber || '—')],
    ['کد ملی:', toPersianDigits(employee.nationalCode || '—'), 'واحد محل خدمت:', employee.defaultLocation || '—'],
    ['سمت سازمانی:', employee.roleTitle || '—', 'موبایل / داخلی:', toPersianDigits([employee.phoneNumber, employee.extensionNumber].filter(Boolean).join(' | ') || '—')],
  ];

  infoRows.forEach((ir, idx) => {
    const rowIdx = 6 + idx;
    ws.getRow(rowIdx).height = 25;
    ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = ir[0];
    ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
    ws.getCell(`C${rowIdx}`).value = ir[1];
    ws.mergeCells(`E${rowIdx}:F${rowIdx}`);
    ws.getCell(`E${rowIdx}`).value = ir[2];
    ws.mergeCells(`G${rowIdx}:I${rowIdx}`);
    ws.getCell(`G${rowIdx}`).value = ir[3];

    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].forEach((col) => {
      const cell = ws.getCell(`${col}${rowIdx}`);
      cell.border = BORDER_THIN;
      cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
      const isLabel = col === 'A' || col === 'B' || col === 'E' || col === 'F';
      cell.font = fontBody(12, { bold: isLabel });
      if (isLabel) {
        cell.fill = SUBHEADER_FILL;
      }
    });
  });

  // Assets Table Header (B Titr)
  ws.getRow(headerRowIdx).height = 31;
  const headers = [
    'ردیف',
    'کد اموال / شناسه',
    'دسته‌بندی',
    'شرح تجهیز',
    'مشخصات فنی',
    'شماره سریال',
    'نود شبکه',
    'آدرس IP',
    'وضعیت',
  ];
  headers.forEach((h, i) => {
    const cell = ws.getRow(headerRowIdx).getCell(i + 1);
    cell.value = h;
    cell.font = fontTitle(10.5, 'FFFFFFFF');
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    cell.border = BORDER_HEADER;
  });

  let currentRow = headerRowIdx + 1;
  assets.forEach((asset, idx) => {
    const row = ws.getRow(currentRow);
    const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
    const title = isCase
      ? [
          'کیس کامپیوتر',
          asset.caseName ? `برند ${asset.caseName}` : '',
          asset.motherboard ? `مادربورد ${asset.motherboard}` : '',
        ]
          .filter(Boolean)
          .join(' | ')
      : buildAssetDisplayTitle(asset);

    const specs = buildExcelAssetSpecs(asset, !isCase) || '—';
    const ipPair = supportsDualIp(asset.category, asset.computerType)
      ? formatDualIpPair(asset.ipAddress, asset.secondaryIpAddress)
      : (asset.ipAddress || '').trim();
    const codeDisplay = isUnlabeledAsset(asset) ? `${asset.assetCode} (فاقد برچسب)` : asset.assetCode;

    const vals = [
      toPersianDigits(idx + 1),
      codeDisplay,
      asset.computerType ? `${asset.category} | ${asset.computerType}` : asset.category,
      title,
      specs,
      asset.serialNumber || '—',
      asset.networkNode || '—',
      ipPair || '—',
      asset.status || 'فعال - تحویل',
    ];

    const bodyFont = fontBody(10.5, { colorArgb: 'FF0F172A' });
    const latinBodyFont = fontLatin(9.5, { colorArgb: 'FF0F172A' });

    vals.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.border = BORDER_THIN;
      const isCodeCol = i === 1 || i === 5 || i === 6 || i === 7;
      const isStatusCol = i === 8;
      if (idx % 2 === 1) {
        cell.fill = ZEBRA_FILL;
      }
      if (isStatusCol) {
        cell.value = stripBidiControls(v);
        const stStyle = getStatusStyle(String(v).trim());
        if (stStyle) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.fill } };
          cell.font = fontBody(10.5, { bold: true, colorArgb: stStyle.color });
        } else {
          cell.font = bodyFont;
        }
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
        return;
      }
      if (isCodeCol) {
        const order = applyBidiCellContent(
          cell,
          v,
          fontBody(10, { bold: true, colorArgb: 'FF0F172A' }),
          fontCode(9.5, { bold: true, colorArgb: 'FF0F172A' })
        );
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: order };
        return;
      }
      const order = applyBidiCellContent(cell, v, bodyFont, latinBodyFont);
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
        readingOrder: order,
      };
    });
    autoFitRowHeight(row, 22);
    currentRow++;
  });

  // Commitment Statement (B Nazanin)
  currentRow += 1;
  ws.mergeCells(`A${currentRow}:I${currentRow + 1}`);
  const pledgeCell = ws.getCell(`A${currentRow}`);
  pledgeCell.value =
    'اینجانب تحویل‌گیرنده تجهیزات فوق، اقلام مندرج در جدول بالا را به‌صورت سالم و کامل تحویل گرفته و متعهد می‌گردم ضمن نگهداری صحیح و استفاده صرفاً اداری، از هرگونه جابجایی، باز کردن قطعات یا واگذاری به غیر بدون هماهنگی کتبی واحد فناوری اطلاعات شعبه خودداری نمایم.';
  pledgeCell.font = fontBody(12);
  pledgeCell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
  pledgeCell.fill = ZEBRA_FILL;
  pledgeCell.border = BORDER_THIN;
  ws.getRow(currentRow).height = 26;
  ws.getRow(currentRow + 1).height = 26;

  // 3-Column Signature & Stamp Box across 9 columns (A..C | D..F | G..I)
  const sigHeaderRow = currentRow + 3;
  ws.getRow(sigHeaderRow).height = 28;
  ws.mergeCells(`A${sigHeaderRow}:C${sigHeaderRow}`);
  ws.mergeCells(`D${sigHeaderRow}:F${sigHeaderRow}`);
  ws.mergeCells(`G${sigHeaderRow}:I${sigHeaderRow}`);

  const sigTitles: Array<[string, string]> = [
    [`A${sigHeaderRow}`, `تحویل‌گیرنده: ${employee.fullName}`],
    [`D${sigHeaderRow}`, `مسئول فناوری اطلاعات شعبه: ${branch.itOfficerName || '—'}`],
    [`G${sigHeaderRow}`, 'رئیس / معاون شعبه'],
  ];
  sigTitles.forEach(([ref, text]) => {
    const c = ws.getCell(ref);
    c.value = text;
    c.font = fontTitle(10, 'FF053D70');
    c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
    c.fill = SUBHEADER_FILL;
    c.border = BORDER_THIN;
  });

  const sigBoxStart = sigHeaderRow + 1;
  const sigBoxEnd = sigHeaderRow + 3;
  ws.mergeCells(`A${sigBoxStart}:C${sigBoxEnd}`);
  ws.mergeCells(`D${sigBoxStart}:F${sigBoxEnd}`);
  ws.mergeCells(`G${sigBoxStart}:I${sigBoxEnd}`);
  for (let r = sigBoxStart; r <= sigBoxEnd; r++) {
    ws.getRow(r).height = 24;
  }
  [`A${sigBoxStart}`, `D${sigBoxStart}`, `G${sigBoxStart}`].forEach((ref) => {
    const c = ws.getCell(ref);
    c.value = 'امضاء و مهر';
    c.font = fontBody(11, { colorArgb: 'FF64748B' });
    c.alignment = { horizontal: 'center', vertical: 'bottom', readingOrder: 'rtl' };
    c.border = BORDER_THIN;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// 3. TaminNet_Maintenance_*.xlsx — گزارش تیکت‌ها و سوابق تعمیرات
// ---------------------------------------------------------------------------
export async function generateMaintenanceReportBuffer(
  branch: Branch,
  tickets: MaintenanceTicket[],
  filterNote = ''
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const subtitle = [
    `تعداد: ${toPersianDigits(tickets.length)} تیکت`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'تعمیرات و سرویس',
    'گزارش تیکت‌ها و سوابق تعمیرات',
    branch,
    [
      { header: 'ردیف', key: 'rowNum', width: 7 },
      { header: 'شماره تیکت', key: 'ticketNumber', width: 17 },
      { header: 'کد اموال', key: 'assetCode', width: 15 },
      { header: 'عنوان تجهیز', key: 'assetTitle', width: 24 },
      { header: 'کاربر و واحد', key: 'holderInfo', width: 22 },
      { header: 'شرح ایراد', key: 'issueDescription', width: 30 },
      { header: 'نوع تعمیر', key: 'repairType', width: 16 },
      { header: 'محل تعمیر', key: 'repairLocation', width: 15 },
      { header: 'مرکز تعمیر', key: 'vendorOrServiceCenter', width: 20 },
      { header: 'اولویت', key: 'priority', width: 11 },
      { header: 'وضعیت', key: 'status', width: 15 },
      { header: 'تاریخ ارسال', key: 'sentDate', width: 13 },
      { header: 'تاریخ بازگشت', key: 'returnDate', width: 13 },
      { header: 'هزینه (تومان)', key: 'costAmount', width: 15 },
      { header: 'اقدامات انجام‌شده', key: 'solutionNotes', width: 28 },
    ],
    subtitle
  );

  tickets.forEach((t, idx) => {
    const holderInfo = [t.employeeName, t.locationName].filter(Boolean).join(' - ') || '—';
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      ticketNumber: t.ticketNumber,
      assetCode: t.assetCode || '—',
      assetTitle: t.assetTitle || '—',
      holderInfo,
      issueDescription: t.issueDescription,
      repairType: t.repairType || '—',
      repairLocation: t.repairLocation || '—',
      vendorOrServiceCenter: t.vendorOrServiceCenter || '—',
      priority: t.priority,
      status: t.status,
      sentDate: formatJalali(t.sentDate, true),
      returnDate: formatJalali(t.returnDate, true),
      costAmount: t.costAmount ? toPersianDigits(Math.round(t.costAmount).toLocaleString('en-US')) : '۰',
      solutionNotes: t.solutionNotes || '—',
    });
    styleDataRow(r, idx, [2, 3], [10, 11]);
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// 4. TaminNet_Network_*.xlsx — گزارش پچ‌پنل‌ها و نودهای شبکه (بدون VLAN و پورت سوئیچ)
// ---------------------------------------------------------------------------
export async function generateNetworkReportBuffer(
  branch: Branch,
  nodes: NetworkNode[],
  filterNote = ''
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const hasDualIp =
    Boolean((branch.secondarySubnetPrefix || '').trim()) ||
    nodes.some((n) => Boolean((n.secondaryIpAddress || '').trim()));

  const columns = hasDualIp
    ? [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد نود', key: 'nodeCode', width: 12 },
        { header: 'پچ‌پنل', key: 'patchPanel', width: 10 },
        { header: 'شماره پورت', key: 'portNumber', width: 12 },
        { header: 'رک محل استقرار', key: 'rackLocation', width: 20 },
        { header: 'وضعیت', key: 'status', width: 13 },
        { header: 'تجهیز متصل', key: 'connectedDeviceTitle', width: 26 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'آدرس IP اول', key: 'ipAddress', width: 18 },
        { header: 'آدرس IP دوم', key: 'secondaryIpAddress', width: 16 },
        { header: 'واحد / کاربر', key: 'locationOrUser', width: 24 },
      ]
    : [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد نود', key: 'nodeCode', width: 12 },
        { header: 'پچ‌پنل', key: 'patchPanel', width: 10 },
        { header: 'شماره پورت', key: 'portNumber', width: 12 },
        { header: 'رک محل استقرار', key: 'rackLocation', width: 22 },
        { header: 'وضعیت', key: 'status', width: 14 },
        { header: 'تجهیز متصل', key: 'connectedDeviceTitle', width: 28 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'نشانی IP', key: 'ipAddress', width: 18 },
        { header: 'واحد / کاربر', key: 'locationOrUser', width: 26 },
      ];

  const subtitle = [
    `تعداد: ${toPersianDigits(nodes.length)} پورت`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'پچ‌پنل و شبکه',
    'گزارش پچ‌پنل‌ها و نودهای شبکه شعبه',
    branch,
    columns,
    subtitle
  );

  const statusMap: Record<string, string> = { active: 'فعال', reserved: 'رزرو', idle: 'آزاد', faulty: 'معیوب' };
  nodes.forEach((n, idx) => {
    const hasPassThroughVoip = Boolean(n.voipAssetId && n.voipAssetId !== n.connectedAssetId);
    const voipTag = hasPassThroughVoip
      ? ` + تلفن VoIP${n.voipExtension ? ` (داخلی ${n.voipExtension})` : ''}`
      : n.voipExtension && n.connectedDeviceTitle && !n.connectedDeviceTitle.includes(n.voipExtension)
      ? ` (داخلی ${n.voipExtension})`
      : '';
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      nodeCode: n.nodeCode,
      patchPanel: n.patchPanel,
      portNumber: toPersianDigits(n.portNumber),
      rackLocation: n.rackLocation || 'رک سوئیچ‌ها',
      status: statusMap[n.status] || n.status,
      connectedDeviceTitle: n.connectedDeviceTitle ? `${n.connectedDeviceTitle}${voipTag}` : '—',
      hostName: n.hostName || '—',
      ipAddress: formatIpDisplay(n.ipAddress) || '—',
      ...(hasDualIp ? { secondaryIpAddress: n.secondaryIpAddress || '—' } : {}),
      locationOrUser: n.locationOrUser || '—',
    });
    styleDataRow(r, idx, hasDualIp ? [2, 3, 8, 9, 10] : [2, 3, 8, 9], [6]);
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// 5. TaminNet_Consumables_*.xlsx — گزارش انبار قطعات مصرفی سریال‌دار (Spec v1.1)
//    ردیف | شماره سریال | نوع کالا | نام کالا | برند / مدل | نوع اتصال | چاپگرهای سازگار | وضعیت فعلی | تحویل‌گیرنده فعلی | واحد | توضیحات
// ---------------------------------------------------------------------------
export async function generateConsumablesReportBuffer(
  branch: Branch,
  consumables: Consumable[],
  filterNote = ''
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const subtitle = [
    `تعداد: ${toPersianDigits(consumables.length)} قلم`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'انبار قطعات مصرفی',
    'گزارش انبار قطعات مصرفی سریال‌دار شعبه',
    branch,
    [
      { header: 'ردیف', key: 'rowNum', width: 7 },
      { header: 'شماره سریال', key: 'serialNumber', width: 18 },
      { header: 'نوع کالا', key: 'category', width: 13 },
      { header: 'نام کالا', key: 'name', width: 22 },
      { header: 'برند', key: 'brand', width: 14 },
      { header: 'مدل', key: 'model', width: 15 },
      { header: 'نوع اتصال', key: 'connectionType', width: 12 },
      { header: 'چاپگرهای سازگار', key: 'compatibleModel', width: 24 },
      { header: 'وضعیت فعلی', key: 'status', width: 15 },
      { header: 'تحویل‌گیرنده فعلی', key: 'currentEmployeeName', width: 20 },
      { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
      { header: 'تجهیز مرتبط', key: 'linkedAsset', width: 20 },
      { header: 'تاریخ آخرین تغییر', key: 'updatedAt', width: 14 },
      { header: 'توضیحات', key: 'notes', width: 22 },
    ],
    subtitle
  );

  consumables.forEach((c, idx) => {
    const linkedAsset = [c.currentAssetCode, c.currentAssetTitle].filter(Boolean).join(' - ') || '—';
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      serialNumber: c.serialNumber || '—',
      category: c.category || '—',
      name: c.name,
      brand: c.brand || '—',
      model: c.model || '—',
      connectionType: c.connectionType || '—',
      compatibleModel: c.compatibleModel || '—',
      status: c.status || 'موجود در انبار',
      currentEmployeeName: c.currentEmployeeName || 'انبار فناوری اطلاعات',
      currentLocationName: c.currentLocationName || '—',
      linkedAsset,
      updatedAt: formatJalali(c.updatedAt, true),
      notes: c.notes || '—',
    });
    styleDataRow(r, idx, [2, 5, 6, 8], [9]);
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// 6. TaminNet_ConsumableIssues_*.xlsx — گزارش سوابق و تایم‌لاین تحویل مصرفی (Spec v1.1)
//    ردیف | تاریخ تحویل | نوع عملیات | شماره سریال | نوع کالا | نام کالا | مبدأ / تحویل‌دهنده | تحویل‌گیرنده | واحد | کد اموال دستگاه | دستگاه مرتبط | توضیحات
// ---------------------------------------------------------------------------
export async function generateConsumableIssuesReportBuffer(
  branch: Branch,
  issues: ConsumableIssue[],
  filterEmployeeName?: string,
  filterNote?: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const cleanEmpFilter = filterEmployeeName ? filterEmployeeName.trim() : '';
  const filtered = cleanEmpFilter
    ? issues.filter(
        (i) => i.employeeName.trim() === cleanEmpFilter || (i.fromEmployeeName || '').trim() === cleanEmpFilter
      )
    : issues;

  const title = cleanEmpFilter
    ? `گزارش سوابق و تایم‌لاین قطعات مصرفی همکار: ${cleanEmpFilter}`
    : 'گزارش جامع سوابق و تایم‌لاین تحویل قطعات مصرفی شعبه';

  const summaryNote = [
    `تعداد رویداد: ${toPersianDigits(filtered.length)}`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'سوابق تحویل مصرفی',
    title,
    branch,
    [
      { header: 'ردیف', key: 'rowNum', width: 7 },
      { header: 'تاریخ تحویل', key: 'issuedAt', width: 13 },
      { header: 'نوع عملیات', key: 'actionType', width: 15 },
      { header: 'شماره سریال', key: 'serialNumber', width: 17 },
      { header: 'نوع کالا', key: 'category', width: 12 },
      { header: 'نام کالا', key: 'consumableName', width: 20 },
      { header: 'مبدأ / تحویل‌دهنده', key: 'fromEmployeeName', width: 20 },
      { header: 'تحویل‌گیرنده', key: 'employeeName', width: 20 },
      { header: 'واحد', key: 'locationName', width: 18 },
      { header: 'کد اموال دستگاه', key: 'assetCode', width: 15 },
      { header: 'دستگاه مرتبط', key: 'assetTitle', width: 22 },
      { header: 'توضیحات', key: 'notes', width: 22 },
    ],
    summaryNote
  );

  filtered.forEach((iss, idx) => {
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      issuedAt: formatJalali(iss.issuedAt, true),
      actionType: iss.actionType || 'تحویل به همکار',
      serialNumber: iss.serialNumber || '—',
      category: iss.category || '—',
      consumableName: iss.consumableName,
      fromEmployeeName: iss.fromEmployeeName || 'انبار فناوری اطلاعات',
      employeeName: iss.employeeName,
      locationName: iss.locationName || '—',
      assetCode: iss.assetCode || '—',
      assetTitle: iss.assetTitle || '—',
      notes: iss.notes || '—',
    });
    styleDataRow(r, idx, [4, 10], [3]);
  });

  // 3-Column Signature & Stamp Box across 12 columns (A..D | E..H | I..L)
  const sigHeaderRow = ws.lastRow ? ws.lastRow.number + 3 : 8;
  ws.getRow(sigHeaderRow).height = 28;
  ws.mergeCells(`A${sigHeaderRow}:D${sigHeaderRow}`);
  ws.mergeCells(`E${sigHeaderRow}:H${sigHeaderRow}`);
  ws.mergeCells(`I${sigHeaderRow}:L${sigHeaderRow}`);

  const sigTitles: Array<[string, string]> = [
    [`A${sigHeaderRow}`, cleanEmpFilter ? `تحویل‌گیرنده: ${cleanEmpFilter}` : 'تحویل‌گیرنده'],
    [`E${sigHeaderRow}`, `مسئول فناوری اطلاعات شعبه: ${branch.itOfficerName || '—'}`],
    [`I${sigHeaderRow}`, 'رئیس / معاون شعبه'],
  ];
  sigTitles.forEach(([addr, text]) => {
    const c = ws.getCell(addr);
    c.value = text;
    c.font = fontTitle(10, 'FF053D70');
    c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
    c.fill = SUBHEADER_FILL;
    c.border = BORDER_THIN;
  });

  const sigBoxStart = sigHeaderRow + 1;
  const sigBoxEnd = sigHeaderRow + 3;
  ws.mergeCells(`A${sigBoxStart}:D${sigBoxEnd}`);
  ws.mergeCells(`E${sigBoxStart}:H${sigBoxEnd}`);
  ws.mergeCells(`I${sigBoxStart}:L${sigBoxEnd}`);
  for (let r = sigBoxStart; r <= sigBoxEnd; r++) {
    ws.getRow(r).height = 24;
  }
  [`A${sigBoxStart}`, `E${sigBoxStart}`, `I${sigBoxStart}`].forEach((addr) => {
    const c = ws.getCell(addr);
    c.value = 'محل امضاء، تاریخ و مهر';
    c.font = fontBody(11, { colorArgb: 'FF64748B' });
    c.alignment = { horizontal: 'center', vertical: 'bottom', readingOrder: 'rtl' };
    c.border = BORDER_THIN;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// Combined Multi-Sheet Full Branch Workbook (all operational sheets formatted identically)
// ---------------------------------------------------------------------------
export async function generateBranchReportBuffer(
  branch: Branch,
  assets: Asset[],
  nodes: NetworkNode[],
  tickets: MaintenanceTicket[],
  consumables: Consumable[],
  consumableIssues: ConsumableIssue[] = [],
  meta?: { employeesCount?: number; locationsCount?: number }
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const hasDualAssetIp =
    Boolean((branch.secondarySubnetPrefix || '').trim()) ||
    assets.some((a) => supportsDualIp(a.category, a.computerType) && Boolean((a.secondaryIpAddress || '').trim()));

  const unlabeledCount = assets.filter((a) => isUnlabeledAsset(a)).length;
  const activeAssetsCount = assets.filter((a) => a.status === 'فعال - تحویل' || a.status === 'فعال').length;
  const storageAssetsCount = assets.filter((a) => a.status === 'موجود در انبار' || a.status === 'در انبار').length;
  const repairAssetsCount = assets.filter((a) => a.status === 'در انتظار تعمیر' || a.status === 'در حال تعمیر').length;
  const scrapAssetsCount = assets.filter((a) => a.status === 'اسقاطی' || a.status === 'اسقاط و راکد').length;

  const activePortsCount = nodes.filter((n) => n.status === 'active').length;
  const reservedPortsCount = nodes.filter((n) => n.status === 'reserved').length;
  const faultyPortsCount = nodes.filter((n) => n.status === 'faulty').length;
  const idlePortsCount = nodes.filter((n) => n.status === 'idle').length;

  const openTicketsCount = tickets.filter((t) => t.status !== 'تکمیل شده').length;
  const doneTicketsCount = tickets.filter((t) => t.status === 'تکمیل شده').length;

  const inStockConsCount = consumables.filter((c) => (c.status || 'موجود در انبار') === 'موجود در انبار').length;
  const issuedConsCount = consumables.filter((c) => c.status === 'تحویل به همکار').length;
  const faultyConsCount = consumables.filter((c) => c.status === 'خراب / اسقاط').length;

  // Sheet 0: Executive Summary (خلاصه مدیریتی) — Android Parity
  const wsSum = wb.addWorksheet('خلاصه مدیریتی', {
    views: [{ rightToLeft: true, showGridLines: true }],
    properties: { defaultRowHeight: 26 },
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      showGridLines: true,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: OFFICIAL_PRINT_MARGINS,
    },
    headerFooter: {
      oddFooter: OFFICIAL_FOOTER,
    },
  });
  wsSum.columns = [
    { key: 'c1', width: 26 },
    { key: 'c2', width: 16 },
    { key: 'c3', width: 26 },
    { key: 'c4', width: 16 },
    { key: 'c5', width: 24 },
    { key: 'c6', width: 16 },
  ];

  wsSum.mergeCells('A1:F1');
  wsSum.getCell('A1').value = branch.orgTitle || 'سازمان تأمین اجتماعی';
  wsSum.getCell('A1').font = fontTitle(16, 'FF053D70');
  wsSum.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  wsSum.getRow(1).height = 34;

  wsSum.mergeCells('A2:F2');
  wsSum.getCell('A2').value = `گزارش خلاصه مدیریتی فناوری اطلاعات | ${branch.branchName} | کد شعبه ${toPersianDigits(branch.branchCode || '—')}`;
  wsSum.getCell('A2').font = fontTitle(13, 'FF0F172A');
  wsSum.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  wsSum.getRow(2).height = 28;

  wsSum.mergeCells('A3:F3');
  const subnetDesc = branch.secondarySubnetPrefix
    ? `رنج شبکه: ${branch.subnetPrefix}x و ${branch.secondarySubnetPrefix}x`
    : `رنج شبکه: ${branch.subnetPrefix}x`;
  wsSum.getCell('A3').value = [
    branch.itOfficerName ? `مسئول فناوری اطلاعات: ${branch.itOfficerName}` : '',
    subnetDesc,
    `تاریخ گزارش: ${formatJalali(Date.now(), true)}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  wsSum.getCell('A3').font = fontBody(11.5, { bold: true, colorArgb: 'FF334155' });
  wsSum.getCell('A3').fill = SUBHEADER_FILL;
  wsSum.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
  wsSum.getCell('A3').border = BORDER_THIN;
  wsSum.getRow(3).height = 25;
  wsSum.getRow(4).height = 8;

  wsSum.mergeCells('A5:F5');
  wsSum.getCell('A5').value = 'شاخص‌های کلیدی وضعیت شعبه (KPI)';
  wsSum.getCell('A5').font = fontTitle(11, 'FFFFFFFF');
  wsSum.getCell('A5').fill = HEADER_FILL;
  wsSum.getCell('A5').alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
  wsSum.getRow(5).height = 28;

  const kpiRows: Array<[string, string, string, string, string, string]> = [
    [
      'تعداد کل تجهیزات',
      toPersianDigits(assets.length),
      'تجهیزات فعال - تحویل',
      toPersianDigits(activeAssetsCount),
      'موجود در انبار تجهیزات',
      toPersianDigits(storageAssetsCount),
    ],
    [
      'تجهیزات در انتظار / حال تعمیر',
      toPersianDigits(repairAssetsCount),
      'تجهیزات اسقاطی',
      toPersianDigits(scrapAssetsCount),
      'تجهیزات فاقد برچسب اموال',
      toPersianDigits(unlabeledCount),
    ],
    [
      'کل پورت‌های پچ‌پنل',
      toPersianDigits(nodes.length),
      'پورت‌های فعال / رزرو',
      `${toPersianDigits(activePortsCount)} / ${toPersianDigits(reservedPortsCount)}`,
      'پورت‌های آزاد / معیوب',
      `${toPersianDigits(idlePortsCount)} / ${toPersianDigits(faultyPortsCount)}`,
    ],
    [
      'کل تیکت‌های تعمیرات',
      toPersianDigits(tickets.length),
      'تیکت‌های باز (جاری)',
      toPersianDigits(openTicketsCount),
      'تیکت‌های تکمیل‌شده',
      toPersianDigits(doneTicketsCount),
    ],
    [
      'کل قطعات مصرفی سریال‌دار',
      toPersianDigits(consumables.length),
      'مصرفی موجود / تحویل‌شده',
      `${toPersianDigits(inStockConsCount)} / ${toPersianDigits(issuedConsCount)}`,
      'مصرفی خراب / اسقاط',
      toPersianDigits(faultyConsCount),
    ],
    [
      'تعداد پرسنل ثبت‌شده',
      toPersianDigits(meta?.employeesCount ?? 0),
      'تعداد واحدهای استقرار',
      toPersianDigits(meta?.locationsCount ?? 0),
      'کل رویدادهای تحویل مصرفی',
      toPersianDigits(consumableIssues.length),
    ],
  ];

  kpiRows.forEach((kr, idx) => {
    const rIdx = 6 + idx;
    const row = wsSum.getRow(rIdx);
    row.height = 26;
    kr.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.border = BORDER_THIN;
      const isLabel = cIdx % 2 === 0;
      cell.font = fontBody(12, { bold: true, colorArgb: isLabel ? 'FF334155' : 'FF053D70' });
      cell.fill = isLabel ? SUBHEADER_FILL : idx % 2 === 1 ? ZEBRA_FILL : { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: isLabel ? 'right' : 'center', vertical: 'middle', readingOrder: 'rtl' };
    });
  });

  // Category Breakdown Table
  const catSectionRow = 14;
  wsSum.mergeCells(`A${catSectionRow}:F${catSectionRow}`);
  wsSum.getCell(`A${catSectionRow}`).value = 'تفکیک تجهیزات شعبه بر اساس دسته‌بندی';
  wsSum.getCell(`A${catSectionRow}`).font = fontTitle(11, 'FFFFFFFF');
  wsSum.getCell(`A${catSectionRow}`).fill = HEADER_FILL;
  wsSum.getCell(`A${catSectionRow}`).alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
  wsSum.getRow(catSectionRow).height = 28;

  const catHeaderRow = wsSum.getRow(catSectionRow + 1);
  catHeaderRow.height = 28;
  ['ردیف', 'دسته‌بندی تجهیز', 'تعداد کل', 'فعال - تحویل', 'موجود در انبار', 'تعمیر / اسقاط'].forEach((h, i) => {
    const cell = catHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = fontTitle(10, 'FF053D70');
    cell.fill = SUBHEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
    cell.border = BORDER_THIN;
  });

  const catGroups = new Map<string, { total: number; active: number; storage: number; other: number }>();
  for (const a of assets) {
    const cat = a.category || 'سایر';
    const cur = catGroups.get(cat) || { total: 0, active: 0, storage: 0, other: 0 };
    cur.total++;
    if (a.status === 'فعال - تحویل' || a.status === 'فعال') cur.active++;
    else if (a.status === 'موجود در انبار' || a.status === 'در انبار') cur.storage++;
    else cur.other++;
    catGroups.set(cat, cur);
  }
  const sortedCats = Array.from(catGroups.entries()).sort((a, b) => b[1].total - a[1].total);
  sortedCats.forEach(([catName, stats], idx) => {
    const r = wsSum.getRow(catSectionRow + 2 + idx);
    r.height = 25;
    const vals = [
      toPersianDigits(idx + 1),
      catName,
      toPersianDigits(stats.total),
      toPersianDigits(stats.active),
      toPersianDigits(stats.storage),
      toPersianDigits(stats.other),
    ];
    vals.forEach((v, i) => {
      const cell = r.getCell(i + 1);
      cell.value = v;
      cell.border = BORDER_THIN;
      cell.font = fontBody(12, { bold: i === 1 || i === 2 });
      cell.alignment = { horizontal: i === 1 ? 'right' : 'center', vertical: 'middle', readingOrder: 'rtl' };
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
    });
  });

  const branchAssetsSummary =
    unlabeledCount > 0
      ? `تعداد کل: ${toPersianDigits(assets.length)} قلم | فاقد برچسب: ${toPersianDigits(unlabeledCount)}`
      : `تعداد کل: ${toPersianDigits(assets.length)} قلم`;

  const assetColumns = hasDualAssetIp
    ? [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد اموال / شناسه', key: 'assetCode', width: 16 },
        { header: 'وضعیت برچسب', key: 'tagStatus', width: 14 },
        { header: 'دسته', key: 'category', width: 15 },
        { header: 'زیرگروه', key: 'subCategory', width: 13 },
        { header: 'برند / برند کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'آدرس IP اول', key: 'ipAddress', width: 17 },
        { header: 'آدرس IP دوم', key: 'secondaryIpAddress', width: 15 },
        { header: 'داخلی VoIP', key: 'voipExtension', width: 11 },
        { header: 'وضعیت فعلی', key: 'status', width: 15 },
        { header: 'تاریخ تحویل', key: 'assignedDate', width: 13 },
        { header: 'توضیحات', key: 'notes', width: 22 },
      ]
    : [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد اموال / شناسه', key: 'assetCode', width: 16 },
        { header: 'وضعیت برچسب', key: 'tagStatus', width: 14 },
        { header: 'دسته', key: 'category', width: 15 },
        { header: 'زیرگروه', key: 'subCategory', width: 13 },
        { header: 'برند / برند کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'آدرس IP', key: 'ipAddress', width: 17 },
        { header: 'داخلی VoIP', key: 'voipExtension', width: 11 },
        { header: 'وضعیت فعلی', key: 'status', width: 15 },
        { header: 'تاریخ تحویل', key: 'assignedDate', width: 13 },
        { header: 'توضیحات', key: 'notes', width: 22 },
      ];

  const { ws: wsAssets } = initOfficialLandscapeSheet(
    wb,
    isHqBranch(branch) ? 'تجهیزات اداره کل' : 'تجهیزات شعبه',
    isHqBranch(branch) ? 'گزارش جامع تجهیزات و اموال فناوری اطلاعات' : 'گزارش جامع تجهیزات و اموال فناوری اطلاعات شعبه',
    branch,
    assetColumns,
    branchAssetsSummary
  );
  assets.forEach((a, idx) => {
    const isCase = a.category === 'کامپیوتر' && a.computerType === 'کیس';
    const unlabeled = isUnlabeledAsset(a);
    const secIpDisplay = supportsDualIp(a.category, a.computerType) ? a.secondaryIpAddress || '—' : '—';
    const r = wsAssets.addRow({
      rowNum: toPersianDigits(idx + 1),
      assetCode: a.assetCode,
      tagStatus: unlabeled ? 'فاقد برچسب' : 'دارای برچسب',
      category: a.category || '—',
      subCategory: a.computerType || '—',
      brandOrCase: (isCase ? a.caseName : a.brand) || '—',
      modelOrBoard: (isCase ? a.motherboard : a.model) || '—',
      serialNumber: a.serialNumber || '—',
      specs: buildExcelAssetSpecs(a, !isCase) || '—',
      currentLocationName: a.currentLocationName || '—',
      currentEmployeeName: a.currentEmployeeName || '—',
      networkNode: a.networkNode || '—',
      hostName: a.hostName || '—',
      ipAddress: formatIpDisplay(a.ipAddress) || '—',
      ...(hasDualAssetIp ? { secondaryIpAddress: secIpDisplay } : {}),
      voipExtension: a.voipExtension || '—',
      status: a.status,
      assignedDate: formatJalali(a.assignedDate, true),
      notes: a.notes || '—',
    });
    styleDataRow(
      r,
      idx,
      hasDualAssetIp ? [2, 8, 12, 13, 14, 15, 16] : [2, 8, 12, 13, 14, 15],
      hasDualAssetIp ? [3, 17] : [3, 16]
    );
  });

  const hasDualNodeIp =
    Boolean((branch.secondarySubnetPrefix || '').trim()) ||
    nodes.some((n) => Boolean((n.secondaryIpAddress || '').trim()));

  const netColumns = hasDualNodeIp
    ? [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد نود', key: 'nodeCode', width: 12 },
        { header: 'پچ‌پنل', key: 'patchPanel', width: 10 },
        { header: 'شماره پورت', key: 'portNumber', width: 12 },
        { header: 'رک محل استقرار', key: 'rackLocation', width: 20 },
        { header: 'وضعیت', key: 'status', width: 13 },
        { header: 'تجهیز متصل', key: 'connectedDeviceTitle', width: 26 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'آدرس IP اول', key: 'ipAddress', width: 18 },
        { header: 'آدرس IP دوم', key: 'secondaryIpAddress', width: 16 },
        { header: 'واحد / کاربر', key: 'locationOrUser', width: 24 },
      ]
    : [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد نود', key: 'nodeCode', width: 12 },
        { header: 'پچ‌پنل', key: 'patchPanel', width: 10 },
        { header: 'شماره پورت', key: 'portNumber', width: 12 },
        { header: 'رک محل استقرار', key: 'rackLocation', width: 22 },
        { header: 'وضعیت', key: 'status', width: 14 },
        { header: 'تجهیز متصل', key: 'connectedDeviceTitle', width: 28 },
        { header: 'نام سیستم (Hostname)', key: 'hostName', width: 16 },
        { header: 'نشانی IP', key: 'ipAddress', width: 18 },
        { header: 'واحد / کاربر', key: 'locationOrUser', width: 26 },
      ];

  const { ws: wsNet } = initOfficialLandscapeSheet(wb, 'پچ‌پنل و شبکه', 'گزارش پچ‌پنل‌ها و نودهای شبکه شعبه', branch, netColumns);
  const statusMap: Record<string, string> = { active: 'فعال', reserved: 'رزرو', idle: 'آزاد', faulty: 'معیوب' };
  nodes.forEach((n, idx) => {
    const hasPassThroughVoip = Boolean(n.voipAssetId && n.voipAssetId !== n.connectedAssetId);
    const voipTag = hasPassThroughVoip
      ? ` + تلفن VoIP${n.voipExtension ? ` (داخلی ${n.voipExtension})` : ''}`
      : n.voipExtension && n.connectedDeviceTitle && !n.connectedDeviceTitle.includes(n.voipExtension)
      ? ` (داخلی ${n.voipExtension})`
      : '';
    const r = wsNet.addRow({
      rowNum: toPersianDigits(idx + 1),
      nodeCode: n.nodeCode,
      patchPanel: n.patchPanel,
      portNumber: toPersianDigits(n.portNumber),
      rackLocation: n.rackLocation || 'رک سوئیچ‌ها',
      status: statusMap[n.status] || n.status,
      connectedDeviceTitle: n.connectedDeviceTitle ? `${n.connectedDeviceTitle}${voipTag}` : '—',
      hostName: n.hostName || '—',
      ipAddress: formatIpDisplay(n.ipAddress) || '—',
      ...(hasDualNodeIp ? { secondaryIpAddress: n.secondaryIpAddress || '—' } : {}),
      locationOrUser: n.locationOrUser || '—',
    });
    styleDataRow(r, idx, hasDualNodeIp ? [2, 3, 8, 9, 10] : [2, 3, 8, 9], [6]);
  });

  const { ws: wsTickets } = initOfficialLandscapeSheet(wb, 'تعمیرات و سرویس', 'گزارش تیکت‌ها و سوابق تعمیرات', branch, [
    { header: 'ردیف', key: 'rowNum', width: 7 },
    { header: 'شماره تیکت', key: 'ticketNumber', width: 17 },
    { header: 'کد اموال', key: 'assetCode', width: 15 },
    { header: 'عنوان تجهیز', key: 'assetTitle', width: 24 },
    { header: 'کاربر و واحد', key: 'holderInfo', width: 22 },
    { header: 'شرح ایراد', key: 'issueDescription', width: 30 },
    { header: 'نوع تعمیر', key: 'repairType', width: 16 },
    { header: 'محل تعمیر', key: 'repairLocation', width: 15 },
    { header: 'مرکز تعمیر', key: 'vendorOrServiceCenter', width: 20 },
    { header: 'اولویت', key: 'priority', width: 11 },
    { header: 'وضعیت', key: 'status', width: 15 },
    { header: 'تاریخ ارسال', key: 'sentDate', width: 13 },
    { header: 'تاریخ بازگشت', key: 'returnDate', width: 13 },
    { header: 'هزینه (تومان)', key: 'costAmount', width: 15 },
    { header: 'اقدامات انجام‌شده', key: 'solutionNotes', width: 28 },
  ]);
  tickets.forEach((t, idx) => {
    const holderInfo = [t.employeeName, t.locationName].filter(Boolean).join(' - ') || '—';
    const r = wsTickets.addRow({
      rowNum: toPersianDigits(idx + 1),
      ticketNumber: t.ticketNumber,
      assetCode: t.assetCode || '—',
      assetTitle: t.assetTitle || '—',
      holderInfo,
      issueDescription: t.issueDescription,
      repairType: t.repairType || '—',
      repairLocation: t.repairLocation || '—',
      vendorOrServiceCenter: t.vendorOrServiceCenter || '—',
      priority: t.priority,
      status: t.status,
      sentDate: formatJalali(t.sentDate, true),
      returnDate: formatJalali(t.returnDate, true),
      costAmount: t.costAmount ? toPersianDigits(Math.round(t.costAmount).toLocaleString('en-US')) : '۰',
      solutionNotes: t.solutionNotes || '—',
    });
    styleDataRow(r, idx, [2, 3], [10, 11]);
  });

  const { ws: wsCons } = initOfficialLandscapeSheet(wb, 'انبار قطعات مصرفی', 'گزارش انبار قطعات مصرفی سریال‌دار شعبه', branch, [
    { header: 'ردیف', key: 'rowNum', width: 7 },
    { header: 'شماره سریال', key: 'serialNumber', width: 18 },
    { header: 'نوع کالا', key: 'category', width: 13 },
    { header: 'نام کالا', key: 'name', width: 22 },
    { header: 'برند', key: 'brand', width: 14 },
    { header: 'مدل', key: 'model', width: 15 },
    { header: 'نوع اتصال', key: 'connectionType', width: 12 },
    { header: 'چاپگرهای سازگار', key: 'compatibleModel', width: 24 },
    { header: 'وضعیت فعلی', key: 'status', width: 15 },
    { header: 'تحویل‌گیرنده فعلی', key: 'currentEmployeeName', width: 20 },
    { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
    { header: 'تجهیز مرتبط', key: 'linkedAsset', width: 20 },
    { header: 'تاریخ آخرین تغییر', key: 'updatedAt', width: 14 },
    { header: 'توضیحات', key: 'notes', width: 22 },
  ]);
  consumables.forEach((c, idx) => {
    const linkedAsset = [c.currentAssetCode, c.currentAssetTitle].filter(Boolean).join(' - ') || '—';
    const r = wsCons.addRow({
      rowNum: toPersianDigits(idx + 1),
      serialNumber: c.serialNumber || '—',
      category: c.category || '—',
      name: c.name,
      brand: c.brand || '—',
      model: c.model || '—',
      connectionType: c.connectionType || '—',
      compatibleModel: c.compatibleModel || '—',
      status: c.status || 'موجود در انبار',
      currentEmployeeName: c.currentEmployeeName || 'انبار فناوری اطلاعات',
      currentLocationName: c.currentLocationName || '—',
      linkedAsset,
      updatedAt: formatJalali(c.updatedAt, true),
      notes: c.notes || '—',
    });
    styleDataRow(r, idx, [2, 5, 6, 8], [9]);
  });

  const { ws: wsIssues } = initOfficialLandscapeSheet(
    wb,
    'سوابق تحویل مصرفی',
    'گزارش جامع سوابق و تایم‌لاین تحویل قطعات مصرفی شعبه',
    branch,
    [
      { header: 'ردیف', key: 'rowNum', width: 7 },
      { header: 'تاریخ تحویل', key: 'issuedAt', width: 13 },
      { header: 'نوع عملیات', key: 'actionType', width: 15 },
      { header: 'شماره سریال', key: 'serialNumber', width: 17 },
      { header: 'نوع کالا', key: 'category', width: 12 },
      { header: 'نام کالا', key: 'consumableName', width: 20 },
      { header: 'مبدأ / تحویل‌دهنده', key: 'fromEmployeeName', width: 20 },
      { header: 'تحویل‌گیرنده', key: 'employeeName', width: 20 },
      { header: 'واحد', key: 'locationName', width: 18 },
      { header: 'کد اموال دستگاه', key: 'assetCode', width: 15 },
      { header: 'دستگاه مرتبط', key: 'assetTitle', width: 22 },
      { header: 'توضیحات', key: 'notes', width: 22 },
    ]
  );
  consumableIssues.forEach((iss, idx) => {
    const r = wsIssues.addRow({
      rowNum: toPersianDigits(idx + 1),
      issuedAt: formatJalali(iss.issuedAt, true),
      actionType: iss.actionType || 'تحویل به همکار',
      serialNumber: iss.serialNumber || '—',
      category: iss.category || '—',
      consumableName: iss.consumableName,
      fromEmployeeName: iss.fromEmployeeName || 'انبار فناوری اطلاعات',
      employeeName: iss.employeeName,
      locationName: iss.locationName || '—',
      assetCode: iss.assetCode || '—',
      assetTitle: iss.assetTitle || '—',
      notes: iss.notes || '—',
    });
    styleDataRow(r, idx, [4, 10], [3]);
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

/**
 * Sample RTL Excel template for batch importing branch employees.
 * - Separate First Name (نام) & Last Name (نام خانوادگی) columns (merged into fullName on import)
 * - Dynamic Excel Data Validation dropdowns for branch units (واحد سازمانی) and job roles (سمت سازمانی)
 */
export interface EmployeeTemplateOptions {
  locations?: string[];
  jobRoles?: string[];
}

export async function generateEmployeeTemplateBuffer(
  options?: EmployeeTemplateOptions
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const uniqueLocations = Array.from(
    new Set((options?.locations || []).map((v) => String(v || '').trim()).filter(Boolean))
  );
  const uniqueRoles = Array.from(
    new Set((options?.jobRoles || []).map((v) => String(v || '').trim()).filter(Boolean))
  );

  const ws = wb.addWorksheet('لیست پرسنل', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1, showGridLines: true }],
    properties: { defaultRowHeight: 26 },
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      showGridLines: true,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: OFFICIAL_PRINT_MARGINS,
      printTitlesRow: '1:1',
    },
    headerFooter: {
      oddFooter: OFFICIAL_FOOTER,
    },
  });

  ws.columns = [
    { header: 'نام', key: 'firstName', width: 18 },
    { header: 'نام خانوادگی', key: 'lastName', width: 22 },
    { header: 'شماره پرسنلی', key: 'personnelNumber', width: 16, style: { numFmt: '@' } },
    { header: 'کد ملی', key: 'nationalCode', width: 16, style: { numFmt: '@' } },
    { header: 'شماره موبایل', key: 'phoneNumber', width: 16, style: { numFmt: '@' } },
    { header: 'واحد سازمانی', key: 'defaultLocation', width: 26 },
    { header: 'سمت سازمانی', key: 'roleTitle', width: 28 },
    { header: 'داخلی تلفن', key: 'extensionNumber', width: 14, style: { numFmt: '@' } },
  ];

  const header = ws.getRow(1);
  header.height = 31;
  header.eachCell((cell) => {
    cell.font = fontTitle(10.5, 'FFFFFFFF');
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    cell.border = BORDER_HEADER;
  });

  const sampleLocation = uniqueLocations.includes('فناوری اطلاعات')
    ? 'فناوری اطلاعات'
    : uniqueLocations.includes('واحد فناوری اطلاعات')
    ? 'واحد فناوری اطلاعات'
    : uniqueLocations[0] || 'فناوری اطلاعات';
  const sampleRole = uniqueRoles.includes('مسئول واحد فناوری اطلاعات')
    ? 'مسئول واحد فناوری اطلاعات'
    : uniqueRoles[0] || 'مسئول واحد فناوری اطلاعات';

  // 1 sample guidance row
  const sampleRow = ws.addRow({
    firstName: 'علی',
    lastName: 'رضایی',
    personnelNumber: '365123',
    nationalCode: '4431234567',
    phoneNumber: '09131234567',
    defaultLocation: sampleLocation,
    roleTitle: sampleRole,
    extensionNumber: '101',
  });
  sampleRow.height = 25;
  sampleRow.eachCell((cell, colNumber) => {
    const isCode = colNumber === 3 || colNumber === 4 || colNumber === 5 || colNumber === 8;
    cell.font = isCode
      ? fontCode(9.5, { bold: false, italic: true, colorArgb: 'FF475569' })
      : fontBody(12, { italic: true, colorArgb: 'FF475569' });
    cell.fill = ZEBRA_FILL;
    cell.alignment = {
      horizontal: isCode ? 'center' : 'right',
      vertical: 'middle',
      wrapText: true,
      readingOrder: isCode ? 'ltr' : 'rtl',
    };
    cell.border = BORDER_THIN;
  });

  // Hidden helper worksheet storing live branch units & job roles for Excel list validation
  if (uniqueLocations.length > 0 || uniqueRoles.length > 0) {
    const listsWs = wb.addWorksheet('Lists', {
      state: 'hidden',
      views: [{ rightToLeft: true }],
    });
    listsWs.getCell('A1').value = 'واحد سازمانی';
    listsWs.getCell('B1').value = 'سمت سازمانی';
    uniqueLocations.forEach((loc, i) => {
      listsWs.getCell(`A${i + 2}`).value = loc;
    });
    uniqueRoles.forEach((role, i) => {
      listsWs.getCell(`B${i + 2}`).value = role;
    });

    const maxValidationRow = 500;
    const locFormula = uniqueLocations.length > 0 ? `Lists!$A$2:$A$${uniqueLocations.length + 1}` : null;
    const roleFormula = uniqueRoles.length > 0 ? `Lists!$B$2:$B$${uniqueRoles.length + 1}` : null;

    for (let r = 2; r <= maxValidationRow; r++) {
      if (locFormula) {
        ws.getCell(`F${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [locFormula],
          showInputMessage: true,
          promptTitle: 'واحد سازمانی',
          prompt: 'واحد را از فهرست انتخاب کنید یا نام واحد را تایپ نمایید.',
          showErrorMessage: false,
        };
      }
      if (roleFormula) {
        ws.getCell(`G${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [roleFormula],
          showInputMessage: true,
          promptTitle: 'سمت سازمانی',
          prompt: 'سمت را از فهرست انتخاب کنید یا عنوان سمت را تایپ نمایید.',
          showErrorMessage: false,
        };
      }
    }
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

export interface ParsedEmployeeRow {
  fullName: string;
  personnelNumber: string;
  nationalCode: string;
  defaultLocation: string;
  roleTitle: string;
  phoneNumber: string;
  extensionNumber: string;
}

function normalizeEmployeeHeader(raw: string): string {
  return raw
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function assignEmployeeHeaderColumn(
  colMap: Record<string, number>,
  rawHeader: string,
  colIndex: number
): void {
  const text = normalizeEmployeeHeader(rawHeader);
  if (!text) return;
  if (text.includes('پرسنلی') || text.includes('personnel')) {
    colMap.personnelNumber = colIndex;
  } else if (text.includes('ملی') || text.includes('national')) {
    colMap.nationalCode = colIndex;
  } else if (text.includes('داخلی') || text.includes('ext')) {
    colMap.extensionNumber = colIndex;
  } else if (text.includes('واحد') || text.includes('اتاق') || text.includes('location')) {
    colMap.defaultLocation = colIndex;
  } else if (text.includes('سمت') || text.includes('role')) {
    colMap.roleTitle = colIndex;
  } else if (
    text.includes('موبایل') ||
    text.includes('تماس') ||
    text.includes('تلفن') ||
    text.includes('phone')
  ) {
    colMap.phoneNumber = colIndex;
  } else if (
    (text.includes('نام') &&
      (text.includes('خانوادگی') || text.includes('فامیل')) &&
      (text.includes(' و ') || text.includes('کامل'))) ||
    text.includes('fullname') ||
    text.includes('full name')
  ) {
    colMap.fullName = colIndex;
  } else if (
    text.includes('خانوادگی') ||
    text.includes('فامیل') ||
    text.includes('lastname') ||
    text.includes('last name') ||
    text.includes('surname')
  ) {
    colMap.lastName = colIndex;
  } else if (
    text === 'نام' ||
    text.includes('نام کوچک') ||
    text.includes('firstname') ||
    text.includes('first name') ||
    text.includes('نام') ||
    text.includes('name')
  ) {
    if (colMap.firstName === undefined) {
      colMap.firstName = colIndex;
    }
  }
}

function extractExcelCellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if ('result' in val) {
      const res = (val as { result?: unknown }).result;
      return res === null || res === undefined ? '' : String(res).trim();
    }
    if ('text' in val) return String((val as { text?: unknown }).text ?? '').trim();
    if ('richText' in val && Array.isArray((val as { richText?: Array<{ text?: string }> }).richText)) {
      return (val as { richText: Array<{ text?: string }> }).richText
        .map((part) => part.text ?? '')
        .join('')
        .trim();
    }
  }
  return String(val).trim();
}

export async function parseEmployeesFromExcel(buffer: Buffer): Promise<ParsedEmployeeRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const headerRow = ws.getRow(1);
  const colMap: Record<string, number> = {};
  headerRow.eachCell((cell, colNumber) => {
    assignEmployeeHeaderColumn(colMap, extractExcelCellText(cell.value), colNumber);
  });

  const hasSplitName = colMap.lastName !== undefined;
  const idxFirstName = colMap.firstName ?? (hasSplitName ? 1 : undefined);
  const idxLastName = colMap.lastName;
  const idxFullName = colMap.fullName ?? (!hasSplitName ? colMap.firstName ?? 1 : undefined);

  const shift = hasSplitName ? 1 : 0;
  const idxPers = colMap.personnelNumber || 2 + shift;
  const idxNat = colMap.nationalCode || 3 + shift;
  const idxPhone = colMap.phoneNumber || 4 + shift;
  const idxLoc = colMap.defaultLocation || 5 + shift;
  const idxRole = colMap.roleTitle || 6 + shift;
  const idxExt = colMap.extensionNumber || 7 + shift;

  const cellText = (row: ExcelJS.Row, col: number): string => extractExcelCellText(row.getCell(col).value);

  const results: ParsedEmployeeRow[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    let fullName = '';
    if (hasSplitName) {
      const first = idxFirstName ? cellText(row, idxFirstName) : '';
      const last = idxLastName ? cellText(row, idxLastName) : '';
      fullName = [first, last].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      if (!fullName && idxFullName) {
        fullName = cellText(row, idxFullName).replace(/\s+/g, ' ').trim();
      }
    } else if (idxFullName) {
      fullName = cellText(row, idxFullName).replace(/\s+/g, ' ').trim();
    }
    if (!fullName) return;
    results.push({
      fullName,
      personnelNumber: toEnglishDigits(cellText(row, idxPers)),
      nationalCode: toEnglishDigits(cellText(row, idxNat)),
      defaultLocation: cellText(row, idxLoc),
      roleTitle: cellText(row, idxRole),
      phoneNumber: toEnglishDigits(cellText(row, idxPhone)),
      extensionNumber: toEnglishDigits(cellText(row, idxExt)),
    });
  });

  return results;
}

/**
 * Sample UTF-8 BOM CSV template for importing branch employees (with separate First & Last name columns).
 */
export function generateEmployeeCsvTemplateBuffer(): Buffer {
  const header = 'نام,نام خانوادگی,شماره پرسنلی,کد ملی,شماره موبایل,واحد سازمانی,سمت سازمانی,داخلی تلفن\r\n';
  const sample = 'علی,رضایی,365123,4431234567,09131234567,فناوری اطلاعات,مسئول واحد فناوری اطلاعات,101\r\n';
  return Buffer.from('\uFEFF' + header + sample, 'utf8');
}

// ---------------------------------------------------------------------------
// 7. TaminNet_Employees_*.xlsx — گزارش پرسنل شعبه (پشتیبانی از خروجی فیلترشده)
// ---------------------------------------------------------------------------
export async function generateEmployeesReportBuffer(
  branch: Branch,
  employees: Employee[],
  assetCountByEmployeeId: Map<number, number>,
  filterNote = ''
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const subtitle = [
    `تعداد: ${toPersianDigits(employees.length)} همکار`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'لیست پرسنل',
    'گزارش فهرست پرسنل شعبه',
    branch,
    [
      { header: 'ردیف', key: 'rowNum', width: 7 },
      { header: 'نام و نام خانوادگی', key: 'fullName', width: 24 },
      { header: 'کد پرسنلی', key: 'personnelNumber', width: 15 },
      { header: 'کد ملی', key: 'nationalCode', width: 16 },
      { header: 'واحد سازمانی', key: 'defaultLocation', width: 22 },
      { header: 'سمت سازمانی', key: 'roleTitle', width: 24 },
      { header: 'شماره موبایل', key: 'phoneNumber', width: 16 },
      { header: 'داخلی تلفن', key: 'extensionNumber', width: 13 },
      { header: 'تعداد اموال تحویلی', key: 'assetCount', width: 16 },
    ],
    subtitle
  );

  employees.forEach((emp, idx) => {
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      fullName: emp.fullName,
      personnelNumber: emp.personnelNumber || '—',
      nationalCode: emp.nationalCode || '—',
      defaultLocation: emp.defaultLocation || '—',
      roleTitle: emp.roleTitle || '—',
      phoneNumber: emp.phoneNumber || '—',
      extensionNumber: emp.extensionNumber || '—',
      assetCount: toPersianDigits(assetCountByEmployeeId.get(emp.id) || 0),
    });
    styleDataRow(r, idx, [3, 4, 7, 8, 9], []);
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

// ---------------------------------------------------------------------------
// 8. TaminNet_MaintenanceLogs_*.xlsx — گزارش سوابق سرویس و نگهداری
// ---------------------------------------------------------------------------
export async function generateMaintenanceLogsReportBuffer(
  branch: Branch,
  logs: MaintenanceLog[],
  assetMetaByKey: Map<string, { title: string; holder: string }>,
  filterNote = ''
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const subtitle = [
    `تعداد: ${toPersianDigits(logs.length)} گزارش`,
    filterNote ? `فیلتر: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'سوابق سرویس و نگهداری',
    'گزارش تاریخچه سرویس و تعمیرات تجهیزات',
    branch,
    [
      { header: 'ردیف', key: 'rowNum', width: 7 },
      { header: 'تاریخ و ساعت', key: 'loggedAt', width: 18 },
      { header: 'عنوان اقدام', key: 'actionTitle', width: 22 },
      { header: 'شماره تیکت', key: 'ticketNumber', width: 16 },
      { header: 'کد اموال', key: 'assetCode', width: 15 },
      { header: 'عنوان تجهیز', key: 'assetTitle', width: 26 },
      { header: 'تحویل‌گیرنده و واحد', key: 'holder', width: 22 },
      { header: 'کارشناس / تعمیرکار', key: 'technicianName', width: 18 },
      { header: 'قطعات مصرف‌شده', key: 'partsUsed', width: 20 },
      { header: 'هزینه (تومان)', key: 'costAmount', width: 14 },
      { header: 'شرح جزئیات', key: 'notes', width: 32 },
    ],
    subtitle
  );

  logs.forEach((l, idx) => {
    const meta =
      (l.assetId ? assetMetaByKey.get(`id:${l.assetId}`) : undefined) ||
      (l.assetCode ? assetMetaByKey.get(`code:${l.assetCode.toLowerCase()}`) : undefined);
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      loggedAt: formatJalaliDateTime(l.loggedAt),
      actionTitle: l.actionTitle,
      ticketNumber: l.ticketNumber || '—',
      assetCode: l.assetCode || '—',
      assetTitle: meta?.title || '—',
      holder: meta?.holder || '—',
      technicianName: l.technicianName || '—',
      partsUsed: l.partsUsed || '—',
      costAmount: l.costAmount ? toPersianDigits(Math.round(l.costAmount).toLocaleString('en-US')) : '۰',
      notes: l.notes || '—',
    });
    styleDataRow(r, idx, [2, 4, 5, 10], []);
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseEmployeesFromCsv(buffer: Buffer): ParsedEmployeeRow[] {
  const raw = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const firstLine = lines[0];
  const delimiter = (firstLine.match(/;/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0) ? ';' : ',';
  const headers = splitCsvLine(firstLine, delimiter);

  const colMap: Record<string, number> = {};
  headers.forEach((text, idx) => {
    assignEmployeeHeaderColumn(colMap, text, idx);
  });

  const hasSplitName = colMap.lastName !== undefined;
  const idxFirstName = colMap.firstName ?? (hasSplitName ? 0 : undefined);
  const idxLastName = colMap.lastName;
  const idxFullName = colMap.fullName ?? (!hasSplitName ? colMap.firstName ?? 0 : undefined);

  const shift = hasSplitName ? 1 : 0;
  const idxPers = colMap.personnelNumber ?? 1 + shift;
  const idxNat = colMap.nationalCode ?? 2 + shift;
  const idxPhone = colMap.phoneNumber ?? 3 + shift;
  const idxLoc = colMap.defaultLocation ?? 4 + shift;
  const idxRole = colMap.roleTitle ?? 5 + shift;
  const idxExt = colMap.extensionNumber ?? 6 + shift;

  const results: ParsedEmployeeRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    let fullName = '';
    if (hasSplitName) {
      const first = idxFirstName !== undefined ? (cols[idxFirstName] || '').trim() : '';
      const last = idxLastName !== undefined ? (cols[idxLastName] || '').trim() : '';
      fullName = [first, last].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      if (!fullName && idxFullName !== undefined) {
        fullName = (cols[idxFullName] || '').replace(/\s+/g, ' ').trim();
      }
    } else if (idxFullName !== undefined) {
      fullName = (cols[idxFullName] || '').replace(/\s+/g, ' ').trim();
    }
    if (!fullName) continue;
    results.push({
      fullName,
      personnelNumber: toEnglishDigits((cols[idxPers] || '').trim()),
      nationalCode: toEnglishDigits((cols[idxNat] || '').trim()),
      defaultLocation: (cols[idxLoc] || '').trim(),
      roleTitle: (cols[idxRole] || '').trim(),
      phoneNumber: toEnglishDigits((cols[idxPhone] || '').trim()),
      extensionNumber: toEnglishDigits((cols[idxExt] || '').trim()),
    });
  }
  return results;
}
