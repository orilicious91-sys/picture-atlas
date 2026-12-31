// ---------------------------------------------------------------
// app.js : everything you see around the canvas. The library, the page
// of each object, the windows that ask questions, adding pictures.
// The Database tab and the properties are in db.js.
// ---------------------------------------------------------------
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const swatch = p => { const k = hueOf(p); return `<span class="sw${isLight(k) ? '' : ' lt'}" style="--k:${k}${Math.round(opacityOf(p) * 255).toString(16).padStart(2, '0')};--k2:${k}">${p.icon ? mark(p.icon, 20) : ''}</span>`; };
// the icon in front of a name: an emoji, or 'i:sun' for a drawn icon (see symbols.js)
const mark = (v, size = 18) => !v ? '' : v.startsWith('i:') ? `<svg class="ic mk" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SYMBOLS[v.slice(2)] || ''}</svg>` : `<span class="em mk" style="font-size:${Math.round(size * .92)}px" aria-hidden="true">${esc(v)}</span>`;
const named = (o, size) => (o.icon ? mark(o.icon, size) + ' ' : '') + esc(nameOf(o)); // icon and name
const PLAY = `<span class="play">${ic('play', 18)}</span>`;
const clock = s => s > 0 ? `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${s >= 3600 ? String(Math.floor(s / 60) % 60).padStart(2, '0') : Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '';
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

// ---- categories and tags in lists -------------------------------------------
const hueOf = o => isHex(o.color) ? o.color : o.id === NONE ? '#93a4b1' : World.first(o.id);
const coverOf = c => c.cover === 'none' ? null : ['photo', 'asset'].includes(S.objs.get(c.cover)?.t) && !S.objs.get(c.cover).del ? S.objs.get(c.cover) : World.picsIn(c.id).at(-1) || null;
const face = o => o.t === 'photo' || o.t === 'asset' ? thumb(o) : o.t === 'cat' && !o.del && coverOf(o) ? thumb(coverOf(o)) : o.t === 'entry' ? `<span class="ini" style="--k:${World.first(o.id)}">${esc([...nameOf(o)][0] || '?')}</span>` : swatch(o);
const faceName = o => o.t === 'cat' && o.icon && coverOf(o) ? named(o) : esc(nameOf(o)); // next to face(): the icon is not said twice
const realCat = id => isCat(id) && !SYSTEM.has(id) && !!plainOf(id);
function catTree(id = null, d = 0, out = []) { for (const c of World.kidsOf(id)) { out.push([c, d]); catTree(c.id, d + 1, out); } return out; }
const pathName = id => World.path(id).map(c => c.name).join(' › ') || World.nameOf(id);
// Categories can be folded in every list where you choose one. Which ones are folded is remembered on this device.
const shut = new Set(setting.get('shut', []));
// t: in front of the ID stands for its group of tags in the window where you choose tags, which folds on its own
const setShut = (id, on) => { on ? shut.add(id) : shut.delete(id); setting.set('shut', [...shut]); };
function foldRows(l, closed = shut) { // l: things with an id and a depth d, in the order of the tree. Leaves out what is folded away
  const out = []; let under = null; l.forEach((i, n) => { if (under && i.d > under.d) { under.inside.push(i.id); return; } under = null; const kids = (l[n + 1]?.d || 0) > (i.d || 0), v = { ...i, kids, shut: kids && closed.has(i.id), inside: [] }; out.push(v); if (v.shut) under = v; }); return out;
}
const foldBtn = (i, name) => i.kids ? `<button type="button" class="fold" data-fold="${i.id}" aria-expanded="${!i.shut}" aria-label="${i.shut ? 'Open' : 'Close'} ${esc(name)}">${ic('chevron-right', 18)}</button>` : '<span class="fold"></span>';
const allShut = l => { const k = foldRows(l, new Set()).filter(i => i.kids); return k.length > 0 && k.every(i => shut.has(i.id)); };
const foldAllBtn = l => l.some(i => i.d) ? (a => `<button type="button" class="foldall" data-foldall="${a ? 'open' : 'shut'}">${ic(a ? 'chevrons-up-down' : 'chevrons-down-up', 17)}${a ? 'Open all' : 'Close all'}</button>`)(allShut(l)) : '';
const foldAll = how => { for (const id of [...shut]) if (!id.startsWith('t:')) shut.delete(id); if (how === 'shut') for (const [c] of catTree()) shut.add(c.id); setting.set('shut', [...shut]); };
const above = (l, n) => { const out = []; let d = l[n].d || 0; for (let k = n - 1; k >= 0 && d; k--) if ((l[k].d || 0) < d) { d = l[k].d || 0; out.unshift(l[k]); } return out; };
const openFor = (l, on) => { const c = new Set(shut); l.forEach((i, n) => { if (on.includes(i.id)) above(l, n).forEach(p => c.delete(p.id)); }); return c; }; // what is chosen is in sight when a window opens
// the rows of a list you tap in; with depths it is a tree that folds, while searching it is flat and says where each one is
function listRows(items, on, q, closed, max = 200) {
  const tree = items.some(i => i.d), l = q ? items.map((i, n) => ({ ...i, n })).filter(i => !i.off && fold(i.name).includes(q)) : tree ? foldRows(items, closed) : items;
  return l.slice(0, max).map(i => { const yes = on.includes(i.id), up = q && tree && !i.html ? above(items, i.n).map(p => p.name).join(' › ') : '', hid = (i.inside || []).filter(x => on.includes(x)).length, note = i.off ? i.off : up || (hid ? `${hid} chosen inside` : '');
    const b = `<button type="button" class="opl" ${tree ? '' : `style="--d:${i.d || 0}"`} ${i.off ? `data-fold="${esc(i.id)}"` : `data-item="${esc(i.id)}" aria-pressed="${yes}"`}>${i.icon || ''}<span>${i.html || esc(i.name)}${note ? ` <small>${esc(note)}</small>` : ''}</span>${yes ? ic('check', 18) : ''}</button>`;
    return tree && !q ? `<div class="oprow" style="--d:${i.d || 0}">${foldBtn(i, i.name)}${b}</div>` : b; }).join('') + (l.length > max ? '<p class="hint">Type to find the others.</p>' : '');
}
// one category, chosen inside a window that asks for other things too: a button that opens a list with a search box
const catRowOf = c => `${mini({ ...c, color: hueOf(c) })}<span>${esc(c.name)}${c.parent ? ` <small>${esc(World.path(c.parent).map(p => p.name).join(' › '))}</small>` : ''}</span>`;
const catField = (label, now, none = 'No category') => { const c = now && World.cats().find(c => c.id === now); return `<div class="catf" data-none="${esc(none)}"><b>${label}</b><input type="hidden" name="cat" value="${c ? c.id : ''}"><button type="button" class="catb" aria-expanded="false" aria-label="${label}">${c ? catRowOf(c) : `<span>${none}</span>`}${ic('chevron-right', 18)}</button><div class="catp" hidden><div class="findrow"><input type="search" class="cfq" placeholder="Find a category" aria-label="Find a category" autocomplete="off" enterkeyhint="done"></div><div class="tpl list"></div></div></div>`; };
function drawCatField(box, closed) {
  if (closed) box.closed = closed; const now = $('[name=cat]', box).value, q = fold($('.cfq', box).value.trim()), items = catItems(), l = $('.tpl', box), y = l.scrollTop, rows = listRows(items, now ? [now] : [], q, box.closed || shut), old = $('.foldall', box); old?.remove();
  if (!q) $('.findrow', box).insertAdjacentHTML('beforeend', foldAllBtn(items));
  l.innerHTML = (q ? '' : `<button type="button" class="opl" data-item="" aria-pressed="${!now}"><span>${box.dataset.none}</span>${now ? '' : ic('check', 18)}</button>`) + (rows || '<p class="hint">No category matches.</p>'); l.scrollTop = y;
}
function openCatField(box, on) {
  const b = $('.catb', box); $('.catp', box).hidden = !on; b.setAttribute('aria-expanded', on); if (!on) return; $('.cfq', box).value = ''; drawCatField(box, openFor(catItems(), [$('[name=cat]', box).value])); if (matchMedia('(pointer: fine)').matches) $('.cfq', box).focus(); $('.tpl [aria-pressed=true]', box)?.scrollIntoView({ block: 'nearest' });
}
function setCatField(box, id) { $('[name=cat]', box).value = id; const c = World.cats().find(c => c.id === id); $('.catb', box).innerHTML = (c ? catRowOf(c) : `<span>${box.dataset.none}</span>`) + ic('chevron-right', 18); openCatField(box, false); $('.catb', box).focus(); }
document.addEventListener('input', e => { if (e.target.matches('.cfq')) drawCatField(e.target.closest('.catf')); });
document.addEventListener('keydown', e => { // Enter takes the first one found
  if (e.key !== 'Enter' || !e.target.matches?.('.cfq')) return; e.preventDefault(); e.stopPropagation(); const box = e.target.closest('.catf'), hit = e.target.value.trim() && $('.tpl [data-item]', box); if (hit) setCatField(box, hit.dataset.item);
}, true);
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b?.isConnected) return; const box = b.closest('.catf'), d = b.dataset; // not connected: its own window already dealt with it
  if (box) { if (b.matches('.catb')) return openCatField(box, $('.catp', box).hidden); if (d.foldall) { foldAll(d.foldall); return drawCatField(box, new Set(shut)); } if (d.fold) { const on = !box.closed.has(d.fold); setShut(d.fold, on); on ? box.closed.add(d.fold) : box.closed.delete(d.fold); drawCatField(box); return $(`[data-fold="${d.fold}"]`, box)?.focus(); } if ('item' in d) setCatField(box, d.item); return; }
  if (b.closest('dialog') || !(d.fold || d.foldall)) return; // the lists on the pages: library, tags and the overview
  if (d.foldall) foldAll(d.foldall); else setShut(d.fold, !shut.has(d.fold));
  const at = b.closest('#v-library,#v-taglist,#panel'); if (at?.id === 'v-library') drawLibrary(); else if (at?.id === 'v-taglist') drawTagList(); else if (at) drawOverview(at); $(d.fold ? `[data-fold="${d.fold}"]` : '[data-foldall]', at)?.focus();
});
const catItems = (skip = new Set()) => catTree().filter(([c]) => !skip.has(c.id)).map(([c, d]) => ({ id: c.id, name: c.name, d, icon: mini({ ...c, color: hueOf(c) }) }));
// a window with a few big buttons; gives back the one you chose
async function choose(title, options, hint = '') { const f = await ask(title, `${hint ? `<p class="hint">${hint}</p>` : ''}<div class="start">${options.filter(Boolean).map(([v, i, b, s]) => `<button value="${v}">${ic(i)}<span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span></button>`).join('')}</div><div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true }); return f?.choice || null; }

// ---- choosing tags by tapping them ---------------------------------------
// Used wherever tags are asked for. What is chosen sits in a hidden field; the
// search box finds a tag, or makes a new one. A tag is written in a picture as
// its "word". Two tags may have the same name; then the second word carries a
// hidden mark, so they never mix.
const apart = name => name + MARK + newId('M', new Map()).slice(2);
function wordFor(name) { // the tag you mean when you type this name
  const l = World.tags().filter(t => fold(t.name) === fold(name)), near = l.find(t => t.cat && World.sub(World.id).has(t.cat)) || l[0];
  return near ? near.word : World.tag(tagKey(name)) ? apart(name) : name;
}
function pickList(chosen, typed) {
  const q = fold(typed.trim()), on = new Set(chosen.map(tagKey)), all = World.tags().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const chip = (w, n) => `<button type="button" class="tagb" data-pickt="${esc(w)}" aria-pressed="${on.has(tagKey(w))}">${mark(World.tag(tagKey(w))?.icon)}${esc(n)}</button>`, group = (title, list, whole) => { const no = whole && !q && shut.has('t:' + whole), n = no ? list.filter(([w]) => on.has(tagKey(w))).length : 0; return list.length ? `<div class="pg"><h4>${whole && !q ? foldBtn({ id: 't:' + whole, kids: true, shut: no }, title) : ''}${title}${no ? `<small>${n ? n + ' chosen' : list.length}</small>` : ''}${whole && !no && !q ? `<button type="button" data-pickset>${list.every(([w]) => on.has(tagKey(w))) ? 'None' : 'All'}</button>` : ''}</h4>${no ? '' : `<div class="chips">${list.map(([w, n]) => chip(w, n)).join('')}</div>`}</div>` : ''; };
  const fits = t => fold(t.name).includes(q), pair = t => [t.word, t.name], fresh = chosen.filter(w => !World.tag(tagKey(w))).map(w => [w, tagName(w)]), words = parseTags(typed).filter(n => !all.some(t => fold(t.name) === fold(n)) && !fresh.some(([, m]) => fold(m) === fold(n)));
  let h = words.length ? `<button type="button" class="newt" data-newt="${esc(words.join(','))}">${ic('plus', 17)}<span>Create ${esc(words.join(', '))}</span></button>` : ''; h += group('New', fresh);
  const tree = catTree(); for (const [c] of tree) { const l = all.filter(t => t.cat === c.id); h += group(esc(pathName(c.id)), (fold(c.name).includes(q) ? l : l.filter(fits)).map(pair), c.id); }
  h += group(tree.length ? 'No category' : '', all.filter(t => !t.cat && fits(t)).map(pair));
  return h || `<p class="hint">${all.length ? 'No tag matches.' : 'No tags yet. Type a name to create your first one.'}</p>`;
}
const chosenLine = c => c.length ? `${c.length} chosen` : '';
const tagPick = (name, chosen = [], label = 'Tags') => `<div class="tagpick" role="group" aria-label="${label}"><div class="pt"><b>${label}</b><small>${chosenLine(chosen)}</small></div><input type="hidden" name="${name}" value="${esc(chosen.join(','))}"><input type="search" class="tpq" name="${name}+" placeholder="Find a tag or create one" aria-label="Find a tag or create one" autocomplete="off" enterkeyhint="done"><div class="tpl">${pickList(chosen, '')}</div></div>`;
const pickedTags = (f, name) => f ? parseTags([f.get(name), ...parseTags(f.get(name + '+')).map(wordFor)].join(',')) : [];
function repick(box, chosen, keep) {
  const q = $('.tpq', box), l = $('.tpl', box), top = l.scrollTop; if (chosen) $('[type=hidden]', box).value = chosen.join(','); if (!keep) q.value = '';
  const now = parseTags($('[type=hidden]', box).value); l.innerHTML = pickList(now, q.value); l.scrollTop = top; $('.pt small', box).textContent = chosenLine(now);
}
document.addEventListener('input', e => { if (e.target.matches('.tpq')) repick(e.target.closest('.tagpick'), null, true); });
document.addEventListener('keydown', e => { // Enter in the search box takes what is typed
  if (e.key !== 'Enter' || !e.target.matches?.('.tpq') || !e.target.value.trim()) return;
  e.preventDefault(); e.stopPropagation(); const box = e.target.closest('.tagpick'); repick(box, parseTags([$('[type=hidden]', box).value, ...parseTags(e.target.value).map(wordFor)].join(',')));
}, true);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pickt],[data-pickset],[data-newt],.tagpick [data-fold]'); if (!b) return;
  const box = b.closest('.tagpick'), now = parseTags($('[type=hidden]', box).value), d = b.dataset;
  if (d.fold) { setShut(d.fold, !shut.has(d.fold)); repick(box, null, true); return $(`[data-fold="${d.fold}"]`, box)?.focus(); }
  if (d.pickt) { const k = tagKey(d.pickt), has = now.some(t => tagKey(t) === k); return repick(box, has ? now.filter(t => tagKey(t) !== k) : [...now, d.pickt]); }
  if (d.newt) return repick(box, parseTags([...now, ...parseTags(d.newt).map(wordFor)].join(',')));
  const all = $$('[data-pickt]', b.closest('.pg')).map(x => x.dataset.pickt), off = all.every(t => now.some(x => tagKey(x) === tagKey(t))), ks = new Set(all.map(tagKey)); repick(box, off ? now.filter(t => !ks.has(tagKey(t))) : parseTags([...now, ...all].join(',')));
});

// ---- making and moving categories and tags ------------------------------------
async function makeCat(name, parent) { const id = newId('C', S.objs); await save([{ id, t: 'cat', name, parent: parent || null, note: '', props: {}, added: Date.now() }]); return id; }
const tagRecord = (word, cat) => ({ id: tagId(tagKey(word)), t: 'tagland', tag: tagKey(word), name: tagName(word), word, cat: cat || null, made: true, fit: true, note: '', props: {}, added: Date.now() });
async function makeTag(name, cat) { const w = wordFor(parseTags(name)[0] || name), t = World.tag(tagKey(w)); if (t) return t.id; const o = tagRecord(w, cat); await save([o]); return o.id; }
const nameField = (label, ph) => `<label class="f">Name<input type="text" name="name" required maxlength="60" placeholder="${ph}" autocomplete="off"></label>`;
const spotFor = (id, s) => s ? [World.placed({ ...World.places(), [id]: { x: s.x, y: s.y } })] : []; // where it stands on this canvas
const lookFrom = s => s ? { pts: s.pts, w: s.w, h: s.h, cor: !!s.cor, form: s.form || null } : {};

