// ---------------------------------------------------------------
// app.js : everything you see around the map. The library, the page
// of each object, the windows that ask questions, adding pictures.
// ---------------------------------------------------------------
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const nameOf = o => o.name || o.form || 'Untitled'; // a shape without a name is called Rectangle, Circle...
const swatch = p => `<span class="sw" style="--k:${colourOf(p)}${Math.round(opacityOf(p) * 255).toString(16).padStart(2, '0')};--k2:${colourOf(p)}"></span>`;
const fmtDate = d => { const [y, m, n] = d.split('-').map(Number); return new Date(y, m - 1, n).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
const size = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
$$('[data-ic]').forEach(e => { e.innerHTML = ic(e.dataset.ic); });

// ---- small helpers for the screen ------------------------------------
let toastT;
function toast(msg, { undo, reload } = {}) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" data-do="undo">Undo</button>' : reload ? '<button type="button" data-do="reload">Update</button>' : ''}`;
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, reload ? 30000 : undo ? 6500 : 3200);
}

// Opens a window with a question. Gives back the filled form, or null if closed.
function ask(title, body, ok = 'Save', { danger, onopen, bare } = {}) {
  return new Promise(done => {
    const d = $('#dlg');
    d.innerHTML = `<form method="dialog"><h2>${title}</h2>${body}${bare ? '' : `<div class="btns"><button class="btn" value="no" formnovalidate>Cancel</button><button class="btn ${danger ? 'hot' : 'pri'}" value="ok" data-ok>${ok}</button></div>`}</form>`;
    d.returnValue = '';
    // d.open: the closing signal of the window before this one can arrive late, and is not about this one
    d.onclose = () => d.open || done(d.returnValue && d.returnValue !== 'no' ? Object.assign(new FormData($('form', d)), { choice: d.returnValue }) : null);
    d.onclick = e => { if (e.target === d) d.close('no'); };
    // Enter should mean the main button, not Cancel
    $('form', d).onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); $('[data-ok]', d)?.click(); } };
    if (d.open) d.close(); d.showModal(); if (document.activeElement?.matches('.tpq') && matchMedia('(pointer: coarse)').matches) document.activeElement.blur(); onopen && onopen(d);
    const f = $('[name=urls],input[type=text],input:not([type])', d); if (f && matchMedia('(pointer:fine)').matches) f.focus();
  });
}

// small pictures in lists: the file is fetched from storage when it scrolls into view
const urls = new Map();
async function thumbUrl(id) {
  if (!urls.has(id)) { if (!S.have.has(id)) return linkOf(S.objs.get(id)); const p = dbGet('img', id).then(r => r ? URL.createObjectURL(r.thumb) : null); urls.set(id, p); }
  return urls.get(id);
}
const seen = new IntersectionObserver(es => es.forEach(async e => { if (!e.isIntersecting) return; seen.unobserve(e.target); const u = await thumbUrl(e.target.dataset.th); if (u) e.target.src = u; }), { rootMargin: '300px' });
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const thumb = o => `<img class="th" src="${BLANK}" alt="" referrerpolicy="no-referrer" data-th="${o.id}" style="background:${/^#[0-9a-f]{6}$/.test(o.col || '') ? o.col : 'var(--soft)'}">`;
const hydrate = root => $$('[data-th]', root).forEach(i => seen.observe(i));

// ---- places in lists ---------------------------------------------------
const kidsOf = id => live('place').filter(p => (get(p.parent) ? p.parent : null) === (id || null)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
function placeTree(id = null, d = 0, out = []) { for (const p of kidsOf(id)) { if (out.some(([q]) => q.id === p.id)) continue; out.push([p, d]); placeTree(p.id, d + 1, out); } return out; }
function countPics() { const n = new Map(); for (const o of live('photo')) for (const p of chain(S.objs, o)) n.set(p.id, (n.get(p.id) || 0) + 1); return n; }
const placeOptions = (sel, skip = new Set(), top) => top + placeTree().filter(([p]) => !skip.has(p.id)).map(([p, d]) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${'\u2003'.repeat(d)}${esc(nameOf(p))}</option>`).join('');
const allTags = () => { const n = new Map(); for (const o of live('photo')) for (const t of o.tags || []) { const k = fold(t), e = n.get(k); e ? e.n++ : n.set(k, { t, n: 1 }); } return [...n.values()].sort((a, b) => b.n - a.n || a.t.localeCompare(b.t)); };

// ---- choosing tags by tapping them ---------------------------------------
// Used wherever tags are asked for. What is chosen sits in a hidden field; the
// search box finds a tag, or makes a new one.
const tagSets = () => TagMap.sets().sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }));
function pickList(chosen, typed) {
  const q = fold(typed.trim()), on = new Set(chosen.map(tagKey)), lands = [...TagMap.lands()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), known = new Map(lands.map(o => [o.tag, o])), sets = tagSets(), used = new Set();
  const chip = t => `<button type="button" class="tagb" data-pickt="${esc(t)}" aria-pressed="${on.has(tagKey(t))}">${esc(t)}</button>`, group = (title, list, set) => list.length ? `<div class="pg"><h4>${title}${set && !q ? `<button type="button" data-pickset="${set}">${list.every(t => on.has(tagKey(t))) ? 'None' : 'All'}</button>` : ''}</h4><div class="chips">${list.map(chip).join('')}</div></div>` : '';
  const fits = o => o.tag.includes(q), fresh = chosen.filter(t => !known.has(tagKey(t))), words = parseTags(typed).filter(t => !known.has(tagKey(t)) && !on.has(tagKey(t)));
  let h = words.length ? `<button type="button" class="newt" data-newt="${esc(words.join(','))}">${ic('plus', 17)}<span>Create ${esc(words.join(', '))}</span></button>` : '';
  h += group('New', fresh);
  for (const s of sets) { const all = (s.has || []).map(k => known.get(k)).filter(Boolean); all.forEach(o => used.add(o.tag)); h += group(esc(nameOf(s)), (fold(nameOf(s)).includes(q) ? all : all.filter(fits)).map(o => o.name), s.id); }
  h += group(sets.length ? 'Not in a set' : '', lands.filter(o => !used.has(o.tag) && fits(o)).map(o => o.name));
  return h || `<p class="hint">${lands.length ? 'No tag matches.' : 'No tags yet. Type a name to create your first one.'}</p>`;
}
const chosenLine = c => c.length ? `${c.length} chosen` : '';
const tagPick = (name, chosen = [], label = 'Tags') => `<div class="tagpick" role="group" aria-label="${label}"><div class="pt"><b>${label}</b><small>${chosenLine(chosen)}</small></div><input type="hidden" name="${name}" value="${esc(chosen.join(','))}"><input type="search" class="tpq" name="${name}+" placeholder="Find a tag or create one" aria-label="Find a tag or create one" autocomplete="off" enterkeyhint="done"><div class="tpl">${pickList(chosen, '')}</div></div>`;
const pickedTags = (f, name) => f ? parseTags([f.get(name), f.get(name + '+')].join(',')) : [];
function repick(box, chosen, keep) {
  const q = $('.tpq', box), l = $('.tpl', box), top = l.scrollTop; if (chosen) $('[type=hidden]', box).value = chosen.join(','); if (!keep) q.value = '';
  const now = parseTags($('[type=hidden]', box).value); l.innerHTML = pickList(now, q.value); l.scrollTop = top; $('.pt small', box).textContent = chosenLine(now);
}
document.addEventListener('input', e => { if (e.target.matches('.tpq')) repick(e.target.closest('.tagpick'), null, true); });
document.addEventListener('keydown', e => { // Enter in the search box takes what is typed
  if (e.key !== 'Enter' || !e.target.matches?.('.tpq') || !e.target.value.trim()) return;
  e.preventDefault(); e.stopPropagation(); const box = e.target.closest('.tagpick'), lands = TagMap.lands(); repick(box, parseTags([$('[type=hidden]', box).value, ...parseTags(e.target.value).map(t => lands.find(o => o.tag === tagKey(t))?.name || t)].join(',')));
}, true);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pickt],[data-pickset],[data-newt]'); if (!b) return;
  const box = b.closest('.tagpick'), now = parseTags($('[type=hidden]', box).value), d = b.dataset;
  if (d.pickt) { const k = tagKey(d.pickt), has = now.some(t => tagKey(t) === k); return repick(box, has ? now.filter(t => tagKey(t) !== k) : [...now, d.pickt]); }
  if (d.newt) return repick(box, parseTags([...now, d.newt].join(',')));
  const all = $$('[data-pickt]', b.closest('.pg')).map(x => x.dataset.pickt), off = all.every(t => now.some(x => tagKey(x) === tagKey(t))), ks = new Set(all.map(tagKey)); repick(box, off ? now.filter(t => !ks.has(tagKey(t))) : parseTags([...now, ...all].join(',')));
});

// Put pictures into a place (each gets a free spot there) or back in the inbox.
async function moveTo(ids, dest) {
  const p = dest && get(dest), now = new Map(S.objs), out = [];
  const pics = ids.map(get).filter(o => o && o.t === 'photo');
  if (p) {
    const n = live('photo').filter(o => o.parent === p.id).length + pics.length, sz = clamp(Math.sqrt(areaOf(p) / n / 1.9), .5, 34);
    for (const o of pics) { const q = { ...o, parent: p.id, ...freeSpot(now, p, o.ar || 1, sz), z: topZ() }; now.set(o.id, q); out.push(q); }
  } else for (const o of pics) out.push({ ...o, parent: null, x: null, y: null });
  await save(out);
}
const topZ = () => (setting.z = Math.max(setting.z || 0, ...live('photo').map(o => o.z || 0)) + 1);

// ---- adding pictures ------------------------------------------------------
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp' };
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp' };

async function shrink(blob, max, q) { // a copy no bigger than max pixels on its long side
  const img = blob.type === 'image/svg+xml' ? await loadImg(blob) : await createImageBitmap(blob);
  const iw = img.width || 1000, ih = img.height || 1000, k = Math.min(1, max / Math.max(iw, ih));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k));
  const x = c.getContext('2d', { willReadFrequently: max < 400 }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close && img.close();
  const out = await new Promise(r => c.toBlob(r, 'image/webp', q));
  return { blob: out, w: iw, h: ih, canvas: c };
}
function averageColour(c) {
  const t = document.createElement('canvas'); t.width = t.height = 1; const x = t.getContext('2d'); x.drawImage(c, 0, 0, 1, 1);
  const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data; return a < 40 ? null : '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
async function fingerprint(blob) { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-1', await blob.arrayBuffer()))].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join(''); } catch (_) { return null; } }

async function readPicture(file) {
  const type = file.type || MIME[(file.name || '').split('.').pop().toLowerCase()] || '';
  const blob = type === file.type ? file : new Blob([file], { type });
  const small = await shrink(blob, 360, .8), max = setting.get('max', 2048), keep = type === 'image/svg+xml' || type === 'image/gif' || !max;
  let full = blob;
  if (!keep) { const s = await shrink(blob, max, .86); if (s.blob.size < blob.size || Math.max(s.w, s.h) > max) full = s.blob; }
  if (full === blob) full = new Blob([await blob.arrayBuffer()], { type }); // our own copy, not a link to the file
  return { full, thumb: small.blob, iw: small.w, ih: small.h, ar: small.w / small.h, col: averageColour(small.canvas), ext: EXT[full.type] || 'jpg', bytes: full.size, date: type === 'image/jpeg' ? exifDate(await file.slice(0, 262144).arrayBuffer()) : null };
}

async function addFiles(files, dest) {
  files = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|svg|avif|bmp|heic)$/i.test(f.name || ''));
  if (!files.length) return toast('No pictures in there');
  if (dest === undefined) dest = currentPlace();
  const prev = files.slice(0, 14).map(f => URL.createObjectURL(f));
  const f = await ask(`Add ${plural(files.length, 'picture')}`, `<div class="pre">${prev.map(u => `<img class="th" src="${u}" alt="">`).join('')}</div>${whereAndTags(dest)}`, 'Add');
  prev.forEach(URL.revokeObjectURL);
  if (f) await addItems(files.map(file => ({ file })), f);
}
const whereAndTags = dest => `<label class="f">Where<select name="place">${placeOptions(dest, new Set(), '<option value="">Inbox, I will place them later</option>')}</select></label>
    ${tagPick('tags', parseTags(currentTag()), 'Tags for all of them')}`;

// The two ways to add: a file from this device, or the address of a picture online.
async function addPictures() {
  const f = await ask('Add pictures', `<div class="start">
    <button type="button" data-upload><span class="sw">${ic('upload')}</span><span><b>Upload</b><small>Choose pictures from this device.</small></span></button>
    <button value="url"><span class="sw">${ic('link')}</span><span><b>Use a URL</b><small>Paste the address of a picture on the internet.</small></span></button></div>
    <div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true, onopen: d => { d.querySelector('[data-upload]').onclick = () => { d.close('no'); const i = $('#files'); i.value = ''; i.click(); }; } });
  if (f?.choice === 'url') await addUrls();
}

