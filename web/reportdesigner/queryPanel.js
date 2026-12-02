/* Report Designer - visual query builder and expert view-SQL data source
   (Phase 6, 2026-11-30). queryPanel.js.
   The builder: pick a base table, see its foreign-key relations, add the
   related tables, choose columns with check boxes, give any column an
   aggregate (sum/avg/count/min/max), see the generated SQL, and create the
   data source with the chosen columns placed on the report. Filters are the
   normal report conditions: after adding, the user adds conditions on the
   source's columns in the "شرایط" tab; the host sends every value as an ADO
   parameter.
   SAFETY: the model (tables, joins, columns, aggregates) is what gets
   saved - never SQL text. The host rebuilds the SQL at every run from the
   catalog (uReportRun.RunQuery). The expert path stores the script text,
   but the host validates it at EVERY run with RptViewSqlReason (view-only
   vocabulary) and executes it inside a transaction that is always rolled
   back. Everything is put into the page with textContent only. */
(function (root) {
  'use strict';

  var M = root.RptModel, U = root.RdUi, STR = U.STR, el = U.el, D = root.RdD, S = D.S, T = STR.q;
  var B = root.RdBridge;
  var BIN_TYPES = /^(image|varbinary|binary|timestamp|geography|geometry|hierarchyid|sql_variant)\b/i;
  var AGGS = [['', T.aggNone], ['sum', T.aggSum], ['avg', T.aggAvg], ['count', T.aggCount], ['min', T.aggMin], ['max', T.aggMax]];
  var MAX_TABLES = 10;

  function qname(s) { return '[' + String(s).replace(/]/g, ']]') + ']'; }
  function qref(key) { var d = String(key).split('.'); return qname(d[0]) + '.' + qname(d.slice(1).join('.')); }
  function say(t, bad) { if (B) { B.say(t, bad); } }

  /* binary-ish columns are never offered */
  function describe(schema, name, kind) {
    return B.host('describeSource', { schema: schema, name: name, kind: kind }).then(function (info) {
      info.columns = (info.columns || []).filter(function (c) { return !BIN_TYPES.test(c.type || ''); });
      return info;
    });
  }
  function relations(schema, name) {
    return B.host('listRelations', { schema: schema, name: name }).then(function (r) { return r.relations || []; });
  }
  function typeOf(st, key) {
    var p = String(key).split('.'), t = null, i, type = '';
    for (i = 0; i < st.tables.length; i += 1) {
      if (st.tables[i].alias === p[0]) { t = st.tables[i]; break; }
    }
    if (t) {
      (t.cols || []).forEach(function (c) { if (c.name === p.slice(1).join('.')) { type = c.type || ''; } });
    }
    return type;
  }

  /* ------------------------------------------------------------- SQL preview */
  function previewSql(st) {
    var sel = [], from = [], i, t, key, agg, part;
    if (!st.chosen.length || !st.tables.length) { return ''; }
    for (i = 0; i < st.chosen.length; i += 1) {
      key = st.chosen[i];
      agg = st.agg[key] || '';
      part = agg ? agg.toUpperCase() + '(' + qref(key) + ')' : qref(key);
      sel.push(part + ' AS ' + qname(key));
    }
    for (i = 0; i < st.tables.length; i += 1) {
      t = st.tables[i];
      if (i === 0) {
        from.push(qname(t.schema) + '.' + qname(t.name) + ' AS ' + qname(t.alias));
      } else {
        from.push('INNER JOIN ' + qname(t.schema) + '.' + qname(t.name) + ' AS ' + qname(t.alias) +
          ' ON ' + qref(t.join.onLocal) + ' = ' + qref(t.join.onOther));
      }
    }
    return 'SELECT ' + sel.join(',\n       ') + '\nFROM ' + from.join('\n');
  }
  function refreshSql(st, sqlBox) {
    sqlBox.textContent = previewSql(st) || '-- ' + T.noCols;
  }

  /* --------------------------------------------------------- the base picker */
  function rootPicker(st, body, err, sqlBox) {
    var wrap = el('div', 'qb-root'), bar = el('div', 'pk-bar'), q = el('input'),
      ks = el('select'), list = el('div', 'pk-list'), note = el('p', 'hint'), timer = 0, seq = 0;
    q.type = 'text'; q.maxLength = 100; q.placeholder = T.search; q.dir = 'ltr';
    [['', T.kindAll], ['table', STR.d.kind.table], ['view', STR.d.kind.view]].forEach(function (k) {
      var o = el('option', '', k[1]); o.value = k[0]; ks.appendChild(o);
    });
    bar.appendChild(q); bar.appendChild(ks);
    wrap.appendChild(el('h3', '', T.rootPick));
    wrap.appendChild(bar); wrap.appendChild(list); wrap.appendChild(note);
    function search() {
      var mine = ++seq;
      note.textContent = STR.d.searching;
      B.host('listDataObjects', { search: q.value.trim(), kinds: ks.value ? [ks.value] : ['table', 'view'] }).then(function (r) {
        if (mine !== seq) { return; }
        list.textContent = '';
        (r.objects || []).forEach(function (o) {
          var row = el('div', 'pk-row');
          row.appendChild(el('span', 'ds-badge', STR.d.kind[o.kind] || o.kind));
          row.appendChild(el('span', 'pn', o.schema + '.' + o.name));
          var add = el('button', 'act sm', T.pick); add.type = 'button';
          add.onclick = function () { pickBase(o); };
          row.appendChild(add);
          list.appendChild(row);
        });
        note.textContent = (r.objects || []).length ? '' : STR.d.noResult;
      }).catch(function (e) { if (mine === seq) { note.textContent = e.message; } });
    }
    function pickBase(o) {
      note.textContent = STR.m.loading;
      describe(o.schema, o.name, o.kind).then(function (info) {
        st.tables = [{ alias: 't1', schema: o.schema, name: o.name, kind: o.kind,
          cols: info.columns || [], rels: [], join: null }];
        st.chosen = []; st.agg = {};
        render(body, st, err, sqlBox);
        relations(o.schema, o.name).then(function (rels) {
          st.tables[0].rels = rels;
          render(body, st, err, sqlBox);
        });
      }).catch(function (e) { note.textContent = e.message; });
    }
    q.oninput = function () { clearTimeout(timer); timer = setTimeout(search, 350); };
    ks.onchange = search;
    setTimeout(search, 0);
    return wrap;
  }

  /* ------------------------------------------------------------ builder body */
  function render(body, st, err, sqlBox) {
    var i;
    body.textContent = '';
    err.textContent = '';
    if (!st.tables.length) {
      body.appendChild(rootPicker(st, body, err, sqlBox));
      return;
    }
    for (i = 0; i < st.tables.length; i += 1) {
      body.appendChild(tableCard(body, st, st.tables[i], err, sqlBox));
    }
    body.appendChild(el('p', 'hint', T.filterHint));
    body.appendChild(el('div', 'qb-sec', T.sqlPreview));
    body.appendChild(sqlBox);
    body.appendChild(err);
    refreshSql(st, sqlBox);
  }

  function tableCard(body, st, t, err, sqlBox) {
    var card = el('div', 'ds-card'), head = el('div', 'ds-head'),
      rels = el('div', 'qb-rels'), cols = el('div', 'qb-cols');
    head.appendChild(el('span', 'ds-badge', t.alias));
    head.appendChild(el('span', 'nm', t.schema + '.' + t.name));
    if (t.join) { head.appendChild(el('span', 'ds-sub', qref(t.join.onLocal) + ' = ' + qref(t.join.onOther))); }
    card.appendChild(head);
    card.appendChild(el('div', 'qb-sec', T.rels + ' (' + (t.rels || []).length + ')'));
    (t.rels || []).forEach(function (r) {
      var row = el('div', 'qb-rel'), add = el('button', 'act sm', T.addRel);
      row.appendChild(el('span', 'ds-badge', r.direction === 'out' ? T.dirOut : T.dirIn));
      row.appendChild(el('span', 'cn', r.schema + '.' + r.table));
      row.appendChild(el('span', 'ct ltr', r.thisColumn + ' = ' + r.otherColumn));
      add.type = 'button';
      add.onclick = function () { addTable(body, st, t, r, err, sqlBox); };
      row.appendChild(add);
      rels.appendChild(row);
    });
    if (!(t.rels || []).length) { rels.appendChild(el('p', 'hint', STR.d.noResult)); }
    card.appendChild(rels);
    card.appendChild(el('div', 'qb-sec', T.cols + ' (' + (t.cols || []).length + ')'));
    (t.cols || []).forEach(function (c) {
      var key = t.alias + '.' + c.name, row = el('div', 'qb-col'),
        cb = el('input'), ag = el('select', 'qb-agg'), n;
      cb.type = 'checkbox';
      cb.checked = st.chosen.indexOf(key) >= 0;
      cb.onchange = function () { toggleCol(st, key, cb.checked, body, err, sqlBox); };
      row.appendChild(cb);
      row.appendChild(el('span', 'cn', c.name));
      row.appendChild(el('span', 'ct ltr', c.type || ''));
      AGGS.forEach(function (a) { n = el('option', '', a[1]); n.value = a[0]; ag.appendChild(n); });
      ag.value = st.agg[key] || '';
      ag.onchange = function () {
        if (st.chosen.indexOf(key) >= 0) { st.agg[key] = ag.value; refreshSql(st, sqlBox); }
      };
      if (!cb.checked) { ag.style.visibility = 'hidden'; }
      row.appendChild(ag);
      cols.appendChild(row);
    });
    card.appendChild(cols);
    return card;
  }

  function toggleCol(st, key, on, body, err, sqlBox) {
    var i = st.chosen.indexOf(key);
    if (on && i < 0) {
      if (st.chosen.length >= 200) { err.textContent = STR.m.limitReached; return; }
      st.chosen.push(key);
    } else if (!on && i >= 0) {
      st.chosen.splice(i, 1);
      delete st.agg[key];
    }
    render(body, st, err, sqlBox);
  }

  function addTable(body, st, fromTable, r, err, sqlBox) {
    var alias;
    if (st.tables.length >= MAX_TABLES) { err.textContent = T.tooMany; return; }
    if (st.tables.some(function (x) { return x.schema === r.schema && x.name === r.table; })) {
      err.textContent = T.already;
      return;
    }
    alias = 't' + (st.tables.length + 1);
    err.textContent = STR.m.loading;
    describe(r.schema, r.table, r.kind).then(function (info) {
      var nt = { alias: alias, schema: r.schema, name: r.table, kind: r.kind,
        cols: info.columns || [], rels: [],
        join: { onLocal: fromTable.alias + '.' + r.thisColumn, onOther: alias + '.' + r.otherColumn } };
      st.tables.push(nt);
      render(body, st, err, sqlBox);
      relations(r.schema, r.table).then(function (rels) {
        nt.rels = rels;
        render(body, st, err, sqlBox);
      });
    }).catch(function (e) { err.textContent = e.message; });
  }

  /* ------------------------------------------------------ create the source */
  function addToReport(st, err) {
    var ds, model;
    if (!st.tables.length) { err.textContent = T.noRoot; return; }
    if (!st.chosen.length) { err.textContent = T.noCols; return; }
    model = {
      tables: st.tables.map(function (t) {
        return { alias: t.alias, schema: t.schema, name: t.name,
          onLocal: t.join ? t.join.onLocal : '', onOther: t.join ? t.join.onOther : '' };
      }),
      columns: st.chosen.map(function (key) { return { name: key, aggregate: st.agg[key] || '' }; })
    };
    ds = {
      id: M.uid('d'),
      alias: M.makeAlias(S.report, st.tables[0].name),
      kind: 'query',
      schema: st.tables[0].schema,
      object: st.tables[0].name,
      caption: st.tables[0].name + (st.tables.length > 1 ? ' +' + (st.tables.length - 1) : ''),
      columnsKnown: true,
      columns: st.chosen.map(function (key) { return { name: key, type: typeOf(st, key) }; }),
      parameters: [],
      query: model
    };
    if (!M.addDataSource(S.report, ds)) { err.textContent = STR.d.limit; return; }
    M.addAllColumns(S.report, ds);
    D.commit({ props: true });
    say(T.added);
    if (st.close) { st.close(); }
  }

  /* ------------------------------------------------------------- expert SQL */
  function localViewCheck(txt) {
    var t = String(txt).trim(), head, m;
    if (!t) { return T.expEmpty; }
    t = t.replace(/--[^\r\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/'(?:[^']|'')*'/g, "''");
    while (t && /[;\s]$/.test(t)) { t = t.slice(0, -1); }
    if (t.indexOf(';') >= 0) { return T.expBadSemi; }
    head = (/^[a-z]+/i.exec(t) || [''])[0].toLowerCase();
    if (head !== 'select' && head !== 'with') { return T.expBadHead; }
    m = new RegExp('\\b(insert|update|delete|merge|into|truncate|create|alter|drop|exec|execute|' +
      'grant|revoke|deny|backup|restore|commit|shutdown|kill|waitfor|dbcc|reconfigure|openrowset|' +
      'openquery|opendatasource|writetext|updatetext|receive|go)\\b|\\bsp_\\w+|\\bxp_\\w+|\\bnext\\s+value\\s+for\\b', 'i').exec(t);
    if (m) { return m[0].toLowerCase(); }
    return '';
  }

  function openExpert() {
    var body = el('div', 'qb-body'), ta = el('textarea', 'qb-sqledit ltr'), err = el('div', 'bad'), mh;
    if (!B || !B.has) { say(STR.m.offline, true); return; }
    ta.rows = 8; ta.maxLength = 8000; ta.spellcheck = false;
    body.appendChild(el('p', 'hint', T.expHint));
    body.appendChild(ta);
    body.appendChild(err);
    mh = U.modal({
      title: T.expTitle, body: body,
      buttons: [
        { text: T.expOk, onClick: function () {
            var txt = ta.value.trim(), why;
            if (!txt) { err.textContent = T.expEmpty; return false; }
            why = localViewCheck(txt);
            if (why) { err.textContent = T.expBadHead === why ? why : ('رد شد: ' + why); return false; }
            err.textContent = STR.m.loading;
            B.host('describeSource', { kind: 'sql', sqlText: txt }).then(function (info) {
              var ds;
              if (!info.columnsKnown) {
                err.textContent = info.columnsNote || 'refused';
                return;
              }
              ds = {
                id: M.uid('d'),
                alias: M.makeAlias(S.report, 'SQL'),
                kind: 'sql',
                schema: 'dbo',
                object: '',
                caption: 'SQL',
                columnsKnown: true,
                columns: (info.columns || []).map(function (c) { return { name: c.name, type: c.type || '' }; }),
                parameters: [],
                sqlText: txt
              };
              if (!M.addDataSource(S.report, ds)) { err.textContent = STR.d.limit; return; }
              M.addAllColumns(S.report, ds);
              D.commit({ props: true });
              say(T.expAdded);
              mh.close();
            }).catch(function (e) { err.textContent = e.message; });
            return false;   /* the dialog stays open until the host answers */
          } },
        { text: STR.m.cancel, cls: 'del' }
      ]
    });
  }

  /* ------------------------------------------------------------------ open */
  function openBuilder() {
    var body = el('div', 'qb-body'), sqlBox = el('pre', 'qb-sql'), err = el('div', 'bad'),
      st = { tables: [], chosen: [], agg: {} }, mh;
    if (!B || !B.has) { say(STR.m.offline, true); return; }
    render(body, st, err, sqlBox);
    mh = U.modal({
      title: T.title, body: body,
      buttons: [
        { text: T.addReport, onClick: function () {
            addToReport(st, err);
            return false;   /* stays open; closes itself on success */
          } },
        { text: STR.m.cancel, cls: 'del' }
      ]
    });
    st.close = function () { mh.close(); };
  }

  root.RdQuery = { openBuilder: openBuilder, openExpert: openExpert };
}(window));
