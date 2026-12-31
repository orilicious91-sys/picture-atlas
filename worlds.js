// ---------------------------------------------------------------
// worlds.js : categories, and the canvas ("world") behind each one.
//
// A category is a folder for one idea: Season, and inside it Summer.
//     { id:'C-…', t:'cat', name, parent, color, cover, … }
// From outside it is a portal, a shape you can tap. Inside, it is a canvas
// of its own. The category also remembers how that canvas looks:
//     bg   : its background, { color, pic, po }
// A category with subcategories shows what is at that level: those, as portals,
// the tags that are directly in it, and the pictures put directly in it. The
// pictures of everything inside are one step further, on the same canvas seen as "All pictures" (World.all).
// A category without subcategories shows its tags right away.
//     links : shortcuts, the IDs of categories and tags elsewhere that have a portal here too
//     only  : which of those shortcuts are filtered: they show only the pictures that also
//             belong to this category. Seen through one, the other category is the same
//             category, with fewer pictures and an arrangement of its own, kept in
//     lens : { 'C-FROM0': { at, mode, … } }, so moving things there leaves the real canvas alone
//     called: { ID: name } the name a shortcut shows here, when it is not the real one
//     mode : how the pictures are arranged. 'tags', 'free' (each alone),
//            'by:F-…' (grouped by a property) or 'axes' (spread over two)
//     at   : where YOU put things on this canvas, { 'T-SEA00': {x,y,k,r}, 'P-7K3QX': {x,y,w,…} }
// Three canvases always exist: the first screen (ROOT), what has no category
// yet (NONE) and all pictures together (EVERY).
//
// A tag belongs to one category, or none:  { id:'T-…', t:'tagland', tag, name, cat, color, … }
// Nothing is copied. A picture stays one object with one ID. On a canvas it
// "appears", under a name made on the fly: P-7K3QX@T-SEA00 is the picture on the
// shape of the tag Sea, and P-7K3QX@C-SUMMR is the picture standing alone.
// ---------------------------------------------------------------
const ROOT = 'C-ROOT0', NONE = 'C-NONE0', EVERY = 'C-ALL00', SYSTEM = new Set([ROOT, NONE, EVERY]);
const tagKey = t => fold(t);
function hashId(key, prefix) { // the same text gives the same ID on every device
  let a = 2166136261, b = 5381;
  for (const ch of key) { a = Math.imul(a ^ ch.codePointAt(0), 16777619) >>> 0; b = (Math.imul(b, 33) ^ ch.codePointAt(0)) >>> 0; }
  a ^= a >>> 15; b ^= b >>> 13; const v = [a >>> 0, a >>> 8, b >>> 0, b >>> 7, b >>> 17];
  return prefix + v.map(n => ALPHA[(n >>> 0) % 32]).join('');
}
const tagId = key => hashId(key, 'T-');
const starts = (id, p) => typeof id === 'string' && id.startsWith(p);
const isTag = id => starts(id, 'T-'), isCat = id => starts(id, 'C-'), isVal = id => starts(id, 'V-'), isSeen = id => typeof id === 'string' && id.includes('@');
const homeOf = id => id.split('@')[0];

