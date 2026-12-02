/* Report Designer - model (schemaVersion 1)
   Spec: memory-bank\ReportDesigner-FileFormat.md
   Pure data functions, no DOM, no host calls. Units are millimetres; x goes
   to the right and y down from the top-left corner of a band, whatever the
   text direction is. The host (uReportFile.pas) validates again on every save. */
(function (root) {
  'use strict';

  var BAND_TYPES = ['reportHeader', 'pageHeader', 'detail', 'pageFooter', 'reportFooter'];
  var ELEM_TYPES = ['label', 'field', 'line', 'rect', 'pageNumber', 'printDate', 'currentUser', 'image'];
  var PAGE_SIZES = { A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [215.9, 279.4] };
  var BAND_HEIGHT = { reportHeader: 25, pageHeader: 10, detail: 8, pageFooter: 10, reportFooter: 15 };
  var LIM = { maxBands: 20, maxPerBand: 500, maxTotal: 3000, maxDataSources: 20, maxColumns: 500 };
  var DS_KINDS = ['table', 'view', 'procedure', 'function'];
  var seq = 0;

  function round2(n) { return Math.round(n * 100) / 100; }
  function clamp(n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) { n = lo; }
    return n < lo ? lo : (n > hi ? hi : n);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(prefix) {
    seq += 1;
    return prefix + Date.now().toString(36) + seq.toString(36) +
      Math.floor(Math.random() * 46656).toString(36);
  }
  function guid() {
    var c = root.crypto, h = '0123456789abcdef', s = '', i;
    if (c && typeof c.randomUUID === 'function') { return c.randomUUID(); }
    for (i = 0; i < 36; i += 1) {
      if (i === 8 || i === 13 || i === 18 || i === 23) { s += '-'; }
      else if (i === 14) { s += '4'; }
      else { s += h.charAt(Math.floor(Math.random() * 16)); }
    }
    return s;
  }

  /* ---------------------------------------------------------------- history */
  function History(max) { this.max = max || 100; this.stack = []; this.pos = -1; }
  History.prototype.reset = function (snap) { this.stack = [snap]; this.pos = 0; };
  History.prototype.push = function (snap) {
    if (this.pos >= 0 && this.stack[this.pos] === snap) { return false; }
    this.stack = this.stack.slice(0, this.pos + 1);
    this.stack.push(snap);
    if (this.stack.length > this.max) { this.stack.shift(); }
    this.pos = this.stack.length - 1;
    return true;
  };
  History.prototype.canUndo = function () { return this.pos > 0; };
  History.prototype.canRedo = function () { return this.pos >= 0 && this.pos < this.stack.length - 1; };
  History.prototype.undo = function () { return this.canUndo() ? this.stack[--this.pos] : null; };
  History.prototype.redo = function () { return this.canRedo() ? this.stack[++this.pos] : null; };

  /* ---------------------------------------------------------------- creation */
  function newElement(type, x, y) {
    var e = {
      id: uid('e'), type: type, xMm: round2(x || 0), yMm: round2(y || 0),
      wMm: 30, hMm: 6, text: '', binding: '', direction: 'rtl',
      style: { fontSize: 10, align: 'start' }
    };
    if (type === 'label') { e.wMm = 40; e.text = ''; }
    else if (type === 'field') { e.wMm = 40; e.binding = ''; }
    else if (type === 'line') { e.wMm = 60; e.hMm = 0; e.style = { borderMm: 0.3, borderColor: '#000000' }; }
    else if (type === 'rect') { e.wMm = 40; e.hMm = 12; e.style = { borderMm: 0.3, borderColor: '#000000', fill: '' }; }
    else if (type === 'pageNumber') { e.wMm = 30; e.style.align = 'center'; }
    else if (type === 'printDate') { e.wMm = 35; }
    else if (type === 'currentUser') { e.wMm = 35; }
    else if (type === 'image') { e.wMm = 30; e.hMm = 20; e.image = { data: '', mode: 'fit' }; e.style = {}; }
    return e;
  }
  function newBand(type, heightMm) {
    return { id: uid('b'), type: type, heightMm: heightMm || BAND_HEIGHT[type] || 10, elements: [] };
  }
  function newPage() {
    return {
      size: 'A4', orientation: 'portrait', widthMm: 210, heightMm: 297,
      margins: { top: 10, right: 10, bottom: 10, left: 10 }, direction: 'rtl'
    };
  }
  /* strings = {title, colA, colB, fieldA, fieldB} (UI language text) */
  function newReport(name, strings) {
    var s = strings || {};
    var r = {
      header: { id: guid(), name: name || 'Report', category: '', description: '',
        kind: 'table', icon: '', schemaVersion: 1 },
      dataSources: [], conditions: [],
      layout: { mode: 'band', page: newPage(), bands: [] },
      charts: []
    };
    var b, e;
    b = newBand('reportHeader'); e = newElement('label', 10, 6);
    e.wMm = 120; e.hMm = 10; e.text = s.title || name || ''; e.style.fontSize = 16; e.style.bold = true;
    b.elements.push(e); r.layout.bands.push(b);
    /* no invented columns: fields come from the data sources the designer adds */
    r.layout.bands.push(newBand('pageHeader'));
    r.layout.bands.push(newBand('detail'));
    b = newBand('pageFooter');
    e = newElement('pageNumber', 0, 2); b.elements.push(e);
    e = newElement('printDate', 155, 2); e.style.align = 'end'; b.elements.push(e);
    r.layout.bands.push(b);
    return r;
  }

  /* ------------------------------------------------------------------ page */
  function applyPageSize(page) {
    var d = PAGE_SIZES[page.size], w, h;
    if (d) {
      w = d[0]; h = d[1];
      if (page.orientation === 'landscape') { var t = w; w = h; h = t; }
      page.widthMm = w; page.heightMm = h;
    }
    return page;
  }
  function contentWidth(report) {
    var p = report.layout.page;
    return round2(p.widthMm - p.margins.left - p.margins.right);
  }
  function printableHeight(report) {
    var p = report.layout.page;
    return round2(p.heightMm - p.margins.top - p.margins.bottom);
  }
  function usedHeight(report) {
    var sum = 0;
    report.layout.bands.forEach(function (b) { sum += b.heightMm; });
    return round2(sum);
  }
  function bandTops(report) {
    var tops = [], y = 0;
    report.layout.bands.forEach(function (b) { tops.push(y); y += b.heightMm; });
    return tops;
  }
  /* index of the band that contains y (mm from the top of the first band), or -1 */
  function bandIndexAtY(report, y) {
    var tops = bandTops(report), i, bands = report.layout.bands;
    for (i = 0; i < bands.length; i += 1) {
      if (y >= tops[i] && y < tops[i] + bands[i].heightMm) { return i; }
    }
    return -1;
  }

  /* ------------------------------------------------------------- lookup/edit */
  function locate(report, id) {
    var bands = report.layout.bands, i, j;
    for (i = 0; i < bands.length; i += 1) {
      for (j = 0; j < bands[i].elements.length; j += 1) {
        if (bands[i].elements[j].id === id) {
          return { band: bands[i], bandIndex: i, el: bands[i].elements[j], index: j };
        }
      }
    }
    return null;
  }
  function locateBand(report, id) {
    var bands = report.layout.bands, i;
    for (i = 0; i < bands.length; i += 1) {
      if (bands[i].id === id) { return { band: bands[i], index: i }; }
    }
    return null;
  }
  function countElements(report) {
    var n = 0;
    report.layout.bands.forEach(function (b) { n += b.elements.length; });
    return n;
  }
  function hasBandType(report, type) {
    return report.layout.bands.some(function (b) { return b.type === type; });
  }
  function missingBandTypes(report) {
    return BAND_TYPES.filter(function (t) { return !hasBandType(report, t); });
  }
  /* inserts in page order; at most one band per type */
  function addBand(report, type) {
    var order = BAND_TYPES.indexOf(type), bands = report.layout.bands, i, b;
    if (order < 0 || hasBandType(report, type) || bands.length >= LIM.maxBands) { return null; }
    b = newBand(type);
    for (i = 0; i < bands.length; i += 1) {
      if (BAND_TYPES.indexOf(bands[i].type) > order) { bands.splice(i, 0, b); return b; }
    }
    bands.push(b);
    return b;
  }
  function removeBand(report, id) {
    var f = locateBand(report, id);
    if (!f) { return false; }
    report.layout.bands.splice(f.index, 1);
    return true;
  }
  function addElement(report, bandId, el) {
    var f = locateBand(report, bandId);
    if (!f || f.band.elements.length >= LIM.maxPerBand || countElements(report) >= LIM.maxTotal) { return false; }
    f.band.elements.push(el);
    return true;
  }
  function removeElement(report, id) {
    var f = locate(report, id);
    if (!f) { return false; }
    f.band.elements.splice(f.index, 1);
    return true;
  }
  function moveElementToBand(report, elId, bandId, newY) {
    var f = locate(report, elId), t = locateBand(report, bandId);
    if (!f || !t) { return false; }
    if (f.band.id === bandId) { f.el.yMm = round2(newY); return true; }
    if (t.band.elements.length >= LIM.maxPerBand) { return false; }
    f.band.elements.splice(f.index, 1);
    f.el.yMm = round2(newY);
    t.band.elements.push(f.el);
    return true;
  }
  function duplicateElement(report, id) {
    var f = locate(report, id), c;
    if (!f || f.band.elements.length >= LIM.maxPerBand || countElements(report) >= LIM.maxTotal) { return null; }
    c = clone(f.el);
    c.id = uid('e');
    c.xMm = round2(c.xMm + 2);
    c.yMm = round2(c.yMm + 2);
    f.band.elements.push(c);
    return c;
  }

  /* ------------------------------------------------------------ data sources */
  /* A data source describes where fields come from (see ReportDesigner-FileFormat.md
     section 4a). Field bindings: the FIRST data source is the primary one and is written
     {Fields.Col}; the others are written {Fields.Alias.Col}. Names that are not plain
     letters/digits/underscore are written in square brackets: {Fields.[Col Name]}. */
  function aliasTaken(report, a) {
    var l = a.toLowerCase();
    return report.dataSources.some(function (d) { return String(d.alias).toLowerCase() === l; });
  }
  function makeAlias(report, objectName) {
    var base = String(objectName || '').replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, ''),
      a, n = 1;
    if (!base) { base = 'Data'; }
    if (/^[0-9]/.test(base)) { base = 'D_' + base; }
    base = base.slice(0, 30);
    a = base;
    while (aliasTaken(report, a)) { n += 1; a = base + '_' + n; }
    return a;
  }
  /* info = the host's describeSource answer */
  function newDataSource(report, info) {
    return {
      id: uid('d'), alias: makeAlias(report, info.name), kind: info.kind,
      schema: info.schema || 'dbo', object: info.name, caption: info.name,
      columnsKnown: !!info.columnsKnown,
      columns: clone(info.columns || []), parameters: clone(info.parameters || [])
    };
  }
  function findDataSource(report, id) {
    var i;
    for (i = 0; i < report.dataSources.length; i += 1) {
      if (report.dataSources[i].id === id) { return report.dataSources[i]; }
    }
    return null;
  }
  function addDataSource(report, ds) {
    if (report.dataSources.length >= LIM.maxDataSources) { return false; }
    report.dataSources.push(ds);
    return true;
  }
  /* removing the primary source changes how the others are written, so the field
     bindings are rewritten: nothing may silently point at another source */
  function removeDataSource(report, id) {
    var i, gone = findDataSource(report, id), before, map = {};
    if (!gone) { return false; }
    before = allFields(report);
    i = report.dataSources.indexOf(gone);
    report.dataSources.splice(i, 1);
    before.forEach(function (q) {
      map['$' + q.binding] = q.ds === gone
        ? '{Fields.' + gone.alias + '.' + bindingName(q.col) + '}'
        : fieldBinding(report, q.ds, q.col);
    });
    report.layout.bands.forEach(function (b) {
      b.elements.forEach(function (e) {
        if (e.type === 'field' && map['$' + e.binding]) { e.binding = map['$' + e.binding]; }
      });
    });
    return true;
  }
  function bindingName(col) {
    return /^[A-Za-z0-9_\u0600-\u06FF]+$/.test(col) ? col : '[' + col + ']';
  }
  function fieldBinding(report, ds, col) {
    var idx = report.dataSources.indexOf(ds);
    return '{Fields.' + (idx > 0 ? ds.alias + '.' : '') + bindingName(col) + '}';
  }
  function allFields(report) {
    var out = [];
    report.dataSources.forEach(function (ds) {
      ds.columns.forEach(function (c) {
        out.push({ ds: ds, col: c.name, binding: fieldBinding(report, ds, c.name) });
      });
    });
    return out;
  }
  function ensureBand(report, type) {
    var i, bands = report.layout.bands;
    for (i = 0; i < bands.length; i += 1) { if (bands[i].type === type) { return bands[i]; } }
    return addBand(report, type);
  }
  /* one field element in the detail band, next to the ones already there */
  function addFieldElement(report, ds, col) {
    var band = ensureBand(report, 'detail'), cw = contentWidth(report), rtl, w = 40, gap = 2, spot, e;
    if (!band) { return null; }
    rtl = report.layout.page.direction !== 'ltr';
    spot = freeSpot(band, cw, w, 6, gap, rtl);
    e = newElement('field', spot.x, spot.y);
    e.wMm = Math.min(w, cw);
    e.binding = fieldBinding(report, ds, col);
    e.direction = rtl ? 'rtl' : 'ltr';
    if (!addElement(report, band.id, e)) { return null; }
    if (spot.y + e.hMm > band.heightMm) { band.heightMm = round2(spot.y + e.hMm + 1); }
    return e;
  }
  /* first place in the band (from the reading side) that overlaps no element;
     a full row moves on to the next one */
  function freeSpot(band, cw, w, h, gap, rtl) {
    var y = 1, i, x, hit;
    w = Math.min(w, cw);
    function overlaps(q) {
      return x < q.xMm + q.wMm && x + w > q.xMm && y < q.yMm + q.hMm && y + h > q.yMm;
    }
    for (i = 0; i < 5000; i += 1) {
      x = rtl ? cw - w : 0;
      while (x >= 0 && x + w <= cw + 0.001) {
        hit = band.elements.filter(overlaps)[0];
        if (!hit) { return { x: round2(x), y: y }; }
        x = round2(rtl ? hit.xMm - gap - w : hit.xMm + hit.wMm + gap);
      }
      y = round2(y + h + 1);
    }
    return { x: 0, y: y };
  }
  /* every column of a data source: a caption label in the page header and a field in the
     detail band, side by side across the page (first column at the right on RTL pages).
     Only the columns that fit the page width are added. Returns {added, total}. */
  function addAllColumns(report, ds) {
    var ph = ensureBand(report, 'pageHeader'), dt = ensureBand(report, 'detail'),
      cw = contentWidth(report), rtl = report.layout.page.direction !== 'ltr',
      cols = ds.columns, total = cols.length, gap = 2, minW = 12, fit, n, w, i, x, lab, fld, added = 0, dir;
    if (!ph || !dt || !total) { return { added: 0, total: total }; }
    fit = Math.max(1, Math.floor((cw + gap) / (minW + gap)));
    n = Math.min(total, fit);
    w = round2(Math.max(minW, (cw - gap * (n - 1)) / n));
    dir = rtl ? 'rtl' : 'ltr';
    for (i = 0; i < n; i += 1) {
      x = round2(rtl ? cw - (i + 1) * w - i * gap : i * (w + gap));
      lab = newElement('label', x, 2);
      lab.wMm = w; lab.text = cols[i].name; lab.direction = dir; lab.style.bold = true;
      fld = newElement('field', x, 1);
      fld.wMm = w; fld.binding = fieldBinding(report, ds, cols[i].name); fld.direction = dir;
      if (!addElement(report, ph.id, lab)) { break; }
      if (!addElement(report, dt.id, fld)) { removeElement(report, lab.id); break; }
      added += 1;
    }
    return { added: added, total: total };
  }

  /* ------------------------------------------------------------------ tidy */
  function tidyStyle(s) {
    if (s.fontSize !== undefined) { s.fontSize = round2(clamp(s.fontSize, 4, 200)); }
    if (s.borderMm !== undefined) { s.borderMm = round2(clamp(s.borderMm, 0, 5)); }
  }
  function tidyElement(e) {
    e.xMm = round2(clamp(e.xMm, -1000, 5000));
    e.yMm = round2(clamp(e.yMm, -1000, 5000));
    e.wMm = round2(clamp(e.wMm, 0, 5000));
    e.hMm = round2(clamp(e.hMm, 0, 5000));
    if (!e.style) { e.style = {}; }
    tidyStyle(e.style);
    if (e.locked !== true) { delete e.locked; }
    if (e.type === 'image') {
      if (!e.image || typeof e.image !== 'object') { e.image = { data: '', mode: 'fit' }; }
      if (typeof e.image.data !== 'string' || e.image.data.indexOf('data:image/') !== 0) { e.image.data = ''; }
      if (e.image.mode !== 'stretch') { e.image.mode = 'fit'; }
    } else { delete e.image; }
    return e;
  }
  function tidy(report) {
    var p = report.layout.page;
    p.widthMm = round2(clamp(p.widthMm, 50, 1500));
    p.heightMm = round2(clamp(p.heightMm, 50, 2000));
    ['top', 'right', 'bottom', 'left'].forEach(function (k) { p.margins[k] = round2(clamp(p.margins[k], 0, 100)); });
    report.layout.bands.forEach(tidyBand);
    return report;
  }
  /* optional band frame {borderMm 0..5, borderColor}; borderMm 0 or a missing
     number removes the frame (the host rebuilds it the same way on save) */
  function tidyBand(b) {
    b.heightMm = round2(clamp(b.heightMm, 1, 2000));
    if (b.frame) {
      b.frame.borderMm = round2(clamp(Number(b.frame.borderMm) || 0, 0, 5));
      if (!b.frame.borderMm || b.frame.borderMm === undefined) { delete b.frame; }
    }
    b.elements.forEach(tidyElement);
    return b;
  }

  /* Client-side check; returns [{code, a?}]. The host is the real validator. */
  function validate(report) {
    var errs = [], ids = {}, total = 0, last = -1, h = report.header;
    if (!h || !String(h.name || '').trim()) { errs.push({ code: 'nameEmpty' }); }
    report.layout.bands.forEach(function (b) {
      var t = BAND_TYPES.indexOf(b.type);
      if (t <= last) { errs.push({ code: 'bandOrder' }); }
      last = t;
      if (ids[b.id]) { errs.push({ code: 'dupId', a: b.id }); }
      ids[b.id] = true;
      b.elements.forEach(function (e) {
        total += 1;
        if (ids[e.id]) { errs.push({ code: 'dupId', a: e.id }); }
        ids[e.id] = true;
        if (ELEM_TYPES.indexOf(e.type) < 0) { errs.push({ code: 'elemType', a: e.type }); }
      });
    });
    if (total > LIM.maxTotal) { errs.push({ code: 'tooMany' }); }
    return errs;
  }

  root.RptModel = {
    BAND_TYPES: BAND_TYPES, ELEM_TYPES: ELEM_TYPES, PAGE_SIZES: PAGE_SIZES, LIM: LIM,
    History: History, round2: round2, clamp: clamp, clone: clone, uid: uid, guid: guid,
    newElement: newElement, newBand: newBand, newPage: newPage, newReport: newReport,
    applyPageSize: applyPageSize, contentWidth: contentWidth, printableHeight: printableHeight,
    usedHeight: usedHeight, bandTops: bandTops, bandIndexAtY: bandIndexAtY,
    locate: locate, locateBand: locateBand, countElements: countElements,
    hasBandType: hasBandType, missingBandTypes: missingBandTypes,
    addBand: addBand, removeBand: removeBand, addElement: addElement,
    removeElement: removeElement, moveElementToBand: moveElementToBand,
    duplicateElement: duplicateElement, tidy: tidy, tidyElement: tidyElement, tidyBand: tidyBand, validate: validate,
    DS_KINDS: DS_KINDS, newDataSource: newDataSource, findDataSource: findDataSource,
    addDataSource: addDataSource, removeDataSource: removeDataSource, fieldBinding: fieldBinding,
    makeAlias: makeAlias, allFields: allFields, ensureBand: ensureBand, addFieldElement: addFieldElement, addAllColumns: addAllColumns
  };
}(typeof window !== 'undefined' ? window : globalThis));
