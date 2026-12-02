/* Report Designer - aggregates for totals (Phase 4b). Pure functions, no DOM.
   Binding syntax (a normal `field` element, so the host needs no change):
     {Sum(Fields.Amt)}  {Count(Fields.Amt)}  {Count()}  {Avg(Fields.Amt)}  {Min(Fields.X)}  {Max(Fields.X)}
     {PageSum(Fields.Amt)} ... the same with the prefix Page: only the rows of the current page.
   Numbers are exact: values are decimal strings, they are added as BigInt scaled integers,
   never as floating point. NULL and non-numeric cells are ignored by sum/avg; count(col)
   counts non-NULL cells, count() counts rows. Persian and Arabic-Indic digits are accepted. */
(function (root) {
  'use strict';

  var FUNCS = ['sum', 'count', 'avg', 'min', 'max'];
  var AVG_EXTRA = 4;           /* extra decimal digits of an average */

  /* "{Sum(Fields.[Col B])}" -> {fn, page, ref:'{Fields.[Col B]}' | ''} or null */
  function parse(binding) {
    var m = /^\{\s*(Page)?(Sum|Count|Avg|Min|Max)\s*\((.*)\)\s*\}$/i.exec(String(binding || '')), inner, fn;
    if (!m) { return null; }
    fn = m[2].toLowerCase();
    inner = m[3].trim();
    if (inner === '' || inner === '*') {
      if (fn !== 'count') { return null; }
      return { fn: fn, page: !!m[1], ref: '' };
    }
    if (!/^Fields\./i.test(inner)) { return null; }
    return { fn: fn, page: !!m[1], ref: '{' + inner + '}' };
  }

  function ascii(s) {
    return String(s).replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); });
  }

  /* decimal text -> {neg, int: BigInt (all digits), scale} or null */
  function num(v) {
    var m, s;
    if (v === null || v === undefined) { return null; }
    s = ascii(v).trim();
    m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) { return null; }
    return { neg: m[1] === '-', int: BigInt((m[2] || '') + (m[3] || '') || '0'), scale: (m[3] || '').length };
  }
  function pow10(n) { return BigInt('1' + new Array(n + 1).join('0')); }
  function signed(d, scale) {    /* value scaled to `scale` digits, as a signed BigInt */
    var x = d.int * pow10(scale - d.scale);
    return d.neg ? -x : x;
  }
  function toText(big, scale) {
    var neg = big < 0n, s, intPart, frac;
    if (neg) { big = -big; }
    s = big.toString();
    if (scale > 0) {
      while (s.length <= scale) { s = '0' + s; }
      intPart = s.slice(0, s.length - scale); frac = s.slice(s.length - scale);
      s = intPart + '.' + frac;
    }
    return (neg && /[1-9]/.test(s) ? '-' : '') + s;
  }
  function trimZeros(t, minScale) {
    var dot = t.indexOf('.'), end;
    if (dot < 0) { return t; }
    end = t.length;
    while (end > dot + 1 + minScale && t.charAt(end - 1) === '0') { end -= 1; }
    if (end === dot + 1) { end = dot; }
    return t.slice(0, end);
  }

  /* values: array of cell texts (null allowed). Returns text, '' when there is nothing to show. */
  function compute(fn, values) {
    var nums = [], i, d, scale = 0, sum = 0n, cnt, q, n;
    if (fn === 'count') {
      cnt = 0;
      for (i = 0; i < values.length; i += 1) { if (values[i] !== null && values[i] !== undefined) { cnt += 1; } }
      return String(cnt);
    }
    for (i = 0; i < values.length; i += 1) {
      d = num(values[i]);
      if (d) { nums.push({ d: d, raw: values[i] }); if (d.scale > scale) { scale = d.scale; } }
    }
    if (fn === 'min' || fn === 'max') {
      var present = values.filter(function (v) { return v !== null && v !== undefined && String(v) !== ''; });
      if (!present.length) { return ''; }
      if (nums.length === present.length) {
        var best = nums[0];
        nums.forEach(function (q2) {
          var a = signed(q2.d, scale), b = signed(best.d, scale);
          if (fn === 'min' ? a < b : a > b) { best = q2; }
        });
        return String(best.raw).trim();
      }
      return present.map(String).sort(function (a, b) { return a < b ? -1 : (a > b ? 1 : 0); })[fn === 'min' ? 0 : present.length - 1];
    }
    if (!nums.length) { return ''; }
    nums.forEach(function (q2) { sum += signed(q2.d, scale); });
    if (fn === 'sum') { return toText(sum, scale); }
    /* avg: round half away from zero at scale + AVG_EXTRA digits */
    n = BigInt(nums.length);
    q = sum * pow10(AVG_EXTRA);
    var neg = q < 0n, a2 = neg ? -q : q, quo = a2 / n, rem = a2 % n;
    if (rem * 2n >= n) { quo += 1n; }
    if (neg) { quo = -quo; }
    return trimZeros(toText(quo, scale + AVG_EXTRA), 0);
  }

  root.RptAgg = { FUNCS: FUNCS, parse: parse, compute: compute, num: num, toText: toText };
}(typeof window !== 'undefined' ? window : globalThis));
