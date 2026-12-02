/* Report Designer - report conditions, model part (Phase 3). Extends RptModel.
   Spec: memory-bank\ReportDesigner-FileFormat.md section 4b.
   A condition names ONE parameter or ONE column of ONE data source. It holds no
   SQL and no operator text; the host (uReportFile.pas) validates it again on every
   save and uReportRun.pas turns the user's values into ADO parameters.
   Pure data functions, no DOM, no host calls. */
(function (root) {
  'use strict';

  var M = root.RptModel;
  var LIM = { maxConditions: 100, maxValue: 200 };
  var OPS = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'between', 'in', 'contains', 'startsWith', 'isNull'];
  var TYPES = ['text', 'integer', 'decimal', 'jalaliDate', 'bool'];
  /* operators that make sense for a type, in the order the designer offers them */
  var TYPE_OPS = {
    text: ['contains', 'startsWith', 'eq', 'ne', 'in', 'isNull'],
    integer: ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'between', 'in', 'isNull'],
    decimal: ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'between', 'in', 'isNull'],
    jalaliDate: ['between', 'eq', 'ne', 'gt', 'ge', 'lt', 'le', 'isNull'],
    bool: ['eq', 'isNull']
  };

  function list(report) {
    if (!Array.isArray(report.conditions)) { report.conditions = []; }
    return report.conditions;
  }

  /* data type of a condition from the SQL type text the catalog gives, for example
     "numeric(18,0)", "varchar(10)", "bit". Dat_* columns of 10 characters hold Jalali
     dates (project rule); the designer can change the type afterwards. */
  function dataTypeOf(sqlType, name) {
    var t = String(sqlType || '').toLowerCase().replace(/\s+/g, ''), base = t.replace(/\(.*$/, ''),
      m = /\(([^)]*)\)/.exec(t), parts = m ? m[1].split(',') : [], n = String(name || '').replace(/^@/, '');
    if (base === 'bit') { return 'bool'; }
    if (base === 'tinyint' || base === 'smallint' || base === 'int' || base === 'bigint') { return 'integer'; }
    if (base === 'numeric' || base === 'decimal') { return parts[1] === '0' ? 'integer' : 'decimal'; }
    if (base === 'float' || base === 'real' || base === 'money' || base === 'smallmoney') { return 'decimal'; }
    if ((base === 'varchar' || base === 'char' || base === 'nvarchar' || base === 'nchar') &&
      parts[0] === '10' && /^dat|date/i.test(n)) { return 'jalaliDate'; }
    return 'text';
  }

  function findCondition(report, id) {
    var c = list(report), i;
    for (i = 0; i < c.length; i += 1) { if (c[i].id === id) { return c[i]; } }
    return null;
  }
  function hasCondition(report, dsId, source, name) {
    var low = String(name).toLowerCase();
    return list(report).some(function (c) {
      return c.dataSourceId === dsId && c.source === source && String(c.name).toLowerCase() === low;
    });
  }
  function newCondition(ds, source, name, sqlType, required) {
    var type = dataTypeOf(sqlType, name);
    return {
      id: M.uid('c'), dataSourceId: ds.id, source: source, name: name,
      caption: String(name).replace(/^@/, '').slice(0, 120), dataType: type,
      operators: source === 'parameter' ? ['eq'] : [TYPE_OPS[type][0]],
      defaultValue: '', defaultValue2: '', required: !!required, visible: true
    };
  }
  function addCondition(report, c) {
    if (list(report).length >= LIM.maxConditions) { return false; }
    list(report).push(c);
    return true;
  }
  function removeCondition(report, id) {
    var c = list(report), i;
    for (i = 0; i < c.length; i += 1) { if (c[i].id === id) { c.splice(i, 1); return true; } }
    return false;
  }
  /* one condition per input parameter of a procedure or function (not for OUTPUT ones) */
  function addParameterConditions(report, ds) {
    var added = 0;
    (ds.parameters || []).forEach(function (p) {
      if (p.isOutput || !p.name || hasCondition(report, ds.id, 'parameter', p.name)) { return; }
      if (addCondition(report, newCondition(ds, 'parameter', p.name, p.type, !p.hasDefault))) { added += 1; }
    });
    return added;
  }
  function addColumnCondition(report, ds, colName) {
    var col, i, cols = ds.columns || [];
    for (i = 0; i < cols.length; i += 1) { if (cols[i].name === colName) { col = cols[i]; } }
    if (!col || hasCondition(report, ds.id, 'column', col.name)) { return null; }
    col = newCondition(ds, 'column', col.name, col.type, false);
    return addCondition(report, col) ? col : null;
  }
  function pendingParameters(report, ds) {
    return (ds.parameters || []).filter(function (p) {
      return !p.isOutput && p.name && !hasCondition(report, ds.id, 'parameter', p.name);
    }).length;
  }
  /* a new data type resets the operators to the first one of that type and clears
     the default values (they were typed for the old type) */
  function setDataType(c, type) {
    if (TYPES.indexOf(type) < 0 || c.dataType === type) { return; }
    c.dataType = type;
    c.operators = c.source === 'parameter' ? ['eq'] : [TYPE_OPS[type][0]];
    c.defaultValue = ''; c.defaultValue2 = '';
  }
  /* switch one operator on or off; at least one stays, order follows TYPE_OPS */
  function toggleOperator(c, op, on) {
    var sel = c.operators.filter(function (o) { return o !== op; }), first = c.operators[0];
    if (c.source === 'parameter' || TYPE_OPS[c.dataType].indexOf(op) < 0) { return; }
    if (on) { sel.push(op); }
    if (!sel.length) { return; }
    c.operators = TYPE_OPS[c.dataType].filter(function (o) { return sel.indexOf(o) >= 0; });
    if (sel.indexOf(first) >= 0 && first !== c.operators[0]) { setDefaultOperator(c, first); }
  }
  /* the default operator is the first one of the list */
  function setDefaultOperator(c, op) {
    if (c.operators.indexOf(op) < 0) { return; }
    c.operators = [op].concat(c.operators.filter(function (o) { return o !== op; }));
  }

  /* removing a data source removes its conditions (the host refuses a condition that
     points at a missing data source) */
  var removeDataSource = M.removeDataSource;
  M.removeDataSource = function (report, id) {
    var ok = removeDataSource(report, id);
    if (ok) {
      report.conditions = list(report).filter(function (c) { return c.dataSourceId !== id; });
    }
    return ok;
  };

  M.COND = {
    LIM: LIM, OPS: OPS, TYPES: TYPES, TYPE_OPS: TYPE_OPS, dataTypeOf: dataTypeOf,
    list: list, find: findCondition, has: hasCondition, create: newCondition, add: addCondition,
    remove: removeCondition, addParameters: addParameterConditions, addColumn: addColumnCondition,
    pendingParameters: pendingParameters, setDataType: setDataType, toggleOperator: toggleOperator,
    setDefaultOperator: setDefaultOperator
  };
}(window));
