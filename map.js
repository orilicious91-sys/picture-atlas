// ---------------------------------------------------------------
// map.js : draws the canvas you are on and handles fingers, mouse and keyboard.
// It is one <canvas>. View.x, View.y is the point in the middle
// of the screen and View.s is the zoom (screen pixels per map unit).
// ---------------------------------------------------------------
const TAU = Math.PI * 2;
const OLD_BACKGROUND = 'S-BACKG'; // before version 12 there was one background for the whole map
const colourOf = p => isHex(p.color) ? p.color : '#d5e39a', opacityOf = p => p.op ?? 1, hasEdge = p => !!p.edge;
// the white edge of a picture as a part of its shortest side, and whether it throws a shadow
const edgeOf = o => o.shape === 'polaroid' ? o.ew || .06 : o.edge ? o.ew ?? .045 : 0, shadowOf = o => o.sh ?? (!!o.edge || o.shape === 'polaroid');

const SHAPES = { rect: 'Rectangle', round: 'Rounded', polaroid: 'Polaroid', circle: 'Circle', arch: 'Arch', heart: 'Heart', star: 'Star', hex: 'Hexagon', diamond: 'Diamond', drop: 'Drop', cloud: 'Cloud', wave: 'Wave' };

// Shapes you can insert, with their proportions (width / height).
const LANDS = { rect: ['Rectangle', 1.45], square: ['Square', 1], round: ['Rounded', 1.45], circle: ['Circle', 1], oval: ['Oval', 1.5], triangle: ['Triangle', 1.15], diamond: ['Diamond', 1], hex: ['Hexagon', 1.15], star: ['Star', 1.05], heart: ['Heart', 1.08], drop: ['Drop', .78], cloud: ['Cloud', 1.45], arch: ['Arch', .8], wave: ['Wave', 1.5] };

// The same shape as a line of points instead of a drawing: a stand-in for the
// canvas that writes down where the pen goes.
function shapeRing(shape, w, h) {
  const out = [], to = (x, y) => { const l = out[out.length - 1]; if (!l || Math.hypot(l[0] - x, l[1] - y) > 1e-6) out.push([x, y]); };
  const pen = {
    beginPath() { }, closePath() { }, moveTo: to, lineTo: to,
    rect(x, y, a, b) { to(x, y); to(x + a, y); to(x + a, y + b); to(x, y + b); },
    ellipse(x, y, rx, ry, _, a0, a1) { const n = Math.max(8, Math.round(48 * (a1 - a0) / TAU)); for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; to(x + rx * Math.cos(t), y + ry * Math.sin(t)); } },
    roundRect(x, y, a, b, k) { for (const [cx, cy, t] of [[x + a - k, y + k, -TAU / 4], [x + a - k, y + b - k, 0], [x + k, y + b - k, TAU / 4], [x + k, y + k, TAU / 2]]) this.ellipse(cx, cy, k, k, 0, t, t + TAU / 4); },
    bezierCurveTo(a, b, c, d, x, y) { const [px, py] = out[out.length - 1]; for (let i = 1; i <= 14; i++) { const t = i / 14, u = 1 - t; to(u ** 3 * px + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * x, u ** 3 * py + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * y); } }
  };
  shapePath(pen, shape, w, h);
  const a = out[0], b = out[out.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) out.pop();
  return out;
}

// Adds the outline of a shape, w by h, centred on 0,0. Also used for the buttons.
function shapePath(c, shape, w, h) {
  const a = w / 2, b = h / 2, X = v => v * a, Y = v => v * b;
  c.beginPath();
  switch (shape) {
    case 'rect': case 'square': case 'polaroid': c.rect(-a, -b, w, h); return;
    case 'triangle': c.moveTo(0, -b); c.lineTo(a, b); c.lineTo(-a, b); break;
    case 'circle': case 'oval': c.ellipse(0, 0, a, b, 0, 0, TAU); break;
    case 'arch': { const k = Math.min(b * 2, a); c.moveTo(-a, b); c.lineTo(-a, -b + k); c.ellipse(0, -b + k, a, k, 0, Math.PI, TAU); c.lineTo(a, b); break; }
    case 'heart': c.moveTo(0, b); c.bezierCurveTo(X(-.5), Y(.55), X(-1), Y(.15), X(-1), Y(-.38)); c.bezierCurveTo(X(-1), Y(-1.12), X(-.2), Y(-1.2), 0, Y(-.55)); c.bezierCurveTo(X(.2), Y(-1.2), X(1), Y(-1.12), X(1), Y(-.38)); c.bezierCurveTo(X(1), Y(.15), X(.5), Y(.55), 0, b); break;
    case 'star': for (let i = 0; i < 10; i++) { const k = i % 2 ? .52 : 1, t = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(X(Math.cos(t) * k * 1.05), Y(Math.sin(t) * k * 1.05 + .05)); } break;
    case 'hex': for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3; c.lineTo(X(Math.cos(t)), Y(Math.sin(t) * 1.1547)); } break;
    case 'diamond': c.moveTo(0, -b); c.lineTo(a, 0); c.lineTo(0, b); c.lineTo(-a, 0); break;
    case 'drop': c.moveTo(0, -b); c.bezierCurveTo(X(.35), Y(-.45), X(1), Y(-.1), X(1), Y(.32)); c.bezierCurveTo(X(1), Y(.75), X(.5), b, 0, b); c.bezierCurveTo(X(-.5), b, X(-1), Y(.75), X(-1), Y(.32)); c.bezierCurveTo(X(-1), Y(-.1), X(-.35), Y(-.45), 0, -b); break;
    case 'cloud': c.moveTo(X(-.6), Y(.9)); c.bezierCurveTo(X(-1.1), Y(.95), X(-1.12), Y(.05), X(-.68), Y(0)); c.bezierCurveTo(X(-.75), Y(-.7), X(-.25), Y(-.85), X(-.1), Y(-.55)); c.bezierCurveTo(X(.05), Y(-1.2), X(.72), Y(-1.05), X(.62), Y(-.25)); c.bezierCurveTo(X(1.12), Y(-.25), X(1.12), Y(.9), X(.62), Y(.9)); break;
    case 'wave': c.moveTo(-a, Y(-.8)); c.bezierCurveTo(X(-.6), Y(-1.12), X(-.35), Y(-1.05), 0, Y(-.85)); c.bezierCurveTo(X(.35), Y(-.65), X(.6), Y(-.6), a, Y(-.88)); c.lineTo(a, Y(.8)); c.bezierCurveTo(X(.6), Y(1.12), X(.35), Y(1.05), 0, Y(.85)); c.bezierCurveTo(X(-.35), Y(.65), X(-.6), Y(.6), -a, Y(.88)); break;
    default: c.roundRect(-a, -b, w, h, Math.min(w, h) * .12); return;
  }
  c.closePath();
}

