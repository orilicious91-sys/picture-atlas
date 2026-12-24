// ---------------------------------------------------------------
// logic.js : the rules of the atlas. No screen, no storage here,
// just functions that take something and give something back.
//
// Everything in the atlas is one "object":
//   a picture  { id:'P-7K3QX', t:'photo', name, parent, x, y, w, h, r, tags, props, ... }
//   a place    { id:'L-9ABCD', t:'place', name, parent, x, y, w, h, r, pts, color, ... }
//   a tag island { id:'T-BEACH', t:'tagland', tag, x, y, color, ... }  see tags.js
//   a ground   { id:'G-7K3QX', t:'ground', name, color, op, edge }  a look you registered
//   a property { id:'F-2MNPQ', t:'prop',  name, type, on, options }
// "parent" is the ID of the place it sits in. x, y is its centre on
// the map, w and h its size, r its rotation (in radians).
// ---------------------------------------------------------------

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O or 1/I, easy to read aloud

function newId(prefix, taken) {
  for (;;) {
    const n = crypto.getRandomValues(new Uint8Array(5));
    const id = prefix + '-' + [...n].map(b => ALPHA[b % 32]).join('');
    if (!taken || !taken.has(id)) return id;
  }
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fold = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // "Été" -> "ete"
const isPlaced = o => o.x != null;

// "beach, golden hour, #Summer" -> ['beach', 'golden hour', 'Summer']
function parseTags(text) {
  const out = [];
  for (let t of String(text || '').split(/[,;\n]/)) {
    t = t.trim().replace(/^#+/, '').trim();
    if (t && !out.some(x => fold(x) === fold(t))) out.push(t);
  }
  return out;
}

// ---- family tree of places --------------------------------------

// every place above an object, outermost first
function chain(objs, o) {
  const up = [], seen = new Set([o.id]);
  let p = o.parent && objs.get(o.parent);
  while (p && !p.del && !seen.has(p.id)) { up.unshift(p); seen.add(p.id); p = p.parent && objs.get(p.parent); }
  return up;
}

// everything inside an object, at any depth
function descendants(objs, id) {
  const kids = new Map();
  for (const o of objs.values()) if (!o.del && o.parent) (kids.get(o.parent) || kids.set(o.parent, []).get(o.parent)).push(o);
  const out = [], seen = new Set([id]), todo = [id];
  while (todo.length) for (const k of kids.get(todo.pop()) || []) if (!seen.has(k.id)) { seen.add(k.id); out.push(k); todo.push(k.id); }
  return out;
}

// ---- geometry ------------------------------------------------------

// map position -> position relative to the object, with its rotation undone
function toLocal(o, x, y) {
  const c = Math.cos(o.r || 0), s = Math.sin(o.r || 0), dx = x - o.x, dy = y - o.y;
  return [dx * c + dy * s, -dx * s + dy * c];
}
function toWorld(o, lx, ly) {
  const c = Math.cos(o.r || 0), s = Math.sin(o.r || 0);
  return [o.x + lx * c - ly * s, o.y + lx * s + ly * c];
}

// A place outline is a list of points between -0.5 and 0.5. This rounds it
// into a smooth closed curve through every point (centripetal Catmull-Rom,
// which copes with points that are close together in one spot and far apart in another).
// With corners = true, a sharp turn stays sharp (rectangles, stars) and only the curves are rounded.
function smooth(pts, corners) {
  const n = pts.length, steps = n > 110 ? 3 : n > 60 ? 4 : 6, out = [];
  if (n < 3) return pts.slice();
  const gap = (p, q) => Math.max(1e-6, Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])));
  const sharp = i => {
    if (!corners) return false; const [p, q, r] = [pts[(i + n - 1) % n], pts[i % n], pts[(i + 1) % n]];
    const t = Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > .6;
  };
  for (let i = 0; i < n; i++) {
    let a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
    if (sharp(i)) a = [2 * b[0] - c[0], 2 * b[1] - c[1]]; // leave a corner in a straight line
    if (sharp(i + 1)) d = [2 * c[0] - b[0], 2 * c[1] - b[1]];
    const u = gap(a, b), v = gap(b, c), w = gap(c, d);
    const m = [0, 1].map(j => v * ((b[j] - a[j]) / u - (c[j] - a[j]) / (u + v) + (c[j] - b[j]) / v)), q = [0, 1].map(j => v * ((c[j] - b[j]) / v - (d[j] - b[j]) / (v + w) + (d[j] - c[j]) / w));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => (2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m[j] + (3 * t2 - 2 * t3) * c[j] + (t3 - t2) * q[j]));
    }
  }
  return out;
}

