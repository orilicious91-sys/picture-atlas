// ---------------------------------------------------------------
// db.js : properties, and the Database tab.
//
// A database is a list of objects of one kind. Three are always there:
// 'photo' (pictures), 'tagland' (tags) and 'cat' (categories). You can make
// your own, { id:'D-…', t:'db', name }, whose lines are { id:'E-…', t:'entry', db, name, props }.
// A property belongs to one database (on) and has a type:
//   what you fill in : text, number, choice, multi, date, check, rating, link
//   relation         : lines of another database.  props holds their IDs
//   rollup           : looks through a relation and counts, adds up, shows…
//   formula          : worked out from the other properties (see formula.js)
// Columns that start with $ are built in; ~F-… is a relation seen from its other side.
// ---------------------------------------------------------------
const TYPES = {
  text: ['Text', 'type'], number: ['Number', 'hash'], choice: ['Choice', 'list'], multi: ['Several choices', 'list-checks'], date: ['Date', 'calendar'], check: ['Yes or no', 'square-check'], rating: ['Rating', 'star'], link: ['Link', 'link'],
  relation: ['Relation', 'arrow-up-right'], rollup: ['Rollup', 'sigma'], formula: ['Formula', 'square-function']
};
const TYPE_HELP = { choice: 'One value from a list, each with its colour.', multi: 'Several values from a list, each with its colour.', relation: 'Links to lines of another database.', rollup: 'Looks through a relation and counts, adds up or shows what it finds.', formula: 'Worked out from the other properties, with the same formulas as in Time tree.' };
const HUES = ['grey', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown'], HUE_HEX = { grey: '#9aa5ad', red: '#e58a83', orange: '#f0a868', yellow: '#e9c95f', green: '#8dbb7c', teal: '#5bb8ae', blue: '#7aa7dd', purple: '#a990dc', pink: '#e08fb8', brown: '#b99474' };
const FIXED = { photo: ['Pictures', 'images', 'picture'], tagland: ['Tags', 'tag', 'tag'], cat: ['Categories', 'folder', 'category'] };
const dbName = on => FIXED[on]?.[0] || S.objs.get(on)?.name || 'Untitled', dbWord = on => FIXED[on]?.[2] || 'entry';
const many = (n, on) => `${n} ${n === 1 ? dbWord(on) : dbWord(on).replace(/y$/, 'ie') + 's'}`;
const myDbs = () => live('db').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
const allDbs = () => ['photo', 'tagland', 'cat', ...myDbs().map(d => d.id)];
const rowsOf = on => on === 'photo' ? World.data().pics : on === 'tagland' ? World.tags().map(t => World.tagObj(t.id)) : on === 'cat' ? World.cats() : live('entry').filter(e => e.db === on).sort((a, b) => (a.added || 0) - (b.added || 0));
const onOf = o => o.t === 'entry' ? o.db : o.t;
// the real object behind an ID, never the version drawn on the canvas
const plainOf = id => { if (isTag(id)) return World.tagObj(id); if (SYSTEM.has(id)) return World.record(id); if (isVal(id)) return World.get(id); const o = S.objs.get(id); return o && !o.del ? o : null; };
const nameOf = o => o.t === 'tagland' ? World.tag(o.tag)?.label || o.name : tagName(o.name) || o.form || 'Untitled';

// ---- the columns of a database ---------------------------------------------------
const BUILT = {
  photo: [['$tags', 'Tags', 'relation', 'tagland', o => [...new Set((o.tags || []).map(t => tagId(tagKey(t))))]], ['$cats', 'Categories', 'relation', 'cat', o => World.catsOf(o).map(c => c.id)], ['$date', 'Date taken', 'date', null, o => o.date || ''], ['$added', 'Added', 'date', null, o => o.added > 1 ? new Date(o.added).toLocaleDateString('en-CA') : ''], ['$kind', 'Kind', 'text', null, o => o.video ? 'Video' : 'Picture']],
  tagland: [['$cat', 'Category', 'relation', 'cat', o => o.cat ? [o.cat] : []], ['$pics', 'Pictures', 'relation', 'photo', o => (World.tag(o.tag)?.pics || []).map(p => p.id)]],
  cat: [['$parent', 'Inside', 'relation', 'cat', o => o.parent && plainOf(o.parent) ? [o.parent] : []], ['$kids', 'Subcategories', 'relation', 'cat', o => World.kidsOf(o.id).map(c => c.id)], ['$ctags', 'Tags', 'relation', 'tagland', o => World.tags().filter(t => t.cat === o.id).map(t => t.id)], ['$pics', 'Pictures', 'relation', 'photo', o => World.picsIn(o.id).map(p => p.id)]]
};
function columnsOf(on) {
  const back = live('prop').filter(p => p.type === 'relation' && p.rel === on).map(p => ({ id: '~' + p.id, on, name: p.back || `${dbName(p.on)}, ${p.name}`, type: 'relation', rel: p.on, ro: true, from: p.id }));
  return [...(BUILT[on] || []).filter(([id]) => id !== '$kind' || World.data().pics.some(o => o.video)).map(([id, name, type, rel, read]) => ({ id, on, name, type, rel, read, ro: true, built: true })), ...propsOf(on), ...back];
}
const columnOf = (on, id) => id ? columnsOf(on).find(c => c.id === id) || null : null;
const iconOf = p => (TYPES[p.type] || TYPES.text)[1];

// ---- values ------------------------------------------------------------------------
const FNS = { count: 'Count them', show: 'Show the values', unique: 'Show each value once', sum: 'Add up', avg: 'Average', min: 'Smallest', max: 'Largest', filled: 'Count the filled in', checked: 'Count the ticked' };
let backMemo = null;
function backLinks(pid) { if (!backMemo || backMemo.rev !== S.rev) backMemo = { rev: S.rev, m: new Map() }; if (!backMemo.m.has(pid)) { const m = new Map(), p = S.objs.get(pid); for (const o of rowsOf(p.on)) for (const id of (o.props || {})[pid] || []) (m.get(id) || m.set(id, []).get(id)).push(o.id); backMemo.m.set(pid, m); } return backMemo.m.get(pid); }
const isErr = v => v && typeof v === 'object' && 'err' in v;
// the value of a property for one object: text, number, true/false, a list, or { err }
function valueOf(o, p, deep = 0) {
  if (!p || deep > 6) return deep > 6 ? { err: 'This goes round in a circle' } : null;
  if (p.read) return p.read(o); if (p.from) return backLinks(p.from).get(o.id) || [];
  const v = (o.props || {})[p.id];
  if (p.type === 'relation') return (Array.isArray(v) ? v : []).filter(plainOf);
  if (p.type === 'multi') return Array.isArray(v) ? v : v ? [v] : [];
  if (p.type === 'check') return !!v;
  if (p.type === 'rollup') {
    const via = columnOf(p.on, p.via); if (!via) return null; const list = valueOf(o, via, deep + 1), rows = Array.isArray(list) ? list.map(plainOf).filter(Boolean) : []; if (p.fn === 'count') return rows.length;
    const col = p.of === '$name' || !p.of ? null : columnOf(via.rel, p.of), vals = rows.map(q => col ? valueOf(q, col, deep + 1) : nameOf(q)).flatMap(x => Array.isArray(x) ? x.map(y => col?.type === 'relation' ? plainOf(y) && nameOf(plainOf(y)) : y) : [x]).filter(x => x != null && x !== '' && !isErr(x));
    if (p.fn === 'filled') return vals.filter(x => x !== false).length; if (p.fn === 'checked') return vals.filter(x => x === true).length;
    if (p.fn === 'show') return vals.map(x => plainText(x, col)); if (p.fn === 'unique') return [...new Set(vals.map(x => plainText(x, col)))];
    if ((p.fn === 'min' || p.fn === 'max') && vals.some(x => typeof x === 'string')) { const s = vals.map(String).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); return s[p.fn === 'min' ? 0 : s.length - 1] ?? null; }
    const n = vals.map(Number).filter(Number.isFinite); if (!n.length) return null; const sum = n.reduce((a, b) => a + b, 0);
    return { sum, avg: Math.round(sum / n.length * 100) / 100, min: Math.min(...n), max: Math.max(...n) }[p.fn] ?? null;
  }
  if (p.type === 'formula') return formulaValue(o, p, deep);
  return v ?? null;
}
const asts = new Map();
function formulaOn(o, on, expr, deep = 0) {
  if (!asts.has(expr)) { if (asts.size > 200) asts.clear(); asts.set(expr, Formula.parse(expr)); }
  const page = id => { const q = plainOf(id); return new Formula.Page(id, q ? nameOf(q) : ''); };
  const read = (q, name) => {
    const n = fold(name); if (n === 'name' || n === 'title') return nameOf(q); const col = columnsOf(onOf(q)).find(c => fold(c.name) === n); if (!col) throw new Error(`There is no property called “${name}”.`);
    const v = valueOf(q, col, deep + 1); if (isErr(v)) throw new Error(v.err); if (col.type === 'relation') return v.map(page); if (col.type === 'date' && v) { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); } return v;
  };
  return Formula.run(asts.get(expr), { prop: name => read(o, name), pageProp: (pg, name) => { const q = plainOf(pg.id); if (!q) return null; return read(q, name); }, now: Date.now, id: () => o.id });
}
function formulaValue(o, p, deep) {
  try { const v = formulaOn(o, p.on, p.expr || '', deep); if (v instanceof Date) return v.toLocaleDateString('en-CA'); if (v instanceof Formula.Page) return v.name; if (Array.isArray(v)) return v.map(Formula.text); return typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null) : v; } catch (e) { return { err: e.message }; }
}
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v), isEmpty = v => v == null || v === '' || v === false || (Array.isArray(v) && !v.length) || isErr(v);
const plainText = (v, p) => v == null || isErr(v) ? '' : Array.isArray(v) ? v.map(x => p?.type === 'relation' ? (q => q ? nameOf(q) : '')(plainOf(x)) : String(x)).join(', ') : v === true ? 'Yes' : v === false ? '' : p?.type === 'rating' ? '★'.repeat(v) : isDay(v) ? fmtDate(v) : p?.unit && v !== '' ? `${v} ${p.unit}` : String(v);
const pill = (p, v) => `<span class="opt h-${(p.oc || {})[v] || 'grey'}">${esc(v)}</span>`;
function cell(o, p) { // how a value looks in a table or on a page
  const v = valueOf(o, p); if (isErr(v)) return `<span class="ferr" title="${esc(v.err)}">${esc(v.err)}</span>`;
  if (p.type === 'check' || v === true || (v === false && p.type === 'formula')) return `<span class="tickb ${v ? 'on' : ''}">${v ? ic('check', 15) : ''}</span>`; if (isEmpty(v)) return '';
  if (p.type === 'choice') return pill(p, v); if (p.type === 'multi') return v.map(x => pill(p, x)).join('');
  if (p.type === 'relation') { const l = v.slice(0, 5).map(plainOf).filter(Boolean); return l.map(q => `<span class="rel">${mini(q)}${esc(nameOf(q))}</span>`).join('') + (v.length > 5 ? `<span class="rel">+${v.length - 5}</span>` : ''); }
  if (Array.isArray(v)) return v.slice(0, 6).map(x => `<span class="opt h-grey">${esc(x)}</span>`).join('') + (v.length > 6 ? `<span class="opt h-grey">+${v.length - 6}</span>` : '');
  if (p.type === 'link') return `<span class="lk">${esc(String(v).replace(/^https?:\/\/(www\.)?/, ''))}</span>`; return esc(plainText(v, p));
}
const mini = q => q.t === 'photo' ? thumb(q) : q.icon ? mark(q.icon, 17) : q.t === 'entry' ? `<i class="dotc" style="background:${World.first(q.db)}"></i>` : `<i class="dotc" style="background:${isHex(q.color) ? q.color : World.first(q.id)}"></i>`;

