/* Report Designer layout tools (2026-12-02): a second toolbar in the style of the Delphi IDE
   (copy / cut / paste, align, size, spacing, order, lock, style copy, grid). The selection,
   clipboard, guides and rubber band live in designer.js; this file only changes the
   geometry of the selected elements and then calls RdD.commit (one undo step per action). */
(function (root) {
  'use strict';

  var D = root.RdD, M = root.RptModel, U = root.RdUi, el = U.el;
  var T = {
    copy: 'کپی', cut: 'برش', paste: 'چسباندن', all: 'انتخاب همه',
    align: 'ترازبندی', size: 'اندازه', space: 'فاصله', order: 'ترتیب',
    lock: 'قفل', unlock: 'باز کردن قفل', style: 'کپی سبک', grid: 'نمایش شبکه',
    tCopy: 'کپی (Ctrl+C)', tCut: 'برش (Ctrl+X)', tPaste: 'چسباندن (Ctrl+V)', tAll: 'انتخاب همه عناصر باند (Ctrl+A)',
    tLock: 'قفل: عنصر قفل شده جابه‌جا و تغییر اندازه نمی‌شود',
    tStyle: 'سبک عنصر اصلی (آخرین انتخاب‌شده) را به بقیه عناصر انتخاب‌شده بده',
    tGrid: 'نمایش نقطه‌های شبکه روی باندها'
  };
  var MSG = {
    allLocked: 'همه عناصر انتخاب‌شده قفل هستند',
    need2: 'حداقل دو عنصر را انتخاب کنید',
    need3: 'برای فاصله برابر حداقل سه عنصر لازم است',
    lockedIn: 'در بین عناصر انتخاب‌شده عنصر قفل‌شده هست؛ ابتدا قفل را باز کنید',
    done: 'انجام شد'
  };
  var ALIGN = [
    ['left', 'تراز به چپ'], ['right', 'تراز به راست'], ['top', 'تراز به بالا'], ['bottom', 'تراز به پایین'],
    ['centerH', 'وسط افقی'], ['centerV', 'وسط عمودی'],
    ['bandCenterH', 'وسط باند (افقی)'], ['bandCenterV', 'وسط باند (عمودی)'], ['toGrid', 'تراز به شبکه']
  ];
  var SIZE = [
    ['sameW', 'هم‌عرض (مثل عنصر اصلی)'], ['sameH', 'هم‌ارتفاع (مثل عنصر اصلی)'], ['sameBoth', 'هم‌اندازه (مثل عنصر اصلی)'],
    ['minW', 'کمترین عرض'], ['maxW', 'بیشترین عرض'], ['minH', 'کمترین ارتفاع'], ['maxH', 'بیشترین ارتفاع'],
    ['fitW', 'پر کردن عرض باند'], ['fitH', 'پر کردن ارتفاع باند']
  ];
  var SPACE = [
    ['eqH', 'فاصله افقی برابر'], ['incH', 'افزایش فاصله افقی'], ['decH', 'کاهش فاصله افقی'], ['remH', 'حذف فاصله افقی'],
    ['eqV', 'فاصله عمودی برابر'], ['incV', 'افزایش فاصله عمودی'], ['decV', 'کاهش فاصله عمودی'], ['remV', 'حذف فاصله عمودی']
  ];
  var ORDER = [
    ['front', 'آوردن به جلو'], ['back', 'بردن به عقب'], ['fwd', 'یک مرحله به جلو'], ['bwd', 'یک مرحله به عقب']
  ];
  D.tstr = MSG;

  function $(id) { return document.getElementById(id); }
  function say(key, bad) { D.say(key, bad); }
  function isVLine(e) { return e.type === 'line' && e.hMm > e.wMm; }
  function isHLine(e) { return e.type === 'line' && !(e.hMm > e.wMm); }

  /* the selected elements with their band; `move` = those that are not locked */
  function ctx() {
    var all = [], i, ids = D.selIds(), f, prim = null;
    for (i = 0; i < ids.length; i += 1) {
      f = M.locate(D.S.report, ids[i]);
      if (f) { all.push(f); if (ids[i] === D.S.sel.id) { prim = f; } }
    }
    return { all: all, move: all.filter(function (q) { return !q.el.locked; }), primary: prim || all[0] || null,
      band: all.length ? all[0].band : null };
  }
  function bbox(list) {
    var b = { x1: 1e9, y1: 1e9, x2: -1e9, y2: -1e9 };
    list.forEach(function (f) {
      var e = f.el;
      b.x1 = Math.min(b.x1, e.xMm); b.y1 = Math.min(b.y1, e.yMm);
      b.x2 = Math.max(b.x2, e.xMm + e.wMm); b.y2 = Math.max(b.y2, e.yMm + e.hMm);
    });
    return b;
  }
  function done() { D.commit({ props: true }); D.renderBar(); }
  function setW(e, v) { if (!isVLine(e)) { e.wMm = M.round2(Math.max(isHLine(e) ? 0 : 1, v)); } }
  function setH(e, v) { if (!isHLine(e)) { e.hMm = M.round2(Math.max(isVLine(e) ? 0 : 1, v)); } }

  function alignOp(op) {
    var c = ctx(), cw = M.contentWidth(D.S.report), box, mb, dx, dy;
    if (!c.all.length) { return; }
    if (!c.move.length) { say('allLocked', true); return; }
    box = c.all.length > 1 ? bbox(c.all) : { x1: 0, y1: 0, x2: cw, y2: c.band.heightMm };
    if (op === 'bandCenterH' || op === 'bandCenterV') {
      mb = bbox(c.move);
      dx = op === 'bandCenterH' ? cw / 2 - (mb.x1 + mb.x2) / 2 : 0;
      dy = op === 'bandCenterV' ? c.band.heightMm / 2 - (mb.y1 + mb.y2) / 2 : 0;
      c.move.forEach(function (f) { f.el.xMm = M.round2(f.el.xMm + dx); f.el.yMm = M.round2(f.el.yMm + dy); });
      done(); return;
    }
    c.move.forEach(function (f) {
      var e = f.el;
      if (op === 'left') { e.xMm = box.x1; }
      else if (op === 'right') { e.xMm = box.x2 - e.wMm; }
      else if (op === 'top') { e.yMm = box.y1; }
      else if (op === 'bottom') { e.yMm = box.y2 - e.hMm; }
      else if (op === 'centerH') { e.xMm = (box.x1 + box.x2) / 2 - e.wMm / 2; }
      else if (op === 'centerV') { e.yMm = (box.y1 + box.y2) / 2 - e.hMm / 2; }
      else if (op === 'toGrid') { e.xMm = D.snapV(e.xMm); e.yMm = D.snapV(e.yMm); }
      e.xMm = M.round2(e.xMm); e.yMm = M.round2(e.yMm);
    });
    done();
  }

  function sizeOp(op) {
    var c = ctx(), p = c.primary, cw = M.contentWidth(D.S.report), all, v;
    if (!c.all.length) { return; }
    if (!c.move.length) { say('allLocked', true); return; }
    all = c.all.map(function (f) { return f.el; });
    if (op === 'sameW' || op === 'sameBoth') { c.move.forEach(function (f) { setW(f.el, p.el.wMm); }); }
    if (op === 'sameH' || op === 'sameBoth') { c.move.forEach(function (f) { setH(f.el, p.el.hMm); }); }
    if (op === 'minW' || op === 'maxW') {
      v = all.filter(function (e) { return !isVLine(e); }).map(function (e) { return e.wMm; });
      if (v.length) { v = op === 'minW' ? Math.min.apply(null, v) : Math.max.apply(null, v); c.move.forEach(function (f) { setW(f.el, v); }); }
    }
    if (op === 'minH' || op === 'maxH') {
      v = all.filter(function (e) { return !isHLine(e); }).map(function (e) { return e.hMm; });
      if (v.length) { v = op === 'minH' ? Math.min.apply(null, v) : Math.max.apply(null, v); c.move.forEach(function (f) { setH(f.el, v); }); }
    }
    if (op === 'fitW') { c.move.forEach(function (f) { if (!isVLine(f.el)) { f.el.xMm = 0; setW(f.el, cw); } }); }
    if (op === 'fitH') { c.move.forEach(function (f) { if (!isHLine(f.el)) { f.el.yMm = 0; setH(f.el, c.band.heightMm); } }); }
    done();
  }

  /* spacing: elements are taken in position order; the first one stays where it is */
  function spaceOp(op) {
    var c = ctx(), horiz = op.slice(-1) === 'H', kind = op.slice(0, -1), step = D.S.snap > 0 ? D.S.snap : 1,
      list = c.all.slice(), pos, size, setPos, orig, n, i, span, sum, gap, cur;
    if (list.length < 2) { say('need2', true); return; }
    if (list.some(function (f) { return f.el.locked; })) { say('lockedIn', true); return; }
    pos = function (f) { return horiz ? f.el.xMm : f.el.yMm; };
    size = function (f) { return horiz ? f.el.wMm : f.el.hMm; };
    setPos = function (f, v) { if (horiz) { f.el.xMm = M.round2(v); } else { f.el.yMm = M.round2(v); } };
    list.sort(function (a, b) { return pos(a) - pos(b); });
    orig = list.map(function (f) { return { p: pos(f), s: size(f) }; });
    n = list.length;
    if (kind === 'eq') {
      if (n < 3) { say('need3', true); return; }
      span = orig[n - 1].p + orig[n - 1].s - orig[0].p;
      sum = 0; orig.forEach(function (q) { sum += q.s; });
      gap = (span - sum) / (n - 1);
      cur = orig[0].p;
      for (i = 0; i < n; i += 1) { setPos(list[i], cur); cur += orig[i].s + gap; }
    } else {
      cur = orig[0].p + orig[0].s;
      for (i = 1; i < n; i += 1) {
        gap = orig[i].p - (orig[i - 1].p + orig[i - 1].s);
        gap = kind === 'rem' ? 0 : (kind === 'inc' ? gap + step : Math.max(0, gap - step));
        setPos(list[i], cur + gap);
        cur = pos(list[i]) + orig[i].s;
      }
    }
    done();
  }

  /* order = position in the band's element list (later elements are drawn on top) */
  function orderOp(op) {
    var c = ctx(), arr, ids = {}, i, t, isSel;
    if (!c.all.length) { return; }
    arr = c.band.elements;
    c.all.forEach(function (f) { ids[f.el.id] = true; });
    isSel = function (e) { return !!ids[e.id]; };
    if (op === 'front') { t = arr.filter(function (e) { return !isSel(e); }).concat(arr.filter(isSel)); arr.splice.apply(arr, [0, arr.length].concat(t)); }
    else if (op === 'back') { t = arr.filter(isSel).concat(arr.filter(function (e) { return !isSel(e); })); arr.splice.apply(arr, [0, arr.length].concat(t)); }
    else if (op === 'fwd') {
      for (i = arr.length - 2; i >= 0; i -= 1) { if (isSel(arr[i]) && !isSel(arr[i + 1])) { t = arr[i]; arr[i] = arr[i + 1]; arr[i + 1] = t; } }
    } else if (op === 'bwd') {
      for (i = 1; i < arr.length; i += 1) { if (isSel(arr[i]) && !isSel(arr[i - 1])) { t = arr[i]; arr[i] = arr[i - 1]; arr[i - 1] = t; } }
    }
    done();
  }

  function lockOp() {
    var c = ctx(), lockAll;
    if (!c.all.length) { return; }
    lockAll = c.all.some(function (f) { return !f.el.locked; });
    c.all.forEach(function (f) { if (lockAll) { f.el.locked = true; } else { delete f.el.locked; } });
    done();
  }

  /* copy the look (fonts, colours, borders, direction) of the primary element to the others */
  function styleOp() {
    var c = ctx(), p = c.primary;
    if (c.all.length < 2) { say('need2', true); return; }
    c.all.forEach(function (f) {
      var e = f.el, st;
      if (e === p.el) { return; }
      st = M.clone(p.el.style || {});
      if (e.type === 'line') {
        e.style = { borderMm: st.borderMm === undefined ? 0.3 : st.borderMm, borderColor: st.borderColor || '#000000' };
      } else {
        e.style = st; e.direction = p.el.direction;
      }
    });
    done();
  }

  function menu(id, title, items, handler) {
    var s = el('select', 'dz-sel'), o;
    s.id = id;
    o = el('option', '', title); o.value = ''; s.appendChild(o);
    items.forEach(function (x) { o = el('option', '', x[1]); o.value = x[0]; s.appendChild(o); });
    s.onchange = function () { var v = s.value; s.value = ''; if (v) { handler(v); } };
    return s;
  }
  function tb(text, id, title, fn) {
    var b = el('button', 'act sm', text);
    b.type = 'button'; b.id = id; b.title = title || ''; b.onclick = fn;
    return b;
  }

  function build() {
    var bar, host = $('dzBar');
    if (!host || $('dzBar2')) { return; }
    bar = el('div', 'dz-bar dz-bar2'); bar.id = 'dzBar2';
    bar.appendChild(tb(T.copy, 'dtCopy', T.tCopy, function () { D.copySel(false); }));
    bar.appendChild(tb(T.cut, 'dtCut', T.tCut, function () { D.copySel(true); }));
    bar.appendChild(tb(T.paste, 'dtPaste', T.tPaste, function () { D.pasteClip(); }));
    bar.appendChild(tb(T.all, 'dtAll', T.tAll, function () { D.selectAll(); }));
    bar.appendChild(el('span', 'dz-sep'));
    bar.appendChild(menu('dtAlign', T.align, ALIGN, alignOp));
    bar.appendChild(menu('dtSize', T.size, SIZE, sizeOp));
    bar.appendChild(menu('dtSpace', T.space, SPACE, spaceOp));
    bar.appendChild(menu('dtOrder', T.order, ORDER, orderOp));
    bar.appendChild(el('span', 'dz-sep'));
    bar.appendChild(tb(T.lock, 'dtLock', T.tLock, lockOp));
    bar.appendChild(tb(T.style, 'dtStyle', T.tStyle, styleOp));
    bar.appendChild(tb(T.grid, 'dtGrid', T.tGrid, function () {
      D.S.showGrid = !D.S.showGrid;
      try { root.localStorage.setItem('rdShowGrid', D.S.showGrid ? '1' : '0'); } catch (e) { /* ignore */ }
      D.renderCanvas(); D.renderBar();
    }));
    host.parentNode.insertBefore(bar, host.nextSibling);
    try { D.S.showGrid = root.localStorage.getItem('rdShowGrid') === '1'; } catch (e2) { /* ignore */ }
    D.afterBar = refresh;
    refresh();
  }

  function refresh() {
    var n = D.S.report ? D.selIds().length : 0, c, allLocked;
    if (!$('dzBar2')) { return; }
    $('dtCopy').disabled = n < 1; $('dtCut').disabled = n < 1;
    $('dtPaste').disabled = !D.S.clip;
    $('dtAlign').disabled = n < 1; $('dtSize').disabled = n < 1; $('dtOrder').disabled = n < 1;
    $('dtSpace').disabled = n < 2;
    $('dtLock').disabled = n < 1; $('dtStyle').disabled = n < 2;
    if (n) {
      c = ctx(); allLocked = c.all.every(function (f) { return f.el.locked; });
      $('dtLock').textContent = allLocked ? T.unlock : T.lock;
      $('dtLock').classList.toggle('on', allLocked);
    } else { $('dtLock').textContent = T.lock; $('dtLock').classList.remove('on'); }
    $('dtGrid').classList.toggle('on', !!D.S.showGrid);
  }

  /* the designer builds its own bar in init(); the tools bar follows it */
  (function hook() {
    var oi = D.init;
    D.init = function () { var r = oi.apply(this, arguments); build(); return r; };
    if (D.inited) { build(); }
  }());

  /* right-click context menu (2026-12-02): the same actions as the toolbars, on the selection under the mouse */
  var CTX = { copy: '\u06A9\u067E\u06CC', cut: '\u0628\u0631\u0634', paste: '\u0686\u0633\u0628\u0627\u0646\u062F\u0646', dup: '\u062A\u06A9\u062B\u06CC\u0631', del: '\u062D\u0630\u0641',
    all: '\u0627\u0646\u062A\u062E\u0627\u0628 \u0647\u0645\u0647', lock: '\u0642\u0641\u0644', unlock: '\u0628\u0627\u0632 \u06A9\u0631\u062F\u0646 \u0642\u0641\u0644',
    front: '\u0622\u0648\u0631\u062F\u0646 \u0628\u0647 \u062C\u0644\u0648', back: '\u0628\u0631\u062F\u0646 \u0628\u0647 \u0639\u0642\u0628' };
  function closeCtx() { var m = $('dzCtx'); if (m && m.parentNode) { m.parentNode.removeChild(m); } }
  function openCtx(ev) {
    var t = ev.target, en, bn, id, n, c, lockAll, m, items, i, x, y, r;
    if (!D.S.report || !t.closest) { return; }
    ev.preventDefault();
    closeCtx();
    en = t.closest('[data-el]'); bn = t.closest('[data-band]');
    if (en) {
      id = en.getAttribute('data-el');
      if (!D.isSelected(id)) { D.select('element', id); }
    } else if (bn) { D.select('band', bn.getAttribute('data-band')); }
    n = D.selIds().length;
    c = n ? ctx() : { all: [] };
    lockAll = n > 0 && c.all.every(function (f) { return f.el.locked; });
    items = [
      [CTX.copy, n > 0, function () { D.copySel(false); }],
      [CTX.cut, n > 0, function () { D.copySel(true); }],
      [CTX.paste, !!D.S.clip, function () { D.pasteClip(); }],
      [CTX.dup, n > 0, function () { D.dupSel(); }],
      [CTX.del, n > 0, function () { D.deleteSel(); }],
      null,
      [lockAll ? CTX.unlock : CTX.lock, n > 0, lockOp],
      [CTX.front, n > 0, function () { orderOp('front'); }],
      [CTX.back, n > 0, function () { orderOp('back'); }],
      null,
      [ALIGN[0][1], n > 1, function () { alignOp('left'); }],
      [ALIGN[1][1], n > 1, function () { alignOp('right'); }],
      [ALIGN[2][1], n > 1, function () { alignOp('top'); }],
      [ALIGN[3][1], n > 1, function () { alignOp('bottom'); }],
      [ALIGN[4][1], n > 1, function () { alignOp('centerH'); }],
      [ALIGN[5][1], n > 1, function () { alignOp('centerV'); }],
      null,
      [CTX.all, true, function () { D.selectAll(); }]
    ];
    m = el('div', 'dz-ctx'); m.id = 'dzCtx';
    items.forEach(function (it) {
      var b;
      if (!it) { m.appendChild(el('div', 'dz-ctx-sep')); return; }
      b = el('button', 'dz-ctx-i', it[0]); b.type = 'button'; b.disabled = !it[1];
      b.onclick = function () { closeCtx(); it[2](); };
      m.appendChild(b);
    });
    document.body.appendChild(m);
    r = m.getBoundingClientRect();
    x = Math.min(ev.clientX, Math.max(0, window.innerWidth - r.width - 4));
    y = Math.min(ev.clientY, Math.max(0, window.innerHeight - r.height - 4));
    m.style.left = x + 'px'; m.style.top = y + 'px';
  }
  (function ctxHook() {
    document.addEventListener('pointerdown', function (ev) { var m = $('dzCtx'); if (m && !m.contains(ev.target)) { closeCtx(); } }, true);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { closeCtx(); } }, true);
    window.addEventListener('blur', closeCtx);
    window.addEventListener('resize', closeCtx);
    document.addEventListener('contextmenu', function (ev) {
      var sh = $('dzSheet');
      if (sh && sh.contains(ev.target)) { openCtx(ev); } else { closeCtx(); }
    });
  }());

  D.ctxMenu = { open: openCtx, close: closeCtx };
  D.tools = { align: alignOp, size: sizeOp, space: spaceOp, order: orderOp, lock: lockOp, style: styleOp, build: build };
}(window));