const smoothCache = new WeakMap();
function outline(place) { // smooth outline, remembered so it is computed once
  let s = smoothCache.get(place.pts);
  if (!s) smoothCache.set(place.pts, s = smooth(place.pts, place.cor));
  return s;
}

function inPolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polyArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}
const areaOf = p => polyArea(outline(p)) * p.w * p.h;

const inOutline = (p, x, y) => { const [lx, ly] = toLocal(p, x, y); return inPolygon(outline(p), lx / p.w, ly / p.h); };

// A place drawn inside an island is cut off at the island's edge, unless it
// is marked "free" to stick out. These are the places that cut it off.
function cutters(objs, p) {
  const out = [], seen = new Set();
  for (let q = p; q && !q.free && q.parent && !seen.has(q.id);) { seen.add(q.id); q = objs.get(q.parent); if (q && !q.del && isPlaced(q) && q.kind !== 'ocean') out.push(q); }
  return out;
}
const inPlace = (objs, p, x, y) => inOutline(p, x, y) && cutters(objs, p).every(a => inOutline(a, x, y));

// The question the whole atlas rests on: what is at this spot?
// Returns the deepest place there (Beach rather than Summer Island), or null.
function placeAt(objs, x, y, skip) {
  let best = null, bd = -1, ba = 0;
  for (const p of objs.values()) {
    if (p.t !== 'place' || p.del || !isPlaced(p) || (skip && skip.has(p.id)) || !inPlace(objs, p, x, y)) continue;
    const d = chain(objs, p).length, a = areaOf(p);
    if (d > bd || (d === bd && a < ba)) { best = p; bd = d; ba = a; }
  }
  return best;
}

const radius = o => Math.hypot(o.w, o.h) / 2;

// does a new w × h picture at x, y touch this one? Turned pictures count with all the room they take
function touches(o, x, y, w, h) {
  const c = Math.abs(Math.cos(o.r || 0)), s = Math.abs(Math.sin(o.r || 0));
  return Math.abs(o.x - x) < (o.w * c + o.h * s + w) * 0.53 && Math.abs(o.y - y) < (o.w * s + o.h * c + h) * 0.53;
}
// a big picture used as background is meant to have others on it; a small one is not
const inTheWay = (o, size) => o.t === 'photo' && !o.del && isPlaced(o) && !(o.back && Math.min(o.w, o.h) > size * 3);

// n free spots on the open map, as near as possible to x, y: never on another picture or on an island
function openSpots(objs, x, y, size, n) {
  const pics = [...objs.values()].filter(o => inTheWay(o, size)), cell = size * 1.12, reach = 30 + Math.ceil(Math.sqrt(n)), all = [], out = [];
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) all.push([i, j]);
  all.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [i, j] of all) {
    const px = x + i * cell, py = y + j * cell, e = size / 2;
    if (pics.some(o => touches(o, px, py, size, size))) continue;
    if ([[0, 0], [-e, -e], [e, -e], [e, e], [-e, e]].some(([a, b]) => placeAt(objs, px + a, py + b))) continue;
    out.push([px, py]); if (out.length === n) return out;
  }
  while (out.length < n) out.push([x + out.length * size * .2, y + out.length * size * .2]); // no room anywhere near: at least never exactly on top of each other
  return out;
}

