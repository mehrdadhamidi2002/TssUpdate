/* Report Designer - test run and preview (Phase 3). Tab "run".
   The page asks the user for the conditions of the open report and calls the host
   action runPreview (uReportRun.pas): ONE read-only SELECT on the first data source,
   values as ADO parameters, row limit, no stored procedures. Result cells, names and
   messages are put into the page with textContent only. */
(function (root) {
  'use strict';

  var M = root.RptModel, C = M.COND, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S;
  var B = root.RdBridge, TC = STR.c;

  var T = STR.r = {
    title: 'اجرای آزمایشی', report: 'گزارش', run: 'اجرا', maxRows: 'حداکثر ردیف',
    noSource: 'ابتدا در تب «طراحی» یک منبع داده اضافه کنید.',
    procedure: 'اجرای رویه در حالت فقط-خواندنی انجام می‌شود و در پایان بازگردانی (rollback) می‌شود؛ چیزی در پایگاه داده تغییر نمی‌کند.',
    noConds: 'این گزارش شرطی ندارد؛ همه ردیف‌ها (تا سقف) خوانده می‌شود.',
    condTitle: 'شرایط', running: 'در حال اجرا…', rows: 'ردیف', ms: 'میلی‌ثانیه',
    truncated: 'نتیجه کوتاه شد؛ شرایط را دقیق‌تر کنید یا سقف ردیف را بالا ببرید.',
    empty: 'ردیفی یافت نشد.', value: 'مقدار', value2: 'تا', listHint: 'با ویرگول جدا کنید',
    dateHint: '۱۴۰۵/۰۹/۰۷', required: 'الزامی', readOnly: 'فقط خواندن؛ هیچ داده‌ای تغییر نمی‌کند.'
  };

  var vals = {};          /* condition id -> {op, v1, v2} */
  var busy = false;
  var last = null;        /* last run result {columns, rows, ms, truncated} */
  var lastMsg = '';       /* status line of the last run, without the page count */
  var view = 'pages';     /* 'pages' (paper preview, renderEngine.js) or 'grid' */

  T.viewPages = 'نمای صفحه'; T.viewGrid = 'جدول'; T.pageWord = 'صفحه'; T.zoom = 'بزرگنمایی';
  T.noRender = 'موتور نمایش صفحه بارگذاری نشده است.';
  T.charts = 'نمودارها…'; T.print = 'چاپ / PDF'; T.csv = 'CSV'; T.xlsx = 'Excel';
  T.noPrint = 'برای چاپ ابتدا گزارش را در همین تب اجرا کنید.';
  T.noExport = 'برای برون‌بری ابتدا گزارش را اجرا کنید.';

  function applyView() {
    var g = $('rnResult'), p = $('rnPages'), bp = $('rnVPages'), bg = $('rnVGrid'), z = $('rnZoom');
    if (!g || !p) { return; }
    g.style.display = view === 'grid' ? '' : 'none';
    p.style.display = view === 'pages' ? '' : 'none';
    if (z) { z.style.display = view === 'pages' ? '' : 'none'; }
    bp.className = view === 'pages' ? 'act' : '';
    bg.className = view === 'grid' ? 'act' : '';
  }

  /* draws the pages of the last result with the CURRENT layout of the open report */
  function drawPages() {
    var box = $('rnPages'), pag, m;
    if (!box) { return; }
    box.textContent = '';
    if (!last || !S.report) { return; }
    if (!root.RptRender || !root.RptPaginate) { box.appendChild(el('p', 'bad', T.noRender)); return; }
    pag = root.RptRender.renderAll(box, S.report, last, { userName: (window.RdCtx && window.RdCtx.userId) || '' });
    m = $('rnMsg');
    if (m) { m.className = ''; m.textContent = lastMsg + '  \u00B7  ' + pag.total + ' ' + T.pageWord; }
  }

  function $(id) { return document.getElementById(id); }
  function msg(t, bad) { var m = $('rnMsg'); if (m) { m.textContent = t || ''; m.className = bad ? 'bad' : ''; } }

  /* keep the typed values of conditions that still exist; new ones start with the defaults */
  function reconcile() {
    var next = {};
    C.list(S.report).forEach(function (c) {
      var old = vals[c.id];
      next[c.id] = old && c.operators.indexOf(old.op) >= 0 ? old
        : { op: c.operators[0], v1: c.defaultValue || '', v2: c.defaultValue2 || '' };
    });
    vals = next;
  }

  function valueInput(c, v, key) {
    var i;
    if (c.dataType === 'bool') {
      i = el('select');
      [['', TC.any], ['1', TC.yes], ['0', TC.no]].forEach(function (o) {
        var x = el('option', '', o[1]); x.value = o[0]; i.appendChild(x);
      });
      i.value = v[key];
      i.onchange = function () { v[key] = i.value; };
      return i;
    }
    i = el('input');
    i.type = 'text'; i.dir = 'ltr'; i.maxLength = C.LIM.maxValue; i.value = v[key];
    if (c.dataType === 'jalaliDate') { i.placeholder = T.dateHint; }
    if (v.op === 'in' && key === 'v1') { i.placeholder = T.listHint; }
    i.oninput = function () { v[key] = i.value; };
    i.onkeydown = function (e) { if (e.key === 'Enter') { run(); } };
    return i;
  }

  function condRow(c) {
    var v = vals[c.id], r = el('div', 'rn-cond'), lab = el('label', '', (c.caption || c.name) + (c.required ? ' *' : '')),
      body = el('div', 'rn-in'), opSel, second, mark;
    if (c.operators.length > 1) {
      opSel = el('select');
      c.operators.forEach(function (o) { var x = el('option', '', TC.opsText[o]); x.value = o; opSel.appendChild(x); });
      opSel.value = v.op;
      opSel.onchange = function () { v.op = opSel.value; renderForm(); };
      body.appendChild(opSel);
    } else if (c.source === 'column') {
      body.appendChild(el('span', 'rn-op', TC.opsText[c.operators[0]]));
    }
    if (v.op !== 'isNull') {
      body.appendChild(valueInput(c, v, 'v1'));
      if (v.op === 'between') {
        body.appendChild(el('span', 'rn-op', T.value2));
        body.appendChild(valueInput(c, v, 'v2'));
      }
    }
    r.appendChild(lab); r.appendChild(body);
    return r;
  }

  function renderForm() {
    var box = $('rnForm'), shown = 0, first = S.report.dataSources[0];
    if (!box) { return; }
    box.textContent = '';
    if (!first) { box.appendChild(el('p', 'hint', T.noSource)); return; }
    if (first.kind === 'procedure') { box.appendChild(el('p', 'hint', T.procedure)); }
    C.list(S.report).forEach(function (c) {
      if (c.visible === false) { return; }
      shown += 1;
      box.appendChild(condRow(c));
    });
    if (!shown) { box.appendChild(el('p', 'hint', T.noConds)); }
  }

  function collect() {
    var out = [];
    C.list(S.report).forEach(function (c) {
      var v = vals[c.id];
      if (c.visible === false || !v) { return; }
      out.push({ id: c.id, op: v.op, v1: String(v.v1 || ''), v2: String(v.v2 || '') });
    });
    return out;
  }

  function showResult(r) {
    var box = $('rnResult'), wrap = el('div', 'scroll rn-grid'), tb = el('table'), hd = el('tr'), s;
    box.textContent = '';
    if (!r.rows.length) { box.appendChild(el('p', 'hint', T.empty)); }
    else {
      hd.appendChild(el('th', 'ltr', '#'));
      r.columns.forEach(function (c) { hd.appendChild(el('th', 'ltr', c.name)); });
      tb.appendChild(hd);
      r.rows.forEach(function (row, i) {
        var tr = el('tr'), td;
        tr.appendChild(el('td', 'mute ltr', String(i + 1)));
        row.forEach(function (cell) {
          td = el('td', cell === null ? 'mute' : '', cell === null ? '\u2205' : cell);
          td.dir = 'auto';
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      wrap.appendChild(tb); box.appendChild(wrap);
    }
    s = r.rows.length + ' ' + T.rows + '  \u00B7  ' + r.ms + ' ' + T.ms + (r.truncated ? '  \u00B7  ' + T.truncated : '');
    msg(s, false);
    lastMsg = s;
    last = r;
    drawPages();
    applyView();
  }

  function run() {
    var n, payload, first = S.report && S.report.dataSources[0];
    if (busy || !S.report) { return; }
    if (!B || !B.has) { msg(STR.m.offline, true); return; }
    if (!first) { msg(T.noSource, true); return; }
    n = parseInt($('rnMax').value, 10);
    if (isNaN(n) || n < 1) { n = 100; }
    if (n > 500) { n = 500; }
    $('rnMax').value = String(n);
    M.tidy(S.report);
    payload = { report: S.report, values: collect(), maxRows: n };
    busy = true; $('rnRun').disabled = true; msg(T.running);
    B.host('runPreview', payload, 90000).then(function (r) { showResult(r); })
      .catch(function (e) {
        last = null; lastMsg = '';
        $('rnResult').textContent = ''; $('rnPages').textContent = '';
        msg(e.message, true);
      })
      .then(function () { busy = false; $('rnRun').disabled = false; });
  }

  /* physical printing (and PDF through the print dialog) from the A4 pages: the pages
     are moved into a top-level box so only they are printed, the @page rule takes the
     report's own paper size, and everything is put back when the dialog closes */
  function doPrint() {
    var box = $('rnPages'), style, clone, clean;
    if (!box || !box.firstChild || !S.report) { msg(T.noPrint, true); return; }
    style = document.getElementById('rnPrintSize');
    if (!style) { style = document.createElement('style'); style.id = 'rnPrintSize'; document.head.appendChild(style); }
    style.textContent = '@page{size:' + S.report.layout.page.widthMm + 'mm ' + S.report.layout.page.heightMm + 'mm;margin:0}';
    clone = document.createElement('div');
    clone.id = 'rnPrintClone';
    while (box.firstChild) { clone.appendChild(box.firstChild); }
    document.body.appendChild(clone);
    document.body.classList.add('rp-print');
    clean = function () {
      document.body.classList.remove('rp-print');
      while (clone.firstChild) { box.appendChild(clone.firstChild); }
      if (clone.parentNode) { document.body.removeChild(clone); }
      window.removeEventListener('afterprint', clean);
    };
    window.addEventListener('afterprint', clean);
    window.print();
    setTimeout(function () { if (clone.parentNode) { clean(); } }, 120000); /* safety net */
  }

  /* CSV / XLSX of the last run result; the browser download dialog saves it */
  function exportFile(kind) {
    var E = root.RdExport, base;
    if (!E) { msg(T.noRender, true); return; }
    if (!last || !S.report) { msg(T.noExport, true); return; }
    base = String(S.report.header.name || 'Report').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'Report';
    E.download(base + '.' + kind, kind === 'csv' ? E.csv(last) : E.xlsx(last));
  }

  function build() {
    var box = $('runBox'), bar, mx, vb, vp, vg, vz, pgBox, cb, pb, xb, cvb;
    if (!box || box.firstChild) { return; }
    box.appendChild(el('p', 'hint', T.readOnly));
    box.appendChild(el('h3', 'rn-h', T.condTitle));
    box.appendChild(el('div', 'rn-form')).id = 'rnForm';
    bar = el('div', 'row');
    bar.appendChild(el('label', 'dz-lbl', T.maxRows));
    mx = el('input', 'num'); mx.type = 'number'; mx.min = 1; mx.max = 500; mx.value = '100'; mx.id = 'rnMax';
    bar.appendChild(mx);
    bar.appendChild(el('button', 'act', T.run)).id = 'rnRun';
    bar.lastChild.type = 'button'; bar.lastChild.onclick = run;
    bar.appendChild(el('span', '', '')).id = 'rnMsg';
    box.appendChild(bar);
    vb = el('div', 'row');
    vp = el('button', '', T.viewPages); vp.type = 'button'; vp.id = 'rnVPages';
    vp.onclick = function () { view = 'pages'; applyView(); };
    vg = el('button', '', T.viewGrid); vg.type = 'button'; vg.id = 'rnVGrid';
    vg.onclick = function () { view = 'grid'; applyView(); };
    vz = el('select'); vz.id = 'rnZoom'; vz.title = T.zoom;
    [['0.5', '50%'], ['0.75', '75%'], ['1', '100%']].forEach(function (o) {
      var x = el('option', '', o[1]); x.value = o[0]; vz.appendChild(x);
    });
    vz.value = '0.75';
    vz.onchange = function () { var pg = $('rnPages'); if (pg) { pg.style.zoom = vz.value; } };
    vb.appendChild(vp); vb.appendChild(vg); vb.appendChild(vz);
    if (root.RdCharts) {
      cb = el('button', 'act', T.charts); cb.type = 'button';
      cb.onclick = function () { root.RdCharts.open(function () { if (view === 'pages') { drawPages(); } }); };
      vb.appendChild(cb);
    }
    pb = el('button', 'act', T.print); pb.type = 'button'; pb.onclick = doPrint;
    vb.appendChild(pb);
    xb = el('button', 'act', T.xlsx); xb.type = 'button'; xb.onclick = function () { exportFile('xlsx'); };
    vb.appendChild(xb);
    cvb = el('button', 'act', T.csv); cvb.type = 'button'; cvb.onclick = function () { exportFile('csv'); };
    vb.appendChild(cvb);
    box.appendChild(vb);
    box.appendChild(el('div', 'rn-result')).id = 'rnResult';
    pgBox = el('div', 'rp-wrap'); pgBox.id = 'rnPages'; pgBox.style.zoom = '0.75';
    box.appendChild(pgBox);
    applyView();
  }

  /* called by index.html when the tab is opened */
  function show() {
    if (!S.report) { return; }
    build();
    reconcile();
    renderForm();
    if (last) { drawPages(); }
  }

  root.RdRun = { show: show, run: run, getLast: function () { return last; } };
}(window));
