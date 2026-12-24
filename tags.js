// ---------------------------------------------------------------
// tags.js : the second map, where every tag is an island.
//
// Nothing is copied. A picture stays one object with one ID. On this
// map it simply appears on the island of each of its tags. For the map
// to draw that, an "appearance" is made on the fly:
//     P-7K3QX@T-BEACH   the picture P-7K3QX, seen on the island T-BEACH
// Only two things are ever stored:
//   - the island, { id:'T-…', t:'tagland', tag, x, y, color, … }
//   - inside the picture, spots:{ 'T-…': … } = where YOU put it on that island.
// Pictures you never moved get a free spot worked out each time.
//
// Sets: tags grouped under a name, such as Summer = { Sea, Beach, Sundae }.
//     { id:'K-…', t:'tagset', name, has:['sea','beach','sundae'], at:{ sea:{x,y,k,r} }, x, y, color, … }
// A set is a large island that carries its tag islands. "at" is where you put a
// tag inside the set. A tag that is in two sets shows an island in each: the
// first has the normal ID, the second is T-BEACH~K-WNTR2. It is still one tag.
// ---------------------------------------------------------------
const tagKey = t => fold(t);
function tagId(key) { // the same tag gives the same ID on every device
  let a = 2166136261, b = 5381;
  for (const ch of key) { a = Math.imul(a ^ ch.codePointAt(0), 16777619) >>> 0; b = (Math.imul(b, 33) ^ ch.codePointAt(0)) >>> 0; }
  a ^= a >>> 15; b ^= b >>> 13; const v = [a >>> 0, a >>> 8, b >>> 0, b >>> 7, b >>> 17];
  return 'T-' + v.map(n => ALPHA[(n >>> 0) % 32]).join('');
}
const isTagLand = id => typeof id === 'string' && id.startsWith('T-');
const isTagSet = id => typeof id === 'string' && id.startsWith('K-');
const homeOf = id => id.split('~')[0]; // the tag behind an island
const isTagThing = id => isTagLand(id) || isTagSet(id) || (typeof id === 'string' && id.includes('@'));

