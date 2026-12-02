/* Report Designer - own page renderer (Phase 4a + 4d/4e/4f). Draws the pages made
   by paginator.js as plain DOM boxes in millimetres, so the preview looks like the
   paper. Text goes in with textContent only (a cell value can never become markup).
   Field bindings: {Fields.Col}, {Fields.Alias.Col}, {Fields.[Col Name]} (only the first
   data source is executed by the host, so a binding of another source is drawn empty);
   aggregate bindings {Sum(...)}/{PageSum(...)} (aggregate.js) outside the detail bands;
   expressions {=...} (expr.js) in any band; the report's charts (charts.js) are drawn
   inside their reportHeader/reportFooter band. */
(function (root) {
  'use strict';

  function mm(n) { return (Math.round(Number(n) * 100) / 100) + 'mm'; }

  /* "{Fields.Alias.[Col Name]}" -> {alias, col} or null */
  function parseBinding(b) {
    var m = /^\{Fields\.(.+)\}$/.exec(String(b || '')), s, alias = '', col;
    if (!m) { return null; }
    s = m[1];
    if (s.charAt(0) === '[') {
      col = s.slice(1, s.indexOf(']') < 0 ? s.length : s.indexOf(']'));
    } else {
      var dot = s.indexOf('.');
      if (dot >= 0) { alias = s.slice(0, dot); s = s.slice(dot + 1); }
      col = s.charAt(0) === '[' ? s.slice(1, s.length - (s.charAt(s.length - 1) === ']' ? 1 : 0)) : s;
    }
    return { alias: alias, col: col };
  }

  /* raw getter: the cell text, or null for NULL / unresolved binding / missing row */
  function makeGetter(report, result) {
    var idx = {}, first = report.dataSources && report.dataSources[0];
    if (result && result.columns) {
      result.columns.forEach(function (c, i) { idx[String(c.name).toLowerCase()] = i; });
    }
    return function (binding, row) {
      var p = parseBinding(binding), i, v;
      if (!p || !result || !result.rows[row]) { return null; }
      if (p.alias && (!first || String(first.alias).toLowerCase() !== p.alias.toLowerCase())) { return null; }
      i = idx[p.col.toLowerCase()];
      if (i === undefined) { return null; }
      v = result.rows[row][i];
      return v === null || v === undefined ? null : String(v);
    };
  }

  function makeResolver(report, result) {
    var get = makeGetter(report, result);
    return function (binding, row) {
      var v = get(binding, row);
      return v === null ? '' : v;
    };
  }

  /* value of an aggregate binding ({Sum(Fields.X)}, {PageCount()} ...) or null when the
     binding is not an aggregate. rowsOnPage = row indexes of the current page. */
  function aggregateValue(agg, get, nRows, rowsOnPage) {
    var rows = [], i, vals = [];
    if (agg.page) { rows = rowsOnPage; } else { for (i = 0; i < nRows; i += 1) { rows.push(i); } }
    if (!agg.ref) { return String(rows.length); }
    rows.forEach(function (r) { vals.push(get(agg.ref, r)); });
    return root.RptAgg.compute(agg.fn, vals);
  }

  function dateText() {
    var d = new Date();
    try { return d.toLocaleDateString('fa-IR-u-ca-persian'); } catch (e) { return d.toISOString().slice(0, 10); }
  }

  function drawElement(parent, e, text) {
    var n = document.createElement('div'), s = e.style || {}, img;
    n.style.position = 'absolute';
    n.style.left = mm(e.xMm); n.style.top = mm(e.yMm);
    n.style.width = mm(e.wMm);
    n.style.boxSizing = 'border-box';
    if (e.type === 'line') {
      if (e.hMm > e.wMm) {
        /* vertical line: the element's height is the length (2026-12-02) */
        n.style.width = '0';
        n.style.height = mm(e.hMm);
        n.style.borderLeft = mm(s.borderMm || 0.3) + ' solid ' + (s.borderColor || '#000');
      } else {
        n.style.height = '0';
        n.style.borderTop = mm(s.borderMm || 0.3) + ' solid ' + (s.borderColor || '#000');
      }
    } else if (e.type === 'rect') {
      n.style.height = mm(e.hMm);
      n.style.border = mm(s.borderMm || 0.3) + ' solid ' + (s.borderColor || '#000');
      if (s.fill) { n.style.background = s.fill; }
    } else if (e.type === 'image') {
      n.style.height = mm(e.hMm);
      n.style.overflow = 'hidden';
      if (s.borderMm > 0) { n.style.border = mm(s.borderMm) + ' solid ' + (s.borderColor || '#000'); }
      if (e.image && typeof e.image.data === 'string' && e.image.data.indexOf('data:image/') === 0) {
        img = document.createElement('img');
        img.src = e.image.data;
        img.alt = '';
        img.className = 'rp-img';
        img.style.cssText = 'display:block;width:100%;height:100%;object-fit:' + (e.image.mode === 'stretch' ? 'fill' : 'contain');
        n.appendChild(img);
      }
    } else {
      n.style.height = mm(e.hMm);
      n.style.overflow = 'hidden';
      n.style.whiteSpace = 'nowrap';
      n.style.textOverflow = 'ellipsis';
      n.style.fontSize = (s.fontSize || 10) + 'pt';
      n.style.lineHeight = mm(Math.max(e.hMm, 1));
      if (s.bold) { n.style.fontWeight = 'bold'; }
      if (s.italic) { n.style.fontStyle = 'italic'; }
      n.dir = e.direction === 'ltr' ? 'ltr' : 'rtl';
      n.style.textAlign = s.align === 'center' ? 'center' : (s.align === 'end' ? 'end' : 'start');
      n.textContent = text;
    }
    parent.appendChild(n);
  }

  /* the report's charts sit inside one band type (reportHeader/reportFooter);
     each chart is drawn once, on every page where that band appears */
  function drawCharts(bandDiv, bandType, report, result) {
    var list = report.charts, i, c, svg;
    if (!list || !list.length || !root.RptCharts) { return; }
    for (i = 0; i < list.length; i += 1) {
      c = list[i];
      if (c.band !== bandType) { continue; }
      svg = root.RptCharts.draw(c, root.RptCharts.compute(c, report, result));
      svg.style.position = 'absolute';
      svg.style.left = mm(c.xMm); svg.style.top = mm(c.yMm);
      bandDiv.appendChild(svg);
    }
  }

  /* one page -> a div of the paper size with the content area inside the margins */
  function renderPage(report, pg, total, result, ctx) {
    var P = report.layout.page, paper = document.createElement('div'), area = document.createElement('div'),
      resolve = makeResolver(report, result), get = makeGetter(report, result),
      nRows = result && result.rows ? result.rows.length : 0, rowsOnPage = [];
    pg.items.forEach(function (it) {
      if (it.row >= 0) { rowsOnPage.push(it.row); }
    });
    /* the optional page background image sits under the bands: preview and
       print carry the scanned ready-made form the fields are placed on */
    if (P.background && P.background.image) {
      var bgi = document.createElement('img');
      bgi.src = P.background.image;
      bgi.className = 'rp-bg';
      if (P.background.mode === 'center') {
        bgi.style.left = '50%';
        bgi.style.top = '50%';
        bgi.style.transform = 'translate(-50%,-50%)';
        bgi.style.maxWidth = '100%';
        bgi.style.maxHeight = '100%';
      } else {
        bgi.style.left = '0';
        bgi.style.top = '0';
        bgi.style.width = '100%';
        bgi.style.height = '100%';
      }
      paper.appendChild(bgi);
    }
    paper.className = 'rp-page';
    paper.style.width = mm(P.widthMm); paper.style.height = mm(P.heightMm);
    area.className = 'rp-area';
    area.style.left = mm(P.margins.left); area.style.top = mm(P.margins.top);
    area.style.width = mm(P.widthMm - P.margins.left - P.margins.right);
    area.style.height = mm(P.heightMm - P.margins.top - P.margins.bottom);
    pg.items.forEach(function (it) {
      var b = document.createElement('div');
      b.className = 'rp-band';
      b.style.top = mm(it.yMm); b.style.height = mm(it.band.heightMm);
      if (it.band.frame && Number(it.band.frame.borderMm) > 0) {
        b.style.border = mm(it.band.frame.borderMm) + ' solid ' + (it.band.frame.borderColor || '#000000');
        b.style.boxSizing = 'border-box';
      }
      it.band.elements.forEach(function (e) {
        var t = '', agg, ec;
        if (e.type === 'label') { t = e.text || ''; }
        else if (e.type === 'field') {
          agg = root.RptAgg ? root.RptAgg.parse(e.binding) : null;
          if (agg) { t = it.row >= 0 ? '' : aggregateValue(agg, get, nRows, rowsOnPage); }
          else if (root.RptExpr && root.RptExpr.isExpr(e.binding)) {
            /* an expression may be used in any band: fields need a row, the
               aggregates and the global names work everywhere */
            ec = { row: it.row, page: pg.number, pages: total, today: dateText(),
              user: (ctx && ctx.userName) || '',
              get: get,
              aggregate: function (fn, page, ref) {
                return aggregateValue({ fn: fn, page: page, ref: ref }, get, nRows, rowsOnPage);
              } };
            t = root.RptExpr.run(e.binding, ec).text;
          }
          else { t = it.row >= 0 ? resolve(e.binding, it.row) : ''; }
        }
        else if (e.type === 'pageNumber') { t = pg.number + ' / ' + total; }
        else if (e.type === 'printDate') { t = dateText(); }
        else if (e.type === 'currentUser') { t = (ctx && ctx.userName) || ''; }
        drawElement(b, e, t);
      });
      drawCharts(b, it.band.type, report, result);
      area.appendChild(b);
    });
    paper.appendChild(area);
    return paper;
  }

  /* all pages into box; returns the number of pages drawn */
  function renderAll(box, report, result, ctx) {
    var pag = root.RptPaginate.paginate(report, result);
    box.textContent = '';
    pag.pages.forEach(function (pg) { box.appendChild(renderPage(report, pg, pag.total, result, ctx)); });
    return pag;
  }

  root.RptRender = { renderAll: renderAll, renderPage: renderPage, parseBinding: parseBinding, makeResolver: makeResolver,
    makeGetter: makeGetter, aggregateValue: aggregateValue };
}(typeof window !== 'undefined' ? window : globalThis));
