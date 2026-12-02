/* Report Designer - chart manager (Phase 5b). Dialog opened from the report properties (design
   tab) and from the test-run tab: list, add, edit and delete the charts of the open report.
   A chart sits in the report header or the report footer band; saving it grows that band so the
   chart fits. Charts are drawn by charts.js in the paper preview, print, PDF and are stored in the
   report's `charts` array. Everything is put into the page with textContent / value only. */
(function (root) {
  'use strict';

  var M = root.RptModel, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S, C = root.RptCharts;

  var T = STR.cp = {
    btn: 'نمودارها…', title: 'نمودارها', add: 'افزودن نمودار…', edit: 'ویرایش', del: 'حذف', close: 'بستن',
    none: 'هنوز نموداری تعریف نشده است. نمودار در پیش‌نمایش صفحه، چاپ و PDF نشان داده می‌شود.',
    editTitle: 'مشخصات نمودار', ok: 'تایید', cancel: 'انصراف',
    chTitle: 'عنوان', type: 'نوع', band: 'باند', category: 'فیلد دسته', value: 'فیلد مقدار', agg: 'تابع',
    x: 'X (mm)', y: 'Y (mm)', w: 'عرض (mm)', h: 'ارتفاع (mm)', maxCat: 'حداکثر دسته‌ها', pick: '— انتخاب —',
    fit: 'ارتفاع باند به اندازه نمودار بزرگ می‌شود.',
    errCategory: 'فیلد دسته را انتخاب کنید.', errValue: 'فیلد مقدار را انتخاب کنید (یا تابع «تعداد» را بگذارید).',
    noFields: 'ابتدا در تب «طراحی» یک منبع داده اضافه کنید.', limit: 'به سقف تعداد نمودار رسیده‌اید.',
    confirmDel: 'این نمودار حذف شود؟',
    types: { bar: 'ستونی', line: 'خطی', pie: 'دایره‌ای' },
    aggs: { sum: 'جمع', count: 'تعداد', avg: 'میانگین', min: 'کمینه', max: 'بیشینه' }
  };

  function charts() { if (!S.report.charts) { S.report.charts = []; } return S.report.charts; }
  function rowOf(label, node) { var r = el('div', 'pr'); r.appendChild(el('label', '', label)); r.appendChild(node); return r; }
  function sel(options, value) {
    var s = el('select');
    options.forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; s.appendChild(x); });
    s.value = value;
    return s;
  }
  function num(value, min, max, step) {
    var i = el('input', 'num');
    i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = String(value);
    return i;
  }

  function fieldOptions(current) {
    var opts = [['', T.pick]], seen = false;
    M.allFields(S.report).forEach(function (q) {
      opts.push([q.binding, q.ds.alias + ' . ' + q.col]);
      if (q.binding === current) { seen = true; }
    });
    if (current && !seen) { opts.push([current, current]); }
    return opts;
  }

  function apply(chart) {
    var list = charts(), i, b, need;
    b = M.ensureBand(S.report, chart.band);
    if (b) {
      need = M.round2(chart.yMm + chart.hMm + 1);
      if (b.heightMm < need) { b.heightMm = Math.min(2000, need); }
    }
    for (i = 0; i < list.length; i += 1) { if (list[i].id === chart.id) { list[i] = chart; D.commit({ props: true }); return; } }
    list.push(chart);
    D.commit({ props: true });
  }

  function editChart(existing, done) {
    var c = C.normalize(existing || C.newChart(S.report)), body = el('div', 'cp-form'), err = el('div', 'bad'),
      title = el('input'), type = sel(C.TYPES.map(function (k) { return [k, T.types[k]]; }), c.type),
      band = sel(C.BANDS.map(function (k) { return [k, STR.band[k]]; }), c.band),
      cat = sel(fieldOptions(c.category), c.category), val = sel(fieldOptions(c.value), c.value),
      agg = sel(C.AGGS.map(function (k) { return [k, T.aggs[k]]; }), c.agg),
      x = num(c.xMm, 0, 2000, 1), y = num(c.yMm, 0, 2000, 1), w = num(c.wMm, 20, 1000, 1), h = num(c.hMm, 15, 1000, 1),
      mx = num(c.maxCategories, 1, C.MAX_CATS, 1);
    title.type = 'text'; title.maxLength = 120; title.value = c.title;
    [['chTitle', title], ['type', type], ['band', band], ['category', cat], ['agg', agg], ['value', val], ['x', x], ['y', y],
      ['w', w], ['h', h], ['maxCat', mx]].forEach(function (p) { body.appendChild(rowOf(T[p[0]], p[1])); });
    body.appendChild(el('p', 'hint', T.fit));
    body.appendChild(err);
    if (!M.allFields(S.report).length) { err.textContent = T.noFields; }
    U.modal({
      title: T.editTitle, body: body,
      buttons: [
        { text: T.ok, onClick: function () {
          var n = C.normalize({
            id: c.id, type: type.value, title: title.value, band: band.value, category: cat.value, value: val.value,
            agg: agg.value, xMm: x.value, yMm: y.value, wMm: w.value, hMm: h.value, maxCategories: mx.value
          }), bad = C.validate(n);
          if (bad.indexOf('category') >= 0) { err.textContent = T.errCategory; return false; }
          if (bad.indexOf('value') >= 0) { err.textContent = T.errValue; return false; }
          apply(n);
          if (done) { done(); }
        } },
        { text: T.cancel, cls: 'del' }
      ]
    });
  }

  /* onDone (optional) runs when the manager dialog is closed, so a caller can redraw */
  function open(onDone) {
    var box = el('div', 'cp-list'), mod;
    if (!S.report) { return; }
    function refresh() {
      var list = charts();
      box.textContent = '';
      if (!list.length) { box.appendChild(el('p', 'hint', T.none)); }
      list.forEach(function (c) {
        var r = el('div', 'cp-row'), nm = (c.title || T.types[c.type] || c.type) + '  \u00B7  ' + (T.types[c.type] || c.type) +
          '  \u00B7  ' + (STR.band[c.band] || c.band), eb = el('button', 'act sm', T.edit), db = el('button', 'del sm', T.del);
        eb.type = 'button'; db.type = 'button';
        eb.onclick = function () { editChart(c, refresh); };
        db.onclick = function () {
          U.confirmBox(T.confirmDel, function () {
            var l = charts(), i = l.indexOf(c);
            if (i >= 0) { l.splice(i, 1); D.commit({ props: true }); refresh(); }
          });
        };
        r.appendChild(el('span', 'cp-nm', nm)); r.appendChild(eb); r.appendChild(db);
        box.appendChild(r);
      });
    }
    refresh();
    mod = U.modal({
      title: T.title, body: box, onClose: onDone || null,
      buttons: [
        { text: T.add, onClick: function () {
          if (charts().length >= C.MAX_CHARTS) { box.appendChild(el('p', 'bad', T.limit)); return false; }
          editChart(null, refresh);
          return false;
        } },
        { text: T.close, cls: 'del' }
      ]
    });
  }

  root.RdCharts = { open: open };
}(window));