const World = (() => {
  const UNIT = 34, GAP = 1.14, ALONE = 60; // size of a picture on a shape, the room it gets, and its size standing alone
  const FIRST = ['#f4a261', '#2a9d8f', '#e76f51', '#8ab17d', '#e9c46a', '#5b8fb9', '#c77dba', '#7d83c9', '#d98c5f', '#4fb0ae', '#b5c267', '#e08e9b'];
  const hash = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), first = id => FIRST[hash(id) % FIRST.length];
  const wide = o => Math.sqrt(o.w * o.h), rnd = n => Math.round(n * 1e3) / 1e3, tidyTurn = r => Math.atan2(Math.sin(r), Math.cos(r));
  let here = setting.get('world', ROOT), whole = false, lens = null, known = null, memo = null;

  // ---- what exists, whichever canvas you are on ------------------------------
  function data() {
    if (known && known.rev === S.rev) return known;
    const cats = new Map(), kids = new Map(), tags = new Map(), pics = [];
    for (const o of S.objs.values()) if (!o.del) { if (o.t === 'cat' && !SYSTEM.has(o.id)) cats.set(o.id, o); else if (o.t === 'photo') pics.push(o); }
    const safe = c => { const seen = new Set([c.id]); let p = c.parent && cats.get(c.parent); while (p) { if (seen.has(p.id)) return null; seen.add(p.id); p = p.parent && cats.get(p.parent); } return c.parent && cats.has(c.parent) ? c.parent : null; };
    for (const c of cats.values()) { const p = safe(c); (kids.get(p) || kids.set(p, []).get(p)).push(c); }
    for (const l of kids.values()) l.sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true }));
    pics.sort((a, b) => (a.added || 0) - (b.added || 0) || (a.id < b.id ? -1 : 1));
    const tag = key => { if (!tags.has(key)) { const id = tagId(key), raw = S.objs.get(id), st = raw && !raw.del ? raw : null; tags.set(key, { id, tag: key, st, pics: [], say: new Map() }); } return tags.get(key); };
    for (const p of pics) for (const k of new Set((p.tags || []).map(tagKey))) { if (!k) continue; const t = tag(k), s = p.tags.find(x => tagKey(x) === k); t.pics.push(p); t.say.set(s, (t.say.get(s) || 0) + 1); }
    for (const o of S.objs.values()) if (o.t === 'tagland' && !o.del && o.made) tag(o.tag);
    const names = new Map();
    for (const t of tags.values()) {
      const say = [...t.say].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0]; t.word = t.st?.name && t.st.word ? t.st.word : say || t.st?.name || t.tag; // word: how it is written inside a picture
      t.name = t.st?.name || tagName(t.word); t.cat = t.st?.cat && cats.has(t.st.cat) ? t.st.cat : null; t.icon = t.st?.icon || ''; t.color = isHex(t.st?.color) ? t.st.color : first(t.id); const n = fold(t.name); names.set(n, (names.get(n) || 0) + 1);
    }
    for (const t of tags.values()) t.label = names.get(fold(t.name)) > 1 ? `${t.name} (${t.cat ? cats.get(t.cat).name : 'no category'})` : t.name; // only when two tags share a name
    return known = { rev: S.rev, cats, kids, tags, pics, subs: new Map(), inside: new Map() };
  }
  const kidsOf = id => data().kids.get(id === ROOT || !id ? null : id) || [];
  function sub(id) { // a category and everything under it
    const d = data(); if (!d.subs.has(id)) { const s = new Set([id]), todo = [id]; while (todo.length) for (const k of kidsOf(todo.pop())) if (!s.has(k.id)) { s.add(k.id); todo.push(k.id); } d.subs.set(id, s); } return d.subs.get(id);
  }
  function path(id) { const out = [], c = data().cats; let p = c.get(id); while (p && !out.includes(p)) { out.unshift(p); p = p.parent && c.get(p.parent); } return out; }
  const tagsIn = id => [...data().tags.values()].filter(id === EVERY || id === ROOT ? () => true : id === NONE ? t => !t.cat : t => t.cat && sub(id).has(t.cat));
  // the pictures of a category: tagged with one of its tags, or put in it directly. Its subcategories count too.
  function picsIn(id) {
    const d = data(); if (d.inside.has(id)) return d.inside.get(id); let l;
    if (id === EVERY || id === ROOT) l = d.pics;
    else { const cat = new Map([...d.tags].map(([k, t]) => [k, t.cat])), of = o => [...(o.cats || []).filter(c => d.cats.has(c)), ...(o.tags || []).map(t => cat.get(tagKey(t))).filter(Boolean)]; l = id === NONE ? d.pics.filter(o => !of(o).length) : d.pics.filter(o => of(o).some(c => sub(id).has(c))); }
    d.inside.set(id, l); return l;
  }
  // shortcuts to categories and tags elsewhere; one that is directly in this category is on its canvas already
  const tagById = id => { for (const t of data().tags.values()) if (t.id === id) return t; return null; };
  const linksOf = id => (record(id).links || []).filter(x => { if (isTag(x)) { const t = tagById(x); return t && t.cat !== id; } const c = data().cats.get(x); return c && x !== id && c.parent !== (id === ROOT ? null : id); });
  const onlyOf = id => { const l = new Set(linksOf(id)); return id === ROOT ? [] : (record(id).only || []).filter(x => l.has(x)); }; // the filtered ones
  const aliasOf = (id, x) => record(id).called?.[x] || ''; // the name you gave a shortcut in this category; the thing it leads to keeps its own
  const shared = (l, id) => { const s = data(), k = 'set' + id; if (!s.inside.has(k)) s.inside.set(k, new Set(picsIn(id).map(p => p.id))); const has = s.inside.get(k); return l.filter(p => has.has(p.id)); }; // the pictures of a list that also belong to this category
  const seenIn = id => lens ? shared(picsIn(id), lens) : picsIn(id); // what a category holds, the way you look at it now
  function tagDoor(t, pics) { // the shortcut to a tag: its own outline, at the size of a portal
    const o = { props: {}, note: '', ...(t.st || {}), ...(t.st?.fit === false && t.st.pts ? {} : { ...fitted(t.id, pics.length), cor: false, form: null }) }, k = 176 / Math.max(o.w, o.h); delete o.cat;
    return Object.assign(o, { id: t.id, t: 'place', name: t.name, word: t.word, icon: t.icon, color: t.color, w: o.w * k, h: o.h * k, portal: true, link: true, toTag: true, tags: [], parent: null, free: true, nx: null, ny: null, nn: false, nameAt: [0, .16], cover: pics[pics.length - 1]?.id || null, count: pics.length });
  }
  // the pictures that are in a category itself: put there directly, and in none of the categories inside it
  function direct(id) { const lower = new Set(kidsOf(id).flatMap(k => picsIn(k.id).map(p => p.id))); return data().pics.filter(p => (p.cats || []).includes(id) && !lower.has(p.id)); }
  const catsOf = o => { const d = data(), out = new Set((o.cats || []).filter(c => d.cats.has(c))); for (const t of o.tags || []) { const c = d.tags.get(tagKey(t))?.cat; if (c) out.add(c); } return [...out].map(c => d.cats.get(c)); };
  const looseTags = () => tagsIn(NONE).length, nameOfWorld = id => ({ [ROOT]: 'Home', [NONE]: 'Not in a category', [EVERY]: 'All pictures' })[id] || data().cats.get(id)?.name || 'Untitled';
  // the record behind a canvas; the three special ones exist only once you change something on them
  const record = (id = here) => { const o = S.objs.get(id); return o && !o.del ? o : { id, t: 'cat', sys: SYSTEM.has(id), name: nameOfWorld(id), added: 1 }; };
  // a tag as an object with a page, even if nothing about it was ever saved
  function tagObj(id) {
    for (const t of data().tags.values()) if (t.id === id) return { tags: [], props: {}, note: '', fit: true, made: false, added: 1, ...(t.st || {}), id, t: 'tagland', tag: t.tag, name: t.name, word: t.word, cat: t.cat, color: t.color };
    const o = S.objs.get(id); return o && !o.del ? o : null;
  }

  // ---- shapes ------------------------------------------------------------------
  const outlines = new Map(), sized = new Map(), slotMemo = new WeakMap();
  function blob(id) { // a soft outline that belongs to this tag
    if (!outlines.has(id)) {
      const h = hash(id); let s;
      for (let k = 0; k < 12; k++) { // until there is room for its name at the top
        const a = h % 628 / 100 + k * .55, b = (h >>> 9) % 628 / 100, ring = [];
        for (let i = 0; i < 26; i++) { const t = i / 26 * Math.PI * 2, r = 1 + .1 * Math.sin(2 * t + a) + .06 * Math.sin(3 * t + b); ring.push([1.12 * r * Math.cos(t), r * Math.sin(t)]); }
        s = shapeFrom(ring, 0, 0, true); if (hasSign(s)) break;
      }
      outlines.set(id, { pts: s.pts, w: s.w, h: s.h });
    }
    return outlines.get(id);
  }
  let door = null; const doorway = () => door ||= (({ pts }) => ({ pts, w: 150, h: 188, cor: true, form: 'Arch' }))(shapeFrom(shapeRing('arch', 150, 188), 0)); // how a new portal looks
  const SIGN = [0, -.33], hasSign = o => [[-.24, -.36], [.24, -.36], [-.24, -.22], [.24, -.22]].every(([x, y]) => inPolygon(outline(o), x, y)); // room for the name near the top
  // free spots inside an outline, from the middle outwards. Always the same order,
  // so a new picture takes the next spot and the others stay where they are.
  function slots(o, unit) {
    const key = [o.w, o.h, unit].map(v => v.toFixed(3)).join(), kept = slotMemo.get(o.pts) || new Map(); if (kept.has(key)) return kept.get(key);
    const poly = outline(o), sign = hasSign(o), c = unit * GAP, nx = Math.min(80, Math.ceil(o.w / c / 2)), ny = Math.min(80, Math.ceil(o.h / c / 2)), list = [], e = unit * .53;
    for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) {
      const x = i * c, y = j * c;
      if (sign && y - e < -.17 * o.h && Math.abs(x) - e < .46 * o.w) continue;
      if ([[-e, -e], [e, -e], [e, e], [-e, e]].every(([a, b]) => inPolygon(poly, (x + a) / o.w, (y + b) / o.h))) list.push([x, y, i * i + j * j, Math.atan2(j, i)]);
    }
    list.sort((p, q) => p[2] - q[2] || p[3] - q[3]); if (kept.size > 11) kept.clear(); kept.set(key, list); slotMemo.set(o.pts, kept); return list;
  }
  function fitted(id, n) { // just big enough for its pictures
    const key = id + n; if (sized.has(key)) return sized.get(key);
    const b = blob(id), m = Math.sqrt(b.w * b.h); let s = Math.max(120, UNIT * GAP * Math.sqrt(n) * 1.35 + 34), o;
    for (let i = 0; i < 40; i++, s *= 1.06) { o = { pts: b.pts, w: b.w / m * s, h: b.h / m * s }; if (slots(o, UNIT).length >= n) break; }
    sized.set(key, o); return o;
  }
  // where a picture sits, seen from its shape: this survives moving, turning and resizing the shape.
  // b is how big the shape was, so a shape that grows for new pictures leaves the others as they are.
  const relative = (v, land, b) => { const [x, y] = toLocal(land, v.x, v.y), f = n => Math.round(n * 1e5) / 1e5; return { u: f(x / land.w), v: f(y / land.h), s: f(v.w / wide(land)), q: f(v.w / v.h), r: f((v.r || 0) - (land.r || 0)), b: rnd(b) }; };

  // Gives every picture of a shape its place: { p, x, y, w, h, r }, seen from the middle
  // of the shape. Those you placed stay. The others take free spots, never on top of
  // another one, and when there is no spot left the shape grows until there is.
  const laid = new Map();
  function layOut(o, pics) {
    const b0 = wide(o), u = o.unit, spots = pics.map(p => p.spots?.[o.sid || o.id] || null), key = [b0.toFixed(3), u.toFixed(3), ...pics.map((p, i) => p.id + (spots[i] ? JSON.stringify(spots[i]) : p.ar))].join(), kept = laid.get(o.sid || o.id); if (kept && kept.key === key && kept.pts === o.pts) { kept.out.forEach((v, i) => v.p = pics[i]); return kept; } // same places, but the pictures as they are now
    const poly = outline(o), here = spots.map((sp, i) => { if (!sp || !inPolygon(poly, sp.u, sp.v)) return null; const f = (sp.b || b0) / b0, w = sp.s * b0 * f; return { x: sp.u * o.w * f, y: sp.v * o.h * f, w, h: w / (sp.q || pics[i].ar || 1), r: sp.r || 0 }; });
    const put = here.filter(Boolean), need = pics.length - put.length, inside = g => put.every(v => inPolygon(poly, v.x / (o.w * g), v.y / (o.h * g))); let g = 1, list = [], free = [];
    for (let i = 0; ; i++, g *= 1.05) { const big = { pts: o.pts, w: o.w * g, h: o.h * g }; list = need ? slots(big, u) : []; free = list.filter(([x, y]) => !put.some(v => touches(v, x, y, u, u))); if ((free.length >= need && inside(g)) || i > 70) break; }
    const ok = new Set(free), used = new Set(), out = pics.map((p, i) => here[i] && { p, ...here[i], own: true }), at = q => { const ar = p0.ar || 1, w = ar >= 1 ? u : u * ar; return { p: p0, x: q[0], y: q[1], w, h: w / ar, r: 0 }; }; let p0;
    pics.forEach((p, i) => { if (!out[i] && ok.has(list[i])) { used.add(list[i]); p0 = p; out[i] = at(list[i]); } }); // everyone's usual spot first, so nothing moves without a reason
    const rest = free.filter(q => !used.has(q)); pics.forEach((p, i) => { if (!out[i]) { p0 = p; out[i] = at(rest.shift() || [0, 0]); } });
    const res = { key, pts: o.pts, g, out }; laid.set(o.sid || o.id, res); return res;
  }
  // the free spot nearest to where a picture was let go on a shape; null if there is none
  function spotNear(v, land, others) {
    const t = toLocal(land, v.x, v.y), near = others.map(q => { const [x, y] = toLocal(land, q.x, q.y); return { x, y, w: q.w, h: q.h, r: (q.r || 0) - (land.r || 0) }; }), c = Math.abs(Math.cos((v.r || 0) - (land.r || 0))), s = Math.abs(Math.sin((v.r || 0) - (land.r || 0))), w = v.w * c + v.h * s, h = v.w * s + v.h * c;
    const poly = outline(land), sign = hasSign(land), fits = (x, y) => !near.some(q => touches(q, x, y, w, h)) && !(sign && y - h / 2 < -.17 * land.h && Math.abs(x) - w / 2 < .46 * land.w), whole = (x, y) => [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].every(([a, b]) => inPolygon(poly, (x + a * w) / land.w, (y + b * h) / land.h));
    if (!near.some(q => touches(q, ...t, w, h))) return toWorld(land, ...t); // nothing under it: exactly where you let go
    const step = Math.min(w, h) * .22, far = Math.hypot(land.w, land.h); for (let k = 1; step * Math.sqrt(k) < far && k < 6000; k++) { const r = step * Math.sqrt(k), a = k * 2.39996, x = t[0] + r * Math.cos(a), y = t[1] + r * Math.sin(a); if (whole(x, y) && fits(x, y)) return toWorld(land, x, y); }
    return null;
  }

  // ---- building the canvas you are on -------------------------------------------
  const sid = id => lens ? id + '~' + lens : id; // through a filtered shortcut, pictures have a spot of their own on each shape
  function group(rec, id, pics, more) { // a shape that carries pictures: a tag, or one value of a property
    const fit = !rec || rec.fit !== false || !rec.pts, o = { tags: [], props: {}, note: '', ...(rec || {}), id, sid: sid(id), t: 'place', group: true, parent: null, free: true, fit, ...more };
    if (fit) Object.assign(o, fitted(id, pics.length), { cor: false, form: null }); if (!isHex(o.color)) o.color = first(id);
    if (o.nx == null && hasSign(o)) o.nameAt = SIGN; o.unit = fit ? UNIT : (rec.pu || .2) * wide(o);
    if (pics.length) { o.lay = layOut(o, pics); o.w *= o.lay.g; o.h *= o.lay.g; } return o;
  }
  // Where things stand. A category with subcategories has two canvases, so it keeps
  // two lists: `front` for its portals and its own tags, `at` for All pictures.
  const nestedHere = () => here !== ROOT && !SYSTEM.has(here) && kidsOf(here).length > 0, field = () => nestedHere() && !whole ? 'front' : 'at';
  const view = () => lens + (whole ? '~' : ''); // the name its own arrangement is kept under
  const canvas = (W = record()) => lens ? { mode: W.mode, ax: W.ax, ay: W.ay, step: W.step, loose: W.loose, ...(W.lens?.[view()] || {}) } : W; // how this canvas is arranged
  const withCanvas = (change, W = record()) => lens ? { ...W, lens: { ...(W.lens || {}), [view()]: { ...(W.lens?.[view()] || {}), ...change } } } : { ...W, ...change };
  const withPlaces = (at, W) => withCanvas(lens ? { at } : { [field()]: at }, W), placesOf = W => lens ? W.lens?.[view()]?.at : W[field()];
  function places() {
    if (lens) return placesOf(record()) || {};
    const W = record(), at = W.at || {}; if (field() === 'at') return at;
    const old = Object.entries(at); return { ...Object.fromEntries(old.filter(([id]) => isCat(id))), ...(W.front || Object.fromEntries(old.filter(([id]) => isTag(id)).map(([id, a]) => [id, { ...a, a: 1 }]))) };
  }
  function build() {
    if (memo && memo.rev === S.rev && memo.world === here && memo.whole === whole && memo.lens === lens) return memo;
    const d = data(); if (!SYSTEM.has(here) && !d.cats.has(here)) { here = ROOT; whole = false; lens = null; } if (lens && !d.cats.has(lens)) lens = null;
    const keep = l => lens ? shared(l, lens) : l, W = canvas(), at = places(), nested = nestedHere(), mode = here === ROOT ? 'home' : nested && !whole ? 'cats' : W.mode || 'tags', lands = [], moved = [], objs = new Map(), of = new Map();
    const seen = (v) => { objs.set(v.id, v); of.has(v.ref) ? of.get(v.ref).push(v) : of.set(v.ref, [v]); };

    // the portals to the categories inside this one
    const loose = here === ROOT ? picsIn(NONE).length || looseTags() : 0;
    const kids = mode === 'home' || mode === 'cats' ? kidsOf(here).filter(k => !lens || seenIn(k.id).length) : [], only = new Set(onlyOf(here)), ways = mode === 'axes' || whole || lens ? [] : linksOf(here), links = ways.filter(isCat).map(id => d.cats.get(id)), linked = new Set(links);
    for (const c of [...kids, ...(loose ? [record(NONE)] : []), ...links]) {
      const cut = linked.has(c) && only.has(c.id), pics = cut ? shared(picsIn(c.id), here) : seenIn(c.id), cover = c.cover === 'none' ? null : ['photo', 'asset'].includes(get(c.cover)?.t) ? c.cover : pics[pics.length - 1]?.id || null;
      const o = { props: {}, note: '', ...doorway(), ...c, name: (linked.has(c) && aliasOf(here, c.id)) || c.name || nameOfWorld(c.id), ...(c.pts ? {} : doorway()), t: 'place', portal: true, link: linked.has(c), only: cut, tags: [], parent: null, free: true, cover, count: pics.length, color: isHex(c.color) ? c.color : c.id === NONE ? '#93a4b1' : first(c.id) };
      if (o.nx == null) o.nameAt = [0, .3]; lands.push({ o, pics: [], n: linked.has(c) ? 9e5 : 1e6 });
    }
    for (const id of ways) if (isTag(id)) { const t = tagById(id), cut = only.has(id); lands.push({ o: { ...tagDoor(t, cut ? shared(t.pics, here) : t.pics), name: aliasOf(here, id) || t.name, only: cut }, pics: [], n: 8e5 }); }
    // the shapes that carry pictures
    const front = mode === 'cats', tagList = front ? tagsIn(here).filter(t => t.cat === here) : mode === 'tags' ? tagsIn(here) : [], all = mode === 'home' ? [] : keep(front ? [...new Set([...tagList.flatMap(t => t.pics), ...direct(here)])] : picsIn(here)), solo = p => at[p.id]?.solo, shown = new Set();
    let axes = null;
    for (const t of tagList) {
      if (!front && (W.loose || []).includes(t.id)) continue; const mine = keep(t.pics), pics = mine.filter(p => !solo(p)); if (!pics.length && (lens || (!t.st?.made && !t.pics.length))) continue; pics.forEach(p => shown.add(p.id));
      lands.push({ o: group(t.st, t.id, pics, { tag: t.tag, name: t.name, word: t.word, color: t.color, count: pics.length }), pics, n: pics.length });
    }
    if (mode.startsWith('by:')) {
      const p = columnOf('photo', mode.slice(3)); if (p) for (const g of groupsBy(all, p, W.step)) { const id = hashId(p.id + '|' + g.key, 'V-'), raw = S.objs.get(id); g.pics.forEach(q => shown.add(q.id)); lands.push({ o: group(raw && !raw.del ? raw : { color: g.color }, id, g.pics, { val: g, by: p.id, name: g.label, count: g.pics.length }), pics: g.pics, n: g.pics.length }); }
    }
    // Shapes you placed stay. The others get out of each other's way, biggest in the middle.
    const half = o => Math.max(o.w, o.h) / 2, spot = [], free = (o, x, y, gap) => spot.every(q => o.portal && q.portal ? Math.abs(q.x - x) > (q.w + o.w) / 2 + gap || Math.abs(q.y - y) > (q.h + o.h) / 2 + gap : Math.hypot(q.x - x, q.y - y) > half(q) + half(o) + gap);
    for (const l of lands) { const { o } = l, a = at[o.id], k = a?.k || 1; Object.assign(o, { sk: k, w: o.w * k, h: o.h * k, r: a?.r || 0, z: a?.z || 0, lock: !!a?.l, x: a ? a.x : null, y: a ? a.y : null, auto: !a || !!a.a }); if (o.unit) o.unit *= k; }
    // A shape that grew since you placed it does not cover its neighbours: the smaller one makes way.
    // m remembers how big each one was.
    const size = o => rnd(Math.max(o.w, o.h) / o.sk), was = o => (at[o.id]?.m || size(o)) * o.sk / 2;
    lands.sort((a, b) => (a.o.auto ? 1 : 0) - (b.o.auto ? 1 : 0) || (a.o.x == null ? 1 : 0) - (b.o.x == null ? 1 : 0) || b.n - a.n || (a.o.val && b.o.val ? a.o.val.order - b.o.val.order : 0) || (fold(a.o.name) < fold(b.o.name) ? -1 : 1));
    const doors = lands.filter(l => l.o.portal).length, cols = doors < 5 ? 2 : 3;
    // groups of a property stand in rows, in the order of their values: 2020, 2021, 2022…
    const line = lands.filter(l => l.o.val && l.o.auto).map(l => l.o).sort((a, b) => a.val.order - b.val.order || (a.name < b.name ? -1 : 1)), perRow = Math.max(3, Math.ceil(Math.sqrt(line.length * 1.6)));
    let rowTop = Math.max(0, ...lands.filter(l => !l.o.auto || l.o.portal).map(l => (l.o.y || 0) + l.o.h / 2 + 60));
    for (let i = 0; i < line.length; i += perRow) { const r = line.slice(i, i + perRow), tall = Math.max(...r.map(o => o.h)); let x = -(r.reduce((a, o) => a + o.w, 0) + 36 * (r.length - 1)) / 2; for (const o of r) { o.x = x + o.w / 2; o.y = rowTop + tall / 2; x += o.w + 36; o.auto = 'row'; } rowTop += tall + 40; }
    const stand = all.filter(p => at[p.id]?.x != null && !shown.has(p.id)).map(p => at[p.id].x + (at[p.id].w || ALONE) / 2), beside = stand.length ? Math.max(...stand) + 130 : null; // a new shortcut stands beside the pictures, not on them
    for (const { o } of lands) {
      if (o.auto && o.auto !== 'row' && (o.x == null || !free(o, o.x, o.y, -4))) {
        if (o.link && beside != null) for (let i = 0; ; i++) { const x = beside + Math.floor(i / 3) * 186, y = (i % 3 - 1) * 226; if (free(o, x, y, 10)) { o.x = x; o.y = y; break; } }
        else if (o.portal) for (let i = 0; ; i++) { const x = (i % cols - (cols - 1) / 2) * 186, y = Math.floor(i / cols) * 226; if (free(o, x, y, 10)) { o.x = x; o.y = y; break; } }
        else {
          const low = Math.max(0, ...spot.filter(q => q.portal).map(q => q.y + q.h / 2)), cx = o.x ?? 0, cy = o.y ?? (low ? low + 50 + half(o) : 0), step = Math.max(16, half(o) * .3);
          for (let k = 0; ; k++) { const r = step * Math.sqrt(k), a = k * 2.39996, x = Math.round(cx + r * Math.cos(a) * 1.15), y = Math.round(cy + r * Math.sin(a) * .9); if ((!low || y - half(o) > low + 20 || k > 3000) && free(o, x, y, 40)) { o.x = x; o.y = y; break; } }
        }
        moved.push([o.id, { x: o.x, y: o.y, ...(o.sk !== 1 ? { k: o.sk } : {}), a: 1 }]);
      }
      if (!o.auto && o.group) {
        let went = false; for (let k = 0; k < 12; k++) { let calm = true; for (const q of spot) { const need = half(o) + half(q), grew = need - was(o) - was(q), dx = o.x - q.x, dy = o.y - q.y, d = Math.hypot(dx, dy); if (grew < 1 || d >= need) continue; const by = Math.min(need - d, grew) + 1; if (k && went.has?.(q.id)) continue; o.x += (d ? dx / d : 1) * by; o.y += (d ? dy / d : 0) * by; (went ||= new Set()).add(q.id); calm = false; } if (calm) break; }
        if (went || Math.abs((at[o.id].m || 0) - size(o)) > 1) moved.push([o.id, { ...at[o.id], x: rnd(o.x), y: rnd(o.y), m: size(o) }]);
      }
      spot.push(o); objs.set(o.id, o);
    }
    for (const { o } of lands) for (const v of o.lay?.out || []) {
      const [x, y] = toWorld(o, v.x * o.sk, v.y * o.sk), sp = v.own ? v.p.spots[o.sid] : null;
      seen({ ...v.p, id: v.p.id + '@' + o.id, ref: v.p.id, parent: o.id, x, y, w: v.w * o.sk, h: v.h * o.sk, r: v.r + (o.r || 0), z: sp?.z || 0, lock: !!sp?.l, back: false });
    }
    // the pictures standing alone
    const alone = all.filter(p => !shown.has(p.id));
    if (mode === 'axes') axes = spread(alone, W, seen);
    else if (alone.length) {
      const cell = ALONE * 1.16, taken = new Set(), key = (x, y) => Math.round(x / cell) + ',' + Math.round(y / cell), wait = [];
      const put = (p, a) => { const ar = p.ar || 1, w = a.w || (ar >= 1 ? ALONE : ALONE * ar); seen({ ...p, id: p.id + '@' + here, ref: p.id, parent: null, x: a.x, y: a.y, w, h: w / (a.q || ar), r: a.r || 0, z: a.z || 0, lock: !!a.l, back: !!a.b, solo: !!a.solo }); };
      for (const p of alone) { const a = at[p.id]; if (a && a.x != null) { put(p, a); const v = objs.get(p.id + '@' + here); if (!v.back) { const e = Math.ceil((Math.max(v.w, v.h) / 2 + ALONE / 2) / cell); for (let i = -e; i <= e; i++) for (let j = -e; j <= e; j++) if (Math.hypot(i, j) * cell < Math.max(v.w, v.h) / 2 + ALONE * .55) taken.add(key(v.x + i * cell, v.y + j * cell)); } } else wait.push(p); }
      const low = spot.length ? Math.max(...spot.map(q => q.y + half(q))) + cell : 0, n = clamp(Math.ceil(Math.sqrt(alone.length * 1.25)), 4, 60), mid = spot.length ? spot.reduce((a, q) => a + q.x, 0) / spot.length : 0;
      let i = 0; for (const p of wait) for (; ; i++) { const x = Math.round((mid / cell + i % n - (n - 1) / 2) ) * cell, y = Math.ceil(low / cell + Math.floor(i / n)) * cell; if (taken.has(key(x, y))) continue; taken.add(key(x, y)); put(p, { x, y }); moved.push([p.id, { x: rnd(x), y: rnd(y) }]); i++; break; }
    }
    return memo = { rev: S.rev, world: here, whole, lens, mode, objs, of, lands: lands.map(l => l.o), moved, axes };
  }
  // every picture at the point its two properties give
  function spread(pics, W, seen) {
    const X = columnOf('photo', W.ax), Y = columnOf('photo', W.ay), wide = Math.max(1, Math.sqrt(pics.length / 170)), out = { x: X && scaleOf(pics, X), y: Y && scaleOf(pics, Y), w: 1200 * wide, h: 760 * wide, without: 0 }, room = new Map();
    for (const p of pics) {
      const u = out.x ? out.x.pos(p) : .5, v = out.y ? out.y.pos(p) : .5; if (u == null || v == null) { out.without++; continue; }
      const cell = ALONE * .9, bx = Math.round(u * out.w / cell), by = Math.round((1 - v) * out.h / cell); let x, y;
      for (let k = 0; ; k++) { const r = Math.sqrt(k) * .98, a = k * 2.39996, i = bx + Math.round(r * Math.cos(a)), j = by + Math.round(r * Math.sin(a)); if (room.has(i + ',' + j)) continue; room.set(i + ',' + j, 1); x = k ? i * cell : u * out.w; y = k ? j * cell : (1 - v) * out.h; break; }
      const ar = p.ar || 1, w = (ar >= 1 ? ALONE : ALONE * ar) * .8; seen({ ...p, id: p.id + '@' + here, ref: p.id, parent: null, x, y, w, h: w / ar, r: 0, z: 0, lock: true, back: false });
    }
    return out;
  }

  // ---- saving: turns what the canvas wants to keep back into the real objects ----------------
  const LOOK = ['shape', 'edge', 'fit', 'fx', 'fy', 'name', 'tags', 'cats', 'note', 'props', 'date'];
  const SKIP = new Set(['id', 't', 'parent', 'x', 'y', 'w', 'h', 'r', 'z', 'lock', 'pts', 'cor', 'form', 'unit', 'sk', 'lay', 'seek', 'free', 'nameAt', 'up', 'tags', 'fit', 'auto', 'ref', 'group', 'portal', 'link', 'only', 'sid', 'toTag', 'count', 'val', 'by', 'cover', 'word']);
  function real(list) {
    const B = build(), out = new Map(), W0 = record(), at = { ...places() }; let seat = false;
    const raw = id => out.get(id) || (isTag(id) ? tagObj(id) : isVal(id) ? (o => o && !o.del ? o : { id, t: 'valland', fit: true, added: Date.now() })(S.objs.get(id)) : isCat(id) ? record(id) : S.objs.get(id));
    const news = new Map(list.filter(o => o.t === 'place').map(o => [o.id, o])), turn = o => rnd(tidyTurn(o.r || 0));
    for (const o of news.values()) {
      const was = B.objs.get(o.id); if (!was) continue;
      const same = was.pts === o.pts && !!was.cor === !!o.cor && Math.abs(o.w * was.h - o.h * was.w) <= 1e-6 * o.w * was.h, k = same ? was.sk * wide(o) / wide(was) : was.sk, look = {};
      for (const key of Object.keys(o)) if (!SKIP.has(key) && o[key] !== was[key]) look[key] = o[key];
      if (!same) Object.assign(look, { pts: o.pts, w: o.w / k, h: o.h / k, cor: !!o.cor, form: o.form || null }, o.group ? { fit: false, pu: was.unit / wide(o) } : {});
      if (o.toTag) for (const key of ['nx', 'ny', 'nn', 'pts', 'w', 'h', 'cor', 'form']) delete look[key]; // a shortcut has its own size and place; the shape is changed on the tag itself
      if (Object.keys(look).length) out.set(o.id, { ...raw(o.id), ...(o.val ? { key: o.val.key, by: o.by, color: o.color } : {}), ...look });
      if (was.x !== o.x || was.y !== o.y || k !== was.sk || (o.r || 0) !== (was.r || 0) || (o.z || 0) !== (was.z || 0) || !!o.lock !== !!was.lock) { at[o.id] = { x: rnd(o.x), y: rnd(o.y), k: rnd(k), ...(turn(o) ? { r: turn(o) } : {}), ...(o.z ? { z: o.z } : {}), ...(o.lock ? { l: 1 } : {}), ...(o.group ? { m: rnd(Math.max(o.w, o.h) / k) } : {}) }; seat = true; }
    }
    for (const o of list) {
      if (!o.ref) { if (o.t !== 'place') out.set(o.id, o.id === here && placesOf(o) === placesOf(W0) ? withPlaces(at, o) : o); continue; }
      const base = S.objs.get(o.ref), was = B.objs.get(o.id); if (!base || base.del || !was) continue; // the picture itself changes, once, however many times it appears
      let next = out.get(o.ref) || base; const from = was.parent, to = o.parent, change = {}; for (const k of LOOK) if (o[k] !== was[k]) change[k] = o[k];
      const spots = { ...(next.spots || {}) }, land = to && (news.get(to) || B.objs.get(to));
      if (to !== from && land) { // on another shape: another tag, or another value
        if (land.tag) change.tags = from ? swapTag(next.tags, B.objs.get(from).tag, land.word) : parseTags([...(next.tags || []), land.word].join(','));
        else change.props = moveValue(next, land.by, from ? B.objs.get(from).val : null, land.val);
        if (from) { delete spots[from]; delete spots[sid(from)]; } delete at[o.ref]; seat = true;
      }
      if (land) {
        const L = B.objs.get(to), size = wide(land.pts === L.pts ? L : land) / L.sk, a = relative(o, land, size), b = from === to ? relative(was, L, wide(L) / L.sk) : null;
        if (o.seek && to !== from) { delete spots[sid(to)]; change.spots = spots; } else
        if (!b || ['u', 'v', 's', 'q', 'r'].some(k => Math.abs(a[k] - b[k]) > 2e-4) || !!o.lock !== !!was.lock || (o.z || 0) !== (was.z || 0)) { spots[sid(to)] = { ...a, ...(o.z ? { z: o.z } : {}), ...(o.lock ? { l: 1 } : {}) }; change.spots = spots; }
        // laying a picture on another one yourself is fine: the one below stays where it is
        if (from === to && change.spots) for (const v of B.objs.values()) if (v.ref && v.parent === to && v.ref !== o.ref && !list.some(q => q.id === v.id) && touches(o, v.x, v.y, v.w, v.h)) { const q = out.get(v.ref) || S.objs.get(v.ref); if (!q.spots?.[sid(to)]) out.set(v.ref, { ...q, spots: { ...(q.spots || {}), [sid(to)]: relative(v, L, wide(L) / L.sk) } }); }
      } else if (B.mode !== 'axes' && (from || ['x', 'y', 'w', 'h', 'r', 'z', 'lock', 'back'].some(k => (o[k] || 0) !== (was[k] || 0)))) {
        at[o.ref] = { x: rnd(o.x), y: rnd(o.y), w: rnd(o.w), ...(Math.abs(o.w / o.h - (o.ar || 1)) > .002 ? { q: rnd(o.w / o.h) } : {}), ...(turn(o) ? { r: turn(o) } : {}), ...(o.z ? { z: o.z } : {}), ...(o.lock ? { l: 1 } : {}), ...(o.back ? { b: 1 } : {}), ...(from || was.solo ? { solo: 1 } : {}) }; seat = true;
      }
      if (Object.keys(change).length) out.set(o.ref, { ...next, ...change });
    }
    if (seat) out.set(here, withPlaces(at, raw(here))); return [...out.values()];
  }
  const swapTag = (tags, key, word) => parseTags((tags || []).map(t => tagKey(t) === key ? word : t).join(','));

  // Something is let go. Decides what that means, and gives the sentence to show.
  function drop(list, sels, mapNow) {
    const B = build(), words = new Set(), out = new Set(), after = []; let undo = true; const back = o => { out.add(o.id); undo = false; };
    for (const o of list) {
      if (!sels.includes(o.id) || o.back) continue; const own = o.parent && mapNow.get(o.parent), on = placeAt(mapNow, o.x, o.y, new Set([o.id]));
      if (o.t === 'place') {
        if (!on?.portal || on.toTag || o.link || on.id === NONE || o.id === NONE || o.val) continue;
        if (o.tag) { out.add(o.id); after.push({ tag: o.id, cat: on.id }); words.add(`${o.name} is now in ${on.name}`); } else if (o.portal) after.push({ ask: o.id, into: on.id });
        continue;
      }
      if (B.mode === 'axes') { back(o); words.add('Its place comes from its properties'); continue; }
      if (own && inOutline(own, o.x, o.y)) continue;
      if (on?.toTag) { out.add(o.id); after.push({ pic: o.ref, word: on.word }); words.add(`Also tagged ${on.name}`); continue; }
      if (on?.portal) { out.add(o.id); if (on.id !== NONE) { after.push({ pic: o.ref, cat: on.id }); words.add(`Also in ${on.name} now`); } else undo = false; continue; }
      if (on && on.id !== own?.id) {
        if (on.val) { if (!on.val.set) { back(o); words.add('This is worked out by the app, so it cannot be changed here'); } else { o.parent = on.id; words.add(`Now ${on.name}`); } }
        else if ((o.tags || []).some(t => tagKey(t) === on.tag)) { if (own) { back(o); words.add(`It is already on ${on.name} too`); } else { o.parent = on.id; words.add(`Back on ${on.name}`); } }
        else { o.parent = on.id; words.add(own ? `Tagged ${on.name} instead of ${own.name}` : `Tagged ${on.name}`); }
      } else if (own) { if (own.val) { back(o); words.add(`It is ${own.name}, so it stays on that shape`); } else { o.parent = null; words.add('Stands alone here. It keeps its tags'); } }
    }
    // a picture that comes to a shape takes a free spot there, not one on top of another picture
    for (const o of list) if (o.ref && !out.has(o.id) && o.parent && o.parent !== B.objs.get(o.id)?.parent && mapNow.get(o.parent)) {
      const q = spotNear(o, mapNow.get(o.parent), [...mapNow.values()].filter(v => v.ref && v.id !== o.id && v.parent === o.parent)); if (q) [o.x, o.y] = q; else o.seek = true; // no room: the shape will grow
    }
    return { list: list.filter(o => !out.has(o.id) && !out.has(o.parent)), words: [...words], undo, after };
  }

  // Remember where things ended up. Marked as very old, so anything you do yourself always wins.
  let busy = false;
  async function settle() {
    if (busy) return; const m = build().moved; if (!m.length) return; busy = true;
    try { const w = record(); await save([{ ...withPlaces({ ...places(), ...Object.fromEntries(m) }, w), up: (S.objs.get(w.id)?.up || 1) + 1 }], { remote: true }); } finally { busy = false; }
  }

  return {
    get id() { return here; }, get all() { return whole && this.hasKids(here); }, get key() { return here + (this.hasKids(here) ? whole ? '~' : '+' : '') + (lens ? '!' + lens : ''); }, get lens() { return lens; }, hasKids: id => !SYSTEM.has(id) && kidsOf(id).length > 0,
    layout: id => { const o = tagObj(id), g = group(data().tags.get(o.tag)?.st, id, data().tags.get(o.tag)?.pics || [], { sid: id }); return { unit: g.unit, out: g.lay?.out || [] }; }, // where the pictures of a tag are on its shape
    places, placed: at => withPlaces(at), canvas, withCanvas, // where things stand here, and the category with new places
    enter(id, all = false, by = null) { here = SYSTEM.has(id) || data().cats.has(id) ? id : ROOT; whole = all && !SYSTEM.has(here) && kidsOf(here).length > 0; lens = by && here !== ROOT && here !== EVERY && data().cats.has(by) ? by : null; setting.set('world', here); return here; },
    get mode() { return build().mode; }, get axes() { return build().axes; },
    data, record, path, sub, kidsOf, linksOf, onlyOf, aliasOf, seenIn, direct, picsIn, tagsIn, catsOf, real, drop, settle, swapTag, nameOf: nameOfWorld,
    cats: () => [...data().cats.values()], tags: () => [...data().tags.values()], tag: key => data().tags.get(key) || null, tagObj,
    labelOf: t => data().tags.get(tagKey(t))?.label || tagName(t), // how a tag written in a picture is shown
    get: id => build().objs.get(id) || (isSeen(id) ? null : isTag(id) ? tagObj(id) : isCat(id) ? SYSTEM.has(id) ? record(id) : data().cats.get(id) || null : null),
    objs: () => build().objs, live: t => t === 'place' ? build().lands : [...build().objs.values()].filter(o => o.ref), of: ref => build().of.get(ref) || [],
    first, doorway
  };
})();
// what the canvas on screen is made of
const sceneObjs = () => World.objs(), liveOn = t => World.live(t);
