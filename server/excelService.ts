import ExcelJS from 'exceljs';
import type {
  Asset,
  Branch,
  Consumable,
  ConsumableIssue,
  Employee,
  MaintenanceTicket,
  NetworkNode,
} from '../src/types/taminnet';
import { formatJalali, toEnglishDigits, toPersianDigits } from '../src/utils/jalali';
import {
  buildAssetDisplayTitle,
  buildAssetSpecSummary,
  formatDualIpPair,
  isUnlabeledAsset,
  supportsDualIp,
} from '../src/utils/format';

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
    views: [{ rightToLeft: true, state: 'frozen', ySplit: headerRowIndex }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.55, header: 0.2, footer: 0.25 },
      printTitlesRow: `1:${headerRowIndex}`,
    },
    headerFooter: {
      oddFooter: '&Cصفحه &P از &N',
    },
  });

  ws.columns = columns.map((c) => ({ key: c.key, width: c.width }));

  // Row 1: Organization Title
  ws.mergeCells(`A1:${lastCol}1`);
  const c1 = ws.getCell('A1');
  c1.value = branch.orgTitle || 'سازمان تأمین اجتماعی';
  c1.font = { name: 'B Nazanin', size: 16, bold: true, color: { argb: 'FF053D70' } };
  c1.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  // Row 2: Report Title + Branch
  ws.mergeCells(`A2:${lastCol}2`);
  const c2 = ws.getCell('A2');
  c2.value = `${reportTitle} | ${branch.branchName} | کد شعبه ${toPersianDigits(branch.branchCode || '—')}`;
  c2.font = { name: 'B Nazanin', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  c2.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 24;

  // Row 3: Branch Metadata (IT Officer / Jalali Date / Optional Summary)
  ws.mergeCells(`A3:${lastCol}3`);
  const c3 = ws.getCell('A3');
  c3.value = [
    branch.itOfficerName ? `مسئول فناوری اطلاعات: ${branch.itOfficerName}` : '',
    `تاریخ گزارش: ${formatJalali(Date.now(), true)}`,
    extraSubtitle,
  ]
    .filter(Boolean)
    .join('  |  ');
  c3.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FF334155' } };
  c3.fill = SUBHEADER_FILL;
  c3.alignment = { horizontal: 'center', vertical: 'middle' };
  c3.border = BORDER_THIN;
  ws.getRow(3).height = 22;

  ws.getRow(4).height = 8;

  // Row 5: Table Headers
  const hRow = ws.getRow(headerRowIndex);
  hRow.height = 28;
  columns.forEach((col, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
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
  row.height = 24;
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.border = BORDER_THIN;
    const isCode = codeColIndexes.includes(colNumber);
    const isStatus = statusColIndexes.includes(colNumber);

    if (isCode) {
      cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    } else {
      cell.font = { name: 'B Nazanin', size: 11, color: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: colNumber === 1 ? 'center' : 'right', vertical: 'middle', wrapText: true };
    }

    if (rowIdxZeroBased % 2 === 1) {
      cell.fill = ZEBRA_FILL;
    }

    if (isStatus) {
      const stStyle = getStatusStyle(String(cell.value ?? '').trim());
      if (stStyle) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.fill } };
        cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: stStyle.color } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 1. TaminNet_Assets_*.xlsx — گزارش جامع اموال و تجهیزات شعبه
// ---------------------------------------------------------------------------
export async function generateAssetsReportBuffer(branch: Branch, assets: Asset[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const hasDualIp =
    Boolean((branch.secondarySubnetPrefix || '').trim()) ||
    assets.some((a) => supportsDualIp(a.category, a.computerType) && Boolean((a.secondaryIpAddress || '').trim()));

  const unlabeledCount = assets.filter((a) => isUnlabeledAsset(a)).length;
  const assetsSummaryNote =
    unlabeledCount > 0
      ? `تعداد کل: ${toPersianDigits(assets.length)} قلم | فاقد برچسب: ${toPersianDigits(unlabeledCount)}`
      : `تعداد کل: ${toPersianDigits(assets.length)} قلم`;

  const columns = hasDualIp
    ? [
        { header: 'ردیف', key: 'rowNum', width: 7 },
        { header: 'کد اموال / شناسه', key: 'assetCode', width: 16 },
        { header: 'وضعیت برچسب', key: 'tagStatus', width: 14 },
        { header: 'دسته', key: 'category', width: 15 },
        { header: 'زیرگروه', key: 'subCategory', width: 13 },
        { header: 'برند / نام کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'آدرس IP اول', key: 'ipAddress', width: 15 },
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
        { header: 'برند / نام کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'آدرس IP', key: 'ipAddress', width: 15 },
        { header: 'داخلی VoIP', key: 'voipExtension', width: 11 },
        { header: 'وضعیت فعلی', key: 'status', width: 15 },
        { header: 'تاریخ تحویل', key: 'assignedDate', width: 13 },
        { header: 'توضیحات', key: 'notes', width: 22 },
      ];

  const { ws } = initOfficialLandscapeSheet(
    wb,
    'تجهیزات شعبه',
    'گزارش جامع تجهیزات و اموال فناوری اطلاعات شعبه',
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
      specs: buildAssetSpecSummary(a),
      currentLocationName: a.currentLocationName || '—',
      currentEmployeeName: a.currentEmployeeName || '—',
      networkNode: a.networkNode || '—',
      ipAddress: a.ipAddress || '—',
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
      hasDualIp ? [2, 8, 12, 13, 14, 15] : [2, 8, 12, 13, 14],
      hasDualIp ? [3, 16] : [3, 15]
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
    views: [{ rightToLeft: true, state: 'frozen', ySplit: headerRowIdx }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.55, header: 0.2, footer: 0.25 },
      printTitlesRow: `${headerRowIdx}:${headerRowIdx}`,
    },
    headerFooter: {
      oddFooter: '&Cصفحه &P از &N',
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

  // Official Org Header
  ws.mergeCells('A1:I1');
  const r1 = ws.getCell('A1');
  r1.value = branch.orgTitle || 'سازمان تأمین اجتماعی';
  r1.font = { name: 'B Nazanin', size: 16, bold: true, color: { argb: 'FF053D70' } };
  r1.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:I2');
  const r2 = ws.getCell('A2');
  r2.value = `صورتجلسه تحویل تجهیزات و اموال فناوری اطلاعات | ${branch.branchName} | کد شعبه ${toPersianDigits(branch.branchCode || '—')}`;
  r2.font = { name: 'B Nazanin', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  r2.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 24;

  ws.mergeCells('A3:E3');
  ws.getCell('A3').value = `تاریخ تنظیم: ${formatJalali(Date.now(), true)}`;
  ws.getCell('A3').font = { name: 'B Nazanin', size: 11, bold: true };
  ws.getCell('A3').alignment = { horizontal: 'right', vertical: 'middle' };

  ws.mergeCells('F3:I3');
  ws.getCell('F3').value = `شماره صورتجلسه: ${toPersianDigits(documentNumber || `${branch.branchCode}-${Date.now().toString().slice(-5)}`)}`;
  ws.getCell('F3').font = { name: 'Tahoma', size: 10, bold: true };
  ws.getCell('F3').alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(3).height = 20;

  // Recipient Info Box
  ws.mergeCells('A5:I5');
  const sec1 = ws.getCell('A5');
  sec1.value = 'مشخصات همکار تحویل‌گیرنده';
  sec1.font = { name: 'B Nazanin', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  sec1.fill = HEADER_FILL;
  sec1.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(5).height = 24;

  const infoRows: Array<[string, string, string, string]> = [
    ['نام و نام خانوادگی:', employee.fullName, 'شماره پرسنلی:', toPersianDigits(employee.personnelNumber || '—')],
    ['کد ملی:', toPersianDigits(employee.nationalCode || '—'), 'واحد محل خدمت:', employee.defaultLocation || '—'],
    ['سمت سازمانی:', employee.roleTitle || '—', 'تلفن / داخلی:', toPersianDigits([employee.phoneNumber, employee.extensionNumber].filter(Boolean).join(' | ') || '—')],
  ];

  infoRows.forEach((ir, idx) => {
    const rowIdx = 6 + idx;
    ws.getRow(rowIdx).height = 22;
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
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
      const isLabel = col === 'A' || col === 'B' || col === 'E' || col === 'F';
      cell.font = { name: isLabel ? 'B Nazanin' : 'Tahoma', size: isLabel ? 11 : 10, bold: isLabel };
      if (isLabel) {
        cell.fill = SUBHEADER_FILL;
      }
    });
  });

  // Assets Table Header
  ws.getRow(headerRowIdx).height = 26;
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
    cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = BORDER_HEADER;
  });

  let currentRow = headerRowIdx + 1;
  assets.forEach((asset, idx) => {
    const row = ws.getRow(currentRow);
    row.height = 28;
    const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
    const title = isCase
      ? [
          'کیس کامپیوتر',
          asset.caseName ? `کیس ${asset.caseName}` : '',
          asset.motherboard ? `مادربورد ${asset.motherboard}` : '',
        ]
          .filter(Boolean)
          .join(' | ')
      : buildAssetDisplayTitle(asset);

    const specs = buildAssetSpecSummary(asset);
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

    vals.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v;
      cell.border = BORDER_THIN;
      const isCodeCol = i === 1 || i === 5 || i === 6 || i === 7;
      const isStatusCol = i === 8;
      cell.font = { name: isCodeCol ? 'Tahoma' : 'B Nazanin', size: isCodeCol ? 10 : 11, bold: isCodeCol };
      cell.alignment = {
        horizontal: i === 0 || isCodeCol || isStatusCol ? 'center' : 'right',
        vertical: 'middle',
        wrapText: true,
      };
      if (idx % 2 === 1) {
        cell.fill = ZEBRA_FILL;
      }
      if (isStatusCol) {
        const stStyle = getStatusStyle(String(v).trim());
        if (stStyle) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.fill } };
          cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: stStyle.color } };
        }
      }
    });
    currentRow++;
  });

  // Commitment Statement
  currentRow += 1;
  ws.mergeCells(`A${currentRow}:I${currentRow + 1}`);
  const pledgeCell = ws.getCell(`A${currentRow}`);
  pledgeCell.value =
    'اینجانب تحویل‌گیرنده تجهیزات فوق، اقلام مندرج در جدول بالا را به‌صورت سالم و کامل تحویل گرفته و متعهد می‌گردم ضمن نگهداری صحیح و استفاده صرفاً اداری، از هرگونه جابجایی، باز کردن قطعات یا واگذاری به غیر بدون هماهنگی کتبی واحد فناوری اطلاعات شعبه خودداری نمایم.';
  pledgeCell.font = { name: 'B Nazanin', size: 11 };
  pledgeCell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
  pledgeCell.fill = ZEBRA_FILL;
  pledgeCell.border = BORDER_THIN;
  ws.getRow(currentRow).height = 24;
  ws.getRow(currentRow + 1).height = 24;

  // 3-Column Signature & Stamp Box across 9 columns (A..C | D..F | G..I)
  const sigHeaderRow = currentRow + 3;
  ws.getRow(sigHeaderRow).height = 24;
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
    c.font = { name: 'B Nazanin', size: 11, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.fill = SUBHEADER_FILL;
    c.border = BORDER_THIN;
  });

  const sigBoxStart = sigHeaderRow + 1;
  const sigBoxEnd = sigHeaderRow + 3;
  ws.mergeCells(`A${sigBoxStart}:C${sigBoxEnd}`);
  ws.mergeCells(`D${sigBoxStart}:F${sigBoxEnd}`);
  ws.mergeCells(`G${sigBoxStart}:I${sigBoxEnd}`);
  for (let r = sigBoxStart; r <= sigBoxEnd; r++) {
    ws.getRow(r).height = 22;
  }
  [`A${sigBoxStart}`, `D${sigBoxStart}`, `G${sigBoxStart}`].forEach((ref) => {
    const c = ws.getCell(ref);
    c.value = 'امضاء و مهر';
    c.font = { name: 'B Nazanin', size: 10, color: { argb: 'FF64748B' } };
    c.alignment = { horizontal: 'center', vertical: 'bottom' };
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
  tickets: MaintenanceTicket[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const { ws } = initOfficialLandscapeSheet(wb, 'تعمیرات و سرویس', 'گزارش تیکت‌ها و سوابق تعمیرات', branch, [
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
export async function generateNetworkReportBuffer(branch: Branch, nodes: NetworkNode[]): Promise<Buffer> {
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
        { header: 'آدرس IP اول', key: 'ipAddress', width: 16 },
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
        { header: 'نشانی IP', key: 'ipAddress', width: 17 },
        { header: 'واحد / کاربر', key: 'locationOrUser', width: 26 },
      ];

  const { ws } = initOfficialLandscapeSheet(wb, 'پچ‌پنل و شبکه', 'گزارش پچ‌پنل‌ها و نودهای شبکه شعبه', branch, columns);

  const statusMap: Record<string, string> = { active: 'فعال', reserved: 'رزرو', idle: 'آزاد', faulty: 'معیوب' };
  nodes.forEach((n, idx) => {
    const r = ws.addRow({
      rowNum: toPersianDigits(idx + 1),
      nodeCode: n.nodeCode,
      patchPanel: n.patchPanel,
      portNumber: toPersianDigits(n.portNumber),
      rackLocation: n.rackLocation || 'رک سوئیچ‌ها',
      status: statusMap[n.status] || n.status,
      connectedDeviceTitle: n.connectedDeviceTitle || '—',
      ipAddress: n.ipAddress || '—',
      ...(hasDualIp ? { secondaryIpAddress: n.secondaryIpAddress || '—' } : {}),
      locationOrUser: n.locationOrUser || '—',
    });
    styleDataRow(r, idx, hasDualIp ? [2, 3, 8, 9] : [2, 3, 8], [6]);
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
  consumables: Consumable[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const { ws } = initOfficialLandscapeSheet(wb, 'انبار قطعات مصرفی', 'گزارش انبار قطعات مصرفی سریال‌دار شعبه', branch, [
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
  filterEmployeeName?: string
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

  const { ws } = initOfficialLandscapeSheet(wb, 'سوابق تحویل مصرفی', title, branch, [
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
  ]);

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
  ws.getRow(sigHeaderRow).height = 24;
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
    c.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FF053D70' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.fill = ZEBRA_FILL;
    c.border = BORDER_THIN;
  });

  const sigBoxStart = sigHeaderRow + 1;
  const sigBoxEnd = sigHeaderRow + 3;
  ws.mergeCells(`A${sigBoxStart}:D${sigBoxEnd}`);
  ws.mergeCells(`E${sigBoxStart}:H${sigBoxEnd}`);
  ws.mergeCells(`I${sigBoxStart}:L${sigBoxEnd}`);
  for (let r = sigBoxStart; r <= sigBoxEnd; r++) {
    ws.getRow(r).height = 20;
  }
  [`A${sigBoxStart}`, `E${sigBoxStart}`, `I${sigBoxStart}`].forEach((addr) => {
    const c = ws.getCell(addr);
    c.value = 'محل امضاء، تاریخ و مهر';
    c.font = { name: 'B Nazanin', size: 10, color: { argb: 'FF94A3B8' } };
    c.alignment = { horizontal: 'center', vertical: 'bottom' };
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
    views: [{ rightToLeft: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalDpi: 300,
      verticalDpi: 300,
      margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.55, header: 0.2, footer: 0.25 },
    },
    headerFooter: {
      oddFooter: '&Cصفحه &P از &N',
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
  wsSum.getCell('A1').font = { name: 'B Nazanin', size: 16, bold: true, color: { argb: 'FF053D70' } };
  wsSum.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsSum.getRow(1).height = 28;

  wsSum.mergeCells('A2:F2');
  wsSum.getCell('A2').value = `گزارش خلاصه مدیریتی فناوری اطلاعات | ${branch.branchName} | کد شعبه ${toPersianDigits(branch.branchCode || '—')}`;
  wsSum.getCell('A2').font = { name: 'B Nazanin', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  wsSum.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
  wsSum.getRow(2).height = 24;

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
  wsSum.getCell('A3').font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FF334155' } };
  wsSum.getCell('A3').fill = SUBHEADER_FILL;
  wsSum.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle' };
  wsSum.getCell('A3').border = BORDER_THIN;
  wsSum.getRow(3).height = 22;
  wsSum.getRow(4).height = 8;

  wsSum.mergeCells('A5:F5');
  wsSum.getCell('A5').value = 'شاخص‌های کلیدی وضعیت شعبه (KPI)';
  wsSum.getCell('A5').font = { name: 'B Nazanin', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  wsSum.getCell('A5').fill = HEADER_FILL;
  wsSum.getCell('A5').alignment = { horizontal: 'right', vertical: 'middle' };
  wsSum.getRow(5).height = 25;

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
    row.height = 23;
    kr.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.border = BORDER_THIN;
      const isLabel = cIdx % 2 === 0;
      cell.font = { name: isLabel ? 'B Nazanin' : 'Tahoma', size: isLabel ? 11 : 10, bold: true, color: { argb: isLabel ? 'FF334155' : 'FF053D70' } };
      cell.fill = isLabel ? SUBHEADER_FILL : idx % 2 === 1 ? ZEBRA_FILL : { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: isLabel ? 'right' : 'center', vertical: 'middle' };
    });
  });

  // Category Breakdown Table
  const catSectionRow = 14;
  wsSum.mergeCells(`A${catSectionRow}:F${catSectionRow}`);
  wsSum.getCell(`A${catSectionRow}`).value = 'تفکیک تجهیزات شعبه بر اساس دسته‌بندی';
  wsSum.getCell(`A${catSectionRow}`).font = { name: 'B Nazanin', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  wsSum.getCell(`A${catSectionRow}`).fill = HEADER_FILL;
  wsSum.getCell(`A${catSectionRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
  wsSum.getRow(catSectionRow).height = 25;

  const catHeaderRow = wsSum.getRow(catSectionRow + 1);
  catHeaderRow.height = 24;
  ['ردیف', 'دسته‌بندی تجهیز', 'تعداد کل', 'فعال - تحویل', 'موجود در انبار', 'تعمیر / اسقاط'].forEach((h, i) => {
    const cell = catHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FF053D70' } };
    cell.fill = SUBHEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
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
    r.height = 22;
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
      cell.font = { name: i === 1 ? 'B Nazanin' : 'Tahoma', size: i === 1 ? 11 : 10, bold: i === 1 || i === 2 };
      cell.alignment = { horizontal: i === 1 ? 'right' : 'center', vertical: 'middle' };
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
        { header: 'برند / نام کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'آدرس IP اول', key: 'ipAddress', width: 15 },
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
        { header: 'برند / نام کیس', key: 'brandOrCase', width: 16 },
        { header: 'مدل / مادربورد', key: 'modelOrBoard', width: 18 },
        { header: 'شماره سریال', key: 'serialNumber', width: 16 },
        { header: 'مشخصات فنی', key: 'specs', width: 28 },
        { header: 'واحد استقرار', key: 'currentLocationName', width: 18 },
        { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 18 },
        { header: 'نود شبکه', key: 'networkNode', width: 11 },
        { header: 'آدرس IP', key: 'ipAddress', width: 15 },
        { header: 'داخلی VoIP', key: 'voipExtension', width: 11 },
        { header: 'وضعیت فعلی', key: 'status', width: 15 },
        { header: 'تاریخ تحویل', key: 'assignedDate', width: 13 },
        { header: 'توضیحات', key: 'notes', width: 22 },
      ];

  const { ws: wsAssets } = initOfficialLandscapeSheet(
    wb,
    'تجهیزات شعبه',
    'گزارش جامع تجهیزات و اموال فناوری اطلاعات شعبه',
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
      specs: buildAssetSpecSummary(a),
      currentLocationName: a.currentLocationName || '—',
      currentEmployeeName: a.currentEmployeeName || '—',
      networkNode: a.networkNode || '—',
      ipAddress: a.ipAddress || '—',
      ...(hasDualAssetIp ? { secondaryIpAddress: secIpDisplay } : {}),
      voipExtension: a.voipExtension || '—',
      status: a.status,
      assignedDate: formatJalali(a.assignedDate, true),
      notes: a.notes || '—',
    });
    styleDataRow(
      r,
      idx,
      hasDualAssetIp ? [2, 8, 12, 13, 14, 15] : [2, 8, 12, 13, 14],
      hasDualAssetIp ? [3, 16] : [3, 15]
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
        { header: 'آدرس IP اول', key: 'ipAddress', width: 16 },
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
        { header: 'نشانی IP', key: 'ipAddress', width: 17 },
        { header: 'واحد / کاربر', key: 'locationOrUser', width: 26 },
      ];

  const { ws: wsNet } = initOfficialLandscapeSheet(wb, 'پچ‌پنل و شبکه', 'گزارش پچ‌پنل‌ها و نودهای شبکه شعبه', branch, netColumns);
  const statusMap: Record<string, string> = { active: 'فعال', reserved: 'رزرو', idle: 'آزاد', faulty: 'معیوب' };
  nodes.forEach((n, idx) => {
    const r = wsNet.addRow({
      rowNum: toPersianDigits(idx + 1),
      nodeCode: n.nodeCode,
      patchPanel: n.patchPanel,
      portNumber: toPersianDigits(n.portNumber),
      rackLocation: n.rackLocation || 'رک سوئیچ‌ها',
      status: statusMap[n.status] || n.status,
      connectedDeviceTitle: n.connectedDeviceTitle || '—',
      ipAddress: n.ipAddress || '—',
      ...(hasDualNodeIp ? { secondaryIpAddress: n.secondaryIpAddress || '—' } : {}),
      locationOrUser: n.locationOrUser || '—',
    });
    styleDataRow(r, idx, hasDualNodeIp ? [2, 3, 8, 9] : [2, 3, 8], [6]);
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
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      horizontalDpi: 300,
      verticalDpi: 300,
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
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = BORDER_HEADER;
  });

  const sampleLocation = uniqueLocations.includes('واحد فناوری اطلاعات')
    ? 'واحد فناوری اطلاعات'
    : uniqueLocations[0] || 'واحد فناوری اطلاعات';
  const sampleRole = uniqueRoles.includes('مسئول واحد فناوری اطلاعات')
    ? 'مسئول واحد فناوری اطلاعات'
    : uniqueRoles[0] || 'مسئول واحد فناوری اطلاعات';

  // 1 sample guidance row
  const sampleRow = ws.addRow({
    firstName: 'علی',
    lastName: 'رضایی',
    personnelNumber: '123456',
    nationalCode: '4431234567',
    phoneNumber: '09131234567',
    defaultLocation: sampleLocation,
    roleTitle: sampleRole,
    extensionNumber: '101',
  });
  sampleRow.height = 23;
  sampleRow.eachCell((cell, colNumber) => {
    const isCode = colNumber === 3 || colNumber === 4 || colNumber === 5 || colNumber === 8;
    cell.font = {
      name: isCode ? 'Tahoma' : 'B Nazanin',
      size: isCode ? 10 : 11,
      italic: true,
      color: { argb: 'FF475569' },
    };
    cell.fill = ZEBRA_FILL;
    cell.alignment = { horizontal: isCode ? 'center' : 'right', vertical: 'middle' };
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
  const sample = 'علی,رضایی,123456,4431234567,09131234567,واحد فناوری اطلاعات,مسئول واحد فناوری اطلاعات,101\r\n';
  return Buffer.from('\uFEFF' + header + sample, 'utf8');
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