// ---- adding from a URL ----------------------------------------------------
// The app first asks the website for the file and keeps its own copy, exactly
// like an uploaded picture. Some websites refuse that to other pages, but still
// allow the picture to be shown. Then the object keeps only the address (o.link).
function findUrls(text) {
  const found = text.match(/data:image\/[^\s"']+|https?:\/\/[^\s<>"]+|(?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"]+/gi) || [];
  return [...new Set(found.map(u => {
    if (/^data:/i.test(u)) return u;
    try {
      let x = new URL(/^https?:/i.test(u) ? u.replace(/[,;]+$/, '') : 'https://' + u);
      const inside = /(^|\.)google\.[a-z.]+$/.test(x.hostname) && x.pathname === '/imgres' && x.searchParams.get('imgurl'); if (inside) x = new URL(inside); // a Google Images result holds the real address
      if (x.protocol === 'http:' && location.protocol === 'https:') x.protocol = 'https:';
      return /^https?:$/.test(x.protocol) ? x.href : null;
    } catch (_) { return null; }
  }).filter(Boolean))].slice(0, 40);
}
const siteOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
function nameFromUrl(url) {
  if (/^data:/i.test(url)) return 'Picture';
  let n = new URL(url).pathname.split('/').filter(Boolean).pop() || ''; try { n = decodeURIComponent(n); } catch (_) { }
  n = n.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
  return n.length < 3 || n.length > 80 || !/[a-z\u00c0-\uffff]{3}/i.test(n) || /[0-9a-f]{10,}|\d{7,}/i.test(n) ? `Picture from ${siteOf(url)}` : n; // codes make poor names
}
async function lookAt(url) {
  const name = nameFromUrl(url), data = /^data:/i.test(url), ext = data ? '' : new URL(url).pathname.split('.').pop().toLowerCase();
  try {
    const r = await fetch(url, data ? {} : { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'reload', signal: AbortSignal.timeout(25000) });
    if (r.ok) {
      const b = await r.blob(), said = b.type.split(';')[0]; if (/html/.test(said)) return { bad: 'page' };
      const file = new File([b], name, { type: /^image\//.test(said) ? said : MIME[ext] || 'image/jpeg' }), img = file.type === 'image/svg+xml' ? await loadImg(file) : await createImageBitmap(file);
      const got = { file, name, w: img.width, h: img.height, src: data ? undefined : url, show: URL.createObjectURL(file) }; img.close && img.close(); return got;
    }
  } catch (_) { }
  if (!data) try { const i = await loadUrl(url); return { link: url, name, w: i.naturalWidth || 1000, h: i.naturalHeight || 1000, show: url }; } catch (_) { }
  return { bad: navigator.onLine ? 'none' : 'offline' };
}
async function addUrls(start = '', dest = currentPlace()) {
  const seenUrls = new Map(); let now = [], timer;
  const f = await ask('Add from a URL', `<label class="f">Address of the picture<textarea name="urls" rows="3" placeholder="https://…" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(start)}</textarea></label>
    <p class="hint" id="urlhelp">For several pictures, put each address on its own line. To get an address, hold your finger on a picture (or right-click it) and copy the image address.</p><ul class="binlist urls" id="urllist" aria-live="polite" hidden></ul>${whereAndTags(dest)}`, 'Add', { onopen(d) {
    const box = $('[name=urls]', d), list = $('#urllist', d), ok = $('[data-ok]', d);
    const paint = () => {
      if (!list.isConnected) return;
      const got = now.map(u => seenUrls.get(u)); ok.disabled = !got.some(g => g.done && !g.bad) || got.some(g => !g.done);
      $('#urlhelp', d).hidden = now.length > 0; list.hidden = !now.length && !box.value.trim();
      list.innerHTML = now.map((u, i) => { const g = got[i]; return `<li class="binrow">${g.show ? `<img class="th" src="${esc(g.show)}" alt="" referrerpolicy="no-referrer">` : `<span class="sw">${ic(g.done ? 'x' : 'image')}</span>`}<span class="bt"><b>${esc(g.done && !g.bad ? g.name : /^data:/i.test(u) ? 'Picture' : siteOf(u))}</b><small>${!g.done ? 'Looking for the picture…' : g.bad === 'page' ? 'This address opens a web page, not a picture. Copy the address of the picture itself.' : g.bad === 'offline' ? 'You are offline.' : g.bad ? 'No picture found here. If it opens a web page, copy the address of the picture itself.' : g.link ? `${g.w} × ${g.h} px. This website does not allow a copy, so the picture will be shown from there. It needs internet, and disappears if the website removes it.` : `${g.w} × ${g.h} px. A copy will be kept in your atlas.`}</small></span></li>`; }).join('') || '<li class="hint">That is not an address yet.</li>';
    };
    const look = () => { now = findUrls(box.value); for (const u of now) if (!seenUrls.has(u)) { seenUrls.set(u, {}); lookAt(u).then(g => { seenUrls.set(u, { ...g, done: true }); paint(); }); } paint(); };
    box.oninput = () => { ok.disabled = true; clearTimeout(timer); timer = setTimeout(look, 350); }; look(); box.focus();
  } });
  clearTimeout(timer);
  if (f) await addItems(now.map(u => seenUrls.get(u)).filter(g => g.done && !g.bad), f);
  for (const g of seenUrls.values()) if (g.file) URL.revokeObjectURL(g.show);
}

// both ways end here
async function addItems(items, f) {
  const tags = pickedTags(f, 'tags'), place = f.get('place') || null, known = new Set(live('photo').flatMap(o => [o.hash, o.link]).filter(Boolean)), made = [];
  let twice = 0, bad = 0, full = false;
  const object = (id, i, more) => ({ id, t: 'photo', parent: null, x: null, y: null, w: 0, h: 0, r: 0, z: 0, shape: 'round', fit: 'stretch', tags, props: {}, note: '', added: Date.now() + i, ...more });
  for (const [i, { file, link, name, src, w, h }] of items.entries()) {
    if (items.length > 2) toast(`Adding ${i + 1} of ${items.length}`);
    try {
      if (link) { if (known.has(link)) { twice++; continue; } known.add(link); made.push(object(newId('P', S.objs), i, { name, link, iw: w, ih: h, ar: w / h })); continue; }
      const hash = await fingerprint(file);
      if (hash && known.has(hash)) { twice++; continue; }
      const { full: big, thumb: th, bytes, ...info } = await readPicture(file), id = newId('P', S.objs);
      await putImage(id, big, th);
      if (hash) known.add(hash);
      made.push(object(id, i, { name: name || (file.name || 'Picture').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Picture', hash, bytes, ...(src ? { src } : {}), ...info }));
    } catch (e) { if (e?.name === 'QuotaExceededError') { full = true; break; } console.warn(name || file?.name, e); bad++; }
  }
  if (made.length) {
    if (place) { // work out the spots first, then save once, so Undo takes one step
      const p = get(place), now = new Map(S.objs), n = live('photo').filter(o => o.parent === place).length + made.length, sz = clamp(Math.sqrt(areaOf(p) / n / 1.9), .5, 34);
      for (const o of made) { Object.assign(o, { parent: place, z: topZ() }, freeSpot(now, p, o.ar, sz)); now.set(o.id, o); }
    }
    await save(made);
    navigator.storage?.persist?.(); // ask the browser never to clear this to save space
    if (view === 'map' && place && !TagMap.on) MapView.show([get(place)], .8);
    if (view === 'map' && TagMap.on && tags.length) MapView.show(tags.map(t => get(tagId(tagKey(t)))), .8);
    if (!setting.get('knowsHold')) setTimeout(() => toast('Hold anything to pick it up'), 3400);
  }
  toast([full ? 'This device is out of space' : '', made.length ? `${plural(made.length, 'picture')} added` : '', twice ? `${twice} already here, skipped` : '', bad ? `${bad} could not be opened` : ''].filter(Boolean).join('. ') || 'Nothing added');
}
// the place you are looking at is the likely one to add to
function currentPlace() {
  const o = openId && get(openId);
  if (o?.t === 'place' && !isTagThing(o.id)) return o.id;
  if (view === 'library' && get(folder)?.t === 'place' && !isTagThing(folder)) return folder;
  return '';
}

// on the tag map, the island you have open or picked up is the likely tag
function currentTag() { const o = view === 'map' && TagMap.on && get(openId || MapView.focus); return o?.tag ? o.name : ''; }

// ---- where we are: #map, #map/P-7K3QX, #library@L-BEACH/P-7K3QX -----------
let view = 'map', openId = null, folder = 'all';
const mapHash = id => (TagMap.on ? '#tags' : '#map') + (id ? '/' + id : '');
const go = (v, id, f) => { const h = v === 'map' ? mapHash(id) : '#' + v + (v === 'library' && f && f !== 'all' ? '@' + f : '') + (id ? '/' + id : ''); if (location.hash !== h) location.hash = h; else route(); };
const openPage = id => go(view === 'data' ? 'map' : view, id, folder);
function route() {
  const m = /^#(map|tags|library|taglist|data)(?:@([\w-]+))?(?:\/([\w-]+))?/.exec(location.hash) || [0, TagMap.on ? 'tags' : 'map'];
  const v = m[1] === 'tags' ? 'map' : m[1], was = view;
  if (v === 'map' && (m[1] === 'tags') !== TagMap.on) MapView.setWhich(m[1] === 'tags'); view = v; if (v === 'library') folder = m[2] || 'all';
  openId = m[3] && v !== 'taglist' && get(m[3]) ? m[3] : null;
  document.body.dataset.view = v; if (!wide()) pinned = false; // on a phone the panel covers the map, so moving on closes it
  for (const n of ['map', 'library', 'taglist', 'data']) $('#v-' + n).hidden = n !== v;
  $$('.top nav a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('.top nav [data-v=map]').href = mapHash(); $('#newlab').textContent = TagMap.on ? 'New tag' : 'New place';
  $$('.which button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.which === 'tags') === TagMap.on));
  if (was !== v) picked.clear(), picking = false;
  MapView.setOpen(openId); panelFor = null; draw();
}
addEventListener('hashchange', route);
function draw() {
  if (view === 'library') drawLibrary(); if (view === 'taglist') drawTagList(); if (view === 'data') drawData();
  if (TagMap.on && view === 'map') queueMicrotask(TagMap.settle);
  $('#notags').hidden = !(TagMap.on && !TagMap.all().length);
  drawPanel(); drawDeck();
  $('#undo').disabled = !S.undo.length;
}

// ---- the page of one object ----------------------------------------------
const TYPES = { text: ['Text', 'type'], number: ['Number', 'hash'], date: ['Date', 'calendar'], choice: ['Choice', 'list'], check: ['Yes or no', 'square-check'], rating: ['Rating', 'star'], link: ['Link', 'link'] };
let panelFor = null, panelStale = false;
// pinned: you opened the panel with its button. It then stays, and follows what you pick up.
const wide = () => innerWidth > 820;
let pinned = wide() && setting.get('panel', false);
function pin(on) { pinned = on; if (wide()) setting.set('panel', on); }
function togglePanel() {
  if (!$('#panel').hidden) { pin(false); return go(view, null, folder); }
  const id = MapView.focus && get(MapView.focus) ? MapView.focus : null; if (!wide()) MapView.setMode('explore');
  if (wide() || !id) pin(true); id ? go('map', id) : showList();
}
function showList() { pin(true); openId = null; MapView.setMode('explore'); history.replaceState(null, '', mapHash()); panelFor = null; drawPanel(); }
function followPick() { // show the page of what is picked up, without adding a step to the Back button
  if (!pinned || view !== 'map' || !wide() || MapView.mode === 'explore') return;
  const id = MapView.focus && get(MapView.focus) ? MapView.focus : null; if (id === openId) return;
  openId = id; history.replaceState(null, '', mapHash(id)); panelFor = null; drawPanel();
}
// nothing picked up: everything that is on the map, and the grounds you registered
function drawOverview(el) {
  const top = panelFor === 'all' ? el.scrollTop : 0, n = countPics(), loose = live('photo').filter(o => isPlaced(o) && !get(o.parent)), row = (id, pic, name, small, d = 0) => `<button type="button" data-see="${id}" style="--d:${d}">${pic}<span>${esc(name)}</span><small>${small || ''}</small></button>`;
  if (TagMap.on) {
    const bare = live('photo').filter(o => !(o.tags || []).length).length, lands = [...TagMap.lands()].sort((a, b) => a.name.localeCompare(b.name)), sets = tagSets();
    el.innerHTML = `<div class="phead"><b class="ptitle">Tags</b><button type="button" class="ib" data-do="close" aria-label="Close">${ic('x')}</button></div>
    <div class="pbody"><div class="sec">${lands.length || sets.length ? `<div class="side flat">${sets.map(k => row(k.id, swatch(k), nameOf(k), TagMap.pics(k.id).length) + lands.filter(o => (k.has || []).includes(o.tag)).map(o => row(o.id, swatch(o), o.name, TagMap.pics(o.id).length, 1)).join('')).join('')}${lands.filter(o => !o.parent).map(o => row(o.id, swatch(o), o.name, TagMap.pics(o.id).length)).join('')}</div>` : '<p class="hint">No tags yet. Add a tag to a picture and its island appears here.</p>'}</div>
      ${bare ? `<div class="acts"><button type="button" class="btn sm" data-folder="untagged">${ic('tag', 17)}${plural(bare, 'picture')} without a tag</button></div>` : ''}
      <div class="acts"><button type="button" class="btn sm" data-do="paint">${ic('palette', 17)}Background colour</button>${lands.length > 1 ? `<button type="button" class="btn sm" data-do="tidytags">${ic('layout-grid', 17)}Arrange the islands again</button>` : ''}</div></div>`;
    el.hidden = false; el.scrollTop = top; panelFor = 'all'; return;
  }
  const places = placeTree();
  el.innerHTML = `<div class="phead"><b class="ptitle">On the map</b><button type="button" class="ib" data-do="close" aria-label="Close">${ic('x')}</button></div>
  <div class="pbody"><div class="sec"><h3>Places</h3>${places.length ? `<div class="side flat">${places.map(([p, d]) => row(p.id, swatch(p), nameOf(p), n.get(p.id), d)).join('')}</div>` : '<p class="hint">No places yet. Press “New place” to make one.</p>'}</div>
    ${loose.length ? `<div class="sec"><h3>Pictures not on a place</h3><div class="side flat">${loose.slice(0, 40).map(o => row(o.id, thumb(o), nameOf(o))).join('')}</div></div>` : ''}
    <div class="sec"><h3>My grounds</h3>${grounds().length ? `<div class="side flat">${grounds().map(g => `<button type="button" data-ground-edit="${g.id}">${swatch(g)}<span>${esc(g.name)}</span><small>${users(g).length || ''}</small></button>`).join('')}</div>` : '<p class="hint">Open a place, choose its colour, and press Register to keep that ground for later.</p>'}</div>
    <div class="acts"><button type="button" class="btn sm" data-do="paint">${ic('palette', 17)}Background colour</button></div></div>`;
  el.hidden = false; hydrate(el); el.scrollTop = top; panelFor = 'all';
}

// ---- grounds you registered: a colour, its opacity and its border, under a name ----------
const grounds = () => live('ground').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
const lookOf = o => ({ color: colourOf(o), op: opacityOf(o), edge: !!hasEdge(o) });
const sameLook = (a, b) => { const x = lookOf(a), y = lookOf(b); return x.color.toLowerCase() === y.color.toLowerCase() && Math.abs(x.op - y.op) < .005 && x.edge === y.edge; };
const users = g => [...live('place'), ...TagMap.lands(), ...TagMap.sets()].filter(p => p.gid === g.id && sameLook(p, g)); // places that wear this ground now
async function registerGround(look, ids = []) {
  const f = await ask('Register this ground', `<div class="gshow">${swatch(look)}</div><label class="f">Name<input type="text" name="name" required maxlength="40" placeholder="Fresh snow" autocomplete="off"></label><p class="hint">You can then put it on any place with one tap.</p>`, 'Register');
  const name = f?.get('name').trim(); if (!name) return;
  const old = grounds().find(g => fold(g.name) === fold(name)), g = { ...(old || { id: newId('G', S.objs), t: 'ground', added: Date.now() }), name, ...lookOf(look) };
  if (old && !await ask(`Replace ${esc(old.name)}?`, `<p>You already have a ground with that name. Places that use it will change too.</p>`, 'Replace')) return;
  const wear = new Set([...ids, ...(old ? users(old).map(p => p.id) : [])]);
  await save([g, ...[...wear].map(get).filter(Boolean).map(p => ({ ...p, ...lookOf(g), gid: g.id }))]); toast(`${name} registered`, { undo: true });
}
const wearGround = (gid, ids) => { const g = get(gid); return g && save(ids.map(get).filter(Boolean).map(p => ({ ...p, ...lookOf(g), gid }))); };
// changing a registered ground changes every place that wears it
const changeGround = (g, look) => save([{ ...g, ...look }, ...users(g).map(p => ({ ...p, ...look }))]);
async function editGround(id) {
  const g = get(id), n = users(g).length;
  const f = await ask('Change this ground', `<label class="f">Name<input type="text" name="name" required maxlength="40" value="${esc(g.name)}" autocomplete="off"></label><p class="hint">${n ? `On ${plural(n, 'place')} now. A new colour changes ${n === 1 ? 'it' : 'them'} too.` : 'No place uses it now.'}</p>
    <div class="acts"><button class="btn sm" value="colour" formnovalidate>${ic('palette', 17)}Change its colour</button><button class="btn sm warn" value="del" formnovalidate>${ic('trash-2', 17)}Delete</button></div>`);
  if (!f) return;
  if (f.choice === 'del') { await removeObjects([id]); return toast(`${g.name} put in the trash. Places keep their colour`, { undo: true }); }
  const name = f.get('name').trim(); if (name && name !== g.name) await patch(id, { name });
  if (f.choice === 'colour') { if (!wide()) { pin(false); go('map'); } openPaint(id); drawDeck(); }
}
const groundButtons = now => grounds().map(g => `<button type="button" data-ground="${g.id}" aria-pressed="${!!now && sameLook(now, g) && (!now.gid || now.gid === g.id || !get(now.gid))}">${swatch(g)}<span>${esc(g.name)}</span></button>`).join('');

const safeLink = v => /^https?:\/\//i.test(v || '') ? v : v && /^[\w-]+(\.[\w-]+)+/.test(v) ? 'https://' + v : null;

function propRow(p, v) {
  const id = `f-${p.id}`; let h;
  switch (p.type) {
    case 'check': h = `<input type="checkbox" data-prop="${p.id}" ${v ? 'checked' : ''} aria-label="${esc(p.name)}">`; break;
    case 'rating': h = `<div class="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${n <= (v || 0) ? 'on' : ''}" data-star="${p.id}" data-n="${n}" aria-label="${n} of 5">${ic('star', 22)}</button>`).join('')}</div>`; break;
    case 'choice': h = `<select data-prop="${p.id}" aria-label="${esc(p.name)}"><option value=""></option>${[...new Set([...(p.options || []), ...(v ? [v] : [])])].map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}<option value="+new">Add a choice…</option></select>`; break;
    case 'link': { const u = safeLink(v); h = `<input type="url" data-prop="${p.id}" value="${esc(v || '')}" placeholder="https://" aria-label="${esc(p.name)}" style="flex:1">${u ? `<a class="ib" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="Open link">${ic('link')}</a>` : ''}`; break; }
    default: h = `<input type="${p.type === 'number' ? 'number' : p.type === 'date' ? 'date' : 'text'}" ${p.type === 'number' ? 'step="any"' : ''} data-prop="${p.id}" value="${esc(v ?? '')}" aria-label="${esc(p.name)}">`;
  }
  return `<div class="pr"><button type="button" class="k" data-editprop="${p.id}" title="Rename or delete this property">${ic((TYPES[p.type] || TYPES.text)[1], 17)}<span>${esc(p.name)}</span></button><div class="v">${h}</div></div>`;
}
const fixed = (icon, name, html) => `<div class="pr"><div class="k">${ic(icon, 17)}<span>${name}</span></div><div class="v">${html}</div></div>`;

function drawPanel() {
  const el = $('#panel'), o = openId && get(openId);
  $('#pin').setAttribute('aria-pressed', !!(o || pinned));
  if (!o) { if (pinned && view === 'map') return drawOverview(el); el.hidden = true; panelFor = null; return; }
  // never redraw a field somebody is typing in
  if (panelFor === o.id && el.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]),textarea')) { panelStale = true; return; }
  panelStale = false;
  const top = panelFor === o.id ? el.scrollTop : 0, photo = o.t === 'photo', tag = isTagThing(o.id), set = !!o.set, ups = chain(S.objs, o), here = TagMap.on ? tag || TagMap.of(o.id).length : !tag && isPlaced(o);
  const defs = (tag ? [] : propsOf(o.t)).map(p => propRow(p, (o.props || {})[p.id])).join('');
  const crumbs = ups.length ? ups.map(p => `<button type="button" data-go="${p.id}">${esc(nameOf(p))}</button>`).join('<span aria-hidden="true">›</span>') : photo ? (isPlaced(o) ? 'On the map, not on a place' : 'In the inbox, not on the map yet') : '';
  const inside = tag ? TagMap.pics(o.id) : photo ? live('photo').filter(q => q.id !== o.id && o.parent && q.parent === o.parent) : live('photo').filter(q => chain(S.objs, q).some(p => p.id === o.id));
  const skip = photo ? new Set() : new Set([o.id, ...descendants(S.objs, o.id).map(k => k.id)]);
  el.innerHTML = `
  <div class="phead">
    <button type="button" class="ib" data-do="close" aria-label="Close">${ic('x')}</button>
    ${view === 'map' ? `<button type="button" class="ib" data-do="overview" aria-label="Show the list" title="Show the list">${ic('list')}</button>` : ''}
    <button type="button" class="oid" data-copy="${o.id}" title="Copy this ID">${o.id} ${ic('copy', 15)}</button>
    ${here ? `<button type="button" class="btn sm" data-do="locate">${ic('map-pin', 17)}Show on map</button>` : ''}
    <button type="button" class="ib" data-do="delete" aria-label="Delete">${ic('trash-2')}</button>
  </div>
  <div class="pbody">
    ${photo ? `<button type="button" class="big" data-do="light" aria-label="Full size"><img alt="" id="bigimg" referrerpolicy="no-referrer" ${S.have.has(o.id) || linkOf(o) ? '' : 'hidden'}>${S.have.has(o.id) || linkOf(o) ? '' : '<div class="wait">This picture is still on its way from your other device.</div>'}</button>`
      : `<button type="button" class="ground" data-do="colourit" style="--k:${colourOf(o)}" aria-label="Change the colour"><span>${ic('palette', 17)}Change the colour</span></button>`}
    <div><textarea class="title" data-f="name" rows="1" aria-label="Name" placeholder="${photo ? 'Name' : set ? 'Name of the set' : tag ? 'Name of the tag' : 'Name this place'}">${esc(o.name)}</textarea><nav class="crumbs" aria-label="Where it is">${crumbs}</nav></div>
    ${photo ? '' : `<div class="sec"><h3>My grounds</h3><div class="kinds">${groundButtons(o)}<button type="button" data-do="register">${ic('bookmark-plus', 22)}<span>Register this ground</span></button></div>${get(o.gid) && !sameLook(o, get(o.gid)) ? `<button type="button" class="btn sm" style="margin-top:8px" data-do="regupdate">${ic('refresh-cw', 17)}Save these changes to ${esc(get(o.gid).name)}</button>` : ''}</div>`}
    <div class="props">
      ${tag ? '' : fixed('map-pin', photo ? 'Place' : 'Inside', `<select data-f="parent" aria-label="Place">${placeOptions(o.parent, skip, photo ? `<option value="" ${!o.parent ? 'selected' : ''}>${isPlaced(o) ? 'Not on a place' : 'Inbox'}</option>${isPlaced(o) ? '<option value="inbox">Inbox (take off the map)</option>' : ''}` : '<option value="">Nothing, it stands alone</option>')}</select>`)}
      ${photo ? fixed('tag', 'Tags', `<div class="chips">${(o.tags || []).map((t, i) => `<span class="chip"><button type="button" class="ct" data-gotag="${tagId(tagKey(t))}" title="See it on the tag map">${esc(t)}</button><button type="button" data-untag="${i}" aria-label="Remove ${esc(t)}">${ic('x', 15)}</button></span>`).join('')}</div><button type="button" class="btn sm" data-do="picktags">${ic('tag', 17)}Choose tags</button>`) : ''}
      ${set ? fixed('tag', 'Its tags', `<div class="chips">${TagMap.all().filter(l => l.parent === o.id).map(l => `<span class="chip"><button type="button" class="ct" data-go="${homeOf(l.id)}">${esc(l.name)}</button><button type="button" data-outof="${o.id}|${esc(l.tag)}" aria-label="Take ${esc(l.name)} out">${ic('x', 15)}</button></span>`).join('')}</div><button type="button" class="btn sm" data-do="setedit">${ic('tag', 17)}Choose tags</button>`)
        : tag ? fixed('boxes', 'In the sets', `<div class="chips">${tagSets().map(k => `<button type="button" class="tagb" data-inset="${k.id}" aria-pressed="${(k.has || []).includes(o.tag)}">${esc(nameOf(k))}</button>`).join('')}</div><button type="button" class="btn sm" data-do="newset">${ic('plus', 17)}New set</button>`) : ''}
      ${photo ? fixed('calendar', 'Date', `<input type="date" data-f="date" value="${esc(o.date || '')}" aria-label="Date">`) : ''}
      ${defs}
      ${tag ? '' : `<div><button type="button" class="btn sm" data-do="newprop">${ic('plus', 17)}Add a property</button></div>`}
    </div>
    <div class="sec"><h3>Note</h3><textarea data-f="note" aria-label="Note">${esc(o.note || '')}</textarea></div>
    ${photo ? `<div class="sec"><h3>Look on the map</h3>
      <div class="shapes">${shapeButtons(o.shape || 'round')}</div>
      <div class="checks">
        <label><input type="checkbox" data-c="edge" ${o.edge ? 'checked' : ''}>White edge around the picture</label>
        <label><input type="checkbox" data-c="lock" ${o.lock ? 'checked' : ''}>Lock it, so it cannot be moved by accident</label>
        <label><input type="checkbox" data-c="crop" ${o.fit === 'crop' ? 'checked' : ''}>When stretched, crop instead of distorting</label>
        <label><input type="checkbox" data-c="back" ${o.back ? 'checked' : ''}>Use as background, under the places</label>
      </div>
      ${here ? `<div class="acts" style="margin-top:6px"><button type="button" class="btn sm" data-do="arrangeit">${ic('move', 17)}Move, turn, stretch</button>${TagMap.on ? '' : '<button type="button" class="btn sm" data-do="straight">Straighten and reset proportions</button>'}</div>` : ''}</div>`
      : `<div class="acts"><button type="button" class="btn sm pri" data-do="shapeit">${ic('blend', 17)}Edit the shape</button><button type="button" class="btn sm" data-do="arrangeit">${ic('move', 17)}Move, turn, stretch</button><button type="button" class="btn sm" data-do="add">${ic('image-plus', 17)}${set ? 'Add pictures' : 'Add pictures here'}</button></div>
      <div class="checks"><label><input type="checkbox" data-c="edge" ${hasEdge(o) ? 'checked' : ''}>Border around it</label>
        <label><input type="checkbox" data-c="nn" ${o.nn ? '' : 'checked'}>Show its name on the map</label>
        ${ups.length ? `<label><input type="checkbox" data-c="free" ${o.free ? 'checked' : ''}>May stick out of ${esc(nameOf(ups[ups.length - 1]))}</label>` : ''}
        <label><input type="checkbox" data-c="lock" ${o.lock ? 'checked' : ''}>Lock it, so it cannot be changed by accident</label></div>
      <div class="acts"><button type="button" class="btn sm warn" data-do="delete">${ic('trash-2', 17)}Delete this ${set ? 'set' : tag ? 'tag' : 'place'}</button></div>`}
    ${inside.length ? `<div class="sec"><h3>${photo ? 'Also on ' + esc(nameOf(get(o.parent))) : plural(inside.length, 'picture') + ' here'}</h3><div class="minis">${inside.slice(0, 12).map(q => `<button type="button" data-go="${q.id}" aria-label="${esc(nameOf(q))}">${thumb(q)}</button>`).join('')}</div>
      <button type="button" class="btn sm" style="margin-top:8px" ${tag && !set ? `data-tagfolder="${esc(o.tag)}"` : `data-folder="${photo ? o.parent : o.id}"`}>${ic('folder', 17)}Open as a folder</button></div>` : ''}
    <p class="hint" ${tag ? 'hidden' : ''}>Added ${new Date(o.added > 1 ? o.added : Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}${photo && o.iw ? `. ${o.iw} × ${o.ih} px${o.bytes ? ', ' + size(o.bytes) : ''}` : ''}${photo && /^https?:/i.test(o.link || o.src || '') ? `. ${o.link && !S.have.has(o.id) ? 'Shown from' : 'From'} <a href="${esc(o.link || o.src)}" target="_blank" rel="noopener noreferrer">${esc(siteOf(o.link || o.src))}</a>` : ''}</p>
  </div>`;
  el.hidden = false; hydrate(el); drawShapeIcons(el); fitTitle();
  if (photo && (S.have.has(o.id) || linkOf(o))) showBig(o.id);
  panelFor = o.id; el.scrollTop = top;
}
const fitTitle = () => { const t = $('.title'); if (t && !CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
let bigFor = null, bigUrl = null;
async function showBig(id) {
  const link = !S.have.has(id) && linkOf(get(id));
  if (link) { if (bigUrl && bigFor !== id) URL.revokeObjectURL(bigUrl); bigUrl = link; bigFor = id; const i = $('#bigimg'); if (i) i.onerror = () => { i.hidden = true; if (!i.nextSibling) i.insertAdjacentHTML('afterend', `<div class="wait">${esc(siteOf(link))} is not showing this picture right now. It needs internet, or the website removed it.</div>`); }; }
  else if (bigFor !== id) { const row = await dbGet('img', id); if (openId !== id || !row) return; if (bigUrl) URL.revokeObjectURL(bigUrl); bigUrl = URL.createObjectURL(row.full); bigFor = id; }
  const i = $('#bigimg'); if (i) i.src = bigUrl;
}
const landButtons = now => `<div class="lands">${Object.entries(LANDS).map(([k, [n]]) => `<button type="button" data-land="${k}" aria-label="${n}" title="${n}" ${now ? `aria-pressed="${now === n}"` : ''}><canvas width="60" height="60" style="width:30px;height:30px" data-draw="${k}"></canvas></button>`).join('')}</div>`;
const shapeButtons = now => Object.entries(SHAPES).map(([k, n]) => `<button type="button" data-shape="${k}" aria-pressed="${now === k}" aria-label="${n}" title="${n}"><canvas width="60" height="60" style="width:30px;height:30px" data-draw="${k}"></canvas></button>`).join('');
function drawShapeIcons(root) {
  $$('canvas[data-draw]', root).forEach(cv => { const c = cv.getContext('2d'), k = cv.dataset.draw; c.setTransform(1, 0, 0, 1, 30, 30); c.fillStyle = getComputedStyle(cv).color; if (k === 'polaroid') { c.fillRect(-22, -26, 44, 52); c.clearRect(-17, -21, 34, 32); } else { if (LANDS[k]) { const q = LANDS[k][1], m = k === 'square' ? 42 : 50; shapePath(c, k, q < 1 ? m * q : m, q < 1 ? m : m / q); } else shapePath(c, k, 50, 48); c.fill(); } });
}

const panel = $('#panel');
panel.addEventListener('focusout', () => setTimeout(() => { if (panelStale && !(panel.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]),textarea'))) drawPanel(); }, 30));
panel.addEventListener('input', e => { if (e.target.matches('.title')) fitTitle(); });
panel.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.matches('.title')) { e.preventDefault(); e.target.blur(); }
});
panel.addEventListener('change', async e => {
  const o = get(openId), t = e.target; if (!o) return;
  if (t.dataset.f === 'parent') return setParent(o, t.value);
  if (o.tag && t.dataset.f === 'name') return renameTag(o, t.value);
  if (t.dataset.f) { const v = t.dataset.f === 'name' ? t.value.replace(/\s+/g, ' ').trim() : t.value; if (v !== (o[t.dataset.f] || '')) await patch(o.id, { [t.dataset.f]: v }); return; }
  if (t.dataset.c) return patch(o.id, t.dataset.c === 'nn' ? { nn: !t.checked } : t.dataset.c === 'crop' ? { fit: t.checked ? 'crop' : 'stretch' } : { [t.dataset.c]: t.checked });
  if (t.dataset.prop) {
    const p = get(t.dataset.prop); let v = p.type === 'check' ? t.checked : p.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value.trim();
    if (v === '+new') {
      const f = await ask('Add a choice', `<label class="f">${esc(p.name)}<input type="text" name="v" required autocomplete="off"></label>`, 'Add'); v = f?.get('v').trim();
      if (!v) return drawPanel();
      if (!(p.options || []).includes(v)) await patch(p.id, { options: [...(p.options || []), v] }, { undo: false });
    }
    await setProp([o.id], p.id, v);
  }
});
const setProp = (ids, pid, v) => save(ids.map(get).filter(Boolean).map(o => { const props = { ...(o.props || {}) }; if (v === '' || v == null || v === false) delete props[pid]; else props[pid] = v; return { ...o, props }; }));

async function setParent(o, v) {
  if (o.t === 'photo') {
    if (v === 'inbox') await moveTo([o.id], null);
    else if (v) { await moveTo([o.id], v); toast(`Now on ${nameOf(get(v))}`, { undo: true }); }
    return;
  }
  const p = v && get(v);
  if (!p) return patch(o.id, { parent: null });
  // a place moves into its new parent, made smaller if it would not fit
  const k = Math.min(1, Math.sqrt(areaOf(p) * .3 / areaOf(o))), to = { ...o, parent: p.id, x: p.x, y: p.y, w: o.w * k, h: o.h * k };
  await save([to, ...descendants(S.objs, o.id).map(q => carry(o, to, q))]);
  toast(`Moved into ${nameOf(p)}`, { undo: true });
}

async function newProp(on) {
  const ideas = [['Mood', 'choice'], ['Source', 'link'], ['Rating', 'rating'], ['Location', 'text'], ['Favourite', 'check'], ['Season', 'choice']].filter(([n]) => !propsOf(on).some(p => fold(p.name) === fold(n)));
  const f = await ask('Add a property', `
    <p class="hint">Every ${on === 'photo' ? 'picture' : 'place'} gets this property. Fill it in where you want.</p>
    <label class="f">Name<input type="text" name="name" required maxlength="40" autocomplete="off"></label>
    <div class="chips">${ideas.map(([n, t]) => `<button type="button" class="tagb" data-idea="${n}|${t}">${n}</button>`).join('')}</div>
    <label class="f">What goes in it<select name="type">${Object.entries(TYPES).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
    <label class="f" id="optl" hidden>Choices, separated by commas<input name="options" placeholder="calm, happy, dreamy" autocomplete="off"></label>`, 'Add', {
    onopen(d) {
      const t = $('[name=type]', d), sync = () => { $('#optl', d).hidden = t.value !== 'choice'; }; t.onchange = sync;
      $$('[data-idea]', d).forEach(b => b.onclick = () => { const [n, k] = b.dataset.idea.split('|'); $('[name=name]', d).value = n; t.value = k; sync(); });
    }
  });
  const name = f?.get('name').trim(); if (!name) return null;
  const id = newId('F', S.objs);
  panelFor = null; await save([{ id, t: 'prop', on, name, type: f.get('type'), options: f.get('type') === 'choice' ? parseTags(f.get('options')) : [], added: Date.now() }]);
  return id;
}
async function editProp(id) {
  const p = get(id), used = live(p.on).filter(o => (o.props || {})[id] != null).length;
  const f = await ask('Change this property', `<label class="f">Name<input type="text" name="name" required value="${esc(p.name)}" maxlength="40" autocomplete="off"></label>
    ${p.type === 'choice' ? `<label class="f">Choices, separated by commas<input name="options" value="${esc((p.options || []).join(', '))}" autocomplete="off"></label>` : ''}
    <p class="hint">Type: ${(TYPES[p.type] || TYPES.text)[0]}. Filled in on ${plural(used, p.on === 'photo' ? 'picture' : 'place')}.</p>
    <div class="acts"><button class="btn sm warn" value="del" formnovalidate>${ic('trash-2', 17)}Delete this property everywhere</button></div>`);
  if (!f) return;
  if (f.choice === 'del') { await removeObjects([id]); return toast(`${p.name} put in the trash`, { undo: true }); }
  await patch(id, { name: f.get('name').trim() || p.name, ...(p.type === 'choice' ? { options: parseTags(f.get('options')) } : {}) });
}

// Delete anything. When something stands on a place, ask what should happen to it.
async function deleteThings(ids, page) {
  ids = ids.filter(get); if (!ids.length) return false;
  if (ids.some(isTagThing)) return deleteOnTags(ids, page);
  const things = ids.map(get), on = new Map(); for (const o of things) if (o.t === 'place') for (const k of descendants(S.objs, o.id)) if (!ids.includes(k.id)) on.set(k.id, k);
  const what = things.length === 1 ? nameOf(things[0]) : `${things.length} things`; let all = ids, stay = '';
  if (on.size) {
    const p = [...on.values()].filter(o => o.t === 'photo').length, l = on.size - p, list = [p && plural(p, 'picture'), l && plural(l, 'place')].filter(Boolean).join(' and '), it = things.length === 1 ? 'it' : 'them';
    const f = await ask(`Delete ${esc(what)}?`, `<p class="hint">${list} ${on.size === 1 ? 'stands' : 'stand'} on ${it}.</p><div class="start">
      <button value="one">${ic('layout-grid')}<span><b>Delete only ${things.length === 1 ? esc(what) : 'these'}</b><small>${list} ${on.size === 1 ? 'stays' : 'stay'} on the map.</small></span></button>
      <button value="all">${ic('trash-2')}<span><b>Delete ${it} and everything on ${it}</b><small>${list} will go in the trash too.</small></span></button></div>
      <div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true });
    if (!f) return false; if (f.choice === 'all') all = [...ids, ...on.keys()]; else stay = `. ${list} kept`;
  }
  MapView.setMode('explore'); if (openId && all.includes(openId)) go(view, null, folder);
  await removeObjects(all); toast(`${what} put in the trash${stay}`, { undo: true }); return true;
}
const deleteOpen = () => deleteThings([openId], true);

// ---- tags as islands ---------------------------------------------------------
const without = (o, key) => ({ ...o, tags: (o.tags || []).filter(t => tagKey(t) !== key) }); // its spot is remembered, in case the tag comes back
async function deleteOnTags(ids, page) {
  const sets = ids.filter(isTagSet).map(get), lands = ids.filter(isTagLand).map(get), seen = ids.filter(i => i.includes('@')).map(get), next = new Map(), edit = (id, fn) => next.set(id, fn(next.get(id) || S.objs.get(id)));
  const n = new Set(lands.flatMap(l => TagMap.pics(l.id).map(p => p.id))).size, refs = [...new Set(seen.map(v => v.ref))]; let word;
  if (lands.length && !page && lands.every(l => l.parent)) { // inside a set there are two things you can mean
    const from = [...new Set(lands.map(l => nameOf(get(l.parent))))].join(', '), what = lands.map(l => l.name).join(', '), one = lands.length === 1;
    const f = await ask(`Delete ${esc(what)}?`, `<div class="start"><button value="out">${ic('boxes')}<span><b>Only take ${one ? 'it' : 'them'} out of ${esc(from)}</b><small>The tag${one ? '' : 's'} and the pictures stay.</small></span></button>
      <button value="all">${ic('trash-2')}<span><b>Delete the tag${one ? '' : 's'}</b><small>${plural(n, 'picture')} will lose ${one ? 'this tag' : 'these tags'}, on every island.</small></span></button></div><div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true });
    if (!f) return false; MapView.setMode('explore');
    if (f.choice === 'out') { const by = new Map(); for (const l of lands) by.set(l.parent, [...(by.get(l.parent) || []), l.tag]); await save(setChange([...by].map(([id, out]) => [id, S.objs.get(id).has.filter(k => !out.includes(k))]))); toast(`${what} taken out of ${from}`, { undo: true }); return true; }
    page = 'asked';
  }
  if (sets.length) { word = sets.length === 1 ? nameOf(sets[0]) : plural(sets.length, 'set'); for (const o of setChange(sets.map(k => [k.id, []]))) next.set(o.id, o); for (const k of sets) next.set(k.id, binned({ ...S.objs.get(k.id), color: k.color })); if (!lands.length && !seen.length) word += ' put in the trash. Its tags stay'; }
  if (lands.length) { // an island is a tag: deleting it takes the tag off its pictures
    word = lands.length + sets.length === 1 ? lands[0].name : plural(lands.length + sets.length, 'thing');
    if (n && page !== 'asked' && !await ask(`Delete the tag${lands.length > 1 ? 's' : ''} ${esc(lands.map(l => l.name).join(', '))}?`, `<p>${plural(n, 'picture')} will lose ${lands.length > 1 ? 'these tags' : 'this tag'}. The pictures themselves stay in your atlas.</p>`, 'Delete the tag', { danger: true })) return false;
    for (const l of new Map(lands.map(l => [homeOf(l.id), { ...l, id: homeOf(l.id) }])).values()) { for (const p of TagMap.pics(l.id)) edit(p.id, o => without(o, l.tag)); const st = S.objs.get(l.id); next.set(l.id, binned({ ...(st && !st.del ? st : { id: l.id, t: 'tagland', tag: l.tag, fit: true, auto: true, added: 1 }), name: l.name, color: l.color }, { pics: TagMap.pics(l.id).map(p => p.id) })); }
  }
  if (seen.length) {
    const one = refs.length === 1, names = [...new Set(seen.map(v => get(v.parent).name))].join(', '), what = one ? nameOf(seen[0]) : plural(refs.length, 'picture');
    const f = await ask(`Delete ${esc(what)}?`, `<div class="start">
      <button value="untag">${ic('tag')}<span><b>Only take off the tag ${esc(names)}</b><small>${one ? 'The picture stays' : 'The pictures stay'} everywhere else.</small></span></button>
      <button value="all">${ic('trash-2')}<span><b>Put ${one ? 'the picture' : 'the pictures'} in the trash</b><small>${one ? 'It disappears' : 'They disappear'} from both maps and every tag.</small></span></button></div>
      <div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true });
    if (!f) return false;
    if (f.choice === 'all') { for (const id of refs) next.set(id, binned(next.get(id) || S.objs.get(id))); word ||= what; }
    else { for (const v of seen) edit(v.ref, o => without(o, get(v.parent).tag)); word ||= `${names} taken off ${what}`; MapView.setMode('explore'); await save([...next.values()]); toast(word, { undo: true }); return true; }
  }
  MapView.setMode('explore'); if (next.get(openId)?.del) go(view, null, folder);
  await save([...next.values()]); toast(/trash/.test(word) ? word : `${word} put in the trash`, { undo: true }); return true;
}
async function renameTag(land, value) { // renaming an island renames the tag on every picture
  const name = parseTags(value)[0], key = name && tagKey(name), id = name && tagId(key); if (!name || name === land.name) { panelFor = null; return drawPanel(); }
  const other = id !== land.id && get(id); if (other && !await ask(`Join ${esc(other.name)}?`, `<p>There is already an island for ${esc(other.name)}. The pictures of ${esc(land.name)} will move there.</p>`, 'Join them')) { panelFor = null; return drawPanel(); }
  const old = S.objs.get(land.id), out = TagMap.pics(land.id).map(p => { const spots = { ...(p.spots || {}) }; if (id !== land.id) { if (spots[land.id] && !other) spots[id] = spots[land.id]; delete spots[land.id]; } return { ...p, tags: TagMap.swapTag(p.tags, land.tag, name), spots }; });
  if (id === land.id) out.push({ ...(old || { id, t: 'tagland', tag: key, x: land.x, y: land.y, fit: true, auto: true }), name });
  else { if (!other) out.push({ ...(old && !old.del ? old : { t: 'tagland', fit: true, auto: true, x: land.x, y: land.y, added: Date.now() }), color: land.color, id, tag: key, name }); out.push({ id: land.id, t: 'tagland', del: true });
    for (const k of live('tagset')) if (k.has.includes(land.tag)) { const at = { ...(k.at || {}) }; if (at[land.tag] && !at[key]) at[key] = at[land.tag]; delete at[land.tag]; out.push({ ...k, has: [...new Set(k.has.map(t => t === land.tag ? key : t))], at }); } }
  const was = openId === land.id; openId = was ? null : openId; await save(out); toast(`Renamed to ${name}`, { undo: true }); if (was) go('map', id);
}
async function newTag(s) { // an island drawn or inserted on the tag map is a new tag
  const f = await ask('New tag', '<label class="f">Name<input type="text" name="name" required maxlength="60" placeholder="golden hour" autocomplete="off"></label><p class="hint">Then drag pictures onto it, or add the tag on their pages.</p>', 'Create'), name = parseTags(f?.get('name'))[0]; if (!name) return;
  const key = tagKey(name), id = tagId(key), there = get(id), under = placeAt(TagMap.objs(), s.x, s.y), up = under?.set ? under.id : under?.parent || null; if (there) { MapView.setMode('explore'); MapView.show([there], .7); return toast(`${there.name} already has an island`); }
  await save([{ ...s, id, t: 'place', parent: up, tag: key, name, made: true, color: setting.get('fill', '#ffd166'), z: 0, tags: [], props: {}, note: '', unit: Math.min(34, Math.sqrt(s.w * s.h) / 4), added: Date.now() }]);
  MapView.hold(id); openPaint([id]); drawDeck(); MapView.reveal(); toast(`${name} created. Choose its colour`);
}
// ---- sets: tags grouped under a name -------------------------------------------
// what has to be saved when sets get other tags. A tag that is in no set any more stands alone, close to where it was
function setChange(list) {
  const out = new Map(list.map(([id, has]) => { const o = S.objs.get(id), at = { ...(o.at || {}) }; for (const k of Object.keys(at)) if (!has.includes(k)) delete at[k]; return [id, { ...o, has: [...new Set(has)], at }]; })), still = new Set([...live('tagset').filter(o => !out.has(o.id)), ...out.values()].flatMap(o => o.has || []));
  for (const [id] of list) for (const l of TagMap.all()) if (l.parent === id && !still.has(l.tag)) { const home = homeOf(l.id), o = S.objs.get(home); out.set(home, { ...(o && !o.del ? o : { id: home, t: 'tagland', tag: l.tag, fit: true, added: 1 }), x: l.x, y: l.y, r: 0, auto: true }); }
  return [...out.values()];
}
// tags typed for the first time in a set get an island, although no picture has them yet
const freshTags = tags => tags.filter(t => !get(tagId(tagKey(t)))).map(t => ({ id: tagId(tagKey(t)), t: 'tagland', tag: tagKey(t), name: t, made: true, fit: true, auto: true, added: Date.now() }));
const setForm = (name, tags) => `<label class="f">Name<input type="text" name="name" required maxlength="60" placeholder="Summer" autocomplete="off" value="${esc(name)}"></label>${tagPick('tags', tags, 'Tags in this set')}`;
async function newSet(tags = []) {
  const f = await ask('New set', setForm('', tags), 'Create'), name = f?.get('name').replace(/\s+/g, ' ').trim(); if (!name) return;
  const there = live('tagset').find(o => fold(o.name) === fold(name)), list = pickedTags(f, 'tags'), keys = list.map(tagKey);
  if (there) { await save([...setChange([[there.id, [...there.has, ...keys]]]), ...freshTags(list)]); toast(`Added to your set ${there.name}`, { undo: true }); return showSet(there.id); }
  const on = keys.map(k => get(tagId(k))).filter(o => o && isPlaced(o)), mid = k => on.length ? on.reduce((a, o) => a + o[k], 0) / on.length : 0, id = newId('K', S.objs);
  await save([{ id, t: 'tagset', name, has: keys, at: {}, x: mid('x'), y: mid('y'), r: 0, z: 0, k: 1, fit: true, auto: true, note: '', added: Date.now() }, ...freshTags(list)]);
  toast(`${name} created, with ${plural(keys.length, 'tag')}`, { undo: true }); showSet(id);
}
async function editSet(id) {
  const o = S.objs.get(id), names = o.has.map(k => get(tagId(k))?.name).filter(Boolean);
  const f = await ask('Change this set', `${setForm(o.name, names)}<div class="acts"><button class="btn sm warn" value="del" formnovalidate>${ic('trash-2', 17)}Delete the set</button></div>`); if (!f) return;
  if (f.choice === 'del') return deleteThings([id], true);
  const list = pickedTags(f, 'tags'), hidden = o.has.filter(k => !get(tagId(k))), name = f.get('name').replace(/\s+/g, ' ').trim() || o.name; // keep tags that are only gone for the moment
  await save([...setChange([[id, [...o.has.filter(k => hidden.includes(k) || list.some(t => tagKey(t) === k)), ...list.map(tagKey)]]]).map(x => x.id === id ? { ...x, name } : x), ...freshTags(list)]); toast(`${name} saved`, { undo: true });
}
function showSet(id) { MapView.setMode('explore'); if (view !== 'map' || !TagMap.on) location.hash = '#tags'; setTimeout(async () => { await TagMap.settle(); MapView.show([get(id)], .86); }, 90); }

async function tagSel() { // give the picked-up pictures one more tag: they appear on that island too
  const refs = [...new Set(MapView.sels.map(get).map(o => o.ref || o.id))], n = plural(refs.length, 'picture');
  const f = await ask(`Tag ${n}`, `${tagPick('v', [], 'Tags to add')}<p class="hint">${refs.length === 1 ? 'It appears' : 'They appear'} on each of these islands. Nothing is copied.</p>`, 'Add tags'), t = pickedTags(f, 'v'); if (!t.length) return;
  await save(refs.map(id => S.objs.get(id)).map(o => ({ ...o, tags: parseTags([...(o.tags || []), ...t].join(',')) }))); toast(`${t.join(', ')} added to ${n}`, { undo: true });
}

function lightbox() {
  const d = $('#light'); if (!bigUrl || bigFor !== openId) return; const o = get(openId);
  d.innerHTML = `<img src="${esc(bigUrl)}" alt="${esc(nameOf(o))}" referrerpolicy="no-referrer"><div class="tb"><a class="ib" href="${esc(bigUrl)}" ${bigUrl.startsWith('blob:') ? '' : 'target="_blank" rel="noopener noreferrer"'} download="${slug(nameOf(o))}.${o.ext || 'jpg'}" aria-label="Save this picture">${ic('download')}</a><button type="button" class="ib" aria-label="Close" data-x>${ic('x')}</button></div>`;
  d.onclick = e => { if (!e.target.closest('a')) d.close(); }; d.showModal();
}

// ---- the library ------------------------------------------------------------
let look = setting.get('look', 'grid'), sort = setting.get('sort', 'new'), text = '', onTags = [], filt = null, limit = 180, picking = false;
const picked = new Set();
function libraryList() {
  let l = live('photo');
  if (folder === 'inbox') l = l.filter(o => !isPlaced(o)); else if (folder === 'loose') l = l.filter(o => isPlaced(o) && !get(o.parent)); else if (folder === 'untagged') l = l.filter(o => !(o.tags || []).length); else if (isTagSet(folder)) { const has = new Set(S.objs.get(folder)?.has); l = l.filter(o => (o.tags || []).some(t => has.has(tagKey(t)))); } else if (folder !== 'all') l = l.filter(o => chain(S.objs, o).some(p => p.id === folder));
  const props = propsOf('photo'), words = fold(text).split(/\s+/).filter(Boolean);
  l = l.filter(o => matches(S.objs, props, o, words) && onTags.every(t => (o.tags || []).some(x => fold(x) === t)));
  if (filt) l = l.filter(o => { const v = (o.props || {})[filt.p]; return filt.v === '?' ? v == null : filt.v === '*' ? v != null : String(v) === filt.v; });
  const by = { new: (a, b) => b.added - a.added, old: (a, b) => a.added - b.added, name: (a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }), date: (a, b) => (b.date || '').localeCompare(a.date || '') };
  return l.sort(by[sort] || by.new);
}
// ---- the trash ----------------------------------------------------------------
function trashPage() {
  const groups = new Map(); for (const o of inBin()) (groups.get(o.bin.b) || groups.set(o.bin.b, []).get(o.bin.b)).push(o);
  const rows = [...groups].sort((a, b) => b[1][0].bin.at - a[1][0].bin.at), bytes = inBin().reduce((n, o) => n + (o.bytes || 0), 0);
  const row = ([b, l]) => {
    const o = l.find(x => b.startsWith(x.id + '.')) || l[0], rest = l.filter(x => x !== o), p = rest.filter(x => x.t === 'photo').length, q = rest.length - p;
    const what = { photo: 'Picture', place: 'Place', tagset: `Set of ${plural(o.has?.length || 0, 'tag')}`, tagland: o.bin.pics?.length ? `Tag, from ${plural(o.bin.pics.length, 'picture')}` : 'Tag', ground: 'Registered ground', prop: 'Property' }[o.t] || '', also = [p && plural(p, 'picture'), q && plural(q, 'place')].filter(Boolean).join(' and ');
    return `<li class="binrow">${o.t === 'photo' ? thumb(o) : o.t === 'prop' ? `<span class="sw" style="display:grid;place-items:center;--k:var(--soft);--k2:var(--soft)">${ic((TYPES[o.type] || TYPES.text)[1])}</span>` : swatch(o)}
      <span class="bt"><b>${esc(nameOf(o))}</b><small>${what}${also ? `, with ${also}` : ''}. ${new Date(o.bin.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></span>
      <button type="button" class="btn sm pri" data-restore="${esc(b)}">${ic('undo-2', 17)}Restore</button><button type="button" class="ib" data-forever="${esc(b)}" aria-label="Delete ${esc(nameOf(o))} for ever" title="Delete for ever">${ic('x')}</button></li>`;
  };
  return `<nav class="crumbs"><button type="button" data-folder="all">Library</button></nav><div class="head"><h2>Trash</h2><span class="hint">${rows.length ? plural(rows.length, 'thing') + (bytes ? ', ' + size(bytes) : '') : ''}</span>${rows.length ? `<button type="button" class="btn sm warn" data-do="emptybin">${ic('trash-2', 17)}Empty the trash</button>` : ''}</div>
    ${rows.length ? `<p class="hint">Things stay here until you empty the trash.</p><ul class="binlist">${rows.slice(0, limit).map(row).join('')}</ul>${rows.length > limit ? '<div class="empty"><button type="button" class="btn" data-do="more">Show more</button></div>' : ''}` : `<div class="empty">${ic('trash-2', 34)}<p>The trash is empty.</p></div>`}`;
}
async function deleteForever(b) {
  const l = inBin().filter(o => b == null || o.bin.b === b), o = l.find(x => b && b.startsWith(x.id + '.')) || l[0]; if (!o) return;
  if (!await ask(b == null ? 'Empty the trash?' : `Delete ${esc(nameOf(o))} for ever?`, `<p>${b == null ? 'Everything in the trash' : l.length > 1 ? 'It and everything that went with it' : 'It'} will be deleted on all your devices. This cannot be undone.</p>`, 'Delete for ever', { danger: true })) return;
  for (const id of await forget(b)) { urls.delete(id); Pics.drop(id); } toast('Deleted for ever');
}

function drawLibrary() {
  const el = $('#v-library'), f = get(folder), n = countPics(), pics = live('photo');
  if (!['all', 'inbox', 'loose', 'untagged', 'trash'].includes(folder) && !f) folder = 'all';
  const inbox = pics.filter(o => !isPlaced(o)).length, loose = pics.filter(o => isPlaced(o) && !get(o.parent)).length;
  const title = f ? nameOf(f) : { all: 'All pictures', inbox: 'Inbox', loose: 'Not on a place', untagged: 'Without a tag' }[folder], list = libraryList(), subs = f ? kidsOf(f.id) : folder === 'all' ? kidsOf(null) : [];
  const old = $('.lib', el), top = old && el.dataset.f === folder ? old.scrollTop : 0, hadFocus = document.activeElement?.id === 'lq' && [document.activeElement.selectionStart];
  const sideBtn = (id, icon, name, c, d = 0) => `<button type="button" data-folder="${id}" style="--d:${d}" ${folder === id ? 'aria-current="true"' : ''}>${icon}<span>${name}</span><small>${c || ''}</small></button>`;
  const tags = allTags(), props = propsOf('photo');
  const fopts = props.map(p => { const vals = [...new Set(pics.map(o => (o.props || {})[p.id]).filter(v => v != null).map(String))].sort().slice(0, 40), cur = v => filt?.p === p.id && filt.v === v ? 'selected' : ''; return `<optgroup label="${esc(p.name)}">${p.type === 'check' ? '' : vals.map(v => `<option value="${p.id}|${esc(v)}" ${cur(v)}>${esc(p.type === 'rating' ? '★'.repeat(+v) : v)}</option>`).join('')}<option value="${p.id}|*" ${cur('*')}>${esc(p.name)}: ${p.type === 'check' ? 'yes' : 'filled in'}</option><option value="${p.id}|?" ${cur('?')}>${esc(p.name)}: ${p.type === 'check' ? 'no' : 'empty'}</option></optgroup>`; }).join('');
  const shown = list.slice(0, limit), mark = o => picking ? `aria-pressed="${picked.has(o.id)}"` : openId === o.id ? 'aria-current="true"' : '';
  const where = o => { const p = get(o.parent); return p ? nameOf(p) : isPlaced(o) ? 'Not on a place' : 'Inbox'; };
  const trash = new Set(inBin().map(o => o.bin.b)).size, side = `<nav class="side" aria-label="Folders">${sideBtn('all', ic('images'), 'All pictures', pics.length)}${sideBtn('inbox', ic('inbox'), 'Inbox', inbox)}<hr>
    ${placeTree().map(([p, d]) => sideBtn(p.id, swatch(p), esc(nameOf(p)), n.get(p.id), d)).join('')}${loose ? '<hr>' + sideBtn('loose', ic('map-pin'), 'Not on a place', loose) : ''}<hr>${sideBtn('trash', ic('trash-2'), 'Trash', trash)}</nav>`;
  if (folder === 'trash') { el.innerHTML = side + `<div class="lib">${trashPage()}</div>`; el.dataset.f = folder; $('.lib', el).scrollTop = top; return hydrate(el); }
  el.innerHTML = `${side}
  <div class="lib">
    ${f || folder !== 'all' ? `<nav class="crumbs"><button type="button" data-folder="all">Library</button>${f ? chain(S.objs, f).map(p => `<span>›</span><button type="button" data-folder="${p.id}">${esc(nameOf(p))}</button>`).join('') : ''}</nav>` : ''}
    <div class="head"><h2>${esc(title)}</h2><span class="hint">${plural(list.length, 'picture')}</span>
      ${f ? `<button type="button" class="btn sm" data-go="${f.id}">Open its page</button>` : ''}
      <button type="button" class="btn sm" data-do="pick" aria-pressed="${picking}">${picking ? 'Done' : 'Select'}</button></div>
    ${subs.length || (folder === 'all' && (inbox || trash)) ? `<div class="folders">${folder === 'all' && inbox ? `<button type="button" data-folder="inbox"><span class="sw" style="display:grid;place-items:center;--k:var(--soft);--k2:var(--soft)">${ic('inbox')}</span><span><b>Inbox</b><small>${plural(inbox, 'picture')}</small></span></button>` : ''}${subs.map(p => `<button type="button" data-folder="${p.id}">${swatch(p)}<span><b>${esc(nameOf(p))}</b><small>${plural(n.get(p.id) || 0, 'picture')}</small></span></button>`).join('')}${folder === 'all' && trash ? `<button type="button" data-folder="trash"><span class="sw" style="display:grid;place-items:center;--k:var(--soft);--k2:var(--soft)">${ic('trash-2')}</span><span><b>Trash</b><small>${plural(trash, 'thing')}</small></span></button>` : ''}</div>` : ''}
    <div class="tools"><input type="search" id="lq" placeholder="Search names, tags, notes, properties" aria-label="Search" value="${esc(text)}">
      <div class="seg" role="group" aria-label="Layout"><button type="button" data-look="grid" aria-pressed="${look === 'grid'}">${ic('layout-grid', 17)}Grid</button><button type="button" data-look="table" aria-pressed="${look === 'table'}">${ic('table-2', 17)}Table</button></div>
      <select id="lsort" aria-label="Sort">${Object.entries({ new: 'Newest first', old: 'Oldest first', name: 'By name', date: 'By date taken' }).map(([k, v]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      ${props.length ? `<select id="lfilt" aria-label="Filter by property"><option value="">Any property</option>${fopts}</select>` : ''}</div>
    ${tags.length ? `<div class="tagrow">${tags.filter(({ t }, i) => i < 40 || onTags.includes(fold(t))).map(({ t, n }) => `<button type="button" class="tagb" data-tag="${esc(fold(t))}" aria-pressed="${onTags.includes(fold(t))}">${esc(t)}<small>${n}</small></button>`).join('')}</div>` : ''}
    ${!list.length ? `<div class="empty">${pics.length ? '<p>Nothing matches here.</p>' : '<p>No pictures yet. Upload some, use a URL, or drop them anywhere in this window.</p>'}${pics.length ? '' : `<button type="button" class="btn hot" data-do="add">${ic('image-plus')}Add pictures</button>`}</div>`
      : look === 'grid' ? `<div class="grid">${shown.map(o => `<button type="button" class="card" data-pic="${o.id}" ${mark(o)}>${thumb(o)}${picking ? `<span class="tick">${ic('check', 17)}</span>` : ''}<b>${esc(nameOf(o))}</b><small>${esc((o.tags || []).join(', ') || where(o))}</small></button>`).join('')}</div>`
      : `<div class="tw"><table><thead><tr><th></th><th>Name</th><th>ID</th><th>Place</th><th>Tags</th><th>Date</th>${props.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${shown.map(o => `<tr data-pic="${o.id}" tabindex="0" ${picking ? `aria-selected="${picked.has(o.id)}"` : mark(o)}><td>${thumb(o)}</td><td><b>${esc(nameOf(o))}</b></td><td>${o.id}</td><td>${esc(where(o))}</td><td>${esc((o.tags || []).join(', '))}</td><td>${o.date ? fmtDate(o.date) : ''}</td>${props.map(p => `<td>${esc(showValue(p, (o.props || {})[p.id]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
    ${list.length > limit ? `<div class="empty"><button type="button" class="btn" data-do="more">Show more</button></div>` : ''}
  </div>
  ${picking ? `<div class="bulk"><b>${picked.size} selected</b><button type="button" class="btn sm" data-bulk="all">All</button>${picked.size ? `<button type="button" class="btn sm" data-bulk="tag">${ic('tag', 17)}Tag</button><button type="button" class="btn sm" data-bulk="move">${ic('map-pin', 17)}Place</button><button type="button" class="btn sm" data-bulk="prop">${ic('sliders-horizontal', 17)}Property</button><button type="button" class="btn sm warn" data-bulk="del">${ic('trash-2', 17)}Delete</button>` : ''}</div>` : ''}`;
  el.dataset.f = folder; $('.lib', el).scrollTop = top; hydrate(el);
  if (hadFocus) { const q = $('#lq'); q.focus(); q.setSelectionRange(...hadFocus, ...hadFocus); }
}
// ---- the list of tags ---------------------------------------------------------
let tagText = '', tagSort = setting.get('tagsort', 'name');
function drawTagList() {
  const el = $('#v-taglist'), old = $('.lib', el), top = old ? old.scrollTop : 0, cur = document.activeElement?.id === 'tq' && document.activeElement.selectionStart;
  const on = new Map(); for (const p of live('photo')) for (const k of new Set((p.tags || []).map(tagKey))) (on.get(k) || on.set(k, []).get(k)).push(p);
  const all = TagMap.lands().map(o => ({ o, pics: on.get(o.tag) || [] })), q = fold(tagText.trim()), sets = tagSets(), used = new Set(sets.flatMap(k => k.has || []));
  const byName = (a, b) => nameOf(a.o).localeCompare(nameOf(b.o), undefined, { numeric: true }), order = l => l.sort((a, b) => tagSort === 'most' && b.pics.length - a.pics.length || byName(a, b)), fits = ({ o }) => fold(nameOf(o)).includes(q);
  const row = ({ o, pics }) => `<li class="binrow"><button type="button" class="tl" data-tagfolder="${esc(o.tag)}">${swatch(o)}<span class="bt"><b>${esc(nameOf(o))}</b><small>${plural(pics.length, 'picture')}</small></span><span class="few" aria-hidden="true">${pics.slice(-4).reverse().map(thumb).join('')}</span></button>
      <button type="button" class="ib" data-gotag="${homeOf(o.id)}" aria-label="Show ${esc(nameOf(o))} on the map" title="Show its island">${ic('map-pin')}</button></li>`;
  const groups = sets.map(k => { const mine = all.filter(({ o }) => (k.has || []).includes(o.tag)), hit = fold(nameOf(k)).includes(q), l = order(hit ? mine : mine.filter(fits)); return !hit && !l.length ? '' : `<section class="tagset"><div class="binrow seth"><button type="button" class="tl" data-folder="${k.id}">${swatch(k)}<span class="bt"><b>${esc(nameOf(k))}</b><small>${plural(mine.length, 'tag')}, ${plural(TagMap.pics(k.id).length, 'picture')}</small></span></button><button type="button" class="ib" data-setedit="${k.id}" aria-label="Change ${esc(nameOf(k))}" title="Change this set">${ic('pencil-line')}</button><button type="button" class="ib" data-gotag="${k.id}" aria-label="Show ${esc(nameOf(k))} on the map" title="Show it on the map">${ic('map-pin')}</button></div><ul class="binlist taglist">${l.map(row).join('')}</ul></section>`; }).join('');
  const alone = order(all.filter(({ o }) => !used.has(o.tag)).filter(fits));
  el.innerHTML = `<div class="lib"><div class="head"><h2>Tags</h2><span class="hint">${all.length ? plural(all.length, 'tag') : ''}${sets.length ? ` and ${plural(sets.length, 'set')}` : ''}</span><button type="button" class="btn sm" data-do="newset">${ic('boxes', 17)}New set</button></div>
    ${all.length || sets.length ? `<div class="tools"><input type="search" id="tq" placeholder="Search tags" aria-label="Search tags" value="${esc(tagText)}"><select id="tsort" aria-label="Sort">${Object.entries({ name: 'By name', most: 'Most pictures first' }).map(([k, v]) => `<option value="${k}" ${tagSort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>` : ''}
    ${groups}${alone.length ? `${sets.length ? '<h3 class="aloneh">Not in a set</h3>' : ''}<ul class="binlist taglist">${alone.map(row).join('')}</ul>` : ''}
    ${(all.length || sets.length) && !groups && !alone.length ? '<div class="empty"><p>No tag matches.</p></div>' : ''}${all.length || sets.length ? '' : `<div class="empty">${ic('tag', 34)}<p>No tags yet. Add a tag to a picture and it appears here.</p></div>`}</div>`;
  $('.lib', el).scrollTop = top; hydrate(el);
  if (cur !== false) { const i = $('#tq'); if (i) { i.focus(); i.setSelectionRange(cur, cur); } }
}
$('#v-taglist').addEventListener('input', e => { if (e.target.id === 'tq') { tagText = e.target.value; drawTagList(); } });
$('#v-taglist').addEventListener('change', e => { if (e.target.id === 'tsort') { setting.set('tagsort', tagSort = e.target.value); drawTagList(); } });

const lib = $('#v-library');
lib.addEventListener('input', e => { if (e.target.id === 'lq') { text = e.target.value; limit = 180; drawLibrary(); } });
lib.addEventListener('change', e => {
  if (e.target.id === 'lsort') setting.set('sort', sort = e.target.value);
  else if (e.target.id === 'lfilt') { const i = e.target.value.indexOf('|'); filt = i < 0 ? null : { p: e.target.value.slice(0, i), v: e.target.value.slice(i + 1) }; } else return;
  drawLibrary();
});
lib.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr')) e.target.click(); });
lib.addEventListener('click', async e => {
  const b = e.target.closest('[data-pic],[data-look],[data-tag],[data-bulk]'); if (!b) return;
  if (b.dataset.pic) { if (!picking) return openPage(b.dataset.pic); picked.has(b.dataset.pic) ? picked.delete(b.dataset.pic) : picked.add(b.dataset.pic); return drawLibrary(); }
  if (b.dataset.look) { setting.set('look', look = b.dataset.look); return drawLibrary(); }
  if (b.dataset.tag) { const t = b.dataset.tag; onTags = onTags.includes(t) ? onTags.filter(x => x !== t) : [...onTags, t]; limit = 180; return drawLibrary(); }
  const ids = [...picked].filter(get), what = b.dataset.bulk, n = plural(ids.length, 'picture');
  if (what === 'all') { const l = libraryList(), every = l.every(o => picked.has(o.id)); l.forEach(o => every ? picked.delete(o.id) : picked.add(o.id)); return drawLibrary(); }
  if (what === 'tag') { const f = await ask(`Tag ${n}`, tagPick('v', [], 'Tags to add'), 'Add tags'), t = pickedTags(f, 'v'); if (!t.length) return; await save(ids.map(get).map(o => ({ ...o, tags: parseTags([...(o.tags || []), ...t].join(',')) }))); toast(`${n} tagged`, { undo: true }); }
  if (what === 'move') { const f = await ask(`Place ${n}`, `<label class="f">Where<select name="v">${placeOptions('', new Set(), '<option value="">Inbox</option>')}</select></label>`, 'Place them'); if (!f) return; await moveTo(ids, f.get('v') || null); toast(`${n} moved`, { undo: true }); }
  if (what === 'del') { await removeObjects(ids); picked.clear(); toast(`${n} put in the trash`, { undo: true }); }
  if (what === 'prop') {
    let ps = propsOf('photo'); if (!ps.length) { if (!await newProp('photo')) return; ps = propsOf('photo'); }
    const a = await ask(`Set a property on ${n}`, `<label class="f">Property<select name="p">${ps.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`, 'Next'); if (!a) return;
    const p = get(a.get('p')), field = { check: '<select name="v"><option value="1">Yes</option><option value="">No</option></select>', rating: `<select name="v"><option value="">None</option>${[1, 2, 3, 4, 5].map(i => `<option value="${i}">${'★'.repeat(i)}</option>`).join('')}</select>`, choice: `<input type="text" name="v" list="ch" autocomplete="off"><datalist id="ch">${(p.options || []).map(o => `<option value="${esc(o)}">`).join('')}</datalist>`, number: '<input type="number" step="any" name="v">', date: '<input type="date" name="v">' }[p.type] || '<input type="text" name="v" autocomplete="off">';
    const f = await ask(`Set a property on ${n}`, `<label class="f">${esc(p.name)}${field}</label>`, 'Set it'); if (!f) return;
    let v = f.get('v').trim(); if (p.type === 'choice' && v && !(p.options || []).includes(v)) await patch(p.id, { options: [...(p.options || []), v] }, { undo: false });
    if (p.type === 'check') v = !!v; else if (v !== '' && (p.type === 'number' || p.type === 'rating')) v = +v;
    await setProp(ids, p.id, v); toast(`${p.name} set on ${n}`, { undo: true });
  }
});

// ---- around the map: tray, selection bar, search --------------------------------
let trayOpen = false, shapesOpen = false;
function drawDeck() {
  const m = MapView.mode, ids = MapView.sels, o = ids.length === 1 && get(ids[0]), n = ids.length, box = live('photo').filter(q => !isPlaced(q)), bar = $('#selbar'), tray = $('#tray'), modes = $('.modes');
  $$('button', modes).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  if (Array.isArray(painting)) { // the colour window follows what is picked up
    const l = ids.filter(id => get(id)?.t === 'place'); if (m !== 'arrange' || !l.length || l.length !== n) painting = false; else if (l.join() !== painting.join()) openPaint(l);
  }
  $('#paint').hidden = !painting; if (painting) { bar.hidden = tray.hidden = modes.hidden = true; return; }
  if (m === 'shape') return drawShapeBar(bar, tray, modes);
  bar.classList.remove('shaper'); bar.hidden = m === 'explore'; modes.hidden = m === 'arrange' && (n > 0 || MapView.several);
  bar.classList.toggle('big2', modes.hidden); bar.classList.toggle('inserter', m === 'draw');
  if (m === 'draw') bar.innerHTML = `<p>Tap a shape to insert it, or draw your own outline with one finger.</p>${landButtons()}`;
  else if (!modes.hidden) bar.innerHTML = '<p>Tap anything, or draw a loop around several. Two fingers move the map.</p>';
  else {
    const named = n === 1 && ids[0].startsWith('N:') && get(ids[0].slice(2)), kind = t => n > 0 && !named && ids.every(id => get(id).t === t), pics = kind('photo'), lands = kind('place'), lock = !named && MapView.locked, v = MapView.measure() || { size: 100, angle: 0 };
    const t = (act, icon, name, on, full = name) => `<button type="button" class="tool" data-do="${act}" aria-label="${full}" title="${full}" ${on == null ? '' : `aria-pressed="${on}"`}>${ic(icon)}<span>${name}</span></button>`;
    const first = lock ? `<span class="ttl">Locked</span>` : n ? `<button type="button" class="ib" data-step="-1" aria-label="Smaller" title="Smaller">${ic('minus')}</button><button type="button" class="val" data-do="typesize" id="szv" aria-label="Type a size">${v.size}%</button><button type="button" class="ib" data-step="1" aria-label="Bigger" title="Bigger">${ic('plus')}</button><button type="button" class="val" data-do="typeangle" id="angv" aria-label="Type an angle">${v.angle}°</button>` : '<p>Tap everything you want.</p>';
    const also = pics && o && o.ref ? TagMap.of(o.ref).filter(v => v.id !== o.id) : [];
    const list = named ? [t('namereset', 'refresh-cw', 'Reset', null, 'Put the name back'), t('delsel', 'trash-2', 'Hide', null, 'Hide the name')]
      : lock ? [t('lock', 'lock', 'Unlock')]
      : [t('several', 'list-checks', 'Several', MapView.several, 'Pick several things'), ...(!n ? [] : [
        lands && t('colour', 'palette', 'Colour'), lands && o && t('shapesel', 'blend', 'Shape', null, 'Edit the shape'), TagMap.on && lands && ids.every(id => get(id).tag) && t('groupsel', 'boxes', 'Group', null, 'Group into a set'), lands && o && o.set && t('settags', 'tag', 'Tags', null, 'Choose its tags'), lands && o && !(o.nn && o.name) && t('nameit', 'type', 'Name', null, o.name ? 'Pick up its name' : 'Give it a name'),
        pics && t('shapes', 'shapes', 'Shape', null, 'Change the shape'), t('fliph', 'flip-vertical-2', 'Mirror', null, 'Mirror left to right'), t('flipv', 'flip-horizontal-2', 'Flip', null, 'Flip upside down'), TagMap.on ? pics && t('tagsel', 'tag', 'Add tag', null, 'Add a tag') : t('dup', 'copy-plus', 'Copy', null, 'Duplicate'),
        t('front', 'bring-to-front', 'Front', null, 'Bring to front'), t('behind', 'send-to-back', 'Back', null, 'Send to back'), t('turnlock', 'rotate-cw', 'Turning', !MapView.turnLock, MapView.turnLock ? 'Turning is off' : 'Turning is on'), t('lock', 'lock-open', 'Lock', null, 'Lock in place'), t('delsel', 'trash-2', 'Delete')])].filter(Boolean);
    const tools = shapesOpen && pics ? `<div class="shapes">${shapeButtons(o ? o.shape || 'round' : '')}</div>` : `<div class="toolrow" style="--n:${list.length > 6 ? Math.ceil(list.length / 2) : Math.max(4, list.length)}">${list.join('')}</div>`;
    bar.innerHTML = `<div class="r1">${first}<span class="gap"></span>${named ? '<span class="ttl">Name</span>' : o ? `<button type="button" class="btn sm" data-go="${o.ref || homeOf(o.id)}">Open</button>` : n ? `<span class="ttl">${n} picked</span>` : ''}<button type="button" class="btn sm pri" data-do="${shapesOpen ? 'shapes' : 'done'}">${shapesOpen ? 'Back' : 'Done'}</button></div>${tools}${also.length ? `<div class="also"><span>Same picture on</span>${also.map(v => { const l = get(v.parent), k = l.id !== homeOf(l.id) && get(l.parent); return `<button type="button" class="tagb" data-spot="${v.id}">${esc(l.name)}${k ? ' in ' + esc(nameOf(k)) : ''}</button>`; }).join('')}</div>` : ''}`;
  }
  drawShapeIcons(bar);
  tray.hidden = TagMap.on || !box.length || m === 'draw' || modes.hidden;
  if (!tray.hidden) {
    tray.innerHTML = `<div class="hd">${ic('inbox')}<span>${plural(box.length, 'picture')} to place</span>${trayOpen ? `<button type="button" class="btn sm" data-do="placeall">Place all here</button>` : ''}<button type="button" class="btn sm" data-do="tray">${trayOpen ? 'Hide' : 'Show'}</button></div>${trayOpen ? `<div class="row">${box.slice(0, 60).map(q => `<button type="button" data-drop="${q.id}" aria-label="Place ${esc(nameOf(q))}">${thumb(q)}</button>`).join('')}</div>` : ''}`;
    hydrate(tray);
  }
}
$('#map').addEventListener('pointerdown', () => { if (MapView.mode === 'draw' || MapView.mode === 'shape') $('#toast').hidden = true; }, true);
// the bar for changing the outline of a place
const TOOLS = { pull: ['move', 'Pull', 'Drag the edge. Zoom in to change small details.'], add: ['plus', 'Add', 'Start inside, draw outwards, and come back in.'], cut: ['scissors', 'Cut', 'Circle the part to remove, crossing the edge.'], redraw: ['pencil-line', 'Redraw', 'Draw the whole outline again in one loop.'], shapes: ['shapes', 'Shapes', 'Tap a shape to turn the whole place into it.'] };
function drawShapeBar(bar, tray, modes) {
  const s = MapView.shaping, o = get(s.id); if (!o) return MapView.setMode('explore');
  if (bar.classList.contains('shaper') && document.activeElement?.id === 'reach') document.activeElement.blur();
  const up = isTagThing(o.id) ? null : chain(S.objs, o).pop(); tray.hidden = modes.hidden = true; bar.hidden = false; bar.classList.remove('inserter'); bar.classList.add('big2', 'shaper');
  bar.innerHTML = `<div class="r1"><span class="ttl">${esc(nameOf(o))}</span><span class="gap"></span><button type="button" class="btn sm pri" data-do="done">Done</button></div>
    <div class="tools4">${Object.entries(TOOLS).map(([k, [i, n]]) => `<button type="button" data-tool="${k}" aria-pressed="${s.tool === k}">${ic(i)}${n}</button>`).join('')}</div>
    <p class="say">${TOOLS[s.tool][2]}</p>
    ${s.tool === 'shapes' ? landButtons() : ''}
    ${s.tool === 'pull' ? `<label class="slide"><span>How much follows</span><input type="range" id="reach" min="20" max="200" value="${s.reach}"></label>` : ''}
    ${up ? `<label class="slide"><input type="checkbox" id="free" ${o.free ? 'checked' : ''}><span>May stick out of ${esc(nameOf(up))}</span></label>` : ''}`;
  drawShapeIcons(bar);
}
$('#selbar').addEventListener('input', e => { if (e.target.id === 'reach') MapView.setReach(+e.target.value); });
$('#selbar').addEventListener('change', e => { if (e.target.id === 'free') patch(MapView.shaping.id, { free: e.target.checked }); });
function editShape(id) {
  const o = get(id); if (!o) return; if (o.lock) return toast('This place is locked. Unlock it first');
  painting = false; go('map', wide() && openId ? id : null); setTimeout(() => MapView.editShape(id), 60);
}

// ---- colours, for the background and for places, with HSL or RGB sliders ------------------------------
// painting: false, 'ground' for the background, or the IDs of the places being coloured
let painting = false, opac = 1, scale = setting.get('scale', 'hsl'), hsl = [0, 0, 0], rgb = [0, 0, 0];
const SCALES = { hsl: [['Hue', 360, '°'], ['Saturation', 100, '%'], ['Lightness', 100, '%']], rgb: [['Red', 255, ''], ['Green', 255, ''], ['Blue', 255, '']] };
function readColour() {
  const p = painting !== 'ground' && get([].concat(painting)[0]); rgb = hexToRgb(p ? colourOf(p) : MapView.ground()); opac = p ? opacityOf(p) : 1;
  const h = rgbToHsl(rgb); hsl = h[1] ? h : [hsl[0], 0, h[2]];
}
function openPaint(what) {
  painting = what; trayOpen = false; if (!Array.isArray(what)) { MapView.setMode('explore'); if (innerWidth <= 820 && openId) go('map'); }
  readColour(); buildPaint();
}
// the colours already on the map, so islands can match
function usedColours() { const n = new Map(); for (const c of [...liveOn('place').map(colourOf), MapView.ground()]) n.set(c.toLowerCase(), (n.get(c.toLowerCase()) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c]) => c); }
function buildPaint() {
  $('#paint').innerHTML = `<div class="r1"><b class="ttl">${painting === 'ground' ? 'Background' : !Array.isArray(painting) ? 'Ground: ' + esc(get(painting).name) : painting.length === 1 ? esc(nameOf(get(painting[0]))) : painting.length + ' places'}</b><span class="gap"></span><div class="seg" role="group" aria-label="Colour system"><button type="button" data-scale="hsl" aria-pressed="${scale === 'hsl'}">HSL</button><button type="button" data-scale="rgb" aria-pressed="${scale === 'rgb'}">RGB</button></div><button type="button" class="ib" data-do="paintclose" aria-label="Close">${ic('x')}</button></div>
    ${SCALES[scale].map(([n, max, u], i) => `<div class="chan"><label for="ch${i}">${n}</label><input type="range" id="ch${i}" data-ch="${i}" min="0" max="${max}" step="1"><input type="number" data-num="${i}" min="0" max="${max}" aria-label="${n}${u ? ' in ' + (u === '%' ? 'percent' : 'degrees') : ''}"></div>`).join('')}
    ${painting === 'ground' ? '' : `<div class="chan"><label for="op">Opacity</label><input type="range" id="op" data-op min="0" max="100" step="1"><input type="number" data-op min="0" max="100" aria-label="Opacity in percent"></div>`}
    ${typeof painting === 'string' && painting !== 'ground' ? '' : `<div class="myg">${groundButtons(Array.isArray(painting) && get(painting[0]))}<button type="button" data-do="regpaint">${ic('bookmark-plus', 18)}<span>Register</span></button></div>`}
    <div class="used">${usedColours().map(c => `<button type="button" data-use="${c}" style="background:${c}" aria-label="Use ${c}"></button>`).join('')}</div>
    <div class="r1"><span class="patch"></span><input id="hex" aria-label="Colour code" maxlength="7" spellcheck="false" autocomplete="off"><span class="gap"></span>${painting === 'ground' ? '<button type="button" class="btn sm" data-do="paintreset">Default</button>' : '<button type="button" class="btn sm pri" data-do="paintclose">Done</button>'}</div>`;
  showPaint();
}
function showPaint(skip) {
  const v = scale === 'hsl' ? hsl : rgb, hex = rgbToHex(rgb), css = (i, x) => { const w = [...v]; w[i] = x; return rgbToHex(scale === 'hsl' ? hslToRgb(w) : w); };
  SCALES[scale].forEach(([, max], i) => {
    const s = $(`[data-ch="${i}"]`), n = $(`[data-num="${i}"]`); if (s !== skip) s.value = Math.round(v[i]); if (n !== skip) n.value = Math.round(v[i]);
    const stops = scale === 'hsl' && i === 0 ? [0, 60, 120, 180, 240, 300, 360].map(h => rgbToHex(hslToRgb([h, 100, 50]))) : [0, .5, 1].map(t => css(i, max * t)); s.style.setProperty('--track', `linear-gradient(90deg,${stops.join(',')})`);
  });
  $$('#paint [data-op]').forEach(e => { if (e !== skip) e.value = Math.round(opac * 100); e.style.setProperty('--track', `linear-gradient(90deg,transparent,${hex})`); });
  if ($('#hex') !== skip) $('#hex').value = hex; $('.patch').style.background = hex;
}
const paintBox = $('#paint');
onChange(() => queueMicrotask(() => { if (painting && !paintBox.contains(document.activeElement?.closest?.('input'))) { if (typeof painting === 'string' && painting !== 'ground' && !get(painting)) { painting = false; return drawDeck(); } readColour(); buildPaint(); } }));
paintBox.addEventListener('input', e => {
  const t = e.target, i = +(t.dataset.ch ?? t.dataset.num);
  if ('op' in t.dataset) { if (t.value === '') return; opac = clamp(+t.value, 0, 100) / 100; }
  else if (t.id === 'hex') { const h = '#' + t.value.replace('#', '').trim(); if (!isHex(h)) return; rgb = hexToRgb(h); const q = rgbToHsl(rgb); hsl = q[1] ? q : [hsl[0], 0, q[2]]; }
  else { if (t.value === '') return; const v = clamp(+t.value, 0, SCALES[scale][i][1]); if (scale === 'hsl') { hsl[i] = v; rgb = hslToRgb(hsl).map(Math.round); } else { rgb[i] = v; const h = rgbToHsl(rgb); hsl = h[1] ? h : [hsl[0], 0, h[2]]; } }
  tryPaint(); showPaint(t);
});
const tryPaint = () => painting === 'ground' ? MapView.tryColour(rgbToHex(rgb)) : MapView.tryFill({ ids: new Set(Array.isArray(painting) ? painting : users(get(painting)).map(p => p.id)), color: rgbToHex(rgb), op: opac });
// letting go of a slider saves the colour, as one step you can undo
function keepPaint() {
  const color = rgbToHex(rgb);
  if (painting === 'ground') { if (color !== get(background())?.color) save([{ id: background(), t: 'set', name: 'Background', color }]); }
  else if (typeof painting === 'string') { const g = get(painting); if (g && (g.color !== color || g.op !== opac)) changeGround(g, { color, op: opac, edge: !!g.edge }); }
  else if (painting) { const l = painting.map(get).filter(o => o && (colourOf(o) !== color || opacityOf(o) !== opac)); setting.set('fill', color); if (l.length) save(l.map(o => ({ ...o, color, op: opac, edge: hasEdge(o) }))); }
  MapView.tryColour(null); MapView.tryFill(null); showPaint();
}
paintBox.addEventListener('change', keepPaint);
paintBox.addEventListener('click', e => {
  const b = e.target.closest('[data-scale],[data-use],[data-ground]'); if (!b) return;
  if (b.dataset.ground) { if (Array.isArray(painting)) wearGround(b.dataset.ground, painting); else { rgb = hexToRgb(get(b.dataset.ground).color); return keepPaint(); } readColour(); return buildPaint(); }
  if (b.dataset.scale) { setting.set('scale', scale = b.dataset.scale); return buildPaint(); }
  rgb = hexToRgb(b.dataset.use); const h = rgbToHsl(rgb); hsl = h[1] ? h : [hsl[0], 0, h[2]]; keepPaint();
});
new ResizeObserver(([e]) => document.body.style.setProperty('--deck', Math.round(e.contentRect.height) + 'px')).observe($('.deck'));

// the − and + buttons: a tap is one small step, holding keeps going
let stepT;
$('#selbar').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-step]'); if (!b) return;
  const k = b.dataset.step === '1' ? 1.05 : 1 / 1.05, go1 = () => MapView.nudge({ k }); go1();
  clearTimeout(stepT); stepT = setTimeout(function again() { MapView.nudge({ k: Math.pow(k, .5) }); stepT = setTimeout(again, 40); }, 380);
});
$('#selbar').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b && e.detail === 0) MapView.nudge({ k: b.dataset.step === '1' ? 1.05 : 1 / 1.05 }); }); // keyboard
for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => clearTimeout(stepT), true);

async function duplicate() {
  if (TagMap.on) return;
  const made = [], picked = []; let land = false;
  for (const o of MapView.sels.map(get)) {
    if (!o) continue; const d = Math.min(o.w, o.h) * .15;
    if (o.t === 'photo') {
      const id = newId('P', S.objs), row = await dbGet('img', o.id); if (!row && !linkOf(o)) continue;
      if (row) await putImage(id, row.full, row.thumb); made.push({ ...o, id, x: o.x + d, y: o.y + d, z: topZ(), added: Date.now(), lock: false }); picked.push(id);
    } else { // a place, with the smaller places on it
      land = true; const ids = new Map(), all = [o, ...descendants(S.objs, o.id).filter(k => k.t === 'place')]; for (const k of all) ids.set(k.id, newId('L', S.objs));
      for (const k of all) made.push({ ...k, id: ids.get(k.id), parent: k === o ? o.parent : ids.get(k.parent), x: k.x + d, y: k.y + d, z: (k.z || 0) + 1, added: Date.now(), lock: false }); picked.push(ids.get(o.id));
    }
  }
  if (!made.length) return; await save(made); MapView.select(picked);
  toast(`${picked.length === 1 ? 'Copy' : picked.length + ' copies'} made${land ? ', without the pictures on it' : ''}`, { undo: true });
}
const patchSel = fn => { MapView.flush(); return save(MapView.sels.map(get).filter(Boolean).map(o => ({ ...o, ...fn(o) }))); };
// place from the tray: onto whatever is in the middle of the screen
async function placeHere(ids) {
  const [x, y] = MapView.center(), p = placeAt(S.objs, x, y);
  if (p) { await moveTo(ids, p.id); toast(`Placed on ${nameOf(p)}`, { undo: true }); }
  else {
    const s = 90 / MapView.view.s, spots = openSpots(S.objs, x, y, s, ids.length); // next to what is there, never on top of it
    await save(ids.map((id, i) => { const o = get(id), a = o.ar || 1, w = a >= 1 ? s : s * a; return { ...o, parent: null, x: spots[i][0], y: spots[i][1], w, h: w / a, r: 0, z: topZ() }; })); toast('Placed on the map', { undo: true });
    const box = $('#map').getBoundingClientRect(); if (ids.map(get).some(o => { const [a, b] = MapView.toScreen(o.x, o.y); return a < 50 || a > box.width - 70 || b < 120 || b > box.height - 190; })) MapView.show([...ids.map(get), { x, y, w: s, h: s, r: 0 }], .5); // bring them all into view
  }
  if (ids.length === 1) { const o = get(ids[0]); if (Math.max(o.w, o.h) * MapView.view.s < 40) MapView.show([o], .3); }
}
// the place an outline lies on, if that one is bigger
function under(s) { let up = placeAt(S.objs, s.x, s.y); while (up && areaOf(up) < areaOf(s)) up = get(up.parent); return up || null; }
async function createPlace(s, up, more) {
  const id = newId('L', S.objs), p = { id, t: 'place', color: setting.get('fill', '#ffd166'), parent: up ? up.id : null, ...s, z: Math.max(0, ...live('place').map(q => q.z || 0)) + 1, tags: [], props: {}, note: '', added: Date.now(), ...more };
  // pictures already lying on this ground now belong to it
  const after = new Map(S.objs).set(id, p), adopt = live('photo').filter(o => isPlaced(o) && !o.back && inOutline(p, o.x, o.y) && placeAt(after, o.x, o.y)?.id === id).map(o => ({ ...o, parent: id }));
  await save([p, ...adopt]); MapView.hold(id); return p;
}
// insert a ready-made shape; it keeps its full outline even when it hangs over an island's edge
async function insertShape(kind) {
  if (TagMap.on) return newTag(MapView.landShape(kind));
  const s = MapView.landShape(kind), p = await createPlace(s, under(s), { name: '', free: true });
  drawDeck(); toast(`${p.form} inserted`, { undo: true });
}

Object.assign(MapView.on, {
  tap: o => { const h = $('#hits'); h.hidden = true; $('#q').blur(); if (o) openPage(o.ref || homeOf(o.id)); else if (openId) go('map'); },
  select: () => { queueMicrotask(followPick); shapesOpen = false; if (MapView.mode === 'arrange' && MapView.sels.length) setting.set('knowsHold', true); drawDeck(); },
  live: () => { const v = MapView.measure(), a = $('#szv'), b = $('#angv'); if (v && a && b) { a.textContent = v.size + '%'; b.textContent = v.angle + '°'; } },
  // dragging something over the trash button
  overBin(e) {
    const b = $('#bin'), q = b.getBoundingClientRect(), over = !!e && e.clientX > q.left - 8 && e.clientX < q.right + 8 && e.clientY > q.top - 8 && e.clientY < q.bottom + 8;
    b.classList.toggle('over', over); return over;
  },
  toBin: () => DO.delsel(),
  toast: (m, undo = true) => toast(m, { undo }), deck: () => $('.deck').offsetHeight,
  ready: () => { if (!setting.get(TagMap.on ? 'view.tags' : 'view')) MapView.showAll(true); },
  async drawn(s) {
    if (!s) return toast('Draw a closed loop, like a small island');
    if (TagMap.on) return newTag(s);
    const up = under(s);
    const f = await ask('New place', `<label class="f">Name<input type="text" name="name" required placeholder="${up ? 'Hidden cove' : 'Winter island'}" autocomplete="off"></label>
      <p class="hint">${up ? 'It will be inside ' + esc(nameOf(up)) + '.' : 'It will stand alone.'}</p>`, 'Create');
    if (!f) return;
    const p = await createPlace(s, up, { name: f.get('name').trim() || 'New place' });
    openPaint([p.id]); drawDeck(); MapView.reveal(); toast(`${p.name} created. Choose its colour`);
  }
});
const q = $('#q'), hits = $('#hits');
function search() {
  const words = fold(q.value).split(/\s+/).filter(Boolean); if (!words.length) { hits.hidden = true; return; }
  const props = propsOf('photo'), score = o => fold(o.name).startsWith(words[0]) ? 0 : 1;
  const l = TagMap.on ? [...TagMap.sets().filter(o => words.every(w => fold(nameOf(o)).includes(w))), ...TagMap.lands().filter(o => words.every(w => o.tag.includes(w))), ...live('photo').filter(o => (o.tags || []).length && matches(S.objs, props, o, words))].slice(0, 8) : [...live('place').filter(o => matches(S.objs, propsOf('place'), { ...o, parent: null }, words)), ...live('photo').filter(o => matches(S.objs, props, o, words))].sort((a, b) => score(a) - score(b)).slice(0, 8);
  hits.innerHTML = l.length ? l.map(o => `<li><button type="button" class="hit" data-find="${o.id}">${o.t === 'photo' ? thumb(o) : swatch(o)}<span><b>${esc(nameOf(o))}</b><small>${o.set ? 'Set' : o.tag ? 'Tag' : o.t === 'place' ? 'Place' : TagMap.on ? esc(o.tags.join(', ')) : isPlaced(o) ? esc(chain(S.objs, o).map(nameOf).join(' › ') || 'Not on a place') : 'Inbox'}</small></span></button></li>`).join('') : '<li class="hint" style="padding:10px">Nothing found</li>';
  hits.hidden = false; hydrate(hits);
}
q.addEventListener('input', search); q.addEventListener('focus', search);
q.addEventListener('keydown', e => { if (e.key === 'Enter') $('.hit', hits)?.click(); if (e.key === 'Escape') { q.value = ''; hits.hidden = true; } });
const locate = o => { // on the tag map, show every island the picture is on
  const l = !TagMap.on ? [o] : o.t === 'photo' ? TagMap.of(o.id) : o.tag ? TagMap.islands(homeOf(o.id)) : [o]; if (l.length) MapView.show(l, o.t !== 'photo' ? .8 : l.length > 1 ? .6 : .42);
};

// ---- sync and data ------------------------------------------------------------
let installer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (view === 'data') drawData(); });
const syncLine = () => { const s = Sync.state; return { off: 'Only on this device', ok: 'Synced ' + new Date(s.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), busy: s.left ? `${s.text}, ${s.left} left` : 'Syncing…', offline: 'Offline. Changes are kept and sent later', wait: s.text, error: s.text }[s.mode]; };
Sync.onstate = s => {
  const el = $('#sync'); el.innerHTML = ic(s.mode === 'off' || s.mode === 'offline' ? 'cloud-off' : 'cloud', 17) + `<span>${esc(s.mode === 'error' ? 'Sync needs you' : syncLine())}</span>`; el.classList.toggle('bad', s.mode === 'error');
  $('#dot').hidden = s.mode !== 'error';
  const st = $('#syncstate'); if (st) { st.innerHTML = esc(syncLine()) + (s.left ? `<div class="bar"><i style="width:${Math.round(100 - 100 * s.left / s.total)}%"></i></div>` : ''); st.classList.toggle('bad', s.mode === 'error'); }
};
async function drawData() {
  const el = $('#v-data'); if (el.contains(document.activeElement) && document.activeElement.matches('input')) return;
  const c = Sync.conf(), max = setting.get('max', 2048), pics = live('photo'), bytes = pics.reduce((a, o) => a + (o.bytes || 0), 0), app = matchMedia('(display-mode: standalone)').matches, file = location.protocol === 'file:';
  el.innerHTML = `<div class="cards">
  <div class="box"><h2>Sync between your devices</h2>
    ${c ? `<div class="state" id="syncstate"></div><p>Connected to <a href="https://github.com/${esc(c.repo)}" target="_blank" rel="noopener">${esc(c.repo)}</a>. Changes are sent a few seconds after you make them. The other device looks every 10 seconds while it is open, and each time you come back to it.</p>
      <div class="acts"><button type="button" class="btn pri" data-do="syncnow">${ic('refresh-cw')}Sync now</button><button type="button" class="btn" data-do="reconnect">Change the key</button><button type="button" class="btn warn" data-do="disconnect">Disconnect</button></div>`
      : `<p>Your pictures and everything about them go into a private GitHub repository that only you can open.</p>
      <ol><li><a href="https://github.com/new?name=picture-atlas-data&visibility=private" target="_blank" rel="noopener">Create a repository</a> and choose <b>Private</b>.</li>
      <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Create a key</a> (GitHub calls it a fine-grained token). Pick “Only select repositories”, choose that one, and under Permissions give <b>Contents: Read and write</b>.</li>
      <li>Paste both here, on each device.</li></ol>${connectForm()}`}
  </div>
  <div class="box"><h2>Backup</h2><p>One zip file with every picture and all their properties. The pictures inside are normal files, sorted in folders by place.</p>
    <div class="acts"><button type="button" class="btn pri" data-do="backup">${ic('download')}Save a backup</button><button type="button" class="btn" data-do="restore">${ic('upload')}Restore a backup</button></div>
    <p>Restoring adds what is missing and keeps the newest version of everything.</p></div>
  <div class="box"><h2>Install as an app</h2>${app ? '<p>You are using the installed app.</p>' : file ? '<p>You opened the file directly, which is fine for trying it. To install it and to sync, put it online first.</p>' : installer ? `<p>It gets its own icon and window, and works without internet.</p><div class="acts"><button type="button" class="btn pri" data-do="install">${ic('smartphone')}Install</button></div>` : '<p>In Chrome or Edge, open the browser menu and choose “Install app” or “Add to home screen”. It then has its own icon and works without internet.</p>'}
    <p>Once installed on Android, this app appears in the Share menu, so you can send pictures here from your gallery.</p><p><a href="guide.html">Read the guide</a>. Version ${APP_VERSION}.</p></div>
  <div class="box"><h2>Pictures</h2><div class="state">${plural(pics.length, 'picture')}, ${size(bytes)}. ${plural(live('place').length, 'place')}.</div>
    <label class="f">Size kept for new pictures<select id="max">${[[1400, 'Small, 1400 px'], [2048, 'Good, 2048 px'], [3000, 'Large, 3000 px'], [0, 'Original file']].map(([v, n]) => `<option value="${v}" ${v === max ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p>GitHub recommends keeping a repository under 1 GB. At “Good”, that is very roughly 2,000 to 3,000 pictures.</p></div>
  </div>`;
  Sync.onstate(Sync.state);
}
const connectForm = () => `<form id="connect" style="display:grid;gap:10px"><label class="f">Repository<input name="repo" required placeholder="yourname/picture-atlas-data" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(Sync.conf()?.repo || '')}"></label><label class="f">Key<input name="token" type="password" required placeholder="github_pat_…" autocomplete="off"></label><p class="hint">The key stays on this device.</p><p class="state bad" id="cerr" hidden></p><button class="btn pri">Connect</button></form>`;
$('#v-data').addEventListener('change', e => { if (e.target.id === 'max') setting.set('max', +e.target.value); });
$('#v-data').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target), b = $('button', e.target), err = $('#cerr'); b.disabled = true; b.textContent = 'Connecting…'; err.hidden = true;
  try { await Sync.connect(f.get('repo'), f.get('token')); document.activeElement.blur(); drawData(); toast('Connected'); } catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = 'Connect'; }
});

