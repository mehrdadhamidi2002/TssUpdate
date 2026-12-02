/* Report Designer - expression engine (Phase 5a). Pure functions, no DOM, no eval, no
   Function constructor: the text is tokenised and parsed by hand into a small tree and the
   tree is walked by a whitelist of operators and functions. Nothing in an expression can
   reach JavaScript objects, the page or the host.

   An expression is stored in the `binding` of a `field` element as  {=  ...  }  (at most 200
   characters in all: the host limit for a binding). Examples:
     {=Fields.Qty * Fields.Price}
     {=If(Fields.Amount > 1000, 'High', 'Low')}
     {=Sum(Fields.Amount) / Count()}
     {=Fields.First & ' ' & Fields.Last}

   Values: null, boolean, text, and exact decimals (BigInt value + scale). Field cells arrive as
   text; a cell that looks like a number takes part in arithmetic exactly (never floating point).
   Rules (also in memory-bank\ReportDesigner-FileFormat.md, section 4e):
     - arithmetic with a null or non-numeric operand gives null (shown empty); division or
       modulo by zero gives null; division keeps 6 more decimals than the larger operand scale
       (half away from zero); products keep up to 30 decimals.
     - computed results are shown without trailing zeros (an aggregate keeps the scale of its\n       column, for example 100.00); Format(x, n) gives exactly n decimals and thousands separators.
     - comparison: when both sides are numbers they are compared as numbers, otherwise as text,
       ignoring case; null counts as empty text. `and`, `or`, `not` are short-circuit and
       case-insensitive; `&` joins text.
     - aggregates (Sum, Count, Avg, Min, Max and the Page... variants) take one field (Count may
       take none) and are computed by aggregate.js over the whole run or the current page. */