// Find somewhere free inside a place for a new picture. If the place is
// full, try smaller and smaller sizes: you can always zoom in further.
function freeSpot(objs, place, ar, size = 34) {
  const around = [], rp = radius(place);
  for (const o of objs.values()) if (inTheWay(o, size) && Math.hypot(o.x - place.x, o.y - place.y) < rp + radius(o)) around.push(o);
  const full = size;
  size = Math.min(size, Math.sqrt(areaOf(place)) / 3);
  for (let k = 0; k < 14; k++, size *= 0.78) {
    const w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
    const sx = w * 1.14, sy = h * 1.14, spots = [];
    const nx = Math.min(60, Math.ceil(place.w / sx / 2)), ny = Math.min(60, Math.ceil(place.h / sy / 2));
    for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) spots.push([i * sx, j * sy]);
    spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [lx, ly] of spots) {
      const [x, y] = toWorld(place, lx, ly);
      if (around.some(o => touches(o, x, y, w, h))) continue;
      const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
      if (!corners.every(([a, b]) => inPlace(objs, place, x + a, y + b))) continue;
      const here = placeAt(objs, x, y);
      if (here && here.id === place.id) return { x, y, w, h, r: 0 };
    }
  }
  size = Math.min(full, Math.sqrt(areaOf(place)) / 3) / 2; // no room at all: on top in the middle, big enough to see, each a little further than the last
  const w = ar >= 1 ? size : size * ar, step = (around.length % 6) * size * .2;
  return { x: place.x + step, y: place.y + step, w, h: w / ar, r: 0 };
}

// ---- shaping places ------------------------------------------------
// A "ring" is a closed line of map points. All shaping works on rings,
// and shapeFrom() turns the result back into a place.
const clipper = () => typeof polygonClipping !== 'undefined' ? polygonClipping : require('./clipping.js');
const ringSize = ring => { const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };
const ringOf = place => outline(place).map(([x, y]) => toWorld(place, x * place.w, y * place.h));

// the biggest piece of what the shape library gives back
function biggest(pieces) {
  let best = null, size = 0;
  for (const piece of pieces) { const ring = piece[0].slice(0, -1), a = polyArea(ring); if (a > size) { size = a; best = ring; } }
  return best;
}
// a line that crosses itself leaves loops and tails: keep only the real shape
function clean(ring) { try { return biggest(clipper().union([ring])) || ring; } catch (_) { return ring; } }

// add points where they are far apart
function densify(ring, gap) {
  const out = [];
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / gap)); for (let k = 0; k < n; k++) out.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
  return out;
}
// take away points that do not change the shape (Ramer-Douglas-Peucker)
function thin(ring, tol) {
  let far = 0, fd = 0; ring.forEach((p, i) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > fd) { fd = d; far = i; } });
  const pts = [...ring, ring[0]], keep = new Set([0, far]), todo = [[0, far], [far, ring.length]];
  while (todo.length) {
    const [a, b] = todo.pop(), [x, y] = pts[a], dx = pts[b][0] - x, dy = pts[b][1] - y, l = Math.hypot(dx, dy) || 1e-9; let m = 0, k = -1;
    for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((pts[i][0] - x) * dx + (pts[i][1] - y) * dy) / (l * l))), d = Math.hypot(pts[i][0] - x - t * dx, pts[i][1] - y - t * dy); if (d > m) { m = d; k = i; } }
    if (m > tol) { keep.add(k); todo.push([a, k], [k, b]); }
  }
  return [...keep].filter(i => i < ring.length).sort((a, b) => a - b).map(i => ring[i]);
}
// smooth the shaking of a finger
function calm(line, times = 2) {
  for (let t = 0; t < times; t++) line = line.map((p, i) => i && i < line.length - 1 ? [0, 1].map(j => (line[i - 1][j] + 2 * p[j] + line[i + 1][j]) / 4) : p);
  return line;
}

