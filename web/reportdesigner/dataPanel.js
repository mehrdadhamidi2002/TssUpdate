/* Report Designer - data sources panel (Phase 2b). Uses RdD (designer.js) and
   the model functions of rptModel.js. Host actions: listDataObjects and
   describeSource (read-only catalog queries, see uReportCatalog.pas).
   Names that come from the database are shown with textContent only. */
(function (root) {
  'use strict';

  var M = root.RptModel, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S, T = STR.d;
  var B = root.RdBridge;
  var open = {};                 /* data source id -> expanded */
  var KINDS = ['table', 'view', 'procedure', 'function'];

  function $(id) { return document.getElementById(id); }
  function say(t, bad) { if (B) { B.say(t, bad); } }
  function button(text, cls, fn) {
    var b = el('button', cls, text);
    b.type = 'button'; b.onclick = fn;
    return b;
  }
  function changed() { D.commit({ props: true }); }

  /* the host refuses duplicate column names; result sets may contain them */
  function uniqueColumns(cols) {
    var seen = {};
    return (cols || []).filter(function (c) {
      var k = '$' + String(c.name || '').toLowerCase();
      if (!c.name || seen[k]) { return false; }
      seen[k] = true;
      return true;
    });
  }
  function describe(schema, name, kind) {
    return B.host('describeSource', { schema: schema, name: name, kind: kind }).then(function (info) {
      info.columns = uniqueColumns(info.columns);
      return info;
    });
  }

  /* ------------------------------------------------------------ the picker */
  function pickDialog() {
    var body = el('div'), bar = el('div', 'pk-bar'), q = el('input'), ks = el('select'),
      list = el('div', 'pk-list'), note = el('p', 'hint'), mh, timer = 0, seq = 0, adding = false,
      reportId;
    if (!B || !B.has) { say(STR.m.offline, true); return; }
    if (S.report.dataSources.length >= M.LIM.maxDataSources) { say(T.limit, true); return; }
    reportId = S.report.header.id;
    q.type = 'text'; q.maxLength = 100; q.placeholder = T.search; q.dir = 'ltr';
    [''].concat(KINDS).forEach(function (k) {
      var o = el('option', '', k ? T.kind[k] : T.kindAll); o.value = k; ks.appendChild(o);
    });
    bar.appendChild(q); bar.appendChild(ks);
    body.appendChild(bar); body.appendChild(list); body.appendChild(note);

    function add(o) {
      if (adding) { return; }
      adding = true; note.textContent = STR.m.loading;
      describe(o.schema, o.name, o.kind).then(function (info) {
        var ds;
        adding = false;
        /* the dialog was closed or another report was opened meanwhile */
        if (!list.isConnected || S.report.header.id !== reportId) { return; }
        ds = M.newDataSource(S.report, info);
        ds.caption = String(ds.caption).slice(0, 120);
        ds.columnsNote = info.columnsNote || '';   /* why the columns are unknown; not saved */
        if (!M.addDataSource(S.report, ds)) { note.textContent = T.limit; return; }
        open[ds.id] = true;
        mh.close(); changed(); say(T.loaded);
      }).catch(function (e) { adding = false; note.textContent = e.message; });
    }
    function search() {
      var mine = ++seq;
      note.textContent = T.searching;
      B.host('listDataObjects', { search: q.value.trim(), kinds: ks.value ? [ks.value] : KINDS }).then(function (r) {
        if (mine !== seq) { return; }
        list.textContent = '';
        r.objects.forEach(function (o) {
          var row = el('div', 'pk-row');
          row.appendChild(el('span', 'ds-badge', T.kind[o.kind] || o.kind));
          row.appendChild(el('span', 'pn', o.schema + '.' + o.name));
          row.appendChild(button(T.addBtn, 'act sm', function () { add(o); }));
          list.appendChild(row);
        });
        note.textContent = r.objects.length ? (r.truncated ? T.truncated : '') : T.noResult;
      }).catch(function (e) {
        if (mine === seq) { list.textContent = ''; note.textContent = e.message; }
      });
    }
    q.oninput = function () { clearTimeout(timer); timer = setTimeout(search, 350); };
    ks.onchange = search;
    mh = U.modal({ title: T.pickTitle, body: body, buttons: [{ text: STR.m.close, cls: 'del' }] });
    q.focus();
    search();
  }

  /* ---------------------------------------------------------------- actions */
  function addField(id, col) {
    var ds = M.findDataSource(S.report, id), e;
    if (!ds) { return; }
    e = M.addFieldElement(S.report, ds, col);
    if (!e) { say(STR.m.limitReached, true); return; }
    S.sel = { kind: 'element', id: e.id };
    changed(); say(T.fieldAdded);
  }
  function addAll(id) {
    var ds = M.findDataSource(S.report, id), r;
    if (!ds) { return; }
    r = M.addAllColumns(S.report, ds);
    if (!r.added) { say(STR.m.limitReached, true); return; }
    changed(); say(r.added + ' ' + T.of + ' ' + r.total + ' ' + T.colsAdded);
  }
  function refresh(id) {
    var ds = M.findDataSource(S.report, id), reportId = S.report.header.id;
    if (!ds) { return; }
    if (!B || !B.has) { say(STR.m.offline, true); return; }
    say(STR.m.loading);
    describe(ds.schema, ds.object, ds.kind).then(function (info) {
      var now = S.report.header.id === reportId ? M.findDataSource(S.report, id) : null;
      if (!now) { say(''); return; }
      now.parameters = info.parameters || [];
      now.columnsNote = info.columnsNote || '';
      /* keep hand-made columns when the database cannot describe the result */
      if (info.columnsKnown) { now.columns = info.columns; now.columnsKnown = true; }
      changed(); say(info.columnsKnown ? T.refreshed : T.noCols, !info.columnsKnown);
    }).catch(function (e) { say(e.message, true); });
  }
  function remove(id) {
    U.confirmBox(T.confirmRemove, function () {
      if (M.removeDataSource(S.report, id)) { delete open[id]; changed(); }
    });
  }
  function addManual(id, name, type) {
    var ds = M.findDataSource(S.report, id), low = name.toLowerCase();
    if (!ds || !name || /[\u0000-\u001f{}\[\]]/.test(name)) { return; }
    if (ds.columns.some(function (c) { return c.name.toLowerCase() === low; })) { say(T.dupCol, true); return; }
    if (ds.columns.length >= M.LIM.maxColumns) { say(STR.m.limitReached, true); return; }
    ds.columns.push({ name: name, type: type });
    changed();
  }
  function removeColumn(id, name) {
    var ds = M.findDataSource(S.report, id);
    if (!ds) { return; }
    ds.columns = ds.columns.filter(function (c) { return c.name !== name; });
    changed();
  }

  /* ----------------------------------------------------------------- panel */
  function card(ds, index) {
    var c = el('div', 'ds-card'), head = el('div', 'ds-head'), nm, acts, cols, man, n, t;
    nm = el('span', 'nm', ds.alias);
    nm.onclick = function () { open[ds.id] = !open[ds.id]; render(); };
    head.appendChild(el('span', 'ds-badge', T.kind[ds.kind] || ds.kind));
    head.appendChild(nm);
    if (index === 0) { head.appendChild(el('span', 'ds-badge', T.primary)); }
    c.appendChild(head);
    c.appendChild(el('div', 'ds-sub', ds.schema + '.' + ds.object + '  (' + ds.columns.length + ')'));
    if (!open[ds.id]) { return c; }
    acts = el('div', 'ds-actions');
    if (ds.columns.length) { acts.appendChild(button(T.addAllCols, 'act sm', function () { addAll(ds.id); })); }
    if (ds.kind !== 'query' && ds.kind !== 'sql') {
      acts.appendChild(button(T.refresh, 'act sm', function () { refresh(ds.id); }));
    }
    acts.appendChild(button(STR.bar.del, 'del', function () { remove(ds.id); }));
    c.appendChild(acts);
    if (ds.kind === 'sql' && ds.sqlText) {
      c.appendChild(el('div', 'ds-sub ltr', (ds.sqlText.length > 90 ? ds.sqlText.slice(0, 90) + '…' : ds.sqlText)));
    }
    if (!ds.columnsKnown) { c.appendChild(el('div', 'ds-warn', ds.columnsNote ? (T.whyNot + ' ' + ds.columnsNote) : T.noCols)); }
    cols = el('div', 'ds-cols');
    ds.columns.forEach(function (col) {
      var r = el('div', 'ds-col'), a;
      r.appendChild(el('span', 'cn', col.name));
      r.appendChild(el('span', 'ct', col.type || ''));
      a = button('+', 'act sm', function () { addField(ds.id, col.name); });
      a.title = T.addField;
      r.appendChild(a);
      if (!ds.columnsKnown) {
        a = button('\u00D7', 'del', function () { removeColumn(ds.id, col.name); });
        a.title = T.rmCol;
        r.appendChild(a);
      }
      cols.appendChild(r);
    });
    c.appendChild(cols);
    if (!ds.columnsKnown) {
      man = el('div', 'ds-manual');
      n = el('input'); n.type = 'text'; n.maxLength = 128; n.placeholder = T.colName; n.dir = 'ltr';
      t = el('input'); t.type = 'text'; t.maxLength = 40; t.placeholder = T.colType; t.dir = 'ltr';
      man.appendChild(n); man.appendChild(t);
      man.appendChild(button(T.manualAdd, 'act sm', function () { addManual(ds.id, n.value.trim(), t.value.trim()); }));
      c.appendChild(man);
    }
    if (ds.parameters && ds.parameters.length) {
      c.appendChild(el('div', 'ds-sec', T.params));
      ds.parameters.forEach(function (p) {
        var r = el('div', 'ds-col');
        r.appendChild(el('span', 'cn', p.name));
        r.appendChild(el('span', 'ct', p.type + (p.isOutput ? ' OUT' : '')));
        c.appendChild(r);
      });
      c.appendChild(el('div', 'hint', T.paramsHint));
    }
    return c;
  }
  function render() {
    var box = $('dzData'), top;
    if (!box || !S.report) { return; }
    top = box.scrollTop;
    box.textContent = '';
    box.appendChild(el('h3', '', T.title));
    box.appendChild(button(T.add, 'act', pickDialog));
    if (root.RdQuery) {
      box.appendChild(button(T.qBuilder, 'act', function () { root.RdQuery.openBuilder(); }));
      box.appendChild(button(T.qExpert, 'act', function () { root.RdQuery.openExpert(); }));
    }
    if (!S.report.dataSources.length) { box.appendChild(el('p', 'hint', T.none)); }
    S.report.dataSources.forEach(function (ds, i) { box.appendChild(card(ds, i)); });
    box.scrollTop = top;
  }
  function sideTab(data) {
    $('dzData').hidden = !data;
    $('dzProps').hidden = data;
    $('sideData').classList.toggle('on', data);
    $('sideProps').classList.toggle('on', !data);
  }

  /* the panel is redrawn together with the properties panel */
  var renderProps = D.renderProps;
  D.renderProps = function () { renderProps(); render(); };
  D.renderData = render;
  $('sideProps').onclick = function () { sideTab(false); };
  $('sideData').onclick = function () { sideTab(true); };
}(window));