(function (root) {
  'use strict';

  var MAX_INNER = 197;      /* "{=" + expression + "}" must stay within 200 characters */
  var MAX_NODES = 200, MAX_DEPTH = 40, MAX_ARGS = 8, MAX_TEXT = 2000, MAX_DIGITS = 60;
  var MAX_SCALE = 30, DIV_EXTRA = 6, MAX_STEPS = 20000, MAX_STR = 500;

  /* ----------------------------------------------------------------- decimals */
  function ascii(s) {
    return String(s).replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); });
  }
  function pow10(n) { return 10n ** BigInt(n); }
  function mk(v, k) { return { dec: true, v: v, k: k }; }
  function parseDec(s) {
    var m, ip, fp, v;
    s = ascii(s).trim();
    if (s.length > MAX_DIGITS + 2) { return null; }
    m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m) { return null; }
    ip = m[2] || ''; fp = m[3] || '';
    if (ip === '' && fp === '') { return null; }
    if (ip.length + fp.length > MAX_DIGITS) { return null; }
    v = BigInt(ip + fp || '0');
    if (m[1] === '-') { v = -v; }
    return mk(v, fp.length);
  }
  function toDec(x) {
    if (x && x.dec) { return x; }
    if (typeof x === 'string') { return parseDec(x); }
    return null;
  }
  function roundScale(d, n) {            /* round half away from zero to n decimals (n >= 0) */
    var div, a, q, r;
    if (d.k <= n) { return d; }
    div = pow10(d.k - n);
    a = d.v < 0n ? -d.v : d.v;
    q = a / div; r = a % div;
    if (r * 2n >= div) { q += 1n; }
    return mk(d.v < 0n ? -q : q, n);
  }
  function capScale(d) { return d.k > MAX_SCALE ? roundScale(d, MAX_SCALE) : d; }
  function align(a, b) {
    var k = Math.max(a.k, b.k);
    return [a.v * pow10(k - a.k), b.v * pow10(k - b.k), k];
  }
  function add(a, b) { var t = align(a, b); return mk(t[0] + t[1], t[2]); }
  function sub(a, b) { var t = align(a, b); return mk(t[0] - t[1], t[2]); }
  function mul(a, b) { return capScale(mk(a.v * b.v, a.k + b.k)); }
  function div(a, b) {
    var S, num, den, neg, q, r;
    if (b.v === 0n) { return null; }
    S = Math.max(a.k, b.k) + DIV_EXTRA;
    num = a.v * pow10(b.k + S);
    den = b.v * pow10(a.k);
    neg = (num < 0n) !== (den < 0n);
    if (num < 0n) { num = -num; }
    if (den < 0n) { den = -den; }
    q = num / den; r = num % den;
    if (r * 2n >= den) { q += 1n; }
    return capScale(mk(neg ? -q : q, S));
  }
  function mod(a, b) {
    var t = align(a, b);
    if (t[1] === 0n) { return null; }
    return mk(t[0] % t[1], t[2]);
  }
  function cmpDec(a, b) {
    var t = align(a, b);
    return t[0] < t[1] ? -1 : (t[0] > t[1] ? 1 : 0);
  }
  function decText(d) {
    var neg = d.v < 0n, s = (neg ? -d.v : d.v).toString(), k = d.k, ip, fp;
    if (k > 0) {
      while (s.length <= k) { s = '0' + s; }
      ip = s.slice(0, s.length - k);
      fp = s.slice(s.length - k).replace(/0+$/, '');
      s = fp ? ip + '.' + fp : ip;
    }
    return (neg && /[1-9]/.test(s) ? '-' : '') + s;
  }
  function roundTo(d, n) {               /* Round(x, n): n may be negative (tens, hundreds ...) */
    var p, q, a;
    if (n >= 0) { return roundScale(d, n); }
    d = roundScale(d, 0);
    p = pow10(-n);
    a = d.v < 0n ? -d.v : d.v;
    q = a / p;
    if ((a % p) * 2n >= p) { q += 1n; }
    return mk((d.v < 0n ? -q : q) * p, 0);
  }
  function floorDec(d, up) {             /* Floor / Ceiling to an integer */
    var p, q, r;
    if (d.k === 0) { return d; }
    p = pow10(d.k);
    q = d.v / p; r = d.v % p;               /* BigInt division truncates toward zero */
    if (!up && r < 0n) { q -= 1n; }
    if (up && r > 0n) { q += 1n; }
    return mk(q, 0);
  }
  function fixedText(d, n) {             /* exactly n decimals, thousands separators */
    var r = d.k > n ? roundScale(d, n) : mk(d.v * pow10(n - d.k), n), neg = r.v < 0n,
      s = (neg ? -r.v : r.v).toString(), ip, fp;
    while (s.length <= n) { s = '0' + s; }
    ip = s.slice(0, s.length - n); fp = n ? s.slice(s.length - n) : '';
    ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg && /[1-9]/.test(s) ? '-' : '') + ip + (fp ? '.' + fp : '');
  }

  /* -------------------------------------------------------------- conversions */
  function textOf(v) {
    var s;
    if (v === null || v === undefined) { return ''; }
    if (typeof v === 'boolean') { return v ? 'true' : 'false'; }
    if (v && v.dec) { return decText(v); }
    s = String(v);
    return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s;
  }
  function toBool(v) {
    var s, d;
    if (v === null || v === undefined) { return false; }
    if (typeof v === 'boolean') { return v; }
    if (v && v.dec) { return v.v !== 0n; }
    s = String(v).trim().toLowerCase();
    if (s === '' || s === 'false') { return false; }
    d = parseDec(s);
    return d ? d.v !== 0n : true;
  }
  function toInt(v, lo, hi) {            /* integer argument, clamped; null when not a number */
    var d = toDec(v), q;
    if (!d) { return null; }
    q = d.v / pow10(d.k);
    if (q < BigInt(lo)) { return lo; }
    if (q > BigInt(hi)) { return hi; }
    return Number(q);
  }
  function persianDigits(s) {
    return String(s).replace(/[0-9]/g, function (c) { return String.fromCharCode(0x06F0 + Number(c)); });
  }
  function compare(a, b) {
    var x = toDec(a), y = toDec(b), s, t;
    if (x && y) { return cmpDec(x, y); }
    s = textOf(a).toLowerCase(); t = textOf(b).toLowerCase();
    return s < t ? -1 : (s > t ? 1 : 0);
  }

  /* ----------------------------------------------------------------- tokenizer */
  function err(code, pos, extra) { return { code: code, pos: pos, a: extra || '' }; }
  var NAMECH = /[A-Za-z0-9_\u0600-\u06FF]/, NAMEST = /[A-Za-z_\u0600-\u06FF]/;
  var KW = { and: 1, or: 1, not: 1, 'true': 1, 'false': 1, 'null': 1 };

  function tokenize(src) {
    var t = [], i = 0, n = src.length, c, j, s, q, two, segs, seg, b, pos;
    while (i < n) {
      c = src.charAt(i);
      if (/\s/.test(c)) { i += 1; continue; }
      pos = i;
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src.charAt(i + 1)))) {
        j = i;
        while (j < n && /[0-9]/.test(src.charAt(j))) { j += 1; }
        if (src.charAt(j) === '.') { j += 1; while (j < n && /[0-9]/.test(src.charAt(j))) { j += 1; } }
        s = src.slice(i, j);
        if (s.replace('.', '').length > MAX_DIGITS) { throw err('number', pos); }
        t.push({ t: 'num', v: s, pos: pos }); i = j; continue;
      }
      if (c === '\'' || c === '"') {
        q = c; j = i + 1; s = '';
        for (;;) {
          if (j >= n) { throw err('string', pos); }
          if (src.charAt(j) === q) {
            if (src.charAt(j + 1) === q) { s += q; j += 2; continue; }
            j += 1; break;
          }
          s += src.charAt(j); j += 1;
          if (s.length > MAX_STR) { throw err('string', pos); }
        }
        t.push({ t: 'str', v: s, pos: pos }); i = j; continue;
      }
      if (NAMEST.test(c)) {
        j = i;
        while (j < n && NAMECH.test(src.charAt(j))) { j += 1; }
        s = src.slice(i, j);
        if (s.toLowerCase() === 'fields' && src.charAt(j) === '.') {
          segs = [];
          while (src.charAt(j) === '.') {
            j += 1;
            if (src.charAt(j) === '[') {
              b = src.indexOf(']', j);
              if (b < 0 || b === j + 1 || b - j > 130) { throw err('field', pos); }
              seg = '[' + src.slice(j + 1, b) + ']'; j = b + 1;
            } else {
              b = j;
              while (b < n && NAMECH.test(src.charAt(b))) { b += 1; }
              if (b === j) { throw err('field', pos); }
              seg = src.slice(j, b); j = b;
            }
            segs.push(seg);
            if (segs.length > 2) { throw err('field', pos); }
          }
          t.push({ t: 'field', binding: '{Fields.' + segs.join('.') + '}', pos: pos }); i = j; continue;
        }
        if (KW[s.toLowerCase()]) { t.push({ t: 'kw', v: s.toLowerCase(), pos: pos }); }
        else { t.push({ t: 'name', v: s, pos: pos }); }
        i = j; continue;
      }
      two = src.substr(i, 2);
      if (two === '<=' || two === '>=' || two === '<>' || two === '!=') { t.push({ t: 'op', v: two, pos: pos }); i += 2; continue; }
      if ('+-*/%&=<>(),'.indexOf(c) >= 0) { t.push({ t: 'op', v: c, pos: pos }); i += 1; continue; }
      throw err('char', pos, c);
    }
    t.push({ t: 'eof', pos: n });
    return t;
  }

  /* -------------------------------------------------------------------- tables */
  var AGG = { sum: 1, count: 1, avg: 1, min: 1, max: 1 };
  var GLOBALS = { pageno: 1, totalpages: 1, rowno: 1, today: 1, username: 1 };
  /* name -> [minArgs, maxArgs]; the implementations are in FN below */
  var ARITY = {
    'if': [3, 3], iif: [3, 3], isnull: [1, 1], isempty: [1, 1], coalesce: [1, MAX_ARGS], concat: [1, MAX_ARGS],
    upper: [1, 1], lower: [1, 1], trim: [1, 1], len: [1, 1], left: [2, 2], right: [2, 2], mid: [2, 3],
    replace: [3, 3], contains: [2, 2], fa: [1, 1], abs: [1, 1], round: [1, 2], floor: [1, 1],
    ceiling: [1, 1], format: [1, 2], num: [1, 1]
  };
  var SIGNATURES = [
    'If(condition, then, else)', 'IsNull(x)', 'IsEmpty(x)', 'Coalesce(a, b, ...)', 'Concat(a, b, ...)',
    'Upper(text)', 'Lower(text)', 'Trim(text)', 'Len(text)', 'Left(text, n)', 'Right(text, n)',
    'Mid(text, start, length)', 'Replace(text, find, with)', 'Contains(text, part)', 'Fa(text)',
    'Abs(x)', 'Round(x, decimals)', 'Floor(x)', 'Ceiling(x)', 'Format(x, decimals)', 'Num(x)',
    'Sum(Fields.X)', 'Count()', 'Count(Fields.X)', 'Avg(Fields.X)', 'Min(Fields.X)', 'Max(Fields.X)',
    'PageSum(Fields.X)', 'PageCount()', 'PageAvg(Fields.X)', 'PageMin(Fields.X)', 'PageMax(Fields.X)',
    'PageNo', 'TotalPages', 'RowNo', 'Today', 'UserName'
  ];

  /* -------------------------------------------------------------------- parser */
  function parse(src) {
    var toks, p = 0, nodes = 0, depth = 0, ast;
    src = String(src === undefined || src === null ? '' : src);
    if (!src.trim()) { return { ok: false, error: err('empty', 0) }; }
    if (src.length > MAX_INNER) { return { ok: false, error: err('tooLong', MAX_INNER) }; }
    try {
      toks = tokenize(src);
      ast = parseOr();
      if (toks[p].t !== 'eof') { throw err('unexpected', toks[p].pos, tokText(toks[p])); }
    } catch (e) {
      if (e && e.code) { return { ok: false, error: e }; }
      throw e;
    }
    return { ok: true, ast: ast, fields: collectFields(ast) };

    function tokText(k) { return k.t === 'eof' ? '' : String(k.v !== undefined ? k.v : k.binding); }
    function node(o) {
      nodes += 1;
      if (nodes > MAX_NODES) { throw err('nodes', toks[p].pos); }
      return o;
    }
    function enter() { depth += 1; if (depth > MAX_DEPTH) { throw err('depth', toks[p].pos); } }
    function leave() { depth -= 1; }
    function isOp(v) { return toks[p].t === 'op' && toks[p].v === v; }
    function isKw(v) { return toks[p].t === 'kw' && toks[p].v === v; }
    function expectOp(v) {
      if (!isOp(v)) { throw err('expected', toks[p].pos, v); }
      p += 1;
    }
    function parseOr() {
      var l, r; enter();
      l = parseAnd();
      while (isKw('or')) { p += 1; r = parseAnd(); l = node({ k: 'or', l: l, r: r }); }
      leave(); return l;
    }
    function parseAnd() {
      var l, r; enter();
      l = parseNot();
      while (isKw('and')) { p += 1; r = parseNot(); l = node({ k: 'and', l: l, r: r }); }
      leave(); return l;
    }
    function parseNot() {
      var x; enter();
      if (isKw('not')) { p += 1; x = parseNot(); leave(); return node({ k: 'not', x: x }); }
      x = parseCmp(); leave(); return x;
    }
    function parseCmp() {
      var l, op, r; enter();
      l = parseCat();
      while (toks[p].t === 'op' && /^(=|<>|!=|<|>|<=|>=)$/.test(toks[p].v)) {
        op = toks[p].v; p += 1; r = parseCat(); l = node({ k: 'cmp', op: op === '!=' ? '<>' : op, l: l, r: r });
      }
      leave(); return l;
    }
    function parseCat() {
      var l, r; enter();
      l = parseAdd();
      while (isOp('&')) { p += 1; r = parseAdd(); l = node({ k: 'bin', op: '&', l: l, r: r }); }
      leave(); return l;
    }
    function parseAdd() {
      var l, op, r; enter();
      l = parseMul();
      while (isOp('+') || isOp('-')) { op = toks[p].v; p += 1; r = parseMul(); l = node({ k: 'bin', op: op, l: l, r: r }); }
      leave(); return l;
    }
    function parseMul() {
      var l, op, r; enter();
      l = parseUnary();
      while (isOp('*') || isOp('/') || isOp('%')) { op = toks[p].v; p += 1; r = parseUnary(); l = node({ k: 'bin', op: op, l: l, r: r }); }
      leave(); return l;
    }
    function parseUnary() {
      var op, x; enter();
      if (isOp('-') || isOp('+')) { op = toks[p].v; p += 1; x = parseUnary(); leave(); return node({ k: 'un', op: op, x: x }); }
      x = parsePrimary(); leave(); return x;
    }
    function parsePrimary() {
      var k = toks[p], name, lname, args, a, x;
      if (k.t === 'num') { p += 1; return node({ k: 'num', v: parseDec(k.v) }); }
      if (k.t === 'str') { p += 1; return node({ k: 'str', v: k.v }); }
      if (k.t === 'field') { p += 1; return node({ k: 'field', b: k.binding }); }
      if (k.t === 'kw') {
        if (k.v === 'true' || k.v === 'false') { p += 1; return node({ k: 'bool', v: k.v === 'true' }); }
        if (k.v === 'null') { p += 1; return node({ k: 'null' }); }
        throw err('unexpected', k.pos, k.v);
      }
      if (k.t === 'op' && k.v === '(') {
        p += 1; x = parseOr(); expectOp(')'); return x;
      }
      if (k.t === 'name') {
        name = k.v; lname = name.toLowerCase(); p += 1;
        if (isOp('(')) {
          p += 1; args = [];
          if (!isOp(')')) {
            for (;;) {
              args.push(parseOr());
              if (args.length > MAX_ARGS) { throw err('args', k.pos, name); }
              if (isOp(',')) { p += 1; continue; }
              break;
            }
          }
          expectOp(')');
          return buildCall(k, name, lname, args);
        }
        if (GLOBALS[lname]) { return node({ k: 'glob', n: lname }); }
        throw err('unknownName', k.pos, name);
      }
      throw err(k.t === 'eof' ? 'eof' : 'unexpected', k.pos, tokText(k));
    }
    function buildCall(k, name, lname, args) {
      var page = false, base = lname, ar, a;
      if (/^page(sum|count|avg|min|max)$/.test(lname)) { page = true; base = lname.slice(4); }
      if (AGG[base]) {
        if (base === 'count' && args.length === 0) { return node({ k: 'agg', fn: base, page: page, ref: '' }); }
        if (args.length !== 1 || args[0].k !== 'field') { throw err('badAgg', k.pos, name); }
        return node({ k: 'agg', fn: base, page: page, ref: args[0].b });
      }
      ar = ARITY[lname];
      if (!ar) { throw err('unknownFn', k.pos, name); }
      if (args.length < ar[0] || args.length > ar[1]) { throw err('args', k.pos, name); }
      a = { k: 'call', f: lname, args: args };
      return node(a);
    }
  }

  function collectFields(ast) {
    var out = [], seen = {};
    (function walk(n) {
      if (!n) { return; }
      if (n.k === 'field' || (n.k === 'agg' && n.ref)) {
        var b = n.k === 'field' ? n.b : n.ref;
        if (!seen[b.toLowerCase()]) { seen[b.toLowerCase()] = true; out.push(b); }
      }
      if (n.l) { walk(n.l); }
      if (n.r) { walk(n.r); }
      if (n.x) { walk(n.x); }
      if (n.args) { n.args.forEach(walk); }
    }(ast));
    return out;
  }

  /* ----------------------------------------------------------------- evaluator */
  function EvalError(code) { this.code = code; }

  function evaluate(ast, ctx) {
    var steps = 0;
    ctx = ctx || {};
    return ev(ast);

    function ev(n) {
      var a, b, r, v, i, t;
      steps += 1;
      if (steps > MAX_STEPS) { throw new EvalError('steps'); }
      switch (n.k) {
        case 'num': return n.v;
        case 'str': return n.v;
        case 'bool': return n.v;
        case 'null': return null;
        case 'field':
          return (ctx.get && ctx.row >= 0) ? ctx.get(n.b, ctx.row) : null;
        case 'glob': return glob(n.n);
        case 'agg':
          return ctx.aggregate ? ctx.aggregate(n.fn, n.page, n.ref) : null;
        case 'un':
          a = toDec(ev(n.x));
          if (!a) { return null; }
          return n.op === '-' ? mk(-a.v, a.k) : a;
        case 'not': return !toBool(ev(n.x));
        case 'and': return toBool(ev(n.l)) ? toBool(ev(n.r)) : false;
        case 'or': return toBool(ev(n.l)) ? true : toBool(ev(n.r));
        case 'cmp':
          r = compare(ev(n.l), ev(n.r));
          switch (n.op) {
            case '=': return r === 0;
            case '<>': return r !== 0;
            case '<': return r < 0;
            case '>': return r > 0;
            case '<=': return r <= 0;
            default: return r >= 0;
          }
        case 'bin':
          a = ev(n.l); b = ev(n.r);
          if (n.op === '&') { return capText(textOf(a) + textOf(b)); }
          a = toDec(a); b = toDec(b);
          if (!a || !b) { return null; }
          if (n.op === '+') { return add(a, b); }
          if (n.op === '-') { return sub(a, b); }
          if (n.op === '*') { return mul(a, b); }
          if (n.op === '/') { return div(a, b); }
          return mod(a, b);
        case 'call': return call(n);
        default: throw new EvalError('node');
      }
    }
    function capText(s) { return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s; }
    function glob(name) {
      if (name === 'pageno') { return ctx.page === undefined || ctx.page === null ? null : mk(BigInt(ctx.page), 0); }
      if (name === 'totalpages') { return ctx.pages === undefined || ctx.pages === null ? null : mk(BigInt(ctx.pages), 0); }
      if (name === 'rowno') { return ctx.row >= 0 ? mk(BigInt(ctx.row + 1), 0) : null; }
      if (name === 'today') { return ctx.today || ''; }
      return ctx.user || '';
    }
    function call(n) {
      var f = n.f, A = n.args, x, y, d, k, s, i, out;
      if (f === 'if' || f === 'iif') { return toBool(ev(A[0])) ? ev(A[1]) : ev(A[2]); }
      if (f === 'coalesce') {
        for (i = 0; i < A.length; i += 1) {
          x = ev(A[i]);
          if (x !== null && x !== undefined && textOf(x) !== '') { return x; }
        }
        return null;
      }
      x = ev(A[0]);
      switch (f) {
        case 'isnull': return x === null || x === undefined;
        case 'isempty': return x === null || x === undefined || textOf(x) === '';
        case 'concat':
          s = textOf(x);
          for (i = 1; i < A.length; i += 1) { s += textOf(ev(A[i])); }
          return capText(s);
        case 'upper': return textOf(x).toUpperCase();
        case 'lower': return textOf(x).toLowerCase();
        case 'trim': return textOf(x).trim();
        case 'len': return mk(BigInt(textOf(x).length), 0);
        case 'fa': return persianDigits(textOf(x));
        case 'left':
          k = toInt(ev(A[1]), 0, MAX_TEXT); return k === null ? null : textOf(x).slice(0, k);
        case 'right':
          k = toInt(ev(A[1]), 0, MAX_TEXT); s = textOf(x);
          return k === null ? null : (k === 0 ? '' : s.slice(Math.max(0, s.length - k)));
        case 'mid':
          k = toInt(ev(A[1]), 1, MAX_TEXT); s = textOf(x);
          if (k === null) { return null; }
          if (A.length === 3) {
            i = toInt(ev(A[2]), 0, MAX_TEXT);
            return i === null ? null : s.substr(k - 1, i);
          }
          return s.slice(k - 1);
        case 'replace':
          y = textOf(ev(A[1])); out = textOf(ev(A[2])); s = textOf(x);
          if (y === '') { return s; }
          return capText(s.split(y).join(out));
        case 'contains': return textOf(x).toLowerCase().indexOf(textOf(ev(A[1])).toLowerCase()) >= 0;
        case 'abs': d = toDec(x); return d ? mk(d.v < 0n ? -d.v : d.v, d.k) : null;
        case 'num': return toDec(x);
        case 'floor': d = toDec(x); return d ? floorDec(d, false) : null;
        case 'ceiling': d = toDec(x); return d ? floorDec(d, true) : null;
        case 'round':
          d = toDec(x);
          if (!d) { return null; }
          k = A.length > 1 ? toInt(ev(A[1]), -20, MAX_SCALE) : 0;
          return k === null ? null : roundTo(d, k);
        case 'format':
          d = toDec(x);
          if (!d) { return textOf(x); }
          k = A.length > 1 ? toInt(ev(A[1]), 0, MAX_SCALE) : 0;
          return k === null ? null : fixedText(d, k);
        default: throw new EvalError('fn');
      }
    }
  }

  /* ------------------------------------------------------------------ helpers */
  var cache = Object.create(null), cacheN = 0;
  function parseCached(src) {
    var r = cache[src];
    if (r) { return r; }
    r = parse(src);
    if (cacheN >= 200) { cache = Object.create(null); cacheN = 0; }
    cache[src] = r; cacheN += 1;
    return r;
  }
  function isExpr(binding) {
    return /^\{\s*=/.test(String(binding || '')) && /\}\s*$/.test(String(binding || ''));
  }
  function unwrap(binding) {
    return String(binding || '').replace(/^\{\s*=/, '').replace(/\}\s*$/, '').trim();
  }
  function wrap(src) { return '{=' + String(src).trim() + '}'; }

  /* binding text -> shown text; '#ERR' when it cannot be parsed or evaluated */
  function run(binding, ctx) {
    var p = parseCached(unwrap(binding));
    if (!p.ok) { return { ok: false, text: '#ERR', error: p.error }; }
    try {
      return { ok: true, text: textOf(evaluate(p.ast, ctx)) };
    } catch (e) {
      if (e instanceof EvalError) { return { ok: false, text: '#ERR', error: err('eval', 0, e.code) }; }
      throw e;
    }
  }

  /* known = array of bindings that exist ({Fields.X}); returns the referenced ones that do not */
  function unknownFields(fields, known) {
    var set = Object.create(null);
    (known || []).forEach(function (b) { set[String(b).toLowerCase()] = true; });
    return (fields || []).filter(function (b) { return !set[b.toLowerCase()]; });
  }

  root.RptExpr = {
    MAX_INNER: MAX_INNER, SIGNATURES: SIGNATURES, GLOBALS: Object.keys(GLOBALS),
    parse: parse, evaluate: evaluate, run: run, isExpr: isExpr, unwrap: unwrap, wrap: wrap,
    unknownFields: unknownFields, textOf: textOf
  };
}(typeof window !== 'undefined' ? window : globalThis));