// ring -> place. detail is the smallest difference worth keeping, in map units
function shapeFrom(ring, r = 0, detail = 0, raw) {
  if (!raw) {
    ring = clean(ring); const s = ringSize(ring); let tol = Math.min(Math.max(detail, s * .0008), s * .012), small = ring;
    for (let i = 0; i < 12; i++, tol *= 1.4) { small = thin(ring, tol); if (small.length <= 150) break; }
    ring = densify(small, s * .09);
  }
  if (ring.length < 3) return null;
  const flat = { x: 0, y: 0, r }, loc = ring.map(([x, y]) => toLocal(flat, x, y)), xs = loc.map(p => p[0]), ys = loc.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (!(w > 0) || !(h > 0)) return null;
  const [x, y] = toWorld(flat, cx, cy), q = v => raw ? v : Math.round(v * 1e4) / 1e4;
  return { x, y, w, h, r, pts: loc.map(p => [q((p[0] - cx) / w), q((p[1] - cy) / h)]) };
}

// Turn a line drawn with a finger into a new place outline.
function fromStroke(stroke, detail = 0, r = 0) {
  if (stroke.length < 8) return null;
  const s = shapeFrom(calm(stroke), r, detail);
  return s && polyArea(s.pts) >= .12 ? s : null; // less than that is a scribble, not a shape
}

// Join a drawn loop to a place, or cut it away. Gives a ring, or a word saying why not.
function combine(place, stroke, add) {
  if (stroke.length < 4) return 'short';
  const a = ringOf(place), b = clean(calm(stroke, 1)); if (polyArea(b) < 1e-9) return 'short';
  let res; try { res = add ? clipper().union([a], [b]) : clipper().difference([a], [b]); } catch (_) { return 'short'; }
  if (!res.length) return 'all';
  if (add && res.length > 1) return 'apart';
  const ring = biggest(res), change = Math.abs(polyArea(ring) - polyArea(a));
  return change < polyArea(a) * 1e-5 ? (add ? 'inside' : res.some(p => p.length > 1) ? 'hole' : 'missed') : ring;
}

// Pull the edge: points near the finger follow it, further ones follow less.
function pullStart(place, x, y, reach) {
  let ring = ringOf(place), len = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; len += Math.hypot(q[0] - p[0], q[1] - p[1]); });
  reach = Math.min(reach, len * .3); ring = densify(ring, Math.max(reach / 8, len / 700));
  const n = ring.length, at = [0]; for (let i = 1; i <= n; i++) at[i] = at[i - 1] + Math.hypot(ring[i % n][0] - ring[i - 1][0], ring[i % n][1] - ring[i - 1][1]);
  let k = 0, dist = Infinity; ring.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < dist) { dist = d; k = i; } });
  const pull = ring.map((_, i) => { const d = Math.abs(at[i] - at[k]), t = Math.min(d, at[n] - d) / reach; return t < 1 ? (1 - t * t) ** 2 : 0; });
  return { ring, pull, dist };
}
const pullTo = (g, dx, dy) => g.ring.map((p, i) => g.pull[i] ? [p[0] + dx * g.pull[i], p[1] + dy * g.pull[i]] : p);

// ---- colour ----------------------------------------------------------
const hexToRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = c => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2;
  const h = !d ? 0 : M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) * 100 : 0, l * 100];
}
function hslToRgb([h, s, l]) {
  s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map(n => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
}
const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
const isLight = hex => { const [r, g, b] = hexToRgb(hex); return r * .299 + g * .587 + b * .114 > 140; };

// When a place moves, turns or stretches, everything on it comes along.
function carry(from, to, o) {
  if (!isPlaced(o)) return o;
  const [lx, ly] = toLocal(from, o.x, o.y), kx = to.w / from.w, ky = to.h / from.h, k = Math.sqrt(kx * ky);
  const [x, y] = toWorld(to, lx * kx, ly * ky);
  return { ...o, x, y, w: o.w * k, h: o.h * k, r: (o.r || 0) + (to.r || 0) - (from.r || 0) };
}

// Mirror something, seen from the middle of what is picked up (f).
// "image" says whether a picture itself is mirrored, or only where it stands.
function mirror(f, o, sideways, image) {
  let [lx, ly] = toLocal(f, o.x, o.y); if (sideways) lx = -lx; else ly = -ly;
  const [x, y] = toWorld(f, lx, ly), out = { ...o, x, y, r: 2 * (f.r || 0) - (o.r || 0) };
  if (o.t === 'place') { out.pts = o.pts.map(([a, b]) => sideways ? [-a, b] : [a, -b]); if (o.nx != null) sideways ? out.nx = -o.nx : out.ny = -o.ny; }
  else if (image) sideways ? out.fx = !o.fx : out.fy = !o.fy;
  return out;
}

// What a loop drawn on the map catches. Pictures count when their middle is inside;
// a place only when all of it is, so you can circle pictures on an island without taking the island.
function caught(objs, loop) {
  const out = [];
  for (const o of objs.values()) {
    if (o.del || o.lock || !isPlaced(o)) continue;
    if (o.t === 'photo') { if (o.back ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => inPolygon(loop, ...toWorld(o, a * o.w / 2, b * o.h / 2))) : inPolygon(loop, o.x, o.y)) out.push(o.id); }
    else if (o.t === 'place') { const ring = ringOf(o); if (ring.filter(p => inPolygon(loop, ...p)).length >= ring.length * .97) out.push(o.id); }
  }
  return out;
}
// What stands on a picked-up place comes along anyway, so it is not picked twice.
const withoutInner = (objs, ids) => { const set = new Set(ids); return ids.filter(id => { const o = objs.get(id); return !o || !chain(objs, o).some(p => set.has(p.id)); }); };

