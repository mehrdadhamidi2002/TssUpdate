/* Report Designer - expression editor dialog (Phase 5a).
   Opened from the properties panel of a field element (button next to the binding box).
   The text is checked live with RptExpr.parse; the sample result is computed from the first
   row of the last test run (RdRun.getLast), with the same getter and aggregates as the paper
   preview. Everything is put into the page with textContent / value only. */
(function (root) {
  'use strict';

  var M = root.RptModel, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S, X = root.RptExpr;

  var T = STR.x = {
    btn: 'ویرایشگر عبارت…', title: 'ویرایشگر عبارت', ok: 'تایید', cancel: 'انصراف',
    fields: 'فیلدها', funcs: 'توابع و مقادیر', insert: 'درج', pickField: '— فیلد —', pickFn: '— تابع —',
    hint: 'مثال: Fields.Qty * Fields.Price  یا  If(Fields.Amount > 1000, "بالا", "پایین")',
    valid: 'عبارت معتبر است.', empty: 'عبارت را بنویسید.',
    result: 'نتیجه نمونه', noRun: 'برای دیدن نتیجه نمونه، یک‌بار در تب «اجرای آزمایشی» گزارش را اجرا کنید.',
    sampleRow: 'ردیف اول آخرین اجرا', unknown: 'فیلد ناشناخته در منابع داده:',
    tooLong: 'عبارت بلندتر از حد مجاز است.', pos: 'نویسه',
    e: {
      empty: 'عبارت خالی است.', tooLong: 'عبارت بیش از ۱۹۷ نویسه است.', number: 'عدد بیش از حد بلند است.',
      string: 'متن بسته نشده است.', char: 'نویسه نامعتبر:', field: 'نام فیلد نامعتبر است (Fields.Name یا Fields.[Col Name]).',
      unexpected: 'نشانه غیرمنتظره:', eof: 'عبارت ناقص است.', expected: 'انتظار می‌رفت:',
      args: 'تعداد آرگومان‌های تابع درست نیست:', unknownFn: 'تابع ناشناخته:', unknownName: 'نام ناشناخته:',
      badAgg: 'توابع جمع (Sum، Avg، Min، Max، Count) یک فیلد می‌گیرند:', depth: 'عبارت بیش از حد تو در تو است.',
      nodes: 'عبارت بیش از حد پیچیده است.', eval: 'خطا در محاسبه.'
    }
  };

  function errText(e) {
    var s = T.e[e.code] || e.code;
    if (e.a) { s += ' ' + e.a; }
    return s + '  (' + T.pos + ' ' + (e.pos + 1) + ')';
  }

  /* what to put in the box when the dialog opens */
  function initialText(binding) {
    var b = String(binding || '').trim(), m;
    if (X.isExpr(b)) { return X.unwrap(b); }
    m = /^\{(.+)\}$/.exec(b);
    return m && /^(Fields\.|(Page)?(Sum|Count|Avg|Min|Max)\s*\()/i.test(m[1]) ? m[1] : '';
  }

  function sampleCtx() {
    var last = root.RdRun && root.RdRun.getLast ? root.RdRun.getLast() : null, R = root.RptRender, get, all = [], i;
    if (!last || !last.rows || !last.rows.length || !R) { return null; }
    get = R.makeGetter(S.report, last);
    for (i = 0; i < last.rows.length; i += 1) { all.push(i); }
    return {
      row: 0, page: 1, pages: 1, today: '', user: '', get: get,
      aggregate: function (fn, page, ref) { return R.aggregateValue({ fn: fn, page: page, ref: ref }, get, last.rows.length, all); }
    };
  }

  function insertAt(ta, text) {
    var a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
    if (typeof a !== 'number') { a = b = v.length; }
    ta.value = v.slice(0, a) + text + v.slice(b);
    ta.selectionStart = ta.selectionEnd = a + text.length;
    ta.focus();
    ta.dispatchEvent(new Event('input'));
  }

  /* onOk(binding) is called with the finished {=...} text */
  function open(binding, onOk) {
    var body = el('div', 'ex-body'), ta = el('textarea', 'ex-txt'), st = el('div', 'ex-status'), res = el('div', 'ex-res'),
      fr = el('div', 'row'), fnr = el('div', 'row'), fsel = el('select'), fnsel = el('select'), cur = { ok: false };
    ta.dir = 'ltr'; ta.rows = 4; ta.maxLength = X.MAX_INNER; ta.spellcheck = false; ta.value = initialText(binding);
    ta.id = 'exTxt';
    st.id = 'exStatus'; res.id = 'exRes';

    function check() {
      var src = ta.value, p, known, unk, ctx, r, line;
      res.textContent = ''; res.className = 'ex-res';
      if (!src.trim()) { cur.ok = false; st.textContent = T.empty; st.className = 'ex-status'; return; }
      p = X.parse(src);
      if (!p.ok) { cur.ok = false; st.textContent = errText(p.error); st.className = 'ex-status bad'; return; }
      cur.ok = true;
      known = M.allFields(S.report).map(function (q) { return q.binding; });
      unk = X.unknownFields(p.fields, known);
      if (unk.length && known.length) { st.textContent = T.unknown + ' ' + unk.join(', '); st.className = 'ex-status bad'; }
      else { st.textContent = T.valid; st.className = 'ex-status ok'; }
      ctx = sampleCtx();
      if (!ctx) { res.textContent = T.noRun; res.className = 'ex-res mute'; return; }
      r = X.run(X.wrap(src), ctx);
      line = el('span', r.ok ? 'ltr' : 'ltr bad', r.ok ? (r.text === '' ? '\u2205' : r.text) : errText(r.error));
      res.appendChild(el('span', 'mute', T.result + ' (' + T.sampleRow + '): '));
      res.appendChild(line);
    }
    ta.oninput = check;

    fsel.appendChild(el('option', '', T.pickField)).value = '';
    M.allFields(S.report).forEach(function (q) {
      var o = el('option', '', q.ds.alias + ' . ' + q.col);
      o.value = q.binding.slice(1, -1);               /* Fields.Col, without the braces */
      fsel.appendChild(o);
    });
    fnsel.appendChild(el('option', '', T.pickFn)).value = '';
    X.SIGNATURES.forEach(function (s) {
      var o = el('option', 'ltr', s), i = s.indexOf('(');
      o.value = i >= 0 ? s.slice(0, i + 1) : s;
      fnsel.appendChild(o);
    });
    function insBtn(sel) {
      var b = el('button', 'act sm', T.insert);
      b.type = 'button';
      b.onclick = function () { if (sel.value) { insertAt(ta, sel.value); sel.value = ''; } };
      return b;
    }
    fr.appendChild(el('label', 'dz-lbl', T.fields)); fr.appendChild(fsel); fr.appendChild(insBtn(fsel));
    fnr.appendChild(el('label', 'dz-lbl', T.funcs)); fnr.appendChild(fnsel); fnr.appendChild(insBtn(fnsel));
    body.appendChild(el('p', 'hint ltr', T.hint));
    body.appendChild(ta); body.appendChild(st); body.appendChild(fr); body.appendChild(fnr); body.appendChild(res);
    check();
    U.modal({
      title: T.title, body: body,
      buttons: [
        { text: T.ok, onClick: function () {
          check();
          if (!cur.ok) { return false; }
          if (X.wrap(ta.value).length > 200) { st.textContent = T.tooLong; st.className = 'ex-status bad'; return false; }
          onOk(X.wrap(ta.value));
        } },
        { text: T.cancel, cls: 'del' }
      ]
    });
    setTimeout(function () { ta.focus(); }, 0);
  }

  root.RdExpr = { open: open, initialText: initialText };
}(window));