async function backup() {
  const pics = [...S.objs.values()].filter(o => o.t === 'photo' && (!o.del || o.bin) && S.have.has(o.id)), parts = [];
  await new Promise(async (ok, no) => {
    const z = new fflate.Zip((err, data, last) => { if (err) return no(err); parts.push(data); if (last) ok(); });
    const add = (name, bytes) => { const f = new fflate.ZipPassThrough(name); z.add(f); f.push(bytes, true); };
    try {
      add('atlas.json', new TextEncoder().encode(JSON.stringify({ app: 'picture-atlas', version: 1, objects: [...S.objs.values()] }, null, 1)));
      for (const [i, o] of pics.entries()) {
        if (i % 20 === 0) toast(`Packing ${i} of ${pics.length}`);
        const dir = o.del ? 'trash' : chain(S.objs, o).map(p => slug(nameOf(p))).join('/') || (isPlaced(o) ? 'not-on-a-place' : 'inbox'), row = await dbGet('img', o.id);
        add(`pictures/${dir}/${slug(nameOf(o))}_${o.id}.${o.ext || 'jpg'}`, new Uint8Array(await row.full.arrayBuffer()));
      }
      z.end();
    } catch (e) { no(e); }
  });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
  a.download = `picture-atlas-${new Date().toLocaleDateString('en-CA')}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('Backup saved in your downloads');
}
async function restore(file) {
  try {
    const all = fflate.unzipSync(new Uint8Array(await file.arrayBuffer())), data = JSON.parse(new TextDecoder().decode(all['atlas.json']));
    if (data.app !== 'picture-atlas') throw 0;
    const fresh = newer(S.objs, data.objects); let n = 0;
    await save(fresh, { remote: true }); // keep their original dates, so the newest version keeps winning
    for (const [path, bytes] of Object.entries(all)) {
      const m = /_(P-\w{5})\.(\w+)$/.exec(path); if (!m || S.have.has(m[1]) || !(o => o && (!o.del || o.bin))(S.objs.get(m[1]))) continue;
      const full = new Blob([bytes], { type: MIME[m[2]] || 'image/jpeg' }); await putImage(m[1], full, (await shrink(full, 360, .8)).blob); n++;
      if (n % 10 === 0) toast(`Restoring ${n} pictures`);
    }
    announce({ remote: false, ids: [] }); toast(`Restored: ${plural(n, 'picture')} and ${plural(fresh.length, 'change')}`);
  } catch (e) { console.warn(e); toast('That file is not a Picture atlas backup'); }
}

// ---- one place for all the buttons -------------------------------------------------
const DO = {
  trash: () => MapView.mode === 'arrange' && MapView.sels.length ? DO.delsel() : (limit = 180, go('library', null, 'trash')), emptybin: () => deleteForever(null),
  add: addPictures,
  undo: async () => { MapView.flush(); $('#toast').hidden = true; if (await undoLast()) toast('Undone'); if (painting) { readColour(); showPaint(); } },
  reload: () => location.reload(), fit: () => MapView.showAll(), zin: () => MapView.zoom(1.7), zout: () => MapView.zoom(1 / 1.7),
  close: () => { pin(false); go(view, null, folder); }, panel: togglePanel, overview: showList,
  register: () => { const o = get(openId); return registerGround(o, [o.id]); }, regupdate: () => { const o = get(openId); return changeGround(get(o.gid), lookOf(o)); },
  regpaint: () => { const l = Array.isArray(painting) ? painting : [], p = get(l[0]); return registerGround({ color: rgbToHex(rgb), op: opac, edge: p ? hasEdge(p) : false }, l); }, delete: deleteOpen, light: lightbox,
  locate: () => { const o = get(openId), small = innerWidth <= 820; go('map', small ? null : o.id); requestAnimationFrame(() => requestAnimationFrame(() => locate(o))); },
  arrangeit: () => { const o = get(openId); go('map', wide() ? o.id : null); setTimeout(() => { const v = TagMap.on && o.t === 'photo' ? TagMap.of(o.id)[0] : o; if (!v) return; MapView.setMode('arrange'); MapView.select(v.id); drawDeck(); MapView.show([v], o.t === 'photo' ? .4 : .7); }, 60); },
  newset: () => { const o = openId && get(openId); return newSet(o?.tag ? [o.name] : []); }, setedit: () => editSet(openId), settags: () => editSet(MapView.sels[0]), groupsel: () => newSet(parseTags(MapView.sels.map(id => get(id).name).join(','))),
  picktags: async () => { const o = get(openId), f = await ask('Tags', tagPick('tags', o.tags || [], 'Tags of ' + esc(nameOf(o)))); if (f) await patch(o.id, { tags: pickedTags(f, 'tags') }); },
  tagsel: () => { MapView.flush(); return tagSel(); },
  tidytags: async () => { await save([...TagMap.lands(), ...TagMap.sets()].map(o => S.objs.get(o.id)).filter(o => o && !o.del).map(o => ({ ...o, x: null, y: null, r: 0, auto: true }))); await TagMap.settle(); MapView.showAll(); toast('Islands arranged', { undo: true }); },
  straight: () => { const o = get(openId), a = o.ar || 1, k = Math.sqrt(o.w * o.h / a); patch(o.id, { r: 0, w: k * a, h: k }); },
  newprop: () => newProp(get(openId).t),
  pick: () => { picking = !picking; picked.clear(); drawLibrary(); }, more: () => { limit += 300; drawLibrary(); },
  tray: () => { trayOpen = !trayOpen; drawDeck(); }, placeall: () => placeHere(live('photo').filter(o => !isPlaced(o)).map(o => o.id)),
  shapes: () => { shapesOpen = !shapesOpen; drawDeck(); },
  paint: () => { if (painting === 'ground') painting = false; else openPaint('ground'); drawDeck(); }, paintclose: () => { painting = false; drawDeck(); },
  paintreset: async () => { if (get(background())) await removeObjects([background()]); MapView.tryColour(null); readColour(); showPaint(); },
  colour: () => { openPaint(MapView.sels); drawDeck(); MapView.reveal(); },
  colourit: () => { const o = get(openId); go('map', wide() ? o.id : null); setTimeout(() => { MapView.hold(o.id); openPaint([o.id]); drawDeck(); MapView.show([o], .8); }, 60); },
  nameit: async () => {
    const o = get(MapView.sels[0]); if (o.name) return MapView.holdName(o.id);
    const f = await ask('Name this place', '<label class="f">Name<input type="text" name="name" required maxlength="80" autocomplete="off"></label>'), name = f?.get('name').trim(); if (name) await patch(o.id, { name, nn: false });
  }, namereset: () => { const p = get(MapView.sels[0].slice(2)); MapView.hold(p.id); return save([{ ...p, nx: null, ny: null, nk: 1, nr: 0 }]); },
  shapeit: () => editShape(openId), shapesel: () => editShape(MapView.sels[0]),
  done: () => { shapesOpen = false; MapView.setMode('explore'); },
  several: () => MapView.setSeveral(!MapView.several), turnlock: () => MapView.setTurnLock(!MapView.turnLock),
  typesize: async () => { const v = MapView.measure(), f = await ask('Size', `<label class="f">In percent of the size it had when you picked it up<input type="number" name="v" min="1" max="10000" step="any" required value="${v.size}"></label>`, 'Resize'), n = +f?.get('v'); if (n > 0) MapView.setSize(n); },
  typeangle: async () => { const v = MapView.measure(), f = await ask('Angle', `<label class="f">In degrees, clockwise<input type="number" name="v" step="any" required value="${v.angle}"></label>`, 'Turn'); if (f && f.get('v') !== '') MapView.setAngle(+f.get('v')); },
  fliph: () => MapView.flip(true), flipv: () => MapView.flip(false), dup: () => { MapView.flush(); duplicate(); },
  lock: () => { const on = !MapView.locked; return patchSel(() => ({ lock: on })); },
  front: () => { let z = Math.max(...[...liveOn('photo'), ...liveOn('place')].map(q => q.z || 0)); return patchSel(() => ({ z: ++z })); },
  behind: () => { let z = Math.min(...[...liveOn('photo'), ...liveOn('place')].map(q => q.z || 0)); return patchSel(() => ({ z: --z })); },
  delsel: async () => {
    const ids = MapView.sels; if (!ids.length) return;
    if (ids[0].startsWith('N:')) { const p = get(ids[0].slice(2)); MapView.setMode('explore'); await save([{ ...p, nn: true }]); return toast(`The name of ${nameOf(p)} is hidden`, { undo: true }); }
    await deleteThings(ids);
  },
  syncnow: () => Sync.run(), disconnect: async () => { if (await ask('Disconnect this device?', '<p>Everything stays here and on GitHub. This device just stops following the other one.</p>', 'Disconnect', { danger: true })) { await Sync.disconnect(); drawData(); } },
  reconnect: () => { const b = $('#v-data .box'); b.innerHTML = '<h2>Change the key</h2>' + connectForm(); },
  backup: () => backup().catch(e => { console.error(e); toast('The backup could not be made'); }), restore: () => { const f = $('#zipfile'); f.value = ''; f.click(); },
  install: async () => { installer.prompt(); await installer.userChoice; installer = null; drawData(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) { if (!e.target.closest('.find')) hits.hidden = true; return; }
  const d = b.dataset;
  if (d.do) return DO[d.do]();
  if (d.mode) { trayOpen = false; shapesOpen = false; if (openId && innerWidth <= 820) go('map'); MapView.setMode(MapView.mode === d.mode && d.mode !== 'explore' ? 'explore' : d.mode); return drawDeck(); }
  if (d.restore) return void restoreBin(d.restore).then(() => toast('Restored', { undo: true }));
  if (d.forever) return void deleteForever(d.forever);
  if (d.setedit) return void editSet(d.setedit);
  if (d.inset) { const k = S.objs.get(d.inset), key = get(openId).tag; return void save(setChange([[k.id, k.has.includes(key) ? k.has.filter(t => t !== key) : [...k.has, key]]])); }
  if (d.outof) { const i = d.outof.indexOf('|'), id = d.outof.slice(0, i), key = d.outof.slice(i + 1); return void save(setChange([[id, S.objs.get(id).has.filter(t => t !== key)]])); }
  if (d.which) { const o = openId && get(openId); location.hash = (d.which === 'tags' ? '#tags' : '#map') + (o && o.t === 'photo' && wide() ? '/' + o.id : ''); return; }
  if (d.gotag) { const id = d.gotag, pic = wide() && openId ? '/' + openId : ''; location.hash = '#tags' + pic; return void setTimeout(() => MapView.show([get(id)], .8), 80); }
  if (d.spot) { MapView.hold(d.spot); return MapView.show([get(d.spot)], .3); }
  if (d.tagfolder != null) { onTags = [d.tagfolder]; limit = 180; return go('library', null, 'all'); }
  if (isTagSet(d.folder)) onTags = [];
  if (d.tool) return MapView.setTool(d.tool);
  if (d.land) return MapView.mode === 'shape' ? MapView.becomeShape(d.land) : insertShape(d.land);
  if (d.see) { const o = get(d.see); pin(wide()); MapView.setMode('explore'); go('map', o.id); return void requestAnimationFrame(() => locate(o)); }
  if (d.groundEdit) return editGround(d.groundEdit);
  if (d.ground && b.closest('#panel')) return wearGround(d.ground, [openId]);
  if (d.find) { hits.hidden = true; q.value = ''; const o = get(d.find); if (TagMap.on || isPlaced(o)) { if (innerWidth > 820) openPage(o.id); requestAnimationFrame(() => requestAnimationFrame(() => locate(o))); } else openPage(o.id); return; }
  if (d.go) { if (b.closest('#selbar')) MapView.setMode('explore'); return openPage(d.go); }
  if (d.folder) { limit = 180; return go('library', null, d.folder); }
  if (d.drop) return placeHere([d.drop]);
  if (d.copy) { navigator.clipboard?.writeText(d.copy).then(() => toast(`${d.copy} copied`), () => { }); return; }
  const o = openId && get(openId);
  if (d.shape) return b.closest('#selbar') ? patchSel(() => ({ shape: d.shape })) : patch(openId, { shape: d.shape });
  if (!o) return;
  if (d.untag) return patch(o.id, { tags: o.tags.filter((_, i) => i !== +d.untag) });
  if (d.star) return setProp([o.id], d.star, (o.props || {})[d.star] === +d.n ? '' : +d.n);
  if (d.editprop) return editProp(d.editprop);
});
addEventListener('keydown', e => { if (e.key === 'Tab') document.body.classList.add('keys'); }, true); // show where the keyboard is only to those who use it
addEventListener('pointerdown', () => document.body.classList.remove('keys'), true);
$('#files').onchange = e => addFiles(e.target.files);
$('#zipfile').onchange = e => e.target.files[0] && restore(e.target.files[0]);
addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])], t = e.clipboardData?.getData('text/plain') || '';
  if (!f.length && /^\s*(https?:\/\/|data:image\/)\S+\s*$/i.test(t) && !e.target.closest?.('dialog,input,textarea') && !$('dialog[open]')) { e.preventDefault(); return void addUrls(t.trim()); }
  if (f.length && !e.target.closest?.('dialog')) { e.preventDefault(); addFiles(f.map((x, i) => x.name === 'image.png' ? new File([x], 'Pasted picture.png', { type: x.type }) : x)); } });
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('main').classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('main').classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); $('main').classList.remove('drop'); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
addEventListener('keydown', e => {
  if (e.target.matches?.('input,textarea,select') || $('dialog[open]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); DO.undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && MapView.sels.length) { e.preventDefault(); DO.dup(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && MapView.sels.length) DO.delsel();
  else if (e.key.toLowerCase() === 'i' && !e.ctrlKey && !e.metaKey && view === 'map') togglePanel();
  else if (e.key === 'Escape') { if (MapView.mode !== 'explore') { MapView.setMode('explore'); drawDeck(); } else if (openId) DO.close(); }
});

// ---- first visit ----------------------------------------------------------------------
async function welcome() {
  const f = await ask('Welcome to your atlas', `<p class="hint" style="margin-bottom:4px">Every picture here is an object with its own ID, its own page and its own place on the map.</p>
    <div class="start"><button value="island">${swatch({ color: '#d5e39a' })}<span><b>Start with Summer Island</b><small>The map from our first demo: beach, palm grove, lagoon and the rest. You can change all of it.</small></span></button>
    <button value="empty"><span class="sw" style="--k:var(--soft);--k2:var(--soft)"></span><span><b>Start with an empty map</b><small>Draw your own islands.</small></span></button>
    <button value="sync"><span class="sw" style="display:grid;place-items:center;--k:var(--soft);--k2:var(--soft)">${ic('cloud')}</span><span><b>I already have an atlas</b><small>Connect this device and bring everything here.</small></span></button></div>`, '', { bare: true });
  setting.set('started', true);
  if (!f || f.choice === 'island') { await save(STARTER.filter(o => !S.objs.has(o.id)), { remote: true }); MapView.showAll(true); }
  else if (f.choice === 'sync') go('data');
}
async function fromShare() { // pictures that arrived through Android's Share menu
  const m = /[?&]shared=(\d+)/.exec(location.search); if (!m) return;
  const link = new URLSearchParams(location.search).get('link'); history.replaceState(null, '', location.pathname + '#map');
  const files = await dbAll('shared'); if (!files.length) return findUrls(link || '').length ? addUrls(findUrls(link).join('\n'), '') : toast('No picture arrived. Save it first, then share it from your gallery.');
  await dbDo('shared', 'readwrite', s => s.clear()); await addFiles(files, '');
}

(async () => {
  const dark = matchMedia('(prefers-color-scheme: dark)'), shade = () => { document.documentElement.dataset.dark = dark.matches ? '1' : '0'; MapView.redraw(); }; shade(); dark.onchange = shade;
  try { await loadAll(); } catch (e) { console.error(e); toast('This browser window does not allow storage. Private windows often block it.'); }
  let q2 = false; onChange(() => { if (q2) return; q2 = true; queueMicrotask(() => { q2 = false; if (openId && !get(openId)) { go(view, null, folder); return; } draw(); }); });
  if (location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('A new version is ready', { reload: true }); });
    navigator.serviceWorker.register('sw.js').then(r => addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => { }); })).catch(e => console.warn(e));
  }
  announce({ remote: true, ids: [] }); route(); Sync.start(); document.fonts?.load('italic 600 20px Fraunces').then(() => MapView.redraw());
  if (location.search.includes('shared=')) { if (!live('place').length && !setting.get('started')) { setting.set('started', true); await save(STARTER, { remote: true }); } await fromShare(); }
  else if (!setting.get('started') && !S.objs.size) await welcome();
})();