// ---- merging two devices ------------------------------------------
// Every object carries "up", the moment it last changed. When the phone
// and the computer disagree, the most recent change of that object wins.
function newer(local, incoming) {
  return incoming.filter(o => { const l = local.get(o.id); return !l || o.up > l.up || (o.up === l.up && JSON.stringify(o) > JSON.stringify(l)); });
}
const shardOf = id => 'data/' + id.slice(-1) + '.json'; // objects are spread over 32 small files

// ---- the date a photo was taken, read from inside the JPEG --------
function exifDate(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    while (p < v.byteLength - 10) {
      const mark = v.getUint16(p), len = v.getUint16(p + 2);
      if (mark === 0xffe1 && v.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = v.getUint16(t) === 0x4949;
        const find = (dir, tag) => {
          for (let i = 0, n = v.getUint16(dir, le); i < n; i++) { const e = dir + 2 + i * 12; if (v.getUint16(e, le) === tag) return e; }
        };
        const read = e => { const a = t + v.getUint32(e + 8, le); let s = ''; for (let i = 0; i < 10; i++) s += String.fromCharCode(v.getUint8(a + i)); return s.replace(/:/g, '-'); };
        const ifd = t + v.getUint32(t + 4, le), sub = find(ifd, 0x8769);
        const e = (sub && find(t + v.getUint32(sub + 8, le), 0x9003)) || find(ifd, 0x0132);
        const d = e && read(e);
        return /^(19|20)\d\d-\d\d-\d\d$/.test(d || '') ? d : null;
      }
      if ((mark & 0xff00) !== 0xff00) return null;
      p += 2 + len;
    }
  } catch (_) { }
  return null;
}

// ---- looking things up ----------------------------------------------
function showValue(prop, v) { // a property value as plain text
  if (v == null || v === '') return '';
  if (prop.type === 'check') return v ? 'Yes' : '';
  if (prop.type === 'rating') return '★'.repeat(v);
  return String(v);
}

function matches(objs, props, o, words) { // every word must appear somewhere
  if (!words.length) return true;
  const hay = fold([o.id, o.name, o.form, o.note, ...(o.tags || []), ...chain(objs, o).map(p => p.name), ...props.map(p => showValue(p, (o.props || {})[p.id]))].join(' '));
  return words.every(w => hay.includes(w));
}

const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'untitled';

if (typeof module !== 'undefined') module.exports = { newId, parseTags, chain, descendants, toLocal, toWorld, smooth, placeAt, freeSpot, openSpots, fromStroke, carry, newer, exifDate, matches, slug, inPlace, areaOf, shardOf, shapeFrom, combine, pullStart, pullTo, ringOf, polyArea, clean, mirror, caught, withoutInner, hexToRgb, rgbToHex, rgbToHsl, hslToRgb };
