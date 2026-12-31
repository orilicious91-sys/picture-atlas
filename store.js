// ---------------------------------------------------------------
// store.js : where everything is kept, on this device.
// The browser has a small database built in, called IndexedDB.
//   objs   : one row per object (pictures, categories, tags, properties)
//   img    : the picture files, { id, full, thumb }. A video has two rows: its
//            still image under its ID, and the video itself under ID/v
//   shared : pictures sent here from Android's Share menu, waiting
//   meta   : what the sync already knows about GitHub
// ---------------------------------------------------------------
const DB_NAME = 'picture-atlas';
let dbP;
function openDb() {
  return dbP ||= new Promise((ok, no) => {
    const q = indexedDB.open(DB_NAME, 1);
    q.onupgradeneeded = () => {
      q.result.createObjectStore('objs', { keyPath: 'id' });
      q.result.createObjectStore('img', { keyPath: 'id' });
      q.result.createObjectStore('shared', { autoIncrement: true });
      q.result.createObjectStore('meta');
    };
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
async function dbDo(store, mode, fn) {
  const db = await openDb();
  return new Promise((ok, no) => {
    const tx = db.transaction(store, mode), r = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(r && r.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
const dbAll = store => dbDo(store, 'readonly', s => s.getAll());
const dbGet = (store, id) => dbDo(store, 'readonly', s => s.get(id));
const dbKeys = store => dbDo(store, 'readonly', s => s.getAllKeys());
const dbPut = (store, rows) => dbDo(store, 'readwrite', s => { for (const r of rows) s.put(r); });
const dbDel = (store, ids) => dbDo(store, 'readwrite', s => { for (const i of ids) s.delete(i); });

// ---- the atlas in memory ------------------------------------------
// S.objs holds every object. Never change one directly: make a changed
// copy and hand it to save(), so storage, sync, undo and screen all follow.
const S = { objs: new Map(), have: new Set(), undo: [], listeners: [], rev: 0 }; // rev counts changes

const live = t => [...S.objs.values()].filter(o => o.t === t && !o.del);
const get = id => { if (isTag(id) || isCat(id) || isVal(id) || isSeen(id)) return World.get(id); // see worlds.js
  const o = S.objs.get(id); return o && !o.del ? o : null; };
const propsOf = on => live('prop').filter(p => p.on === on).sort((a, b) => (a.added || 0) - (b.added || 0));
const onChange = fn => S.listeners.push(fn);
const announce = info => { S.rev++; S.listeners.forEach(fn => fn(info)); };

async function loadAll() {
  for (const o of await dbAll('objs')) S.objs.set(o.id, o);
  S.have = new Set(await dbKeys('img'));
  // files of pictures deleted for ever can go now; those in the trash stay
  const old = [...S.have].filter(id => { const o = S.objs.get(id.split('/')[0]); return o?.del && !o.bin; });
  if (old.length) { await dbDel('img', old); old.forEach(id => S.have.delete(id)); }
}

async function save(list, { undo = true, remote = false } = {}) {
  if (!remote && list.some(o => o.ref || o.t === 'place' && World.objs().has(o.id))) list = World.real(list); // from a canvas: see worlds.js
  if (!list.length) return;
  if (!remote) {
    if (undo) { S.undo.push(list.map(o => S.objs.get(o.id) || { id: o.id, t: o.t, del: true, up: 0 })); if (S.undo.length > 60) S.undo.shift(); }
    list = list.map(o => ({ ...o, up: Math.max(Date.now(), (S.objs.get(o.id)?.up || 0) + 1) }));
  }
  for (const o of list) S.objs.set(o.id, o);
  announce({ remote, ids: list.map(o => o.id) });
  otherTabs && otherTabs.postMessage({ list });
  await dbPut('objs', list);
}
const patch = (id, change, opt) => { const o = plainOf(id); if (o) return save([{ ...o, ...change }], opt); };

async function undoLast() {
  const before = S.undo.pop();
  if (before) await save(before, { undo: false });
  return !!before;
}

// ---- the trash ------------------------------------------------------
// Deleting marks an object with del:true, which hides it everywhere, and
// "bin" keeps everything needed to bring it back:
//   at = when, b = what was deleted together, and what it takes to bring it back:
//   pics = the pictures that had a deleted tag, tags and kids = what was in a deleted category
// Deleting for ever leaves only a small marker (tomb), so the other device
// deletes it too.
const tomb = o => ({ id: o.id, t: o.t, del: true });
const binned = (o, more = {}) => ({ ...o, del: true, bin: { at: Date.now(), b: o.id + '.' + Date.now(), ...more } });
const inBin = () => [...S.objs.values()].filter(o => o.del && o.bin);

async function removeObjects(ids, head) { // head: they go in the trash as one thing
  const at = Date.now(); await save(ids.map(id => S.objs.get(id)).filter(o => o && !o.del).map(o => binned(o, { at, b: (head || o.id) + '.' + at })));
}

// bring back everything that was deleted together
async function restoreBin(b) {
  const list = inBin().filter(o => o.bin.b === b), out = new Map(), now = id => out.get(id) || (isTag(id) ? World.tagObj(id) : S.objs.get(id)), lives = id => { const o = now(id); return o && !o.del ? o : null; };
  const asCat = id => hashId(id, 'C-'); for (const { del, bin, ...o } of list) if (o.t === 'place') { // a place from before version 12 comes back as a category
    const id = asCat(o.id), k = o.pts ? 190 / Math.max(o.w, o.h) : 1; out.set(id, { id, t: 'cat', name: o.name || o.form || 'Untitled', parent: o.parent && list.some(q => q.id === o.parent) ? asCat(o.parent) : null, color: o.color, op: o.op, edge: o.edge, note: o.note || '', props: o.props || {}, ...(o.pts ? { pts: o.pts, w: o.w * k, h: o.h * k, cor: o.cor, form: o.form } : {}), added: o.added > 1 ? o.added : Date.now() }); out.set(o.id, tomb(o));
    for (const pic of bin.pics || []) { const q = lives(pic); if (q) out.set(pic, { ...q, cats: [...new Set([...(q.cats || []), id])] }); }
  } else out.set(o.id, o);
  for (const { id, t, tag, word, name, bin } of list) {
    if (t === 'tagland') for (const pic of bin.pics || []) { const o = lives(pic); if (o && !(o.tags || []).some(x => tagKey(x) === tag)) out.set(pic, { ...o, tags: [...(o.tags || []), word || name || tag] }); }
    if (t === 'cat') { for (const [kid, to] of bin.kids || []) { const k = lives(kid); if (k && (k.parent || null) === to) out.set(kid, { ...k, parent: id }); } for (const [tg, to] of bin.tags || []) { const k = lives(tg); if (k && (k.cat || null) === to) out.set(tg, { ...k, cat: id }); } for (const pic of bin.pics || []) { const o = lives(pic); if (o) out.set(pic, { ...o, cats: [...new Set([...(o.cats || []), id])] }); } }
  }
  await save([...out.values()]);
}

// delete for ever: no undo, and the picture files go too
async function forget(b) {
  const list = inBin().filter(o => b == null || o.bin.b === b), ids = new Set(list.map(o => o.id));
  for (const n of S.objs.values()) if (n.t === 'note' && (!n.del || n.bin) && ids.has(n.of) && !ids.has(n.id)) { list.push(n); ids.add(n.id); } // the notes of a picture go with it
  await save(list.map(tomb), { undo: false });
  S.undo = S.undo.map(step => step.filter(o => !ids.has(o.id))).filter(step => step.length);
  // covers, backgrounds and pictures of notes you uploaded that nothing uses any more
  const used = new Set([...S.objs.values()].filter(o => !o.del || o.bin).flatMap(o => o.t === 'note' ? picsInNote(o.body) : o.t === 'asset' ? [] : [o.cover, o.bg?.pic])), idle = live('asset').filter(a => !used.has(a.id));
  if (idle.length) { await save(idle.map(tomb), { undo: false }); idle.forEach(a => ids.add(a.id)); }
  const files = [...ids].flatMap(id => [id, id + '/v']); await dbDel('img', files); files.forEach(id => S.have.delete(id)); return ids;
}

async function putImage(id, full, thumb) {
  await dbPut('img', [{ id, full, thumb }]);
  S.have.add(id);
  otherTabs && otherTabs.postMessage({ have: id });
}

async function putVideo(id, blob) {
  await dbPut('img', [{ id: id + '/v', full: blob }]);
  S.have.add(id + '/v'); otherTabs && otherTabs.postMessage({ have: id + '/v' });
}

// if the atlas is open in two windows on this device, they tell each other
const otherTabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DB_NAME);
if (otherTabs) otherTabs.onmessage = ({ data }) => {
  if (data.have) S.have.add(data.have);
  if (data.list) for (const o of newer(S.objs, data.list)) S.objs.set(o.id, o);
  announce({ remote: true, ids: (data.list || []).map(o => o.id) });
};

// small settings that belong to this device only
const setting = {
  get(k, d) { try { const v = localStorage.getItem('picture-atlas.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem('picture-atlas.' + k) : localStorage.setItem('picture-atlas.' + k, JSON.stringify(v)); } catch (_) { } }
};
