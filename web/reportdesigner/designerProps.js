/* Report Designer - properties panel (Phase 2a). Uses RdD from designer.js.
   Typing updates the model and redraws the canvas (live); leaving a field
   (change event) records one undo step (commit). */
(function (root) {
  'use strict';

  var M = root.RptModel, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S, P = STR.p;
  var HEX = /^#[0-9a-fA-F]{6}$/;

  function row(parent, label, node) {
    var r = el('div', 'pr');
    r.appendChild(el('label', '', label));
    r.appendChild(node);
    parent.appendChild(r);
    return r;
  }
  function fmt(v) { return (v === undefined || v === null) ? '' : String(v); }

  function textField(get, set, max, multi) {
    var i = el(multi ? 'textarea' : 'input');
    if (!multi) { i.type = 'text'; } else { i.rows = 3; }
    i.maxLength = max || 200;
    i.value = fmt(get());
    i.oninput = function () { set(i.value); D.live(); };
    i.onchange = function () { D.commit(); };
    return i;
  }
  function numField(get, set, min, max, step) {
    var i = el('input', 'num');
    i.type = 'number'; i.min = min; i.max = max; i.step = step || 0.1;
    i.value = fmt(get());
    i.oninput = function () {
      var v = parseFloat(i.value);
      if (isNaN(v)) { return; }
      set(M.clamp(v, min, max)); D.live();
    };
    i.onchange = function () { D.commit(); };
    return i;
  }
  function selField(options, get, set, structural) {
    var s = el('select');
    options.forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; s.appendChild(x); });
    s.value = fmt(get());
    s.onchange = function () { set(s.value); D.commit({ props: !!structural }); };
    return s;
  }
  function checkField(get, set) {
    var c = el('input'), w = el('div');
    c.type = 'checkbox'; c.checked = !!get();
    c.onchange = function () { set(c.checked); D.commit(); };
    w.appendChild(c);
    return w;
  }
  function colorField(get, set) {
    var w = el('div', 'clr'), t = el('input', 'ltr'), c = el('input'), x = el('button', 'del sm', '\u00D7');
    t.type = 'text'; t.maxLength = 7; t.placeholder = '#rrggbb'; t.value = fmt(get());
    c.type = 'color'; c.value = HEX.test(t.value) ? t.value : '#000000';
    x.type = 'button'; x.title = STR.bar.none;
    t.oninput = function () {
      var v = t.value.trim();
      if (v === '' || HEX.test(v)) {
        t.classList.remove('bad'); set(v); if (v) { c.value = v; } D.live();
      } else { t.classList.add('bad'); }
    };
    t.onchange = function () { D.commit(); };
    c.oninput = function () { t.value = c.value; t.classList.remove('bad'); set(c.value); D.live(); };
    c.onchange = function () { D.commit(); };
    x.onclick = function () { t.value = ''; t.classList.remove('bad'); set(''); D.commit(); };
    w.appendChild(t); w.appendChild(c); w.appendChild(x);
    return w;
  }
  function button(text, cls, fn) {
    var b = el('button', cls, text);
    b.type = 'button'; b.onclick = fn;
    return b;
  }
  function head(box, text) { box.appendChild(el('h3', '', text)); }

  /* style key helper: empty / false removes the key */
  function setStyle(e, key, val) {
    if (!e.style) { e.style = {}; }
    if (val === '' || val === false || val === undefined) { delete e.style[key]; } else { e.style[key] = val; }
  }
  function getStyle(e, key) { return e.style ? e.style[key] : undefined; }

  /* image element strings (2026-12-02) */
  var IM = { mode: 'نحوه نمایش', fit: 'متناسب با قاب', stretch: 'کشیده در قاب', pick: 'انتخاب تصویر…', remove: 'حذف تصویر', size: 'حجم', tooBig: 'حجم تصویر بیش از ۵۰۰ کیلوبایت است' };
  if (!STR.tool.image) { STR.tool.image = 'تصویر'; }
  var DIRS = [['rtl', P.rtl], ['ltr', P.ltr], ['auto', P.auto]];
  var ALIGNS = [['start', P.alignStart], ['center', P.alignCenter], ['end', P.alignEnd]];

  var bgInput = null;
  function ensureBgInput() {
    if (bgInput) { return bgInput; }
    bgInput = el('input');
    bgInput.type = 'file';
    bgInput.accept = 'image/png,image/jpeg,image/gif';
    bgInput.style.display = 'none';
    bgInput.onchange = function () {
      var f = bgInput.files && bgInput.files[0], rd;
      bgInput.value = '';
      if (!f || !S.report) { return; }
      if (!/^image\//.test(f.type || '')) {
        if (root.RdBridge) { root.RdBridge.say(P.bgBad, true); }
        return;
      }
      rd = new FileReader();
      rd.onload = function () {
        var url = String(rd.result || ''), pg = S.report && S.report.layout.page;
        if (!pg) { return; }
        if (url.length > 2000000) {
          if (root.RdBridge) { root.RdBridge.say(P.bgTooBig, true); }
          return;
        }
        if (pg.background) { pg.background.image = url; }
        else { pg.background = { image: url, mode: 'stretch' }; }
        D.commit({ props: true });
      };
      rd.readAsDataURL(f);
    };
    document.body.appendChild(bgInput);
    return bgInput;
  }

  var imgInput = null, imgTarget = null;
  function ensureImgInput() {
    if (imgInput) { return imgInput; }
    imgInput = el('input');
    imgInput.type = 'file';
    imgInput.accept = 'image/png,image/jpeg,image/gif';
    imgInput.style.display = 'none';
    imgInput.onchange = function () {
      var f = imgInput.files && imgInput.files[0], rd, tid = imgTarget;
      imgInput.value = '';
      if (!f || !S.report || !tid) { return; }
      if (!/^image\//.test(f.type || '')) { if (root.RdBridge) { root.RdBridge.say(P.bgBad, true); } return; }
      rd = new FileReader();
      rd.onload = function () {
        var url = String(rd.result || ''), x = M.locate(S.report, tid);
        if (!x) { return; }
        if (url.length > 500000) { if (root.RdBridge) { root.RdBridge.say(IM.tooBig, true); } return; }
        x.el.image = { data: url, mode: (x.el.image && x.el.image.mode === 'stretch') ? 'stretch' : 'fit' };
        D.commit({ props: true });
      };
      rd.readAsDataURL(f);
    };
    document.body.appendChild(imgInput);
    return imgInput;
  }
  function imageRows(box, id) {
    var x = M.locate(S.report, id), e = x && x.el, btns, pick, rm;
    if (!e) { return; }
    row(box, IM.mode, selField([['fit', IM.fit], ['stretch', IM.stretch]],
      function () { return e.image && e.image.mode === 'stretch' ? 'stretch' : 'fit'; },
      function (v) { var q = M.locate(S.report, id); if (q) { if (!q.el.image) { q.el.image = { data: '', mode: 'fit' }; } q.el.image.mode = v === 'stretch' ? 'stretch' : 'fit'; } }, true));
    btns = el('div'); btns.style.display = 'flex'; btns.style.gap = '6px';
    pick = el('button', 'act', IM.pick); pick.type = 'button';
    pick.onclick = function () { imgTarget = id; ensureImgInput().click(); };
    btns.appendChild(pick);
    if (e.image && e.image.data) {
      rm = el('button', 'del', IM.remove); rm.type = 'button';
      rm.onclick = function () { var q = M.locate(S.report, id); if (q) { q.el.image = { data: '', mode: q.el.image ? q.el.image.mode : 'fit' }; D.commit({ props: true }); } };
      btns.appendChild(rm);
      row(box, IM.size, el('span', 'ltr', Math.max(1, Math.round(e.image.data.length / 1370)) + ' KB'));
    }
    row(box, '', btns);
  }

  function reportProps(box) {
    var h = S.report.header, pg = S.report.layout.page, sizes = [], custom;
    head(box, P.report);
    row(box, P.name, textField(function () { return h.name; }, function (v) { h.name = v; }, 120));
    row(box, P.category, textField(function () { return h.category; }, function (v) { h.category = v; }, 200));
    row(box, P.description, textField(function () { return h.description; }, function (v) { h.description = v; }, 500, true));
    row(box, P.kind, selField([['table', P.kindTable]], function () { return h.kind; }, function (v) { h.kind = v; }));
    if (root.RdCharts) {
      row(box, '', button(root.RdUi.STR.cp ? root.RdUi.STR.cp.btn : 'نمودارها…', 'act', function () { root.RdCharts.open(); }));
    }

    head(box, P.page);
    Object.keys(M.PAGE_SIZES).forEach(function (k) { sizes.push([k, k]); });
    sizes.push(['Custom', 'Custom']);
    custom = pg.size === 'Custom';
    row(box, P.size, selField(sizes, function () { return pg.size; }, function (v) {
      pg.size = v; if (v !== 'Custom') { M.applyPageSize(pg); }
    }, true));
    row(box, P.orientation, selField([['portrait', P.portrait], ['landscape', P.landscape]],
      function () { return pg.orientation; },
      function (v) {
        var t;
        if (v === pg.orientation) { return; }
        pg.orientation = v;
        if (pg.size === 'Custom') { t = pg.widthMm; pg.widthMm = pg.heightMm; pg.heightMm = t; }
        else { M.applyPageSize(pg); }
      }, true));
    var wf = numField(function () { return pg.widthMm; }, function (v) { pg.widthMm = v; }, 50, 1500, 1);
    var hf = numField(function () { return pg.heightMm; }, function (v) { pg.heightMm = v; }, 50, 2000, 1);
    wf.disabled = !custom; hf.disabled = !custom;
    row(box, P.width, wf);
    row(box, P.height, hf);
    row(box, P.direction, selField([['rtl', P.rtl], ['ltr', P.ltr]], function () { return pg.direction; }, function (v) { pg.direction = v; }));
    head(box, P.margins);
    [['top', P.top], ['right', P.right], ['bottom', P.bottom], ['left', P.left]].forEach(function (m) {
      row(box, m[1], numField(function () { return pg.margins[m[0]]; }, function (v) { pg.margins[m[0]] = v; }, 0, 100, 1));
    });

    /* optional page background image: a scanned ready-made form; fields are
       laid out on top of it and the print carries it (saved in the .rptx) */
    head(box, P.bgImage);
    row(box, P.bgMode, selField([[true, P.bgStretch], [false, P.bgCenter]],
      function () { return !pg.background || pg.background.mode !== 'center'; },
      function (v) {
        if (!pg.background) { return; }
        pg.background.mode = (v === true || v === 'true') ? 'stretch' : 'center';
      }));
    var bgBtns = el('div');
    bgBtns.style.display = 'flex';
    bgBtns.style.gap = '6px';
    var pickBtn = el('button', 'act', P.bgPick);
    pickBtn.type = 'button';
    pickBtn.onclick = function () { ensureBgInput().click(); };
    bgBtns.appendChild(pickBtn);
    if (pg.background && pg.background.image) {
      var rmBtn = el('button', 'del', P.bgRemove);
      rmBtn.type = 'button';
      rmBtn.onclick = function () { delete pg.background; D.commit({ props: true }); };
      bgBtns.appendChild(rmBtn);
      row(box, P.bgSize, el('span', 'ltr', Math.max(1, Math.round(pg.background.image.length / 1370)) + ' KB'));
    }
    row(box, '', bgBtns);
  }

  function bandProps(box) {
    var f = D.selBand(), id, b;
    if (!f) { return; }
    id = f.band.id; b = f.band;
    head(box, P.band);
    row(box, P.bandType, el('div', '', STR.band[b.type]));
    row(box, P.height, numField(function () { var x = M.locateBand(S.report, id); return x ? x.band.heightMm : ''; },
      function (v) { var x = M.locateBand(S.report, id); if (x) { x.band.heightMm = v; } }, 1, 2000, 1));
    /* optional frame around the band: on/off, thickness, colour */
    row(box, P.frame, checkField(
      function () { var x = M.locateBand(S.report, id); return !!(x && x.band.frame); },
      function (v) {
        var x = M.locateBand(S.report, id);
        if (!x) { return; }
        if (v) {
          if (!x.band.frame) { x.band.frame = { borderMm: 0.3, borderColor: '#000000' }; }
        } else { delete x.band.frame; }
        D.commit({ props: true });   /* re-render so the thickness/colour rows fill in */
      }));
    row(box, P.borderMm, numField(
      function () { var x = M.locateBand(S.report, id); return x && x.band.frame ? x.band.frame.borderMm : ''; },
      function (v) {
        var x = M.locateBand(S.report, id);
        if (!x) { return; }
        if (!x.band.frame) { x.band.frame = { borderMm: 0.3, borderColor: '#000000' }; }
        x.band.frame.borderMm = v;
        if (!v) { delete x.band.frame; }
      }, 0, 5, 0.1));
    row(box, P.borderColor, colorField(
      function () { var x = M.locateBand(S.report, id); return x && x.band.frame ? x.band.frame.borderColor : ''; },
      function (v) { var x = M.locateBand(S.report, id); if (x && x.band.frame) { x.band.frame.borderColor = v; } }));
    row(box, '', button(P.bandDel, 'del', D.deleteSel));
  }

  function elementProps(box) {
    var f = D.selEl(), id, e, textual, isLine, vert, fields, opts, cur;
    if (!f) { return; }
    id = f.el.id; e = f.el;
    textual = e.type !== 'line' && e.type !== 'rect' && e.type !== 'image';
    isLine = e.type === 'line';
    vert = isLine && e.hMm > e.wMm;
    function E() { var x = M.locate(S.report, id); return x ? x.el : { style: {} }; }
    /* several elements selected: look and size edits apply to ALL of them
       (mode 'text' skips lines and rectangles, 'nonline' skips lines); position,
       text and binding stay per element (primary only) */
    var selIdList = D.selIds ? D.selIds() : [id];
    function eachE(fn, mode) {
      var did = false;
      selIdList.forEach(function (i) {
        var x = M.locate(S.report, i), t;
        if (!x) { return; }
        t = x.el.type;
        if (mode === 'text' && (t === 'line' || t === 'rect' || t === 'image')) { return; }
        if (mode === 'nonline' && t === 'line') { return; }
        fn(x.el); did = true;
      });
      if (!did) { fn(E()); }
    }
    head(box, P.elem + ': ' + STR.tool[e.type]);
    if (selIdList.length > 1) {
      box.appendChild(el('div', 'pr multi-note', selIdList.length + ' عنصر انتخاب شده: تغییرات ظاهری و اندازه روی همه اعمال می‌شود'));
    }
    row(box, P.x, numField(function () { return E().xMm; }, function (v) { E().xMm = v; }, -1000, 5000, 0.5));
    row(box, P.y, numField(function () { return E().yMm; }, function (v) { E().yMm = v; }, -1000, 5000, 0.5));
    if (isLine) {
      row(box, P.lineDir, selField([[true, P.lineV], [false, P.lineH]],
        function () { var x = M.locate(S.report, id); return x ? x.el.hMm > x.el.wMm : false; },
        function (v) {
          var x = M.locate(S.report, id);
          if (!x) { return; }
          if (v === true || v === 'true') {
            if (x.el.wMm > 0 && x.el.hMm === 0) { x.el.hMm = x.el.wMm; x.el.wMm = 0; }
          } else {
            if (x.el.hMm > 0 && x.el.wMm === 0) { x.el.wMm = x.el.hMm; x.el.hMm = 0; }
          }
          D.commit({ props: true });
        }));
      row(box, P.lineLength, numField(function () { return vert ? E().hMm : E().wMm; },
        function (v) { if (vert) { E().hMm = v; } else { E().wMm = v; } }, 0, 5000, 0.5));
    } else {
      row(box, P.width, numField(function () { return E().wMm; }, function (v) { eachE(function (x) { x.wMm = v; }, 'nonline'); }, 0, 5000, 0.5));
      row(box, P.height, numField(function () { return E().hMm; }, function (v) { eachE(function (x) { x.hMm = v; }, 'nonline'); }, 0, 5000, 0.5));
    }
    if (e.type === 'image') { imageRows(box, id); }
    if (e.type === 'label') {
      row(box, P.text, textField(function () { return E().text; }, function (v) { E().text = v; }, 2000, true));
    }
    if (e.type === 'field') {
      row(box, P.binding, textField(function () { return E().binding; }, function (v) { E().binding = v; }, 200));
      if (root.RdExpr && STR.x) {
        row(box, '', button(STR.x.btn, 'act', function () {
          root.RdExpr.open(E().binding, function (b) {
            var x = M.locate(S.report, id);
            if (x) { x.el.binding = b; }
            D.commit({ props: true });
          });
        }));
      }
      fields = M.allFields(S.report);
      if (fields.length) {
        opts = [['', P.noField]]; cur = '';
        fields.forEach(function (q) {
          opts.push([q.binding, q.ds.alias + ' . ' + q.col]);
          if (q.binding === e.binding) { cur = q.binding; }
        });
        row(box, P.pickField, selField(opts, function () { return cur; }, function (v) { if (v) { E().binding = v; } }, true));
      }
    }
    if (textual) {
      row(box, P.direction, selField(DIRS, function () { return E().direction; }, function (v) { eachE(function (x) { x.direction = v; }, 'text'); }));
      row(box, P.fontSize, numField(function () { return getStyle(E(), 'fontSize'); },
        function (v) { eachE(function (x) { setStyle(x, 'fontSize', v); }, 'text'); }, 4, 200, 0.5));
      row(box, P.bold, checkField(function () { return getStyle(E(), 'bold'); }, function (v) { eachE(function (x) { setStyle(x, 'bold', v); }, 'text'); }));
      row(box, P.italic, checkField(function () { return getStyle(E(), 'italic'); }, function (v) { eachE(function (x) { setStyle(x, 'italic', v); }, 'text'); }));
      row(box, P.align, selField(ALIGNS, function () { return getStyle(E(), 'align') || 'start'; }, function (v) { eachE(function (x) { setStyle(x, 'align', v); }, 'text'); }));
      row(box, P.color, colorField(function () { return getStyle(E(), 'color'); }, function (v) { eachE(function (x) { setStyle(x, 'color', v); }, 'text'); }));
    }
    if (e.type === 'rect' || textual) {
      row(box, P.fill, colorField(function () { return getStyle(E(), 'fill'); }, function (v) { eachE(function (x) { setStyle(x, 'fill', v); }, 'nonline'); }));
    }
    row(box, isLine ? P.borderMm : P.borderMm, numField(function () { return getStyle(E(), 'borderMm'); },
      function (v) { eachE(function (x) { setStyle(x, 'borderMm', v === 0 && x.type !== 'line' ? '' : v); }); }, 0, 5, 0.1));
    row(box, P.borderColor, colorField(function () { return getStyle(E(), 'borderColor'); }, function (v) { eachE(function (x) { setStyle(x, 'borderColor', v); }); }));
    row(box, '', button(STR.bar.dup, 'act', D.dupSel));
    row(box, '', button(STR.bar.del, 'del', D.deleteSel));
  }

  D.renderProps = function () {
    var box = document.getElementById('dzProps');
    if (!box || !S.report) { return; }
    box.textContent = '';
    if (S.sel.kind === 'element' && D.selEl()) { elementProps(box); }
    else if (S.sel.kind === 'band' && D.selBand()) { bandProps(box); }
    else { reportProps(box); }
  };

  window.addEventListener('load', function () { D.init(); });
}(window));
