/* xlsx-builder.js — مولد XLSX (دو شیت: داده + خطاها) */
(() => {
  "use strict";
  const encoder = new TextEncoder();
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let v = i;
      for (let b = 0; b < 8; b++) v = (v & 1) ? (0xedb88320 ^ (v >>> 1)) : (v >>> 1);
      t[i] = v >>> 0;
    }
    return t;
  })();
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const escXml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const norm = (v) => v == null ? "" : String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, 32000);
  const colName = (i) => { let n = "", v = i; while (v > 0) { v--; n = String.fromCharCode(65 + (v % 26)) + n; v = Math.floor(v / 26); } return n || "A"; };
  const sheetName = (v) => String(v).replace(/[\/?*\[\]:]/g, "-").trim().slice(0, 31) || "گزارش";
  const fileName = (v) => String(v).replace(/[\/:*?"<>|]/g, "-").trim().slice(0, 80) || "خروجی اکسل";
  const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  function normErrors(errors) {
    if (!Array.isArray(errors)) return [];
    return errors.map((e) => {
      if (Array.isArray(e)) return [e[0] ?? "", e[1] ?? "", e[2] ?? "", e[3] ?? "", e[4] ?? "دریافت نشد", e[5] ?? ""];
      if (e && typeof e === "object") return [e.row ?? e.originalRow ?? "", e.page ?? "", e.start ?? "", e.recordNumber ?? "", e.status ?? "دریافت نشد", e.reason ?? e.error ?? e.message ?? ""];
      return ["", "", "", "", "دریافت نشد", String(e ?? "")];
    });
  }
  function widths(headers, rows) {
    return headers.map((h, ci) => {
      let max = [...norm(h)].length;
      const n = Math.min(rows.length, 500);
      for (let r = 0; r < n; r++) max = Math.max(max, [...norm(rows[r]?.[ci])].length);
      return Math.max(8, Math.min(42, Math.ceil(max * 1.15 + 2)));
    });
  }
  function cellXml(r, c, v, s) {
    return '<c r="' + colName(c) + r + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + escXml(norm(v)) + "</t></is></c>";
  }
  function worksheetXml(headers, rows) {
    const w = widths(headers, rows);
    const last = colName(Math.max(1, headers.length));
    const body =
      '<row r="1" ht="30" customHeight="1">' + headers.map((h, i) => cellXml(1, i + 1, h, 1)).join("") + "</row>" +
      rows.map((row, ri) => '<row r="' + (ri + 2) + '" ht="23" customHeight="1">' + headers.map((_, ci) => cellXml(ri + 2, ci + 1, row[ci] ?? "", 0)).join("") + "</row>").join("");
    return decl +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetPr><pageSetUpPr fitToPage="1" autoPageBreaks="0"/></sheetPr>' +
      '<dimension ref="A1:' + last + (rows.length + 1) + '"/>' +
      '<sheetViews><sheetView rightToLeft="1" showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="23"/>' +
      "<cols>" + w.map((x, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + x + '" customWidth="1"/>').join("") + "</cols>" +
      "<sheetData>" + body + "</sheetData>" +
      '<autoFilter ref="A1:' + last + (rows.length + 1) + '"/>' +
      '<printOptions gridLines="1" horizontalCentered="1"/>' +
      '<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
      "</worksheet>";
  }
  function stylesXml() {
    return decl +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="13"/><name val="B Nazanin"/><family val="2"/><charset val="178"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="B Titr"/><family val="2"/><charset val="178"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1565C0"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF78909C"/></left><right style="thin"><color rgb="FF78909C"/></right><top style="thin"><color rgb="FF78909C"/></top><bottom style="thin"><color rgb="FF78909C"/></bottom><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2">' +
      '<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>' +
      '<xf numFmtId="49" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>' +
      "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/>' +
      '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>';
  }
  function files(title, headers, rows, errors) {
    const main = sheetName(title || "گزارش");
    const errH = ["ردیف اصلی", "صفحه", "شروع", "شماره رکورد", "وضعیت", "علت خطا"];
    const errR = normErrors(errors);
    const q = (n) => "'" + n.replace(/'/g, "''") + "'";
    const pa = (n, h, r) => q(n) + "!$A$1:$" + colName(Math.max(1, h.length)) + "$" + (r.length + 1);
    const ts = new Date().toISOString();
    return [
      ["[Content_Types].xml", decl + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'],
      ["_rels/.rels", decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>'],
      ["docProps/app.xml", decl + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Tamin Assistant Excel</Application><AppVersion>2.0</AppVersion></Properties>'],
      ["docProps/core.xml", decl + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>Tamin Assistant</dc:creator><cp:lastModifiedBy>Tamin Assistant</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">' + ts + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + ts + "</dcterms:modified></cp:coreProperties>"],
      ["xl/workbook.xml", decl + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr defaultThemeVersion="164011"/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets><sheet name="' + escXml(main) + '" sheetId="1" r:id="rId1"/><sheet name="خطاها" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">' + pa(main, headers, rows) + '</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">' + q(main) + '!$1:$1</definedName><definedName name="_xlnm.Print_Area" localSheetId="1">' + pa("خطاها", errH, errR) + '</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">' + q("خطاها") + "!$1:$1</definedName></definedNames><calcPr calcId=\"191029\"/></workbook>"],
      ["xl/_rels/workbook.xml.rels", decl + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ["xl/styles.xml", stylesXml()],
      ["xl/worksheets/sheet1.xml", worksheetXml(headers, rows)],
      ["xl/worksheets/sheet2.xml", worksheetXml(errH, errR)]
    ].map(([name, content]) => ({ name, data: encoder.encode(content) }));
  }
  function zip(entries) {
    const now = new Date();
    const dosT = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
    const dosD = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    const locals = [], centrals = [];
    let offset = 0;
    for (const e of entries) {
      const nb = encoder.encode(e.name);
      const crc = crc32(e.data);
      const lh = new Uint8Array(30 + nb.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, dosT, true); lv.setUint16(12, dosD, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, e.data.length, true); lv.setUint32(22, e.data.length, true);
      lv.setUint16(26, nb.length, true); lh.set(nb, 30);
      locals.push(lh, e.data);
      const ch = new Uint8Array(46 + nb.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true); cv.setUint16(12, dosT, true); cv.setUint16(14, dosD, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, e.data.length, true); cv.setUint32(24, e.data.length, true);
      cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true); ch.set(nb, 46);
      centrals.push(ch);
      offset += lh.length + e.data.length;
    }
    const cSize = centrals.reduce((s, p) => s + p.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cSize, true); ev.setUint32(16, offset, true);
    const parts = [...locals, ...centrals, end];
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  globalThis.E2XXlsx = {
    createBlob(title, headers, rows, errors = []) {
      return new Blob([zip(files(title || "گزارش", headers || [], rows || [], errors))], { type: TYPE });
    },
    download(title, headers, rows, errors = []) {
      const blob = this.createBlob(title, headers, rows, errors);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName(title || "خروجی اکسل") + ".xlsx";
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  };
})();