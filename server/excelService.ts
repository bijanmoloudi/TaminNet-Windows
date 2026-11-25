import ExcelJS from 'exceljs';
import type {
  Asset,
  Branch,
  Consumable,
  Employee,
  MaintenanceTicket,
  NetworkNode,
} from '../src/types/taminnet';
import { formatJalali, toEnglishDigits, toPersianDigits } from '../src/utils/jalali';
import { buildAssetDisplayTitle, buildAssetSpecSummary } from '../src/utils/format';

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

/**
 * Generates official A4 RTL Handover Receipt (صورتجلسه تحویل اموال به همکار)
 * using B Nazanin and Tahoma fonts with 3-column signature & stamp block.
 */
export async function generateHandoverReceiptBuffer(
  branch: Branch,
  employee: Employee,
  assets: Asset[],
  documentNumber?: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const ws = wb.addWorksheet('صورتجلسه تحویل اموال', {
    views: [{ rightToLeft: true }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  ws.columns = [
    { key: 'rowNum', width: 7 },
    { key: 'assetCode', width: 16 },
    { key: 'category', width: 16 },
    { key: 'title', width: 28 },
    { key: 'specs', width: 32 },
    { key: 'serial', width: 18 },
  ];

  // Official Org Header
  ws.mergeCells('A1:F1');
  const r1 = ws.getCell('A1');
  r1.value = branch.orgTitle || 'سازمان تأمین اجتماعی';
  r1.font = { name: 'B Nazanin', size: 16, bold: true, color: { argb: 'FF053D70' } };
  r1.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:F2');
  const r2 = ws.getCell('A2');
  r2.value = `صورتجلسه تحویل تجهیزات و اموال فناوری اطلاعات | ${branch.branchName} | کد شعبه ${toPersianDigits(branch.branchCode || '—')}`;
  r2.font = { name: 'B Nazanin', size: 13, bold: true, color: { argb: 'FF1E293B' } };
  r2.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 24;

  ws.mergeCells('A3:C3');
  ws.getCell('A3').value = `تاریخ تنظیم: ${formatJalali(Date.now(), true)}`;
  ws.getCell('A3').font = { name: 'Tahoma', size: 9, bold: true };
  ws.getCell('A3').alignment = { horizontal: 'right', vertical: 'middle' };

  ws.mergeCells('D3:F3');
  ws.getCell('D3').value = `شماره صورتجلسه: ${toPersianDigits(documentNumber || `${branch.branchCode}-${Date.now().toString().slice(-5)}`)}`;
  ws.getCell('D3').font = { name: 'Tahoma', size: 9, bold: true };
  ws.getCell('D3').alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(3).height = 20;

  // Recipient Info Box
  ws.mergeCells('A5:F5');
  const sec1 = ws.getCell('A5');
  sec1.value = 'مشخصات همکار تحویل‌گیرنده';
  sec1.font = { name: 'B Nazanin', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  sec1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF053D70' } };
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
    ws.getCell(`A${rowIdx}`).value = ir[0];
    ws.mergeCells(`B${rowIdx}:C${rowIdx}`);
    ws.getCell(`B${rowIdx}`).value = ir[1];
    ws.getCell(`D${rowIdx}`).value = ir[2];
    ws.mergeCells(`E${rowIdx}:F${rowIdx}`);
    ws.getCell(`E${rowIdx}`).value = ir[3];

    ['A', 'B', 'C', 'D', 'E', 'F'].forEach((col) => {
      const cell = ws.getCell(`${col}${rowIdx}`);
      cell.border = BORDER_THIN;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
      const isLabel = col === 'A' || col === 'D';
      cell.font = { name: isLabel ? 'B Nazanin' : 'Tahoma', size: isLabel ? 11 : 9.5, bold: isLabel };
      if (isLabel) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      }
    });
  });

  // Assets Table Header
  const headerRowIdx = 10;
  ws.getRow(headerRowIdx).height = 26;
  const headers = ['ردیف', 'کد اموال', 'دسته‌بندی', 'شرح تجهیز', 'مشخصات فنی', 'شماره سریال / IP'];
  headers.forEach((h, i) => {
    const cell = ws.getRow(headerRowIdx).getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF053D70' } };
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
    const serialOrIp = [asset.serialNumber, asset.ipAddress].filter(Boolean).join(' | ') || '—';

    const vals = [
      toPersianDigits(idx + 1),
      asset.assetCode,
      asset.category === 'کامپیوتر' && asset.computerType ? `${asset.category} | ${asset.computerType}` : asset.category,
      title,
      specs,
      serialOrIp,
    ];

    vals.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v;
      cell.border = BORDER_THIN;
      cell.font = { name: i === 1 || i === 5 ? 'Tahoma' : 'B Nazanin', size: i === 1 || i === 5 ? 9.5 : 11 };
      cell.alignment = {
        horizontal: i === 0 || i === 1 ? 'center' : 'right',
        vertical: 'middle',
        wrapText: true,
      };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });
    currentRow++;
  });

  // Commitment Statement
  currentRow += 1;
  ws.mergeCells(`A${currentRow}:F${currentRow + 1}`);
  const pledgeCell = ws.getCell(`A${currentRow}`);
  pledgeCell.value =
    'اینجانب تحویل‌گیرنده تجهیزات فوق، اقلام مندرج در جدول بالا را به‌صورت سالم و کامل تحویل گرفته و متعهد می‌گردم ضمن نگهداری صحیح و استفاده صرفاً اداری، از هرگونه جابجایی، باز کردن قطعات یا واگذاری به غیر بدون هماهنگی کتبی واحد فناوری اطلاعات شعبه خودداری نمایم.';
  pledgeCell.font = { name: 'B Nazanin', size: 11 };
  pledgeCell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
  pledgeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  pledgeCell.border = BORDER_THIN;
  ws.getRow(currentRow).height = 24;
  ws.getRow(currentRow + 1).height = 24;

  // 3-Column Signature & Stamp Box
  const sigHeaderRow = currentRow + 3;
  ws.getRow(sigHeaderRow).height = 24;
  ws.mergeCells(`A${sigHeaderRow}:B${sigHeaderRow}`);
  ws.mergeCells(`C${sigHeaderRow}:D${sigHeaderRow}`);
  ws.mergeCells(`E${sigHeaderRow}:F${sigHeaderRow}`);

  const sigTitles: Array<[string, string]> = [
    [`A${sigHeaderRow}`, `تحویل‌گیرنده: ${employee.fullName}`],
    [`C${sigHeaderRow}`, `مسئول فناوری اطلاعات: ${branch.itOfficerName || '—'}`],
    [`E${sigHeaderRow}`, 'رئیس / معاون شعبه'],
  ];
  sigTitles.forEach(([ref, text]) => {
    const c = ws.getCell(ref);
    c.value = text;
    c.font = { name: 'B Nazanin', size: 11, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    c.border = BORDER_THIN;
  });

  const sigBoxStart = sigHeaderRow + 1;
  const sigBoxEnd = sigHeaderRow + 3;
  ws.mergeCells(`A${sigBoxStart}:B${sigBoxEnd}`);
  ws.mergeCells(`C${sigBoxStart}:D${sigBoxEnd}`);
  ws.mergeCells(`E${sigBoxStart}:F${sigBoxEnd}`);
  for (let r = sigBoxStart; r <= sigBoxEnd; r++) {
    ws.getRow(r).height = 22;
  }
  [`A${sigBoxStart}`, `C${sigBoxStart}`, `E${sigBoxStart}`].forEach((ref) => {
    const c = ws.getCell(ref);
    c.value = 'امضاء و تاریخ';
    c.font = { name: 'B Nazanin', size: 10, color: { argb: 'FF64748B' } };
    c.alignment = { horizontal: 'center', vertical: 'bottom' };
    c.border = BORDER_THIN;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generates full branch RTL Excel workbook covering Assets, Network (NO VLAN / NO SwitchPort), Tickets, Consumables.
 */
export async function generateBranchReportBuffer(
  branch: Branch,
  assets: Asset[],
  nodes: NetworkNode[],
  tickets: MaintenanceTicket[],
  consumables: Consumable[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'تأمین نت';
  wb.created = new Date();

  const styleHeader = (row: ExcelJS.Row) => {
    row.height = 26;
    row.eachCell((cell) => {
      cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF053D70' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = BORDER_HEADER;
    });
  };

  // Sheet 1: Assets
  const wsAssets = wb.addWorksheet('اموال و تجهیزات', { views: [{ rightToLeft: true }] });
  wsAssets.columns = [
    { header: 'کد اموال', key: 'assetCode', width: 16 },
    { header: 'دسته‌بندی', key: 'category', width: 16 },
    { header: 'شرح تجهیز', key: 'title', width: 28 },
    { header: 'مشخصات فنی', key: 'specs', width: 34 },
    { header: 'سریال', key: 'serialNumber', width: 18 },
    { header: 'نود شبکه', key: 'networkNode', width: 12 },
    { header: 'نشانی IP', key: 'ipAddress', width: 16 },
    { header: 'تحویل‌گیرنده', key: 'currentEmployeeName', width: 22 },
    { header: 'واحد', key: 'currentLocationName', width: 22 },
    { header: 'وضعیت', key: 'status', width: 14 },
    { header: 'تاریخ تحویل', key: 'assignedDate', width: 14 },
  ];
  styleHeader(wsAssets.getRow(1));
  assets.forEach((a) => {
    const r = wsAssets.addRow({
      assetCode: a.assetCode,
      category: a.category === 'کامپیوتر' && a.computerType ? `${a.category} | ${a.computerType}` : a.category,
      title: buildAssetDisplayTitle(a),
      specs: buildAssetSpecSummary(a),
      serialNumber: a.serialNumber || '—',
      networkNode: a.networkNode || '—',
      ipAddress: a.ipAddress || '—',
      currentEmployeeName: a.currentEmployeeName || '—',
      currentLocationName: a.currentLocationName || '—',
      status: a.status,
      assignedDate: formatJalali(a.assignedDate, true),
    });
    r.eachCell((c) => {
      c.font = { name: 'Tahoma', size: 9.5 };
      c.border = BORDER_THIN;
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });

  // Sheet 2: Network Patch Panels (strictly NO VLAN, NO SwitchPort)
  const wsNet = wb.addWorksheet('پچ‌پنل و شبکه', { views: [{ rightToLeft: true }] });
  wsNet.columns = [
    { header: 'کد نود', key: 'nodeCode', width: 12 },
    { header: 'پچ‌پنل', key: 'patchPanel', width: 10 },
    { header: 'شماره پورت', key: 'portNumber', width: 12 },
    { header: 'رک', key: 'rackLocation', width: 20 },
    { header: 'وضعیت', key: 'status', width: 14 },
    { header: 'تجهیز متصل', key: 'connectedDeviceTitle', width: 28 },
    { header: 'نشانی IP', key: 'ipAddress', width: 16 },
    { header: 'واحد / کاربر', key: 'locationOrUser', width: 24 },
  ];
  styleHeader(wsNet.getRow(1));
  const statusMap: Record<string, string> = { active: 'فعال', reserved: 'رزرو', idle: 'آزاد' };
  nodes.forEach((n) => {
    const r = wsNet.addRow({
      nodeCode: n.nodeCode,
      patchPanel: n.patchPanel,
      portNumber: n.portNumber,
      rackLocation: n.rackLocation,
      status: statusMap[n.status] || n.status,
      connectedDeviceTitle: n.connectedDeviceTitle || '—',
      ipAddress: n.ipAddress || '—',
      locationOrUser: n.locationOrUser || '—',
    });
    r.eachCell((c) => {
      c.font = { name: 'Tahoma', size: 9.5 };
      c.border = BORDER_THIN;
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });

  // Sheet 3: Maintenance Tickets
  const wsTickets = wb.addWorksheet('تعمیرات و سرویس', { views: [{ rightToLeft: true }] });
  wsTickets.columns = [
    { header: 'شماره تیکت', key: 'ticketNumber', width: 16 },
    { header: 'کد اموال', key: 'assetCode', width: 15 },
    { header: 'عنوان تجهیز', key: 'assetTitle', width: 26 },
    { header: 'شرح ایراد', key: 'issueDescription', width: 32 },
    { header: 'نوع تعمیر', key: 'repairType', width: 18 },
    { header: 'مرکز تعمیر', key: 'vendorOrServiceCenter', width: 22 },
    { header: 'اولویت', key: 'priority', width: 12 },
    { header: 'وضعیت', key: 'status', width: 16 },
    { header: 'تاریخ ارسال', key: 'sentDate', width: 14 },
    { header: 'تاریخ بازگشت', key: 'returnDate', width: 14 },
    { header: 'هزینه (ریال)', key: 'costAmount', width: 16 },
  ];
  styleHeader(wsTickets.getRow(1));
  tickets.forEach((t) => {
    const r = wsTickets.addRow({
      ticketNumber: t.ticketNumber,
      assetCode: t.assetCode || '—',
      assetTitle: t.assetTitle || '—',
      issueDescription: t.issueDescription,
      repairType: t.repairType || '—',
      vendorOrServiceCenter: t.vendorOrServiceCenter || '—',
      priority: t.priority,
      status: t.status,
      sentDate: formatJalali(t.sentDate, true),
      returnDate: formatJalali(t.returnDate, true),
      costAmount: t.costAmount || 0,
    });
    r.eachCell((c) => {
      c.font = { name: 'Tahoma', size: 9.5 };
      c.border = BORDER_THIN;
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });

  // Sheet 4: Consumables
  const wsCons = wb.addWorksheet('قطعات مصرفی', { views: [{ rightToLeft: true }] });
  wsCons.columns = [
    { header: 'نام کالا', key: 'name', width: 26 },
    { header: 'دسته‌بندی', key: 'category', width: 20 },
    { header: 'مدل سازگار', key: 'compatibleModel', width: 22 },
    { header: 'موجودی', key: 'quantity', width: 12 },
    { header: 'حداقل هشدار', key: 'minThreshold', width: 14 },
    { header: 'واحد', key: 'unit', width: 12 },
    { header: 'بروزرسانی', key: 'updatedAt', width: 14 },
    { header: 'توضیحات', key: 'notes', width: 26 },
  ];
  styleHeader(wsCons.getRow(1));
  consumables.forEach((c) => {
    const r = wsCons.addRow({
      name: c.name,
      category: c.category || '—',
      compatibleModel: c.compatibleModel || '—',
      quantity: c.quantity,
      minThreshold: c.minThreshold,
      unit: c.unit,
      updatedAt: formatJalali(c.updatedAt, true),
      notes: c.notes || '—',
    });
    r.eachCell((cell) => {
      cell.font = { name: 'Tahoma', size: 9.5 };
      cell.border = BORDER_THIN;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Sample RTL Excel template for batch importing branch employees.
 */
export async function generateEmployeeTemplateBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('لیست پرسنل', { views: [{ rightToLeft: true }] });
  ws.columns = [
    { header: 'نام و نام خانوادگی', key: 'fullName', width: 26 },
    { header: 'کد پرسنلی', key: 'personnelNumber', width: 16 },
    { header: 'کد ملی', key: 'nationalCode', width: 16 },
    { header: 'واحد', key: 'defaultLocation', width: 24 },
    { header: 'سمت', key: 'roleTitle', width: 20 },
    { header: 'شماره تماس', key: 'phoneNumber', width: 16 },
    { header: 'داخلی', key: 'extensionNumber', width: 12 },
  ];
  const header = ws.getRow(1);
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = { name: 'B Nazanin', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF053D70' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = BORDER_HEADER;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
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

export async function parseEmployeesFromExcel(buffer: Buffer): Promise<ParsedEmployeeRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const headerRow = ws.getRow(1);
  const colMap: Record<string, number> = {};
  headerRow.eachCell((cell, colNumber) => {
    const text = String(cell.value ?? '').trim().toLowerCase();
    if (text.includes('نام') || text.includes('fullname') || text.includes('name')) colMap.fullName = colNumber;
    else if (text.includes('پرسنلی') || text.includes('personnel')) colMap.personnelNumber = colNumber;
    else if (text.includes('ملی') || text.includes('national')) colMap.nationalCode = colNumber;
    else if (text.includes('واحد') || text.includes('اتاق') || text.includes('location')) colMap.defaultLocation = colNumber;
    else if (text.includes('سمت') || text.includes('role')) colMap.roleTitle = colNumber;
    else if (text.includes('تلفن') || text.includes('تماس') || text.includes('موبایل') || text.includes('phone')) colMap.phoneNumber = colNumber;
    else if (text.includes('داخلی') || text.includes('ext')) colMap.extensionNumber = colNumber;
  });

  // Positional fallback if headers don't match Persian labels
  const idxFullName = colMap.fullName || 1;
  const idxPers = colMap.personnelNumber || 2;
  const idxNat = colMap.nationalCode || 3;
  const idxLoc = colMap.defaultLocation || 4;
  const idxRole = colMap.roleTitle || 5;
  const idxPhone = colMap.phoneNumber || 6;
  const idxExt = colMap.extensionNumber || 7;

  const cellText = (row: ExcelJS.Row, col: number): string => {
    const val = row.getCell(col).value;
    if (val === null || val === undefined) return '';
    if (typeof val === 'object' && 'text' in val) return String((val as { text: unknown }).text ?? '').trim();
    return String(val).trim();
  };

  const results: ParsedEmployeeRow[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const fullName = cellText(row, idxFullName);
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