// ---- the picture files, loaded only when they are needed --------------
const Pics = {
  micro: new Map(), thumb: new Map(), full: new Map(), busy: new Set(), failed: new Set(),
  // keep the most recently used ones, let the rest go
  touch(map, id, max) { const v = map.get(id); if (v) { map.delete(id); map.set(id, v); } while (map.size > max) { const [k, old] = map.entries().next().value; old.close && old.close(); map.delete(k); } return v; },
  drop(id) { for (const m of [this.micro, this.thumb, this.full]) m.delete(id); this.failed.delete(id); this.failed.delete(id + 'full'); },
  want(id, big) {
    const key = id + (big ? 'full' : '');
    const link = !S.have.has(id) && linkOf(S.objs.get(id)); // shown from its website: see "from a URL" in app.js
    if (this.busy.has(key) || this.failed.has(key) || !(S.have.has(id) || link) || this.busy.size > 8) return;
    this.busy.add(key);
    (async () => {
      if (link) {
        const img = await loadUrl(link), small = max => { const c = document.createElement('canvas'), k = Math.min(1, max / Math.max(img.width, img.height)); c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c; };
        if (big) this.full.set(id, img); else { this.thumb.set(id, small(360)); this.micro.set(id, small(56)); }
        return;
      }
      const row = await dbGet('img', id);
      const blob = big ? row.full : row.thumb;
      const img = blob.type === 'image/svg+xml' ? await loadImg(blob) : await createImageBitmap(blob);
      (big ? this.full : this.thumb).set(id, img);
      if (!big && !this.micro.has(id)) {
        const c = document.createElement('canvas'), k = 56 / Math.max(img.width, img.height);
        c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        this.micro.set(id, c);
      }
    })().catch(() => this.failed.add(key)).finally(() => { this.busy.delete(key); MapView.redraw(); });
  },
  // the best version for this size on screen
  pick(id, px) {
    if (px > 420) { const f = this.touch(this.full, id, 14); if (f) return f; this.want(id, true); }
    if (px > 64 || !this.micro.has(id)) { const t = this.touch(this.thumb, id, 260); if (t) return t; this.want(id, false); }
    return this.micro.get(id);
  }
};
const linkOf = o => /^https?:\/\//i.test(o?.link || '') ? o.link : null;
function loadUrl(url, ms = 25000) {
  return new Promise((ok, no) => { const i = new Image(), t = setTimeout(() => { i.src = ''; no(new Error('slow')); }, ms); i.referrerPolicy = 'no-referrer'; i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); no(new Error('no picture')); }; i.src = url; });
}
addEventListener('online', () => { Pics.failed.clear(); MapView.redraw(); }); // try again when the internet is back
function loadImg(blob) {
  return new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
}

