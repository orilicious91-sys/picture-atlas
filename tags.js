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
// ---------------------------------------------------------------
const tagKey = t => fold(t);
function tagId(key) { // the same tag gives the same ID on every device
  let a = 2166136261, b = 5381;
  for (const ch of key) { a = Math.imul(a ^ ch.codePointAt(0), 16777619) >>> 0; b = (Math.imul(b, 33) ^ ch.codePointAt(0)) >>> 0; }
  a ^= a >>> 15; b ^= b >>> 13; const v = [a >>> 0, a >>> 8, b >>> 0, b >>> 7, b >>> 17];
  return 'T-' + v.map(n => ALPHA[(n >>> 0) % 32]).join('');
}
const isTagLand = id => typeof id === 'string' && id.startsWith('T-');
const isTagThing = id => isTagLand(id) || (typeof id === 'string' && id.includes('@'));

const TagMap = (() => {
  const UNIT = 34, GAP = 1.14; // size of a picture, and the room it gets
  const FIRST = ['#f4a261', '#2a9d8f', '#e76f51', '#8ab17d', '#e9c46a', '#5b8fb9', '#c77dba', '#7d83c9', '#d98c5f', '#4fb0ae', '#b5c267', '#e08e9b'];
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
    const key = [o.w, o.h, unit].map(v => v.toFixed(3)).join(), old = slotMemo.get(o.pts); if (old?.key === key) return old.list;
    const poly = outline(o), sign = hasSign(o), c = unit * GAP, nx = Math.min(80, Math.ceil(o.w / c / 2)), ny = Math.min(80, Math.ceil(o.h / c / 2)), list = [], e = unit * .53;
    for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) {
      const x = i * c, y = j * c;
      if (sign && y - e < -.17 * o.h && Math.abs(x) - e < .46 * o.w) continue;
      if ([[-e, -e], [e, -e], [e, e], [-e, e]].every(([a, b]) => inPolygon(poly, (x + a) / o.w, (y + b) / o.h))) list.push([x, y, i * i + j * j, Math.atan2(j, i)]);
    }
    list.sort((p, q) => p[2] - q[2] || p[3] - q[3]); slotMemo.set(o.pts, { key, list }); return list;
  }
  // an island just big enough for its pictures
  function fitted(id, n) {
    const key = id + n; if (sized.has(key)) return sized.get(key);
    const b = blob(id), m = Math.sqrt(b.w * b.h); let s = Math.max(120, UNIT * GAP * Math.sqrt(n) * 1.35 + 34), o;
    for (let i = 0; i < 40; i++, s *= 1.06) { o = { pts: b.pts.slice(), w: b.w / m * s, h: b.h / m * s }; o.pts = b.pts; if (slots(o, UNIT).length >= n) break; }
    sized.set(key, o); return o;
  }
  const wide = o => Math.sqrt(o.w * o.h);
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

    const lands = [];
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
    // islands you placed stay. The others get out of each other's way, biggest in the middle.
    lands.sort((a, b) => (a.o.auto ? 1 : 0) - (b.o.auto ? 1 : 0) || (a.o.x == null ? 1 : 0) - (b.o.x == null ? 1 : 0) || b.n - a.n || (a.o.tag < b.o.tag ? -1 : 1));
    const set = [], half = o => Math.max(o.w, o.h) / 2, moved = [];
    const free = (x, y, h, gap) => set.every(q => Math.hypot(q.x - x, q.y - y) > half(q) + h + gap);
    for (const { o } of lands) {
      if (o.auto && (o.x == null || !free(o.x, o.y, half(o), -4))) {
        const cx = o.x || 0, cy = o.y || 0; const step = Math.max(16, half(o) * .3); for (let k = 0; ; k++) { const r = step * Math.sqrt(k), a = k * 2.39996, x = Math.round(cx + r * Math.cos(a) * 1.15), y = Math.round(cy + r * Math.sin(a) * .9); if (free(x, y, half(o), 46)) { o.x = x; o.y = y; break; } }
        moved.push(o);
      }
      set.push(o);
    }
    const objs = new Map(), of = new Map();
    for (const { o } of lands) objs.set(o.id, o);
    for (const { o, pics, n } of lands) {
      let list = slots(o, o.unit); for (let i = 0; i < 60 && list.length < n; i++) { o.unit *= .92; list = slots(o, o.unit); } // full: smaller pictures
      pics.forEach((p, i) => {
        const id = p.id + '@' + o.id, sp = p.spots?.[o.id], mine = sp && inPolygon(outline(o), sp.u, sp.v), ar = p.ar || 1; let x, y, w, h, r;
        if (mine) { [x, y] = toWorld(o, sp.u * o.w, sp.v * o.h); w = sp.s * wide(o); h = w / (sp.q || ar); r = (sp.r || 0) + (o.r || 0); }
        else { const q = list[i] || [0, 0]; [x, y] = toWorld(o, q[0], q[1]); w = ar >= 1 ? o.unit : o.unit * ar; h = w / ar; r = o.r || 0; }
        const v = { ...p, id, ref: p.id, parent: o.id, x, y, w, h, r, z: sp?.z || 0, lock: !!sp?.l, back: false };
        objs.set(id, v); of.has(p.id) ? of.get(p.id).push(v) : of.set(p.id, [v]);
      });
    }
    return memo = { rev: S.rev, objs, of, lands: lands.map(l => l.o), moved };
  }

  // Turns what the map wants to save back into the real objects.
  const LOOK = ['shape', 'edge', 'fit', 'fx', 'fy', 'name', 'tags', 'note', 'props', 'date'];
  function real(list) {
    const out = new Map(), news = new Map(list.filter(o => o.tag && o.t === 'place').map(o => [o.id, o])), B = build();
    for (const o of list) {
      if (o.ref) { // an appearance: the picture itself changes, once, however many islands show it
        const base = S.objs.get(o.ref), was = B.objs.get(o.id); if (!base || base.del || !was) continue;
        let next = out.get(o.ref) || base; const from = was.parent, to = o.parent || from;
        const change = {}; for (const k of LOOK) if (o[k] !== was[k]) change[k] = o[k];
        const land = news.get(to) || B.objs.get(to), a = relative(o, land), b = relative(was, B.objs.get(from)), spots = { ...(next.spots || {}) };
        if (to !== from) { change.tags = swapTag(next.tags, B.objs.get(from).tag, land.name); delete spots[from]; }
        if (to !== from || Object.keys(a).some(k => Math.abs(a[k] - b[k]) > 2e-4) || !!o.lock !== !!was.lock || (o.z || 0) !== (was.z || 0)) { spots[to] = { ...a, ...(o.z ? { z: o.z } : {}), ...(o.lock ? { l: 1 } : {}) }; change.spots = spots; }
        if (Object.keys(change).length) out.set(o.ref, { ...next, ...change });
      } else if (o.tag && o.t === 'place') {
        const was = B.objs.get(o.id), same = was && was.pts === o.pts, size = same && Math.abs(was.w - o.w) < 1e-6 && Math.abs(was.h - o.h) < 1e-6;
        const unit = was ? was.unit * (same ? wide(o) / wide(was) : 1) : o.unit, { unit: _, ref, parent, nameAt, ...keep } = o;
        out.set(o.id, { ...keep, t: 'tagland', fit: !!(was?.fit && size), pu: unit / wide(o), auto: !!(was?.auto && size && was.x === o.x && was.y === o.y && !(o.r || 0)), added: o.added || Date.now() });
      } else out.set(o.id, o);
    }
    return [...out.values()];
  }
  const swapTag = (tags, key, name) => parseTags(tags.map(t => tagKey(t) === key ? name : t).join(','));

  // Remember where the islands ended up. Marked as very old, so anything you do yourself always wins.
  let busy = false;
  async function settle() {
    if (busy) return; const m = build().moved; if (!m.length) return; busy = true;
    try { await save(m.map(o => { const st = S.objs.get(o.id); return { ...(st && !st.del ? st : { id: o.id, t: 'tagland', tag: o.tag, added: 1, fit: true }), x: o.x, y: o.y, auto: true, up: (st?.up || 1) + 1 }; }), { remote: true }); } finally { busy = false; }
  }

  return {
    on: setting.get('which', 'places') === 'tags', real, settle, swapTag,
    get: id => build().objs.get(id) || null,
    objs: () => build().objs, lands: () => build().lands,
    live(t) { return t === 'place' ? build().lands : t === 'photo' ? [...build().objs.values()].filter(o => o.ref) : live(t); },
    of: ref => build().of.get(ref) || [], // every appearance of one picture
    pics: id => [...build().objs.values()].filter(o => o.parent === id && o.ref).map(o => S.objs.get(o.ref)),
    // A picture is let go somewhere. Gives a sentence to show, and whether it can be undone.
    land(o, own, target) {
      const home = own.name, back = () => Object.assign(o, (({ x, y, w, h, r, parent }) => ({ x, y, w, h, r, parent }))(build().objs.get(o.id)));
      if (inOutline(own, o.x, o.y)) return null;
      if (!target || target.id === own.id) { back(); return [`Its tag is ${home}, so it stays on that island`, false]; }
      if ((o.tags || []).some(t => tagKey(t) === target.tag)) { back(); return [`It is already on ${target.name} too`, false]; }
      o.parent = target.id; return [`Tagged ${target.name} instead of ${home}`, true];
    }
  };
})();
// what the map on screen is made of
const sceneObjs = () => TagMap.on ? TagMap.objs() : S.objs;
const liveOn = t => TagMap.on ? TagMap.live(t) : live(t);
