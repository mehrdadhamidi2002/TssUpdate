/* Report Designer - conditions panel (Phase 3). Third tab of the side area.
   Model functions: condModel.js (RptModel.COND). Everything that comes from the
   database or from the user is put into the page with textContent / value only. */
(function (root) {
  'use strict';

  var M = root.RptModel, C = M.COND, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S;
  var B = root.RdBridge;

  var T = STR.c = {
    title: 'شرایط گزارش',
    hint: 'شرط‌ها هنگام اجرای گزارش از کاربر پرسیده می‌شوند. هر شرط یک پارامتر یا یک ستون از منبع داده است و مقدارها همیشه به‌صورت پارامتر به پایگاه داده می‌روند.',
    none: 'هنوز شرطی تعریف نشده است.',
    noSources: 'ابتدا در تب «داده‌ها» یک منبع داده اضافه کنید.',
    addParams: 'افزودن همه پارامترها', addCol: 'افزودن شرط ستون', pickCol: '— ستون —',
    caption: 'عنوان', name: 'نام', type: 'نوع داده', ops: 'عملگرها', defOp: 'عملگر پیش‌فرض',
    def1: 'مقدار پیش‌فرض', def2: 'مقدار دوم', required: 'الزامی', visible: 'نمایش به کاربر', remove: 'حذف',
    dup: 'برای این ستون قبلاً شرط تعریف شده است',
    limit: 'به سقف تعداد شرط‌ها رسیده‌اید', added: 'شرط افزوده شد', paramsAdded: 'شرط از پارامترها افزوده شد',
    srcParameter: 'پارامتر', srcColumn: 'ستون', procNote: 'پارامترهای رویه ذخیره‌شده فقط تعریف می‌شوند؛ اجرای آزمایشی رویه‌ها هنوز فعال نیست.',
    yes: 'بله', no: 'خیر', any: '—',
    types: { text: 'متن', integer: 'عدد صحیح', decimal: 'عدد اعشاری', jalaliDate: 'تاریخ شمسی', bool: 'بله/خیر' },
    opsText: {
      eq: 'مساوی', ne: 'نامساوی', gt: 'بزرگ‌تر', ge: 'بزرگ‌تر یا مساوی', lt: 'کوچک‌تر', le: 'کوچک‌تر یا مساوی',
      between: 'بین', 'in': 'در فهرست', contains: 'شامل', startsWith: 'شروع با', isNull: 'خالی است'
    }
  };

  function $(id) { return document.getElementById(id); }
  function say(t, bad) { if (B) { B.say(t, bad); } }
  function button(text, cls, fn) {
    var b = el('button', cls, text);
    b.type = 'button'; b.onclick = fn;
    return b;
  }
  function changed() { D.commit({ props: true }); }
  function row(parent, label, node) {
    var r = el('div', 'pr');
    r.appendChild(el('label', '', label));
    r.appendChild(node);
    parent.appendChild(r);
  }
  function textInput(get, set, max, ltr) {
    var i = el('input');
    i.type = 'text'; i.maxLength = max; i.value = get();
    if (ltr) { i.dir = 'ltr'; }
    i.oninput = function () { set(i.value); };
    i.onchange = function () { D.commit(); };
    return i;
  }
  function select(options, value, onChange) {
    var s = el('select');
    options.forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; s.appendChild(x); });
    s.value = value;
    s.onchange = function () { onChange(s.value); };
    return s;
  }
  function check(value, onChange) {
    var c = el('input');
    c.type = 'checkbox'; c.checked = !!value;
    c.onchange = function () { onChange(c.checked); };
    return c;
  }

  function sourceOf(c) { return M.findDataSource(S.report, c.dataSourceId); }

  /* ----------------------------------------------------------------- one card */
  function card(c) {
    var box = el('div', 'ds-card'), head = el('div', 'ds-head'), ds = sourceOf(c), ops, wrap, isParam = c.source === 'parameter', v;
    head.appendChild(el('span', 'ds-badge', isParam ? T.srcParameter : T.srcColumn));
    head.appendChild(el('span', 'nm', c.caption || c.name));
    head.appendChild(button('\u00D7', 'del', function () { C.remove(S.report, c.id); changed(); }));
    box.appendChild(head);
    box.appendChild(el('div', 'ds-sub', (ds ? ds.alias + ' . ' : '') + c.name));
    row(box, T.caption, textInput(function () { return c.caption; }, function (v2) { c.caption = v2; }, 120, false));
    row(box, T.type, select(C.TYPES.map(function (t) { return [t, T.types[t]]; }), c.dataType,
      function (v2) { C.setDataType(c, v2); changed(); }));
    if (!isParam) {
      ops = el('div', 'cd-ops');
      C.TYPE_OPS[c.dataType].forEach(function (op) {
        var lab = el('label', 'cd-op'), cb = check(c.operators.indexOf(op) >= 0, function (on) {
          C.toggleOperator(c, op, on); changed();
        });
        lab.appendChild(cb);
        lab.appendChild(el('span', '', T.opsText[op]));
        ops.appendChild(lab);
      });
      row(box, T.ops, ops);
      if (c.operators.length > 1) {
        row(box, T.defOp, select(c.operators.map(function (o) { return [o, T.opsText[o]]; }), c.operators[0],
          function (v2) { C.setDefaultOperator(c, v2); changed(); }));
      }
    }
    if (c.dataType === 'bool') {
      wrap = select([['', T.any], ['1', T.yes], ['0', T.no]], c.defaultValue, function (v2) { c.defaultValue = v2; D.commit(); });
      row(box, T.def1, wrap);
    } else {
      v = textInput(function () { return c.defaultValue; }, function (v2) { c.defaultValue = v2; }, C.LIM.maxValue, true);
      row(box, T.def1, v);
      if (c.operators.indexOf('between') >= 0) {
        row(box, T.def2, textInput(function () { return c.defaultValue2; }, function (v2) { c.defaultValue2 = v2; }, C.LIM.maxValue, true));
      }
    }
    row(box, T.required, check(c.required, function (on) { c.required = on; D.commit(); }));
    row(box, T.visible, check(c.visible !== false, function (on) { c.visible = on; D.commit(); }));
    return box;
  }

  /* ------------------------------------------------------- per data source bar */
  function sourceBar(ds) {
    var box = el('div', 'ds-card'), pend = C.pendingParameters(S.report, ds), sel, cols = ds.columns || [];
    box.appendChild(el('div', 'ds-head')).appendChild(el('span', 'nm', ds.alias));
    box.appendChild(el('div', 'ds-sub', ds.schema + '.' + ds.object));
    if (ds.kind === 'procedure') { box.appendChild(el('div', 'hint', T.procNote)); }
    if (pend) {
      box.appendChild(button(T.addParams + ' (' + pend + ')', 'act sm', function () {
        var n = C.addParameters(S.report, ds);
        if (!n) { say(T.limit, true); return; }
        changed(); say(n + ' ' + T.paramsAdded);
      }));
    }
    if (cols.length) {
      sel = el('select'); sel.className = 'ltr';
      sel.appendChild(el('option', '', T.pickCol)).value = '';
      cols.forEach(function (col) {
        var o = el('option', '', col.name); o.value = col.name; sel.appendChild(o);
      });
      box.appendChild(el('div', 'ds-manual')).appendChild(sel);
      box.lastChild.appendChild(button(T.addCol, 'act sm', function () {
        var c;
        if (!sel.value) { return; }
        c = C.addColumn(S.report, ds, sel.value);
        if (!c) { say(C.has(S.report, ds.id, 'column', sel.value) ? T.dup : T.limit, true); return; }
        changed(); say(T.added);
      }));
    }
    return box;
  }

  function render() {
    var box = $('dzCond'), top, list;
    if (!box || !S.report) { return; }
    top = box.scrollTop;
    box.textContent = '';
    box.appendChild(el('h3', '', T.title));
    box.appendChild(el('p', 'hint', T.hint));
    if (!S.report.dataSources.length) {
      box.appendChild(el('p', 'hint', T.noSources));
      box.scrollTop = top;
      return;
    }
    S.report.dataSources.forEach(function (ds) { box.appendChild(sourceBar(ds)); });
    list = C.list(S.report);
    box.appendChild(el('h3', '', T.title + ' (' + list.length + ')'));
    if (!list.length) { box.appendChild(el('p', 'hint', T.none)); }
    list.forEach(function (c) { box.appendChild(card(c)); });
    box.scrollTop = top;
  }

  /* three side tabs: properties, data, conditions */
  function showSide(which) {
    ['Props', 'Data', 'Cond'].forEach(function (k) {
      var panel = $('dz' + k), tab = $('side' + k);
      if (panel) { panel.hidden = (k !== which); }
      if (tab) { tab.classList.toggle('on', k === which); }
    });
  }
  ['Props', 'Data', 'Cond'].forEach(function (k) {
    var b = $('side' + k);
    if (b) { b.onclick = function () { showSide(k); }; }
  });

  /* redrawn together with the properties panel (after every commit, undo, load) */
  var renderProps = D.renderProps;
  D.renderProps = function () { renderProps(); render(); };
  D.renderCond = render;
  D.showSide = showSide;
}(window));