async function newCat(parent, s) {
  if (parent === undefined) parent = realCat(World.id) ? World.id : null;
  const f = await ask('New category', `${nameField('Name', 'Season')}${catTree().length ? catField('Inside', parent, 'Nothing, it is a main category') : ''}<p class="hint">It becomes a portal. Its canvas shows every picture that has one of its tags.</p>`, 'Create'), name = f?.get('name').replace(/\s+/g, ' ').trim(); if (!name) return;
  const up = f.get('cat') || null, twin = World.kidsOf(up).find(c => fold(c.name) === fold(name)); if (twin) { toast(`${twin.name} already exists there`); return locate(twin.id); }
  const id = newId('C', S.objs), here = view === 'map' && !World.lens && (up || ROOT) === World.id;
  await save([{ id, t: 'cat', name, parent: up, note: '', props: {}, added: Date.now(), ...lookFrom(s) }, ...(here ? spotFor(id, s) : [])]);
  toast(`${name} created`, { undo: true }); if (here && World.all) return enter(up); if (here) { MapView.hold(id); drawDeck(); if (s) MapView.reveal(); else MapView.show([get(id)], .5); }
}
async function newTag(s, cat) {
  const inside = view === 'map' && realCat(World.id); if (cat === undefined) cat = inside ? World.id : null;
  const f = await ask('New tag', `${nameField('Name', 'golden hour')}${catTree().length ? catField('Category', cat) : ''}`, 'Create'), name = parseTags(f?.get('name'))[0]; if (!name) return;
  cat = f.get('cat') || null; const twins = World.tags().filter(t => fold(t.name) === fold(name)), same = twins.find(t => t.cat === cat); let word = name;
  if (same) { toast(`${same.name} already exists there`); return locate(same.id); }
  if (twins.length) {
    const t = twins[0], to = cat ? pathName(cat) : 'no category', w = await choose(`There is already a tag ${esc(name)}`, [['use', 'corner-down-right', `Move it to ${esc(to)}`, `It is in ${esc(t.cat ? pathName(t.cat) : 'no category')} now, on ${plural(t.pics.length, 'picture')}.`], ['new', 'plus', 'Make a separate tag', 'Same name, another meaning. They never mix.']]);
    if (!w) return; if (w === 'use') { await save([{ ...World.tagObj(t.id), cat, made: true }]); toast(`${name} is now in ${to}`, { undo: true }); return locate(t.id); } word = apart(name);
  } else if (World.tag(tagKey(name))) word = apart(name);
  const o = tagRecord(word, cat), m = s && Math.sqrt(s.w * s.h), here = view === 'map' && !World.lens && (World.mode === 'cats' ? cat === World.id : World.mode === 'tags') && (World.id === EVERY || (cat ? World.sub(World.id).has(cat) : World.id === NONE));
  await save([{ ...o, color: setting.get('fill', '#ffd166'), ...(s ? { ...lookFrom(s), fit: false, pu: Math.min(34, m / 4) / m } : {}) }, ...(here ? spotFor(o.id, s) : [])]);
  if (here && s) { MapView.hold(o.id); openPaint([o.id]); drawDeck(); MapView.reveal(); toast(`${name} created. Choose its colour`); } else toast(`${name} created`, { undo: true });
}
async function setParent(ids, parent) {
  const l = ids.filter(id => realCat(id) && id !== parent && (plainOf(id).parent || null) !== (parent || null)); if (l.some(id => parent && World.sub(id).has(parent))) return toast('A category cannot go inside itself');
  if (!l.length) return; await save(l.map(id => ({ ...plainOf(id), parent: parent || null }))); toast(`${l.length === 1 ? nameOf(plainOf(l[0])) : plural(l.length, 'category').replace('categorys', 'categories')} moved ${parent ? 'into ' + World.nameOf(parent) : 'to Home'}`, { undo: true });
}
async function pickParent(o) { const r = await pickFrom(`Where does ${esc(nameOf(o))} go?`, catItems(World.sub(o.id)), o.parent ? [o.parent] : [], { one: true, create: true, none: 'Nothing, it is a main category' }); if (r) await setParent([o.id], r.made[0] ? await makeCat(r.made[0], null) : r.ids[0] || null); }
async function pickTagCat(ids) {
  const l = ids.map(World.tagObj).filter(Boolean), r = await pickFrom(l.length === 1 ? `Category of ${esc(nameOf(l[0]))}` : `Category of ${l.length} tags`, catItems(), l.length === 1 && l[0].cat ? [l[0].cat] : [], { one: true, create: true, none: 'No category' }); if (!r) return;
  const cat = r.made[0] ? await makeCat(r.made[0], null) : r.ids[0] || null; await save(l.map(o => ({ ...World.tagObj(o.id), cat, made: true }))); toast(`${l.length === 1 ? nameOf(l[0]) : l.length + ' tags'} ${cat ? 'now in ' + pathName(cat) : 'without a category'}`, { undo: true });
}
// A tag becomes a category: same name, icon, colour, shape and note. Its pictures are
// put in it directly, arranged as they were, and no longer carry the tag.
async function tagToCat(ids) {
  const l = ids.map(World.tagObj).filter(Boolean), next = new Map(), now = id => next.get(id) || S.objs.get(id), simple = ['text', 'number', 'choice', 'multi', 'date', 'check', 'rating', 'link'], made = []; if (!l.length) return;
  for (const o of l) {
    const up = o.cat && plainOf(o.cat) ? o.cat : null, twin = World.kidsOf(up).find(c => fold(c.name) === fold(o.name)), pics = World.tag(o.tag)?.pics || [], word = `${esc(o.name)}`; let id = twin?.id;
    if (twin && !await choose(`There is already a category ${word} there`, [['join', 'folder', `Put its pictures in that category`, `${plural(pics.length, 'picture')}. The tag ${word} disappears.`]])) { if (l.length === 1) return; continue; }
    const lay = World.layout(o.id), k = 60 / lay.unit, spot = new Map(lay.out.map(v => [v.p.id, v])), at = {};
    if (!twin) {
      id = newId('C', new Map([...S.objs, ...next])); const props = {};
      for (const [pid, v] of Object.entries(o.props || {})) { // the same property for categories, made if there is none yet
        const p = S.objs.get(pid); if (!p || p.del || v === '' || v == null || !simple.includes(p.type)) continue;
        let q = [...S.objs.values(), ...next.values()].find(x => x.t === 'prop' && !x.del && x.on === 'cat' && x.type === p.type && fold(x.name) === fold(p.name)); if (!q) { q = { ...p, id: newId('F', new Map([...S.objs, ...next])), on: 'cat', added: Date.now() }; next.set(q.id, q); }
        if (p.type === 'choice' || p.type === 'multi') { const add = [].concat(v).filter(x => !(q.options || []).includes(x)); if (add.length) { q = { ...q, options: [...(q.options || []), ...add], oc: { ...(p.oc || {}), ...(q.oc || {}) } }; next.set(q.id, q); } } props[q.id] = v;
      }
      const big = o.pts && o.fit === false ? 190 / Math.max(o.w, o.h) : 0; for (const [pid, v] of spot) at[pid] = { x: v.x * k, y: v.y * k, w: v.w * k, ...(v.r ? { r: v.r } : {}) };
      next.set(id, { id, t: 'cat', name: o.name, parent: up, icon: o.icon || '', note: o.note || '', props, at, ...(isHex(o.color) ? { color: o.color } : {}), op: o.op, edge: o.edge, nn: o.nn, gid: o.gid, ...(big ? { pts: o.pts, w: o.w * big, h: o.h * big, cor: o.cor, form: o.form } : {}), added: Date.now() });
      if (up) { const W = now(up), was = W.front?.[o.id] || W.at?.[o.id]; if (was?.x != null) next.set(up, { ...W, at: { ...(W.at || {}), [id]: { x: was.x, y: was.y, a: 1 } } }); } // it appears where the tag was
    }
    for (const p of pics) { const q = now(p.id), { [o.id]: gone, ...spots } = q.spots || {}; next.set(p.id, { ...q, tags: (q.tags || []).filter(t => tagKey(t) !== o.tag), spots, cats: [...new Set([...(q.cats || []).filter(c => c !== up), id])] }); }
    next.set(o.id, tomb(o)); made.push([id, o]);
  }
  if (!made.length) return; const was = openId; MapView.setMode('explore'); await save([...next.values()]);
  const own = made.find(([, o]) => o.id === was); if (own) openPage(own[0]); toast(made.length === 1 ? `${made[0][1].name} is now a category` : `${made.length} tags are now categories`, { undo: true });
}
// ---- shortcuts: a portal to a category or a tag that is somewhere else --------------------
const wayName = id => isTag(id) ? World.tagObj(id)?.name || 'Untitled' : World.nameOf(id);
function linkItems(skip, id) { // every category with its own tags under it, then the tags without a category
  const of = cat => cat === id ? [] : World.tags().filter(t => t.cat === cat).sort((a, b) => a.name.localeCompare(b.name)), item = (t, d, more) => ({ id: t.id, name: t.name, d, html: `${esc(t.name)} <small>${more}</small>`, icon: mini({ id: t.id, color: t.color, icon: t.icon }) }), cats = catItems();
  const l = [...cats.flatMap(c => [skip.has(c.id) ? { ...c, off: c.id === id ? 'you are here' : 'already here' } : c, ...of(c.id).map(t => item(t, c.d + 1, 'tag in ' + esc(c.name)))]), ...(id === NONE ? [] : of(null).map(t => item(t, 0, 'tag without a category')))];
  for (let k = l.length - 1; k >= 0; k--) if (l[k].off && !((l[k + 1]?.d || 0) > l[k].d)) l.splice(k, 1); return l; // one that cannot be chosen is only shown above the things inside it
}
async function pickLinks(id) {
  const w = World.record(id), was = World.linksOf(id), old = World.onlyOf(id), skip = new Set([id, ...World.kidsOf(id === ROOT ? null : id).map(c => c.id)]), items = linkItems(skip, id); if (!items.some(i => !i.off)) return toast('There is no other category or tag yet');
  const r = await pickFrom(`Shortcuts in ${esc(World.nameOf(id))}`, items, was, { hint: 'Choose categories, or tags of other categories. They stay where they are. You get a portal to them here.', more: id === ROOT ? '' : `<label class="ck onlyck"><input type="checkbox" name="only" ${old.length && old.length === was.length ? 'checked' : ''}><span>Show only the pictures that are also in ${esc(World.nameOf(id))}</span></label>` }); if (!r) return;
  const tick = !!r.form.get('only'), first = old.length > 0 && old.length === was.length, cut = id === ROOT ? [] : r.ids.filter(x => tick !== first || !was.includes(x) ? tick : old.includes(x)); // changing the box counts for all of them, otherwise only for the new ones
  const fresh = r.ids.filter(x => !was.includes(x)), here = view === 'map' && World.id === id && !World.all && !World.lens, next = { ...w, links: r.ids, only: cut, called: calledFor(w, r.ids) }; if (!fresh.length && r.ids.length === was.length && cut.length === old.length && cut.every(x => old.includes(x))) return;
  if (here && fresh.length) { // beside what is already there, so nothing has to move
    const l = [...World.objs().values()].filter(o => o.x != null), at = { ...World.places() }, x0 = l.length ? Math.max(...l.map(o => o.x + Math.max(o.w, o.h) / 2)) + 130 : 0, ys = l.map(o => o.y), mid = l.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0;
    fresh.forEach((x, i) => { at[x] = { x: Math.round(x0 + Math.floor(i / 3) * 186), y: Math.round(mid + (i % 3 - (Math.min(3, fresh.length) - 1) / 2) * 226) }; }); Object.assign(next, World.placed(at), { links: r.ids, only: cut, called: next.called });
  }
  if (here) MapView.setMode('explore'); await save([next]); if (here && fresh.length) MapView.showAll();
  toast(fresh.length ? `${fresh.length === 1 ? 'Shortcut to ' + wayName(fresh[0]) : fresh.length + ' shortcuts'} added` : 'Saved', { undo: true });
}
async function setOnly(id, ids, on) { // a filtered shortcut shows only the pictures that also belong to the category it stands in
  const w = World.record(id), l = (w.only || []).filter(x => !ids.includes(x)); await save([{ ...w, only: on ? [...l, ...ids] : l }]);
  toast(`${ids.map(x => wayShown(id, x)).join(', ')}: ${on ? 'only pictures that are also in ' + World.nameOf(id) : 'all pictures'}`, { undo: true });
}
const wayShown = (id, x) => World.aliasOf(id, x) || wayName(x); // what the shortcut is called here
const calledFor = (w, ids) => Object.fromEntries(Object.entries(w.called || {}).filter(([x]) => ids.includes(x))); // names of shortcuts that are gone go too
async function renameLink(id, x) { // only the shortcut gets the name
  const real = wayName(x), now = World.aliasOf(id, x), f = await ask('Name of this shortcut', `<label class="f">Name<input type="text" name="name" maxlength="80" value="${esc(now || real)}" placeholder="${esc(real)}" autocomplete="off"></label><p class="hint">Only the shortcut in ${esc(World.nameOf(id))} shows this name. ${isTag(x) ? 'The tag' : 'The category'} is still called ${esc(real)}. Leave it empty to use that name again.</p>`, 'Save', { onopen(d) { if (matchMedia('(pointer:fine)').matches) $('[name=name]', d).select(); } });
  if (!f) return; let name = f.get('name').replace(/\s+/g, ' ').trim(); if (name === real) name = ''; if (name === now) return;
  const w = World.record(id), called = { ...(w.called || {}) }; if (name) called[x] = name; else delete called[x]; await save([{ ...w, called }]); toast(name ? `The shortcut is now called ${name}` : `The shortcut is called ${real} again`, { undo: true });
}
async function dropLinks(id, gone) { const w = World.record(id), names = gone.map(x => wayShown(id, x)); await save([{ ...w, called: calledFor(w, (w.links || []).filter(x => !gone.includes(x))), links: (w.links || []).filter(x => !gone.includes(x)), only: (w.only || []).filter(x => !gone.includes(x)) }]); toast(`Shortcut to ${names.join(', ')} removed. ${gone.length > 1 ? 'They stay where they are' : isTag(gone[0]) ? 'The tag stays' : 'The category stays'}`, { undo: true }); }

async function pickCatTags(id) { // all the tags of one category at once
  const was = World.tags().filter(t => t.cat === id).map(t => t.id), r = await pickFrom(`Tags in ${esc(World.nameOf(id))}`, World.tags().sort((a, b) => a.name.localeCompare(b.name)).map(t => ({ id: t.id, name: t.name, html: `${esc(t.name)}${t.cat && t.cat !== id ? ` <small>${esc(pathName(t.cat))}</small>` : ''}`, icon: mini({ id: t.id, color: t.color, icon: t.icon }) })), was, { create: true, hint: 'A tag has one category. Choosing it here takes it out of the other one.' }); if (!r) return;
  const out = [...r.ids.filter(x => !was.includes(x)).map(x => ({ ...World.tagObj(x), cat: id, made: true })), ...was.filter(x => !r.ids.includes(x)).map(x => ({ ...World.tagObj(x), cat: null, made: true })), ...r.made.flatMap(parseTags).map(n => tagRecord(World.tag(tagKey(n)) ? apart(n) : n, id))]; if (out.length) { await save(out); toast('Saved', { undo: true }); }
}
async function pickTags(o) { const f = await ask('Tags', tagPick('tags', o.tags || [], 'Tags of ' + esc(nameOf(o)))); if (!f) return; const tags = pickedTags(f, 'tags'), more = tags.some(t => !(o.tags || []).some(x => tagKey(x) === tagKey(t))); await save([more ? { ...o, tags } : keepCat(o, tags)]); } // another tag instead moves it; only taking tags off leaves it where it is
async function addTags(ids) {
  const n = plural(ids.length, 'picture'), f = await ask(`Tag ${n}`, tagPick('v', [], 'Tags to add'), 'Add tags'), t = pickedTags(f, 'v'); if (!t.length) return false;
  await save(ids.map(plainOf).filter(Boolean).map(o => ({ ...o, tags: parseTags([...(o.tags || []), ...t].join(',')) }))); toast(`${t.map(World.labelOf).join(', ')} added to ${n}`, { undo: true }); return true;
}
async function pickCats(list) { // put pictures in a category directly, without a tag
  const one = list.length === 1 && list[0], via = one ? World.catsOf(one).filter(c => !(one.cats || []).includes(c.id)) : [];
  const r = await pickFrom(one ? `Categories of ${esc(nameOf(one))}` : `Add ${list.length} pictures to`, catItems(), one ? (one.cats || []).filter(realCat) : [], { create: true, hint: via.length ? `Its tags already put it in ${esc(via.map(c => c.name).join(', '))}.` : '' }); if (!r) return false;
  const ids = [...r.ids]; for (const n of r.made) ids.push(await makeCat(n, null)); await save(list.map(o => ({ ...o, cats: one ? ids : [...new Set([...(o.cats || []), ...ids])] }))); toast('Saved', { undo: true }); return true;
}
// ---- icons for names ---------------------------------------------------------
async function pickIcon(ids) {
  const l = ids.map(plainOf).filter(o => o && (o.t === 'tagland' || (o.t === 'cat' && !SYSTEM.has(o.id)))); if (!l.length) return; let tab = l[0].icon?.startsWith('i:') ? 'icon' : 'emoji', now = l.length === 1 ? l[0].icon || '' : '';
  const f = await ask(l.length === 1 ? `Icon of ${esc(nameOf(l[0]))}` : `Icon of ${l.length} things`, `<input type="hidden" name="icon" value="${esc(now)}"><div class="seg" role="group" aria-label="Emoji or icon"><button type="button" data-tab="emoji">Emoji</button><button type="button" data-tab="icon">Icons</button></div><input type="search" class="pfq" placeholder="Search: sun, heart, sea…" aria-label="Search" autocomplete="off"><div class="icons" tabindex="-1"></div>`, 'Save', { onopen(d) {
    const box = $('.icons', d), q = $('.pfq', d), draw = () => {
      const w = fold(q.value).split(/\s+/).filter(Boolean), fits = s => w.every(x => s.includes(x)), sets = tab === 'emoji' ? EMOJI : ICON_SETS;
      $$('[data-tab]', d).forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
      box.innerHTML = (now && !w.length ? `<button type="button" class="opl" data-icon="">${ic('x', 18)}<span>No icon</span></button>` : '') + (sets.map(([g, items]) => { const m = items.filter(([, s]) => fits(s)); return m.length ? `<h4>${esc(g)}</h4><div class="ig">${m.map(([v, s]) => { const k = tab === 'emoji' ? v : 'i:' + v; return `<button type="button" data-icon="${esc(k)}" title="${esc(tab === 'emoji' ? s : v.replace(/-/g, ' '))}" aria-pressed="${k === now}">${mark(k, 24)}</button>`; }).join('')}</div>` : ''; }).join('') || '<p class="hint">Nothing found. Try another word.</p>');
    };
    q.oninput = () => { draw(); box.scrollTop = 0; }; draw(); $('[aria-pressed=true]', box)?.scrollIntoView({ block: 'center' });
    d.addEventListener('click', function pick(e) { if (!box.isConnected) return d.removeEventListener('click', pick); const t = e.target.closest('[data-tab]'), b = e.target.closest('[data-icon]'); if (t) { tab = t.dataset.tab; draw(); box.scrollTop = 0; } if (b) { now = b.dataset.icon; $('[name=icon]', d).value = now; $$('[data-icon]', box).forEach(x => x.setAttribute('aria-pressed', x === b)); $('[data-ok]', d).click(); } });
  } }); if (f) await save(ids.map(plainOf).filter(o => o && !SYSTEM.has(o.id) && (o.t === 'cat' || o.t === 'tagland')).map(o => ({ ...o, icon: f.get('icon') || '', ...(o.t === 'tagland' ? { made: true } : {}) })));
}

// ---- covers and backgrounds -------------------------------------------------------
// Either one of your pictures, or a file uploaded only for this. Such a file is
// an 'asset' (A-…): it has no page and never shows up among your pictures.
const usesAsset = id => [...S.objs.values()].filter(o => !o.del && o.t !== 'asset' && (o.cover === id || o.bg?.pic === id || (o.t === 'note' && picsInNote(o.body).includes(id))));
const leaveAsset = (id, by) => { const a = S.objs.get(id); return a?.t === 'asset' && !a.del && !usesAsset(id).some(o => o.id !== by) ? [binned(a)] : []; }; // the last one to use it lets go: to the trash
async function addAsset(file) {
  const hash = await fingerprint(file), same = hash && live('asset').find(a => a.hash === hash); if (same) return same;
  const { full, thumb: th, ...info } = await readPicture(file), id = newId('A', S.objs); await putImage(id, full, th); delete info.date;
  return { id, t: 'asset', name: (file.name || 'Picture').replace(/\.[^.]+$/, ''), hash, ...info, added: Date.now() };
}
// one picture from the internet, for a cover or a background: a copy if the website allows it, otherwise only its address
async function assetFromUrl(title) {
  let got = null, now = '', timer;
  const f = await ask(title, `<label class="f">Address of the picture<input name="url" inputmode="url" placeholder="https://…" autocapitalize="off" autocomplete="off" spellcheck="false"></label><p class="hint" id="urlhelp">To get an address, hold your finger on a picture (or right-click it) and copy the image address.</p><div class="urlone" aria-live="polite"></div>`, 'Use it', { onopen(d) {
    const box = $('[name=url]', d), out = $('.urlone', d), ok = $('[data-ok]', d); ok.disabled = true;
    const paint = g => { got = g?.done && !g.bad ? g : null; ok.disabled = !got; $('#urlhelp', d).hidden = !!g; out.innerHTML = g ? `${g.show ? `<img src="${esc(g.show)}" alt="" referrerpolicy="no-referrer">` : ''}<p class="hint">${urlNote(g)}</p>` : ''; };
    const look = () => { const u = findUrls(box.value)[0] || ''; if (u && u === now && got) { ok.disabled = false; return; } now = u; if (!u) return paint(box.value.trim() ? { done: true, bad: 'none' } : null); paint({}); lookAt(u).then(g => { if (u === now && out.isConnected) paint({ ...g, done: true }); }); };
    box.oninput = () => { ok.disabled = true; clearTimeout(timer); timer = setTimeout(look, 350); }; box.focus();
  } });
  clearTimeout(timer); if (!f || !got) return null; const g = got;
  if (g.link) return live('asset').find(a => a.link === g.link) || { id: newId('A', S.objs), t: 'asset', name: g.name, link: g.link, iw: g.w, ih: g.h, ar: g.w / g.h, added: Date.now() };
  try { const a = await addAsset(g.file); return S.objs.has(a.id) ? a : { ...a, name: g.name, ...(g.src ? { src: g.src } : {}) }; } finally { URL.revokeObjectURL(g.show); }
}
// gives { asset } for an uploaded one, { id } for a picture, or whatever else was chosen
async function chooseImage(title, now, pics, more = []) {
  let file = null; const old = live('asset').filter(a => a.id !== now && !a.n);
  const c = await new Promise(done => ask(title, `<div class="start"><button type="button" data-one>${ic('upload')}<span><b>Upload a picture only for this</b><small>It is not added to your pictures.</small></span></button><button value="url">${ic('link')}<span><b>Use a URL</b><small>Paste the address of a picture on the internet.</small></span></button>${pics.length ? `<button value="mine">${ic('images')}<span><b>Choose one of your pictures</b></span></button>` : ''}${old.length ? `<button value="old">${ic('image')}<span><b>Used before</b><small>${plural(old.length, 'cover')} or background${old.length === 1 ? '' : 's'} used elsewhere.</small></span></button>` : ''}${more.map(([v, i, b, s]) => `<button value="${v}">${ic(i)}<span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span></button>`).join('')}</div><div class="btns"><button class="btn" value="no">Cancel</button></div>`, '', { bare: true, onopen(d) {
    $('[data-one]', d).onclick = () => { const i = $('#onepic'); i.value = ''; i.onchange = () => { file = i.files[0]; d.close('file'); }; i.click(); };
  } }).then(f => done(f?.choice || null)));
  if (!c) return null;
  if (c === 'file' || c === 'url') { if (c === 'file' && !file) return null; try { const asset = c === 'url' ? await assetFromUrl(title) : await addAsset(file); return asset && { asset }; } catch (e) { console.warn(e); toast(e?.name === 'QuotaExceededError' ? 'This device is out of space' : 'This picture could not be opened'); return null; } }
  if (c === 'mine' || c === 'old') { const r = await pickPicture(title, now, c === 'old' ? old : pics); return r?.ids[0] ? { id: r.ids[0] } : null; }
  return { other: c };
}
const pickPicture = (title, now, pics, more = {}, first = []) => pickFrom(title, [...first, ...pics.map(p => ({ id: p.id, name: nameOf(p), icon: thumb(p) }))], now ? [now] : [], { one: true, ...more });
async function pickCover(id) {
  const c = plainOf(id), r = await chooseImage(`Cover of ${esc(nameOf(c))}`, c.cover, [...World.picsIn(id)].reverse(), [['new', 'sparkles', 'Always the newest picture', 'It changes by itself when you add pictures.'], ['none', 'palette', 'No picture, only its colour']]); if (!r) return;
  const cover = r.asset?.id || r.id || (r.other === 'none' ? 'none' : null); if (cover === (c.cover || null)) return;
  await save([...(r.asset ? [r.asset] : []), { ...c, cover }, ...leaveAsset(c.cover, c.id)]); toast('Cover changed', { undo: true });
}

// ---- adding pictures ------------------------------------------------------
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', ogv: 'video/ogg', '3gp': 'video/3gpp' };
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-matroska': 'mkv', 'video/ogg': 'ogv', 'video/3gpp': '3gp' };
const typeOf = f => f.type || MIME[(f.name || '').split('.').pop().toLowerCase()] || '', isVideo = f => /^video\//.test(typeOf(f));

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