// ---- the map itself ---------------------------------------------------
const MapView = (() => {
  const canvas = document.getElementById('map'), c = canvas.getContext('2d');
  const View = Object.assign({ x: 455, y: 360, s: 1 }, setting.get('view.' + World.key, {}));
  let W = 0, H = 0, dpr = 1, queued = false, mode = 'explore', drawing = null, tween = 0;
  let sels = [];          // the IDs picked up right now, usually one
  let several = false;    // tapping adds and removes pictures
  let byHold = false;     // picked up by holding, so a tap elsewhere puts everything back to Explore
  let turnLock = setting.get('turnLock', false), refW = 1;
  const temp = new Map(); // positions while something is being dragged, before they are saved
  const cb = {};          // what the rest of the app wants to hear about
  // The name of a place can be picked up too. Its ID is N: and the ID of the place.
  const NAME = 'N:', isName = id => id.startsWith(NAME), nameBox = new Map();
  const nameObj = id => { const p = get(id.slice(2)), b = nameBox.get(id.slice(2)); return p && b ? { id, t: 'name', ...b, w0: b.w } : null; };
  const look = id => isName(id) ? nameObj(id) : get(id);
  const at = id => temp.get(id) || look(id);
  const all = t => liveOn(t).map(o => temp.get(o.id) || o).filter(isPlaced);
  const TOP = 114; // the search box and the path cover this much
  const S_MIN = .02, S_MAX = 400;

  const toScreen = (x, y) => [(x - View.x) * View.s + W / 2, (y - View.y) * View.s + H / 2];
  const toMap = (px, py) => [(px - W / 2) / View.s + View.x, (py - H / 2) / View.s + View.y];
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };

  // move the pen so that 0,0 is the centre of an object
  function pen(o) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.translate(...toScreen(o.x, o.y)); c.rotate(o.r || 0); c.scale(View.s, View.s); }
  function coast(p) { c.beginPath(); for (const [x, y] of outline(p)) c.lineTo(x * p.w, y * p.h); c.closePath(); }
  const onScreen = o => { const [x, y] = toScreen(o.x, o.y), r = radius(o) * View.s + 40; return x > -r && y > -r && x < W + r && y < H + r; };

  // ---- the background: one plain colour, yours ----------------------------
  let tryColour = null; // while the sliders move, before it is saved
  function ground(saved) {
    const mine = (!saved && tryColour) || World.record().bg?.color || S.objs.get(OLD_BACKGROUND)?.color;
    return isHex(mine) ? mine : document.documentElement.dataset.dark === '1' ? '#14202b' : '#eef1f4';
  }
  const ink = a => isLight(ground()) ? `rgba(11,42,58,${a})` : `rgba(255,255,255,${a})`; // a line that shows on it
  let tryAt = null; // { x, y, z } while the background picture is being repositioned
  // Where the background picture lies, in pixels of the canvas. bg.x and bg.y say which part you see (0 = its left or top edge,
  // 1 = its right or bottom edge, a half = the middle), so the same choice works on a tall phone and on a wide screen. bg.z makes it bigger.
  function backAt(v = tryAt) {
    const bg = World.record().bg, z = v?.z ?? bg?.z ?? 1, img = bg?.pic && get(bg.pic) && Pics.pick(bg.pic, 1000 * z); if (!img) return null;
    const k = Math.max(canvas.width / img.width, canvas.height / img.height) * z, w = img.width * k, h = img.height * k;
    return { img, w, h, x: (canvas.width - w) * (v?.x ?? bg.x ?? .5), y: (canvas.height - h) * (v?.y ?? bg.y ?? .5) };
  }
  let tryBack = null; // the strength of the background picture while its slider moves
  function drawBackground() {
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = ground(); c.fillRect(0, 0, canvas.width, canvas.height);
    const b = backAt(); if (!b) return; // a picture behind everything, always filling the screen
    c.globalAlpha = tryBack ?? World.record().bg.po ?? 1; c.drawImage(b.img, b.x, b.y, b.w, b.h); c.globalAlpha = 1;
  }

  let tryFill = null; // the colour being tried on some places, before it is saved
  function drawPlace(p, objs) {
    const t = tryFill?.ids.has(p.id) ? tryFill : null, fill = t ? t.color : colourOf(p), op = t ? t.op : opacityOf(p);
    c.save();
    for (const a of cutters(objs, p).map(a => at(a.id))) { pen(a); coast(a); c.clip(); }
    pen(p); coast(p); c.fillStyle = fill;
    if (op) { c.globalAlpha = op; c.fill(); c.globalAlpha = 1; }
    if (p.portal && p.cover) { // a portal shows its cover picture, cut to its shape
      const img = Pics.pick(p.cover, Math.max(p.w, p.h) * View.s * Math.min(dpr, 1.5));
      if (img) {
        c.save(); c.clip(); const k = Math.max(p.w / img.width, p.h / img.height), w = img.width * k, h = img.height * k; c.drawImage(img, -w / 2, -h / 2, w, h);
        if (p.nx == null && !p.nn) { const g = c.createLinearGradient(0, 0, 0, p.h / 2); g.addColorStop(0, 'rgba(6,20,32,0)'); g.addColorStop(1, 'rgba(6,20,32,.62)'); c.fillStyle = g; c.fillRect(-p.w / 2, 0, p.w, p.h / 2); } c.restore();
      }
    }
    if (hasEdge(p)) { c.clip(); c.lineJoin = 'round'; c.strokeStyle = rgbToHex(hexToRgb(fill).map(v => v * .72)); c.lineWidth = Math.max(Math.min(p.w, p.h) * .03, 3 / View.s); c.stroke(); }
    c.restore();
  }

  let tryEdge = null; // { refs, ew } while the slider moves
  function drawPhoto(o) {
    const px = Math.max(o.w, o.h) * View.s;
    if (px < 3) { // far away: just a speck
      const [x, y] = toScreen(o.x, o.y); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.beginPath(); c.arc(x, y, clamp(px / 2, 1.4, 3.2), 0, TAU); c.fillStyle = o.col || '#fff'; c.fill(); return;
    }
    pen(o); c.lineJoin = 'round';
    // A picture is shown exactly as it is. Only the white edge, the shadow or the Polaroid shape adds anything around it.
    const m = Math.min(o.w, o.h), shape = o.shape || 'round', own = tryEdge?.refs.has(o.ref || o.id) ? tryEdge.ew : edgeOf(o), b = !o.back && shape !== 'polaroid' ? m * own : 0;
    const frame = grow => {
      if (shape === 'polaroid') { const e = m * (own || .06) + grow; c.beginPath(); c.rect(-o.w / 2 - e, -o.h / 2 - e, o.w + 2 * e, o.h + 2 * e + m * .16); }
      else shapePath(c, shape, o.w, o.h);
    };
    if (shadowOf(o) && !o.back && px > 16) { // the shadow it throws on the background, always falling the same way
      c.save(); c.fillStyle = c.strokeStyle = 'rgba(4,30,48,.24)'; c.lineWidth = b * 2;
      if (px > 44) { // drawn far outside the screen, so only its soft shadow is seen
        const k = View.s * dpr, far = 3e4; c.setTransform(dpr, 0, 0, dpr, 0, 0); const [x, y] = toScreen(o.x, o.y); c.translate(x - far / dpr, y); c.rotate(o.r || 0); c.scale(View.s, View.s);
        c.shadowColor = 'rgba(4,20,34,.5)'; c.shadowBlur = m * .11 * k; c.shadowOffsetX = far + m * .025 * k; c.shadowOffsetY = m * .055 * k; c.fillStyle = c.strokeStyle = '#000';
      } else c.translate(m * .03, m * .05);
      frame(0); c.fill(); if (b) c.stroke(); c.restore();
    }
    if (shape === 'polaroid') { frame(0); c.fillStyle = '#fff'; c.fill(); }
    else if (b) { frame(0); c.strokeStyle = '#fff'; c.lineWidth = b * 2; c.stroke(); }
    c.save(); shapePath(c, shape, o.w, o.h); c.clip();
    const film = o.video && cb.film ? cb.film(o.ref || o.id) : null; // it is playing here: draw the moment it is at
    const img = film || Pics.pick(o.ref || o.id, px * Math.min(dpr, 1.5)), iw = film ? film.videoWidth : img?.width, ih = film ? film.videoHeight : img?.height;
    if (o.fx || o.fy) c.scale(o.fx ? -1 : 1, o.fy ? -1 : 1); // mirrored
    if (img) {
      if (o.fit === 'crop') { const ia = iw / ih, oa = o.w / o.h, w = ia > oa ? o.h * ia : o.w, h = ia > oa ? o.h : o.w / ia; c.drawImage(img, -w / 2, -h / 2, w, h); }
      else c.drawImage(img, -o.w / 2, -o.h / 2, o.w, o.h);
    } else { c.fillStyle = o.col || '#cfe3ea'; c.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); }
    c.restore();
    if (o.video && px > 34 && !(film && !film.paused)) { // a video: its first image, with a play sign
      const r = clamp(m * .17, 7 / View.s, 34 / View.s); pen(o); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = 'rgba(8,18,28,.62)'; c.fill();
      c.beginPath(); c.moveTo(-r * .3, -r * .45); c.lineTo(r * .5, 0); c.lineTo(-r * .3, r * .45); c.closePath(); c.fillStyle = '#fff'; c.fill();
    }
  }

  // Names appear when a place is big enough to read and fade out as you
  // zoom in, giving way to the pictures.
  let labelSpot = new Map();
  // the best spot for a name: well inside the place, away from its pictures and smaller places
  function anchor(p, kids, pics) {
    const ups = cutters(sceneObjs(), p).map(u => at(u.id));
    const key = [p.w, p.h, p.r || 0, ...[...ups, ...kids, ...pics].flatMap(k => [k.x - p.x, k.y - p.y, k.w])].map(v => Math.round(v * 4)).join();
    const a = labelSpot.get(p.id); if (a && a.key === key && a.pts === p.pts) return a.at;
    const poly = outline(p), m = Math.sqrt(p.w * p.h), lw = m * .036 * p.name.length, lh = m * .1; let best = [0, 0], score = -Infinity;
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
      const x = i / 20, y = j / 20; if (!inPolygon(poly, x, y)) continue;
      const [wx, wy] = toWorld(p, x * p.w, y * p.h); if (!ups.every(u => inOutline(u, wx, wy))) continue;
      let d = Infinity; for (const [u, v] of poly) d = Math.min(d, Math.hypot((u - x) * p.w * .6, (v - y) * p.h));
      d -= Math.abs(x) * p.w * .1 + Math.abs(y) * p.h * .1;
      for (const o of pics) { const ox = Math.min(wx + lw, o.x + o.w / 2) - Math.max(wx - lw, o.x - o.w / 2), oy = Math.min(wy + lh, o.y + o.h / 2) - Math.max(wy - lh, o.y - o.h / 2); if (ox > 0 && oy > 0) d -= m * .02 + ox * oy / m * 3; }
      for (const k of kids) for (const t of [-1, -.5, 0, .5, 1]) if (inOutline(k, wx + lw * t, wy)) d -= m * .07;
      if (d > score) { score = d; best = [x, y]; }
    }
    labelSpot.set(p.id, { key, at: best, pts: p.pts }); return best;
  }
  // the icon or emoji in front of a name, drawn once and kept
  const marks = new Map();
  function markOf(v, light) {
    const key = v + (light ? 1 : 0); if (marks.has(key)) return marks.get(key); let done = null;
    if (v.startsWith('i:')) {
      const d = SYMBOLS[v.slice(2)]; if (d) { const i = new Image(); i.onload = () => { marks.set(key, i); redraw(); }; i.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="-2 -2 28 28" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${light ? 'rgba(10,16,30,.7)' : 'rgba(255,255,255,.92)'}" stroke-width="5.5">${d}</g><g stroke="${light ? '#fff' : '#0b2a3a'}" stroke-width="2.3">${d}</g></svg>`); }
    } else { done = document.createElement('canvas'); done.width = done.height = 144; const x = done.getContext('2d'); x.font = '112px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = light ? '#fff' : '#0b2a3a'; x.fillText(v, 72, 78); }
    marks.set(key, done); return done;
  }
  const said = p => p.link ? p.name + ' ↗' : p.name; // a shortcut is marked with an arrow
  function drawLabels(places, objs, counts) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const used = [], view = Math.min(W, H);
    for (const p of places) {
      const size = Math.sqrt(p.w * p.h) * View.s, deep = !p.portal, kids = places.filter(k => k.parent === p.id);
      const gone = p.portal ? [2.2, 3] : [1.25, 1.9];
      let a = clamp((size - 34) / 20, 0, 1) * (1 - clamp((size / view - gone[0]) / (gone[1] - gone[0]), 0, 1));
      const nid = NAME + p.id, mine = sels.includes(nid), moving = temp.get(nid); if (mine) a = 1; // a name you hold never fades
      if (p.nn || !p.name || a <= .02 || !onScreen(p) || (mode === 'shape' && p.id === shaping.id)) { nameBox.delete(p.id); continue; }
      const [ax, ay] = p.nx != null ? [p.nx, p.ny] : p.nameAt || anchor(p, kids, onPlace.get(p.id) || []), where = moving ? [moving.x, moving.y] : toWorld(p, ax * p.w, ay * p.h), [x, y] = toScreen(...where);
      // a name does not show through something lying on top of its place
      if (!mine && places.some((q, j) => j > places.indexOf(p) && opacityOf(q) > .5 && inPlace(objs, q, ...where) && !chain(objs, q).some(u => u.id === p.id))) { nameBox.delete(p.id); continue; }
      const grow = (p.nk || 1) * (moving ? moving.w / moving.w0 : 1), turn = moving ? moving.r : p.nr || 0;
      let fs = (deep ? clamp(size * .12, 13, 21) : clamp(size * .135, 14, 30)) * grow;
      c.font = `italic 600 ${fs}px Fraunces, Georgia, serif`;
      const room = p.w * View.s * .9, long = c.measureText(said(p)).width + (p.icon ? fs * 1.35 : 0); if (p.portal && long > room) { fs = Math.max(11, fs * room / long); c.font = `italic 600 ${fs}px Fraunces, Georgia, serif`; } // a long name stays inside its portal
      const lead = p.icon ? fs * 1.35 : 0, w = c.measureText(said(p)).width + lead, n = counts.get(p.id) || 0, box = [x - w / 2 - 6, y - fs * .7, w + 12, fs * (n ? 2.1 : 1.4)];
      if (!mine && p.nx == null && used.some(u => box[0] < u[0] + u[2] && u[0] < box[0] + box[2] && box[1] < u[1] + u[3] && u[1] < box[1] + box[3])) { nameBox.delete(p.id); continue; }
      if (p.toTag) nameBox.delete(p.id); // the name of a shortcut belongs to the tag, so it is not picked up here
      else if (!moving) nameBox.set(p.id, { x: where[0], y: where[1], w: w / View.s, h: fs * 1.2 / View.s, r: turn });
      used.push(box); c.globalAlpha = a;
      const light = (p.portal && p.cover) || !isLight(opacityOf(p) < .4 ? ground() : tryFill?.ids.has(p.id) ? tryFill.color : colourOf(p));
      c.save(); c.translate(x, y); c.rotate(turn);
      c.strokeStyle = light ? 'rgba(10,16,30,.7)' : 'rgba(255,255,255,.92)'; c.fillStyle = light ? '#fff' : '#0b2a3a';
      c.lineWidth = Math.min(5, fs * .3); c.strokeText(said(p), lead / 2, 0); c.fillText(said(p), lead / 2, 0);
      const sign = p.icon && markOf(p.icon, light); if (sign) c.drawImage(sign, -w / 2 - fs * .05, -fs * .64, fs * 1.2, fs * 1.2);
      if (n && size > (p.portal ? 110 : 90)) { c.font = `600 ${12 * Math.max(1, Math.min(grow, 1.6))}px Figtree, system-ui, sans-serif`; const t = n === 1 ? '1 picture' : n + ' pictures'; c.lineWidth = 4; c.strokeText(t, 0, fs * .95); c.fillText(t, 0, fs * .95); }
      c.restore(); c.globalAlpha = 1;
    }
  }

  // ---- what is picked up -------------------------------------------------
  // Several things behave as one: an invisible box "G" around them.
  const GROUP = 'G';
  function subject(saved) {
    const l = sels.map(saved ? look : at).filter(o => o && isPlaced(o));
    if (!l.length) return null; if (l.length === 1) return l[0];
    if (!saved && temp.has(GROUP)) return temp.get(GROUP);
    const [x0, y0, x1, y1] = box(l); return { id: GROUP, t: 'group', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, r: 0 };
  }
  const locked = () => sels.some(id => get(id)?.lock);

  // Only dots, no box: the picture itself stays clean.
  function handles(o) {
    const s = View.s, hw = Math.max(o.w * s / 2 + 10, 46), hh = Math.max(o.h * s / 2 + 10, 46), [cx, cy] = toScreen(o.x, o.y), co = Math.cos(o.r || 0), si = Math.sin(o.r || 0);
    const P = (x, y) => [cx + x * co - y * si, cy + x * si + y * co];
    return { hw, hh, tl: P(-hw, -hh), tr: P(hw, -hh), br: P(hw, hh), bl: P(-hw, hh), n: P(0, -hh), s: P(0, hh), w: P(-hw, 0), e: P(hw, 0), rot: P(0, -hh - 36) };
  }
  const dotsFor = o => ['tl', 'tr', 'br', 'bl', ...(o.t === 'group' || o.t === 'name' ? [] : ['n', 's', 'w', 'e']), ...(turnLock ? [] : ['rot'])];
  function drawHandles(o) {
    const h = handles(o); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const k of dotsFor(o)) {
      c.beginPath();
      if ('nswe'.includes(k)) { c.save(); c.translate(...h[k]); c.rotate((o.r || 0) + (k === 'w' || k === 'e' ? Math.PI / 2 : 0)); c.roundRect(-9, -3.5, 18, 7, 3.5); c.restore(); }
      else c.arc(...h[k], k === 'rot' ? 12 : 7.5, 0, TAU);
      c.fillStyle = '#fff'; c.fill(); c.strokeStyle = 'rgba(4,30,48,.45)'; c.lineWidth = 1; c.stroke();
    }
    if (turnLock) return;
    const [x, y] = h.rot; c.strokeStyle = '#0a4c74'; c.lineWidth = 1.8; c.beginPath(); c.arc(x, y, 5.4, -.4, 4.4); c.stroke(); c.beginPath(); c.moveTo(x + 1.6, y - 5); c.lineTo(x + 5.8, y - 1.8); c.lineTo(x + 6.2, y - 6.4); c.stroke();
  }
  function drawTicks() { // what is in the group
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const o of sels.map(at)) { if (!o) continue; const [x, y] = toScreen(o.x, o.y); c.beginPath(); c.arc(x, y, 12, 0, TAU); c.fillStyle = '#ff6a4d'; c.fill(); c.strokeStyle = '#1b0a05'; c.lineWidth = 2.4; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - 5, y); c.lineTo(x - 1.4, y + 3.8); c.lineTo(x + 5.2, y - 4); c.stroke(); }
  }

  // ---- shaping a place -----------------------------------------------------
  const shaping = { id: null, tool: 'pull', reach: setting.get('reach', 70), at: null };
  function drawShaping() { // a thin dashed guide, only while you are shaping
    const o = at(shaping.id); if (!o) return;
    pen(o); coast(o); c.setLineDash([6 / View.s, 5 / View.s]); c.lineWidth = 1.5 / View.s; c.strokeStyle = ink(.8); c.stroke(); c.setLineDash([]);
    if (shaping.at && shaping.tool === 'pull') { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.beginPath(); c.arc(...shaping.at, shaping.reach, 0, TAU); c.strokeStyle = ink(.35); c.lineWidth = 1.5; c.stroke(); c.beginPath(); c.arc(...shaping.at, 6, 0, TAU); c.fillStyle = '#ff6a4d'; c.fill(); }
  }
  // Save a new outline.
  async function reshape(id, g) {
    const old = get(id); if (!old || !g) return;
    const now = { ...old, ...g };
    if (old.nx != null) { const [lx, ly] = toLocal(g, ...toWorld(old, old.nx * old.w, old.ny * old.h)); now.nx = lx / g.w; now.ny = ly / g.h; } // a name you placed yourself stays there
    const out = [now];
    const done = save(out); temp.clear(); redraw(); await done;
  }
  const WHY = { short: 'Draw a longer line', apart: 'Your line has to touch the shape', inside: 'That is already part of it. Draw past the edge', hole: 'Start and end the cut outside the edge', missed: 'Your line has to cross the shape', all: 'That would remove the whole shape. Use Delete for that' };
  function strokeDone(line) {
    const o = get(shaping.id), fine = .7 / View.s; if (!o || !line) return;
    if (shaping.tool === 'redraw') { const g = fromStroke(line, fine, o.r || 0); return g ? reshape(o.id, { ...g, cor: false, form: null }) : cb.toast('Draw the whole outline in one closed loop', false); }
    const ring = combine(o, line, shaping.tool === 'add');
    if (typeof ring === 'string') return cb.toast(WHY[ring], false);
    return reshape(o.id, shapeFrom(ring, o.r || 0, fine));
  }

  // a ready-made shape in the middle of the screen, or in place of an outline you already have
  function landShape(kind, old) {
    const k = LANDS[kind][1]; let w, h, x, y, r = 0;
    if (old) { const a = Math.sqrt(old.w * old.h * k); w = a; h = a / k; ({ x, y } = old); r = old.r || 0; }
    else {
      const low = Math.max(128, cb.deck ? cb.deck() + 34 : 0), room = Math.max(120, H - TOP - low), s = Math.min(W * .5, room * .6) / View.s; w = k >= 1 ? s : s * k; h = k >= 1 ? s / k : s;
      [x, y] = toMap(W / 2, TOP + room / 2);
      while (liveOn('place').some(o => isPlaced(o) && Math.hypot(o.x - x, o.y - y) < w * .04)) { x += w * .1; y += w * .1; } // not exactly on top of the last one
    }
    const flat = { x, y, r };
    return { ...shapeFrom(shapeRing(kind, w, h).map(([a, b]) => toWorld(flat, a, b)), r), cor: true, form: LANDS[kind][0] };
  }

  // the two lines, with their marks, when pictures are spread over two properties
  function drawAxes(a, words) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const [x0, y0] = toScreen(-50, a.h + 50), [x1, y1] = toScreen(a.w + 50, -50), left = clamp(x0, 14, W - 60), low = clamp(y0, TOP + 40, H - Math.max(110, (cb.deck ? cb.deck() : 0) + 56));
    if (!words) { c.strokeStyle = ink(.12); c.lineWidth = 1; c.beginPath(); for (const [u] of a.x?.marks || []) { const x = toScreen(u * a.w, 0)[0]; c.moveTo(x, y1); c.lineTo(x, low); } for (const [v] of a.y?.marks || []) { const y = toScreen(0, (1 - v) * a.h)[1]; c.moveTo(left, y); c.lineTo(x1, y); } c.stroke();
    c.strokeStyle = ink(.7); c.lineWidth = 2; c.beginPath(); if (a.y) { c.moveTo(left, y1); c.lineTo(left, low); } if (a.x) { c.moveTo(left, low); c.lineTo(x1, low); } c.stroke(); return; } // first the lines, and the words on top of the pictures
    c.textBaseline = 'middle'; c.lineJoin = 'round';
    const say = (t, x, y, bold) => { c.font = `${bold ? 700 : 600} ${bold ? 15 : 13}px Figtree, system-ui, sans-serif`; c.strokeStyle = ground(); c.lineWidth = 5; c.strokeText(t, x, y); c.fillStyle = ink(bold ? 1 : .8); c.fillText(t, x, y); };
    let last = -1e9; c.textAlign = 'center'; for (const [u, t] of a.x?.marks || []) { const x = toScreen(u * a.w, 0)[0]; if (x > 10 && x < W - 10 && x - last > 14 + t.length * 7) { say(t, x, low + 15); last = x; } }
    c.textAlign = 'left'; for (const [v, t] of a.y?.marks || []) { const y = toScreen(0, (1 - v) * a.h)[1]; if (y > TOP && y < low - 8) say(t, left + 7, y); }
    if (a.y) say(a.y.name + ' ↑', left + 7, Math.max(y1, TOP + 6), true); if (a.x) { c.textAlign = 'right'; say(a.x.name + ' →', Math.min(x1, W - 70), low + 34, true); }
  }

  let shown = [], shownPlaces = [], counts = new Map(), onPlace = new Map(), stale = true;
  const byDepth = objs => (a, b) => chain(objs, a).length - chain(objs, b).length || (a.z || 0) - (b.z || 0) || areaOf(b) - areaOf(a);
  function draw() {
    if (!W) return;
    const objs = sceneObjs();
    if (stale) { // recount only when something changed
      shownPlaces = liveOn('place').filter(isPlaced).sort(byDepth(objs)).map(o => o.id);
      shown = liveOn('photo').filter(isPlaced).sort((a, b) => (b.back ? 1 : 0) - (a.back ? 1 : 0) || (a.z || 0) - (b.z || 0) || a.up - b.up).map(o => o.id);
      counts = new Map(liveOn('place').map(p => [p.id, p.count])); onPlace = new Map(); for (const id of shown) { const o = get(id); if (o.parent && !o.back) { const l = onPlace.get(o.parent) || []; if (l.push(o) <= 60) onPlace.set(o.parent, l); } }
      stale = false;
    }
    drawBackground(); if (World.axes) drawAxes(World.axes);
    const pics = shown.map(at).filter(o => o && onScreen(o)), places = shownPlaces.map(at).filter(Boolean);
    for (const o of pics) if (o.back) drawPhoto(o);
    for (const p of places) if (onScreen(p)) drawPlace(p, objs);
    for (const o of pics) if (!o.back) drawPhoto(o);
    const close = looking && cb.front?.(), one = close && pics.find(o => o.id === close); if (one) drawPhoto(one); // the picture you zoomed in on is never covered by another
    drawLabels(places, objs, counts);
    if (World.axes) drawAxes(World.axes, true);
    if (drawing?.length) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.beginPath(); drawing.forEach(p => c.lineTo(...toScreen(...p))); if (act?.kind === 'loop') c.setLineDash([7, 6]); c.fillStyle = mode === 'shape' && shaping.tool === 'cut' ? 'rgba(255,106,77,.35)' : 'rgba(255,255,255,.35)'; c.fill(); c.strokeStyle = '#ff6a4d'; c.lineWidth = 2.5; c.lineCap = 'round'; c.stroke(); c.setLineDash([]); }
    if (mode === 'shape') drawShaping();
    if (mode === 'arrange' && sels.length && !(act && act.kind !== 'pan' && act.kind !== 'zoom' && temp.size)) { // hidden while you are moving something
      if (sels.length > 1 || several) drawTicks();
      const o = subject(); if (o && !locked()) drawHandles(o);
    }
  }

  // ---- moving around ---------------------------------------------------
  let saveT;
  function moved() { clearTimeout(saveT); saveT = setTimeout(() => setting.set('view.' + World.key, { x: View.x, y: View.y, s: View.s }), 400); redraw(); cb.move && cb.move(); }
  function zoomAt(px, py, f) {
    const s = clamp(View.s * f, S_MIN, S_MAX), [mx, my] = toMap(px, py);
    View.x = mx - (px - W / 2) / s; View.y = my - (py - H / 2) / s; View.s = s; moved();
  }
  function flyTo(t, quick) {
    cancelAnimationFrame(tween);
    if (quick || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(View, t); return moved(); }
    const f = { ...View }, t0 = performance.now(), zf = Math.log(f.s), zt = Math.log(t.s);
    const step = now => {
      let k = clamp((now - t0) / 700, 0, 1); k = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      const s = Math.exp(zf + (zt - zf) * k), m = Math.abs(zt - zf) < .01 ? k : (1 / f.s - 1 / s) / (1 / f.s - 1 / t.s); // steady glide while zooming
      View.s = s; View.x = f.x + (t.x - f.x) * m; View.y = f.y + (t.y - f.y) * m; moved();
      if (k < 1) tween = requestAnimationFrame(step); else { Object.assign(View, t); moved(); }
    };
    tween = requestAnimationFrame(step);
  }
  function box(list) {
    let a = [Infinity, Infinity, -Infinity, -Infinity];
    for (const o of list) { const co = Math.abs(Math.cos(o.r || 0)), si = Math.abs(Math.sin(o.r || 0)), w = (o.w * co + o.h * si) / 2, h = (o.w * si + o.h * co) / 2; a = [Math.min(a[0], o.x - w), Math.min(a[1], o.y - h), Math.max(a[2], o.x + w), Math.max(a[3], o.y + h)]; }
    return a;
  }
  function show(list, fill = .8, quick) {
    list = list.filter(o => o && isPlaced(o)); if (!list.length || !W) return;
    const [x0, y0, x1, y1] = box(list);
    const top = TOP, low = Math.max(128, (cb.deck ? cb.deck() : 0) + 34), room = Math.max(120, H - top - low); // the search box and the buttons cover the edges
    const s = clamp(Math.min(W * fill / (x1 - x0), room * Math.min(1, fill * 1.12) / (y1 - y0)), S_MIN, S_MAX);
    flyTo({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 + (low - top) / 2 / s, s }, quick);
  }
  // slide the map so the buttons do not cover what is picked up
  function reveal() {
    const l = sels.map(at).filter(Boolean); if (!l.length || !cb.deck) return;
    const [, y0, , y1] = box(l), up = (y1 - View.y) * View.s + H / 2 - (H - cb.deck() - 34), room = (y0 - View.y) * View.s + H / 2 - TOP - 8, d = Math.min(up, room);
    if (d > 4) flyTo({ x: View.x, y: View.y + d / View.s, s: View.s });
  }
  const showAll = quick => { const a = World.axes; if (a) return show([{ x: a.w / 2, y: a.h / 2, w: a.w + 160, h: a.h + 170, r: 0 }], .98, quick); const l = [...liveOn('place'), ...liveOn('photo')].filter(isPlaced); l.length ? show(l, .86, quick) : flyTo({ x: 0, y: 0, s: 1 }, quick); };

  // ---- fingers and mouse -------------------------------------------------
  function hitPhoto(px, py, exact) { // a near miss counts too, unless exact
    const [x, y] = toMap(px, py);
    for (const slack of exact ? [0] : [0, 8 / View.s]) for (let i = shown.length - 1; i >= 0; i--) {
      const o = at(shown[i]); if (!o || (o.back && !(mode === 'arrange' && sels.includes(o.id)))) continue;
      const [lx, ly] = toLocal(o, x, y);
      if (Math.abs(lx) <= o.w / 2 + slack && Math.abs(ly) <= o.h / 2 + slack) return o;
    }
    return null;
  }
  const hitPlace = (px, py) => placeAt(sceneObjs(), ...toMap(px, py));
  function hitBack(px, py) { const q = toMap(px, py); for (let i = shown.length - 1; i >= 0; i--) { const o = get(shown[i]); if (o?.back) { const [lx, ly] = toLocal(o, ...q); if (Math.abs(lx) <= o.w / 2 && Math.abs(ly) <= o.h / 2) return o; } } return null; }
  const hitAny = (px, py) => hitPhoto(px, py) || hitPlace(px, py) || hitBack(px, py); // everything can be picked up
  function hitHandle(px, py) {
    const o = mode === 'arrange' && !locked() && subject(); if (!o) return null;
    const h = handles(o); let best = null, bd = 22;
    for (const k of dotsFor(o)) { const d = Math.hypot(h[k][0] - px, h[k][1] - py) + ('nswe'.includes(k) ? 3 : 0); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  // on the picked-up picture, or close around it (tiny pictures would be impossible to pinch otherwise)
  function nearSel(px, py, slack = 0) {
    const o = mode === 'arrange' && !locked() && subject(); if (!o) return false;
    const h = handles(o), [cx, cy] = toScreen(o.x, o.y), co = Math.cos(o.r || 0), si = Math.sin(o.r || 0), dx = px - cx, dy = py - cy;
    return Math.abs(dx * co + dy * si) <= h.hw + slack && Math.abs(-dx * si + dy * co) <= h.hh + slack;
  }

  const fingers = new Map(); let act = null, travel = 0, lastTap = null, trail = [], holdT, nudT;
  const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  // put the object (and all it carries) in a temporary new position
  function preview(to) {
    const from = act.base;
    if (to.t !== 'place') { const z = Math.max(1, .05 / Math.min(to.w, to.h)); to.w *= z; to.h *= z; }
    temp.clear(); temp.set(to.id, to);
    for (const k of act.inside) { const o = get(k.id); if (o) temp.set(o.id, carry(from, to, o)); }
    redraw(); cb.live && cb.live();
  }
  // what comes along: everything in the group, and whatever stands on its places
  function carried(base) {
    const out = new Map();
    for (const o of base.t === 'group' ? sels.map(get) : [base]) { if (!o) continue; if (base.t === 'group') out.set(o.id, o); if (o.t === 'place') for (const k of descendants(sceneObjs(), o.id)) out.set(k.id, k); }
    return [...out.values()];
  }
  function grab(kind, p) {
    const now = subject(), base = subject(true);
    act = { kind, from: now, base, p, inside: carried(base) };
  }
  async function drop() {
    if (!temp.size) return;
    if (act.base.t === 'name') { // a name: remember where it stands on its place, how big and how tilted
      const o = temp.get(act.base.id), p = get(o.id.slice(2)); temp.clear(); if (!p) return;
      const [lx, ly] = toLocal(p, o.x, o.y); nameBox.set(p.id, { x: o.x, y: o.y, w: o.w, h: o.h, r: o.r });
      return save([{ ...p, nx: lx / p.w, ny: ly / p.h, nk: (p.nk || 1) * o.w / o.w0, nr: o.r }]);
    }
    const all = [...temp.values()].filter(o => o.id !== GROUP).map(o => ({ ...o, up: undefined })), mapNow = new Map(sceneObjs()); for (const o of all) mapNow.set(o.id, o);
    const { list, words, undo, after } = World.drop(all, sels, mapNow), done = save(list); temp.clear(); redraw(); // the new version is in memory at once
    const went = new Map(list.filter(o => o.ref).map(o => [o.id, o.ref + '@' + (o.parent || World.id)])), held = sels.map(id => get(isName(id) ? id.slice(2) : id) ? id : went.get(id)).filter(id => id && get(isName(id) ? id.slice(2) : id)); // on another shape it has another name: keep holding it
    if (held.join() !== sels.join()) { stale = true; setSels(held); }
    if (words.length === 1) cb.toast && cb.toast(words[0], undo);
    if (after.length) cb.dropped && cb.dropped(after);
    cb.live && cb.live();
    await done;
  }

  // small steps from buttons, keys and the mouse wheel; saved together when you pause
  function nudge({ dx = 0, dy = 0, k = 1, turn = 0 }) {
    const s = subject(); if (!s || locked() || fingers.size) return;
    if (act?.kind !== 'nudge') grab('nudge');
    preview({ ...s, x: s.x + dx, y: s.y + dy, w: s.w * k, h: s.h * k, r: tidy((s.r || 0) + turn) });
    clearTimeout(nudT); nudT = setTimeout(flush, 450);
  }
  function flush() { clearTimeout(nudT); if (act?.kind === 'nudge') { drop(); act = null; redraw(); } }
  const tidy = r => Math.atan2(Math.sin(r), Math.cos(r));
  const click45 = r => { const q = Math.PI / 4, near = Math.round(r / q) * q; return tidy(Math.abs(r - near) < .05 ? near : r); }; // clicks into straight angles

  function setSels(ids) {
    sels = withoutInner(sceneObjs(), ids);
    refW = subject(true)?.w || 1; cb.select && cb.select(); redraw();
  }
  // hold anything (or right-click it) to pick it up, from anywhere
  let looking = false; // view only: nothing can be picked up or changed
  function pickUp(o, p) {
    if (looking) return;
    if (mode !== 'arrange') { mode = 'arrange'; byHold = true; }
    if (several || sels.includes(o.id)) { if (!sels.includes(o.id)) setSels([...sels, o.id]); } else setSels([o.id]);
    navigator.vibrate?.(15); if (p && !locked()) { grab('move', p); act.held = true; } else act = { kind: 'none', held: true };
    redraw();
  }

  // hold an empty spot, then draw: a loop that picks up everything inside it
  function startLoop(p) { if (mode !== 'arrange') { mode = 'arrange'; byHold = true; cb.select && cb.select(); } navigator.vibrate?.(15); drawing = [toMap(...p)]; act = { kind: 'loop', held: true }; }
  function closeLoop(loop) {
    const ids = loop && loop.length > 5 ? caught(sceneObjs(), loop) : [];
    if (ids.length) setSels(several ? [...new Set([...sels, ...ids])] : ids);
    else { cb.toast('Nothing inside that loop', false); if (byHold && !sels.length) { byHold = false; mode = 'explore'; cb.select && cb.select(); } }
  }

  canvas.addEventListener('contextmenu', e => { e.preventDefault(); const o = hitAny(...spot(e)); if (o && e.pointerType === 'mouse' && mode !== 'draw' && mode !== 'shape') { flush(); pickUp(o); act = null; } });
  canvas.addEventListener('pointerdown', e => {
    if (e.button > 1) return;
    flush(); cancelAnimationFrame(tween); clearTimeout(holdT); canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
    const p = spot(e); fingers.set(e.pointerId, p);
    if (fingers.size === 1) {
      travel = 0; trail = [[...p, e.timeStamp]];
      if (e.button === 1) { e.preventDefault(); act = { kind: 'pan' }; return; } // the middle mouse button always moves the map
      const h = hitHandle(...p), ph = hitPhoto(...p), free = mode === 'arrange' && !byHold && !several;
      if (mode === 'draw') { drawing = [toMap(...p)]; act = { kind: 'draw' }; return; }
      if (mode === 'shape') {
        const o = get(shaping.id); if (!o) return;
        if (shaping.tool === 'shapes') { act = { kind: 'pan' }; return; }
        if (shaping.tool !== 'pull') { drawing = [toMap(...p)]; act = { kind: 'draw' }; return; }
        const g = pullStart(o, ...toMap(...p), shaping.reach / View.s);
        act = g.dist * View.s < Math.max(30, shaping.reach * .6) ? { kind: 'pull', g, p, o } : { kind: 'pan' };
        if (act.kind === 'pull') { shaping.at = p; redraw(); }
        return;
      }
      if (h) grab(h, p);
      else if (nearSel(...p) && (subject().t !== 'place' || inPlace(sceneObjs(), subject(), ...toMap(...p)) || Math.max(subject().w, subject().h) * View.s < 90)) grab('move', p); // what is picked up comes first, even under other pictures
      else if (free && ph && !ph.lock) { setSels([ph.id]); grab('move', p); }
      else if (mode === 'arrange' && !byHold) { drawing = [toMap(...p)]; act = { kind: 'loop' }; } // Select: one finger draws a loop
      else act = { kind: 'pan' };
      if (act.kind === 'pan' || act.kind === 'loop') {
        const hit = hitAny(...p);
        holdT = setTimeout(() => { if (fingers.size !== 1 || travel >= 8) return; const q = fingers.values().next().value; if (hit && get(hit.id)) { drawing = null; pickUp(get(hit.id), q); } else if (act.kind === 'pan' && !looking) startLoop(q); }, 380);
      }
    } else if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      drawing = null; shaping.at = null;
      // two fingers on or around what is picked up: resize and turn it. Anywhere else: zoom the map.
      if (nearSel(...a, 16) || nearSel(...b, 16) || nearSel(...mid, 16)) { grab('pinch'); act.a = a; act.b = b; act.turned = null; }
      else { temp.clear(); act = { kind: 'zoom' }; }
      travel = 99;
    }
  });

  canvas.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) { if (e.pointerType === 'mouse') hover(...spot(e)); return; }
    const old = fingers.get(e.pointerId), p = spot(e), before = [...fingers.values()];
    fingers.set(e.pointerId, p); travel += Math.hypot(p[0] - old[0], p[1] - old[1]);
    if (travel >= 8) clearTimeout(holdT);
    if (!act) return;
    if (act.kind === 'pan') { View.x -= (p[0] - old[0]) / View.s; View.y -= (p[1] - old[1]) / View.s; trail.push([...p, e.timeStamp]); if (trail.length > 6) trail.shift(); return moved(); }
    if (act.kind === 'draw' || act.kind === 'loop') { if (drawing) { const q = toMap(...p), l = drawing[drawing.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) * View.s > 4) drawing.push(q); redraw(); } return; }
    if (act.kind === 'pull') {
      const [x, y] = toMap(...p), [x0, y0] = toMap(...act.p); shaping.at = p; if (travel < 4) return redraw();
      act.ring = pullTo(act.g, x - x0, y - y0); const o = act.o, g = shapeFrom(act.ring, o.r || 0, 0, true); smoothCache.set(g.pts, g.pts);
      temp.set(o.id, { ...o, ...g }); return redraw();
    }
    if (act.kind === 'zoom') {
      if (before.length < 2) return;
      const [a, b] = before, [a2, b2] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2];
      View.x -= (n[0] - m[0]) / View.s; View.y -= (n[1] - m[1]) / View.s;
      return zoomAt(...n, d ? Math.hypot(a2[0] - b2[0], a2[1] - b2[1]) / d : 1);
    }
    if (travel < 5 || !act.base) return;
    const f = act.from, o = { ...f };
    if (act.kind === 'pinch') {
      if (fingers.size < 2) return;
      const [a, b] = [...fingers.values()], k = Math.hypot(a[0] - b[0], a[1] - b[1]) / (Math.hypot(act.a[0] - act.b[0], act.a[1] - act.b[1]) || 1);
      // resizing should not tilt a picture by accident: turning starts after about 7 degrees
      let turn = tidy(Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(act.b[1] - act.a[1], act.b[0] - act.a[0]));
      if (turnLock) turn = 0; else if (act.turned == null) { if (Math.abs(turn) > .12) act.turned = Math.sign(turn) * .12; turn = 0; } else turn -= act.turned;
      const r = click45((f.r || 0) + turn); if (turn) turn = r - (f.r || 0);
      const m0 = toMap((act.a[0] + act.b[0]) / 2, (act.a[1] + act.b[1]) / 2), m1 = toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), dx = f.x - m0[0], dy = f.y - m0[1];
      Object.assign(o, { w: f.w * k, h: f.h * k, r: (f.r || 0) + turn, x: m1[0] + (dx * Math.cos(turn) - dy * Math.sin(turn)) * k, y: m1[1] + (dx * Math.sin(turn) + dy * Math.cos(turn)) * k });
      return preview(o);
    }
    const [mx, my] = toMap(...p), [sx, sy] = toMap(...act.p), min = 6 / View.s;
    if (act.kind === 'move') { o.x = f.x + mx - sx; o.y = f.y + my - sy; }
    else if (act.kind === 'rot') {
      o.r = click45((f.r || 0) + Math.atan2(my - f.y, mx - f.x) - Math.atan2(sy - f.y, sx - f.x));
    } else {
      const [ax, ay] = toLocal(f, sx, sy), [bx, by] = toLocal(f, mx, my), dx = bx - ax, dy = by - ay, k = act.kind;
      if (k.length === 2) { // a corner: bigger or smaller, same proportions, opposite corner stays
        const gx = k[1] === 'l' ? -1 : 1, gy = k[0] === 't' ? -1 : 1, z = Math.max(((dx * gx) * f.w + (dy * gy) * f.h) / (f.w ** 2 + f.h ** 2) + 1, min / Math.min(f.w, f.h));
        o.w = f.w * z; o.h = f.h * z; [o.x, o.y] = toWorld(f, gx * (o.w - f.w) / 2, gy * (o.h - f.h) / 2);
      } else { // a side: stretch
        const hor = k === 'e' || k === 'w', g = k === 'e' || k === 's' ? 1 : -1, size = hor ? f.w : f.h, n = Math.max(size + (hor ? dx : dy) * g, min), sh = g * (n - size) / 2;
        if (hor) o.w = n; else o.h = n;
        [o.x, o.y] = toWorld(f, hor ? sh : 0, hor ? 0 : sh);
      }
    }
    preview(o); act.bin = act.kind === 'move' && !!cb.overBin && cb.overBin(e);
  });

  function lift(e) {
    if (!fingers.delete(e.pointerId)) return;
    clearTimeout(holdT);
    const a = act; if (a?.bin) cb.overBin(null);
    if (fingers.size) { // one finger of two lifted
      if (a?.kind === 'pinch') { drop(); act = { kind: 'none' }; } else if (a?.kind === 'zoom') act = { kind: 'pan' };
      return;
    }
    shaping.at = null;
    if (e.type === 'pointercancel') { temp.clear(); drawing = null; act = null; return redraw(); }
    if (a?.kind === 'draw') { const d = drawing; drawing = null; act = null; redraw(); if (mode === 'shape') return strokeDone(d); return cb.drawn && cb.drawn(d && fromStroke(d, .7 / View.s)); }
    if (a?.kind === 'pull') { act = null; if (!a.ring) return redraw(); return reshape(a.o.id, shapeFrom(a.ring, a.o.r || 0, .5 / View.s)); }
    if (a?.kind === 'loop') { const d = drawing; drawing = null; act = null; redraw(); if (travel >= 5 || a.held) return closeLoop(d); return tap(...spot(e), e.timeStamp); }
    if (mode === 'shape') { act = null; return a?.kind === 'pan' && travel >= 5 ? glide(e.timeStamp) : redraw(); }
    if (a?.bin) { temp.clear(); act = null; redraw(); return cb.toBin(); } // let go over the trash
    if (travel >= 5) {
      if (temp.size) drop();
      else if (a?.kind === 'pan') glide(e.timeStamp);
      act = null; redraw(); return;
    }
    act = null; temp.clear(); if (a?.held) { reveal(); return redraw(); } tap(...spot(e), e.timeStamp);
  }
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  function glide(now) { // keep sliding a little after a flick
    const q = trail.filter(p => now - p[2] < 90); if (q.length < 2) return;
    const a = q[0], b = q[q.length - 1], dt = Math.max(8, b[2] - a[2]); let vx = (b[0] - a[0]) / dt * 16, vy = (b[1] - a[1]) / dt * 16;
    if (Math.hypot(vx, vy) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const step = () => { View.x -= vx / View.s; View.y -= vy / View.s; vx *= .93; vy *= .93; moved(); if (Math.hypot(vx, vy) > .4) tween = requestAnimationFrame(step); };
    tween = requestAnimationFrame(step);
  }

  function tap(px, py, t) {
    if (lastTap && t - lastTap.t < 320 && Math.hypot(lastTap.x - px, lastTap.y - py) < 24 && !lastTap.hit) { lastTap = null; const [x, y] = toMap(px, py), s = clamp(View.s * 2.2, S_MIN, S_MAX); return flyTo({ x: x - (px - W / 2) / s, y: y - (py - H / 2) / s, s }); }
    const ph = hitPhoto(px, py, mode !== 'arrange' && hitPlace(px, py)?.group), o = mode === 'arrange' ? hitAny(px, py) : ph || hitPlace(px, py);
    lastTap = { x: px, y: py, t, hit: o?.t === 'photo' || !!o?.group };
    if (mode !== 'arrange') return cb.tap && cb.tap(o);
    if (several) { if (o) setSels(sels.includes(o.id) ? sels.filter(i => i !== o.id) : [...sels, o.id]); return; }
    if (ph && !sels.includes(ph.id) && sels.length && nearSel(px, py)) return setSels([ph.id]); // a picture on the shape you hold
    if (byHold) { if (nearSel(px, py)) return; byHold = false; mode = 'explore'; setSels([]); return !o && cb.tap ? cb.tap(null) : undefined; } // tap elsewhere: done
    setSels(o ? [o.id] : []);
  }
  function hover(px, py) {
    const h = hitHandle(px, py);
    canvas.style.cursor = mode === 'draw' || (mode === 'shape' && shaping.tool !== 'pull') ? 'crosshair' : h ? (h === 'rot' ? 'grab' : 'pointer') : nearSel(px, py) ? 'move' : hitPhoto(px, py) || (o => o?.portal || o?.group)(hitPlace(px, py)) ? (mode === 'arrange' ? 'move' : 'pointer') : mode === 'arrange' && !byHold ? 'crosshair' : 'grab';
  }
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); cancelAnimationFrame(tween); const raw = e.deltaY || e.deltaX, d = clamp(e.deltaMode === 1 ? raw * 30 : raw, -240, 240), p = spot(e);
    if (nearSel(...p)) return nudge(e.shiftKey ? (turnLock ? {} : { turn: d * .0015 }) : { k: Math.exp(-d * (e.ctrlKey ? .006 : .0009)) }); // like Concepts: wheel resizes, Shift and wheel turns
    zoomAt(...p, Math.exp(-d * (e.ctrlKey ? .01 : .0018)));
  }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], o = mode === 'arrange' && subject();
    if (a) {
      e.preventDefault(); const st = (o ? (e.shiftKey ? 20 : 3) : 80) / View.s;
      if (o) nudge({ dx: a[0] * st, dy: a[1] * st }); else { View.x += a[0] * st; View.y += a[1] * st; moved(); }
    }
    else if (e.key === '+' || e.key === '=') o ? nudge({ k: 1.05 }) : zoomAt(W / 2, H / 2, 1.4);
    else if (e.key === '-') o ? nudge({ k: 1 / 1.05 }) : zoomAt(W / 2, H / 2, 1 / 1.4);
    else if (e.key === '0') showAll();
  });

  let first = true, fitLater = false; // fitLater: this world was opened while the canvas was hidden, so there was nothing to measure yet
  new ResizeObserver(([e]) => {
    W = e.contentRect.width; H = e.contentRect.height; if (!W) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (first) { first = false; cb.ready && cb.ready(); }
    if (fitLater) { fitLater = false; showAll(true); }
    draw();
  }).observe(canvas);
  onChange(() => { stale = true; redraw(); });

  return {
    on: cb, redraw, showAll, show, flyTo, box, zoom: f => zoomAt(W / 2, H / 2, f), center: () => [View.x, View.y], view: View,
    toScreen, get size() { return [W, H]; },
    get mode() { return mode; }, get sels() { return sels.filter(id => get(isName(id) ? id.slice(2) : id)); }, get several() { return several; }, get turnLock() { return turnLock; }, get locked() { return locked(); },
    get looking() { return looking; }, look(on) { this.setMode('explore'); looking = on; },
    setMode(m) { flush(); mode = looking ? 'explore' : m; m = mode; byHold = false; several = false; drawing = null; temp.clear(); canvas.style.cursor = ''; if (m !== 'arrange') setSels([]); else setSels(sels); },
    select(id) { flush(); several = false; setSels(id ? [].concat(id) : []); },
    hold(ids) { if (looking) return; flush(); mode = 'arrange'; byHold = true; several = false; setSels([].concat(ids)); }, // pick up, and let go with a tap elsewhere
    get focus() { return mode === 'shape' ? shaping.id : sels.length === 1 ? sels[0].replace(NAME, '').split(/[@~]/)[0] : null; }, // the one thing being worked on
    holdName(id) { this.hold(NAME + id); },
    flip(sideways) { // mirror everything picked up, with whatever stands on it
      flush(); const f = subject(true); if (!f || locked()) return;
      const own = f.t === 'group' ? sels.map(get) : [f], ids = new Set(own.map(o => o.id));
      return save([...own, ...carried(f).filter(o => !ids.has(o.id))].filter(isPlaced).map(o => mirror(f, o, sideways, ids.has(o.id))));
    },
    // go to another canvas; each remembers where you were
    setWorld(id, all, by) {
      this.setMode('explore'); clearTimeout(saveT); cancelAnimationFrame(tween); setting.set('view.' + World.key, { x: View.x, y: View.y, s: View.s });
      World.enter(id, all, by); stale = true; nameBox.clear(); labelSpot.clear(); const v = setting.get('view.' + World.key); fitLater = false; if (v && !World.axes) Object.assign(View, v); else if (W) showAll(true); else fitLater = true; redraw();
    },
    refresh() { stale = true; nameBox.clear(); labelSpot.clear(); redraw(); },
    setSeveral(on) { flush(); several = on; cb.select && cb.select(); redraw(); },
    setTurnLock(on) { turnLock = on; setting.set('turnLock', on); cb.select && cb.select(); redraw(); },
    editShape(id) { shaping.id = id; shaping.tool = 'pull'; this.setMode('shape'); show([get(id)], .8); },
    get shaping() { return shaping; }, setTool(t) { shaping.tool = t; cb.select && cb.select(); redraw(); }, setReach(n) { shaping.reach = n; setting.set('reach', n); shaping.at = [W / 2, H * .4]; redraw(); clearTimeout(nudT); nudT = setTimeout(() => { shaping.at = null; redraw(); }, 700); },
    landShape, becomeShape(kind) { const o = get(shaping.id); return o && reshape(o.id, landShape(kind, o)); },
    ground, tryColour(v) { tryColour = v; redraw(); }, tryBack(v) { tryBack = v; redraw(); }, tryAt(v) { tryAt = v; redraw(); },
    backBox(v) { const b = backAt(v); return b && { x: b.x / dpr, y: b.y / dpr, w: b.w / dpr, h: b.h / dpr, W, H }; }, tryFill(v) { tryFill = v; redraw(); }, tryEdge(v) { tryEdge = v; redraw(); },
    nudge, flush, reveal, setOpen() { redraw(); },
    measure() { const o = subject(); return o ? { size: Math.round(o.w / refW * 100), angle: ((Math.round((o.r || 0) * 180 / Math.PI) % 360) + 360) % 360 } : null; },
    setSize(pct) { const o = subject(); if (o) { nudge({ k: pct / 100 * refW / o.w }); flush(); } },
    setAngle(deg) { const o = subject(); if (o) { nudge({ turn: deg * Math.PI / 180 - (o.r || 0) }); flush(); } }
  };
})();
