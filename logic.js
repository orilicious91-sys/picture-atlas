// ---------------------------------------------------------------
// logic.js : the rules of the atlas. No screen, no storage here,
// just functions that take something and give something back.
//
// Everything in the atlas is one "object":
//   a picture  { id:'P-7K3QX', t:'photo', name, parent, x, y, w, h, r, tags, props, ... }
//   a place    { id:'L-9ABCD', t:'place', name, parent, x, y, w, h, r, pts, kind, ... }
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
// into a smooth closed curve (Catmull-Rom) and returns the dense points.
function smooth(pts, steps = 6) {
  const n = pts.length, out = [];
  if (n < 3) return pts.slice();
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  return out;
}

const smoothCache = new WeakMap();
function outline(place) { // smooth outline, remembered so it is computed once
  let s = smoothCache.get(place.pts);
  if (!s) smoothCache.set(place.pts, s = smooth(place.pts));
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

// A place drawn inside an island is cut off at the island's coast,
// so a point only counts when it is inside the parents too.
function inPlace(objs, p, x, y) {
  return inOutline(p, x, y) && chain(objs, p).every(a => a.kind === 'ocean' || !isPlaced(a) || inOutline(a, x, y));
}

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

// Find somewhere free inside a place for a new picture. If the place is
// full, try smaller and smaller sizes: you can always zoom in further.
function freeSpot(objs, place, ar, size = 34) {
  const around = [], rp = radius(place);
  for (const o of objs.values()) if (o.t === 'photo' && !o.del && !o.back && isPlaced(o) && Math.hypot(o.x - place.x, o.y - place.y) < rp + radius(o)) around.push(o);
  size = Math.min(size, Math.sqrt(areaOf(place)) / 3);
  for (let k = 0; k < 14; k++, size *= 0.78) {
    const w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
    const sx = w * 1.14, sy = h * 1.14, spots = [];
    const nx = Math.min(60, Math.ceil(place.w / sx / 2)), ny = Math.min(60, Math.ceil(place.h / sy / 2));
    for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) spots.push([i * sx, j * sy]);
    spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [lx, ly] of spots) {
      const [x, y] = toWorld(place, lx, ly);
      if (around.some(o => Math.abs(o.x - x) < (o.w + w) * 0.53 && Math.abs(o.y - y) < (o.h + h) * 0.53)) continue;
      const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
      if (!corners.every(([a, b]) => inPlace(objs, place, x + a, y + b))) continue;
      const here = placeAt(objs, x, y);
      if (here && here.id === place.id) return { x, y, w, h, r: 0 };
    }
  }
  const w = ar >= 1 ? size : size * ar; // no room at all: the middle, small
  return { x: place.x, y: place.y, w, h: w / ar, r: 0 };
}

// Turn a line drawn with a finger into a place outline.
function fromStroke(stroke) {
  const n = 28, seg = [0], pts = stroke.concat([stroke[0]]);
  for (let i = 1; i < pts.length; i++) seg[i] = seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const total = seg[seg.length - 1];
  if (stroke.length < 8 || !total) return null;
  const ring = [];
  for (let k = 0, i = 1; k < n; k++) {
    const d = total * k / n;
    while (seg[i] < d) i++;
    const t = (d - seg[i - 1]) / (seg[i] - seg[i - 1] || 1);
    ring.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
  }
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
  if (!w || !h || polyArea(ring) < w * h * 0.12) return null; // a scribble, not a shape
  const round = v => Math.round(v * 1e4) / 1e4;
  return { x, y, w, h, r: 0, pts: ring.map(p => [round((p[0] - x) / w), round((p[1] - y) / h)]) };
}

// When a place moves, turns or stretches, everything on it comes along.
function carry(from, to, o) {
  if (!isPlaced(o)) return o;
  const [lx, ly] = toLocal(from, o.x, o.y), kx = to.w / from.w, ky = to.h / from.h, k = Math.sqrt(kx * ky);
  const [x, y] = toWorld(to, lx * kx, ly * ky);
  return { ...o, x, y, w: o.w * k, h: o.h * k, r: (o.r || 0) + (to.r || 0) - (from.r || 0) };
}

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
  const hay = fold([o.id, o.name, o.note, ...(o.tags || []), ...chain(objs, o).map(p => p.name), ...props.map(p => showValue(p, (o.props || {})[p.id]))].join(' '));
  return words.every(w => hay.includes(w));
}

const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'untitled';

if (typeof module !== 'undefined') module.exports = { newId, parseTags, chain, descendants, toLocal, toWorld, smooth, placeAt, freeSpot, fromStroke, carry, newer, exifDate, matches, slug, inPlace, areaOf, shardOf };
