/* Report Designer - charts (Phase 5b). Bar, line and pie charts drawn as inline SVG from the
   rows of a test run. A chart is stored in the report's top-level `charts` array (the host keeps
   that array as it is and checks only its size), so no Delphi change is needed:
     {id, type:'bar'|'line'|'pie', title, band:'reportHeader'|'reportFooter', xMm, yMm, wMm, hMm,
      category:'{Fields.X}', value:'{Fields.Y}' or '', agg:'sum'|'count'|'avg'|'min'|'max', maxCategories}
   One bar / point / slice per distinct category value (in order of first appearance); the value is
   the aggregate (aggregate.js, exact decimals) of the value field over the rows of that category.
   Count without a value field counts the rows. Text goes in with textContent only. */
(function (root) {
  'use strict';

  var TYPES = ['bar', 'line', 'pie'];
  var BANDS = ['reportHeader', 'reportFooter'];
  var AGGS = ['sum', 'count', 'avg', 'min', 'max'];
  var MAX_CHARTS = 20, MAX_CATS = 50;
  var PALETTE = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#84cc16', '#ec4899'];
  var NS = 'http://www.w3.org/2000/svg';

  function round2(n) { return Math.round(n * 100) / 100; }
  function clamp(n, lo, hi) { n = Number(n); if (!isFinite(n)) { n = lo; } return n < lo ? lo : (n > hi ? hi : n); }

  function newChart(report) {
    var cw = 190;
    try { cw = root.RptModel.contentWidth(report); } catch (e) { cw = 190; }
    return {
      id: root.RptModel.uid('c'), type: 'bar', title: '', band: 'reportFooter',
      xMm: 0, yMm: 1, wMm: round2(Math.min(cw, 120)), hMm: 60,
      category: '', value: '', agg: 'sum', maxCategories: 20
    };
  }

  /* clamps and defaults; returns a new object that keeps only the known keys */
  function normalize(c) {
    c = c || {};
    return {
      id: /^[A-Za-z0-9_-]{1,40}$/.test(String(c.id || '')) ? String(c.id) : root.RptModel.uid('c'),
      type: TYPES.indexOf(c.type) >= 0 ? c.type : 'bar',
      title: String(c.title || '').slice(0, 120),
      band: BANDS.indexOf(c.band) >= 0 ? c.band : 'reportFooter',
      xMm: round2(clamp(c.xMm, 0, 2000)), yMm: round2(clamp(c.yMm, 0, 2000)),
      wMm: round2(clamp(c.wMm, 20, 1000)), hMm: round2(clamp(c.hMm, 15, 1000)),
      category: String(c.category || '').slice(0, 200), value: String(c.value || '').slice(0, 200),
      agg: AGGS.indexOf(c.agg) >= 0 ? c.agg : 'sum',
      maxCategories: Math.round(clamp(c.maxCategories === undefined ? 20 : c.maxCategories, 1, MAX_CATS))
    };
  }

  /* [] when fine, else codes: category, value */
  function validate(c) {
    var out = [];
    if (!c.category) { out.push('category'); }
    if (!c.value && c.agg !== 'count') { out.push('value'); }
    return out;
  }

  function asciiDigits(s) {
    return String(s).replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); });
  }
  function numOf(text) {
    var v = Number(asciiDigits(text === null || text === undefined ? '' : text).trim());
    return isFinite(v) ? v : 0;
  }

  /* -> {labels:[text], values:[text], nums:[number], cut:bool, empty:bool} */
  function compute(chart, report, result) {
    var R = root.RptRender, A = root.RptAgg, get, groups = [], map = Object.create(null), i, g, key, lab, cut = false, max;
    var out = { labels: [], values: [], nums: [], cut: false, empty: true };
    if (!result || !result.rows || !result.rows.length || !R || !A || !chart.category) { return out; }
    if (!chart.value && chart.agg !== 'count') { return out; }
    max = Math.max(1, Math.min(MAX_CATS, chart.maxCategories || 20));
    get = R.makeGetter(report, result);
    for (i = 0; i < result.rows.length; i += 1) {
      lab = get(chart.category, i);
      key = lab === null ? '\u0000' : '#' + lab;
      g = map[key];
      if (!g) {
        if (groups.length >= max) { cut = true; continue; }
        g = { label: lab === null ? '' : lab, vals: [] };
        map[key] = g; groups.push(g);
      }
      g.vals.push(chart.value ? get(chart.value, i) : 'x');
    }
    groups.forEach(function (q) {
      var txt = A.compute(chart.agg, q.vals);
      out.labels.push(q.label); out.values.push(txt); out.nums.push(numOf(txt));
    });
    out.cut = cut; out.empty = !groups.length;
    return out;
  }

  /* ---------------------------------------------------------------- drawing */
  function s(parent, tag, attrs, text) {
    var n = document.createElementNS(NS, tag), k;
    for (k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) { n.setAttribute(k, String(attrs[k])); } }
    if (text !== undefined && text !== null) { n.textContent = text; }
    if (parent) { parent.appendChild(n); }
    return n;
  }
  function fmt(v) {
    var a = Math.abs(v);
    if (a >= 1e12) { return v.toExponential(1); }
    return v.toLocaleString('en-US', { maximumFractionDigits: a < 10 ? 2 : (a < 1000 ? 1 : 0) });
  }
  function shorten(t, n) { t = String(t); return t.length > n ? t.slice(0, n - 1) + '\u2026' : t; }
  function niceStep(range) {
    var raw = range / 5, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    return (f <= 1 ? 1 : (f <= 2 ? 2 : (f <= 5 ? 5 : 10))) * p;
  }
  function label(parent, x, y, text, o) {
    var t = s(parent, 'text', {
      x: x, y: y, 'font-size': o.fs || 8, fill: o.fill || '#111', 'text-anchor': o.anchor || 'middle',
      style: 'unicode-bidi:plaintext;' + (o.bold ? 'font-weight:bold;' : '')
    }, text);
    if (o.rot) { t.setAttribute('transform', 'rotate(' + o.rot + ' ' + x + ' ' + y + ')'); }
    return t;
  }

  /* returns an <svg> element sized in millimetres (viewBox = 4 units per mm) */
  function draw(chart, data) {
    var W = round2(chart.wMm * 4), H = round2(chart.hMm * 4), svg, top = chart.title ? 26 : 10, n = data.nums.length,
      x0, x1, y0, y1, min, max, step, v, yv, ticks, i, pw, bw, bwid, base, cx, lx, d, pts, rot;
    svg = s(null, 'svg', {
      viewBox: '0 0 ' + W + ' ' + H, width: chart.wMm + 'mm', height: chart.hMm + 'mm',
      style: 'display:block;font-family:Shabnam,Tahoma,"Segoe UI",sans-serif;background:#fff'
    });
    if (chart.title) { label(svg, W / 2, 16, chart.title, { fs: 11, bold: true }); }
    if (data.empty || !n) {
      label(svg, W / 2, H / 2, '\u0628\u062F\u0648\u0646 \u062F\u0627\u062F\u0647', { fs: 10, fill: '#6b7280' });
      return svg;
    }
    if (chart.type === 'pie') { drawPie(svg, chart, data, W, H, top); return svg; }

    min = 0; max = 0;
    data.nums.forEach(function (q) { if (q < min) { min = q; } if (q > max) { max = q; } });
    if (max === min) { max = min + 1; }
    step = niceStep(max - min);
    min = Math.floor(min / step) * step; max = Math.ceil(max / step) * step;
    rot = n > 6;
    x0 = 52; x1 = W - 10; y0 = top + 8; y1 = H - (rot ? 52 : 30);
    if (y1 - y0 < 20) { y1 = y0 + 20; }
    function Y(val) { return y1 - (val - min) / (max - min) * (y1 - y0); }
    for (v = min; v <= max + step / 1e6; v += step) {
      yv = Y(v);
      s(svg, 'line', { x1: x0, y1: yv, x2: x1, y2: yv, stroke: '#e5e7eb', 'stroke-width': 0.5 });
      label(svg, x0 - 4, yv + 3, fmt(round2(v)), { fs: 8, anchor: 'end', fill: '#374151' });
    }
    s(svg, 'line', { x1: x0, y1: y0, x2: x0, y2: y1, stroke: '#6b7280', 'stroke-width': 0.8 });
    s(svg, 'line', { x1: x0, y1: Y(0), x2: x1, y2: Y(0), stroke: '#6b7280', 'stroke-width': 0.8 });
    pw = x1 - x0; bw = pw / n; bwid = Math.min(bw * 0.7, 48); base = Y(0);
    pts = [];
    data.nums.forEach(function (val, idx) {
      cx = x0 + bw * idx + bw / 2;
      if (chart.type === 'line') {
        pts.push(cx + ',' + round2(Y(val)));
      } else {
        s(svg, 'rect', {
          x: round2(cx - bwid / 2), y: round2(Math.min(Y(val), base)), width: round2(bwid),
          height: round2(Math.max(0.5, Math.abs(base - Y(val)))), fill: PALETTE[0]
        });
      }
      if (n <= 12) {
        label(svg, cx, round2(val >= 0 ? Y(val) - 3 : Y(val) + 10), data.values[idx] === '' ? '' : fmt(val), { fs: 7.5, fill: '#111' });
      }
      lx = rot ? { rot: -40, anchor: 'end' } : {};
      label(svg, cx, y1 + (rot ? 10 : 12), shorten(data.labels[idx], rot ? 14 : 10), { fs: 8, anchor: lx.anchor, rot: lx.rot });
    });
    if (chart.type === 'line') {
      s(svg, 'polyline', { points: pts.join(' '), fill: 'none', stroke: PALETTE[0], 'stroke-width': 1.6, 'stroke-linejoin': 'round' });
      pts.forEach(function (pt) {
        var xy = pt.split(',');
        s(svg, 'circle', { cx: xy[0], cy: xy[1], r: 2.2, fill: PALETTE[0] });
      });
    }
    if (data.cut) { label(svg, W - 8, H - 4, '\u2026', { fs: 9, anchor: 'end', fill: '#6b7280' }); }
    return svg;
  }

  function drawPie(svg, chart, data, W, H, top) {
    var pos = [], total = 0, i, r, cx, cy, a0, a1, x1, y1, x2, y2, ang, ly, lx, shown;
    data.nums.forEach(function (q, idx) { if (q > 0) { pos.push({ v: q, label: data.labels[idx], idx: idx }); total += q; } });
    if (!pos.length) {
      label(svg, W / 2, H / 2, '\u0628\u062F\u0648\u0646 \u062F\u0627\u062F\u0647', { fs: 10, fill: '#6b7280' });
      return;
    }
    r = Math.max(10, Math.min((W * 0.58) / 2 - 8, (H - top - 10) / 2));
    cx = 8 + r; cy = top + (H - top) / 2;
    a0 = -Math.PI / 2;
    pos.forEach(function (q, k) {
      var color = PALETTE[k % PALETTE.length];
      ang = q.v / total * Math.PI * 2;
      if (pos.length === 1) {
        s(svg, 'circle', { cx: round2(cx), cy: round2(cy), r: round2(r), fill: color });
      } else {
        a1 = a0 + ang;
        x1 = cx + r * Math.cos(a0); y1 = cy + r * Math.sin(a0);
        x2 = cx + r * Math.cos(a1); y2 = cy + r * Math.sin(a1);
        s(svg, 'path', {
          d: 'M ' + round2(cx) + ' ' + round2(cy) + ' L ' + round2(x1) + ' ' + round2(y1) + ' A ' + round2(r) + ' ' + round2(r) +
            ' 0 ' + (ang > Math.PI ? 1 : 0) + ' 1 ' + round2(x2) + ' ' + round2(y2) + ' Z',
          fill: color, stroke: '#fff', 'stroke-width': 1
        });
        a0 = a1;
      }
    });
    shown = Math.min(pos.length, 14);
    lx = cx + r + 14; ly = top + 6;
    for (i = 0; i < shown; i += 1) {
      s(svg, 'rect', { x: lx, y: ly + i * 13 - 7, width: 8, height: 8, fill: PALETTE[i % PALETTE.length] });
      label(svg, lx + 12, ly + i * 13, shorten(pos[i].label === '' ? '-' : pos[i].label, 18) + '  ' +
        (Math.round(pos[i].v / total * 1000) / 10) + '%', { fs: 8, anchor: 'start' });
    }
  }

  root.RptCharts = {
    TYPES: TYPES, BANDS: BANDS, AGGS: AGGS, MAX_CHARTS: MAX_CHARTS, MAX_CATS: MAX_CATS, PALETTE: PALETTE,
    newChart: newChart, normalize: normalize, validate: validate, compute: compute, draw: draw
  };
}(typeof window !== 'undefined' ? window : globalThis));
