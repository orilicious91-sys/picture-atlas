// ---------------------------------------------------------------
// formula.js : the formula language of the Database tab.
// It is the one from your Time tree app, so formulas work the same in both.
// ---------------------------------------------------------------
const Formula = (() => {
  const dayKey = ms => new Date(ms).toLocaleDateString('en-CA');
  const dateMs = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  const atHM = (d, hm) => { const [h, m] = (hm || '0:0').split(':').map(Number); return dateMs(d) + ((h || 0) * 60 + (m || 0)) * 60000; };
  const fmtDate = d => new Date(dateMs(d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  /* ---------- formulas ---------- */
  // A safe formula language, like Notion's (formulas 2.0): prop("Name"), numbers, "text", true/false, [lists],
  // + - * / % ^, == != < > <= >=, and/or/not, functions such as if(), round(), dateBetween(), concat(),
  // and the dot form: prop("Genre").map(current.prop("Kind")).join(", ").
  function FPage(id, name) { this.id = id; this.name = name; }
  FPage.prototype.toString = function () { return this.name; };
  function FRange(s, e) { this.s = s; this.e = e; }
  const isPg = v => v instanceof FPage, isRg = v => v instanceof FRange;
  function parseFormula(src) {
    const s = String(src || ''), toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && s[i + 1] === '*') { const j = s.indexOf('*/', i + 2); i = j < 0 ? s.length : j + 2; continue; } // a comment
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if (c === '"' || c === '\'' || c === '“' || c === '”') {
        const close = c === '“' ? '”' : c; let j = i + 1, out = '';
        while (j < s.length && s[j] !== close && !(close === '"' && s[j] === '”')) { if (s[j] === '\\' && j + 1 < s.length) { const n = s[j + 1]; out += n === 'n' ? '\n' : n; j += 2; } else out += s[j++]; }
        if (j >= s.length) throw new Error('A text in quotes is not closed.');
        toks.push({ t: 'str', v: out }); i = j + 1; continue;
      }
      if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
      const two = s.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/%^<>!(),=[].?:'.includes(c)) { toks.push({ t: 'op', v: c === '=' ? '==' : c }); i++; continue; }
      throw new Error('Unexpected “' + c + '”.');
    }
    let k = 0;
    const peek = () => toks[k], next = () => toks[k++];
    const isOp = v => peek() && peek().t === 'op' && peek().v === v;
    const isWord = v => peek() && peek().t === 'id' && peek().v.toLowerCase() === v;
    const BIN = [[['or', '||'], 1], [['and', '&&'], 2], [['==', '!='], 3], [['<', '>', '<=', '>='], 4], [['+', '-'], 5], [['*', '/', '%'], 6], [['^'], 7]];
    const prec = () => { const t = peek(); if (!t) return 0; const v = t.t === 'op' ? t.v : t.t === 'id' ? t.v.toLowerCase() : null; for (const [ops, p] of BIN) if (ops.includes(v)) return p; return 0; };
    function full() { // a ? b : c
      const a = expr(1);
      if (isOp('?')) { next(); const b = full(); if (!isOp(':')) throw new Error('A “:” is missing after “?”.'); next(); const c = full(); return { t: 'call', f: 'if', args: [a, b, c] }; }
      return a;
    }
    function expr(min) {
      let a = unary();
      for (;;) {
        const p = prec(); if (!p || p < min) return a;
        let op = next().v; op = op.toLowerCase ? op.toLowerCase() : op;
        if (op === '||') op = 'or'; if (op === '&&') op = 'and';
        const b = expr(op === '^' ? p : p + 1);
        a = { t: 'bin', op, a, b };
      }
    }
    function unary() {
      if (isOp('-')) { next(); return { t: 'un', op: '-', a: unary() }; }
      if (isOp('+')) { next(); return unary(); }
      if (isOp('!') || isWord('not')) { next(); return { t: 'un', op: 'not', a: unary() }; }
      return postfix();
    }
    const args = (name) => {
      const out = [];
      if (!isOp(')')) for (;;) { out.push(full()); if (isOp(',')) { next(); continue; } break; }
      if (!isOp(')')) throw new Error('A “)” is missing after ' + name + '(…');
      next(); return out;
    };
    function postfix() {
      let a = primary();
      while (isOp('.')) {
        next(); const t = next();
        if (!t || t.t !== 'id') throw new Error('A function name is missing after “.”.');
        let A = [];
        if (isOp('(')) { next(); A = args(t.v); }
        a = { t: 'call', f: t.v.toLowerCase(), args: [a, ...A] };
      }
      return a;
    }
    function primary() {
      const t = next();
      if (!t) throw new Error('The formula ends too early.');
      if (t.t === 'num' || t.t === 'str') return { t: t.t, v: t.v };
      if (t.t === 'op' && t.v === '(') { const e = full(); if (!isOp(')')) throw new Error('A “)” is missing.'); next(); return e; }
      if (t.t === 'op' && t.v === '[') {
        const items = [];
        if (!isOp(']')) for (;;) { items.push(full()); if (isOp(',')) { next(); continue; } break; }
        if (!isOp(']')) throw new Error('A “]” is missing.'); next();
        return { t: 'list', items };
      }
      if (t.t === 'id') {
        const w = t.v.toLowerCase();
        if (w === 'true' || w === 'false') return { t: 'bool', v: w === 'true' };
        if (isOp('(')) { next(); return { t: 'call', f: w, args: args(t.v) }; }
        return { t: 'var', v: t.v };
      }
      throw new Error('Unexpected “' + t.v + '”.');
    }
    if (!toks.length) return { t: 'str', v: '' };
    const ast = full();
    if (k < toks.length) throw new Error('Unexpected “' + toks[k].v + '”.');
    return ast;
  }
  const UNIT_MS = { minute: 60000, hour: 3600000, day: 86400000, week: 604800000 };
  const unitOf = u => { u = String(u || 'days').toLowerCase().replace(/s$/, ''); return ['year', 'quarter', 'month', 'week', 'day', 'hour', 'minute'].includes(u) ? u : null; };
  function addUnits(d, n, u) {
    const x = new Date(d.getTime());
    if (u === 'year') x.setFullYear(x.getFullYear() + n); else if (u === 'month') x.setMonth(x.getMonth() + n); else if (u === 'quarter') x.setMonth(x.getMonth() + 3 * n);
    else if (u === 'day') x.setDate(x.getDate() + n); else if (u === 'week') x.setDate(x.getDate() + 7 * n);
    else x.setTime(x.getTime() + n * UNIT_MS[u]);
    return x;
  }
  const isD = v => v instanceof Date;
  function fText(v) {
    if (v == null) return '';
    if (isD(v)) return fmtDate(dayKey(v.getTime())) + (v.getHours() || v.getMinutes() ? ' ' + String(v.getHours()).padStart(2, '0') + ':' + String(v.getMinutes()).padStart(2, '0') : '');
    if (isRg(v)) return fText(v.s) + ' → ' + fText(v.e);
    if (isPg(v)) return v.name;
    if (Array.isArray(v)) return v.map(fText).join(', ');
    if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    return String(v);
  }
  function fNum(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (isD(v)) return v.getTime();
    if (Array.isArray(v)) return v.length;
    const n = parseFloat(String(v).replace(',', '.'));
    if (Number.isFinite(n)) return n;
    throw new Error('“' + fText(v) + '” is not a number.');
  }
  const fEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v));
  const fTrue = v => !fEmpty(v) && v !== false && v !== 0;
  const fDate = v => {
    if (isD(v)) return v; if (isRg(v)) return v.s; if (typeof v === 'number') return new Date(v);
    if (typeof v === 'string') { const t = /^\d{4}-\d{2}-\d{2}/.test(v) ? (v.length > 10 ? atHM(v.slice(0, 10), v.slice(11, 16)) : dateMs(v)) : Date.parse(v); if (Number.isFinite(t)) return new Date(t); }
    throw new Error('A date is needed.');
  };
  function fEq(a, b) {
    if (isPg(a) || isPg(b)) return isPg(a) && isPg(b) ? a.id === b.id : fText(a) === fText(b);
    if (isD(a) || isD(b)) { try { return fDate(a).getTime() === fDate(b).getTime(); } catch (e) { return false; } }
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => fEq(x, b[i]));
    if (typeof a === 'number' || typeof b === 'number') { try { return fNum(a) === fNum(b); } catch (e) { return false; } }
    return fText(a) === fText(b);
  }
  function fCmp(a, b) { if (isD(a) || isD(b)) return fDate(a) - fDate(b); if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, undefined, { numeric: true }); if (isPg(a) || isPg(b)) return fText(a).localeCompare(fText(b)); return fNum(a) - fNum(b); }
  const flat = args => args.flatMap(x => Array.isArray(x) ? x : [x]);
  const asList = v => Array.isArray(v) ? v : v == null ? [] : [v];
  const median = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const reOf = (p, flags) => { p = fText(p); if (p.length > 300) throw new Error('This pattern is too long.'); try { return new RegExp(p, flags); } catch (e) { return new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags); } };
  const isoWeek = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7)); const w1 = new Date(x.getFullYear(), 0, 4); return 1 + Math.round(((x - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7); };
  function evalFormula(ast, env) {
    let steps = 0;
    const ev = (n, sc) => {
      if (++steps > 300000) throw new Error('The formula is too long to work out.');
      switch (n.t) {
        case 'num': case 'str': case 'bool': return n.v;
        case 'list': return n.items.map(x => ev(x, sc));
        case 'var': {
          if (sc && n.v in sc) return sc[n.v];
          const w = n.v.toLowerCase();
          if (w === 'current' || w === 'index') throw new Error('“' + n.v + '” only works inside map(), filter(), find(), some() or every().');
          throw new Error('“' + n.v + '” is unknown. Write prop("' + n.v + '") to use a property.');
        }
        case 'un': { const a = ev(n.a, sc); return n.op === '-' ? -fNum(a) : !fTrue(a); }
        case 'bin': {
          if (n.op === 'and') return fTrue(ev(n.a, sc)) && fTrue(ev(n.b, sc));
          if (n.op === 'or') return fTrue(ev(n.a, sc)) || fTrue(ev(n.b, sc));
          const a = ev(n.a, sc), b = ev(n.b, sc);
          switch (n.op) {
            case '+': if (typeof a === 'string' || typeof b === 'string' || Array.isArray(a) || Array.isArray(b) || isPg(a) || isPg(b)) return fText(a) + fText(b); if (isD(a) || isD(b)) throw new Error('Use dateAdd() to change a date.'); return fNum(a) + fNum(b);
            case '-': return fNum(a) - fNum(b);
            case '*': return fNum(a) * fNum(b);
            case '/': { const d = fNum(b); if (d === 0) throw new Error('Division by zero.'); return fNum(a) / d; }
            case '%': { const d = fNum(b); if (d === 0) throw new Error('Division by zero.'); return fNum(a) % d; }
            case '^': return Math.pow(fNum(a), fNum(b));
            case '==': return fEq(a, b);
            case '!=': return !fEq(a, b);
            case '<': return fCmp(a, b) < 0; case '>': return fCmp(a, b) > 0;
            case '<=': return fCmp(a, b) <= 0; case '>=': return fCmp(a, b) >= 0;
          }
          throw new Error('Unknown sign ' + n.op);
        }
        case 'call': {
          const f = n.f, A = n.args, arg = i => (i < A.length ? ev(A[i], sc) : undefined);
          const need = (m, x) => { if (A.length < m || (x != null && A.length > x)) throw new Error(f + '() needs ' + m + (x != null && x !== m ? ' to ' + x : '') + ' value' + (m === 1 && x === 1 ? '' : 's') + '.'); };
          const each = (fn) => { need(2, 2); const l = asList(arg(0)); return fn(l, (c, i) => { const s2 = Object.create(sc || null); s2.current = c; s2.index = i; return ev(A[1], s2); }); };
          switch (f) {
            case 'prop': {
              need(1, 2);
              if (A.length === 2) { const pgv = arg(0); if (!isPg(pgv)) throw new Error('prop("…") after a dot needs a page, e.g. current.prop("Name").'); return env.pageProp(pgv, fText(arg(1))); }
              return env.prop(fText(arg(0)));
            }
            case 'page': need(1, 1); if (!env.here) throw new Error('page("…") only works in the filter of a relation.'); return env.here(fText(arg(0)));
            case 'id': { if (!A.length) return env.id ? env.id() : ''; const v = arg(0); return isPg(v) ? v.id : ''; }
            // where the row is in the table: 1 for the first row (after filters, sorts and your own order)
            case 'row': case 'grouprow': case 'rows': need(0, 0); if (!env.row) throw new Error(f + '() only works in a database.'); return env.row(f);
            // rank(value): 1 for the largest value of the table (rank(value, "asc"): 1 for the smallest); equal values share their rank
            case 'rank': {
              need(1, 2); if (!env.rank) throw new Error('rank() only works in a database.');
              const dir = A.length > 1 ? fText(arg(1)).toLowerCase() : 'desc';
              if (dir !== 'asc' && dir !== 'desc') throw new Error('rank(value, "desc") gives 1 to the largest, rank(value, "asc") to the smallest.');
              return env.rank(A[0], dir, sc);
            }
            case 'let': { need(3, 3); if (A[0].t !== 'var') throw new Error('let() needs a name first, e.g. let(x, 2, x * 3).'); const s2 = Object.create(sc || null); s2[A[0].v] = ev(A[1], sc); return ev(A[2], s2); }
            case 'lets': {
              if (A.length < 3 || A.length % 2 === 0) throw new Error('lets() needs names and values, then the result: lets(a, 1, b, 2, a + b).');
              let s2 = sc;
              for (let i = 0; i + 1 < A.length; i += 2) { if (A[i].t !== 'var') throw new Error('lets() needs a name before each value.'); const s3 = Object.create(s2 || null); s3[A[i].v] = ev(A[i + 1], s2); s2 = s3; }
              return ev(A[A.length - 1], s2);
            }
            case 'if': need(3, 3); return fTrue(arg(0)) ? arg(1) : arg(2);
            case 'ifs': { for (let i = 0; i + 1 < A.length; i += 2) if (fTrue(ev(A[i], sc))) return ev(A[i + 1], sc); return A.length % 2 ? ev(A[A.length - 1], sc) : null; }
            case 'and': return A.every(x => fTrue(ev(x, sc)));
            case 'or': return A.some(x => fTrue(ev(x, sc)));
            case 'not': need(1, 1); return !fTrue(arg(0));
            case 'empty': need(1, 1); return fEmpty(arg(0));
            // lists
            case 'map': return each((l, g) => l.map(g));
            case 'filter': return each((l, g) => l.filter((c, i) => fTrue(g(c, i))));
            case 'find': return each((l, g) => { const i = l.findIndex((c, j) => fTrue(g(c, j))); return i < 0 ? null : l[i]; });
            case 'findindex': return each((l, g) => l.findIndex((c, j) => fTrue(g(c, j))));
            case 'some': return each((l, g) => l.some((c, i) => fTrue(g(c, i))));
            case 'every': return each((l, g) => l.every((c, i) => fTrue(g(c, i))));
            case 'count': { need(1, 2); if (A.length === 1) return asList(arg(0)).length; return each((l, g) => l.filter((c, i) => fTrue(g(c, i))).length); }
            case 'at': { need(2, 2); const l = arg(0), i = Math.trunc(fNum(arg(1))); if (Array.isArray(l)) return l[i < 0 ? l.length + i : i] ?? null; const t = fText(l); return t[i < 0 ? t.length + i : i] ?? ''; }
            case 'first': { need(1, 1); const l = arg(0); return Array.isArray(l) ? l[0] ?? null : fText(l)[0] ?? ''; }
            case 'last': { need(1, 1); const l = arg(0); return Array.isArray(l) ? l[l.length - 1] ?? null : fText(l).slice(-1); }
            case 'sort': {
              need(1, 2); const l = [...asList(arg(0))];
              if (A.length === 1) return l.sort(fCmp);
              const keys = l.map((c, i) => { const s2 = Object.create(sc || null); s2.current = c; s2.index = i; return ev(A[1], s2); });
              return l.map((c, i) => [c, keys[i]]).sort((a, b) => fCmp(a[1], b[1])).map(x => x[0]);
            }
            case 'reverse': { need(1, 1); const v = arg(0); return Array.isArray(v) ? [...v].reverse() : [...fText(v)].reverse().join(''); }
            case 'unique': { need(1, 1); const out = []; for (const x of asList(arg(0))) if (!out.some(y => fEq(x, y))) out.push(x); return out; }
            case 'flat': need(1, 1); return asList(arg(0)).flat(3);
            case 'includes': case 'contains': { need(2, 2); const v = arg(0), x = arg(1); return Array.isArray(v) ? v.some(y => fEq(y, x)) : fText(v).toLowerCase().includes(fText(x).toLowerCase()); }
            case 'concat': { const vs = A.map(x => ev(x, sc)); if (vs.length && vs.every(Array.isArray)) return vs.flat(); return vs.map(fText).join(''); }
            case 'join': { need(1, 2); const l = arg(0); return asList(l).map(fText).join(A.length > 1 ? fText(arg(1)) : ', '); }
            case 'split': { need(1, 2); const t = fText(arg(0)); return A.length > 1 ? t.split(fText(arg(1))) : t.split(''); }
            case 'length': { need(1, 1); const v = arg(0); return Array.isArray(v) ? v.length : fText(v).length; }
            // text
            case 'lower': need(1, 1); return fText(arg(0)).toLowerCase();
            case 'upper': need(1, 1); return fText(arg(0)).toUpperCase();
            case 'trim': need(1, 1); return fText(arg(0)).trim();
            case 'replace': case 'replaceall': { need(3, 3); const t = fText(arg(0)).slice(0, 20000); return t.replace(reOf(arg(1), f === 'replaceall' ? 'g' : ''), fText(arg(2))); }
            case 'test': { need(2, 2); return reOf(arg(1), 'i').test(fText(arg(0)).slice(0, 20000)); }
            case 'match': { need(2, 2); return fText(arg(0)).slice(0, 20000).match(reOf(arg(1), 'g')) || []; }
            case 'startswith': need(2, 2); return fText(arg(0)).toLowerCase().startsWith(fText(arg(1)).toLowerCase());
            case 'endswith': need(2, 2); return fText(arg(0)).toLowerCase().endsWith(fText(arg(1)).toLowerCase());
            case 'repeat': { need(2, 2); const t = fText(arg(0)), n = Math.max(0, Math.min(1000, Math.trunc(fNum(arg(1))))); return t.repeat(n).slice(0, 10000); }
            case 'padstart': case 'padend': { need(2, 3); const t = fText(arg(0)), w = Math.min(1000, Math.trunc(fNum(arg(1)))), p = A.length > 2 ? fText(arg(2)) : ' '; return f === 'padstart' ? t.padStart(w, p) : t.padEnd(w, p); }
            case 'slice': case 'substring': { need(2, 3); const v = arg(0); if (Array.isArray(v)) return A.length > 2 ? v.slice(fNum(arg(1)), fNum(arg(2))) : v.slice(fNum(arg(1))); const t = fText(v); return A.length > 2 ? t.slice(fNum(arg(1)), fNum(arg(2))) : t.slice(fNum(arg(1))); }
            case 'format': case 'text': need(1, 1); return fText(arg(0));
            case 'style': case 'unstyle': case 'link': need(1); return fText(arg(0));
            case 'tonumber': case 'number': { need(1, 1); const v = arg(0); if (isD(v)) return v.getTime(); try { return fNum(v); } catch (e) { return NaN; } }
            // numbers
            case 'round': { need(1, 2); const p = Math.pow(10, A.length > 1 ? fNum(arg(1)) : 0); return Math.round(fNum(arg(0)) * p) / p; }
            case 'floor': need(1, 1); return Math.floor(fNum(arg(0)));
            case 'ceil': need(1, 1); return Math.ceil(fNum(arg(0)));
            case 'abs': need(1, 1); return Math.abs(fNum(arg(0)));
            case 'sign': need(1, 1); return Math.sign(fNum(arg(0)));
            case 'sqrt': need(1, 1); return Math.sqrt(fNum(arg(0)));
            case 'cbrt': need(1, 1); return Math.cbrt(fNum(arg(0)));
            case 'exp': need(1, 1); return Math.exp(fNum(arg(0)));
            case 'ln': need(1, 1); return Math.log(fNum(arg(0)));
            case 'log10': need(1, 1); return Math.log10(fNum(arg(0)));
            case 'log2': need(1, 1); return Math.log2(fNum(arg(0)));
            case 'pow': need(2, 2); return Math.pow(fNum(arg(0)), fNum(arg(1)));
            case 'mod': { need(2, 2); const d = fNum(arg(1)); if (d === 0) throw new Error('Division by zero.'); return fNum(arg(0)) % d; }
            case 'pi': return Math.PI;
            case 'e': return Math.E;
            case 'sum': return flat(A.map(x => ev(x, sc))).reduce((s, x) => s + fNum(x), 0);
            case 'mean': case 'avg': case 'average': { const l = flat(A.map(x => ev(x, sc))); return l.length ? l.reduce((s, x) => s + fNum(x), 0) / l.length : 0; }
            case 'median': return median(flat(A.map(x => ev(x, sc))).map(fNum));
            case 'min': case 'max': { const l = flat(A.map(x => ev(x, sc))); if (!l.length) return null; if (l.some(isD)) { const ms = l.map(x => fDate(x).getTime()); return new Date(f === 'min' ? Math.min(...ms) : Math.max(...ms)); } const ns = l.map(fNum); return f === 'min' ? Math.min(...ns) : Math.max(...ns); }
            // dates
            case 'now': return new Date(env.now());
            case 'today': { const d = new Date(env.now()); d.setHours(0, 0, 0, 0); return d; }
            case 'date': if (!A.length) { const d = new Date(env.now()); d.setHours(0, 0, 0, 0); return d; } need(1, 1); return fDate(arg(0)).getDate();
            case 'todate': case 'parsedate': need(1, 1); return fDate(arg(0));
            case 'fromtimestamp': need(1, 1); return new Date(fNum(arg(0)));
            case 'timestamp': need(1, 1); return fDate(arg(0)).getTime();
            case 'year': need(1, 1); return fDate(arg(0)).getFullYear();
            case 'month': need(1, 1); return fDate(arg(0)).getMonth() + 1;
            case 'week': need(1, 1); return isoWeek(fDate(arg(0)));
            case 'day': need(1, 1); return ((fDate(arg(0)).getDay() + 6) % 7) + 1; // 1 = Monday … 7 = Sunday
            case 'hour': need(1, 1); return fDate(arg(0)).getHours();
            case 'minute': need(1, 1); return fDate(arg(0)).getMinutes();
            case 'datestart': { need(1, 1); const v = arg(0); return isRg(v) ? v.s : fDate(v); }
            case 'dateend': { need(1, 1); const v = arg(0); return isRg(v) ? v.e : fDate(v); }
            case 'daterange': need(2, 2); return new FRange(fDate(arg(0)), fDate(arg(1)));
            case 'dateadd': case 'datesubtract': { need(3, 3); const u = unitOf(arg(2)); if (!u) throw new Error('Unknown unit “' + fText(arg(2)) + '” (years, months, weeks, days, hours, minutes).'); return addUnits(fDate(arg(0)), (f === 'dateadd' ? 1 : -1) * fNum(arg(1)), u); }
            case 'datebetween': {
              need(3, 3); const a = fDate(arg(0)), b = fDate(arg(1)), u = unitOf(arg(2));
              if (!u) throw new Error('Unknown unit “' + fText(arg(2)) + '” (years, months, weeks, days, hours, minutes).');
              if (u === 'year' || u === 'month' || u === 'quarter') { let m = (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth(); if (m > 0 && a.getDate() < b.getDate()) m--; else if (m < 0 && a.getDate() > b.getDate()) m++; return u === 'year' ? Math.trunc(m / 12) : u === 'quarter' ? Math.trunc(m / 3) : m; }
              return Math.trunc((a - b) / UNIT_MS[u]);
            }
            case 'formatdate': {
              need(1, 2); const d = fDate(arg(0)); const p = A.length > 1 ? fText(arg(1)) : 'YYYY-MM-DD';
              const z = (v, n) => String(v).padStart(n, '0');
              const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
              return p.replace(/YYYY|MMMM|MMM|MM|DD|D|dddd|ddd|HH|mm/g, t => t === 'YYYY' ? d.getFullYear() : t === 'D' ? d.getDate() : t === 'MMMM' ? MON[d.getMonth()] : t === 'MMM' ? MON[d.getMonth()].slice(0, 3) : t === 'MM' ? z(d.getMonth() + 1, 2)
                : t === 'DD' ? z(d.getDate(), 2) : t === 'dddd' ? DAY[d.getDay()] : t === 'ddd' ? DAY[d.getDay()].slice(0, 3) : t === 'HH' ? z(d.getHours(), 2) : z(d.getMinutes(), 2));
            }
          }
          throw new Error(n.f + '() is not a known function.');
        }
      }
      throw new Error('Something in the formula is not understood.');
    };
    return ev(ast, null);
  }


  return { parse: parseFormula, run: evalFormula, text: fText, isTrue: fTrue, empty: fEmpty, Page: FPage };
})();
if (typeof module !== 'undefined') module.exports = Formula;