const TagMap = (() => {
  const UNIT = 34, GAP = 1.14; // size of a picture, and the room it gets
  const FIRST = ['#f4a261', '#2a9d8f', '#e76f51', '#8ab17d', '#e9c46a', '#5b8fb9', '#c77dba', '#7d83c9', '#d98c5f', '#4fb0ae', '#b5c267', '#e08e9b'];
  const SOFT = ['#f7dcae', '#bfe5df', '#f6cdbd', '#d6e6c1', '#cddcf0', '#e6d2ec', '#f3e7a9', '#c8e6ee']; // sets are pale, so their tags stand out
  let memo = null;
  const outlines = new Map(), sized = new Map(), slotMemo = new WeakMap();
  const hash = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

  // a soft island outline that belongs to this tag
  function blob(id) {
    if (!outlines.has(id)) {
      const h = hash(id), a = h % 628 / 100, b = (h >>> 9) % 628 / 100, ring = [];
      for (let i = 0; i < 26; i++) { const t = i / 26 * Math.PI * 2, r = 1 + .1 * Math.sin(2 * t + a) + .06 * Math.sin(3 * t + b); ring.push([1.12 * r * Math.cos(t), r * Math.sin(t)]); }
      const s = shapeFrom(ring, 0, 0, true); outlines.set(id, { pts: s.pts, w: s.w, h: s.h });
    }
    return outlines.get(id);
  }
  // the name gets a strip of its own near the top, when the outline has room there
  const SIGN = [0, -.33], hasSign = o => [[-.24, -.36], [.24, -.36], [-.24, -.22], [.24, -.22]].every(([x, y]) => inPolygon(outline(o), x, y));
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
  // an island just big enough for its pictures
  function fitted(id, n) {
    const key = id + n; if (sized.has(key)) return sized.get(key);
    const b = blob(id), m = Math.sqrt(b.w * b.h); let s = Math.max(120, UNIT * GAP * Math.sqrt(n) * 1.35 + 34), o;
    for (let i = 0; i < 40; i++, s *= 1.06) { o = { pts: b.pts.slice(), w: b.w / m * s, h: b.h / m * s }; o.pts = b.pts; if (slots(o, UNIT).length >= n) break; }
    sized.set(key, o); return o;
  }
  const wide = o => Math.sqrt(o.w * o.h);
  // A set just big enough for its tag islands, with room for its name at the top.
  // dx, dy: from the middle of the outline to the point its tags are counted from.
  // That point stays put when a set grows, so the islands in it never shift.
  const boxes = new Map(), frames = new Map();
  function frame(id) { // a calm rounded outline, a little different for each set
    if (!frames.has(id)) {
      const h = hash(id), a = h % 628 / 100, b = (h >>> 9) % 628 / 100, ring = [], bend = v => Math.sign(v) * Math.abs(v) ** .74;
      for (let i = 0; i < 32; i++) { const t = i / 32 * Math.PI * 2, q = 1 + .025 * Math.sin(2 * t + a) + .02 * Math.sin(3 * t + b); ring.push([1.2 * q * bend(Math.cos(t)), q * bend(Math.sin(t))]); }
      frames.set(id, shapeFrom(ring, 0, 0, true).pts);
    }
    return frames.get(id);
  }
  function setBox(id, items) {
    const key = id + items.map(c => [c.x, c.y, c.w, c.h].map(Math.round)).join(';'); if (boxes.has(key)) return boxes.get(key);
    const pts = frame(id), poly = outline({ pts }); let x0 = -50, y0 = -20, x1 = 50, y1 = 20, o;
    if (items.length) [x0, y0, x1, y1] = [Math.min(...items.map(c => c.x - c.w / 2)), Math.min(...items.map(c => c.y - c.h / 2)), Math.max(...items.map(c => c.x + c.w / 2)), Math.max(...items.map(c => c.y + c.h / 2))];
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, W = Math.max(150, x1 - x0) + 24, H = Math.max(70, y1 - y0) + 20;
    for (let k = 1, i = 0; i < 60; i++, k *= 1.025) {
      const w = W * k, h = H * k / .74, dy = h * .1; o = { pts, w, h, dx: -cx, dy: dy - cy };
      if (items.every(c => { for (let a = 0; a < 16; a++) { const x = c.x - cx + (c.w / 2 + 9) * Math.cos(a * Math.PI / 8), y = c.y - cy + dy + (c.h / 2 + 9) * Math.sin(a * Math.PI / 8); if (y < -.27 * h || !inPolygon(poly, x / w, y / h)) return false; } return true; })) break;
    }
    if (boxes.size > 400) boxes.clear(); boxes.set(key, o); return o;
  }
  const fromOrigin = (o, sign) => { const [x, y] = toWorld({ x: 0, y: 0, r: o.r || 0 }, o.dx * o.sk, o.dy * o.sk); return [o.x + sign * x, o.y + sign * y]; };
  // where an appearance sits, seen from its island: this survives moving, turning and resizing the island
  const relative = (v, land) => { const [x, y] = toLocal(land, v.x, v.y), f = n => Math.round(n * 1e5) / 1e5; return { u: f(x / land.w), v: f(y / land.h), s: f(v.w / wide(land)), q: f(v.w / v.h), r: f((v.r || 0) - (land.r || 0)) }; };

  function build() {
    if (memo && memo.rev === S.rev) return memo;
    const groups = new Map();
    for (const p of S.objs.values()) if (p.t === 'photo' && !p.del) for (const k of new Set((p.tags || []).map(tagKey))) {
      if (!k) continue; const g = groups.get(k) || { pics: [], say: new Map() }; groups.set(k, g); g.pics.push(p);
      const t = p.tags.find(x => tagKey(x) === k); g.say.set(t, (g.say.get(t) || 0) + 1);
    }
    for (const o of S.objs.values()) if (o.t === 'tagland' && !o.del && o.made && !groups.has(o.tag)) groups.set(o.tag, { pics: [], say: new Map() });
    const twin = new Map(); for (const o of S.objs.values()) if (o.t === 'place' && !o.del && o.name && !twin.has(fold(o.name))) twin.set(fold(o.name), o);

    let lands = [];
    for (const [key, g] of groups) {
      const id = tagId(key), raw = S.objs.get(id), st = raw && !raw.del ? raw : null, n = g.pics.length, fit = !st || st.fit !== false || !st.pts;
      const say = [...g.say].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
      const o = { tags: [], props: {}, note: '', z: 0, r: 0, ...(st || {}), id, t: 'place', tag: key, parent: null, fit, name: st?.name && tagKey(st.name) === key ? st.name : say || key };
      if (fit) Object.assign(o, fitted(id, n), { cor: false, form: null });
      if (!isHex(o.color)) o.color = twin.has(key) ? colourOf(twin.get(key)) : FIRST[hash(id) % FIRST.length]; // Beach the tag looks like Beach the place, until you choose
      if (o.nx == null && hasSign(o)) o.nameAt = SIGN;
      o.unit = fit ? UNIT : (st.pu || .2) * wide(o); o.auto = !st || !!st.auto; if (!st) o.x = o.y = null;
      g.pics.sort((a, b) => (a.added || 0) - (b.added || 0) || (a.id < b.id ? -1 : 1));
      lands.push({ o, pics: g.pics, n });
    }
    // the sets, and which island stands in which set
    const base = new Map(lands.map(l => [l.o.tag, l])), sets = [], inSet = new Set(), inside = [], half = o => Math.max(o.w, o.h) / 2 * (o.set ? 1.12 : 1);
    for (const st of [...S.objs.values()].filter(o => o.t === 'tagset' && !o.del).sort((a, b) => (a.added || 0) - (b.added || 0) || (a.id < b.id ? -1 : 1))) {
      const sk = st.k || 1, list = [...new Set(st.has || [])].map(k => base.get(k)).filter(Boolean).map(l => ({ l, at: st.at?.[l.o.tag], e: half(l.o) * (st.at?.[l.o.tag]?.k || 1) }));
      for (const c of list) { const k = c.at?.k || 1; c.w = c.at?.r ? c.e * 2 : c.l.o.w * k; c.h = c.at?.r ? c.e * 2 : c.l.o.h * k; }
      for (const c of list) if (c.at) { c.x = c.at.x; c.y = c.at.y; }
      const put = list.filter(c => c.at), step = 14;
      for (const c of list) if (!c.at) { // the ones you never moved find a spot themselves, close to the middle
        for (let i = 0; ; i++) { const d = step * Math.sqrt(i), a = i * 2.39996; c.x = d * Math.cos(a) * 1.12; c.y = d * Math.sin(a); if (put.every(q => Math.hypot(q.x - c.x, q.y - c.y) > q.e + c.e + 12)) break; }
        put.push(c);
      }
      const o = { tags: [], props: {}, note: '', z: 0, r: 0, ...st, t: 'place', set: true, parent: null, sk, fit: st.fit !== false || !st.pts };
      if (o.fit) Object.assign(o, setBox(st.id, list), { cor: false, form: null }); else { o.dx = st.dx || 0; o.dy = st.dy || 0; }
      o.w *= sk; o.h *= sk; if (o.x != null) [o.x, o.y] = fromOrigin(o, -1); o.auto = !!st.auto; if (!isHex(o.color)) o.color = SOFT[hash(st.id) % SOFT.length];
      if (o.nx == null && [[-.18, -.43], [.18, -.43], [-.18, -.3], [.18, -.3]].every(([x, y]) => inPolygon(outline(o), x, y))) o.nameAt = [0, -.4];
      sets.push({ o, n: 1e6 + list.length, list });
      for (const c of list) {
        const id = inSet.has(c.l.o.id) ? c.l.o.id + '~' + st.id : c.l.o.id; inSet.add(c.l.o.id); const k = (c.at?.k || 1) * sk;
        inside.push({ ...c.l, c, of: o, o: { ...c.l.o, id, home: c.l.o.id, parent: st.id, free: true, sk: k, w: c.l.o.w * k, h: c.l.o.h * k, unit: c.l.o.unit * k, auto: false } });
      }
    }
    const tagsOnce = [...lands.filter(l => !inSet.has(l.o.id)).map(l => l.o), ...inside.filter(l => l.o.id === l.o.home).map(l => l.o)];
    lands = [...sets, ...lands.filter(l => !inSet.has(l.o.id))];
    // islands you placed stay. The others get out of each other's way, biggest in the middle.
    lands.sort((a, b) => (a.o.auto ? 1 : 0) - (b.o.auto ? 1 : 0) || (a.o.x == null ? 1 : 0) - (b.o.x == null ? 1 : 0) || b.n - a.n || ((a.o.tag || a.o.id) < (b.o.tag || b.o.id) ? -1 : 1));
    const set = [], moved = [];
    const free = (x, y, h, gap) => set.every(q => Math.hypot(q.x - x, q.y - y) > half(q) + h + gap);
    for (const { o } of lands) {
      if (o.auto && (o.x == null || !free(o.x, o.y, half(o), -4))) {
        const cx = o.x || 0, cy = o.y || 0; const step = Math.max(16, half(o) * .3); for (let k = 0; ; k++) { const r = step * Math.sqrt(k), a = k * 2.39996, x = Math.round(cx + r * Math.cos(a) * 1.15), y = Math.round(cy + r * Math.sin(a) * .9); if (free(x, y, half(o), 46)) { o.x = x; o.y = y; break; } }
        moved.push(o);
      }
      set.push(o);
    }
    for (const { o, c, of: s } of inside) { [o.x, o.y] = toWorld(s, (c.x + s.dx) * s.sk, (c.y + s.dy) * s.sk); o.r = (s.r || 0) + (c.at?.r || 0); }
    lands = [...lands, ...inside];
    const objs = new Map(), of = new Map();
    for (const { o } of lands) objs.set(o.id, o);
    for (const { o, pics, n } of lands) {
      if (o.set) continue; const home = homeOf(o.id);
      let list = slots(o, o.unit); for (let i = 0; i < 60 && list.length < n; i++) { o.unit *= .92; list = slots(o, o.unit); } // full: smaller pictures
      pics.forEach((p, i) => {
        const id = p.id + '@' + o.id, sp = p.spots?.[home], mine = sp && inPolygon(outline(o), sp.u, sp.v), ar = p.ar || 1; let x, y, w, h, r;
        if (mine) { [x, y] = toWorld(o, sp.u * o.w, sp.v * o.h); w = sp.s * wide(o); h = w / (sp.q || ar); r = (sp.r || 0) + (o.r || 0); }
        else { const q = list[i] || [0, 0]; [x, y] = toWorld(o, q[0], q[1]); w = ar >= 1 ? o.unit : o.unit * ar; h = w / ar; r = o.r || 0; }
        const v = { ...p, id, ref: p.id, parent: o.id, x, y, w, h, r, z: sp?.z || 0, lock: !!sp?.l, back: false };
        objs.set(id, v); of.has(p.id) ? of.get(p.id).push(v) : of.set(p.id, [v]);
      });
    }
    return memo = { rev: S.rev, objs, of, all: lands.map(l => l.o), lands: tagsOnce, moved };
  }

  // Turns what the map wants to save back into the real objects.
  const LOOK = ['shape', 'edge', 'fit', 'fx', 'fy', 'name', 'tags', 'note', 'props', 'date'];
  const SKIP = new Set(['id', 't', 'tag', 'set', 'home', 'parent', 'x', 'y', 'w', 'h', 'r', 'pts', 'cor', 'form', 'unit', 'sk', 'dx', 'dy', 'free', 'nameAt', 'up', 'tags', 'has', 'at', 'k', 'fit', 'auto', 'ref']);
  const sameForm = (o, was) => was.pts === o.pts && !!was.cor === !!o.cor && Math.abs(o.w * was.h - o.h * was.w) <= 1e-6 * o.w * was.h; // moved, turned or resized, but not stretched or redrawn
  const looks = (o, was) => { const c = {}; for (const k of Object.keys(o)) if (!SKIP.has(k) && (!was || o[k] !== was[k])) c[k] = o[k]; return c; };
  const rnd = n => Math.round(n * 1e4) / 1e4;
  function real(list) {
    const B = build(), out = new Map(), raw = id => { const o = out.get(id) || S.objs.get(id); return o && !o.del ? o : null; };
    const news = new Map(list.filter(o => (o.tag || o.set) && o.t === 'place').map(o => [o.id, { ...o }]));
    for (const o of news.values()) if (o.set) { // a set: its tags keep their spot inside it
      const was = B.objs.get(o.id), old = raw(o.id); if (!was || !old) continue;
      const same = sameForm(o, was), sk = same ? was.sk * wide(o) / wide(was) : was.sk, fit = was.fit && same, { w, h, pts, dx, dy, cor, form, ...rest } = old, [ox, oy] = fromOrigin({ ...o, dx: was.dx, dy: was.dy, sk }, 1);
      out.set(o.id, { ...rest, ...looks(o, was), x: ox, y: oy, r: o.r || 0, k: sk, fit, auto: !!(was.auto && was.x === o.x && was.y === o.y), ...(fit ? {} : { w: o.w / sk, h: o.h / sk, pts: o.pts, cor: !!o.cor, form: o.form || null, dx: was.dx, dy: was.dy }) });
      o.sk = sk; o.dx = was.dx; o.dy = was.dy;
    }
    const seat = (o, s, sk) => { const [x, y] = toLocal(s, o.x, o.y); return { x: rnd(x / s.sk - s.dx), y: rnd(y / s.sk - s.dy), k: rnd(sk / s.sk), r: rnd(tidyTurn((o.r || 0) - (s.r || 0))) }; };
    for (const o of news.values()) if (o.tag) {
      const was = B.objs.get(o.id), home = homeOf(o.id), from = was?.parent || null, to = o.parent || null;
      if (!from && !to) { // stands alone
        const same = was && was.pts === o.pts, size = same && Math.abs(was.w - o.w) < 1e-6 && Math.abs(was.h - o.h) < 1e-6;
        const unit = was ? was.unit * (same ? wide(o) / wide(was) : 1) : o.unit, { unit: _, ref, parent, nameAt, home: _h, sk: _s, free, ...keep } = o;
        out.set(o.id, { ...keep, t: 'tagland', fit: !!(was?.fit && size), pu: unit / wide(o), auto: !!(was?.auto && size && was.x === o.x && was.y === o.y && !(o.r || 0)), added: o.added || Date.now() }); continue;
      }
      const same = was && sameForm(o, was), sk = !was ? 1 : same ? (was.sk || 1) * wide(o) / wide(was) : was.sk || 1, look = looks(o, was), old = raw(home) || { id: home, t: 'tagland', tag: o.tag, name: o.name, color: o.color, fit: true, auto: true, added: Date.now() };
      let next = Object.keys(look).length ? { ...old, ...look } : old;
      if (!same) next = { ...next, fit: false, w: o.w / sk, h: o.h / sk, pts: o.pts, cor: !!o.cor, form: o.form || null, pu: (was ? was.unit : o.unit) / wide(o) };
      if (from && from !== to && raw(from)) { const s = raw(from), at = { ...(s.at || {}) }; delete at[o.tag]; out.set(from, { ...s, has: s.has.filter(k => k !== o.tag), at }); }
      if (to) {
        const s = news.get(to) || B.objs.get(to), a = seat(o, s, sk), b = from === to ? seat(was, B.objs.get(from), was.sk) : null;
        if (!b || Object.keys(a).some(k => Math.abs(a[k] - b[k]) > 2e-3)) { const st = raw(to); out.set(to, { ...st, has: [...new Set([...(st.has || []), o.tag])], at: { ...(st.at || {}), [o.tag]: a } }); }
      } else if (![...S.objs.values()].some(s => s.t === 'tagset' && !s.del && s.id !== from && (s.has || []).includes(o.tag))) { // out of its last set: it stands alone where you put it, as big as it was
        next = { ...next, x: o.x, y: o.y, r: o.r || 0, auto: false }; if (Math.abs(sk - 1) > .02) next = { ...next, fit: false, w: o.w, h: o.h, pts: o.pts, cor: !!o.cor, form: o.form || null, pu: was.unit / wide(was) };
      }
      if (next !== old) out.set(home, next);
    }
    for (const o of list) {
      if (o.ref) { // an appearance: the picture itself changes, once, however many islands show it
        const base = S.objs.get(o.ref), was = B.objs.get(o.id); if (!base || base.del || !was) continue;
        let next = out.get(o.ref) || base; const from = was.parent, to = o.parent || from;
        const change = {}; for (const k of LOOK) if (o[k] !== was[k]) change[k] = o[k];
        const land = news.get(to) || B.objs.get(to), a = relative(o, land), b = relative(was, B.objs.get(from)), spots = { ...(next.spots || {}) };
        if (to !== from) { change.tags = swapTag(next.tags, B.objs.get(from).tag, land.name); delete spots[homeOf(from)]; }
        if (to !== from || Object.keys(a).some(k => Math.abs(a[k] - b[k]) > 2e-4) || !!o.lock !== !!was.lock || (o.z || 0) !== (was.z || 0)) { spots[homeOf(to)] = { ...a, ...(o.z ? { z: o.z } : {}), ...(o.lock ? { l: 1 } : {}) }; change.spots = spots; }
        if (Object.keys(change).length) out.set(o.ref, { ...next, ...change });
      } else if (!((o.tag || o.set) && o.t === 'place')) out.set(o.id, o);
    }
    return [...out.values()];
  }
  const tidyTurn = r => Math.atan2(Math.sin(r), Math.cos(r));
  const swapTag = (tags, key, name) => parseTags(tags.map(t => tagKey(t) === key ? name : t).join(','));

  // Remember where the islands ended up. Marked as very old, so anything you do yourself always wins.
  let busy = false;
  async function settle() {
    if (busy) return; const m = build().moved; if (!m.length) return; busy = true;
    try { await save(m.map(o => { const st = S.objs.get(o.id); const [x, y] = o.set ? fromOrigin(o, 1) : [o.x, o.y]; return { ...(st && !st.del ? st : { id: o.id, t: 'tagland', tag: o.tag, added: 1, fit: true }), x, y, auto: true, up: (st?.up || 1) + 1 }; }), { remote: true }); } finally { busy = false; }
  }

  return {
    on: setting.get('which', 'places') === 'tags', real, settle, swapTag,
    get: id => build().objs.get(id) || null,
    objs: () => build().objs, lands: () => build().lands, all: () => build().all, sets: () => build().all.filter(o => o.set),
    islands: home => build().all.filter(o => o.tag && homeOf(o.id) === home), // one tag, on every set it belongs to
    live(t) { return t === 'place' ? build().all : t === 'photo' ? [...build().objs.values()].filter(o => o.ref) : live(t); },
    of: ref => build().of.get(ref) || [], // every appearance of one picture
    pics(id) { // the pictures on an island, or on every island of a set, each once
      const B = build(), on = isTagSet(id) ? new Set(B.all.filter(o => o.parent === id).map(o => o.id)) : new Set([id]);
      return [...new Set([...B.objs.values()].filter(o => o.ref && on.has(o.parent)).map(o => o.ref))].map(r => S.objs.get(r));
    },
    // A tag island is let go: on a set it joins, outside its set it leaves. "stay" means: put it back.
    join(o, target) {
      const own = o.parent && build().objs.get(o.parent), to = target?.set ? target : target?.parent ? build().objs.get(target.parent) : null;
      if (own && inOutline(own, o.x, o.y)) return null;
      if ((to?.id || null) === (own?.id || null)) return null;
      if (to && (to.has || []).includes(o.tag)) return { stay: true, say: `${o.name} is already in ${to.name}` };
      o.parent = to ? to.id : null; const more = own && !to && build().all.filter(q => q.tag === o.tag).length > 1;
      return { say: to ? own ? `${o.name} moved from ${own.name} to ${to.name}` : `${o.name} is now in ${to.name}` : `${o.name} taken out of ${own.name}${more ? '. It is still in another set' : ''}` };
    },
    // A picture is let go somewhere. Gives a sentence to show, and whether it can be undone.
    land(o, own, target) {
      const home = own.name, back = () => Object.assign(o, (({ x, y, w, h, r, parent }) => ({ x, y, w, h, r, parent }))(build().objs.get(o.id)));
      if (inOutline(own, o.x, o.y)) return null;
      if (!target || target.set || target.id === own.id) { back(); return [`Its tag is ${home}, so it stays on that island`, false]; }
      if ((o.tags || []).some(t => tagKey(t) === target.tag)) { back(); return [`It is already on ${target.name} too`, false]; }
      if (homeOf(target.id) === homeOf(own.id)) { back(); return null; }
      o.parent = target.id; return [`Tagged ${target.name} instead of ${home}`, true];
    }
  };
})();
// what the map on screen is made of
const sceneObjs = () => TagMap.on ? TagMap.objs() : S.objs;
const liveOn = t => TagMap.on ? TagMap.live(t) : live(t);