// A video keeps its file as it is, plus a still image to show on the canvas.
async function readVideo(file) {
  const type = typeOf(file), url = URL.createObjectURL(file), v = document.createElement('video'), when = (ok, ms) => new Promise((done, no) => { const t = setTimeout(() => no(new Error('slow')), ms); v.addEventListener(ok, () => { clearTimeout(t); done(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(new Error('cannot play')); }, { once: true }); });
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto'; const ready = when('loadeddata', 30000); v.src = url; await ready; if (!v.videoWidth) throw new Error('no picture in it');
    const dur = isFinite(v.duration) ? v.duration : 0; if (dur > .2) { const there = when('seeked', 8000); v.currentTime = Math.min(1, dur / 3); await there.catch(() => { }); }
    const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const full = await new Promise(r => c.toBlob(r, 'image/webp', .86)), small = await shrink(full, 360, .8);
    return { full, thumb: small.blob, film: file.slice(0, file.size, type), iw: v.videoWidth, ih: v.videoHeight, ar: v.videoWidth / v.videoHeight, col: averageColour(small.canvas), ext: EXT[full.type] || 'webp', bytes: full.size, video: true, vext: EXT[type] || 'mp4', vbytes: file.size, dur };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
// a long file is recognised by its size, its start and its end
const filmPrint = f => fingerprint(new Blob([String(f.size), f.slice(0, 1e6), f.slice(-1e6)]));
const countOf = l => { const v = l.filter(x => x).length, p = l.length - v; return [p && plural(p, 'picture'), v && plural(v, 'video')].filter(Boolean).join(' and '); }; // l: is it a video?

async function addFiles(files, dest = currentCat()) {
  files = [...files].filter(f => /^(image|video)\//.test(typeOf(f)) || /\.heic$/i.test(f.name || ''));
  if (!files.length) return toast('No pictures or videos in there');
  const prev = files.slice(0, 14).map(f => URL.createObjectURL(f));
  const heavy = files.filter(f => isVideo(f) && f.size > Sync.LIMIT);
  const f = await ask(`Add ${countOf(files.map(isVideo))}`, `<div class="pre">${prev.map((u, i) => isVideo(files[i]) ? `<video class="th" src="${u}#t=0.5" muted playsinline preload="metadata"></video>` : `<img class="th" src="${u}" alt="">`).join('')}</div>${heavy.length ? `<p class="hint">${heavy.length === 1 ? `“${esc(heavy[0].name)}” is ${size(heavy[0].size)}` : `${heavy.length} videos are over 100 MB`}. Videos over 100 MB stay on this device; your other devices only show their still image.</p>` : ''}${whereAndTags(dest)}`, 'Add');
  prev.forEach(URL.revokeObjectURL);
  if (f) await addItems(files.map(file => ({ file })), f);
}
const lensFor = cat => view === 'map' && World.lens && cat === (realCat(World.id) ? World.id : null) ? World.lens : null; // seen through a filter, a new picture belongs to both, or you would not see it
const whereAndTags = dest => `${catTree().length ? catField('Category', dest) : ''}${lensFor(dest) ? `<p class="hint">If you keep this category, they also go into ${esc(World.nameOf(World.lens))}, because you are looking at its filtered shortcut.</p>` : ''}
    ${tagPick('tags', currentTag(), 'Tags for all of them')}`;

// The two ways to add: a file from this device, or the address of a picture online.
async function addPictures() {
  const f = await ask('Add pictures or videos', `<div class="start">
    <button type="button" data-upload><span class="sw">${ic('upload')}</span><span><b>Upload</b><small>Choose pictures and videos from this device.</small></span></button>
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
const urlNote = g => !g.done ? 'Looking for the picture…' : g.bad === 'page' ? 'This address opens a web page, not a picture. Copy the address of the picture itself.' : g.bad === 'offline' ? 'You are offline.' : g.bad ? 'No picture found here. If it opens a web page, copy the address of the picture itself.' : g.link ? `${g.w} × ${g.h} px. This website does not allow a copy, so the picture will be shown from there. It needs internet, and disappears if the website removes it.` : `${g.w} × ${g.h} px. A copy will be kept in your atlas.`;
async function addUrls(start = '', dest = currentCat()) {
  const seenUrls = new Map(); let now = [], timer;
  const f = await ask('Add from a URL', `<label class="f">Address of the picture<textarea name="urls" rows="3" placeholder="https://…" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(start)}</textarea></label>
    <p class="hint" id="urlhelp">For several pictures, put each address on its own line. To get an address, hold your finger on a picture (or right-click it) and copy the image address.</p><ul class="binlist urls" id="urllist" aria-live="polite" hidden></ul>${whereAndTags(dest)}`, 'Add', { onopen(d) {
    const box = $('[name=urls]', d), list = $('#urllist', d), ok = $('[data-ok]', d);
    const paint = () => {
      if (!list.isConnected) return;
      const got = now.map(u => seenUrls.get(u)); ok.disabled = !got.some(g => g.done && !g.bad) || got.some(g => !g.done);
      $('#urlhelp', d).hidden = now.length > 0; list.hidden = !now.length && !box.value.trim();
      list.innerHTML = now.map((u, i) => { const g = got[i]; return `<li class="binrow">${g.show ? `<img class="th" src="${esc(g.show)}" alt="" referrerpolicy="no-referrer">` : `<span class="sw">${ic(g.done ? 'x' : 'image')}</span>`}<span class="bt"><b>${esc(g.done && !g.bad ? g.name : /^data:/i.test(u) ? 'Picture' : siteOf(u))}</b><small>${urlNote(g)}</small></span></li>`; }).join('') || '<li class="hint">That is not an address yet.</li>';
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
  const tags = pickedTags(f, 'tags'), cat = f.get('cat') || null, both = lensFor(cat), known = new Set(live('photo').flatMap(o => [o.hash, o.link]).filter(Boolean)), made = [];
  let twice = 0, bad = 0, full = false;
  const object = (id, i, more) => ({ id, t: 'photo', shape: newShape(), fit: 'stretch', tags, cats: [...new Set([cat, both].filter(Boolean))], props: {}, note: '', added: Date.now() + i, ...more });
  for (const [i, { file, link, name, src, w, h }] of items.entries()) {
    if (items.length > 2) toast(`Adding ${i + 1} of ${items.length}`);
    try {
      if (link) { if (known.has(link)) { twice++; continue; } known.add(link); made.push(object(newId('P', S.objs), i, { name, link, iw: w, ih: h, ar: w / h })); continue; }
      const film = isVideo(file), hash = await (film ? filmPrint(file) : fingerprint(file));
      if (hash && known.has(hash)) { twice++; continue; }
      const { full: big, thumb: th, bytes, film: whole, ...info } = await (film ? readVideo : readPicture)(file), id = newId('P', S.objs);
      if (whole) await putVideo(id, whole); await putImage(id, big, th);
      if (hash) known.add(hash);
      made.push(object(id, i, { name: name || (file.name || (film ? 'Video' : 'Picture')).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Picture', hash, bytes, ...(src ? { src } : {}), ...info }));
    } catch (e) { if (e?.name === 'QuotaExceededError') { full = true; break; } console.warn(name || file?.name, e); bad++; }
  }
  if (made.length) {
    await save([...made, ...tags.filter(w => !World.tag(tagKey(w))).map(w => tagRecord(w, cat))]); // a tag you just made goes in the category you chose
    navigator.storage?.persist?.(); // ask the browser never to clear this to save space
    if (view === 'map') { const l = made.flatMap(o => World.of(o.id)); if (l.length) MapView.show(l.map(v => v.parent ? get(v.parent) : v), .86); }
    if (!setting.get('knowsHold')) setTimeout(() => toast('Hold anything to pick it up'), 3400);
  }
  toast([full ? 'This device is out of space' : '', made.length ? `${countOf(made.map(o => o.video))} added${view === 'map' && cat && !World.of(made[0].id).length ? ` to ${World.nameOf(cat)}` : ''}` : '', twice ? `${twice} already here, skipped` : '', bad ? `${bad} could not be opened${items.some(i => i.file && isVideo(i.file)) ? '. This browser may not be able to play that kind of video' : ''}` : ''].filter(Boolean).join('. ') || 'Nothing added');
}
// the category and the tag you are looking at are the likely ones to add to
function currentCat() { const o = openId && plainOf(openId); return o?.t === 'cat' && realCat(o.id) ? o.id : view === 'library' && realCat(folder) ? folder : view === 'map' && realCat(World.id) ? World.id : o?.t === 'tagland' ? o.cat : null; }
function currentTag() { const id = openId || (view === 'map' && MapView.focus), t = isTag(id) && World.tagObj(id); return t ? [t.word] : []; }

// ---- where we are: #map@C-SUMMR/P-7K3QX, #library@C-SUMMR/P-7K3QX, #db/E-… -----------
let view = 'map', openId = null, folder = 'all';
const VIEWS = ['map', 'library', 'taglist', 'db', 'data'];
const mapHash = (id, world = World.id, all = world === World.id && World.all, by = world === World.id ? World.lens : null) => '#map' + (world === ROOT ? '' : '@' + world + (all ? '~' : '') + (by ? '!' + by : '')) + // !: seen through a filtered shortcut of that category
  // ~ : its pictures instead of its subcategories
  (id ? '/' + id : '');
const go = (v, id, f) => { const h = v === 'map' ? mapHash(id) : '#' + v + (v === 'library' && f && f !== 'all' ? '@' + f : '') + (id ? '/' + id : ''); if (location.hash !== h) location.hash = h; else route(); };
const openPage = id => go(view === 'data' ? 'map' : view, id, folder);
const enter = (world, id, all = false, by) => { const h = mapHash(id, world, all, by); if (location.hash !== h) location.hash = h; else route(); };
function route() {
  endPlace();
  const m = /^#(map|library|taglist|db|data)(?:@([\w-]+)(~)?(?:!([\w-]+))?)?(?:\/([\w-]+))?/.exec(location.hash) || [0, 'map'], v = m[1], was = view, world = m[2] || ROOT, all = !!m[3] && World.hasKids(world), by = v === 'map' && realCat(m[4]) ? m[4] : null;
  if (v !== 'map' || world !== World.id || all !== World.all || by !== World.lens || (m[5] && (!wide() || m[5] === Film.id))) Film.stop();
  view = v; if (v === 'library') folder = m[2] || 'all';
  if (v === 'map' && (world !== World.id || all !== World.all || by !== World.lens)) { painting = false; if (was === 'map') arrive(); if (cameBy?.to !== world) cameBy = null; MapView.setWorld(world, all, by); }
  openId = m[5] && plainOf(m[5]) ? m[5] : null; if (openId && v === 'map' && MapView.looking) { openId = null; history.replaceState(null, '', mapHash()); } // no pages while you only look
  document.body.dataset.view = v; document.body.toggleAttribute('data-lens', !!World.lens); if (!wide()) pinned = false; // on a phone the panel covers the map, so moving on closes it
  for (const n of VIEWS) $('#v-' + n).hidden = n !== v;
  $$('.top nav a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (was !== v) picked.clear(), tagsPicked.clear(), picking = tagPicking = false;
  MapView.setOpen(openId); panelFor = null; draw();
}
addEventListener('hashchange', route);
function draw() {
  if (view === 'map') {
    World.objs(); const h = /^#map@([\w-]+)/.exec(location.hash)?.[1]; if (h && h !== World.id && !SYSTEM.has(h) && !realCat(h)) { history.replaceState(null, '', mapHash()); openId = null; MapView.setWorld(World.id); } // the category you were in is gone
    else if (!World.lens && /^#map@[^/]*!/.test(location.hash)) history.replaceState(null, '', mapHash(openId)); // the category the filter came from is gone
    queueMicrotask(World.settle); drawWhere();
  }
  $('.top nav [data-v=map]').href = view === 'map' ? '#map' : mapHash(); // pressing it again goes to Home
  if (view === 'library') drawLibrary(); if (view === 'taglist') drawTagList(); if (view === 'db') drawDb(); if (view === 'data') drawData();
  Film.check(); drawPanel(); drawDeck();
  $('#undo').disabled = !S.undo.length;
}
// going through a portal: fly in, fade, arrive
const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function arrive() { const c = $('#map'); c.classList.remove('leave', 'arrive'); if (noMotion()) return; void c.offsetWidth; c.classList.add('arrive'); setTimeout(() => c.classList.remove('arrive'), 420); }
let cameBy = null; // a shortcut you took: { to, from }, so you can go back to where it was
function throughPortal(o) {
  const by = o.only ? World.id : o.link ? null : World.lens, go = () => o.toTag ? locate(o.id, false, by) : enter(o.id, null, false, by); cameBy = o.link && !by ? { to: o.toTag ? homeWorld(o.id) : o.id, from: World.id } : null;
  if (noMotion()) return go(); const from = World.key, { x, y, s } = MapView.view, seenFrom = { x, y, s }; MapView.show([o], 1.7); $('#map').classList.add('leave');
  setTimeout(() => { $('#map').classList.remove('leave'); if (view === 'map' && World.key === from) { go(); setTimeout(() => setting.set('view.' + from, seenFrom), 50); } }, 240); // coming back, you find it as you left it
}

// the path at the top: Home › Season › Summer, and how this canvas is arranged
const byOf = m => m.startsWith('by:') ? columnOf('photo', m.slice(3)) : null;
const modeName = () => { const w = World.canvas(), m = World.mode; return m === 'free' ? 'Each alone' : m === 'axes' ? [w.ax, w.ay].map(id => columnOf('photo', id)?.name).filter(Boolean).join(' × ') || 'Two properties' : byOf(m) ? 'By ' + byOf(m).name.toLowerCase() : 'By tag'; };
function drawWhere() {
  const id = World.id, root = id === ROOT, l = SYSTEM.has(id) ? (root ? [] : [{ id, name: World.nameOf(id) }]) : [...World.path(id)], a = World.axes, el = $('#where'), doors = World.mode === 'cats'; if (World.all) l.push({ name: 'All pictures', end: true });
  const backs = `${World.lens ? `<button type="button" class="how" data-world="${World.lens}" aria-label="Back to ${esc(World.nameOf(World.lens))}">${ic('arrow-left', 18)}Back<span class="wideonly">to ${esc(World.nameOf(World.lens))}</span></button><button type="button" class="how lens" data-do="lensoff" aria-label="Only pictures that are also in ${esc(World.nameOf(World.lens))}. Press to show all pictures" title="Show all pictures">${ic('list-filter', 18)}Also in ${esc(World.nameOf(World.lens))}${ic('x', 16)}</button>` : cameBy?.to === id && !World.all ? `<button type="button" class="how" data-world="${cameBy.from}">${ic('arrow-left', 18)}Back to ${esc(World.nameOf(cameBy.from))}</button>` : ''}`;
  el.innerHTML = `<div class="path"><button type="button" data-world="${ROOT}" ${root ? 'aria-current="page"' : ''} aria-label="Home">${ic('house', 18)}${root || !l.length ? 'Home' : ''}</button>${l.map((c, i) => `<i aria-hidden="true">›</i><button type="button" ${c.end ? 'aria-current="page"' : i === l.length - 1 ? 'data-do="about" aria-current="page"' : `data-world="${c.id}"`}>${c.icon ? mark(c.icon) : ''}${esc(c.name)}</button>`).join('')}</div>
    ${World.lens ? '' : backs}${root ? World.data().pics.length ? `<button type="button" class="how" data-world="${EVERY}">${ic('images', 18)}All pictures</button>` : '' : doors ? `<button type="button" class="how" data-do="allpics">${ic('images', 18)}All pictures</button>` : `<button type="button" class="how" data-do="arrange">${ic('chart-scatter', 18)}${esc(modeName())}</button>`}${World.lens ? backs : ''}`;
  const p = $('.path', el); p.scrollLeft = p.scrollWidth;
  const empty = World.lens ? !World.objs().size && `No picture here is also in ${World.nameOf(World.lens)} yet.` : MapView.looking ? '' : root ? !World.objs().size && (World.data().pics.length ? '' : 'Nothing here yet. Press New to make your first category, or add pictures.') : !World.objs().size && 'This world is empty. Add pictures, or press New to make a tag or a category in it.';
  const note = empty || (a && !a.x?.marks.length && !a.y?.marks.length ? 'None of these pictures has a value for these properties yet.' : ''); $('#notags').hidden = !note; $('#notags').textContent = note || '';
  if (a?.without && !note) el.insertAdjacentHTML('beforeend', `<span class="how off">${a.without} without a value</span>`);
}
async function tidy() { const mine = new Set([...World.objs().values()].map(o => o.ref || o.id)); await save([World.placed(Object.fromEntries(Object.entries(World.places()).filter(([k]) => !mine.has(k))))]); await World.settle(); MapView.showAll(); toast('Everything is in order', { undo: true }); }
async function arrangeWindow() {
  const w = World.canvas(), m = World.mode, tag = (w.loose || []).map(World.tagObj).filter(Boolean), sel = (v, i, b, s) => [v, i, b + (v === m || (v === 'by' && byOf(m)) ? ' ✓' : ''), s];
  const c = await choose('How should this canvas be arranged?', [sel('tags', 'tag', 'On the shapes of their tags', 'Each tag is a shape that carries its pictures.'), sel('free', 'image', 'Each picture alone', 'Put every picture where you want.'), sel('by', 'columns-3', 'Grouped by a property', byOf(m) ? `Now: ${esc(byOf(m).name)}` : 'One shape for each value: mood, place, year…'), sel('axes', 'chart-scatter', 'Spread over two properties', 'One goes from left to right, the other upwards.'),
    tag.length && ['back', 'group', 'Put shapes back together', esc(tag.map(nameOf).join(', '))], ['tidy', 'layout-grid', 'Put everything in order again', 'Forgets where you placed things on this canvas.']]); if (!c) return;
  const set = change => save([World.withCanvas(change)]).then(() => MapView.showAll());
  if (c === 'tags' || c === 'free') return set({ mode: c });
  if (c === 'back') return set({ loose: [], mode: 'tags', at: Object.fromEntries(Object.entries(World.places()).map(([k, v]) => [k, v.solo ? { ...v, solo: undefined } : v])) });
  if (c === 'tidy') return tidy();
  if (c === 'by') {
    const r = await pickFrom('Group by', columnsOf('photo').filter(canGroup).map(p => ({ id: p.id, name: p.name, icon: ic(iconOf(p), 18) })), byOf(m) ? [byOf(m).id] : [], { one: true, create: true, hint: 'Type a new name to make a new property.', ok: 'Group' }); if (!r) return;
    let id = r.ids[0]; if (r.made[0]) id = await propWindow(null, 'photo', { name: r.made[0], type: 'choice' }); if (!id) return; const p = columnOf('photo', id); let step = 'year';
    if (p.type === 'date') { step = await choose(p.name, [['year', 'calendar', 'One shape for each year'], ['month', 'calendar', 'One shape for each month']]); if (!step) return; } return set({ mode: 'by:' + id, step });
  }
  const cols = columnsOf('photo').filter(canScale), opt = now => `<option value="">Nothing</option>${cols.map(p => `<option value="${p.id}" ${p.id === now ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`;
  const f = await ask('Spread over two properties', `<label class="f">From left to right<select name="x">${opt(w.ax || '$date')}</select></label><label class="f">Upwards<select name="y">${opt(w.ay || cols.find(p => p.id !== '$date' && !p.built)?.id)}</select></label><p class="hint">Numbers, ratings, dates, choices and formulas can be used. Pictures without a value are left out.</p>`, 'Show'); if (f && (f.get('x') || f.get('y'))) return set({ mode: 'axes', ax: f.get('x') || null, ay: f.get('y') || null });
}

// ---- the page of one object ----------------------------------------------
let panelFor = null, panelStale = false;
// pinned: you opened the panel with its button. It then stays, and follows what you pick up.
const wide = () => innerWidth > 820;
let pinned = wide() && setting.get('panel', false);
function pin(on) { pinned = on; if (wide()) setting.set('panel', on); }
function togglePanel() {
  if (MapView.looking) return;
  if (!$('#panel').hidden) { pin(false); return go(view, null, folder); }
  const id = MapView.focus && plainOf(MapView.focus) ? MapView.focus : null; if (!wide()) MapView.setMode('explore');
  if (wide() || !id) pin(true); id ? go('map', id) : showList();
}
function showList() { if (MapView.looking) return; pin(true); openId = null; MapView.setMode('explore'); history.replaceState(null, '', mapHash()); panelFor = null; drawPanel(); }
function followPick() { // show the page of what is picked up, without adding a step to the Back button
  if (!pinned || view !== 'map' || !wide() || MapView.mode === 'explore') return;
  const id = MapView.focus && plainOf(MapView.focus) ? MapView.focus : null; if (id === openId) return;
  openId = id; history.replaceState(null, '', mapHash(id)); panelFor = null; drawPanel();
}
// nothing picked up: everything that is on this canvas, and the grounds you registered
function drawOverview(el) {
  const top = panelFor === 'all' ? el.scrollTop : 0, root = World.id === ROOT, lands = [...liveOn('place')].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), doors = root ? catTree() : lands.filter(o => o.portal).map(o => [plainOf(o.id), 0]), groups = lands.filter(o => o.group), alone = liveOn('photo').filter(o => !o.parent);
  const way = id => { const l = World.objs().get(id); return l?.link ? l.name : ''; }, row = (id, pic, name, small, d = 0) => `<button type="button" data-see="${id}" style="--d:${d}">${pic}<span>${!root && way(id) || isTag(id) && way(id) ? esc(way(id)) : isCat(id) ? faceName(plainOf(id)) : esc(name)}</span><small>${small || ''}</small></button>`, sec = (t, l) => l.length ? `<div class="sec"><h3>${t}</h3><div class="side flat">${l.join('')}</div></div>` : '', cats = doors.map(([c, d]) => ({ id: c.id, name: c.name, d, c })), deep = cats.some(i => i.d);
  el.innerHTML = `<div class="phead"><b class="ptitle">${esc(World.nameOf(World.id))}</b><button type="button" class="ib" data-do="close" aria-label="Close">${ic('x')}</button></div>
  <div class="pbody">${SYSTEM.has(World.id) ? '' : `<div class="acts"><button type="button" class="btn sm" data-do="about">${ic('pencil-line', 17)}Page of this category</button></div>`}
    ${sec(root ? `Categories${foldAllBtn(cats)}` : 'Categories in it', [...foldRows(cats), ...(root ? lands.filter(o => o.toTag).map(o => ({ id: o.id, d: 0, c: plainOf(o.id) })) : [])].map(i => { const h = row(i.id, face(i.c), nameOf(i.c), isTag(i.id) || (!root && World.objs().get(i.id)?.link) ? 'shortcut' : World.seenIn(i.id).length); return deep ? `<div class="siderow" style="--d:${i.d}">${foldBtn(i, i.name || '')}${h}</div>` : h; }))}${sec(['tags', 'cats'].includes(World.mode) ? 'Tags' : 'Groups', groups.map(o => row(o.id, swatch(o), o.name, o.count)))}${sec('Pictures standing alone', alone.slice(0, 40).map(o => row(o.ref, thumb(o), nameOf(o))))}
    ${doors.length + groups.length + alone.length ? '' : '<p class="hint">Nothing here yet.</p>'}
    <div class="sec"><h3>My grounds</h3>${grounds().length ? `<div class="side flat">${grounds().map(g => `<button type="button" data-ground-edit="${g.id}">${swatch(g)}<span>${esc(g.name)}</span><small>${users(g).length || ''}</small></button>`).join('')}</div>` : '<p class="hint">Open a tag or a category, choose its colour, and press Register to keep that ground for later.</p>'}</div>
    <div class="acts"><button type="button" class="btn sm" data-do="paint">${ic('palette', 17)}Background</button><button type="button" class="btn sm" data-do="newcat">${ic('plus', 17)}New category</button><button type="button" class="btn sm" data-do="newtag">${ic('tag', 17)}New tag</button>${lands.length > 1 ? `<button type="button" class="btn sm" data-do="tidy">${ic('layout-grid', 17)}Put in order</button>` : ''}</div></div>`;
  el.hidden = false; hydrate(el); el.scrollTop = top; panelFor = 'all';
}

// ---- grounds you registered: a colour, its opacity and its border, under a name ----------
const grounds = () => live('ground').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
const lookOf = o => ({ color: hueOf(o), op: opacityOf(o), edge: !!hasEdge(o) });
const sameLook = (a, b) => { const x = lookOf(a), y = lookOf(b); return x.color.toLowerCase() === y.color.toLowerCase() && Math.abs(x.op - y.op) < .005 && x.edge === y.edge; };
const users = g => [...World.cats(), ...live('tagland'), ...live('valland')].filter(p => p.gid === g.id && sameLook(p, g)); // what wears this ground now
async function registerGround(look, ids = []) {
  const f = await ask('Register this ground', `<div class="gshow">${swatch(look)}</div><label class="f">Name<input type="text" name="name" required maxlength="40" placeholder="Fresh snow" autocomplete="off"></label><p class="hint">You can then put it on any shape with one tap.</p>`, 'Register');
  const name = f?.get('name').trim(); if (!name) return;
  const old = grounds().find(g => fold(g.name) === fold(name)), g = { ...(old || { id: newId('G', S.objs), t: 'ground', added: Date.now() }), name, ...lookOf(look) };
  if (old && !await ask(`Replace ${esc(old.name)}?`, `<p>You already have a ground with that name. Shapes that use it will change too.</p>`, 'Replace')) return;
  const wear = new Set([...ids, ...(old ? users(old).map(p => p.id) : [])]);
  await save([g, ...[...wear].map(plainOf).filter(Boolean).map(p => ({ ...p, ...lookOf(g), gid: g.id }))]); toast(`${name} registered`, { undo: true });
}
const wearGround = (gid, ids) => { const g = get(gid); return g && save(ids.map(plainOf).filter(Boolean).map(p => ({ ...p, ...lookOf(g), gid }))); };
// changing a registered ground changes everything that wears it
const changeGround = (g, look) => save([{ ...g, ...look }, ...users(g).map(p => ({ ...p, ...look }))]);
async function editGround(id) {
  const g = get(id), n = users(g).length;
  const f = await ask('Change this ground', `<label class="f">Name<input type="text" name="name" required maxlength="40" value="${esc(g.name)}" autocomplete="off"></label><p class="hint">${n ? `On ${plural(n, 'shape')} now. A new colour changes ${n === 1 ? 'it' : 'them'} too.` : 'Nothing uses it now.'}</p>
    <div class="acts"><button class="btn sm" value="colour" formnovalidate>${ic('palette', 17)}Change its colour</button><button class="btn sm warn" value="del" formnovalidate>${ic('trash-2', 17)}Delete</button></div>`);
  if (!f) return;
  if (f.choice === 'del') { await removeObjects([id]); return toast(`${g.name} put in the trash. Shapes keep their colour`, { undo: true }); }
  const name = f.get('name').trim(); if (name && name !== g.name) await patch(id, { name });
  if (f.choice === 'colour') { if (!wide()) { pin(false); go('map'); } openPaint(id); drawDeck(); }
}
const groundButtons = now => grounds().map(g => `<button type="button" data-ground="${g.id}" aria-pressed="${!!now && sameLook(now, g) && (!now.gid || now.gid === g.id || !get(now.gid))}">${swatch(g)}<span>${esc(g.name)}</span></button>`).join('');

const safeLink = v => /^https?:\/\//i.test(v || '') ? v : v && /^[\w-]+(\.[\w-]+)+/.test(v) ? 'https://' + v : null;
const chipOf = (q, x = '', alias = '') => `<span class="chip"><button type="button" class="ct" data-go="${q.id}">${alias ? `${esc(alias)} <small>${named(q)}</small>` : named(q)}</button>${x}</span>`;

function propRow(o, p) {
  const v = valueOf(o, p), label = esc(p.name), own = !p.ro; let h;
  const relation = l => `<div class="chips">${l.slice(0, 24).map(plainOf).filter(Boolean).map(q => chipOf(q, own ? `<button type="button" data-unrel="${p.id}|${q.id}" aria-label="Remove ${esc(nameOf(q))}">${ic('x', 15)}</button>` : '')).join('')}${l.length > 24 ? `<span class="hint">and ${l.length - 24} more</span>` : ''}</div>`;
  switch (p.type) {
    case 'check': h = `<input type="checkbox" data-prop="${p.id}" ${v ? 'checked' : ''} aria-label="${label}">`; break;
    case 'rating': h = `<div class="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${n <= (v || 0) ? 'on' : ''}" data-star="${p.id}" data-n="${n}" aria-label="${n} of 5">${ic('star', 22)}</button>`).join('')}</div>`; break;
    case 'choice': case 'multi': h = `<button type="button" class="ev" data-ev="${p.id}" aria-label="Change ${label}">${cell(o, p) || '<span class="hint">Choose</span>'}</button>`; break;
    case 'relation': h = `${relation(v || [])}${own ? `<button type="button" class="ib" data-ev="${p.id}" aria-label="Choose ${label}" title="Choose">${ic('plus', 18)}</button>` : v.length ? '' : '<span class="stat hint">Nothing yet</span>'}`; break;
    case 'rollup': case 'formula': h = `<div class="stat">${cell(o, p) || '<span class="hint">Empty</span>'}</div>`; break;
    case 'link': { const u = safeLink(v); h = `<input type="url" data-prop="${p.id}" value="${esc(v || '')}" placeholder="https://" aria-label="${label}" style="flex:1">${u ? `<a class="ib" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="Open link">${ic('link')}</a>` : ''}`; break; }
    default: h = `<input type="${p.type === 'number' ? 'number' : p.type === 'date' ? 'date' : 'text'}" ${p.type === 'number' ? 'step="any"' : ''} data-prop="${p.id}" value="${esc(v ?? '')}" aria-label="${label}" ${p.unit ? 'style="flex:1"' : ''}>${p.unit ? `<span class="hint">${esc(p.unit)}</span>` : ''}`;
  }
  return `<div class="pr"><button type="button" class="k" data-editprop="${p.from || p.id}" title="Change or delete this property">${ic(iconOf(p), 17)}<span>${label}</span></button><div class="v">${h}</div></div>`;
}
const fixed = (icon, name, html) => `<div class="pr"><div class="k">${ic(icon, 17)}<span>${name}</span></div><div class="v">${html}</div></div>`;
const small = (act, icon, name, more = '') => `<button type="button" class="btn sm ${more}" data-do="${act}">${ic(icon, 17)}${name}</button>`;

function drawPanel() {
  const el = $('#panel'), o = openId && plainOf(openId); if (panelFor !== (o && o.id) || !o) hush(); // its page is closed, or shows something else
  $('#pin').setAttribute('aria-pressed', !!(o || pinned));
  if (!o) { if (pinned && view === 'map') return drawOverview(el); el.hidden = true; panelFor = null; return; }
  // never redraw a field somebody is typing in
  if (panelFor === o.id && el.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]),textarea')) { panelStale = true; return; }
  panelStale = false;
  const top = panelFor === o.id ? el.scrollTop : 0, photo = o.t === 'photo', film = photo && o.video, cat = o.t === 'cat', tag = o.t === 'tagland', val = !!o.val, entry = o.t === 'entry', sys = SYSTEM.has(o.id), kind = photo ? 'photo' : cat ? 'cat' : tag ? 'tagland' : entry ? o.db : null;
  const seenAs = photo && view === 'map' ? World.of(o.id) : [], lone = seenAs.find(v => !v.parent), W = World.id, inWorld = view === 'map' && W !== ROOT, cover = cat && coverOf(o);
  const defs = kind && !sys ? colsOf(kind).filter(p => !p.built).map(p => propRow(o, p)).join('') : '', pics = cat ? World.picsIn(o.id) : tag ? World.tag(o.tag)?.pics || [] : val ? o.val.pics : [];
  const up = cat ? World.path(o.id).slice(0, -1) : tag && o.cat ? World.path(o.cat) : [], crumbs = photo ? World.catsOf(o).map(c => `<button type="button" data-world="${c.id}">${esc(c.name)}</button>`).join('<span aria-hidden="true">,</span>') || 'Not in a category' : cat || tag ? up.map(p => `<button type="button" data-world="${p.id}">${esc(p.name)}</button>`).join('<span aria-hidden="true">›</span>') || (cat ? 'Main category' : 'Not in a category') : entry ? `<button type="button" data-db="${o.db}">${esc(dbName(o.db))}</button>` : esc(columnOf('photo', o.by)?.name || '');
  const tags = cat && !sys ? World.tags().filter(t => t.cat === o.id).map(t => World.tagObj(t.id)) : [];
  const running = panelFor === o.id && $('#bigvid', el), going = running && !running.paused; // a video that plays goes on playing
  el.innerHTML = `
  <div class="phead">
    <button type="button" class="ib" data-do="close" aria-label="Close">${ic('x')}</button>
    ${view === 'map' ? `<button type="button" class="ib" data-do="overview" aria-label="Show the list" title="Show the list">${ic('list')}</button>` : ''}
    <button type="button" class="oid" data-copy="${o.id}" title="Copy this ID">${o.id} ${ic('copy', 15)}</button>
    ${cat ? (view === 'map' && W === o.id ? '' : small('goin', 'log-in', 'Enter', 'pri')) : entry || val ? '' : small('locate', 'map-pin', 'Show')}
    ${sys || val ? '' : `<button type="button" class="ib" data-do="delete" aria-label="Delete">${ic('trash-2')}</button>`}
  </div>
  <div class="pbody">
    ${film ? filmBox(o) : photo ? `<button type="button" class="big" data-do="light" aria-label="Full size"><img alt="" id="bigimg" referrerpolicy="no-referrer" ${S.have.has(o.id) || linkOf(o) ? '' : 'hidden'}>${S.have.has(o.id) || linkOf(o) ? '' : '<div class="wait">This picture is still on its way from your other device.</div>'}</button>`
      : entry ? '' : cover ? `<button type="button" class="big cover" data-do="cover" aria-label="Change the cover">${thumb(cover)}<span>${ic('image', 17)}Change the cover</span></button>` : `<button type="button" class="ground" data-do="colourit" style="--k:${hueOf(o)}" aria-label="Change the colour"><span>${ic('palette', 17)}Change the colour</span></button>`}
    <div>${sys || val || !(cat || tag) ? '' : `<button type="button" class="icb" data-do="icon" aria-label="${o.icon ? 'Change the icon' : 'Add an icon'}" title="${o.icon ? 'Change the icon' : 'Add an icon'}">${o.icon ? mark(o.icon, 30) : ic('smile-plus', 20) + 'Add an icon'}</button>`}${sys || val ? `<h2 class="ptitle" style="padding:4px 0">${esc(o.name || World.nameOf(o.id))}</h2>` : `<textarea class="title" data-f="name" rows="1" aria-label="Name" placeholder="Name">${esc(tag ? o.name : o.name)}</textarea>`}<nav class="crumbs" aria-label="Where it is">${crumbs}</nav></div>
    ${photo || entry ? '' : `<div class="sec"><h3>My grounds</h3><div class="kinds">${groundButtons(o)}<button type="button" data-do="register">${ic('bookmark-plus', 22)}<span>Register this ground</span></button></div>${get(o.gid) && !sameLook(o, get(o.gid)) ? `<button type="button" class="btn sm" style="margin-top:8px" data-do="regupdate">${ic('refresh-cw', 17)}Save these changes to ${esc(get(o.gid).name)}</button>` : ''}</div>`}
    <div class="props">
      ${photo ? fixed('tag', 'Tags', `<div class="chips">${(o.tags || []).map((t, i) => `<span class="chip"><button type="button" class="ct" data-gotag="${tagId(tagKey(t))}" title="Show this tag">${mark(World.tag(tagKey(t))?.icon)}${esc(World.labelOf(t))}</button><button type="button" data-untag="${i}" aria-label="Remove ${esc(tagName(t))}">${ic('x', 15)}</button></span>`).join('')}</div>${small('picktags', 'tag', 'Choose tags')}`) + fixed('folder', 'Categories', `<div class="chips">${World.catsOf(o).map(c => (o.cats || []).includes(c.id) ? chipOf(c, `<button type="button" data-uncat="${c.id}" aria-label="Take out of ${esc(c.name)}">${ic('x', 15)}</button>`) : chipOf(c)).join('')}</div>${small('pickcats', 'folder', 'Choose')}`) + fixed('calendar', 'Date', `<input type="date" data-f="date" value="${esc(o.date || '')}" aria-label="Date">`) : ''}
      ${tag ? fixed('folder', 'Category', `${o.cat ? `<div class="chips">${chipOf(plainOf(o.cat))}</div>` : ''}${small('tagcat', 'folder', o.cat ? 'Change' : 'Choose a category')}${small('tocat', 'door-open', 'Turn into a category')}`) : ''}
      ${cat && !sys ? fixed('folder', 'Inside', `${o.parent && plainOf(o.parent) ? `<div class="chips">${chipOf(plainOf(o.parent))}</div>` : ''}${small('parent', 'folder', o.parent ? 'Change' : 'Put it in a category')}`) + fixed('tag', 'Its tags', `<div class="chips">${tags.map(t => chipOf(t, `<button type="button" data-uncatag="${t.id}" aria-label="Take ${esc(nameOf(t))} out">${ic('x', 15)}</button>`)).join('')}</div>${small('cattags', 'tag', 'Choose tags')}`) + fixed('boxes', 'Categories in it', `<div class="chips">${World.kidsOf(o.id).map(k => chipOf(k)).join('')}</div>${small('newsub', 'plus', 'New')}`) + fixed('arrow-up-right', 'Shortcuts', `<div class="chips">${World.linksOf(o.id).map(k => chipOf(plainOf(k), `<button type="button" class="only" data-callit="${k}" aria-label="Rename the shortcut ${esc(wayShown(o.id, k))}" title="Rename the shortcut">${ic('pencil-line', 15)}</button><button type="button" class="only" data-only="${k}" aria-pressed="${World.onlyOf(o.id).includes(k)}" aria-label="${esc(wayName(k))}: only pictures that are also in ${esc(o.name)}" title="Only pictures that are also in ${esc(o.name)}">${ic('list-filter', 15)}</button><button type="button" data-unlink="${k}" aria-label="Remove the shortcut to ${esc(wayName(k))}">${ic('x', 15)}</button>`, World.aliasOf(o.id, k))).join('')}</div>${small('links', 'arrow-up-right', 'Choose')}`) : ''}
      ${cat ? fixed('image', 'Cover', `${o.cover === 'none' ? '<span class="stat">Only its colour</span>' : ''}${small('cover', 'image', 'Choose')}${cover ? small('colourit', 'palette', 'Colour') : ''}`) : ''}
      ${defs}
      ${kind && !sys ? `<div>${small('newprop', 'plus', 'Add a property')}</div>` : ''}
    </div>
    ${val || sys ? '' : `${photo ? noteCards(o) : ''}<div class="sec"><h3>${photo ? 'Short note' : 'Note'}</h3><textarea data-f="note" aria-label="${photo ? 'Short note' : 'Note'}">${esc(o.note || '')}</textarea></div>`}
    ${photo ? `<div class="sec"><h3>Look on the canvas</h3>
      <div class="shapes">${shapeButtons(o.shape || 'round')}</div>
      ${edgeRow([o])}
      <div class="checks">
        <label><input type="checkbox" data-c="crop" ${o.fit === 'crop' ? 'checked' : ''}>When stretched, crop instead of distorting</label>
        ${lone && World.mode !== 'axes' ? `<label><input type="checkbox" data-c="back" ${lone.back ? 'checked' : ''}>Under everything else on this canvas</label>` : ''}
      </div>
      ${inWorld ? `<div class="acts" style="margin-top:6px">${seenAs.length && World.mode !== 'axes' ? small('arrangeit', 'move', 'Move, turn, stretch') : ''}${small('asback', 'image', World.record().bg?.pic === o.id ? 'Remove it as background' : 'Use as background here')}${realCat(W) ? small('ascover', 'door-open', `Cover of ${esc(World.nameOf(W))}`) : ''}</div>` : ''}</div>`
      : entry ? '' : `<div class="acts">${small('shapeit', 'blend', 'Edit the shape', 'pri')}${small('arrangeit', 'move', 'Move, turn, stretch')}${val || sys ? '' : small('add', 'image-plus', 'Add pictures')}</div>
      <div class="checks"><label><input type="checkbox" data-c="edge" ${hasEdge(o) ? 'checked' : ''}>Border around it</label>
        <label><input type="checkbox" data-c="nn" ${o.nn ? '' : 'checked'}>Show its name</label></div>`}
    ${pics.length ? `<div class="sec"><h3>${plural(pics.length, 'picture')}</h3><div class="minis">${pics.slice(-12).reverse().map(q => `<button type="button" data-go="${q.id}" aria-label="${esc(nameOf(q))}">${thumb(q)}</button>`).join('')}</div>
      ${val ? '' : `<button type="button" class="btn sm" style="margin-top:8px" ${tag ? `data-tagfolder="${esc(o.tag)}"` : `data-folder="${o.id === NONE ? 'bare' : o.id}"`}>${ic('folder', 17)}Open in the library</button>`}</div>` : ''}
    <p class="hint" ${tag || val || sys ? 'hidden' : ''}>Added ${new Date(o.added > 1 ? o.added : Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}${photo && o.iw ? `. ${film && o.dur ? clock(o.dur) + ', ' : ''}${o.iw} × ${o.ih} px${o.vbytes || o.bytes ? ', ' + size(o.vbytes || o.bytes) : ''}` : ''}${photo && /^https?:/i.test(o.link || o.src || '') ? `. ${o.link && !S.have.has(o.id) ? 'Shown from' : 'From'} <a href="${esc(o.link || o.src)}" target="_blank" rel="noopener noreferrer">${esc(siteOf(o.link || o.src))}</a>` : ''}</p>
  </div>`;
  el.hidden = false; hydrate(el); drawShapeIcons(el); fitTitle();
  if (film) { if (running && $('#bigvid', el)) { $('#bigvid', el).replaceWith(running); if (going) running.play().catch(() => { }); } else showFilm(o.id); } else if (photo && (S.have.has(o.id) || linkOf(o))) showBig(o.id);
  panelFor = o.id; el.scrollTop = top;
}
const fitTitle = () => { const t = $('.title'); if (t && !CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
// No sound from a video you no longer see: its page closed, it went to the trash, or you left the app.
function hush(end = true) { const v = $('#bigvid'); if (!v) return; v.pause(); if (end) { v.onerror = null; v.removeAttribute('src'); v.load(); v.removeAttribute('id'); } }
for (const n of ['visibilitychange', 'pagehide', 'freeze']) (n === 'pagehide' ? window : document).addEventListener(n, () => { if (n !== 'visibilitychange' || document.hidden) { hush(false); Film.pause(); } });
// the video on its page: to play, to fetch, or not reachable
let filmUrl = null;
// why a video that is not on this device cannot be fetched right now; empty when it can
const filmSay = o => !Sync.conf() ? 'This video is not on this device.' : o.vbytes > Sync.LIMIT ? `This video is ${size(o.vbytes)}. Videos over 100 MB stay on the device where you added them.` : !Sync.videoThere(o.id) ? Sync.state.mode === 'offline' ? 'You are offline. The video can be fetched later.' : 'This video is still being sent by your other device.' : Sync.videoComing(o.id) ? `On its way: ${Math.round(100 * Sync.videoDone(o.id))}%` : '';
function filmBox(o) {
  const still = thumb(o); if (S.have.has(o.id + '/v')) return `<div class="big film"><video id="bigvid" controls playsinline preload="metadata"></video></div>`;
  const say = filmSay(o);
  return `<div class="big film">${still}<div class="over">${say ? `<p>${say}</p>` : `<button type="button" class="btn pri" data-do="getfilm">${ic('hard-drive-download')}Get this video, ${size(o.vbytes)}</button>`}</div></div>`;
}
async function showFilm(id) {
  const v = $('#bigvid'); if (!v) return; const [row, still] = await Promise.all([dbGet('img', id + '/v'), thumbUrl(id)]); if (openId !== id || !row || !v.isConnected) return;
  if (filmUrl) URL.revokeObjectURL(filmUrl); filmUrl = URL.createObjectURL(row.full); if (still) v.poster = still; v.src = filmUrl; v.onerror = () => v.isConnected && toast('This browser cannot play this kind of video');
}
let bigFor = null, bigUrl = null;
async function showBig(id) {
  const link = !S.have.has(id) && linkOf(get(id));
  if (link) { if (bigUrl && bigFor !== id) URL.revokeObjectURL(bigUrl); bigUrl = link; bigFor = id; const i = $('#bigimg'); if (i) i.onerror = () => { i.hidden = true; if (!i.nextSibling) i.insertAdjacentHTML('afterend', `<div class="wait">${esc(siteOf(link))} is not showing this picture right now. It needs internet, or the website removed it.</div>`); }; }
  else if (bigFor !== id) { const row = await dbGet('img', id); if (openId !== id || !row) return; if (bigUrl) URL.revokeObjectURL(bigUrl); bigUrl = URL.createObjectURL(row.full); bigFor = id; }
  const i = $('#bigimg'); if (i) i.src = bigUrl;
}
const landButtons = now => `<div class="lands">${Object.entries(LANDS).map(([k, [n]]) => `<button type="button" data-land="${k}" aria-label="${n}" title="${n}" ${now ? `aria-pressed="${now === n}"` : ''}><canvas width="60" height="60" style="width:30px;height:30px" data-draw="${k}"></canvas></button>`).join('')}</div>`;
const newShape = () => { const v = World.record(ROOT).ps; return SHAPES[v] ? v : 'round'; }; // the shape new pictures start with: one choice for the whole app, kept with Home so your devices share it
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
  const o = plainOf(openId), t = e.target, d = t.dataset; if (!o) return;
  if (d.f === 'name' && o.t === 'tagland') return renameTag(o, t.value);
  if (d.f) { const v = d.f === 'name' ? t.value.replace(/\s+/g, ' ').trim() : t.value; if (d.f === 'name' && !v) { panelFor = null; return drawPanel(); } if (v !== (o[d.f] || '')) await patch(o.id, { [d.f]: v }); return; }
  if (d.c === 'back') { const v = World.of(o.id).find(v => !v.parent); return v && save([{ ...v, back: t.checked }]); }
  if (d.c) return patch(o.id, d.c === 'nn' ? { nn: !t.checked } : d.c === 'crop' ? { fit: t.checked ? 'crop' : 'stretch' } : { [d.c]: t.checked });
  if (d.prop) { const p = plainOf(d.prop); return saveProps([o.id], p.id, p.type === 'check' ? t.checked : p.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value.trim()); }
});

// ---- the white edge and the shadow of pictures -----------------------------------------
const edgeRow = l => { const e = Math.round(edgeOf(l[0]) * 200) / 2; return `<div class="edger"><label class="slide"><span>White edge</span><input type="range" data-ew min="0" max="25" step="0.5" value="${e}"><output>${e ? e + '%' : 'None'}</output></label><label class="ck"><input type="checkbox" data-sh ${l.every(shadowOf) ? 'checked' : ''}>Shadow on the background</label></div>`; };
function wireEdge(box, refs) {
  box.addEventListener('input', e => { if (!('ew' in e.target.dataset)) return; const v = +e.target.value; e.target.nextElementSibling.textContent = v ? v + '%' : 'None'; MapView.tryEdge({ refs: new Set(refs()), ew: v / 100 }); });
  box.addEventListener('change', e => { const d = e.target.dataset, l = refs().map(plainOf).filter(Boolean);
    if ('ew' in d) { const v = +e.target.value; MapView.tryEdge(null); save(l.map(o => ({ ...o, edge: v > 0, ew: v / 100, sh: shadowOf(o) }))); } // the shadow stays as it was: that is a choice of its own
    if ('sh' in d) save(l.map(o => ({ ...o, sh: e.target.checked }))); });
}
wireEdge(panel, () => [openId]);

// ---- deleting -------------------------------------------------------------------
// Taking a tag off does not take the picture out of the category of that tag: it is put there directly.
const keepCat = (o, tags) => { const gone = (o.tags || []).filter(t => !tags.some(x => tagKey(x) === tagKey(t))).map(t => World.tag(tagKey(t))?.cat).filter(realCat); return { ...o, tags, cats: [...new Set([...(o.cats || []), ...gone])] }; };
const cutTag = (o, key) => keepCat(o, (o.tags || []).filter(t => tagKey(t) !== key)); // its spot is remembered, in case the tag comes back
async function deleteThings(ids) {
  ids = [...new Set(ids)]; const seen = ids.filter(isSeen).map(get).filter(Boolean), tags = ids.filter(isTag).map(World.tagObj).filter(Boolean), cats = ids.filter(realCat).map(plainOf), rest = ids.filter(id => !isSeen(id) && !isTag(id) && !isCat(id) && !isVal(id) && plainOf(id));
  if (!seen.length && !tags.length && !cats.length && !rest.length) { if (ids.length) toast(isVal(ids[0]) ? 'This shape comes from a property. Change the property, or arrange the canvas another way' : 'This one always stays'); return false; }
  const next = new Map(), now = id => next.get(id) || plainOf(id), edit = (id, fn) => next.set(id, fn(now(id))), words = []; let bin = false;
  if (tags.length) {
    const pics = new Set(tags.flatMap(t => (World.tag(t.tag)?.pics || []).map(p => p.id))), names = tags.map(nameOf).join(', '), one = tags.length === 1, inCat = tags.some(t => t.cat); let c = 'all';
    if (pics.size || inCat) c = await choose(`Delete ${esc(names)}?`, [inCat && ['out', 'folder', `Only take ${one ? 'it' : 'them'} out of the category`, `The tag${one ? '' : 's'} still exist${one ? 's' : ''}, and the pictures stay in the category.`], ['all', 'trash-2', `Delete the tag${one ? '' : 's'}`, pics.size ? `${plural(pics.size, 'picture')} will lose ${one ? 'this tag' : 'these tags'}. The pictures stay in their category.` : 'No picture uses it.']]); if (!c) return false;
    if (c === 'out') { for (const t of tags) { if (realCat(t.cat)) for (const p of World.tag(t.tag)?.pics || []) edit(p.id, o => ({ ...o, cats: [...new Set([...(o.cats || []), t.cat])] })); next.set(t.id, { ...t, cat: null, made: true }); } words.push(`${names} taken out`); }
    else { for (const t of tags) { const on = World.tag(t.tag)?.pics || []; for (const p of on) edit(p.id, o => cutTag(o, t.tag)); next.set(t.id, binned(t, { pics: on.map(p => p.id) })); } bin = true; words.push(names); }
  }
  if (cats.length) { // tags, pictures and subcategories move one level up
    const gone = new Set(cats.map(c => c.id)), names = cats.map(nameOf).join(', '), upOf = id => { let p = plainOf(id)?.parent || null; while (p && gone.has(p)) p = plainOf(p)?.parent || null; return p && plainOf(p) ? p : null; }, n = cats.reduce((a, c) => a + World.kidsOf(c.id).length + World.tags().filter(t => t.cat === c.id).length + World.data().pics.filter(o => (o.cats || []).includes(c.id)).length, 0);
    if (n) { const up = upOf(cats[0].id); if (!await ask(`Delete ${esc(names)}?`, `<p>Its tags, its pictures and the categories in it stay. They move ${up ? `to ${esc(World.nameOf(up))}` : 'one level up'}.</p>`, 'Delete it', { danger: true })) return false; }
    for (const c of cats) {
      const up = upOf(c.id), kids = [], mine = [], pics = [];
      for (const k of World.kidsOf(c.id)) if (!gone.has(k.id)) { kids.push([k.id, up]); edit(k.id, o => ({ ...o, parent: up })); }
      for (const t of World.tags()) if (t.cat === c.id) { mine.push([t.id, up]); edit(t.id, o => o.del ? o : { ...o, cat: up, made: true }); }
      for (const p of World.data().pics) if ((p.cats || []).includes(c.id)) { pics.push(p.id); edit(p.id, o => ({ ...o, cats: [...new Set([...o.cats.filter(x => x !== c.id), ...(up ? [up] : [])])] })); }
      next.set(c.id, binned(c, { kids, tags: mine, pics }));
    }
    bin = true; words.push(names);
  }
  if (seen.length) {
    const refs = [...new Set(seen.map(v => v.ref))], one = refs.length === 1, what = one ? nameOf(seen[0]) : plural(refs.length, 'picture'), on = seen.filter(v => get(v.parent)?.tag), names = [...new Set(on.map(v => get(v.parent).name))].join(', '), sub = realCat(World.id) ? World.sub(World.id) : new Set(), direct = refs.filter(id => (plainOf(id).cats || []).some(c => sub.has(c)));
    const c = on.length || direct.length ? await choose(`Delete ${esc(what)}?`, [on.length && ['untag', 'tag', `Only take off the tag ${esc(names)}`, `${one ? 'The picture stays' : 'The pictures stay'} everywhere else.`], !on.length && direct.length && ['uncat', 'folder', `Only take ${one ? 'it' : 'them'} out of ${esc(World.nameOf(World.id))}`, 'It stays in your library.'], ['all', 'trash-2', `Put ${one ? 'the picture' : 'the pictures'} in the trash`, `${one ? 'It disappears' : 'They disappear'} from every canvas.`]]) : 'all'; if (!c) return false;
    if (c === 'all') { for (const id of refs) next.set(id, binned(now(id))); bin = true; words.push(what); }
    else { if (c === 'untag') for (const v of on) edit(v.ref, o => cutTag(o, get(v.parent).tag)); else for (const id of direct) edit(id, o => ({ ...o, cats: o.cats.filter(x => !sub.has(x)) })); words.push(c === 'untag' ? `${names} taken off ${what}` : `${what} taken out`); }
  }
  for (const id of rest) { next.set(id, binned(plainOf(id))); bin = true; words.push(nameOf(plainOf(id))); }
  const list = [...next.values()], heads = list.filter(o => o.del); if (heads.length > 1) { const b = heads[0].bin.b; for (const o of heads) o.bin.b = b; } // they come back together
  MapView.setMode('explore'); const left = next.get(openId)?.del; await save(list); if (left && openId) go(view, null, folder);
  toast(`${words.length > 2 ? words.length + ' things' : words.join(' and ')}${bin ? ' put in the trash' : ''}`, { undo: true }); return true;
}
const deleteOpen = () => deleteThings([openId]);

async function renameTag(o, value) { // the pictures keep the same tag; only the name you see changes
  const name = parseTags(value)[0]; if (!name || name === o.name) { panelFor = null; return drawPanel(); }
  const twin = World.tags().find(t => t.id !== o.id && fold(t.name) === fold(name));
  if (twin) {
    const c = await choose(`There is already a tag ${esc(twin.label)}`, [['join', 'boxes', 'Join them', `The pictures of ${esc(o.name)} get the tag ${esc(twin.name)}.`], ['keep', 'tag', 'Keep both', 'Same name, two separate tags.']]); if (!c) { panelFor = null; return drawPanel(); }
    if (c === 'join') { const pics = World.tag(o.tag)?.pics || []; await save([...pics.map(p => ({ ...p, tags: World.swapTag(p.tags, o.tag, twin.word) })), tomb(o)]); toast(`${o.name} joined ${twin.name}`, { undo: true }); return openPage(twin.id); }
  }
  await save([{ ...o, name }]); toast(`Renamed to ${name}`, { undo: true });
}

function lightbox() {
  const d = $('#light'); if (!bigUrl || bigFor !== openId) return; const o = get(openId);
  d.innerHTML = `<img src="${esc(bigUrl)}" alt="${esc(nameOf(o))}" referrerpolicy="no-referrer"><div class="tb"><a class="ib" href="${esc(bigUrl)}" ${bigUrl.startsWith('blob:') ? '' : 'target="_blank" rel="noopener noreferrer"'} download="${slug(nameOf(o))}.${o.ext || 'jpg'}" aria-label="Save this picture">${ic('download')}</a><button type="button" class="ib" aria-label="Close" data-x>${ic('x')}</button></div>`;
  d.onclick = e => { if (!e.target.closest('a')) d.close(); }; d.showModal();
}

// ---- the library ------------------------------------------------------------
let sort = setting.get('sort', 'new'), text = '', onTags = [], limit = 180, picking = false;
const picked = new Set();
const hayOf = o => fold([o.id, nameOf(o), o.note, noteText(o.id), ...(o.tags || []).map(World.labelOf), ...World.catsOf(o).flatMap(c => World.path(c.id)).map(c => c.name), ...columnsOf('photo').filter(p => !p.built).map(p => plainText(valueOf(o, p), p))].join(' '));
function libraryList() {
  const l = folder === 'all' ? World.data().pics : folder === 'bare' ? World.picsIn(NONE) : folder === 'untagged' ? World.data().pics.filter(o => !(o.tags || []).length) : folder === 'videos' ? World.data().pics.filter(o => o.video) : World.picsIn(folder), words = fold(text).split(/\s+/).filter(Boolean);
  const by = { new: (a, b) => b.added - a.added, old: (a, b) => a.added - b.added, name: (a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }), date: (a, b) => (b.date || '').localeCompare(a.date || '') };
  return l.filter(o => onTags.every(t => (o.tags || []).some(x => tagKey(x) === t)) && (!words.length || (h => words.every(w => h.includes(w)))(hayOf(o)))).sort(by[sort] || by.new);
}
// ---- the trash ----------------------------------------------------------------
const BIN = { photo: 'Picture', asset: 'Uploaded cover or background', note: 'Note', cat: 'Category', ground: 'Registered ground', prop: 'Property', db: 'Database', entry: 'Entry', place: 'Place from before version 12. Restored, it becomes a category' };
function trashPage() {
  const groups = new Map(); for (const o of inBin()) (groups.get(o.bin.b) || groups.set(o.bin.b, []).get(o.bin.b)).push(o);
  const rows = [...groups].sort((a, b) => b[1][0].bin.at - a[1][0].bin.at), bytes = inBin().reduce((n, o) => n + (o.bytes || 0), 0);
  const row = ([b, l]) => {
    const o = l.find(x => b.startsWith(x.id + '.')) || l[0], rest = l.filter(x => x !== o), p = rest.filter(x => x.t === 'photo').length, q = rest.length - p;
    const what = o.video ? 'Video' : o.t === 'tagland' ? o.bin.pics?.length ? `Tag, from ${plural(o.bin.pics.length, 'picture')}` : 'Tag' : BIN[o.t] || '', also = [p && plural(p, 'picture'), q && plural(q, 'other thing')].filter(Boolean).join(' and ');
    return `<li class="binrow">${['prop', 'db', 'note'].includes(o.t) ? `<span class="sw" style="display:grid;place-items:center;--k:var(--soft);--k2:var(--soft)">${ic(o.t === 'db' ? 'table-2' : o.t === 'note' ? 'notebook-pen' : iconOf(o))}</span>` : (o.t === 'asset' ? thumb(o) : face(o))}
      <span class="bt"><b>${esc(tagName(o.name) || o.form || 'Untitled')}</b><small>${what}${also ? `, with ${also}` : ''}. ${new Date(o.bin.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></span>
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
  const el = $('#v-library'), all = World.data().pics; if (!['all', 'bare', 'untagged', 'videos', 'trash'].includes(folder) && !realCat(folder)) folder = 'all';
  const f = realCat(folder) ? plainOf(folder) : null, bare = World.picsIn(NONE).length, plain = all.filter(o => !(o.tags || []).length).length, films = all.filter(o => o.video).length, count = c => World.picsIn(c.id).length;
  const title = f ? nameOf(f) : { all: films ? 'All pictures and videos' : 'All pictures', bare: 'Not in a category', untagged: 'Without a tag', videos: 'Videos' }[folder], subs = f ? World.kidsOf(f.id) : folder === 'all' ? World.kidsOf(null) : [], icon = i => `<span class="sw ics">${ic(i)}</span>`;
  const old = $('.lib', el), top = old && el.dataset.f === folder ? old.scrollTop : 0, cur = document.activeElement?.id === 'lq' && document.activeElement.selectionStart;
  const sideBtn = (id, pic, name, c, d = 0) => `<button type="button" data-folder="${id}" style="--d:${d}" ${folder === id ? 'aria-current="true"' : ''}>${pic}<span>${name}</span><small>${c || ''}</small></button>`;
  const cats = catTree().map(([c, d]) => ({ id: c.id, name: c.name, d, c })), sideHead = cats.some(i => i.d) ? `<div class="foldhead"><b>Categories</b>${foldAllBtn(cats)}</div>` : '', sideTop = $('.side', el)?.scrollTop || 0;
  const trash = new Set(inBin().map(o => o.bin.b)).size, side = `<nav class="side" aria-label="Folders">${sideBtn('all', ic('images'), 'All pictures', all.length)}${bare ? sideBtn('bare', ic('inbox'), 'Not in a category', bare) : ''}${plain ? sideBtn('untagged', ic('tag'), 'Without a tag', plain) : ''}${films ? sideBtn('videos', ic('clapperboard'), 'Videos', films) : ''}<hr>
    ${sideHead}${foldRows(cats).map(i => `<div class="siderow${i.inside.includes(folder) ? ' holds' : ''}" style="--d:${i.d}">${foldBtn(i, i.name)}${sideBtn(i.id, swatch(i.c), esc(nameOf(i.c)), count(i.c))}</div>`).join('')}<hr>${sideBtn('trash', ic('trash-2'), 'Trash', trash)}</nav>`;
  if (folder === 'trash') { el.innerHTML = side + `<div class="lib">${trashPage()}</div>`; el.dataset.f = folder; $('.lib', el).scrollTop = top; $('.side', el).scrollTop = sideTop; return hydrate(el); }
  const list = libraryList(), shown = list.slice(0, limit), state = o => picking ? `aria-pressed="${picked.has(o.id)}"` : openId === o.id ? 'aria-current="true"' : '', at = new Set((folder === 'all' ? all : f ? World.picsIn(folder) : list).flatMap(o => (o.tags || []).map(tagKey)));
  const tags = World.tags().filter(t => at.has(t.tag) || onTags.includes(t.tag)).sort((a, b) => b.pics.length - a.pics.length || a.name.localeCompare(b.name)), fold1 = (id, pic, b, s) => `<button type="button" data-folder="${id}">${pic}<span><b>${b}</b><small>${s}</small></span></button>`;
  el.innerHTML = `${side}
  <div class="lib">
    ${folder !== 'all' ? `<nav class="crumbs"><button type="button" data-folder="all">Library</button>${f ? World.path(f.id).slice(0, -1).map(p => `<span>›</span><button type="button" data-folder="${p.id}">${esc(nameOf(p))}</button>`).join('') : ''}</nav>` : ''}
    <div class="head"><h2>${f ? named(f, 26) : esc(title)}</h2><span class="hint">${countOf(list.map(o => o.video)) || '0 pictures'}</span>
      ${f ? `<button type="button" class="btn sm" data-world="${f.id}">${ic('log-in', 17)}Enter</button>` : ''}
      <button type="button" class="btn sm" data-do="pick" aria-pressed="${picking}">${picking ? 'Done' : 'Select'}</button></div>
    ${subs.length || (folder === 'all' && (bare || trash || films)) ? `<div class="folders">${subs.map(c => fold1(c.id, face(c), faceName(c), plural(count(c), 'picture'))).join('')}${folder === 'all' && bare && subs.length ? fold1('bare', icon('inbox'), 'Not in a category', plural(bare, 'picture')) : ''}${folder === 'all' && films ? fold1('videos', icon('clapperboard'), 'Videos', plural(films, 'video')) : ''}${folder === 'all' && trash ? fold1('trash', icon('trash-2'), 'Trash', plural(trash, 'thing')) : ''}</div>` : ''}
    <div class="tools"><input type="search" id="lq" placeholder="Search names, tags, notes, properties" aria-label="Search" value="${esc(text)}">
      <select id="lsort" aria-label="Sort">${Object.entries({ new: 'Newest first', old: 'Oldest first', name: 'By name', date: 'By date taken' }).map(([k, v]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    ${tags.length ? `<div class="tagrow">${tags.filter((t, i) => i < 40 || onTags.includes(t.tag)).map(t => `<button type="button" class="tagb" data-tag="${esc(t.tag)}" aria-pressed="${onTags.includes(t.tag)}">${mark(t.icon)}${esc(t.label)}<small>${t.pics.length}</small></button>`).join('')}</div>` : ''}
    ${!list.length ? `<div class="empty">${all.length ? '<p>Nothing matches here.</p>' : '<p>No pictures yet. Upload some, use a URL, or drop them anywhere in this window.</p>'}${all.length ? '' : `<button type="button" class="btn hot" data-do="add">${ic('image-plus')}Add pictures</button>`}</div>`
      : `<div class="grid">${shown.map(o => `<button type="button" class="card" data-pic="${o.id}" ${state(o)}>${thumb(o)}${o.video ? PLAY : ''}${picking ? `<span class="tick">${ic('check', 17)}</span>` : ''}<b>${esc(nameOf(o))}</b><small>${esc((o.tags || []).map(tagName).join(', ') || World.catsOf(o).map(c => c.name).join(', ')) || '&nbsp;'}</small></button>`).join('')}</div>`}
    ${list.length > limit ? `<div class="empty"><button type="button" class="btn" data-do="more">Show more</button></div>` : ''}
  </div>
  ${picking ? `<div class="bulk"><b>${picked.size} selected</b><button type="button" class="btn sm" data-bulk="all">All</button>${picked.size ? `<button type="button" class="btn sm" data-bulk="tag">${ic('tag', 17)}Tag</button><button type="button" class="btn sm" data-bulk="cat">${ic('folder', 17)}Category</button><button type="button" class="btn sm" data-bulk="prop">${ic('sliders-horizontal', 17)}Property</button><button type="button" class="btn sm warn" data-bulk="del">${ic('trash-2', 17)}Delete</button>` : ''}</div>` : ''}`;
  el.dataset.f = folder; $('.lib', el).scrollTop = top; $('.side', el).scrollTop = sideTop; hydrate(el);
  if (cur !== false) { const q = $('#lq'); q.focus(); q.setSelectionRange(cur, cur); }
}
// ---- the list of tags, under their categories -------------------------------------
let tagText = '', tagSort = setting.get('tagsort', 'name'), tagPicking = false;
const tagsPicked = new Set();
function drawTagList() {
  const el = $('#v-taglist'), old = $('.lib', el), top = old ? old.scrollTop : 0, cur = document.activeElement?.id === 'tq' && document.activeElement.selectionStart, all = World.tags(), tree = catTree(), q = fold(tagText.trim());
  const order = l => l.sort((a, b) => tagSort === 'most' && b.pics.length - a.pics.length || a.name.localeCompare(b.name, undefined, { numeric: true })), fits = t => fold(t.name).includes(q), ib = (d, i, n) => `<button type="button" class="ib" ${d} aria-label="${n}" title="${n}">${ic(i)}</button>`;
  for (const id of tagsPicked) if (!all.some(t => t.id === id)) tagsPicked.delete(id);
  const names = parseTags(tagText).filter(n => !all.some(t => fold(t.name) === fold(n))); // typed names that do not exist yet
  const row = t => `<li class="binrow"><button type="button" class="tl" ${tagPicking ? `data-pickrow="${t.id}" aria-pressed="${tagsPicked.has(t.id)}"` : `data-tagfolder="${esc(t.tag)}"`}>${tagPicking ? `<span class="tickb ${tagsPicked.has(t.id) ? 'on' : ''}">${tagsPicked.has(t.id) ? ic('check', 15) : ''}</span>` : ''}${swatch({ id: t.id, color: t.color, op: t.st?.op, icon: t.icon })}<span class="bt"><b>${esc(t.name)}</b><small>${plural(t.pics.length, 'picture')}</small></span><span class="few" aria-hidden="true">${t.pics.slice(-4).reverse().map(thumb).join('')}</span></button>
      ${tagPicking ? '' : ib(`data-tagcat="${t.id}"`, 'folder', `Category of ${esc(t.name)}`) + ib(`data-see="${t.id}"`, 'map-pin', `Show ${esc(t.name)} on its canvas`) + ib(`data-tagdel="${t.id}"`, 'trash-2', `Delete ${esc(t.name)}`)}</li>`;
  const mineOf = id => all.filter(t => t.cat === id), keep = new Set(tree.filter(([c]) => fold(c.name).includes(q) || mineOf(c.id).some(fits)).flatMap(([c]) => World.path(c.id).map(p => p.id)));
  const secs = tree.filter(([c]) => keep.has(c.id)).map(([c, d]) => ({ id: c.id, d, c })), has = new Map(secs.map((i, n) => [i.id, (secs[n + 1]?.d || 0) > i.d || mineOf(i.id).length > 0])); let hide = null;
  const groups = secs.filter(i => { if (!q && hide && i.d > hide.d) return false; hide = !q && shut.has(i.id) && has.get(i.id) ? i : null; return true; }).map(({ c, d }) => { const no = !q && has.get(c.id) && shut.has(c.id); const mine = mineOf(c.id), l = order(fold(c.name).includes(q) ? mine : mine.filter(fits)); return `<section class="tagset" style="--d:${d}"><div class="binrow seth">${q ? '' : foldBtn({ id: c.id, kids: has.get(c.id), shut: no }, c.name)}<button type="button" class="tl" data-world="${c.id}" aria-label="Enter ${esc(c.name)}">${face(c)}<span class="bt"><b>${faceName(c)}</b><small>${mine.length ? plural(mine.length, 'tag') + ', ' : ''}${plural(World.picsIn(c.id).length, 'picture')}</small></span></button>${ib(`data-newin="${c.id}"`, 'plus', `New tag in ${esc(c.name)}`)}${ib(`data-cattags="${c.id}"`, 'list-checks', `Choose the tags of ${esc(c.name)}`)}${ib(`data-page="${c.id}"`, 'pencil-line', `Change ${esc(c.name)}`)}</div>${l.length && !no ? `<ul class="binlist taglist">${l.map(row).join('')}</ul>` : ''}</section>`; }).join('');
  const alone = order(all.filter(t => !t.cat).filter(fits));
  el.innerHTML = `<div class="lib"><div class="head"><h2>Tags</h2><span class="hint">${all.length ? plural(all.length, 'tag') : ''}</span><button type="button" class="btn sm pri" data-do="newtag">${ic('plus', 17)}New tag</button><button type="button" class="btn sm" data-do="newcat">${ic('folder', 17)}New category</button>${all.length ? `<button type="button" class="btn sm" data-do="picktagrows" aria-pressed="${tagPicking}">${tagPicking ? 'Done' : 'Select'}</button>` : ''}${secs.length && !q ? (a => `<button type="button" class="foldall" data-foldall="${a ? 'open' : 'shut'}">${ic(a ? 'chevrons-up-down' : 'chevrons-down-up', 17)}${a ? 'Open all' : 'Close all'}</button>`)(secs.filter(i => has.get(i.id)).every(i => shut.has(i.id))) : ''}</div>
    ${`<div class="tools"><input type="search" id="tq" placeholder="Find or create a tag" aria-label="Find or create a tag" autocomplete="off" enterkeyhint="done" value="${esc(tagText)}"><select id="tsort" aria-label="Sort">${Object.entries({ name: 'By name', most: 'Most pictures first' }).map(([k, v]) => `<option value="${k}" ${tagSort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`}
    ${names.length ? `<button type="button" class="newt" data-do="maketags">${ic('plus', 17)}<span>Create ${esc(names.join(', '))}</span></button>` : ''}
    ${groups}${alone.length ? `${tree.length ? '<h3 class="aloneh">Not in a category</h3>' : ''}<ul class="binlist taglist">${alone.map(row).join('')}</ul>` : ''}
    ${(all.length || tree.length) && !groups && !alone.length && !names.length ? '<div class="empty"><p>Nothing matches.</p></div>' : ''}${all.length || tree.length || names.length ? '' : `<div class="empty">${ic('tag', 34)}<p>No tags yet. Type a name above to create your first one.</p></div>`}</div>
  ${tagPicking ? `<div class="bulk"><b>${tagsPicked.size} selected</b><button type="button" class="btn sm" data-do="alltagrows">All</button>${tagsPicked.size ? `<button type="button" class="btn sm" data-do="cattagrows">${ic('folder', 17)}Category</button><button type="button" class="btn sm" data-do="tocatrows">${ic('door-open', 17)}To folder</button><button type="button" class="btn sm warn" data-do="deltagrows">${ic('trash-2', 17)}Delete</button>` : ''}</div>` : ''}`;
  $('.lib', el).scrollTop = top; hydrate(el);
  if (cur !== false) { const i = $('#tq'); if (i) { i.focus(); i.setSelectionRange(cur, cur); } }
}
$('#v-taglist').addEventListener('input', e => { if (e.target.id === 'tq') { tagText = e.target.value; drawTagList(); } });
$('#v-taglist').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tq') { e.preventDefault(); makeTyped(); } });
async function makeTyped() { // several names at once, separated by commas
  const names = parseTags(tagText).filter(n => !World.tags().some(t => fold(t.name) === fold(n))); if (!names.length) return;
  await save(names.map(n => tagRecord(wordFor(n), null))); tagText = ''; drawTagList(); toast(`${names.join(', ')} created`, { undo: true });
}
const tagRows = () => $$('#v-taglist [data-pickrow]').map(b => b.dataset.pickrow); // the ones you see now
$('#v-taglist').addEventListener('change', e => { if (e.target.id === 'tsort') { setting.set('tagsort', tagSort = e.target.value); drawTagList(); } });

const lib = $('#v-library');
lib.addEventListener('input', e => { if (e.target.id === 'lq') { text = e.target.value; limit = 180; drawLibrary(); } });
lib.addEventListener('change', e => { if (e.target.id === 'lsort') { setting.set('sort', sort = e.target.value); drawLibrary(); } });
lib.addEventListener('click', async e => {
  const b = e.target.closest('[data-pic],[data-tag],[data-bulk]'); if (!b) return;
  if (b.dataset.pic) { if (!picking) return openPage(b.dataset.pic); picked.has(b.dataset.pic) ? picked.delete(b.dataset.pic) : picked.add(b.dataset.pic); return drawLibrary(); }
  if (b.dataset.tag) { const t = b.dataset.tag; onTags = onTags.includes(t) ? onTags.filter(x => x !== t) : [...onTags, t]; limit = 180; return drawLibrary(); }
  const ids = [...picked].filter(plainOf), what = b.dataset.bulk, n = plural(ids.length, 'picture');
  if (what === 'all') { const l = libraryList(), every = l.every(o => picked.has(o.id)); l.forEach(o => every ? picked.delete(o.id) : picked.add(o.id)); return drawLibrary(); }
  if (what === 'tag') return void addTags(ids); if (what === 'cat') return void pickCats(ids.map(plainOf));
  if (what === 'del') { await removeObjects(ids, ids[0]); picked.clear(); toast(`${n} put in the trash`, { undo: true }); }
  if (what === 'prop') { const r = await pickFrom(`Set a property on ${n}`, propsOf('photo').filter(p => !['rollup', 'formula'].includes(p.type)).map(p => ({ id: p.id, name: p.name, icon: ic(iconOf(p), 18) })), [], { one: true, create: true, ok: 'Next', hint: 'Type a new name to make a new property.' }); if (!r) return; const id = r.made[0] ? await propWindow(null, 'photo', { name: r.made[0] }) : r.ids[0], p = id && S.objs.get(id); if (p) await editValue(ids, p); }
});

// ---- around the canvas: selection bar, search --------------------------------
let shapesOpen = false, edgeOpen = false, newKind = 'cat';
wireEdge($('#selbar'), () => selRefs());
const kindHere = () => World.id === ROOT ? 'cat' : SYSTEM.has(World.id) || World.all ? 'tag' : newKind;
function drawDeck() {
  Film.bar();
  const m = MapView.mode, ids = MapView.sels, o = ids.length === 1 && get(ids[0]), n = ids.length, bar = $('#selbar'), modes = $('.modes');
  $$('button', modes).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  if (Array.isArray(painting)) { // the colour window follows what is picked up
    const l = ids.filter(id => get(id)?.t === 'place'); if (m !== 'arrange' || !l.length || l.length !== n) painting = false; else if (l.join() !== painting.join()) openPaint(l);
  }
  if (m === 'draw') $('#notags').hidden = true;
  $('#paint').hidden = !painting; if (painting) { bar.hidden = modes.hidden = true; return; }
  if (m === 'shape') return drawShapeBar(bar, modes);
  bar.classList.remove('shaper'); bar.hidden = m === 'explore'; modes.hidden = m === 'arrange' && (n > 0 || MapView.several);
  bar.classList.toggle('big2', modes.hidden); bar.classList.toggle('inserter', m === 'draw');
  if (m === 'draw') { const k = kindHere(); bar.innerHTML = `${(realCat(World.id) && !World.all) || World.id === ROOT ? `<div class="seg" role="group" aria-label="What to make">${[['cat', 'folder', 'Category'], World.id !== ROOT && ['tag', 'tag', 'Tag'], ['link', 'arrow-up-right', 'Shortcut']].filter(Boolean).map(([v, i, t]) => `<button type="button" data-newkind="${v}" aria-pressed="${k === v}">${ic(i, 17)}${t}</button>`).join('')}</div>` : ''}<p>Tap a shape for your new ${k === 'cat' ? 'category' : 'tag'}, or draw your own outline with one finger.</p>${landButtons()}`; }
  else if (!modes.hidden) bar.innerHTML = '<p>Tap anything, or draw a loop around several. Two fingers move the canvas.</p>';
  else {
    const named = n === 1 && ids[0].startsWith('N:') && get(ids[0].slice(2)), all = fn => n > 0 && !named && ids.every(id => fn(get(id))), pics = all(x => x.t === 'photo'), lands = all(x => x.t === 'place'), tags = all(x => x.tag && x.group), doors = all(x => x.portal), lock = !named && MapView.locked, v = MapView.measure() || { size: 100, angle: 0 };
    const t = (act, icon, name, on, full = name) => `<button type="button" class="tool" data-do="${act}" aria-label="${full}" title="${full}" ${on == null ? '' : `aria-pressed="${on}"`}>${ic(icon)}<span>${name}</span></button>`, fixedSpot = World.mode === 'axes';
    const first = lock ? `<span class="ttl">${fixedSpot ? 'Placed by its properties' : 'Locked'}</span>` : n ? `<button type="button" class="ib" data-step="-1" aria-label="Smaller" title="Smaller">${ic('minus')}</button><button type="button" class="val" data-do="typesize" id="szv" aria-label="Type a size">${v.size}%</button><button type="button" class="ib" data-step="1" aria-label="Bigger" title="Bigger">${ic('plus')}</button><button type="button" class="val" data-do="typeangle" id="angv" aria-label="Type an angle">${v.angle}°</button>` : '<p>Tap everything you want.</p>';
    const also = pics && o ? World.of(o.ref).filter(q => q.id !== o.id && q.parent) : [], solo = pics && ids.some(id => get(id).solo);
    const list = named ? [get(ids[0].slice(2))?.link && t('callsel', 'pencil-line', 'Rename', null, 'Rename the shortcut'), t('namereset', 'refresh-cw', 'Reset', null, 'Put the name back'), t('delsel', 'trash-2', 'Hide', null, 'Hide the name')].filter(Boolean)
      : lock ? [fixedSpot ? null : t('lock', 'lock', 'Unlock'), pics && t('shapes', 'shapes', 'Shape', null, 'Change the shape'), pics && t('tagsel', 'tag', 'Add tag', null, 'Add a tag')].filter(Boolean)
      : [t('several', 'list-checks', 'Several', MapView.several, 'Pick several things'), ...(!n ? [] : [
        doors && o && t('goinsel', 'log-in', 'Enter'), lands && t('colour', 'palette', 'Colour'), lands && o && !o.toTag && t('shapesel', 'blend', 'Shape', null, 'Edit the shape'), doors && o && !o.toTag && t('coversel', 'image', 'Cover', null, 'Choose its cover'), tags && t('catsel', 'folder', 'Category', null, 'Choose the category'), tags && t('tocatsel', 'door-open', 'To folder', null, 'Turn into a category'), tags && World.mode === 'tags' && !World.lens && t('ungroup', 'layout-grid', 'Take apart', null, 'Let its pictures stand alone'), (tags || doors) && !ids.includes(NONE) && t('iconsel', 'smile-plus', 'Icon', null, 'Choose an icon or an emoji'), lands && o && !o.toTag && !(o.nn && o.name) && t('nameit', 'type', 'Name', null, 'Pick up its name'),
        pics && t('shapes', 'shapes', 'Shape', null, 'Change the shape'), pics && t('edge', 'frame', 'Edge', null, 'White edge and shadow'), pics && t('tagsel', 'tag', 'Add tag', null, 'Add a tag'), solo && t('regroup', 'corner-down-right', 'Put back', null, 'Back on the shape of its tag'), o && o.link && t('callsel', 'pencil-line', 'Rename', null, 'Rename the shortcut'), World.id !== ROOT && all(x => x.link) && t('onlysel', 'list-filter', 'Filter', ids.every(id => get(id).only), `Only pictures that are also in ${esc(World.nameOf(World.id))}`), !ids.some(id => get(id)?.toTag) && t('fliph', 'flip-vertical-2', 'Mirror', null, 'Mirror left to right'), !ids.some(id => get(id)?.toTag) && t('flipv', 'flip-horizontal-2', 'Flip', null, 'Flip upside down'), pics && t('dup', 'copy-plus', 'Copy', null, 'Duplicate'),
        t('front', 'bring-to-front', 'Front', null, 'Bring to front'), t('behind', 'send-to-back', 'Back', null, 'Send to back'), t('turnlock', 'rotate-cw', 'Turning', !MapView.turnLock, MapView.turnLock ? 'Turning is off' : 'Turning is on'), t('lock', 'lock-open', 'Lock', null, 'Lock in place'), ids.some(id => get(id)?.link) ? t('delsel', 'trash-2', 'Remove', null, 'Remove the shortcut') : t('delsel', 'trash-2', 'Delete')])].filter(Boolean);
    const inner = pics && (shapesOpen || edgeOpen), tools = edgeOpen && pics ? edgeRow(ids.map(get)) : shapesOpen && pics ? `<div class="shapes">${shapeButtons(o ? o.shape || 'round' : '')}</div>` : `<div class="toolrow" style="--n:${list.length > 6 ? Math.ceil(list.length / 2) : Math.max(4, list.length)}">${list.join('')}</div>`;
    bar.innerHTML = `<div class="r1">${first}<span class="gap"></span>${named ? '<span class="ttl">Name</span>' : o ? `<button type="button" class="btn sm" data-go="${o.ref || o.id}">Open</button>` : n ? `<span class="ttl">${n} picked</span>` : ''}<button type="button" class="btn sm pri" data-do="${inner ? 'inner' : 'done'}">${inner ? 'Back' : 'Done'}</button></div>${tools}${also.length ? `<div class="also"><span>Same picture on</span>${also.map(q => `<button type="button" class="tagb" data-spot="${q.id}">${esc(get(q.parent).name)}</button>`).join('')}</div>` : ''}`;
  }
  drawShapeIcons(bar);
}
$('#map').addEventListener('pointerdown', () => { if (MapView.mode === 'draw' || MapView.mode === 'shape') $('#toast').hidden = true; }, true);
// the bar for changing an outline
const TOOLS = { pull: ['move', 'Pull', 'Drag the edge. Zoom in to change small details.'], add: ['plus', 'Add', 'Start inside, draw outwards, and come back in.'], cut: ['scissors', 'Cut', 'Circle the part to remove, crossing the edge.'], redraw: ['pencil-line', 'Redraw', 'Draw the whole outline again in one loop.'], shapes: ['shapes', 'Shapes', 'Tap a shape to turn it into that.'] };
function drawShapeBar(bar, modes) {
  const s = MapView.shaping, o = get(s.id); if (!o) return MapView.setMode('explore');
  if (bar.classList.contains('shaper') && document.activeElement?.id === 'reach') document.activeElement.blur();
  modes.hidden = true; bar.hidden = false; bar.classList.remove('inserter'); bar.classList.add('big2', 'shaper');
  bar.innerHTML = `<div class="r1"><span class="ttl">${esc(nameOf(o))}</span><span class="gap"></span><button type="button" class="btn sm pri" data-do="done">Done</button></div>
    <div class="tools4">${Object.entries(TOOLS).map(([k, [i, n]]) => `<button type="button" data-tool="${k}" aria-pressed="${s.tool === k}">${ic(i)}${n}</button>`).join('')}</div>
    <p class="say">${TOOLS[s.tool][2]}</p>
    ${s.tool === 'shapes' ? landButtons() : ''}
    ${s.tool === 'pull' ? `<label class="slide"><span>How much follows</span><input type="range" id="reach" min="20" max="200" value="${s.reach}"></label>` : ''}`;
  drawShapeIcons(bar);
}
$('#selbar').addEventListener('input', e => { if (e.target.id === 'reach') MapView.setReach(+e.target.value); });
// go to the canvas where this thing can be seen, then do something with it
const homeWorld = id => { if (isTag(id)) return World.tagObj(id)?.cat || NONE; if (isCat(id)) return id === NONE ? ROOT : plainOf(id)?.parent || ROOT; if (isVal(id)) return World.id; const o = plainOf(id); return (o && World.catsOf(o)[0]?.id) || NONE; };
const shownAs = id => { const o = plainOf(id); if (o?.t === 'photo') return World.of(id); const v = World.objs().get(id); return v && !v.toTag ? [v] : []; };
function onCanvas(id, fn, keep, by) { // by: look through the filter of this category
  const stay = !by && shownAs(id).length && (view === 'map' || World.id !== ROOT), world = stay ? World.id : homeWorld(id); enter(world, keep && wide() ? id : null, stay ? World.all : plainOf(id).t === 'photo' && World.hasKids(world) && !(plainOf(id).tags || []).some(t => World.tag(tagKey(t))?.cat === world) && !World.direct(world).some(p => p.id === id), stay ? World.lens : by || null);
  setTimeout(() => { let l = shownAs(id); if (!l.length) { toast(`${nameOf(plainOf(id))} is not on this canvas the way it is arranged now`); return; } fn(l); }, 90);
}
function editShape(id) { onCanvas(id, ([o]) => { if (o.lock) return toast('This shape is locked. Unlock it first'); painting = false; MapView.editShape(o.id); }, true); }

// ---- colours, for the background and for shapes, with HSL or RGB sliders ------------------------------
// painting: false, 'ground' for the background, a registered ground, or the IDs of the shapes being coloured
let painting = false, opac = 1, scale = setting.get('scale', 'hsl'), hsl = [0, 0, 0], rgb = [0, 0, 0];
const SCALES = { hsl: [['Hue', 360, '°'], ['Saturation', 100, '%'], ['Lightness', 100, '%']], rgb: [['Red', 255, ''], ['Green', 255, ''], ['Blue', 255, '']] };
function readColour() {
  const p = painting !== 'ground' && plainOf([].concat(painting)[0]); rgb = hexToRgb(p ? hueOf(p) : MapView.ground()); opac = p ? opacityOf(p) : 1;
  const h = rgbToHsl(rgb); hsl = h[1] ? h : [hsl[0], 0, h[2]];
}
function openPaint(what) {
  painting = what; if (!Array.isArray(what)) { MapView.setMode('explore'); if (innerWidth <= 820 && openId) go('map'); }
  readColour(); buildPaint();
}
// the colours already on this canvas, so shapes can match
function usedColours() { const n = new Map(); for (const c of [...liveOn('place').map(colourOf), MapView.ground()]) n.set(c.toLowerCase(), (n.get(c.toLowerCase()) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c]) => c); }
// a picture behind everything on this canvas
const backRow = () => { const b = World.record().bg, p = b?.pic && plainOf(b.pic); return `<div class="r1 backp">${p ? thumb(p) : ''}<button type="button" class="btn sm" data-do="backpic">${ic('image', 17)}${p ? 'Change the picture' : 'Use a picture'}</button>${p ? `<button type="button" class="btn sm" data-do="backnone">Remove</button>` : ''}</div>${p ? `<div class="r1"><button type="button" class="btn sm" data-do="backplace">${ic('move', 17)}Reposition</button></div>` : ''}${p ? `<div class="chan"><label for="bp">Picture</label><input type="range" id="bp" data-bp min="5" max="100" value="${Math.round((b.po ?? 1) * 100)}" style="--track:linear-gradient(90deg,transparent,var(--mut))"><input type="number" data-bp min="5" max="100" value="${Math.round((b.po ?? 1) * 100)}" aria-label="Strength of the picture in percent"></div>` : ''}`; };
const MIDDLE = { x: null, y: null, z: null }; // a new background picture starts in the middle
// ---- repositioning the background picture: drag it, then save ----
const placeBox = $('#place'); let placing = null; // { x, y, z, world }
function startPlace() {
  if (!MapView.backBox()) return toast('The picture is still loading');
  const b = World.record().bg; placing = { x: b.x ?? .5, y: b.y ?? .5, z: b.z ?? 1, world: World.key }; $('#v-map').classList.add('placing'); placeBox.hidden = false; placeBox.focus(); MapView.tryAt(placing);
}
function endPlace() { if (!placing) return; placing = null; fingersOn.clear(); $('#v-map').classList.remove('placing'); placeBox.hidden = true; MapView.tryAt(null); }
function movePlace(dx, dy) { // a side that fits exactly has nothing to move
  const b = MapView.backBox(placing); if (!b) return; const at = (v, d, free) => Math.abs(free) < .5 ? v : clamp(v + d / free, 0, 1);
  placing.x = at(placing.x, dx, b.W - b.w); placing.y = at(placing.y, dy, b.H - b.h); MapView.tryAt(placing);
}
function zoomPlace(f, px, py) { // the point under the fingers stays where it is
  const b = MapView.backBox(placing); if (!b) return; const z = clamp(placing.z * f, 1, 5), k = z / placing.z, at = (v, p, o, size, room) => { const free = room - size * k; return Math.abs(free) < .5 ? v : clamp((p - (p - o) * k) / free, 0, 1); };
  Object.assign(placing, { z, x: at(placing.x, px, b.x, b.w, b.W), y: at(placing.y, py, b.y, b.h, b.H) }); MapView.tryAt(placing);
}
const fingersOn = new Map(), spotOn = e => { const r = placeBox.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
placeBox.addEventListener('touchstart', e => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false }); // no browser gesture of its own, or a quick drag swallows the next tap
placeBox.addEventListener('pointerdown', e => { if (e.target.closest('button') || e.button > 0) return; placeBox.focus(); try { placeBox.setPointerCapture(e.pointerId); } catch (_) { } fingersOn.set(e.pointerId, spotOn(e)); });
placeBox.addEventListener('pointermove', e => {
  const was = fingersOn.get(e.pointerId); if (!was || !placing) return; const now = spotOn(e), others = [...fingersOn].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
  if (!others.length) movePlace(now[0] - was[0], now[1] - was[1]);
  else { const o = others[0], far = p => Math.max(20, Math.hypot(p[0] - o[0], p[1] - o[1])), mid = p => [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], a = mid(was), b = mid(now); movePlace(b[0] - a[0], b[1] - a[1]); zoomPlace(far(now) / far(was), ...b); }
  fingersOn.set(e.pointerId, now);
});
for (const n of ['pointerup', 'pointercancel']) placeBox.addEventListener(n, e => fingersOn.delete(e.pointerId));
placeBox.addEventListener('wheel', e => { e.preventDefault(); if (placing) zoomPlace(Math.exp(-clamp(e.deltaY, -120, 120) * .0022), ...spotOn(e)); }, { passive: false });
placeBox.addEventListener('keydown', e => {
  if (!placing) return; const step = e.shiftKey ? 60 : 15, by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key], b = MapView.backBox(placing);
  if (by) movePlace(...by); else if ('+=-'.includes(e.key) && b) zoomPlace(e.key === '-' ? 1 / 1.15 : 1.15, b.W / 2, b.H / 2); else if (e.key === 'Escape') DO.placeno(); else if (e.key === 'Enter' && !e.target.closest('button')) DO.placeok(); else { if (e.key !== 'Tab') e.stopPropagation(); return; }
  e.preventDefault(); e.stopPropagation();
});
const setBack = change => { const w = World.record(); return save([{ ...w, bg: { ...(w.bg || {}), ...change } }]); };
function buildPaint() {
  $('#paint').innerHTML = `<div class="r1"><b class="ttl">${painting === 'ground' ? 'Background of ' + esc(World.nameOf(World.id)) : !Array.isArray(painting) ? 'Ground: ' + esc(get(painting).name) : painting.length === 1 ? esc(nameOf(get(painting[0]))) : painting.length + ' shapes'}</b><span class="gap"></span><div class="seg" role="group" aria-label="Colour system"><button type="button" data-scale="hsl" aria-pressed="${scale === 'hsl'}">HSL</button><button type="button" data-scale="rgb" aria-pressed="${scale === 'rgb'}">RGB</button></div><button type="button" class="ib" data-do="paintclose" aria-label="Close">${ic('x')}</button></div>
    ${SCALES[scale].map(([n, max, u], i) => `<div class="chan"><label for="ch${i}">${n}</label><input type="range" id="ch${i}" data-ch="${i}" min="0" max="${max}" step="1"><input type="number" data-num="${i}" min="0" max="${max}" aria-label="${n}${u ? ' in ' + (u === '%' ? 'percent' : 'degrees') : ''}"></div>`).join('')}
    ${painting === 'ground' ? backRow() : `<div class="chan"><label for="op">Opacity</label><input type="range" id="op" data-op min="0" max="100" step="1"><input type="number" data-op min="0" max="100" aria-label="Opacity in percent"></div>`}
    ${typeof painting === 'string' && painting !== 'ground' ? '' : `<div class="myg">${groundButtons(Array.isArray(painting) && plainOf(painting[0]))}<button type="button" data-do="regpaint">${ic('bookmark-plus', 18)}<span>Register</span></button></div>`}
    <div class="used">${usedColours().map(c => `<button type="button" data-use="${c}" style="background:${c}" aria-label="Use ${c}"></button>`).join('')}</div>
    <div class="r1"><span class="patch"></span><input id="hex" aria-label="Colour code" maxlength="7" spellcheck="false" autocomplete="off"><span class="gap"></span>${painting === 'ground' ? '<button type="button" class="btn sm" data-do="paintreset">Default</button>' : '<button type="button" class="btn sm pri" data-do="paintclose">Done</button>'}</div>`;
  hydrate($('#paint')); showPaint();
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
// what was being coloured is no longer here, for example after Undo
const paintGone = () => { if (painting === 'ground' || (Array.isArray(painting) ? painting.every(id => get(id)) : plainOf(painting))) return false; painting = false; drawDeck(); return true; };
const paintBox = $('#paint');
onChange(() => queueMicrotask(() => { if (painting && !paintBox.contains(document.activeElement?.closest?.('input'))) { if (paintGone()) return; readColour(); buildPaint(); } }));
paintBox.addEventListener('input', e => {
  const t = e.target, i = +(t.dataset.ch ?? t.dataset.num);
  if ('bp' in t.dataset) { const v = clamp(+t.value, 5, 100); MapView.tryBack(v / 100); $$('#paint [data-bp]').forEach(x => { if (x !== t) x.value = v; }); return; }
  if ('op' in t.dataset) { if (t.value === '') return; opac = clamp(+t.value, 0, 100) / 100; }
  else if (t.id === 'hex') { const h = '#' + t.value.replace('#', '').trim(); if (!isHex(h)) return; rgb = hexToRgb(h); const q = rgbToHsl(rgb); hsl = q[1] ? q : [hsl[0], 0, q[2]]; }
  else { if (t.value === '') return; const v = clamp(+t.value, 0, SCALES[scale][i][1]); if (scale === 'hsl') { hsl[i] = v; rgb = hslToRgb(hsl).map(Math.round); } else { rgb[i] = v; const h = rgbToHsl(rgb); hsl = h[1] ? h : [hsl[0], 0, h[2]]; } }
  tryPaint(); showPaint(t);
});
const tryPaint = () => painting === 'ground' ? MapView.tryColour(rgbToHex(rgb)) : MapView.tryFill({ ids: new Set(Array.isArray(painting) ? painting : users(plainOf(painting)).map(p => p.id)), color: rgbToHex(rgb), op: opac });
// letting go of a slider saves the colour, as one step you can undo
function keepPaint() {
  const color = rgbToHex(rgb);
  if (painting === 'ground') { if (color !== MapView.ground(true)) setBack({ color }); }
  else if (typeof painting === 'string') { const g = get(painting); if (g && (g.color !== color || g.op !== opac)) changeGround(g, { color, op: opac, edge: !!g.edge }); }
  else if (painting) { const l = painting.map(plainOf).filter(o => o && (hueOf(o) !== color || opacityOf(o) !== opac)); setting.set('fill', color); if (l.length) save(l.map(o => ({ ...o, color, op: opac, edge: hasEdge(o) }))); }
  MapView.tryColour(null); MapView.tryFill(null); showPaint();
}
paintBox.addEventListener('change', e => { if ('bp' in e.target.dataset) { MapView.tryBack(null); return setBack({ po: clamp(+e.target.value, 5, 100) / 100 }); } keepPaint(); });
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

async function duplicate() { // a new, separate picture object, next to the first one
  const made = [], l = MapView.sels.map(get).filter(o => o?.ref), at = { ...World.places() }, ids = [];
  for (const v of l) {
    const o = S.objs.get(v.ref), id = newId('P', S.objs), row = await dbGet('img', o.id), d = Math.min(v.w, v.h) * .15; if (!row && !linkOf(o)) continue;
    if (row) await putImage(id, row.full, row.thumb); if (o.video) { const film = await dbGet('img', o.id + '/v'); if (film) await putVideo(id, film.full); } const spots = {}; if (v.parent) { const L = get(v.parent), [x, y] = toLocal(L, v.x + d, v.y + d), m = Math.sqrt(L.w * L.h); spots[v.parent] = { u: x / L.w, v: y / L.h, s: v.w / m, q: v.w / v.h, r: (v.r || 0) - (L.r || 0) }; } else at[id] = { ...(at[o.id] || {}), x: v.x + d, y: v.y + d, w: v.w, r: v.r || 0, l: undefined };
    made.push({ ...o, id, spots, added: Date.now() }); ids.push(id);
  }
  if (!made.length) return; await save([...made, World.placed(at)]); MapView.select(ids.flatMap(id => World.of(id).slice(0, 1)).map(v => v.id));
  toast(`${made.length === 1 ? 'Copy' : made.length + ' copies'} made`, { undo: true });
}
const patchSel = fn => { MapView.flush(); return save(MapView.sels.map(get).filter(Boolean).map(o => ({ ...o, ...fn(o) }))); };
const selRefs = () => [...new Set(MapView.sels.map(get).filter(Boolean).map(o => o.ref || o.id))];
const insertShape = kind => kindHere() === 'cat' ? newCat(undefined, MapView.landShape(kind)) : newTag(MapView.landShape(kind));

// ---- videos that play right on the canvas ---------------------------------------
// One <video> does the work out of sight; the canvas draws what it shows, in the
// shape, size and angle of the object. On several tags it plays on all of them.
const Film = (() => {
  const v = document.createElement('video'); v.id = 'filmsrc'; v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1; v.setAttribute('aria-hidden', 'true'); document.body.append(v);
  let id = null, url = null, ready = false, held = false; // held: the finger is on the time line
  const box = () => $('#film'), here = () => S.have.has(id + '/v'), time = () => `${clock(v.currentTime) || '0:00'} / ${clock(isFinite(v.duration) ? v.duration : plainOf(id)?.dur || 0)}`;
  const paint = () => { if (!id) return; MapView.redraw(); if (!v.paused) next(); }, next = () => v.requestVideoFrameCallback ? v.requestVideoFrameCallback(paint) : requestAnimationFrame(paint);
  function stop() { if (!id) return; id = null; ready = false; v.pause(); v.removeAttribute('src'); v.load(); if (url) URL.revokeObjectURL(url); url = null; bar(); MapView.redraw(); }
  async function play() { if (document.hidden) return bar(); try { await v.play(); } catch (e) { if (e.name !== 'NotAllowedError') return; v.muted = true; await v.play().catch(() => { }); bar(); } } // no sound allowed yet: start without
  async function load() {
    const mine = id, row = await dbGet('img', id + '/v'); if (id !== mine || url) return; if (!row) return stop();
    url = URL.createObjectURL(row.full); v.muted = setting.get('mute', false); v.src = url; bar(); await play();
  }
  function start(ref) { stop(); id = ref; bar(); if (here()) return load(); }
  const toggle = ref => ref !== id ? start(ref) : !here() ? undefined : v.paused ? play() : v.pause();
  function bar() {
    const b = box(), o = id && plainOf(id); b.hidden = !o || view !== 'map' || MapView.mode !== 'explore' || !!painting; if (b.hidden) return;
    const but = (act, icon, name) => `<button type="button" class="ib" data-film="${act}" aria-label="${name}" title="${name}">${ic(icon)}</button>`, end = but('open', 'panel-right', 'Open its page') + but('stop', 'x', 'Close the video'), say = here() ? '' : filmSay(o);
    b.innerHTML = !here() ? (say ? `<span class="fs">${say}</span>` : `<span class="fs">This video is on your other device.</span><button type="button" class="btn sm pri" data-film="get">${ic('hard-drive-download', 17)}Get it, ${size(o.vbytes)}</button>`) + end
      : but('play', v.paused ? 'play' : 'pause', v.paused ? 'Play' : 'Pause') + `<input type="range" min="0" max="1000" value="${v.duration ? v.currentTime / v.duration * 1000 : 0}" aria-label="Time"><time>${time()}</time>` + but('sound', v.muted ? 'volume-x' : 'volume-2', v.muted ? 'Sound on' : 'Sound off') + end;
  }
  function tick() { const t = $('time', box()), i = $('input', box()); if (!t) return; t.textContent = time(); if (!held && isFinite(v.duration) && v.duration) i.value = v.currentTime / v.duration * 1000; }
  v.onloadeddata = () => { ready = true; paint(); }; v.onplay = () => { bar(); next(); }; v.onpause = () => { bar(); if (id) MapView.redraw(); }; v.ontimeupdate = tick; v.onseeked = () => { if (id) MapView.redraw(); };
  v.onended = () => { v.currentTime = 0; }; v.onerror = () => { if (id && url) { toast('This browser cannot play this kind of video'); stop(); } };
  const act = { play: () => toggle(id), stop, open: () => { const x = id; stop(); openPage(x); }, sound: () => { v.muted = !v.muted; setting.set('mute', v.muted); bar(); }, get: () => { Sync.getVideo(id); bar(); } };
  return {
    get id() { return id; }, get el() { return v; }, toggle, stop, bar, pause: () => v.pause(),
    frame: ref => ref === id && ready && v.videoWidth ? v : null,
    check() { if (!id) return; if (!plainOf(id) || (view === 'map' && !World.of(id).length)) return stop(); if (here() && !url) load(); else if (!here()) bar(); }, // it arrived, or it was deleted
    wire() { const b = box(); b.onclick = e => { const x = e.target.closest('[data-film]'); if (x) act[x.dataset.film](); }; b.oninput = e => { if (v.duration) { v.currentTime = e.target.value / 1000 * v.duration; tick(); } }; b.onpointerdown = e => { held = e.target.matches('input'); }; b.onchange = () => { held = false; }; }
  };
})();

// ---- view only ----------------------------------------------------------------------
// The canvas to look at: nothing can be moved, opened or changed. A tap flies to a
// picture or a tag, a second tap (or a tap beside it) flies back.
let flown = null; // { id, from: where you were, t }
function setLook(on, quiet) {
  setting.set('look', on); flown = null; painting = false; Film.stop(); pin(false); MapView.look(on); document.body.toggleAttribute('data-look', on);
  $('#look').setAttribute('aria-pressed', on); $('#look').title = on ? 'Go back to editing' : 'View only: look around without changing anything'; $('#look').setAttribute('aria-label', $('#look').title); $('#looklab').textContent = 'Edit';
  $('#look').firstElementChild.innerHTML = ic(on ? 'pencil-line' : 'eye'); if (quiet) return; if (view === 'map') go('map'); drawDeck(); if (on) toast('View only. Tap a picture to zoom in on it');
}
const flyBack = () => { const f = flown; flown = null; if (f && f.world === World.key) MapView.flyTo(f.from); return !!f; };
function glance(o) {
  if (!o) return void flyBack(); if (o.portal) { flown = null; return throughPortal(o); } if (o.video) return Film.toggle(o.ref || o.id);
  const now = performance.now(); if (flown?.id === o.id && flown.world === World.key) { if (now - flown.t > 450) flyBack(); return; }
  const { x, y, s } = MapView.view, from = flown && flown.world === World.key ? flown.from : { x, y, s }; flown = { id: o.id, world: World.key, from, t: now }; MapView.show([o], o.group ? .78 : .94);
}

// Exploring, a tap on a tag (or on a value) brings it to the middle. Once it is
// there, another tap opens its page.
let centred = null;
function centreOn(o) {
  const v = MapView.view, there = centred && centred.id === o.id && centred.world === World.key && (performance.now() - centred.t < 900 || (Math.abs(v.x - centred.x) + Math.abs(v.y - centred.y)) * v.s < 6 && Math.abs(v.s / centred.s - 1) < .01);
  if (there) return openPage(o.id);
  const beside = !$('#panel').hidden && wide(); if (beside && openId !== o.id) openPage(o.id); else if (openId && !wide()) go('map');
  const c = centred = { id: o.id, world: World.key, t: performance.now(), x: NaN, y: 0, s: 1 };
  setTimeout(() => { MapView.show([get(o.id) || o], .72); setTimeout(() => Object.assign(c, { x: MapView.view.x, y: MapView.view.y, s: MapView.view.s }), noMotion() ? 0 : 760); }, beside ? 60 : 0);
  if (!beside && !setting.get('knowsCentre')) { setting.set('knowsCentre', true); toast('Tap it again to open its page'); }
}

Object.assign(MapView.on, {
  film: ref => Film.frame(ref), front: () => flown?.id,
  tap: o => { const h = $('#hits'); h.hidden = true; $('#q').blur(); if (MapView.looking) return glance(o); const on = o?.ref && o.parent && Math.max(o.w, o.h) * MapView.view.s < 24 && get(o.parent); if (on?.group) o = on; // pictures too small to aim at: the tag is meant
    if (o?.portal) throughPortal(o); else if (o?.group) centreOn(o); else if (o?.video) Film.toggle(o.ref || o.id); else if (o) openPage(o.ref || o.id); else if (openId) go('map'); },
  select: () => { queueMicrotask(followPick); shapesOpen = false; if (MapView.mode !== 'arrange' || !MapView.sels.length || !MapView.sels.every(id => get(id)?.t === 'photo')) edgeOpen = false; if (MapView.mode === 'arrange' && MapView.sels.length) setting.set('knowsHold', true); drawDeck(); },
  live: () => { const v = MapView.measure(), a = $('#szv'), b = $('#angv'); if (v && a && b) { a.textContent = v.size + '%'; b.textContent = v.angle + '°'; } },
  // dragging something over the trash button
  overBin(e) {
    const b = $('#bin'), q = b.getBoundingClientRect(), over = !!e && e.clientX > q.left - 8 && e.clientX < q.right + 8 && e.clientY > q.top - 8 && e.clientY < q.bottom + 8;
    b.classList.toggle('over', over); return over;
  },
  toBin: () => DO.delsel(),
  toast: (m, undo = true) => toast(m, { undo }), deck: () => $('.deck').offsetHeight,
  ready: () => { if (!setting.get('view.' + World.key)) MapView.showAll(true); },
  // something was let go on a portal
  async dropped(after) {
    const out = new Map(), now = id => out.get(id) || plainOf(id);
    for (const a of after) if (a.tag) out.set(a.tag, { ...now(a.tag), cat: a.cat, made: true }); else if (a.word) out.set(a.pic, { ...now(a.pic), tags: parseTags([...(now(a.pic).tags || []), a.word].join(',')) }); else if (a.pic) out.set(a.pic, { ...now(a.pic), cats: [...new Set([...(now(a.pic).cats || []), a.cat])] });
    if (out.size) await save([...out.values()]);
    const l = after.filter(a => a.ask), into = l[0]?.into; if (!l.length) return; const names = l.map(a => nameOf(plainOf(a.ask))).join(', ');
    if (await choose(`Put ${esc(names)} inside ${esc(World.nameOf(into))}?`, [['in', 'folder', 'Yes, make it a category inside', `You find it again when you enter ${esc(World.nameOf(into))}.`], ['stay', 'move', 'No, I only moved it']]) === 'in') { MapView.setMode('explore'); await setParent(l.map(a => a.ask), into); }
  },
  drawn: s => { if (!s) return toast('Draw a closed loop'); return kindHere() === 'cat' ? newCat(undefined, s) : newTag(s); }
});
const q = $('#q'), hits = $('#hits');
function search() {
  const words = fold(q.value).split(/\s+/).filter(Boolean); if (!words.length) { hits.hidden = true; return; }
  const by = l => l.filter(o => words.every(w => fold(nameOf(o)).includes(w))).sort((a, b) => fold(nameOf(b)).startsWith(words[0]) - fold(nameOf(a)).startsWith(words[0]));
  const l = [...by(World.cats()).slice(0, 5), ...by(World.tags().map(t => World.tagObj(t.id))).slice(0, 5), ...World.data().pics.filter(o => { const h = hayOf(o); return words.every(w => h.includes(w)); }).slice(0, 8), ...by(live('entry')).slice(0, 4)].slice(0, 12);
  const what = o => o.t === 'cat' ? 'Category' + (o.parent ? ' in ' + pathName(o.parent) : '') : o.t === 'tagland' ? 'Tag' + (o.cat ? ' in ' + pathName(o.cat) : '') : o.t === 'entry' ? dbName(o.db) : (o.tags || []).map(tagName).join(', ') || World.catsOf(o).map(c => c.name).join(', ') || 'Not in a category';
  hits.innerHTML = l.length ? l.map(o => `<li><button type="button" class="hit" data-find="${o.id}">${face(o)}<span><b>${faceName(o)}</b><small>${esc(what(o))}</small></span></button></li>`).join('') : '<li class="hint" style="padding:10px">Nothing found</li>';
  hits.hidden = false; hydrate(hits);
}
q.addEventListener('input', search); q.addEventListener('focus', search);
q.addEventListener('keydown', e => { if (e.key === 'Enter') $('.hit', hits)?.click(); if (e.key === 'Escape') { q.value = ''; hits.hidden = true; } });
const locate = (id, page, by) => onCanvas(id, l => MapView.show(l, isTag(id) || isCat(id) ? .7 : l.length > 1 ? .6 : .42), page, by);

// ---- sync and data ------------------------------------------------------------
let installer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (view === 'data') drawData(); });
const syncLine = () => { const s = Sync.state; return { off: 'Only on this device', ok: 'Synced ' + new Date(s.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), busy: s.left ? `${s.text}, ${s.left} left` : 'Syncing…', offline: 'Offline. Changes are kept and sent later', wait: s.text, error: s.text }[s.mode]; };
Sync.onstate = s => {
  const el = $('#sync'); el.innerHTML = ic(s.mode === 'off' || s.mode === 'offline' ? 'cloud-off' : 'cloud', 17) + `<span>${esc(s.mode === 'error' ? 'Sync needs you' : syncLine())}</span>`; el.classList.toggle('bad', s.mode === 'error');
  $('#dot').hidden = s.mode !== 'error'; if (openId && S.objs.get(openId)?.video && !S.have.has(openId + '/v')) drawPanel(); if (Film.id && !S.have.has(Film.id + '/v')) Film.bar(); // whether it can be fetched may have changed
  const st = $('#syncstate'); if (st) { st.innerHTML = esc(syncLine()) + (s.left ? `<div class="bar"><i style="width:${Math.round(100 - 100 * s.left / s.total)}%"></i></div>` : ''); st.classList.toggle('bad', s.mode === 'error'); }
};
async function drawData() {
  const el = $('#v-data'); if (el.contains(document.activeElement) && document.activeElement.matches('input')) return;
  const c = Sync.conf(), max = setting.get('max', 2048), pics = live('photo'), bytes = [...pics, ...live('asset')].reduce((a, o) => a + (o.bytes || 0) + (S.have.has(o.id + '/v') ? o.vbytes : 0), 0), app = matchMedia('(display-mode: standalone)').matches, file = location.protocol === 'file:';
  el.innerHTML = `<div class="cards">
  <div class="box"><h2>Sync between your devices</h2>
    ${c ? `<div class="state" id="syncstate"></div><p>Connected to <a href="https://github.com/${esc(c.repo)}" target="_blank" rel="noopener">${esc(c.repo)}</a>. Changes are sent a few seconds after you make them. The other device looks every 10 seconds while it is open, and each time you come back to it.</p>
      <div class="acts"><button type="button" class="btn pri" data-do="syncnow">${ic('refresh-cw')}Sync now</button><button type="button" class="btn" data-do="reconnect">Change the key</button><button type="button" class="btn warn" data-do="disconnect">Disconnect</button></div>`
      : `<p>Your pictures and everything about them go into a private GitHub repository that only you can open.</p>
      <ol><li><a href="https://github.com/new?name=picture-atlas-data&visibility=private" target="_blank" rel="noopener">Create a repository</a> and choose <b>Private</b>.</li>
      <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Create a key</a> (GitHub calls it a fine-grained token). Pick “Only select repositories”, choose that one, and under Permissions give <b>Contents: Read and write</b>.</li>
      <li>Paste both here, on each device.</li></ol>${connectForm()}`}
  </div>
  <div class="box"><h2>Backup</h2><p>One zip file with every picture and video on this device and all their properties. The files inside are normal files, sorted in folders by category.</p>
    <div class="acts"><button type="button" class="btn pri" data-do="backup">${ic('download')}Save a backup</button><button type="button" class="btn" data-do="restore">${ic('upload')}Restore a backup</button></div>
    <p>Restoring adds what is missing and keeps the newest version of everything.</p></div>
  <div class="box"><h2>Install as an app</h2>${app ? '<p>You are using the installed app.</p>' : file ? '<p>You opened the file directly, which is fine for trying it. To install it and to sync, put it online first.</p>' : installer ? `<p>It gets its own icon and window, and works without internet.</p><div class="acts"><button type="button" class="btn pri" data-do="install">${ic('smartphone')}Install</button></div>` : '<p>In Chrome or Edge, open the browser menu and choose “Install app” or “Add to home screen”. It then has its own icon and works without internet.</p>'}
    <p>Once installed on Android, this app appears in the Share menu, so you can send pictures here from your gallery.</p><p><a href="guide.html">Read the guide</a>. Version ${APP_VERSION}.</p></div>
  <div class="box"><h2>Shape of new pictures</h2><p>Every picture or video you add from now on starts with this shape. Those you already have stay as they are, and you can still change the shape of one or several at any time.</p><div class="shapes" id="newshape">${shapeButtons(newShape())}</div></div>
  <div class="box"><h2>Pictures and videos</h2><div class="state">${countOf(pics.map(o => o.video)) || 'No pictures yet'}, ${size(bytes)}. ${plural(World.tags().length, 'tag')}.</div>
    <label class="f">Size kept for new pictures<select id="max">${[[1400, 'Small, 1400 px'], [2048, 'Good, 2048 px'], [3000, 'Large, 3000 px'], [0, 'Original file']].map(([v, n]) => `<option value="${v}" ${v === max ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p>GitHub recommends keeping a repository under 1 GB. At “Good”, that is very roughly 2,000 to 3,000 pictures. Videos fill it much faster: one minute from a phone is often 50 to 100 MB.</p>
    <label class="ck"><input type="checkbox" id="vauto" ${setting.get('vauto', false) ? 'checked' : ''}>Get every video from my other devices by itself</label><p>Off: you see the still image, and get the video itself when you press its button. That saves data. Videos over 100 MB are never sent.</p></div>
  </div>`;
  drawShapeIcons(el); Sync.onstate(Sync.state);
}
const connectForm = () => `<form id="connect" style="display:grid;gap:10px"><label class="f">Repository<input name="repo" required placeholder="yourname/picture-atlas-data" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(Sync.conf()?.repo || '')}"></label><label class="f">Key<input name="token" type="password" required placeholder="github_pat_…" autocomplete="off"></label><p class="hint">The key stays on this device.</p><p class="state bad" id="cerr" hidden></p><button class="btn pri">Connect</button></form>`;
$('#v-data').addEventListener('change', e => { if (e.target.id === 'max') setting.set('max', +e.target.value); if (e.target.id === 'vauto') { setting.set('vauto', e.target.checked); Sync.run(); } });
$('#v-data').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target), b = $('button', e.target), err = $('#cerr'); b.disabled = true; b.textContent = 'Connecting…'; err.hidden = true;
  try { await Sync.connect(f.get('repo'), f.get('token')); document.activeElement.blur(); drawData(); toast('Connected'); } catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = 'Connect'; }
});

async function backup() {
  const pics = [...S.objs.values()].filter(o => (o.t === 'photo' || o.t === 'asset') && (!o.del || o.bin) && S.have.has(o.id)), parts = [], loose = []; let held = 0;
  const pack = () => { if (loose.length) parts.push(new Blob(loose.splice(0))); held = 0; }; // hand it over to the disk now and then, so memory stays free
  await new Promise(async (ok, no) => {
    const z = new fflate.Zip((err, data, last) => { if (err) return no(err); loose.push(data); held += data.length; if (held > 3e7) pack(); if (last) { pack(); ok(); } });
    const add = (name, bytes) => { const f = new fflate.ZipPassThrough(name); z.add(f); f.push(bytes, true); };
    try {
      add('atlas.json', new TextEncoder().encode(JSON.stringify({ app: 'picture-atlas', version: 1, objects: [...S.objs.values()] }, null, 1)));
      for (const [i, o] of pics.entries()) {
        if (i % 20 === 0) toast(`Packing ${i} of ${pics.length}`);
        const dir = o.del ? 'trash' : o.t === 'asset' ? o.n ? 'in-notes' : 'covers-and-backgrounds' : World.path(World.catsOf(o)[0]?.id).map(p => slug(nameOf(p))).join('/') || 'not-in-a-category', row = await dbGet('img', o.id);
        add(`pictures/${dir}/${slug(nameOf(o))}_${o.id}.${o.ext || 'jpg'}`, new Uint8Array(await row.full.arrayBuffer()));
        const film = o.video && await dbGet('img', o.id + '/v'); if (!film) continue;
        const e = new fflate.ZipPassThrough(`pictures/${dir}/${slug(nameOf(o))}_${o.id}.${o.vext}`); z.add(e); for (let a = 0; a < film.full.size; a += 8e6) e.push(new Uint8Array(await film.full.slice(a, a + 8e6).arrayBuffer()), a + 8e6 >= film.full.size);
      }
      z.end();
    } catch (e) { no(e); }
  });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
  a.download = `picture-atlas-${new Date().toLocaleDateString('en-CA')}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('Backup saved in your downloads');
}
// Reads a zip file piece by piece, so a big one does not have to fit in memory.
async function openZip(file) {
  const at = async (a, n) => new DataView(await file.slice(a, a + n).arrayBuffer()), tail = Math.min(file.size, 66000), end = await at(file.size - tail, tail); let e = tail - 22; while (e >= 0 && end.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  const n = end.getUint16(e + 10, true), dir = await at(end.getUint32(e + 16, true), end.getUint32(e + 12, true)), out = new Map(), text = new TextDecoder(); let p = 0;
  for (let i = 0; i < n; i++) {
    const how = dir.getUint16(p + 10, true), len = dir.getUint32(p + 20, true), nl = dir.getUint16(p + 28, true), from = dir.getUint32(p + 42, true), name = text.decode(new Uint8Array(dir.buffer, p + 46, nl)); p += 46 + nl + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    out.set(name.replace(/^.*?(?=atlas\.json$|pictures\/)/, ''), async type => { const h = await at(from, 30), a = from + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = file.slice(a, a + len, type); if (!how) return b; return new Blob([fflate.inflateSync(new Uint8Array(await b.arrayBuffer()))], { type }); });
  }
  return out;
}
async function restore(file) {
  try {
    const all = await openZip(file), data = JSON.parse(await (await all.get('atlas.json')()).text());
    if (data.app !== 'picture-atlas') throw 0;
    const fresh = newer(S.objs, data.objects); let n = 0;
    await save(fresh, { remote: true }); // keep their original dates, so the newest version keeps winning
    for (const [path, read] of all) {
      const m = /_([PA]-\w{5})\.(\w+)$/.exec(path), type = m && MIME[m[2]] || 'image/jpeg', film = /^video/.test(type); if (!m || S.have.has(m[1] + (film ? '/v' : '')) || !(o => o && (!o.del || o.bin))(S.objs.get(m[1]))) continue;
      const full = new Blob([await (await read(type)).arrayBuffer()], { type }); if (film) { await putVideo(m[1], full); continue; }
      await putImage(m[1], full, (await shrink(full, 360, .8)).blob); n++;
      if (n % 10 === 0) toast(`Restoring ${n} pictures`);
    }
    announce({ remote: false, ids: [] }); await upgrade(); toast(`Restored: ${plural(n, 'picture')} and ${plural(fresh.length, 'change')}`);
  } catch (e) { console.warn(e); toast('That file is not a Picture atlas backup'); }
}

// ---- one place for all the buttons -------------------------------------------------
const frozen = () => view === 'map' && MapView.looking && !toast('View only. Press Edit to change things'); // says why nothing happens
const DO = {
  ...DBDO,
  trash: () => MapView.mode === 'arrange' && MapView.sels.length ? DO.delsel() : (limit = 180, go('library', null, 'trash')), emptybin: () => deleteForever(null),
  add: () => frozen() || addPictures(), look: () => setLook(!MapView.looking), newcat: () => newCat(), newtag: () => newTag(), newsub: () => newCat(openId),
  undo: async () => { if (frozen()) return; MapView.flush(); $('#toast').hidden = true; if (await undoLast()) toast('Undone'); if (painting && !paintGone()) { readColour(); buildPaint(); } },
  reload: () => location.reload(), fit: () => MapView.showAll(), zin: () => MapView.zoom(1.7), zout: () => MapView.zoom(1 / 1.7),
  close: () => { pin(false); go(view, null, folder); }, panel: togglePanel, overview: showList,
  about: () => openId === World.id ? DO.close() : go('map', World.id), arrange: arrangeWindow, tidy, allpics: () => enter(World.id, null, true, World.lens), lensoff: () => enter(World.id, null, World.all, null),
  onlysel: () => { const ids = MapView.sels.filter(id => get(id)?.link); setOnly(World.id, ids, !ids.every(id => get(id).only)); }, goin: () => enter(openId), goinsel: () => { const o = get(MapView.sels[0]); MapView.setMode('explore'); throughPortal(o); },
  register: () => { const o = plainOf(openId); return registerGround(o, [o.id]); }, regupdate: () => { const o = plainOf(openId); return changeGround(get(o.gid), lookOf(o)); },
  regpaint: () => { const l = Array.isArray(painting) ? painting : [], p = plainOf(l[0]); return registerGround({ color: rgbToHex(rgb), op: opac, edge: p ? hasEdge(p) : false }, l); }, delete: deleteOpen, light: lightbox, newnote: () => openNote(null, openId),
  locate: () => locate(openId, true),
  arrangeit: () => onCanvas(openId, ([v]) => { MapView.setMode('arrange'); MapView.select(v.id); drawDeck(); MapView.show([v], v.ref ? .4 : .7); }, true),
  picktags: () => pickTags(plainOf(openId)), pickcats: () => pickCats([plainOf(openId)]), tagcat: () => pickTagCat([openId]), tocat: () => tagToCat([openId]), tocatsel: () => tagToCat(MapView.sels), tocatrows: () => tagToCat([...tagsPicked]), parent: () => pickParent(plainOf(openId)), cattags: () => pickCatTags(openId), cover: () => pickCover(openId), links: () => pickLinks(openId),
  tagsel: () => { MapView.flush(); return addTags(selRefs()); }, catsel: () => pickTagCat(MapView.sels), coversel: () => pickCover(MapView.sels[0]),
  ungroup: async () => { const ids = MapView.sels, w = World.record(); MapView.setMode('explore'); await save([{ ...w, loose: [...new Set([...(w.loose || []), ...ids])] }]); MapView.showAll(); toast('Its pictures stand alone here. The tag stays', { undo: true }); },
  regroup: async () => { const at = { ...World.places() }; for (const id of selRefs()) if (at[id]) delete at[id]; MapView.setMode('explore'); await save([World.placed(at)]); toast('Back on the shape of its tag', { undo: true }); },
  ascover: () => save([{ ...plainOf(World.id), cover: openId }, ...leaveAsset(plainOf(World.id).cover, World.id)]).then(() => toast(`Now the cover of ${World.nameOf(World.id)}`, { undo: true })),
  asback: () => (w => save([{ ...w, bg: { ...(w.bg || {}), ...MIDDLE, pic: w.bg?.pic === openId ? null : openId } }, ...leaveAsset(w.bg?.pic, w.id)]))(World.record()).then(() => { panelFor = null; drawPanel(); }),
  backpic: async () => { const now = World.record().bg?.pic, r = await chooseImage(`Background of ${esc(World.nameOf(World.id))}`, now, [...new Set([...[...World.picsIn(World.id)].reverse(), ...[...World.data().pics].reverse()])]), pic = r && (r.asset?.id || r.id); if (pic && pic !== now) { const w = World.record(); await save([...(r.asset ? [r.asset] : []), { ...w, bg: { ...(w.bg || {}), ...MIDDLE, pic } }, ...leaveAsset(now, w.id)]); } buildPaint(); },
  backplace: startPlace, placeno: () => { endPlace(); $('#paint [data-do=backplace]')?.focus(); }, placecentre: () => { Object.assign(placing, { x: .5, y: .5, z: 1 }); MapView.tryAt(placing); },
  placeok: async () => { const { x, y, z } = placing, r = v => Math.round(v * 1e4) / 1e4; const done = setBack({ x: r(x), y: r(y), z: r(z) }); endPlace(); await done; $('#paint [data-do=backplace]')?.focus(); toast('Position saved', { undo: true }); },
  backnone: async () => { const w = World.record(); await save([{ ...w, bg: { ...w.bg, ...MIDDLE, pic: null } }, ...leaveAsset(w.bg?.pic, w.id)]); buildPaint(); },
  icon: () => pickIcon([openId]), iconsel: () => pickIcon(MapView.sels), getfilm: () => { Sync.getVideo(openId); panelFor = null; drawPanel(); },
  newprop: async () => { const o = plainOf(openId); await propWindow(null, onOf(o)); panelFor = null; drawPanel(); },
  maketags: makeTyped, picktagrows: () => { tagPicking = !tagPicking; tagsPicked.clear(); drawTagList(); }, alltagrows: () => { const l = tagRows(), every = l.every(id => tagsPicked.has(id)); l.forEach(id => every ? tagsPicked.delete(id) : tagsPicked.add(id)); drawTagList(); },
  cattagrows: () => pickTagCat([...tagsPicked]), deltagrows: () => deleteThings([...tagsPicked]),
  pick: () => { picking = !picking; picked.clear(); drawLibrary(); }, more: () => { limit += 300; drawLibrary(); },
  shapes: () => { shapesOpen = !shapesOpen; edgeOpen = false; drawDeck(); }, edge: () => { edgeOpen = true; shapesOpen = false; drawDeck(); }, inner: () => { shapesOpen = edgeOpen = false; drawDeck(); },
  paint: () => { if (painting === 'ground') painting = false; else openPaint('ground'); drawDeck(); }, paintclose: () => { painting = false; drawDeck(); },
  paintreset: async () => { await setBack({ color: null }); MapView.tryColour(null); readColour(); showPaint(); },
  colour: () => { openPaint(MapView.sels); drawDeck(); MapView.reveal(); },
  colourit: () => onCanvas(openId, ([o]) => { MapView.hold(o.id); openPaint([o.id]); drawDeck(); MapView.show([o], .8); }, true),
  nameit: () => { const o = get(MapView.sels[0]); return MapView.holdName(o.id); },
  callsel: () => renameLink(World.id, MapView.sels[0].replace(/^N:/, '')),
  namereset: () => { const p = plainOf(MapView.sels[0].slice(2)); MapView.hold(p.id); return save([{ ...p, nx: null, ny: null, nk: 1, nr: 0 }]); },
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
    if (ids[0].startsWith('N:')) { const p = plainOf(ids[0].slice(2)); MapView.setMode('explore'); await save([{ ...p, nn: true }]); return toast(`The name of ${p.name || nameOf(p)} is hidden`, { undo: true }); }
    const links = ids.filter(id => get(id)?.link), rest = ids.filter(id => !links.includes(id)); if (links.length) { MapView.setMode('explore'); await dropLinks(World.id, links); } // only the shortcut goes, never the category
    if (rest.length) await deleteThings(rest);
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
  if (d.note) return openNote(d.note);
  if (d.mode) { shapesOpen = false; if (openId && innerWidth <= 820) go('map'); MapView.setMode(MapView.mode === d.mode && d.mode !== 'explore' ? 'explore' : d.mode); return drawDeck(); }
  if (d.newkind === 'link') return void pickLinks(World.id);
  if (d.newkind) { newKind = d.newkind; return drawDeck(); }
  if (d.world) { onTags = []; return enter(d.world); }
  if (d.restore) return void restoreBin(d.restore).then(() => toast('Restored', { undo: true }));
  if (d.forever) return void deleteForever(d.forever);
  if (d.pickrow) { tagsPicked.has(d.pickrow) ? tagsPicked.delete(d.pickrow) : tagsPicked.add(d.pickrow); return drawTagList(); }
  if (d.tagdel) return void deleteThings([d.tagdel]); if (d.tagcat) return void pickTagCat([d.tagcat]); if (d.cattags) return void pickCatTags(d.cattags); if (d.newin) return void newTag(null, d.newin); if (d.page) return openPage(d.page);
  if (d.gotag) return locate(d.gotag, false);
  if (d.spot) { MapView.hold(d.spot); return MapView.show([get(d.spot)], .3); }
  if (d.tagfolder != null) { onTags = [d.tagfolder]; limit = 180; return go('library', null, 'all'); }
  if (d.tool) return MapView.setTool(d.tool);
  if (d.land) return MapView.mode === 'shape' ? MapView.becomeShape(d.land) : insertShape(d.land);
  if (d.see) { if (view === 'map') pin(wide()); MapView.setMode('explore'); return locate(d.see, view === 'map'); }
  if (d.groundEdit) return editGround(d.groundEdit);
  if (d.ground && b.closest('#panel')) return wearGround(d.ground, [openId]);
  if (d.find) { hits.hidden = true; q.value = ''; const o = plainOf(d.find); return o.t === 'cat' ? enter(o.id) : o.t === 'entry' ? (openDbs(o.db), go('db', o.id)) : locate(o.id, true); }
  if (d.go) { if (b.closest('#selbar')) MapView.setMode('explore'); return openPage(d.go); }
  if (d.folder) { limit = 180; onTags = []; return go('library', null, d.folder); }
  if (d.copy) { navigator.clipboard?.writeText(d.copy).then(() => toast(`${d.copy} copied`), () => { }); return; }
  if (d.db && b.closest('#panel')) return openDbs(d.db);
  if (d.shape && b.closest('#newshape')) return void save([{ ...World.record(ROOT), ps: d.shape }]).then(drawData);
  if (d.shape && b.closest('#selbar')) return patchSel(() => ({ shape: d.shape }));
  const o = openId && plainOf(openId); if (!o) return;
  if (d.shape) return patch(openId, { shape: d.shape });
  if (d.untag) return void save([keepCat(o, o.tags.filter((_, i) => i !== +d.untag))]);
  if (d.uncat) return patch(o.id, { cats: o.cats.filter(c => c !== d.uncat) });
  if (d.only) return void setOnly(o.id, [d.only], !World.onlyOf(o.id).includes(d.only));
  if (d.callit) return void renameLink(o.id, d.callit);
  if (d.unlink) return void dropLinks(o.id, [d.unlink]);
  if (d.uncatag) return void save([{ ...World.tagObj(d.uncatag), cat: null, made: true }]);
  if (d.star) return saveProps([o.id], d.star, (o.props || {})[d.star] === +d.n ? '' : +d.n);
  if (d.ev) return void editValue([o.id], S.objs.get(d.ev));
  if (d.unrel) { const [p, id] = d.unrel.split('|'); return saveProps([o.id], p, valueOf(o, S.objs.get(p)).filter(x => x !== id)); }
  if (d.editprop) { const p = S.objs.get(d.editprop); return void propWindow(p, p.on).then(() => { panelFor = null; drawPanel(); }); }
});
addEventListener('keydown', e => { if (e.key === 'Tab') document.body.classList.add('keys'); }, true); // show where the keyboard is only to those who use it
addEventListener('pointerdown', () => document.body.classList.remove('keys'), true);
$('#files').onchange = e => addFiles(e.target.files);
$('#zipfile').onchange = e => e.target.files[0] && restore(e.target.files[0]);
addEventListener('paste', e => { if (view === 'map' && MapView.looking && !e.target.closest?.('dialog,input,textarea')) return; const f = [...(e.clipboardData?.files || [])], t = e.clipboardData?.getData('text/plain') || '';
  if (!f.length && /^\s*(https?:\/\/|data:image\/)\S+\s*$/i.test(t) && !e.target.closest?.('dialog,input,textarea') && !$('dialog[open]')) { e.preventDefault(); return void addUrls(t.trim()); }
  if (f.length && !e.target.closest?.('dialog')) { e.preventDefault(); addFiles(f.map((x, i) => x.name === 'image.png' ? new File([x], 'Pasted picture.png', { type: x.type }) : x)); } });
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('main').classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('main').classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); $('main').classList.remove('drop'); if (e.dataTransfer.files.length && !frozen()) addFiles(e.dataTransfer.files); });
addEventListener('keydown', e => {
  if (e.target.matches?.('input,textarea,select') || $('dialog[open]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); DO.undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && MapView.sels.length) { e.preventDefault(); DO.dup(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && MapView.sels.length) DO.delsel();
  else if (e.key.toLowerCase() === 'i' && !e.ctrlKey && !e.metaKey && view === 'map') togglePanel();
  else if (e.key === ' ' && Film.id && view === 'map' && !e.target.closest?.('button,a')) { e.preventDefault(); Film.toggle(Film.id); }
  else if (e.key === 'Escape') { if (Film.id && MapView.mode === 'explore') Film.stop(); else if (MapView.mode !== 'explore') { MapView.setMode('explore'); drawDeck(); } else if (openId) DO.close(); else if (view === 'map' && MapView.looking && flyBack()) return; else if (view === 'map' && World.id !== ROOT) World.all ? enter(World.id) : enter(World.lens || homeWorld(World.id)); } // one level up
});

// ---- first visit ----------------------------------------------------------------------
async function welcome() {
  const f = await ask('Welcome to your atlas', `<p class="hint" style="margin-bottom:4px">Every picture is an object with its own ID, its own page and its own properties. Your categories are portals: go through one and you are on its canvas.</p>
    <div class="start"><button value="empty">${ic('door-open')}<span><b>Start</b><small>Make your first category, or add pictures.</small></span></button>
    <button value="sync">${ic('cloud')}<span><b>I already have an atlas</b><small>Connect this device and bring everything here.</small></span></button></div>`, '', { bare: true });
  setting.set('started', true); if (f?.choice === 'sync') go('data');
}
async function fromShare() { // pictures that arrived through Android's Share menu
  const m = /[?&]shared=(\d+)/.exec(location.search); if (!m) return;
  const link = new URLSearchParams(location.search).get('link'); history.replaceState(null, '', location.pathname + '#map');
  const files = await dbAll('shared'); if (!files.length) return findUrls(link || '').length ? addUrls(findUrls(link).join('\n'), null) : toast('No picture arrived. Save it first, then share it from your gallery.');
  await dbDo('shared', 'readwrite', s => s.clear()); await addFiles(files, null);
}
let upgrading = null;
const bringAlong = async () => { if (upgrading) return; upgrading = upgrade().catch(e => (console.error(e), null)); const r = await upgrading; upgrading = null; return r; };

(async () => {
  wireDb(); Film.wire(); if (setting.get('look', false)) setLook(true, true);
  const dark = matchMedia('(prefers-color-scheme: dark)'), shade = () => { document.documentElement.dataset.dark = dark.matches ? '1' : '0'; MapView.redraw(); }; shade(); dark.onchange = shade;
  try { await loadAll(); } catch (e) { console.error(e); toast('This browser window does not allow storage. Private windows often block it.'); }
  const came = await bringAlong();
  let q2 = false; onChange(info => { if (info.remote) queueMicrotask(bringAlong); if (q2) return; q2 = true; queueMicrotask(() => { q2 = false; if (openId && !plainOf(openId)) { go(view, null, folder); return; } draw(); }); });
  if (location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('A new version is ready', { reload: true }); });
    navigator.serviceWorker.register('sw.js').then(r => addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => { }); })).catch(e => console.warn(e));
  }
  if (/^#tags/.test(location.hash)) history.replaceState(null, '', '#map'); // an address from an older version
  announce({ remote: true, ids: [] }); route(); Sync.start(); document.fonts?.load('italic 600 20px Fraunces').then(() => MapView.redraw());
  if (location.search.includes('shared=')) { setting.set('started', true); await fromShare(); }
  else if (!setting.get('started') && !S.objs.size) await welcome();
  else if (came && (came.places || came.sets)) await ask('Your atlas has changed', `<p>Islands are gone from the canvas. Every category is now a portal: tap it and you enter its own canvas.</p><ul class="news">${came.sets ? `<li>${came.sets === 1 ? 'Your set of tags is now a category' : `Your ${came.sets} sets of tags are now categories`}, with ${came.sets === 1 ? 'its' : 'their'} tags inside.</li>` : ''}${came.places ? `<li>${plural(came.places, 'place')} went to the trash. All your pictures are still here, with their tags.</li>` : ''}</ul><div class="btns"><button class="btn pri" value="ok" data-ok>Look at it</button></div>`, '', { bare: true });
})();