// ---- what the canvas asks: groups, scales, and changing a value by dragging ---------------
const canGroup = p => !['link'].includes(p.type), noneOf = p => `No ${p.name.toLowerCase()}`;
function groupsBy(rows, p, step = 'year') {
  const m = new Map(), put = (key, label, order, o, more) => { const g = m.get(key) || { key, label, order, pics: [], ...more }; m.set(key, g); g.pics.push(o); };
  const vals = rows.map(o => [o, valueOf(o, p)]), nums = vals.map(([, v]) => v).filter(v => typeof v === 'number'), spread = new Set(nums).size > 12 && p.type !== 'rating', lo = Math.min(...nums), hi = Math.max(...nums);
  let size = 1; if (spread) { const raw = (hi - lo) / 7, e = 10 ** Math.floor(Math.log10(raw)); size = [1, 2, 5, 10].map(k => k * e).find(k => k >= raw); }
  const free = ['text', 'number', 'choice', 'multi', 'check', 'rating', 'relation'].includes(p.type) && !p.ro;
  for (const [o, v] of vals) {
    if (p.type === 'check' || typeof v === 'boolean') { put(v ? 'yes' : 'no', v ? p.name : `Not ${p.name.toLowerCase()}`, v ? 0 : 1, o, { v: !!v, set: free, color: v ? '#8dbb7c' : '#c3ccd2' }); continue; }
    if (isEmpty(v)) { put('', noneOf(p), 1e9, o, { v: null, set: free, color: '#c3ccd2' }); continue; }
    if (isDay(v)) { const [y, mo] = v.split('-').map(Number); step === 'month' ? put(v.slice(0, 7), new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), y * 12 + mo, o) : put(String(y), String(y), y, o); continue; }
    if (typeof v === 'number') { if (spread) { const a = Math.floor(v / size) * size, n = x => Math.round(x * 1e6) / 1e6; put('n' + n(a), `${n(a)} to ${n(a + size)}`, a, o); } else put('n' + v, p.type === 'rating' ? '★'.repeat(v) : plainText(v, p), v, o, { v, set: free }); continue; }
    for (const x of Array.isArray(v) ? v : [v]) { const i = (p.options || []).indexOf(x); put(String(x), p.type === 'relation' ? nameOf(plainOf(x)) : String(x), i < 0 ? 1e6 : i, o, { v: x, set: free, ...(p.oc?.[x] ? { color: HUE_HEX[p.oc[x]] } : {}) }); }
  }
  for (const [i, x] of (p.type === 'choice' || p.type === 'multi' ? p.options || [] : []).entries()) if (!m.has(x)) m.set(x, { key: x, label: x, order: i, pics: [], v: x, set: true, ...(p.oc?.[x] ? { color: HUE_HEX[p.oc[x]] } : {}) }); // an empty choice is a place to drag to
  return [...m.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, undefined, { numeric: true }));
}
function moveValue(o, pid, from, to, on = 'photo') {
  const props = { ...(o.props || {}) }, p = columnOf(on, pid), list = p.type === 'multi' || p.type === 'relation'; let v = to.v;
  if (list) { const now = Array.isArray(props[pid]) ? props[pid] : []; v = v == null ? [] : [...new Set([...now.filter(x => x !== from?.v), v])]; if (p.type === 'relation' && p.one) v = v.slice(-1); }
  if (isEmpty(v)) delete props[pid]; else props[pid] = v; return props;
}
const canScale = p => ['number', 'rating', 'date', 'choice', 'check', 'formula', 'rollup'].includes(p.type);
// turns a property into a line from 0 to 1, with marks to print along it
function scaleOf(rows, p) {
  const day = v => { const [y, m, d] = v.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  if (p.type === 'choice' || p.type === 'check') { const l = p.type === 'check' ? [false, true] : [...new Set([...(p.options || []), ...rows.map(o => valueOf(o, p)).filter(v => !isEmpty(v))])], at = i => l.length < 2 ? .5 : (i + .5) / l.length; return { name: p.name, marks: l.map((v, i) => [at(i), v === true ? 'Yes' : v === false ? 'No' : v]), pos: o => { const i = l.indexOf(valueOf(o, p)); return i < 0 ? null : at(i); } }; }
  const num = v => typeof v === 'number' ? v : isDay(v) ? day(v) : null, vals = rows.map(o => valueOf(o, p)), nums = vals.map(num).filter(v => v != null), dates = vals.some(isDay); if (!nums.length) return { name: p.name, marks: [], pos: () => null };
  let lo = Math.min(...nums), hi = Math.max(...nums); if (p.type === 'rating') { lo = 1; hi = 5; } if (lo === hi) { lo -= 1; hi += 1; } const pos = v => .04 + .92 * (v - lo) / (hi - lo), marks = [];
  if (dates) { const a = new Date(lo * 864e5), b = new Date(hi * 864e5), years = b.getUTCFullYear() - a.getUTCFullYear(); if (years >= 2) { const s = Math.ceil(years / 8); for (let y = a.getUTCFullYear(); y <= b.getUTCFullYear(); y += s) { const u = pos(Date.UTC(y, 0, 1) / 864e5); if (u >= 0) marks.push([u, String(y)]); } } else for (let i = 0; i <= 4; i++) marks.push([pos(lo + (hi - lo) * i / 4), new Date((lo + (hi - lo) * i / 4) * 864e5).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' })]); }
  else { const raw = (hi - lo) / 6, e = 10 ** Math.floor(Math.log10(raw)), s = p.type === 'rating' ? 1 : [1, 2, 5, 10].map(k => k * e).find(k => k >= raw); for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + 1e-9; v += s) marks.push([pos(v), p.type === 'rating' ? '★'.repeat(Math.round(v)) : String(Math.round(v * 1e6) / 1e6) + (p.unit ? ' ' + p.unit : '')]); }
  return { name: p.name, marks, pos: o => { const v = num(valueOf(o, p)); return v == null ? null : pos(v); } };
}

// ---- windows for choosing ------------------------------------------------------------
// A list you tap in. Gives back { ids, made } (made = names typed that did not exist), or null.
async function pickFrom(title, items, chosen = [], { one, create, hint, none, more = '', ok = 'Save' } = {}) {
  let on = [...chosen], made = [], typed = '', closed = openFor(items, on);
  const draw = d => {
    const q = fold(typed.trim()), l = items.filter(i => !i.off && fold(i.name).includes(q)), exact = items.some(i => fold(i.name) === q);
    $('.tpl', d).innerHTML = (create && q && !exact ? `<button type="button" class="newt" data-make>${ic('plus', 17)}<span>Create ${esc(typed.trim())}</span></button>` : '') + (made.length ? `<div class="chips">${made.map(n => `<button type="button" class="tagb" aria-pressed="true" data-unmake="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '')
      + (none && !q ? `<button type="button" class="opl" data-none aria-pressed="${!on.length && !made.length}"><span>${esc(none)}</span></button>` : '')
      + (l.length ? listRows(items, on, q, closed) : q && create ? '' : `<p class="hint">${q ? 'Nothing matches.' : 'Nothing here yet.'}</p>`); $('.foldall', d)?.remove(); if (!q) $('.findrow', d).insertAdjacentHTML('beforeend', foldAllBtn(items)); hydrate(d);
  };
  const f = await ask(title, `${hint ? `<p class="hint">${hint}</p>` : ''}<div class="findrow"><input type="search" class="pfq" placeholder="${create ? 'Find or create' : 'Find'}" aria-label="${create ? 'Find or create' : 'Find'}" autocomplete="off"></div><div class="tpl list"></div>${more}`, ok, { onopen(d) {
    const q = $('.pfq', d), make = () => { const n = typed.trim(); if (!n) return; if (one) { on = []; made = [n]; } else made.push(n); typed = q.value = ''; draw(d); };
    draw(d); q.oninput = () => { typed = q.value; draw(d); };
    q.onkeydown = e => { if (e.key !== 'Enter' || !typed.trim()) return; e.preventDefault(); e.stopPropagation(); const hit = items.find(i => fold(i.name) === fold(typed.trim())); if (hit) { on = one ? [hit.id] : [...new Set([...on, hit.id])]; typed = q.value = ''; draw(d); } else if (create) make(); };
    $('.tpl', d).onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('make' in b.dataset) return make(); if (b.dataset.fold) { const id = b.dataset.fold, t = $('.tpl', d), y = t.scrollTop, no = !closed.has(id); setShut(id, no); no ? closed.add(id) : closed.delete(id); draw(d); t.scrollTop = y; return $(`[data-fold="${id}"]`, d)?.focus(); } if ('none' in b.dataset) { on = []; made = []; } else if (b.dataset.unmake) made = made.filter(n => n !== b.dataset.unmake); else { const id = b.dataset.item; if (one) { on = on.includes(id) ? [] : [id]; made = []; } else on = on.includes(id) ? on.filter(x => x !== id) : [...on, id]; } const t = $('.tpl', d), y = t.scrollTop; draw(d); t.scrollTop = y; };
    $('.findrow', d).onclick = e => { const b = e.target.closest('[data-foldall]'); if (b) { foldAll(b.dataset.foldall); closed = new Set(shut); draw(d); } };
    if (matchMedia('(pointer: coarse)').matches) q.blur();
  } });
  return f ? { form: f, ids: on, made: typed.trim() && create && !items.some(i => fold(i.name) === fold(typed.trim())) ? [...made, typed.trim()] : made } : null;
}
const saveProps = (ids, pid, v) => save(ids.map(plainOf).filter(Boolean).map(o => { const props = { ...(o.props || {}) }; if (isEmpty(v)) delete props[pid]; else props[pid] = v; return { ...o, props }; }));
const nextHue = p => HUES[1 + Object.keys(p.oc || {}).length % (HUES.length - 1)];
async function addOptions(p, names) { const oc = { ...(p.oc || {}) }, options = [...(p.options || [])]; for (const n of names) if (!options.includes(n)) { options.push(n); oc[n] = nextHue({ oc }); } await save([{ ...S.objs.get(p.id), options, oc }], { undo: false }); }
async function newEntry(db, name) { const id = newId('E', S.objs); await save([{ id, t: 'entry', db, name, props: {}, note: '', added: Date.now() }]); return id; }

// change one property on one or several objects
async function editValue(ids, p) {
  const o = plainOf(ids[0]), v = ids.length === 1 ? valueOf(o, p) : null, title = esc(p.name);
  if (p.type === 'check') return saveProps(ids, p.id, ids.length === 1 ? !v : true);
  if (p.type === 'choice' || p.type === 'multi') { const r = await pickFrom(title, (p.options || []).map(x => ({ id: x, name: x, html: pill(p, x) })), [].concat(v || []), { one: p.type === 'choice', create: true, none: p.type === 'choice' ? 'Nothing' : null }); if (!r) return; const made = r.made.flatMap(n => parseTags(n)); if (made.length) await addOptions(p, made); const l = [...r.ids, ...made]; return saveProps(ids, p.id, p.type === 'choice' ? l[l.length - 1] || '' : l); }
  if (p.type === 'relation') {
    const items = p.rel === 'cat' ? catTree().map(([c, d]) => ({ id: c.id, name: c.name, d, icon: mini(c) })) : rowsOf(p.rel).map(q => ({ id: q.id, name: nameOf(q), icon: mini(q) })), can = p.rel !== 'photo';
    const r = await pickFrom(title, items, v || [], { one: p.one, create: can, hint: `From ${esc(dbName(p.rel))}` }); if (!r) return; const made = []; for (const n of r.made) made.push(p.rel === 'cat' ? await makeCat(n, null) : p.rel === 'tagland' ? await makeTag(n, null) : await newEntry(p.rel, n)); return saveProps(ids, p.id, p.one ? [...r.ids, ...made].slice(-1) : [...r.ids, ...made]);
  }
  const field = p.type === 'rating' ? `<select name="v"><option value="">None</option>${[1, 2, 3, 4, 5].map(i => `<option value="${i}" ${v === i ? 'selected' : ''}>${'★'.repeat(i)}</option>`).join('')}</select>` : `<input type="${{ number: 'number', date: 'date', link: 'url' }[p.type] || 'text'}" ${p.type === 'number' ? 'step="any"' : ''} name="v" value="${esc(v ?? '')}" autocomplete="off">`;
  const f = await ask(title, `<label class="f">${esc(p.name)}${p.unit ? ` (${esc(p.unit)})` : ''}${field}</label>`); if (!f) return; const t = f.get('v').trim(); return saveProps(ids, p.id, t === '' ? '' : p.type === 'number' || p.type === 'rating' ? +t : t);
}

// ---- making and changing a property ----------------------------------------------------
async function propWindow(p, on, seed) {
  const isNew = !p; let q = p ? { ...p } : { on, name: '', type: 'text', ...seed }, opts = (q.options || []).map(n => ({ was: n, n, h: (q.oc || {})[n] || 'grey' }));
  const rels = () => columnsOf(on).filter(c => c.type === 'relation' && c.id !== q.id), sel = (list, now) => list.map(([v, n]) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const more = d => {
    const box = $('#pmore', d), t = q.type; let h = TYPE_HELP[t] ? `<p class="hint">${TYPE_HELP[t]}</p>` : '';
    if (t === 'choice' || t === 'multi') h += `<div class="ople">${opts.map((o, i) => `<div><button type="button" class="hue h-${o.h}" data-hue="${i}" aria-label="Change the colour of ${esc(o.n)}" title="Change the colour"></button><input data-on="${i}" value="${esc(o.n)}" aria-label="Choice ${i + 1}" autocomplete="off"><button type="button" class="ib" data-od="${i}" aria-label="Remove ${esc(o.n)}">${ic('x', 17)}</button></div>`).join('')}<button type="button" class="btn sm" data-oa>${ic('plus', 17)}Add a choice</button></div>`;
    if (t === 'number') h += `<label class="f">Unit, if it has one<input name="unit" maxlength="12" value="${esc(q.unit || '')}" placeholder="km" autocomplete="off"></label>`;
    if (t === 'relation') { q.rel ||= allDbs().find(x => x !== on) || 'photo'; h += `<label class="f">Links to<select name="rel" ${isNew ? '' : 'disabled'}>${sel(allDbs().map(x => [x, dbName(x)]), q.rel)}</select></label><label class="ck"><input type="checkbox" name="one" ${q.one ? 'checked' : ''}>Only one at a time</label><label class="f">Its name on the other side<input name="back" maxlength="40" value="${esc(q.back || '')}" placeholder="${esc(dbName(on))}" autocomplete="off"></label>`; }
    if (t === 'rollup') {
      const R = rels(); if (!R.length) h += '<p class="hint">Make a relation first.</p>'; else { if (!R.some(c => c.id === q.via)) q.via = R[0].id; const via = R.find(c => c.id === q.via), cols = [['$name', 'Name'], ...columnsOf(via.rel).filter(c => c.id !== q.id).map(c => [c.id, c.name])]; q.fn ||= 'count'; if (!cols.some(([c]) => c === q.of)) q.of = '$name';
        h += `<label class="f">Look through<select name="via">${sel(R.map(c => [c.id, c.name]), q.via)}</select></label><label class="f">What to do<select name="fn">${sel(Object.entries(FNS), q.fn)}</select></label>${q.fn === 'count' ? '' : `<label class="f">With their<select name="of">${sel(cols, q.of)}</select></label>`}`; }
    }
    if (t === 'formula') h += `<label class="f">Formula<textarea name="expr" rows="3" spellcheck="false" autocapitalize="off" placeholder='if(prop("Rating") >= 4, "Favourite", "")'>${esc(q.expr || '')}</textarea></label><div class="chips">${[['name', 'Name'], ...columnsOf(on).filter(c => c.id !== q.id).map(c => [c.id, c.name])].map(([, n]) => `<button type="button" class="tagb" data-ins="${esc(n)}">${esc(n)}</button>`).join('')}</div><p class="state" id="fprev"></p>`;
    box.innerHTML = h; if (t === 'formula') preview(d);
  };
  const preview = d => { const el = $('#fprev', d), o = rowsOf(on)[0]; if (!el) return; try { if (!q.expr) { el.textContent = 'Tap a property to use it.'; return; } Formula.parse(q.expr); el.classList.remove('bad'); el.textContent = o ? `For ${nameOf(o)}: ${Formula.text(formulaOn(o, on, q.expr)) || '(empty)'}` : 'This formula can be read.'; } catch (e) { el.textContent = e.message; el.classList.add('bad'); } };
  const used = isNew ? 0 : rowsOf(on).filter(o => (o.props || {})[p.id] != null).length;
  const change = isNew ? Object.keys(TYPES) : ['choice', 'multi'].includes(p.type) ? ['choice', 'multi', 'text'] : p.type === 'text' ? ['text', 'choice', 'multi', 'link'] : [p.type];
  const f = await ask(isNew ? 'New property' : 'Change this property', `<label class="f">Name<input type="text" name="name" required maxlength="40" autocomplete="off" value="${esc(q.name)}"></label>
    <label class="f">What goes in it<select name="type">${change.map(k => `<option value="${k}" ${k === q.type ? 'selected' : ''}>${TYPES[k][0]}</option>`).join('')}</select></label><div id="pmore"></div>
    ${isNew ? '' : `<p class="hint">${['rollup', 'formula'].includes(p.type) ? 'Worked out by the app.' : `Filled in on ${many(used, on)}.`}</p><div class="acts"><button class="btn sm warn" value="del" formnovalidate>${ic('trash-2', 17)}Delete this property</button></div>`}`, isNew ? 'Add' : 'Save', { onopen(d) {
    more(d); const t = $('[name=type]', d); t.onchange = () => { q.type = t.value; more(d); };
    $('#pmore', d).oninput = e => { const x = e.target; if (x.dataset.on) opts[+x.dataset.on].n = x.value; else if (x.name === 'expr') { q.expr = x.value; preview(d); } };
    $('#pmore', d).onchange = e => { const x = e.target; if (['via', 'fn', 'of', 'rel'].includes(x.name)) { q[x.name] = x.value; more(d); } };
    $('#pmore', d).onclick = e => { const b = e.target.closest('button'); if (!b) return; const s = b.dataset; if (s.hue) opts[+s.hue].h = HUES[(HUES.indexOf(opts[+s.hue].h) + 1) % HUES.length]; else if (s.od) opts.splice(+s.od, 1); else if ('oa' in s) opts.push({ n: '', h: HUES[1 + opts.length % (HUES.length - 1)] }); else if (s.ins != null) { const a = $('[name=expr]', d), i = a.selectionStart; a.setRangeText(`prop("${s.ins}")`, i, a.selectionEnd, 'end'); q.expr = a.value; a.focus(); return preview(d); } else return; more(d); if ('oa' in s) $$('[data-on]', d).pop().focus(); };
  } });
  if (!f) return null; if (f.choice === 'del') { await removeObjects([p.id]); toast(`${p.name} put in the trash`, { undo: true }); return null; }
  const name = f.get('name').replace(/\s+/g, ' ').trim(); if (!name) return null; const type = f.get('type'), out = { ...(p || { id: newId('F', S.objs), t: 'prop', on, added: Date.now() }), name, type }, list = [out];
  if (type === 'choice' || type === 'multi') {
    let l = opts.map(o => ({ ...o, n: o.n.trim() })).filter(o => o.n); if (p?.type === 'text' && !l.length) l = [...new Set(rowsOf(on).map(o => (o.props || {})[p.id]).filter(Boolean))].map((n, i) => ({ n, h: HUES[1 + i % 9] }));
    out.options = [...new Set(l.map(o => o.n))]; out.oc = Object.fromEntries(l.map(o => [o.n, o.h])); const now = new Map(l.filter(o => o.was).map(o => [o.was, o.n])), keep = v => now.get(v) ?? (p && (p.options || []).includes(v) ? null : v);
    if (p) for (const o of rowsOf(on)) { const v = (o.props || {})[p.id]; if (v == null) continue; const a = [].concat(v).map(keep).filter(Boolean), w = type === 'multi' ? a : a[0]; if (JSON.stringify(w) !== JSON.stringify(v)) { const props = { ...o.props }; if (isEmpty(w)) delete props[p.id]; else props[p.id] = w; list.push({ ...o, props }); } } // a renamed choice is renamed everywhere
  } else if (p && ['choice', 'multi'].includes(p.type)) for (const o of rowsOf(on)) { const v = (o.props || {})[p.id]; if (Array.isArray(v)) list.push({ ...o, props: { ...o.props, [p.id]: v.join(', ') } }); }
  if (type === 'number') out.unit = (f.get('unit') || '').trim(); if (type === 'relation') Object.assign(out, { rel: q.rel, one: !!f.get('one'), back: (f.get('back') || '').trim() }); if (type === 'rollup') Object.assign(out, { via: q.via, fn: q.fn, of: q.of }); if (type === 'formula') out.expr = f.get('expr') || '';
  await save(list); return out.id;
}

// ---- the Database tab ----------------------------------------------------------------------
let dbOn = setting.get('db', 'photo'), dbText = '', dbLimit = 150;
const confId = on => 'W-' + ({ photo: 'PHTXX', tagland: 'TAGXX', cat: 'CATXX' }[on] || on.slice(2)), confOf = on => { const o = S.objs.get(confId(on)); return o && !o.del ? o : { id: confId(on), t: 'dbview', on, hidden: ['$added', '$kids'], filters: [], sort: null, group: null, look: 'table' }; };
// the columns and lines in the order you gave them; new ones come at the end (new pictures at the start)
const placeOf = (order = []) => { const m = new Map(order.map((id, i) => [id, i])); return id => m.get(id); };
function colsOf(on) { const at = placeOf(confOf(on).order), l = columnsOf(on); return l.map((p, i) => [p, at(p.id) ?? 1e6 + i]).sort((a, b) => a[1] - b[1]).map(([p]) => p); }
function byHand(on, l) { const order = confOf(on).rows; if (!order?.length) return l; const at = placeOf(order); return l.map((o, i) => [o, at(o.id) ?? (on === 'photo' ? i - 1e6 : 1e6 + i)]).sort((a, b) => a[1] - b[1]).map(([o]) => o); }
// categories stay under the one they are in; only brothers and sisters change places
function catRows() { const out = [], add = (id, d) => { for (const c of byHand('cat', World.kidsOf(id))) { out.push([c, d]); add(c.id, d + 1); } }; add(null, 0); return out; }
const setConf = change => save([{ ...confOf(dbOn), ...change }], { undo: false });
const RULES = { is: 'is', not: 'is not', has: 'contains', more: 'is more than', less: 'is less than', full: 'is filled in', none: 'is empty' };
function passes(o, r) {
  const p = r.c === '$name' ? null : columnOf(dbOn, r.c), v = p ? valueOf(o, p) : nameOf(o); if (r.c !== '$name' && !p) return true; if (r.op === 'full') return !isEmpty(v); if (r.op === 'none') return isEmpty(v);
  const list = (Array.isArray(v) ? v.map(x => p?.type === 'relation' ? nameOf(plainOf(x)) : x) : [v]).map(x => x === true ? 'yes' : x === false ? 'no' : fold(x ?? '')), w = fold(r.v || ''), n = x => x === '' ? NaN : isDay(x) || isDay(w) ? Date.parse(x) : +x;
  return { is: () => list.includes(w), not: () => !list.includes(w), has: () => list.some(x => x.includes(w)), more: () => list.some(x => n(x) > (isDay(w) ? Date.parse(w) : +w)), less: () => list.some(x => n(x) < (isDay(w) ? Date.parse(w) : +w)) }[r.op]?.() ?? true;
}
function dbRows(on = dbOn) {
  const c = confOf(on), cols = columnsOf(on), words = fold(dbText).split(/\s+/).filter(Boolean), key = c.sort && (c.sort.c === '$name' ? null : cols.find(p => p.id === c.sort.c));
  let l = rowsOf(on).filter(o => (c.filters || []).every(r => passes(o, r))); if (words.length) l = l.filter(o => { const hay = fold([o.id, nameOf(o), o.note, ...cols.map(p => plainText(valueOf(o, p), p))].join(' ')); return words.every(w => hay.includes(w)); });
  if (c.sort && (key || c.sort.c === '$name')) { const v = new Map(l.map(o => [o, key ? valueOf(o, key) : nameOf(o)])), d = c.sort.d === 'down' ? -1 : 1, s = x => key?.type === 'choice' ? (key.options || []).indexOf(x) : Array.isArray(x) ? plainText(x, key) : x; l = [...l].sort((a, b) => { const x = v.get(a), y = v.get(b); if (isEmpty(x) || isEmpty(y)) return isEmpty(x) - isEmpty(y); const p = s(x), q = s(y); return (typeof p === 'number' && typeof q === 'number' ? p - q : String(p).localeCompare(String(q), undefined, { numeric: true })) * d; }); }
  else if (on === 'cat') { const at = placeOf(catRows().map(([k]) => k.id)); l = [...l].sort((a, b) => at(a.id) - at(b.id)); }
  else l = byHand(on, on === 'photo' ? [...l].reverse() : on === 'tagland' ? [...l].sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true })) : l);
  return l;
}
function drawDb() {
  if (dragging) { drawLater = true; return; } // not under your finger
  const el = $('#v-db'); if (!allDbs().includes(dbOn)) dbOn = 'photo'; const c = confOf(dbOn), cols = colsOf(dbOn).filter(p => !(c.hidden || []).includes(p.id)), rows = dbRows(), old = $('.lib', el), top = old && el.dataset.d === dbOn ? [old.scrollTop, $('.tw', el)?.scrollLeft || 0] : [0, 0], cur = document.activeElement?.id === 'dq' && document.activeElement.selectionStart;
  const mine = !FIXED[dbOn], shown = rows.slice(0, dbLimit), tree = dbOn === 'cat' && !c.sort && !dbText && !(c.filters || []).length && !c.group ? new Map(catRows().map(([k, d]) => [k.id, d])) : new Map(), g = c.group && columnOf(dbOn, c.group), groups = g ? groupsBy(rows, g).filter(x => x.pics.length || c.look === 'board') : null;
  const pic = face, line = o => `<tr data-row="${o.id}" ${openId === o.id ? 'aria-current="true"' : ''}><td class="nm"><i class="grip" aria-hidden="true" title="Drag to move this line">${ic('grip-vertical', 16)}</i><button type="button" data-open="${o.id}" style="--d:${tree.get(o.id) || 0}">${pic(o)}<span>${esc(nameOf(o))}</span></button></td>${cols.map(p => `<td ${p.ro || ['rollup', 'formula'].includes(p.type) ? 'class="ro"' : ''}><button type="button" data-cell="${o.id}|${p.id}" aria-label="${esc(p.name)}">${cell(o, p)}</button></td>`).join('')}<td></td></tr>`;
  const rz = id => `<i class="rz" data-rz="${id}" title="Drag to change the width. Double-click to fit"></i>`, wide = ['$name', ...cols.map(p => p.id)].map(id => widthOf(c, id));
  const head = `<colgroup>${wide.map(w => `<col style="width:${w}px">`).join('')}<col></colgroup><thead><tr><th class="nm"><button type="button" data-head="$name">${ic('type', 16)}<span>Name</span>${arrow(c, '$name')}</button>${rz('$name')}</th>${cols.map(p => `<th data-col="${p.id}"><button type="button" data-head="${p.id}" title="${esc(p.name)}">${ic(iconOf(p), 16)}<span>${esc(p.name)}</span>${arrow(c, p.id)}</button>${rz(p.id)}</th>`).join('')}<th><button type="button" data-do="dbprop" aria-label="New property" title="New property">${ic('plus', 17)}</button></th></tr></thead>`;
  const card = o => `<button type="button" class="card" data-open="${o.id}" data-row="${o.id}">${o.t === 'photo' ? thumb(o) + (o.video ? PLAY : '') : `<span class="cov" style="--k:${isHex(o.color) ? o.color : World.first(o.id)}"></span>`}<b>${esc(nameOf(o))}</b><span class="cv">${cols.filter(p => p.id !== c.group).map(p => cell(o, p)).filter(Boolean).slice(0, 3).join(' ')}</span></button>`;
  const title = x => `<h3 class="gh">${g.type === 'choice' || g.type === 'multi' ? x.v ? pill(g, x.v) : esc(x.label) : esc(x.label)}<small>${x.pics.length}</small></h3>`;
  const body = !rows.length && c.look !== 'board' ? `<div class="empty"><p>${rowsOf(dbOn).length ? 'Nothing matches.' : `No ${dbWord(dbOn).replace(/y$/, 'ie')}s yet.`}</p></div>` : c.look === 'board' && g ? `<div class="board">${groups.map((x, i) => `<section data-g="${i}">${title(x)}${x.pics.slice(0, 40).map(card).join('')}</section>`).join('')}</div>`
    : c.look === 'gallery' ? (groups ? groups.map((x, i) => title(x) + `<div class="grid" data-g="${i}">${x.pics.slice(0, dbLimit).map(card).join('')}</div>`).join('') : `<div class="grid">${shown.map(card).join('')}</div>`)
    : `<div class="tw"><table class="dbt" style="width:${wide.reduce((a, b) => a + b, 52)}px">${head}<tbody>${groups ? groups.map((x, i) => `<tr class="gr" data-g="${i}"><td colspan="${cols.length + 2}">${title(x)}</td></tr>${x.pics.slice(0, dbLimit).map(line).join('')}`).join('') : shown.map(line).join('')}</tbody></table></div>`;
  el.innerHTML = `<div class="lib"><nav class="dbs" aria-label="Databases">${allDbs().map(d => `<button type="button" data-db="${d}" aria-pressed="${d === dbOn}">${ic(FIXED[d]?.[1] || 'table-2', 17)}${esc(dbName(d))}</button>`).join('')}<button type="button" data-do="newdb">${ic('plus', 17)}New database</button></nav>
    <div class="head"><h2>${esc(dbName(dbOn))}</h2><span class="hint">${many(rows.length, dbOn)}</span>${mine ? `<button type="button" class="btn sm" data-do="dbmenu">${ic('pencil-line', 17)}Change</button>` : ''}<button type="button" class="btn sm pri" data-do="dbadd">${ic('plus', 17)}New ${dbWord(dbOn)}</button></div>
    <div class="tools"><input type="search" id="dq" placeholder="Search" aria-label="Search" value="${esc(dbText)}"><div class="seg" role="group" aria-label="Layout">${[['table', 'table-2', 'Table'], ['gallery', 'layout-grid', 'Gallery'], ['board', 'columns-3', 'Board']].map(([k, i, n]) => `<button type="button" data-dblook="${k}" aria-pressed="${c.look === k}">${ic(i, 17)}${n}</button>`).join('')}</div></div>
    <div class="tagrow"><button type="button" class="tagb" data-do="dbfilter" aria-pressed="${!!(c.filters || []).length}">Filter${(c.filters || []).length ? `<small>${c.filters.length}</small>` : ''}</button><button type="button" class="tagb" data-do="dbsort" aria-pressed="${!!c.sort}">Sort</button><button type="button" class="tagb" data-do="dbgroup" aria-pressed="${!!c.group}">Group</button><button type="button" class="tagb" data-do="dbcols">Properties</button></div>
    ${body}${!groups && rows.length > dbLimit ? '<div class="empty"><button type="button" class="btn" data-do="dbmore">Show more</button></div>' : ''}</div>`;
  shownGroups = groups; el.dataset.d = dbOn; $('.lib', el).scrollTop = top[0]; if ($('.tw', el)) $('.tw', el).scrollLeft = top[1]; hydrate(el); if (cur !== false) { const i = $('#dq'); i.focus(); i.setSelectionRange(cur, cur); }
}
const arrow = (c, id) => c.sort?.c === id ? `<i>${c.sort.d === 'down' ? '↓' : '↑'}</i>` : '';
const colChoices = (test = () => true) => [['$name', 'Name'], ...colsOf(dbOn).filter(test).map(p => [p.id, p.name])];
async function dbFilter() {
  let l = (confOf(dbOn).filters || []).map(r => ({ ...r })); if (!l.length) l = [{ c: colChoices()[1]?.[0] || '$name', op: 'is', v: '' }];
  const vals = r => { const p = columnOf(dbOn, r.c); return !p ? [] : p.type === 'relation' ? rowsOf(p.rel).slice(0, 300).map(nameOf) : p.type === 'check' ? ['yes', 'no'] : p.options || []; };
  const draw = d => { $('#frules', d).innerHTML = l.map((r, i) => `<div class="rule"><select data-r="${i}|c" aria-label="Property">${colChoices().map(([v, n]) => `<option value="${v}" ${v === r.c ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><select data-r="${i}|op" aria-label="Rule">${Object.entries(RULES).map(([v, n]) => `<option value="${v}" ${v === r.op ? 'selected' : ''}>${n}</option>`).join('')}</select>${['full', 'none'].includes(r.op) ? '' : vals(r).length ? `<select data-r="${i}|v" aria-label="Value"><option value=""></option>${vals(r).map(v => `<option ${v === r.v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : `<input type="${columnOf(dbOn, r.c)?.type === 'date' ? 'date' : 'text'}" data-r="${i}|v" value="${esc(r.v || '')}" aria-label="Value" autocomplete="off">`}<button type="button" class="ib" data-rd="${i}" aria-label="Remove this rule">${ic('x', 17)}</button></div>`).join('') + `<button type="button" class="btn sm" data-ra>${ic('plus', 17)}Add a rule</button>`; };
  const f = await ask('Show only', '<div id="frules"></div>', 'Apply', { onopen(d) { draw(d); const b = $('#frules', d); b.oninput = e => { const [i, k] = (e.target.dataset.r || '').split('|'); if (k) l[+i][k] = e.target.value; }; b.onchange = e => { if (/c$|op$/.test(e.target.dataset.r || '')) draw(d); }; b.onclick = e => { const x = e.target.closest('button'); if (!x) return; if (x.dataset.rd) l.splice(+x.dataset.rd, 1); else l.push({ c: '$name', op: 'has', v: '' }); draw(d); }; } });
  if (f) setConf({ filters: l.filter(r => ['full', 'none'].includes(r.op) || r.v) });
}
Object.assign(window.DBDO = {}, {
  newdb: async () => { const f = await ask('New database', '<label class="f">Name<input type="text" name="name" required maxlength="60" placeholder="Artists" autocomplete="off"></label><p class="hint">Then add its properties, and link your pictures to it with a relation.</p>', 'Create'), name = f?.get('name').trim(); if (!name) return; const id = newId('D', S.objs); await save([{ id, t: 'db', name, added: Date.now() }]); openDbs(id); },
  dbmenu: async () => { const o = S.objs.get(dbOn), n = rowsOf(dbOn).length, f = await ask('Change this database', `<label class="f">Name<input type="text" name="name" required maxlength="60" autocomplete="off" value="${esc(o.name)}"></label><div class="acts"><button class="btn sm warn" value="del" formnovalidate>${ic('trash-2', 17)}Delete it${n ? `, with its ${many(n, dbOn)}` : ''}</button></div>`); if (!f) return; if (f.choice !== 'del') return patch(o.id, { name: f.get('name').trim() || o.name }); const ids = [o.id, ...rowsOf(dbOn).map(e => e.id), ...propsOf(dbOn).map(p => p.id)]; dbOn = 'photo'; await removeObjects(ids, o.id); toast(`${o.name} put in the trash`, { undo: true }); },
  dbadd: async () => { if (dbOn === 'photo') return addPictures(); if (dbOn === 'cat') return newCat(null); if (dbOn === 'tagland') return newTag(null); const f = await ask('New entry', '<label class="f">Name<input type="text" name="name" required maxlength="200" autocomplete="off"></label>', 'Create'), n = f?.get('name').trim(); if (n) openPage(await newEntry(dbOn, n)); },
  dbprop: async () => { await propWindow(null, dbOn); }, dbmore: () => { dbLimit += 300; drawDb(); }, dbfilter: dbFilter,
  dbsort: async () => { const c = confOf(dbOn), r = await ask('Sort', `<label class="f">By<select name="c"><option value="">Nothing</option>${colChoices().map(([v, n]) => `<option value="${v}" ${c.sort?.c === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label><label class="f">Order<select name="d"><option value="up">Smallest or A first</option><option value="down" ${c.sort?.d === 'down' ? 'selected' : ''}>Largest or Z first</option></select></label>`, 'Sort'); if (r) setConf({ sort: r.get('c') ? { c: r.get('c'), d: r.get('d') } : null }); },
  dbgroup: async () => { const c = confOf(dbOn), r = await pickFrom('Group by', columnsOf(dbOn).filter(canGroup).map(p => ({ id: p.id, name: p.name, icon: ic(iconOf(p), 18) })), c.group ? [c.group] : [], { one: true, none: 'No groups', ok: 'Group' }); if (r) setConf({ group: r.ids[0] || null, ...(r.ids.length || c.look !== 'board' ? {} : { look: 'table' }) }); },
  dbcols: async () => { const c = confOf(dbOn), r = await pickFrom('Properties to show', colsOf(dbOn).map(p => ({ id: p.id, name: p.name, icon: ic(iconOf(p), 18) })), columnsOf(dbOn).filter(p => !(c.hidden || []).includes(p.id)).map(p => p.id), { hint: 'Tap one to show or hide it. To change a property, tap its name at the top of the table. To move it, drag that name.' }); if (r) setConf({ hidden: columnsOf(dbOn).filter(p => !r.ids.includes(p.id)).map(p => p.id) }); }
});
function openDbs(on) { dbOn = on; dbText = ''; dbLimit = 150; setting.set('db', on); view === 'db' && !openId ? drawDb() : go('db'); }
async function headMenu(id) {
  const p = columnOf(dbOn, id), own = p && !p.ro, f = await ask(esc(p ? p.name : 'Name'), `<div class="start">${own ? `<button value="edit">${ic('pencil-line')}<span><b>Change this property</b><small>${TYPES[p.type][0]}</small></span></button>` : p?.from ? `<button value="orig">${ic('pencil-line')}<span><b>Change this relation</b><small>It belongs to ${esc(dbName(p.rel))}.</small></span></button>` : ''}<button value="up">${ic('arrow-up')}<span><b>Smallest or A first</b></span></button><button value="down">${ic('arrow-down')}<span><b>Largest or Z first</b></span></button>${p && canGroup(p) ? `<button value="group">${ic('columns-3')}<span><b>Group by it</b></span></button>` : ''}${p ? `<button value="left">${ic('arrow-left')}<span><b>Move to the left</b></span></button><button value="right">${ic('arrow-right')}<span><b>Move to the right</b></span></button><button value="hide">${ic('eye-off')}<span><b>Hide this column</b></span></button>` : ''}</div><div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true }), c = confOf(dbOn);
  if (!f) return; if (f.choice === 'edit') return propWindow(p, dbOn); if (f.choice === 'orig') { const q = S.objs.get(p.from); return propWindow(q, q.on); } if (f.choice === 'group') return setConf({ group: id }); if (f.choice === 'left' || f.choice === 'right') { const l = shownCols(), i = l.indexOf(id); return f.choice === 'left' ? i > 0 && moveCol(id, l[i - 1]) : i < l.length - 1 && moveCol(id, l[i + 2] || null); }
  if (f.choice === 'hide') return setConf({ hidden: [...(c.hidden || []), id] }); setConf({ sort: { c: id, d: f.choice } });
}
async function tapCell(key) {
  const i = key.indexOf('|'), o = plainOf(key.slice(0, i)), p = columnOf(dbOn, key.slice(i + 1)); if (!o || !p) return;
  if (p.id === '$tags') return pickTags(o); if (p.id === '$cats') return pickCats([o]); if (p.id === '$cat') return pickTagCat([o.id]); if (p.id === '$parent') return pickParent(o);
  if (p.id === '$date') { const f = await ask('Date taken', `<label class="f">Date<input type="date" name="v" value="${esc(o.date || '')}"></label>`); return f && patch(o.id, { date: f.get('v') || null }); }
  if (p.ro || ['rollup', 'formula'].includes(p.type)) return openPage(o.id); return editValue([o.id], p);
}
// ---- widths, and moving columns and lines ---------------------------------------------
// The mouse drags right away. A finger holds for a moment first, so swiping still
// scrolls; on the dots in front of a line, and on the edge of a column, it need not wait.
let dragging = null, drawLater = false, shownGroups = null, noClick = 0;
const WIDTHS = { check: 120, rating: 130, number: 130, date: 150, multi: 210, relation: 220 }, NARROW = 56;
const widthOf = (c, id) => { const w = c.widths?.[id] ?? (id === '$name' ? 260 : WIDTHS[columnOf(c.on, id)?.type] || 180); return id === '$name' && innerWidth <= 820 ? Math.min(w, Math.round(innerWidth * .5)) : w; };
const shownCols = () => $$('#v-db th[data-col]').map(t => t.dataset.col);
function moveCol(id, before) { const l = colsOf(dbOn).map(p => p.id).filter(x => x !== id), i = before ? l.indexOf(before) : l.indexOf(shownCols().filter(x => x !== id).pop()) + 1; l.splice(i < 0 ? l.length : i, 0, id); return save([{ ...confOf(dbOn), order: l }]); }
function fitCol(id) { // as wide as what is in it
  const i = id === '$name' ? 0 : shownCols().indexOf(id) + 1, col = $$('#v-db .dbt col')[i], was = col.style.width; col.style.width = NARROW + 'px'; const table = $('#v-db .dbt'), tw = table.style.width; table.style.minWidth = '0'; table.style.width = '0';
  const need = Math.max(...$$(`#v-db .dbt tr:not(.gr) > :nth-child(${i + 1}) > button`).map(b => { const l = b.lastElementChild; return l ? l.getBoundingClientRect().left - b.getBoundingClientRect().left + l.scrollWidth : b.scrollWidth; })) + 16;
  col.style.width = was; table.style.width = tw; table.style.minWidth = ''; setWidth(id, clamp(Math.ceil(need), NARROW, 700));
}
const setWidth = (id, w) => save([{ ...confOf(dbOn), widths: { ...(confOf(dbOn).widths || {}), [id]: Math.round(w) } }]);
// put one line before or after another; `to` is the group it lands in, if there are groups
async function moveRow(id, near, after, from, to) {
  const c = confOf(dbOn), o = plainOf(id), g = c.group && columnOf(dbOn, c.group), out = [];
  if (g && to && from && to !== from) { if (!to.set) return toast('These groups are worked out by the app. Change the value itself'); out.push({ ...o, props: moveValue(o, g.id, from, to, dbOn) }); }
  if (near && near !== id) {
if (c.sort) { if (out.length) return save(out); if (!await choose('This table is sorted', [['hand', 'grip-vertical', 'Stop sorting', 'Keep the order you see now, and move lines by hand.']], 'Lines cannot be moved while a sort puts them in order.')) return drawDb(); }
    let all;
    if (dbOn === 'cat' && plainOf(near).parent !== o.parent && (plainOf(near).parent || o.parent)) { toast('Drag it between categories of the same level. To put it in another one, tap “Inside”'); return drawDb(); }
    const text = dbText; dbText = ''; const seen = dbRows().map(r => r.id); dbText = text; // the lines in the order they have now, then those a filter hides
    all = [...seen, ...byHand(dbOn, rowsOf(dbOn)).map(r => r.id).filter(x => !seen.includes(x))]; if ((c.filters || []).length && !c.sort) { const whole = new Set(seen), old = byHand(dbOn, dbOn === 'photo' ? [...rowsOf(dbOn)].reverse() : rowsOf(dbOn)).map(r => r.id); let i = 0; all = old.map(x => whole.has(x) ? seen[i++] : x); }
    all = all.filter(x => x !== id); all.splice(all.indexOf(near) + (after ? 1 : 0), 0, id); out.push({ ...c, sort: null, rows: all });
  }
  if (out.length) await save(out); else drawDb();
}
function startDrag(e, make) { // follows the finger until it lets go
  const id = e.pointerId, move = ev => { if (ev.pointerId === id) { ev.preventDefault(); dragging.x = ev.clientX; dragging.y = ev.clientY; dragging.move(); } }, stop = ev => { if (ev.pointerId !== id) return; const d = dragging; for (const [n, f] of L) removeEventListener(n, f, true); cancelAnimationFrame(d.raf); document.body.classList.remove('dragdb', 'sizing'); d.ghost?.remove(); d.line?.remove(); d.el?.classList.remove('lifted'); dragging = null; noClick = performance.now() + 350; const later = drawLater; drawLater = false; ev.type === 'pointerup' ? d.done() : d.cancel?.(); if (later) drawDb(); };
  const L = [['pointermove', move], ['pointerup', stop], ['pointercancel', stop]]; dragging = { x: e.clientX, y: e.clientY, ...make }; for (const [n, f] of L) addEventListener(n, f, { capture: true, passive: false });
}
function wireDrag(root) {
  let wait = null, press = null; const forget = () => { clearTimeout(wait); wait = press = null; };
  const ghost = (text, e) => { const g = document.createElement('div'); g.className = 'dghost'; g.textContent = text; document.body.append(g); return g; }, line = () => { const l = document.createElement('div'); l.className = 'dline'; l.hidden = true; document.body.append(l); return l; };
  const follow = d => { d.ghost.style.transform = `translate(${d.x + 12}px,${d.y + 10}px)`; }, put = (l, x, y, w, h) => { l.hidden = false; Object.assign(l.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); };
  const drift = (box, axis, d) => { if (!box) return; const r = box.getBoundingClientRect(), p = axis === 'x' ? d.x : d.y, a = axis === 'x' ? r.left : r.top, b = axis === 'x' ? r.right : r.bottom, v = p < a + 44 ? p - a - 44 : p > b - 44 ? p - b + 44 : 0; if (v) box[axis === 'x' ? 'scrollLeft' : 'scrollTop'] += clamp(v / 3, -16, 16); };
  const keepGoing = () => { const run = () => { if (!dragging) return; dragging.scroll(); dragging.aim(); dragging.raf = requestAnimationFrame(run); }; dragging.raf = requestAnimationFrame(run); };

  function lift(e, el) {
    forget(); if (e.pointerType !== 'mouse') navigator.vibrate?.(12); document.body.classList.add('dragdb'); getSelection()?.removeAllRanges();
    if (el.matches('th')) {
      const id = el.dataset.col, at = { before: undefined };
      startDrag(e, { el, ghost: ghost(el.innerText.trim(), e), line: line(), move() { follow(this); this.aim(); }, scroll() { drift($('.tw', root), 'x', this); },
        aim() { const tw = $('.tw', root).getBoundingClientRect(), l = $$('th[data-col]', root), t = l.find(h => { const r = h.getBoundingClientRect(); return this.x < r.left + r.width / 2; }), r = (t || l.at(-1)).getBoundingClientRect(), x = t ? r.left : r.right; at.before = t ? t.dataset.col : null; put(this.line, clamp(x, $('th.nm', root).getBoundingClientRect().right, tw.right) - 1.5, tw.top, 3, tw.height); },
        done() { const l = shownCols(), i = l.indexOf(id); if (at.before === undefined || at.before === id || at.before === (l[i + 1] ?? null)) return; moveCol(id, at.before); } });
    } else {
      const id = el.dataset.row, table = el.matches('tr'), board = !!el.closest('.board'), flat = table || board, groupAt = n => shownGroups ? shownGroups[+(table ? (() => { let t = n; while (t && !t.matches('.gr')) t = t.previousElementSibling; return t; })() : n.closest('[data-g]'))?.dataset.g] : null, from = groupAt(el); let near = null, after = false, to = from;
      startDrag(e, { el, ghost: ghost(nameOf(plainOf(id)), e), line: line(), move() { follow(this); this.aim(); }, scroll() { drift($('.lib', root), 'y', this); if (board) drift($('.board', root), 'x', this); },
        aim() {
          const sec = board && [...$$('.board section', root)].find(s => { const r = s.getBoundingClientRect(); return this.x >= r.left - 7 && this.x <= r.right + 7; }), l = $$(table ? 'tr[data-row],tr.gr' : board ? '.card' : '.card', sec || root), gap = n => { const r = n.getBoundingClientRect(); return flat ? Math.abs(this.y - (r.top + r.bottom) / 2) : Math.hypot(this.x - (r.left + r.right) / 2, this.y - (r.top + r.bottom) / 2); };
          if (board && !sec) return; if (!l.length) { near = null; to = shownGroups[+sec.dataset.g]; const r = sec.getBoundingClientRect(); return put(this.line, r.left + 8, r.bottom - 4, r.width - 16, 3); }
          const n = l.reduce((a, b) => gap(b) < gap(a) ? b : a), r = n.getBoundingClientRect(), tw = table && $('.tw', root).getBoundingClientRect();
          if (n.matches('.gr')) { near = null; to = shownGroups[+n.dataset.g]; return put(this.line, tw.left, r.bottom - 1.5, tw.width, 3); }
          near = n.dataset.row; after = flat ? this.y > (r.top + r.bottom) / 2 : this.x > (r.left + r.right) / 2; to = groupAt(n);
          table ? put(this.line, tw.left, (after ? r.bottom : r.top) - 1.5, tw.width, 3) : board ? put(this.line, r.left, (after ? r.bottom + 5 : r.top - 5) - 1.5, r.width, 3) : put(this.line, (after ? r.right + 6 : r.left - 6) - 1.5, r.top, 3, r.height);
        },
        done() { moveRow(id, near, after, from, to); } });
    }
    dragging.el.classList.add('lifted'); dragging.move(); keepGoing();
  }
  function size(e, h) {
    const id = h.dataset.rz, i = id === '$name' ? 0 : shownCols().indexOf(id) + 1, col = $$('.dbt col', root)[i], table = $('.dbt', root), w0 = parseFloat(col.style.width), t0 = parseFloat(table.style.width), x0 = e.clientX; let w = w0; document.body.classList.add('sizing');
    startDrag(e, { el: h, move() { w = clamp(w0 + this.x - x0, NARROW, 900); col.style.width = w + 'px'; table.style.width = t0 + w - w0 + 'px'; }, done() { if (Math.abs(w - w0) > 1) setWidth(id, w); else noClick = 0; }, cancel: drawDb });
  }
  root.addEventListener('pointerdown', e => {
    if (e.button || dragging) return; const h = e.target.closest('.rz'); if (h) { e.preventDefault(); return size(e, h); }
    const grip = e.target.closest('.grip'), el = grip ? grip.closest('[data-row]') : e.target.closest('th[data-col]') || e.target.closest('.card[data-row]') || (e.target.closest('td.nm') && e.target.closest('tr[data-row]')); if (!el) return;
    if (grip && e.pointerType !== 'mouse') { e.preventDefault(); return lift(e, el); }
    press = { e, el }; if (e.pointerType !== 'mouse') wait = setTimeout(() => press && lift(press.e, press.el), 320);
  });
  addEventListener('pointermove', e => { if (!press || e.pointerId !== press.e.pointerId) return; const far = Math.hypot(e.clientX - press.e.clientX, e.clientY - press.e.clientY); if (e.pointerType === 'mouse') { if (far > 5) lift(e, press.el); } else if (far > 9) forget(); });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, forget);
  root.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false }); // holding a line must not scroll the page
  root.addEventListener('contextmenu', e => { if (dragging || press) e.preventDefault(); }); root.addEventListener('dragstart', e => e.preventDefault());
  root.addEventListener('click', e => { if (performance.now() < noClick) { e.stopPropagation(); e.preventDefault(); noClick = 0; } }, true);
  root.addEventListener('dblclick', e => { const h = e.target.closest('.rz'); if (h) fitCol(h.dataset.rz); });
}
function wireDb() {
  wireDrag($('#v-db'));
  $('#v-db').addEventListener('input', e => { if (e.target.id === 'dq') { dbText = e.target.value; dbLimit = 150; drawDb(); } });
  $('#v-db').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.db) return openDbs(d.db); if (d.open) return openPage(d.open); if (d.cell) return void tapCell(d.cell); if (d.head) return void headMenu(d.head); if (d.dblook) return d.dblook === 'board' && !confOf(dbOn).group ? void DBDO.dbgroup().then(() => confOf(dbOn).group && setConf({ look: 'board' })) : void setConf({ look: d.dblook }); });
}
