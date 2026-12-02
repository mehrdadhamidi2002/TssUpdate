/* Report Designer - CSV and XLSX export of the last test run (Phase 5c).
   Own writers only, no third-party code, no eval. XLSX is a minimal OpenXML
   package written into a ZIP with stored (uncompressed) entries made by hand;
   the sheet is right-to-left. A cell that is a plain small number is written
   as a number; everything else is text, so a long numeric(18,0) id keeps its
   exact digits in Excel (a 18-digit number cell would be rounded by Excel).
   PDF is not written here: the print button prints the same pages and the
   Windows "Microsoft Print to PDF" printer makes the PDF with correct Persian
   shaping. Everything is put into the page with textContent only. */
(function (root) {
  'use strict';

  var NUM_CELL = /^-?\d{1,12}(\.\d{1,6})?$/;   /* exactly representable, safe for Excel */
  var DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;   /* fixed stamp, deterministic files */
  var DOS_TIME = (12 << 11) | (0 << 5) | 0;

  function cols(result) {
    return (result && result.columns ? result.columns : []).map(function (c) { return String(c && c.name !== undefined ? c.name : ''); });
  }
  function rows(result) {
    return (result && result.rows ? result.rows : []).map(function (r) { return r || []; });
  }

  /* --------------------------------------------------------------- CSV */
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/[",\r\n;]/.test(s)) { s = '"' + s.replace(/"/g, '""') + '"'; }
    return s;
  }
  function csvText(result) {
    var out = [cols(result).map(csvCell).join(',')], rs = rows(result), i, j, line;
    for (i = 0; i < rs.length; i += 1) {
      line = [];
      for (j = 0; j < rs[i].length; j += 1) { line.push(csvCell(rs[i][j])); }
      out.push(line.join(','));
    }
    return out.join('\r\n') + '\r\n';
  }

  /* -------------------------------------------------- CRC32 + ZIP (stored) */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256), n, c, k;
    for (n = 0; n < 256; n += 1) {
      c = n;
      for (k = 0; k < 8; k += 1) { c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
      t[n] = c >>> 0;
    }
    return t;
  }());
  function crc32(bytes) {
    var c = 0xFFFFFFFF, i;
    for (i = 0; i < bytes.length; i += 1) { c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /* files: [{name: string, data: Uint8Array}] -> one ZIP file as a Uint8Array */
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0, i, name, data, crc, head, dir;
    for (i = 0; i < files.length; i += 1) {
      name = enc.encode(files[i].name);
      data = files[i].data;
      crc = crc32(data);
      head = new Uint8Array(30 + name.length);
      dv(head).setUint32(0, 0x04034B50, true);   /* local file header */
      u16(head, 4, 20);      /* version needed */
      u16(head, 6, 0x0800);  /* UTF-8 file names */
      u16(head, 8, 0);       /* method: stored */
      u16(head, 10, DOS_TIME); u16(head, 12, DOS_DATE);
      dv(head).setUint32(14, crc, true);
      dv(head).setUint32(18, data.length, true);
      dv(head).setUint32(22, data.length, true);
      u16(head, 26, name.length); u16(head, 28, 0);
      head.set(name, 30);
      parts.push(head, data);
      dir = new Uint8Array(46 + name.length);
      dv(dir).setUint32(0, 0x02014B50, true);   /* central directory entry */
      u16(dir, 4, 20); u16(dir, 6, 20); u16(dir, 8, 0x0800); u16(dir, 10, 0);
      u16(dir, 12, DOS_TIME); u16(dir, 14, DOS_DATE);
      dv(dir).setUint32(16, crc, true);
      dv(dir).setUint32(20, data.length, true);
      dv(dir).setUint32(24, data.length, true);
      u16(dir, 28, name.length); u16(dir, 30, 0); u16(dir, 32, 0); u16(dir, 34, 0); u16(dir, 36, 0);
      dv(dir).setUint32(38, 0, true);
      dv(dir).setUint32(42, offset, true);
      dir.set(name, 46);
      central.push(dir);
      offset += head.length + data.length;
    }
    var cdSize = central.reduce(function (a, d) { return a + d.length; }, 0), eocd = new Uint8Array(22);
    dv(eocd).setUint32(0, 0x06054B50, true);
    u16(eocd, 8, files.length); u16(eocd, 10, files.length);
    dv(eocd).setUint32(12, cdSize, true);
    dv(eocd).setUint32(16, offset, true);
    var total = offset + cdSize + 22, out = new Uint8Array(total), p = 0;
    parts.concat(central, [eocd]).forEach(function (chunk) { out.set(chunk, p); p += chunk.length; });
    return out;
    function dv(u) { return new DataView(u.buffer, u.byteOffset, u.byteLength); }
    function u16(u, at, v) { dv(u).setUint16(at, v, true); }
  }

  /* --------------------------------------------------------------- XLSX */
  function esc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function colRef(i) {
    var s = '';
    i += 1;
    while (i > 0) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function cellXml(ref, v) {
    if (v === null || v === undefined || v === '') { return '<c r="' + ref + '"/>'; }
    if (NUM_CELL.test(String(v))) { return '<c r="' + ref + '"><v>' + String(v) + '</v></c>'; }
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }
  function sheetXml(result, sheetName) {
    var names = cols(result), rs = rows(result), x = [], i, j, row, ref;
    x.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    x.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
    x.push('<sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>');
    x.push('<sheetData>');
    row = [];
    for (j = 0; j < names.length; j += 1) { row.push(cellXml(colRef(j) + '1', names[j])); }
    x.push('<row r="1">' + row.join('') + '</row>');
    for (i = 0; i < rs.length; i += 1) {
      row = [];
      for (j = 0; j < rs[i].length; j += 1) {
        ref = colRef(j) + (i + 2);
        row.push(cellXml(ref, rs[i][j]));
      }
      x.push('<row r="' + (i + 2) + '">' + row.join('') + '</row>');
    }
    x.push('</sheetData></worksheet>');
    return x.join('');
  }
  function xlsxParts(result, sheetName) {
    var name = String(sheetName || 'Report');
    name = name.replace(/[\\/:*?[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Report';
    var enc = new TextEncoder();
    return [
      { name: '[Content_Types].xml', data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>') },
      { name: '_rels/.rels', data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>') },
      { name: 'xl/workbook.xml', data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="' + esc(name) + '" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>') },
      { name: 'xl/styles.xml', data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="1"><font><sz val="11"/><name val="Shabnam"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border/></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
        '</styleSheet>') },
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml(result, name)) }
    ];
  }

  /* --------------------------------------------------------------- blobs */
  root.RdExport = {
    csv: function (result) {
      return new Blob(['\uFEFF' + csvText(result)], { type: 'text/csv;charset=utf-8' });
    },
    xlsx: function (result, sheetName) {
      return new Blob([zip(xlsxParts(result, sheetName))],
        { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    },
    download: function (name, blob) {
      var a = document.createElement('a'), url = URL.createObjectURL(blob);
      a.href = url; a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    },
    /* exposed for the self test */
    csvText: csvText, crc32: crc32, zip: zip, xlsxParts: xlsxParts, sheetXml: sheetXml
  };
}(typeof window !== 'undefined' ? window : globalThis));
