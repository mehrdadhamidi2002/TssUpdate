/* Report Designer - canvas, toolbar, drafts (Phase 2a). Model: rptModel.js.
   Properties panel: designerProps.js. The host actions used here are
   listDrafts / loadReport / saveReport (see uReportDesignerHost.pas). */
(function (root) {
  'use strict';

  var M = root.RptModel, U = root.RdUi, STR = U.STR, el = U.el;
  var B = root.RdBridge || {
    has: false, say: function () {}, log: function () {},
    host: function () { return Promise.reject(new Error(STR.m.offline)); }
  };
  var PX = 96 / 25.4;
  var S = {
    report: null, file: '', version: 0, sel: { kind: 'report' }, tool: null,
    zoom: 1, snap: 1, hist: new M.History(100), cleanSnap: '', busy: false,
    multi: null, clip: null, showGrid: false
  };
  var D = { S: S };
  var drag = null;

  function $(id) { return document.getElementById(id); }
  function sc() { return PX * S.zoom; }
  function mmPx(v) { return (v * sc()).toFixed(2) + 'px'; }
  function snapV(v) { return S.snap > 0 ? M.round2(Math.round(v / S.snap) * S.snap) : M.round2(v); }
  function isDirty() { return !!S.report && JSON.stringify(S.report) !== S.cleanSnap; }
  function selEl() { return S.sel.kind === 'element' ? M.locate(S.report, S.sel.id) : null; }
  function selBand() { return S.sel.kind === 'band' ? M.locateBand(S.report, S.sel.id) : null; }
  /* ---- multi-selection (2026-12-02): S.sel stays the PRIMARY element; S.multi {primary, ids}
     lists the others and is valid only while it belongs to the current primary and every
     member sits in the same band (so a stale S.multi can never select the wrong thing) ---- */
  function selIds() {
    var m = S.multi, out = [], f, g, i;
    if (!S.report || S.sel.kind !== 'element') { return out; }
    f = M.locate(S.report, S.sel.id);
    if (!f) { return out; }
    out.push(S.sel.id);
    if (m && m.primary === S.sel.id) {
      for (i = 0; i < m.ids.length; i += 1) {
        if (out.indexOf(m.ids[i]) >= 0) { continue; }
        g = M.locate(S.report, m.ids[i]);
        if (g && g.band.id === f.band.id) { out.push(m.ids[i]); }
      }
    }
    return out;
  }
  function isSelected(id) { return selIds().indexOf(id) >= 0; }
  function setSelIds(ids, primary) {
    S.sel = { kind: 'element', id: primary };
    S.multi = { primary: primary, ids: ids.slice() };
  }
  function say(key, bad) { var t = D.tstr && D.tstr[key]; if (t) { B.say(t, !!bad); } }
  function refreshSel() { renderCanvas(); renderProps(); renderBar(); renderStatus(); }
  function gridPx() {
    var step = S.snap > 0 ? S.snap : 5;
    while (step * sc() < 8) { step *= 2; }
    return (step * sc()).toFixed(2) + 'px';
  }
  function toggleSel(id) {
    var f = M.locate(S.report, id), cur = selIds(), cf, k;
    if (!f) { return; }
    cf = cur.length ? M.locate(S.report, cur[0]) : null;
    if (!cf || cf.band.id !== f.band.id) { S.sel = { kind: 'element', id: id }; S.multi = null; refreshSel(); return; }
    k = cur.indexOf(id);
    if (k >= 0) {
      cur.splice(k, 1);
      if (!cur.length) { S.sel = { kind: 'band', id: f.band.id }; S.multi = null; refreshSel(); return; }
      setSelIds(cur, cur.indexOf(S.sel.id) >= 0 ? S.sel.id : cur[0]);
    } else {
      cur.push(id);
      setSelIds(cur, S.sel.id);
    }
    refreshSel();
  }
  function selectAll() {
    var bid = null, f, ids, i, bands = S.report.layout.bands;
    if (S.sel.kind === 'element' && selEl()) { bid = selEl().band.id; }
    else if (S.sel.kind === 'band' && selBand()) { bid = S.sel.id; }
    else { for (i = 0; i < bands.length; i += 1) { if (bands[i].elements.length) { bid = bands[i].id; break; } } }
    f = bid ? M.locateBand(S.report, bid) : null;
    if (!f || !f.band.elements.length) { return false; }
    ids = f.band.elements.map(function (q) { return q.id; });
    setSelIds(ids, (S.sel.kind === 'element' && ids.indexOf(S.sel.id) >= 0) ? S.sel.id : ids[0]);
    refreshSel();
    return true;
  }
  /* ---- clipboard (kept in memory for the life of the page, so it also works between reports) ---- */
  function copySel(cut) {
    var ids = selIds(), f0;
    if (!ids.length) { return false; }
    f0 = M.locate(S.report, S.sel.id);
    S.clip = {
      items: ids.map(function (i) { return M.clone(M.locate(S.report, i).el); }),
      band: f0.band.id, pastes: cut ? -1 : 0
    };
    if (cut) { deleteSel(); } else { renderBar(); }
    return true;
  }
  function pasteClip() {
    var c = S.clip, bandId = null, bf, band, same, dx, dy, sx = 0, sy = 0, cw, x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9, out = [], i, e, q;
    if (!c || !c.items.length) { return false; }
    if (S.sel.kind === 'element' && selEl()) { bandId = selEl().band.id; }
    else if (S.sel.kind === 'band' && selBand()) { bandId = S.sel.id; }
    else if (M.locateBand(S.report, c.band)) { bandId = c.band; }
    else if (S.report.layout.bands.length) { bandId = S.report.layout.bands[0].id; }
    bf = bandId ? M.locateBand(S.report, bandId) : null;
    if (!bf) { return false; }
    band = bf.band; same = band.id === c.band;
    c.pastes += 1;
    dx = same ? 2 * c.pastes : 0; dy = dx;
    cw = M.contentWidth(S.report);
    c.items.forEach(function (p) {
      x1 = Math.min(x1, p.xMm + dx); y1 = Math.min(y1, p.yMm + dy);
      x2 = Math.max(x2, p.xMm + p.wMm + dx); y2 = Math.max(y2, p.yMm + p.hMm + dy);
    });
    if (x2 > cw) { sx = cw - x2; }
    if (x1 + sx < 0) { sx = -x1; }
    if (y2 > band.heightMm) { sy = band.heightMm - y2; }
    if (y1 + sy < 0) { sy = -y1; }
    for (i = 0; i < c.items.length; i += 1) {
      q = c.items[i]; e = M.clone(q);
      e.id = M.uid('e'); delete e.locked;
      e.xMm = M.round2(q.xMm + dx + sx); e.yMm = M.round2(q.yMm + dy + sy);
      if (!M.addElement(S.report, band.id, e)) { B.say(STR.m.limitReached, true); break; }
      out.push(e.id);
    }
    if (!out.length) { return false; }
    setSelIds(out, out[0]);
    commit({ props: true }); renderBar();
    return true;
  }
  /* ---- smart guides: while moving, snap the moved box edges/centre to the edges/centres of the
     other elements of the band and to the band (Alt = off); the matching lines are drawn ---- */
  function guideSnap(band, ids, x1, y1, x2, y2) {
    var cw = M.contentWidth(S.report), tol = Math.max(0.4, Math.min(2, 5 / sc())),
      xs = [0, cw / 2, cw], ys = [0, band.heightMm / 2, band.heightMm],
      mx = [x1, (x1 + x2) / 2, x2], my = [y1, (y1 + y2) / 2, y2], out = { dx: 0, dy: 0, gx: [], gy: [] }, d;
    band.elements.forEach(function (q) {
      if (ids.indexOf(q.id) >= 0) { return; }
      xs.push(q.xMm, q.xMm + q.wMm / 2, q.xMm + q.wMm);
      ys.push(q.yMm, q.yMm + q.hMm / 2, q.yMm + q.hMm);
    });
    function pick(ms, cs) {
      var bd = null, i, j, v;
      for (i = 0; i < ms.length; i += 1) {
        for (j = 0; j < cs.length; j += 1) {
          v = cs[j] - ms[i];
          if (Math.abs(v) <= tol && (bd === null || Math.abs(v) < Math.abs(bd))) { bd = v; }
        }
      }
      return bd;
    }
    function lines(ms, cs, sh) {
      var r = [];
      ms.forEach(function (m) { cs.forEach(function (c) {
        if (Math.abs(c - (m + sh)) < 0.01 && r.indexOf(M.round2(c)) < 0) { r.push(M.round2(c)); }
      }); });
      return r;
    }
    d = pick(mx, xs); if (d !== null) { out.dx = d; out.gx = lines(mx, xs, d); }
    d = pick(my, ys); if (d !== null) { out.dy = d; out.gy = lines(my, ys, d); }
    return out;
  }
  function drawGuides(bandId, gs) {
    var bn = $('dzSheet').querySelector('[data-band="' + bandId + '"]'), old, g;
    if (!bn) { return; }
    old = bn.querySelectorAll('.dz-guide');
    Array.prototype.forEach.call(old, function (o) { o.parentNode.removeChild(o); });
    if (!gs) { return; }
    gs.gx.forEach(function (x) { g = el('div', 'dz-guide v'); g.style.left = mmPx(x); bn.appendChild(g); });
    gs.gy.forEach(function (y) { g = el('div', 'dz-guide h'); g.style.top = mmPx(y); bn.appendChild(g); });
  }
  function moveGroup(ev, f, o, dx, dy) {
    var os = drag.os, ids, nx, ny, ddx, ddy, minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9, gs = null;
    if (!os[f.el.id]) { os[f.el.id] = o; }
    ids = Object.keys(os);
    nx = snapV(o.x + dx); ny = snapV(o.y + dy);
    ddx = nx - o.x; ddy = ny - o.y;
    if (!ev.altKey) {
      ids.forEach(function (i) {
        var q = os[i];
        minx = Math.min(minx, q.x + ddx); miny = Math.min(miny, q.y + ddy);
        maxx = Math.max(maxx, q.x + q.w + ddx); maxy = Math.max(maxy, q.y + q.h + ddy);
      });
      gs = guideSnap(f.band, ids, minx, miny, maxx, maxy);
      ddx += gs.dx; ddy += gs.dy;
    }
    ids.forEach(function (i) {
      var g = M.locate(S.report, i), nd;
      if (!g) { return; }
      g.el.xMm = M.round2(os[i].x + ddx); g.el.yMm = M.round2(os[i].y + ddy);
      nd = nodeOf(i);
      if (nd) { styleEl(nd, g.el); }
    });
    drawGuides(f.band.id, gs);
  }
  /* ---- rubber band: drag on an empty part of a band to select the elements it touches ---- */
  function startMarquee(ev, bandId, before) {
    drag = { kind: 'marquee', band: bandId, x0: ev.clientX, y0: ev.clientY, cx: ev.clientX, cy: ev.clientY,
      moved: false, box: null, before: before || [], add: !!(ev.shiftKey || ev.ctrlKey || ev.metaKey) };
    addDocListeners();
    ev.preventDefault();
  }
  function endMarquee(d) {
    var bn = $('dzSheet').querySelector('[data-band="' + d.band + '"]'), f = M.locateBand(S.report, d.band),
      r, ax, ay, bx, by, ids = [];
    if (!bn || !f) { renderCanvas(); return; }
    r = bn.getBoundingClientRect();
    ax = (Math.min(d.x0, d.cx) - r.left) / sc(); bx = (Math.max(d.x0, d.cx) - r.left) / sc();
    ay = (Math.min(d.y0, d.cy) - r.top) / sc(); by = (Math.max(d.y0, d.cy) - r.top) / sc();
    f.band.elements.forEach(function (q) {
      if (q.xMm <= bx && q.xMm + q.wMm >= ax && q.yMm <= by && q.yMm + q.hMm >= ay) { ids.push(q.id); }
    });
    if (d.add) {
      d.before.forEach(function (i) {
        var g = M.locate(S.report, i);
        if (g && g.band.id === d.band && ids.indexOf(i) < 0) { ids.push(i); }
      });
    }
    if (!ids.length) { renderCanvas(); return; }
    setSelIds(ids, ids[0]);
    refreshSel();
  }

  function nodeOf(id) { return $('dzSheet').querySelector('[data-el="' + id + '"]'); }
  function isDesignActive() { var p = $('p-design'); return !!p && p.classList.contains('on'); }

  /* ------------------------------------------------------------ state flow */
  function renderProps() { if (D.renderProps) { D.renderProps(); } }
  function renderAll() { renderBar(); renderCanvas(); renderProps(); renderStatus(); }
  function select(kind, id) {
    S.sel = { kind: kind, id: id }; S.multi = null;
    renderCanvas(); renderProps(); renderBar(); renderStatus();
  }
  function fixSelection() {
    if (S.sel.kind === 'element' && !selEl()) { S.sel = { kind: 'report' }; }
    if (S.sel.kind === 'band' && !selBand()) { S.sel = { kind: 'report' }; }
  }
  /* a change was finished: tidy, remember for undo, redraw */
  function commit(opts) {
    M.tidy(S.report);
    S.hist.push(JSON.stringify(S.report));
    renderCanvas(); renderBar(); renderStatus();
    if (opts && opts.props) { renderProps(); }
  }
  /* a change in progress (typing): redraw the canvas only */
  function live() { renderCanvas(); renderStatus(); renderBar(); }
  function setReport(rep, file, version) {
    S.report = rep; S.file = file || ''; S.version = version || 0;
    if (!S.report.dataSources) { S.report.dataSources = []; }
    S.sel = { kind: 'report' }; S.tool = null;
    S.hist.reset(JSON.stringify(rep));
    S.cleanSnap = JSON.stringify(rep);
    renderAll();
  }
  function restore(snap) { S.report = JSON.parse(snap); fixSelection(); renderAll(); }
  function undo() { var s = S.hist.undo(); if (s !== null) { restore(s); } }
  function redo() { var s = S.hist.redo(); if (s !== null) { restore(s); } }

  function newReport() {
    setReport(M.newReport(STR.newName, { title: STR.newTitle }), '', 0);
  }
  function guardDirty(next) {
    if (isDirty()) { U.confirmBox(STR.m.discard, next); } else { next(); }
  }

  /* ----------------------------------------------------------------- drafts */
  function openDialog() {
    if (!B.has) { B.say(STR.m.offline, true); return; }
    B.say(STR.m.loading);
    B.host('listDrafts').then(function (r) {
      var body = el('div', 'dz-list'), mh, tb, hd, tr, fp, fs;
      B.say('');
      /* where the reports live: the host already answers with the folder */
      if (r.folder) {
        fp = el('p', 'hint');
        fp.appendChild(el('span', '', STR.m.folderAt + ' '));
        fs = el('span', 'ltr', r.folder);
        fp.appendChild(fs);
        body.appendChild(fp);
      }
      if (!r.folderExists) { body.appendChild(el('p', 'hint', STR.m.noFolder)); }
      else if (!r.drafts.length) { body.appendChild(el('p', 'hint', STR.m.noDrafts)); }
      else {
        tb = el('table'); hd = el('tr');
        [STR.m.cName, STR.m.cCat, STR.m.cVer, STR.m.cMod, ''].forEach(function (h) { hd.appendChild(el('th', '', h)); });
        tb.appendChild(hd);
        r.drafts.forEach(function (d) {
          tr = el('tr');
          tr.appendChild(el('td', '', d.name));
          tr.appendChild(el('td', '', d.category));
          tr.appendChild(el('td', 'ltr', String(d.version)));
          tr.appendChild(el('td', 'ltr', d.modifiedAt));
          var td = el('td'), ob = el('button', 'act', STR.m.open);
          ob.type = 'button';
          ob.onclick = function () { mh.close(); guardDirty(function () { loadDraft(d.file); }); };
          td.appendChild(ob); tr.appendChild(td); tb.appendChild(tr);
        });
        body.appendChild(tb);
      }
      mh = U.modal({ title: STR.m.openTitle, body: body, buttons: [{ text: STR.m.close, cls: 'del' }] });
    }).catch(function (e) { B.say(e.message, true); });
  }
  function loadDraft(file) {
    B.say(STR.m.loading);
    B.host('loadReport', { file: file }).then(function (rep) {
      setReport(rep, file, (rep.header && rep.header.version) || 0);
      B.say(STR.m.loaded);
    }).catch(function (e) { B.say(e.message, true); });
  }
  function save() {
    var errs;
    if (S.busy || !S.report) { return; }
    if (!B.has) { B.say(STR.m.offline, true); return; }
    M.tidy(S.report);
    errs = M.validate(S.report);
    if (errs.length) { B.say(STR.m['v_' + errs[0].code] || errs[0].code, true); return; }
    S.busy = true; renderBar(); B.say('');
    B.host('saveReport', { file: S.file, expectedVersion: S.version, report: S.report }).then(function (r) {
      S.file = r.file; S.version = r.version; S.report.header.version = r.version;
      S.cleanSnap = JSON.stringify(S.report);
      B.say(STR.m.saved + ' (v' + r.version + ')');
    }).catch(function (e) { B.say(e.message, true); }).then(function () { S.busy = false; renderBar(); });
  }
  function saveAs() {
    var h;
    if (!S.report) { return; }
    h = S.report.header;
    h.id = M.guid();
    h.name = (h.name + STR.m.copySuffix).slice(0, 120);
    S.file = ''; S.version = 0; S.cleanSnap = '';
    commit({ props: true });
    save();
  }

  /* ----------------------------------------------------------------- toolbar */
  function btn(text, cls, onClick, id) {
    var b = el('button', cls || 'act', text);
    b.type = 'button'; b.onclick = onClick;
    if (id) { b.id = id; }
    return b;
  }
  function sep() { return el('span', 'dz-sep'); }
  function buildBar() {
    var bar = $('dzBar'), sel, i, g;
    bar.textContent = '';
    bar.appendChild(btn(STR.bar.nw, 'act', function () { guardDirty(newReport); }, 'dzNew'));
    bar.appendChild(btn(STR.bar.open, 'act', openDialog, 'dzOpen'));
    bar.appendChild(btn(STR.bar.save, 'act', save, 'dzSave'));
    bar.appendChild(btn(STR.bar.saveAs, 'act', saveAs, 'dzSaveAs'));
    bar.appendChild(sep());
    bar.appendChild(btn(STR.bar.undo, 'act', undo, 'dzUndo'));
    bar.appendChild(btn(STR.bar.redo, 'act', redo, 'dzRedo'));
    bar.appendChild(sep());
    bar.appendChild(el('span', 'dz-lbl', STR.bar.tools));
    M.ELEM_TYPES.forEach(function (t) {
      var b = btn(STR.tool[t], 'act tool', function () {
        S.tool = (S.tool === t) ? null : t;
        renderBar(); renderStatus(); $('dzSheet').classList.toggle('placing', !!S.tool);
      });
      b.setAttribute('data-tool', t);
      bar.appendChild(b);
    });
    bar.appendChild(sep());
    sel = el('select', 'dz-sel'); sel.id = 'dzAddBand';
    sel.onchange = function () {
      var b;
      if (!sel.value) { return; }
      b = M.addBand(S.report, sel.value);
      sel.value = '';
      if (b) { S.sel = { kind: 'band', id: b.id }; commit({ props: true }); renderBar(); }
    };
    bar.appendChild(sel);
    bar.appendChild(sep());
    bar.appendChild(btn(STR.bar.dup, 'act', dupSel, 'dzDup'));
    bar.appendChild(btn(STR.bar.del, 'del', deleteSel, 'dzDel'));
    bar.appendChild(sep());
    bar.appendChild(btn('\u2212', 'act sm', function () { setZoom(S.zoom - 0.25); }));
    bar.appendChild(el('span', 'dz-lbl ltr', '')).id = 'dzZoom';
    bar.appendChild(btn('+', 'act sm', function () { setZoom(S.zoom + 0.25); }));
    bar.appendChild(btn(STR.bar.fit, 'act sm', fitWidth));
    bar.appendChild(sep());
    bar.appendChild(el('span', 'dz-lbl', STR.bar.grid));
    g = el('select', 'dz-sel ltr'); g.id = 'dzGrid';
    [[0, STR.bar.none], [0.5, '0.5 mm'], [1, '1 mm'], [2, '2 mm'], [5, '5 mm']].forEach(function (x) {
      var o = el('option', '', x[1]); o.value = String(x[0]); g.appendChild(o);
    });
    g.value = String(S.snap);
    g.onchange = function () { S.snap = Number(g.value); };
    bar.appendChild(g);
    i = el('span', 'dz-name'); i.id = 'dzName'; bar.appendChild(i);
  }
  function renderBar() {
    var sel = $('dzAddBand'), miss, nm, dirty;
    if (!$('dzBar').firstChild || !S.report) { return; }
    $('dzUndo').disabled = !S.hist.canUndo();
    $('dzRedo').disabled = !S.hist.canRedo();
    $('dzSave').disabled = S.busy;
    $('dzDup').disabled = !selIds().length;
    $('dzDel').disabled = !(selIds().length || selBand());
    Array.prototype.forEach.call(document.querySelectorAll('#dzBar [data-tool]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tool') === S.tool);
    });
    miss = M.missingBandTypes(S.report);
    sel.textContent = '';
    nm = el('option', '', STR.bar.addBand); nm.value = ''; sel.appendChild(nm);
    miss.forEach(function (t) { var o = el('option', '', STR.band[t]); o.value = t; sel.appendChild(o); });
    sel.disabled = miss.length === 0;
    $('dzZoom').textContent = Math.round(S.zoom * 100) + '%';
    dirty = isDirty();
    $('dzName').textContent = (S.report.header.name || '') + (dirty ? '  \u25CF' : '') + (S.file ? '   (' + S.file + ')' : '');
    $('dzName').title = dirty ? STR.m.unsaved : '';
    if (D.afterBar) { D.afterBar(); }
  }
  function setZoom(z) { S.zoom = Math.max(0.25, Math.min(3, M.round2(z))); renderCanvas(); renderBar(); renderStatus(); }
  function fitWidth() {
    var avail = $('dzStage').clientWidth - 130;
    if (avail > 100 && S.report) { setZoom(Math.floor(avail / (S.report.layout.page.widthMm * PX) * 20) / 20); }
  }

  /* ------------------------------------------------------------------ canvas */
  function styleEl(n, e) {
    var st = e.style || {}, s = sc(), inner = n.firstChild, th, vert, color;
    if (e.type === 'line') {
      th = Math.max(1, (st.borderMm === undefined ? 0.3 : st.borderMm) * s);
      color = st.borderColor || '#000000';
      vert = e.hMm > e.wMm;
      inner.style.position = 'absolute';
      inner.style.border = '0';
      if (!vert) {
        n.style.left = mmPx(e.xMm); n.style.top = (e.yMm * s - 3).toFixed(2) + 'px';
        n.style.width = mmPx(e.wMm); n.style.height = '6px';
        inner.style.left = '0'; inner.style.right = '0'; inner.style.top = (3 - th / 2).toFixed(2) + 'px';
        inner.style.height = '0'; inner.style.width = '';
        inner.style.borderTop = th.toFixed(2) + 'px solid ' + color;
      } else {
        n.style.left = (e.xMm * s - 3).toFixed(2) + 'px'; n.style.top = mmPx(e.yMm);
        n.style.width = '6px'; n.style.height = mmPx(e.hMm);
        inner.style.top = '0'; inner.style.bottom = '0'; inner.style.left = (3 - th / 2).toFixed(2) + 'px';
        inner.style.width = '0'; inner.style.height = '';
        inner.style.borderLeft = th.toFixed(2) + 'px solid ' + color;
      }
      return;
    }
    n.style.left = mmPx(e.xMm); n.style.top = mmPx(e.yMm);
    n.style.width = mmPx(e.wMm); n.style.height = mmPx(e.hMm);
    inner.style.fontSize = (Math.max(4, st.fontSize || 10) * 96 / 72 * S.zoom).toFixed(2) + 'px';
    inner.style.fontWeight = st.bold ? '700' : '400';
    inner.style.fontStyle = st.italic ? 'italic' : 'normal';
    inner.style.textAlign = st.align || 'start';
    inner.style.color = st.color || '';
    n.style.background = st.fill || '';
    if (st.borderMm > 0) {
      n.style.border = Math.max(1, st.borderMm * s).toFixed(2) + 'px solid ' + (st.borderColor || '#000000');
    } else { n.style.border = ''; }
  }
  function addHandles(n, e) {
    var list = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    if (e.type === 'line') { list = e.hMm > e.wMm ? ['n', 's'] : ['w', 'e']; }
    list.forEach(function (h) {
      var d = el('div', 'dz-h h-' + h);
      d.setAttribute('data-handle', h);
      n.appendChild(d);
    });
  }
  function imgOnCanvas(inner, e) {
    var im;
    inner.textContent = '';
    if (e.image && typeof e.image.data === 'string' && e.image.data.indexOf('data:image/') === 0) {
      im = document.createElement('img');
      im.src = e.image.data;
      im.alt = '';
      im.draggable = false;
      im.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;object-fit:' + (e.image.mode === 'stretch' ? 'fill' : 'contain');
      inner.style.height = '100%';
      inner.appendChild(im);
    } else { inner.textContent = STR.tool.image || ''; }
  }
  function makeEl(e, band, selected, sids) {
    var n = el('div', 'dz-el t-' + e.type), inner, txt, cw = M.contentWidth(S.report);
    n.setAttribute('data-el', e.id);
    inner = el('div', e.type === 'line' ? 'ln' : 'tx');
    if (e.type !== 'line') {
      txt = e.type === 'label' ? e.text : (e.type === 'field' ? (e.binding || STR.sample.emptyField) : (STR.sample[e.type] || ''));
      inner.textContent = txt;
      if (e.type === 'image') { imgOnCanvas(inner, e); }
    }
    n.appendChild(inner);
    n.dir = (e.direction === 'ltr' || e.direction === 'rtl') ? e.direction : 'auto';
    styleEl(n, e);
    if (e.xMm < 0 || e.yMm < 0 || e.xMm + e.wMm > cw + 0.01 || e.yMm + e.hMm > band.heightMm + 0.01) { n.classList.add('oob'); }
    sids = sids || [];
    if (e.locked) { n.classList.add('locked'); }
    if (selected) {
      n.classList.add('sel');
      if (sids.length > 1) { n.classList.add('multi'); if (e.id === S.sel.id) { n.classList.add('prim'); } }
      else if (!e.locked) { addHandles(n, e); }
    }
    return n;
  }
  function renderCanvas() {
    var r = S.report, sheet = $('dzSheet'), pg, m, used, body, printArea, endLine, sids = selIds();
    if (!r) { return; }
    pg = r.layout.page; m = pg.margins; used = M.usedHeight(r);
    sheet.textContent = '';
    sheet.style.width = mmPx(pg.widthMm);
    sheet.style.height = mmPx(Math.max(pg.heightMm, m.top + used + m.bottom));
    /* page background image (2026-12-02): shown under the bands so fields can
       be laid out on top of it; removed when the report has none */
    if (pg.background && pg.background.image) {
      sheet.style.backgroundImage = 'url("' + pg.background.image.replace(/"/g, '%22') + '")';
      sheet.style.backgroundRepeat = 'no-repeat';
      if (pg.background.mode === 'center') {
        sheet.style.backgroundSize = 'auto';
        sheet.style.backgroundPosition = 'center';
      } else {
        sheet.style.backgroundSize = '100% 100%';
        sheet.style.backgroundPosition = '';
      }
    } else {
      sheet.style.backgroundImage = '';
    }
    printArea = el('div', 'dz-print');
    printArea.style.left = mmPx(m.left); printArea.style.top = mmPx(m.top);
    printArea.style.width = mmPx(M.contentWidth(r)); printArea.style.height = mmPx(M.printableHeight(r));
    sheet.appendChild(printArea);
    endLine = el('div', 'dz-pageend'); endLine.style.top = mmPx(pg.heightMm);
    sheet.appendChild(endLine);
    body = el('div', 'dz-body' + (S.showGrid ? ' showgrid' : ''));
    body.style.setProperty('--g', gridPx());
    body.style.left = mmPx(m.left); body.style.top = mmPx(m.top); body.style.width = mmPx(M.contentWidth(r));
    r.layout.bands.forEach(function (b) {
      var bn = el('div', 'dz-band' + (S.sel.kind === 'band' && S.sel.id === b.id ? ' sel' : '')), bh;
      bn.setAttribute('data-band', b.id);
      bn.style.height = mmPx(b.heightMm);
      if (b.frame && Number(b.frame.borderMm) > 0) {
        bn.style.border = Math.max(1, b.frame.borderMm * sc()).toFixed(2) + 'px solid ' + (b.frame.borderColor || '#000000');
      }
      bn.appendChild(el('div', 'dz-btag', STR.band[b.type] + '  ' + b.heightMm));
      b.elements.forEach(function (e) {
        bn.appendChild(makeEl(e, b, sids.indexOf(e.id) >= 0, sids));
      });
      bh = el('div', 'dz-bh'); bh.setAttribute('data-bh', b.id);
      bn.appendChild(bh);
      body.appendChild(bn);
    });
    sheet.appendChild(body);
    sheet.classList.toggle('placing', !!S.tool);
  }

  /* ---------------------------------------------------------------- status */
  function renderStatus() {
    var box = $('dzStatus'), f, used, pr, parts = [];
    if (!S.report) { return; }
    box.textContent = '';
    if (S.tool) { parts.push([STR.m.placeHint, 'hint']); }
    if (selIds().length > 1) { parts.push([selIds().length + ' x', 'ltr']); }
    f = selEl();
    if (f) {
      parts.push([STR.tool[f.el.type] + '   X ' + f.el.xMm + '   Y ' + f.el.yMm + '   W ' + f.el.wMm + '   H ' + f.el.hMm + ' mm', 'ltr']);
    }
    used = M.usedHeight(S.report); pr = M.printableHeight(S.report);
    parts.push([used + ' / ' + pr + ' mm', 'ltr' + (used > pr ? ' bad' : '')]);
    if (used > pr) { parts.push([STR.m.overflow, 'bad']); }
    parts.forEach(function (p) { box.appendChild(el('span', 'st ' + p[1], p[0])); });
    box.appendChild(el('span', 'st ltr', '')).id = 'dzPos';
  }

  /* -------------------------------------------------------------- pointers */
  function addDocListeners() {
    document.addEventListener('pointermove', onDocMove);
    document.addEventListener('pointerup', onDocUp);
    document.addEventListener('pointercancel', onDocUp);
  }
  function removeDocListeners() {
    document.removeEventListener('pointermove', onDocMove);
    document.removeEventListener('pointerup', onDocUp);
    document.removeEventListener('pointercancel', onDocUp);
  }
  function startElemDrag(ev, id, mode, handle) {
    var f = M.locate(S.report, id), os = {};
    if (!f || f.el.locked) { return; }
    if (mode === 'move') {
      selIds().forEach(function (i) {
        var g = M.locate(S.report, i);
        if (g && !g.el.locked) { os[i] = { x: g.el.xMm, y: g.el.yMm, w: g.el.wMm, h: g.el.hMm }; }
      });
    }
    drag = { kind: 'elem', os: os, mode: mode, handle: handle || '', id: id, x0: ev.clientX, y0: ev.clientY, moved: false,
      o: { x: f.el.xMm, y: f.el.yMm, w: f.el.wMm, h: f.el.hMm } };
    addDocListeners();
  }
  function startBandDrag(ev, id) {
    var f = M.locateBand(S.report, id);
    if (!f) { return; }
    S.sel = { kind: 'band', id: id };
    drag = { kind: 'band', id: id, y0: ev.clientY, x0: ev.clientX, h0: f.band.heightMm, moved: false };
    addDocListeners();
  }
  function placeTool(ev, bn) {
    var f = M.locateBand(S.report, bn.getAttribute('data-band')), r, x, y, e, cw;
    if (!f) { return; }
    r = bn.getBoundingClientRect();
    x = snapV((ev.clientX - r.left) / sc()); y = snapV((ev.clientY - r.top) / sc());
    e = M.newElement(S.tool, x, y);
    if (e.type === 'label') { e.text = STR.tool.label; }
    cw = M.contentWidth(S.report);
    e.xMm = Math.max(0, Math.min(e.xMm, cw - e.wMm));
    e.yMm = Math.max(0, Math.min(e.yMm, f.band.heightMm - e.hMm));
    if (!M.addElement(S.report, f.band.id, e)) { B.say(STR.m.limitReached, true); return; }
    if (!ev.shiftKey) { S.tool = null; }
    S.sel = { kind: 'element', id: e.id };
    commit({ props: true }); renderBar();
  }
  function onSheetDown(ev) {
    var t = ev.target, hd, bh, en, bn, id, wasMulti, before;
    if (ev.button !== 0 || !t.closest) { return; }
    hd = t.closest('[data-handle]'); bh = t.closest('[data-bh]');
    en = t.closest('[data-el]'); bn = t.closest('[data-band]');
    if (S.tool && bn && !hd && !bh) { placeTool(ev, bn); ev.preventDefault(); return; }
    if (bh) { startBandDrag(ev, bh.getAttribute('data-bh')); ev.preventDefault(); return; }
    if (hd && en) { startElemDrag(ev, en.getAttribute('data-el'), 'resize', hd.getAttribute('data-handle')); ev.preventDefault(); return; }
    if (en) {
      id = en.getAttribute('data-el');
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey) { toggleSel(id); ev.preventDefault(); return; }
      wasMulti = selIds().length > 1 && isSelected(id);
      if (!isSelected(id)) {
        S.sel = { kind: 'element', id: id }; S.multi = null;
        renderCanvas(); renderProps(); renderBar(); renderStatus();
      }
      startElemDrag(ev, id, 'move');
      if (drag && wasMulti) { drag.collapse = id; }
      ev.preventDefault(); return;
    }
    if (bn) {
      before = selIds();
      select('band', bn.getAttribute('data-band'));
      startMarquee(ev, bn.getAttribute('data-band'), before);
      return;
    }
    select('report');
  }
  function onDocMove(ev) {
    var dxp, dyp, dx, dy, f, e, o, hd, x, y, w, h, vert, n, mbn, mr;
    if (!drag) { return; }
    dxp = ev.clientX - drag.x0; dyp = ev.clientY - drag.y0;
    if (!drag.moved && Math.abs(dxp) + Math.abs(dyp) < 3) { return; }
    drag.moved = true;
    dx = dxp / sc(); dy = dyp / sc();
    if (drag.kind === 'marquee') {
      drag.cx = ev.clientX; drag.cy = ev.clientY;
      mbn = $('dzSheet').querySelector('[data-band="' + drag.band + '"]');
      if (!mbn) { return; }
      mr = mbn.getBoundingClientRect();
      if (!drag.box) { drag.box = el('div', 'dz-marq'); mbn.appendChild(drag.box); }
      drag.box.style.left = (Math.min(drag.x0, ev.clientX) - mr.left) + 'px';
      drag.box.style.top = (Math.min(drag.y0, ev.clientY) - mr.top) + 'px';
      drag.box.style.width = Math.abs(ev.clientX - drag.x0) + 'px';
      drag.box.style.height = Math.abs(ev.clientY - drag.y0) + 'px';
      return;
    }
    if (drag.kind === 'band') {
      f = M.locateBand(S.report, drag.id);
      if (!f) { return; }
      f.band.heightMm = Math.max(1, snapV(drag.h0 + dy));
      renderCanvas(); renderStatus();
      return;
    }
    f = M.locate(S.report, drag.id);
    if (!f) { return; }
    e = f.el; o = drag.o; hd = drag.handle;
    if (drag.mode === 'move') {
      moveGroup(ev, f, o, dx, dy);
    } else {
      x = o.x; y = o.y; w = o.w; h = o.h;
      vert = e.type === 'line' && o.h > o.w;
      if (hd.indexOf('e') >= 0) { w = snapV(o.x + o.w + dx) - o.x; }
      if (hd.indexOf('w') >= 0) { x = snapV(o.x + dx); w = o.x + o.w - x; }
      if (hd.indexOf('s') >= 0) { h = snapV(o.y + o.h + dy) - o.y; }
      if (hd.indexOf('n') >= 0) { y = snapV(o.y + dy); h = o.y + o.h - y; }
      if (w < 1 && !(e.type === 'line' && vert)) { if (hd.indexOf('w') >= 0) { x = o.x + o.w - 1; } w = 1; }
      if (h < 1 && !(e.type === 'line' && !vert)) { if (hd.indexOf('n') >= 0) { y = o.y + o.h - 1; } h = 1; }
      e.xMm = M.round2(x); e.yMm = M.round2(y); e.wMm = M.round2(w); e.hMm = M.round2(h);
    }
    n = nodeOf(e.id);
    if (n) { styleEl(n, e); }
    renderStatus();
  }
  function onDocUp() {
    var d = drag, f, tops, absY, idx, bands;
    if (!d) { return; }
    drag = null; removeDocListeners();
    if (!d.moved) {
      if (d.collapse) { S.sel = { kind: 'element', id: d.collapse }; S.multi = null; refreshSel(); }
      return;
    }
    if (d.kind === 'marquee') { endMarquee(d); return; }
    if (d.kind === 'band') { commit({ props: true }); return; }
    f = M.locate(S.report, d.id);
    if (f && d.mode === 'move' && Object.keys(d.os || {}).length < 2) {
      tops = M.bandTops(S.report); bands = S.report.layout.bands;
      absY = tops[f.bandIndex] + f.el.yMm;
      idx = M.bandIndexAtY(S.report, absY + f.el.hMm / 2);
      if (idx >= 0 && bands[idx].id !== f.band.id) {
        M.moveElementToBand(S.report, f.el.id, bands[idx].id, M.round2(absY - tops[idx]));
      }
    }
    commit({ props: true });
  }
  function onSheetMove(ev) {
    var r, p = $('dzPos');
    if (!p || drag) { return; }
    r = $('dzSheet').getBoundingClientRect();
    p.textContent = 'X ' + M.round2((ev.clientX - r.left) / sc()) + '  Y ' + M.round2((ev.clientY - r.top) / sc()) + ' mm';
  }

  /* ------------------------------------------------------------------- keys */
  function deleteSel() {
    var ids = selIds(), b = selBand();
    if (ids.length) { ids.forEach(function (i) { M.removeElement(S.report, i); }); }
    else if (b) { M.removeBand(S.report, b.band.id); }
    else { return; }
    S.sel = { kind: 'report' }; S.multi = null;
    commit({ props: true }); renderBar();
  }
  function dupSel() {
    var ids = selIds(), out = [], c, i;
    if (!ids.length) { return; }
    for (i = 0; i < ids.length; i += 1) {
      c = M.duplicateElement(S.report, ids[i]);
      if (!c) { B.say(STR.m.limitReached, true); break; }
      delete c.locked;
      out.push(c.id);
    }
    if (!out.length) { return; }
    setSelIds(out, out[0]);
    commit({ props: true }); renderBar();
  }
  /* arrow keys move every unlocked selected element; Ctrl+arrow resizes (line: its length only) */
  function nudge(dx, dy, big, resize) {
    var ids = selIds(), step = (S.snap > 0 ? S.snap : 0.5) * (big ? 10 : 1), n = 0;
    if (!ids.length) { return false; }
    ids.forEach(function (i) {
      var f = M.locate(S.report, i), e, vert;
      if (!f || f.el.locked) { return; }
      e = f.el; vert = e.type === 'line' && e.hMm > e.wMm;
      if (resize) {
        if (dx && !(e.type === 'line' && vert)) { e.wMm = M.round2(Math.max(e.type === 'line' ? 0 : 1, e.wMm + dx * step)); n += 1; }
        if (dy && !(e.type === 'line' && !vert)) { e.hMm = M.round2(Math.max(e.type === 'line' ? 0 : 1, e.hMm + dy * step)); n += 1; }
      } else {
        e.xMm = M.round2(e.xMm + dx * step);
        e.yMm = M.round2(e.yMm + dy * step);
        n += 1;
      }
    });
    if (!n) { say('allLocked', true); return true; }
    commit({ props: true });
    return true;
  }
  function onKey(ev) {
    var k = ev.key, ctrl = ev.ctrlKey || ev.metaKey, tag = (ev.target && ev.target.tagName) || '';
    if (!isDesignActive()) { return; }
    if (ctrl && k.toLowerCase() === 's') { ev.preventDefault(); save(); return; }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) { return; }
    if (ctrl && k.toLowerCase() === 'z') { ev.preventDefault(); if (ev.shiftKey) { redo(); } else { undo(); } return; }
    if (ctrl && k.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
    if (ctrl && k.toLowerCase() === 'd') { ev.preventDefault(); dupSel(); return; }
    if (ctrl && k.toLowerCase() === 'c') { ev.preventDefault(); copySel(false); return; }
    if (ctrl && k.toLowerCase() === 'x') { ev.preventDefault(); copySel(true); return; }
    if (ctrl && k.toLowerCase() === 'v') { ev.preventDefault(); pasteClip(); return; }
    if (ctrl && k.toLowerCase() === 'a') { ev.preventDefault(); selectAll(); return; }
    if (k === 'Escape') { S.tool = null; renderBar(); renderStatus(); $('dzSheet').classList.remove('placing'); return; }
    if (k === 'Delete') { ev.preventDefault(); deleteSel(); return; }
    if (k === 'ArrowLeft' && nudge(-1, 0, ev.shiftKey, ctrl)) { ev.preventDefault(); return; }
    if (k === 'ArrowRight' && nudge(1, 0, ev.shiftKey, ctrl)) { ev.preventDefault(); return; }
    if (k === 'ArrowUp' && nudge(0, -1, ev.shiftKey, ctrl)) { ev.preventDefault(); return; }
    if (k === 'ArrowDown' && nudge(0, 1, ev.shiftKey, ctrl)) { ev.preventDefault(); return; }
  }
  root.addEventListener('beforeunload', function (ev) {
    if (isDirty()) { ev.preventDefault(); ev.returnValue = ''; }
  });

  /* -------------------------------------------------------------------- init */
  function init() {
    if (!$('dzBar') || D.inited) { return; }
    D.inited = true;
    buildBar();
    $('dzSheet').addEventListener('pointerdown', onSheetDown);
    $('dzSheet').addEventListener('pointermove', onSheetMove);
    document.addEventListener('keydown', onKey);
    newReport();
  }

  D.init = init; D.commit = commit; D.live = live; D.renderAll = renderAll;
  D.renderCanvas = renderCanvas; D.renderStatus = renderStatus; D.renderBar = renderBar;
  D.select = select; D.selEl = selEl; D.selBand = selBand; D.snapV = snapV;
  D.undo = undo; D.redo = redo; D.deleteSel = deleteSel; D.dupSel = dupSel; D.newReport = newReport;
  D.setReport = setReport; D.isDirty = isDirty; D.nodeOf = nodeOf; D.placeTool = placeTool; D.sc = sc;
  D.selIds = selIds; D.setSelIds = setSelIds; D.isSelected = isSelected; D.refreshSel = refreshSel;
  D.copySel = copySel; D.pasteClip = pasteClip; D.selectAll = selectAll; D.toggleSel = toggleSel;
  D.nudge = nudge; D.gridPx = gridPx; D.say = say;
  root.RdD = D;
}(window));
