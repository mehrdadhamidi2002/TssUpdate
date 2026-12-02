/* Report Designer - own pagination (Phase 4a). Pure functions, no DOM, no host calls.
   Spec: memory-bank\ReportDesigner-MasterPrompt.md section 8 (own rendering engine).
   Input : a report (RptModel shape, units are millimetres) and a run result
           {columns:[{name}], rows:[[cell...]]} from the host action runPreview.
   Output: {pages:[{number, items:[{band, yMm, row}]}], total, capped}
           row = index into result.rows for a detail band, otherwise -1.
   Order on a page, top to bottom: reportHeader (first page only), pageHeader,
   detail bands (one per row), reportFooter (after the last row, moved to a new page
   when it does not fit). pageFooter is pinned to the bottom of the printable area. */
(function (root) {
  'use strict';

  var MAX_PAGES = 200;

  function findBand(report, type) {
    var bands = report.layout.bands, i;
    for (i = 0; i < bands.length; i += 1) { if (bands[i].type === type) { return bands[i]; } }
    return null;
  }
  function h(b) { return b ? Math.max(0, Number(b.heightMm) || 0) : 0; }
  function r2(n) { return Math.round(n * 100) / 100; }

  function paginate(report, result) {
    var page = report.layout.page,
      printable = r2(page.heightMm - page.margins.top - page.margins.bottom),
      rh = findBand(report, 'reportHeader'), ph = findBand(report, 'pageHeader'),
      dt = findBand(report, 'detail'), pf = findBand(report, 'pageFooter'),
      rf = findBand(report, 'reportFooter'),
      rows = (result && result.rows) ? result.rows.length : 0,
      pages = [], cur = null, y = 0, i, capped = false, bodyLimit;

    bodyLimit = r2(printable - h(pf));

    function startPage() {
      var p;
      if (pages.length >= MAX_PAGES) { capped = true; return false; }
      p = { number: pages.length + 1, items: [] };
      pages.push(p);
      cur = p; y = 0;
      if (pages.length === 1 && rh) { cur.items.push({ band: rh, yMm: y, row: -1 }); y = r2(y + h(rh)); }
      if (ph) { cur.items.push({ band: ph, yMm: y, row: -1 }); y = r2(y + h(ph)); }
      return true;
    }

    if (!startPage()) { return { pages: pages, total: pages.length, capped: capped }; }

    function hasRows() { return cur.items.some(function (q) { return q.row >= 0; }); }

    if (dt) {
      for (i = 0; i < rows; i += 1) {
        /* a new page only when this page already holds a row: a detail band taller
           than the page body is still placed (one per page), so there is no endless loop */
        if (y + h(dt) > bodyLimit + 0.001 && hasRows()) {
          if (!startPage()) { break; }
        }
        cur.items.push({ band: dt, yMm: y, row: i });
        y = r2(y + h(dt));
      }
    }

    if (rf && !capped) {
      if (y + h(rf) > bodyLimit + 0.001 && hasRows()) { startPage(); }
      if (!capped) {
        cur.items.push({ band: rf, yMm: y, row: -1 });
        y = r2(y + h(rf));
      }
    }

    if (pf) {
      pages.forEach(function (p) {
        p.items.push({ band: pf, yMm: r2(printable - h(pf)), row: -1 });
      });
    }
    return { pages: pages, total: pages.length, capped: capped };
  }

  root.RptPaginate = { paginate: paginate, MAX_PAGES: MAX_PAGES };
}(typeof window !== 'undefined' ? window : globalThis));
