/* Report Designer - developer self test (no host, no database).
   Open index.html#selftest in any browser; index.html loads this file when the
   URL hash is #selftest. It exercises the pure modules (model, aggregates,
   expressions, pagination), the paper rendering with the totals / expression /
   chart wiring, the export writers and a few UI buttons, and prints the result
   into a small panel. Everything is put into the page with textContent only. */
(function (root) {
  'use strict';

  function start() {
    var M = root.RptModel, A = root.RptAgg, X = root.RptExpr, PP = root.RptPaginate,
      R = root.RptRender, C = root.RptCharts, E = root.RdExport, U = root.RdUi;
    var ok = 0, bad = 0, lines = [];

    function t(name, cond) {
      if (cond) { ok += 1; lines.push(['pass', 'PASS ' + name]); }
      else { bad += 1; lines.push(['fail', 'FAIL ' + name]); }
    }
    function eq(name, got, want) { t(name + ' [' + got + ']', got === want); }

    /* ------------------------------------------------------------- model */
    t('modules loaded', !!(M && A && X && PP && R && C && E && U && root.RdD && root.RdRun && root.RdCharts && root.RdExpr));
    var r3 = M.newReport('T3', {});
    eq('new report has 4 bands', r3.layout.bands.length, 4);
    eq('no invented fields', M.allFields(r3).length, 0);
    r3.layout.bands[0].heightMm = 5000;
    M.tidy(r3);
    eq('tidy clamps the band height', r3.layout.bands[0].heightMm, 2000);
    eq('addBand refuses an existing type', M.addBand(r3, 'detail'), null);
    var rf3 = M.addBand(r3, 'reportFooter');
    t('addBand keeps the page order', !!rf3 && r3.layout.bands[4].type === 'reportFooter');

    var r2 = M.newReport('T2', {});
    var dA = M.newDataSource(r2, { name: 'T_A', kind: 'view', columns: [{ name: 'Id' }] });
    var dB = M.newDataSource(r2, { name: 'T_B', kind: 'view', columns: [{ name: 'X' }] });
    M.addDataSource(r2, dA); M.addDataSource(r2, dB);
    var eA = M.newElement('field', 0, 1); eA.binding = '{Fields.Id}';
    var eB = M.newElement('field', 40, 1); eB.binding = '{Fields.T_B.X}';
    M.addElement(r2, r2.layout.bands[2].id, eA);
    M.addElement(r2, r2.layout.bands[2].id, eB);
    M.removeDataSource(r2, dA.id);
    eq('removing the primary rewrites its bindings', eA.binding, '{Fields.T_A.Id}');
    eq('the next source becomes primary', eB.binding, '{Fields.X}');

    /* ----------------------------------------------------- band frame model */
    var fr3 = M.newReport('F', {});
    t('new bands carry no frame key', !fr3.layout.bands.some(function (b) { return b.frame; }));
    fr3.layout.bands[0].frame = { borderMm: 9, borderColor: '#123456' };
    M.tidy(fr3);
    eq('tidy clamps the frame thickness', fr3.layout.bands[0].frame.borderMm, 5);
    fr3.layout.bands[0].frame.borderMm = 0;
    M.tidy(fr3);
    t('tidy drops a zero frame', !fr3.layout.bands[0].frame);
    fr3.layout.bands[0].frame = { borderColor: '#123456' };
    M.tidy(fr3);
    t('tidy drops a frame without a number', !fr3.layout.bands[0].frame);

    /* -------------------------------------------------------- aggregates */
    eq('sum exact', A.compute('sum', ['0.1', '0.2', '0.3']), '0.6');
    eq('sum keeps the column scale', A.compute('sum', ['0.50', '0.50']), '1.00');
    eq('avg', A.compute('avg', ['1', '2']), '1.5');
    eq('count ignores null', A.compute('count', ['a', null, '']), '2');
    eq('persian digits', A.compute('sum', ['\u06F1', '\u06F2']), '3');
    eq('sum empty', A.compute('sum', [null, 'x']), '');
    t('parse refuses non-field aggregates', A.parse('{Sum(1)}') === null && A.parse('{Fields.A}') === null);

    /* -------------------------------------------------------- expressions */
    eq('plus', X.run('{=1+2}', {}).text, '3');
    eq('exact decimals', X.run('{=0.1+0.2}', {}).text, '0.3');
    eq('big integer exact', X.run('{=123456789012345678 * 2}', {}).text, '246913578024691356');
    eq('bad expression is #ERR', X.run('{=1 +}', {}).text, '#ERR');
    eq('prototype names resolve to null', X.run('{=If(IsNull(Fields.constructor), "y", "n")}', { get: function () { return null; }, row: 0 }).text, 'y');
    t('isExpr', X.isExpr('{=1+1}') && !X.isExpr('{Fields.A}') && !X.isExpr('{Sum(Fields.A)}'));
    eq('length limit', X.parse(new Array(100).join('1+')).error.code, 'tooLong');
    t('unknown fields', X.unknownFields(['{Fields.A}', '{Fields.Z}'], ['{Fields.A}']).join() === '{Fields.Z}');

    /* --------------------------------------------- pagination and rendering */
    var rep = M.newReport('SelfTest', {});
    rep.layout.page.heightMm = 60;
    rep.layout.page.margins = { top: 2, right: 2, bottom: 2, left: 2 };
    var dt = rep.layout.bands.filter(function (b) { return b.type === 'detail'; })[0];
    var pfb = rep.layout.bands.filter(function (b) { return b.type === 'pageFooter'; })[0];
    dt.heightMm = 6; pfb.heightMm = 5;
    var fAmt = M.newElement('field', 0, 0); fAmt.binding = '{Fields.Amt}'; dt.elements.push(fAmt);
    var fExp = M.newElement('field', 60, 0); fExp.binding = '{=Fields.Amt * 2}'; dt.elements.push(fExp);
    var fCnt = M.newElement('field', 0, 0); fCnt.binding = '{PageCount()}'; pfb.elements.push(fCnt);
    var fUsr = M.newElement('currentUser', 100, 0); pfb.elements.push(fUsr);
    var rfb = M.addBand(rep, 'reportFooter');
    rfb.heightMm = 45;
    var fSum = M.newElement('field', 0, 0); fSum.binding = '{Sum(Fields.Amt)}'; rfb.elements.push(fSum);

    var res = {
      columns: [{ name: 'Cat' }, { name: 'Amt' }, { name: 'BigId' }],
      rows: [
        ['a', '10.50', '123456789012345678'], ['a', '20.25', '2'], ['b', '5.00', '3'], ['b', '4.75', '4'],
        ['c', '1.00', '5'], ['a', '0.50', '6'], ['b', '2.25', '7'], ['c', '9.00', '8'],
        ['a', '3.50', '9'], ['b', '6.10', '10']
      ]
    };
    rep.charts = [C.normalize({ id: 'c1', type: 'bar', band: 'reportFooter', category: '{Fields.Cat}', value: '{Fields.Amt}', agg: 'sum', xMm: 5, yMm: 2, wMm: 100, hMm: 40 })];
    rfb.frame = { borderMm: 0.3, borderColor: '#123456' };
    /* a vertical line (hMm > wMm) and a page background image */
    var vln = M.newElement('line', 8, 0);
    vln.wMm = 0; vln.hMm = 5; vln.style = { borderMm: 0.5, borderColor: '#010203' };
    dt.elements.push(vln);
    rep.layout.page.background = { image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', mode: 'stretch' };

    var pag = PP.paginate(rep, res);
    eq('pages', pag.total, 4);
    eq('rows on page 1', pag.pages[0].items.filter(function (q) { return q.row >= 0; }).length, 2);
    eq('rows on page 2', pag.pages[1].items.filter(function (q) { return q.row >= 0; }).length, 6);
    t('report header only on page 1', pag.pages[0].items.some(function (q) { return q.band.type === 'reportHeader'; }) &&
      !pag.pages[1].items.some(function (q) { return q.band.type === 'reportHeader'; }));
    t('report footer moved to its own page', pag.pages[3].items.some(function (q) { return q.band.type === 'reportFooter'; }));
    eq('page footer pinned to the bottom', pag.pages[1].items[pag.pages[1].items.length - 1].yMm, 51);

    var box = document.createElement('div');
    var drawn = R.renderAll(box, rep, res, { userName: 'u1' });
    eq('pages drawn', drawn.total, 4);
    var pages = Array.prototype.slice.call(box.children);
    var texts = function (pg) {
      return Array.prototype.slice.call(pg.querySelectorAll('div')).map(function (n) { return n.textContent; });
    };
    /* the page footer band is the last band on every page */
    var footerTexts = function (pg) {
      var bands = pg.querySelectorAll('.rp-band'), fb = bands[bands.length - 1];
      return Array.prototype.map.call(fb ? fb.children : [], function (n) { return n.textContent; });
    };
    t('detail field shows the cell', texts(pages[0]).indexOf('10.50') >= 0);
    t('expression is computed in the detail band', texts(pages[0]).indexOf('21') >= 0);
    t('aggregate in the report footer', texts(pages[3]).indexOf('62.85') >= 0);
    t('PageCount of the first page', footerTexts(pages[0]).indexOf('2') >= 0);
    t('PageCount of the second page', footerTexts(pages[1]).indexOf('6') >= 0);
    t('currentUser from the context', footerTexts(pages[0]).indexOf('u1') >= 0);
    var svgs = box.querySelectorAll('svg');
    eq('chart drawn once, on the footer page', svgs.length, 1);
    t('chart placed inside its band', !!svgs[0].parentNode && svgs[0].parentNode.className === 'rp-band' &&
      svgs[0].style.left === '5mm' && svgs[0].style.top === '2mm');
    var lastBands = pages[3].querySelectorAll('.rp-band');
    t('band frame drawn on paper', lastBands.length === 3 && (lastBands[1].style.border || '').indexOf('0.3mm') === 0 &&
      lastBands[1].style.border.indexOf('rgb(18, 52, 86)') >= 0);
    t('bands without a frame have no border', !(lastBands[0].style.border || ''));
    t('vertical line drawn on paper', (function () {
      var all = pages[0].querySelectorAll('div'), i, s;
      for (i = 0; i < all.length; i += 1) {
        s = all[i].style.borderLeft || '';
        if (s.indexOf('0.5mm') === 0 && s.indexOf('rgb(1, 2, 3)') >= 0 && all[i].style.height === '5mm') { return true; }
      }
      return false;
    }()));
    var bgi = pages[0].querySelector('img.rp-bg');
    t('background image under the bands', !!bgi && bgi.src.indexOf('data:image/png') === 0 &&
      bgi.style.width === '100%' && pages[0].firstChild === bgi);

    /* ------------------------------------------------------------- charts */
    var data = C.compute(rep.charts[0], rep, res);
    eq('chart groups in order of first appearance', data.labels.join('|'), 'a|b|c');
    eq('chart group sum is exact', data.values[1], '18.10');
    t('normalize clamps', C.normalize({ type: 'bar', wMm: 99999, hMm: 1, maxCategories: 999 }).wMm === 1000 &&
      C.normalize({ type: 'bar', wMm: 99999, hMm: 1, maxCategories: 999 }).maxCategories === 50);
    eq('validate wants a category', C.validate({ type: 'pie', agg: 'count' }).join('|'), 'category');
    var svgEl = C.draw(C.normalize({ type: 'pie', band: 'reportFooter', category: '{Fields.Cat}', value: '{Fields.Amt}', agg: 'sum', xMm: 0, yMm: 0, wMm: 80, hMm: 50 }), data);
    t('draw returns an svg sized in mm', svgEl.tagName.toLowerCase() === 'svg' && svgEl.getAttribute('width') === '80mm');

    /* ------------------------------------------------------------ exports */
    var enc = new TextEncoder();
    eq('crc32 check value', E.crc32(enc.encode('123456789')), 0xCBF43926);
    eq('crc32 hello', E.crc32(enc.encode('hello')), 0x3610A686);
    eq('csv text', E.csvText({ columns: [{ name: 'A' }, { name: 'B' }], rows: [['x,y', null], ['1', '2']] }),
      'A,B\r\n"x,y",\r\n1,2\r\n');
    var z = E.zip([{ name: 'a.txt', data: enc.encode('hello') }]);
    t('zip local header', z[0] === 0x50 && z[1] === 0x4B && z[2] === 0x03 && z[3] === 0x04);
    t('zip crc in the local header', (z[14] | (z[15] << 8) | (z[16] << 16) | (z[17] << 24)) === 0x3610A686);
    var eocd = z.length - 22;
    t('zip end of central directory', z[eocd] === 0x50 && z[eocd + 1] === 0x4B && z[eocd + 2] === 0x05 && z[eocd + 3] === 0x06);
    eq('zip entry count', z[eocd + 10], 1);
    eq('zip central directory offset', (z[eocd + 16] | (z[eocd + 17] << 8) | (z[eocd + 18] << 16) | (z[eocd + 19] << 24)), 40);
    var sx = E.sheetXml({ columns: [{ name: 'N' }], rows: [['123456789012345678'], ['3.5']] }, 'S');
    t('xlsx sheet is right-to-left', sx.indexOf('rightToLeft="1"') >= 0);
    t('xlsx keeps a long id as text', sx.indexOf('<v>123456789012345678</v>') < 0 && sx.indexOf('123456789012345678</t>') >= 0);
    t('xlsx small number as a number cell', sx.indexOf('<v>3.5</v>') >= 0);
    t('xlsx escapes markup', E.sheetXml({ columns: [{ name: 'A' }], rows: [['<b>&']] }).indexOf('&lt;b&gt;&amp;') >= 0);

    /* ---------------------------------------------------------------- UI */
    t('expression editor is wired', typeof root.RdExpr.open === 'function' && typeof root.RdRun.getLast === 'function');
    var live = root.RdD.S.report;
    var lf = M.newElement('field', 0, 1);
    M.addElement(live, live.layout.bands.filter(function (b) { return b.type === 'detail'; })[0].id, lf);
    root.RdD.select('element', lf.id);
    var propBox = document.getElementById('dzProps');
    t('field props offer the expression editor', !!propBox && Array.prototype.some.call(propBox.querySelectorAll('button'),
      function (b) { return b.textContent.indexOf('\u0648\u06CC\u0631\u0627\u06CC\u0634\u06AF\u0631 \u0639\u0628\u0627\u0631\u062A') >= 0; }));
    root.RdD.select('report');
    t('report props offer the chart manager', Array.prototype.some.call(propBox.querySelectorAll('button'),
      function (b) { return b.textContent.indexOf('\u0646\u0645\u0648\u062F\u0627\u0631\u0647\u0627') >= 0; }));
    document.getElementById('t-run').click();
    t('run tab opens', document.getElementById('p-run').classList.contains('on'));
    t('print and export buttons exist', !!document.getElementById('rnPages') &&
      Array.prototype.some.call(document.querySelectorAll('#runBox button'), function (b) { return b.textContent.indexOf('CSV') >= 0; }) &&
      Array.prototype.some.call(document.querySelectorAll('#runBox button'), function (b) { return b.textContent.indexOf('Excel') >= 0; }) &&
      Array.prototype.some.call(document.querySelectorAll('#runBox button'), function (b) { return b.textContent.indexOf('\u0686\u0627\u067E') >= 0; }));
    document.getElementById('t-design').click();

    /* chart manager dialog opens and closes (also tests the modal onClose hook) */
    var closed = false;
    root.RdCharts.open(function () { closed = true; });
    var ov = document.querySelector('.dz-ov');
    t('chart manager opens', !!ov && !!ov.querySelector('.cp-list'));
    var closeBtn = ov ? Array.prototype.filter.call(ov.querySelectorAll('.dz-mbar button'),
      function (b) { return b.textContent === '\u0628\u0633\u062A\u0646'; })[0] : null;
    if (closeBtn) { closeBtn.click(); }
    t('chart manager closes and reports back', closed && !document.querySelector('.dz-ov'));

    /* band frame on the design canvas */
    var liveDt = live.layout.bands.filter(function (b) { return b.type === 'detail'; })[0];
    liveDt.frame = { borderMm: 0.5, borderColor: '#010203' };
    root.RdD.renderCanvas();
    var fbNode = document.querySelector('[data-band="' + liveDt.id + '"]');
    t('band frame drawn on the canvas', !!fbNode && fbNode.style.border.indexOf('px solid') >= 0 &&
      fbNode.style.border.indexOf('rgb(1, 2, 3)') >= 0);
    delete liveDt.frame;
    root.RdD.renderCanvas();

    /* page background on the design canvas */
    live.layout.page.background = { image: 'data:image/png;base64,iVBORw0KGgo=', mode: 'center' };
    root.RdD.renderCanvas();
    t('background shown on the canvas', (document.getElementById('dzSheet').style.backgroundImage || '').indexOf('data:image/png') >= 0 &&
      document.getElementById('dzSheet').style.backgroundSize === 'auto');
    delete live.layout.page.background;
    root.RdD.renderCanvas();
    t('background cleared from the canvas', !(document.getElementById('dzSheet').style.backgroundImage || ''));

    /* the line direction control swaps width and height */
    var lEl = M.newElement('line', 4, 1);
    M.addElement(live, liveDt.id, lEl);
    root.RdD.select('element', lEl.id);
    var dirSel = document.querySelector('#dzProps select');
    t('line props offer the direction select', !!dirSel && dirSel.value === 'false');
    liveDt.elements = liveDt.elements.filter(function (e) { return e.id !== lEl.id; });
    root.RdD.select('report');

    /* ------------------------------------------------------------ summary */
    var panel = document.createElement('div');
    panel.className = 'st-box';
    var h = document.createElement('h3');
    h.textContent = 'designerSelfTest: ' + ok + ' passed, ' + bad + ' failed';
    if (bad) { h.className = 'fail'; } else { h.className = 'pass'; }
    panel.appendChild(h);
    lines.forEach(function (q) {
      var d = document.createElement('div');
      d.className = 'st-line ' + q[0];
      d.textContent = q[1];
      panel.appendChild(d);
    });
    var close = document.createElement('button');
    close.className = 'del';
    close.type = 'button';
    close.textContent = '\u0628\u0633\u062A\u0646';
    close.onclick = function () { if (panel.parentNode) { panel.parentNode.removeChild(panel); } };
    panel.appendChild(close);
    document.body.appendChild(panel);
    root.RdSelfTest = { passed: ok, failed: bad };
    console.log('designerSelfTest: ' + ok + ' passed, ' + bad + ' failed');
  }

  if (document.readyState === 'complete') { start(); }
  else { root.addEventListener('load', start); }
}(window));
