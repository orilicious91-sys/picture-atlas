// ---------------------------------------------------------------
// store.js : where everything is kept, on this device.
// The browser has a small database built in, called IndexedDB.
//   objs   : one row per object (pictures, places, properties)
//   img    : the picture files, { id, full, thumb }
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
const get = id => { if (isTagThing(id)) return TagMap.get(id); const o = S.objs.get(id); return o && !o.del ? o : null; };
const propsOf = on => live('prop').filter(p => p.on === on).sort((a, b) => (a.added || 0) - (b.added || 0));
const onChange = fn => S.listeners.push(fn);
const announce = info => { S.rev++; S.listeners.forEach(fn => fn(info)); };

async function loadAll() {
  for (const o of await dbAll('objs')) S.objs.set(o.id, o);
  S.have = new Set(await dbKeys('img'));
  // files of pictures deleted for ever can go now; those in the trash stay
  const old = [...S.have].filter(id => { const o = S.objs.get(id); return o?.del && !o.bin; });
  if (old.length) { await dbDel('img', old); old.forEach(id => S.have.delete(id)); }
}

async function save(list, { undo = true, remote = false } = {}) {
  if (!remote && list.some(o => o.ref || ((o.tag || o.set) && o.t === 'place'))) list = TagMap.real(list); // from the tag map: see tags.js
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
const patch = (id, change, opt) => { const o = get(id); if (o) return save([{ ...o, ...change }], opt); };

async function undoLast() {
  const before = S.undo.pop();
  if (before) await save(before, { undo: false });
  return !!before;
}

// ---- the trash ------------------------------------------------------
// Deleting marks an object with del:true, which hides it everywhere, and
// "bin" keeps everything needed to bring it back:
//   at = when, b = what was deleted together, kids = what stood on it and stayed
// Deleting for ever leaves only a small marker (tomb), so the other device
// deletes it too.
const tomb = o => ({ id: o.id, t: o.t, del: true });
const binned = (o, more = {}) => ({ ...o, del: true, bin: { at: Date.now(), b: o.id + '.' + Date.now(), ...more } });
const inBin = () => [...S.objs.values()].filter(o => o.del && o.bin);

async function removeObjects(ids) {
  const out = [], gone = new Set(ids), at = Date.now();
  for (const id of ids) {
    const o = get(id);
    if (!o) continue;
    if (o.t === 'set') { out.push(tomb(o)); continue; }
    const head = chain(S.objs, o).find(p => gone.has(p.id)) || o, kids = []; // an island and what goes with it are one thing in the trash
    // what was inside a deleted place stays where it is, one level up
    if (o.t === 'place') for (const k of S.objs.values()) if (!k.del && k.parent === id && !gone.has(k.id)) {
      const up = chain(S.objs, o).reverse().find(p => !gone.has(p.id)), to = up ? up.id : null;
      kids.push([k.id, to]); out.push({ ...k, parent: to });
    }
    out.push(binned(o, { at, b: head.id + '.' + at, ...(kids.length ? { kids } : {}) }));
  }
  await save(out);
}

// bring back everything that was deleted together
async function restoreBin(b) {
  const list = inBin().filter(o => o.bin.b === b), back = new Map();
  for (const { del, bin, ...o } of list) back.set(o.id, o);
  const lives = id => { const o = back.get(id) || S.objs.get(id); return o && !o.del ? o : null; };
  for (const o of back.values()) if ((o.t === 'place' || o.t === 'photo') && o.parent && !lives(o.parent)) { // its island is gone: see what is there now
    const p = o.t === 'photo' && isPlaced(o) ? placeAt(S.objs, o.x, o.y) : null; o.parent = p ? p.id : null;
  }
  for (const { id, t, tag, name, bin } of list) {
    for (const [kid, to] of bin.kids || []) { const k = back.get(kid) || get(kid); if (k && (k.parent || null) === to) back.set(kid, { ...k, parent: id }); } // back onto the island, unless you moved it since
    if (t === 'tagland') for (const pic of bin.pics || []) { const o = back.get(pic) || get(pic); if (o && !(o.tags || []).some(x => tagKey(x) === tag)) back.set(pic, { ...o, tags: [...(o.tags || []), name] }); }
  }
  await save([...back.values()]);
}

// delete for ever: no undo, and the picture files go too
async function forget(b) {
  const list = inBin().filter(o => b == null || o.bin.b === b), ids = new Set(list.map(o => o.id));
  await save(list.map(tomb), { undo: false });
  S.undo = S.undo.map(step => step.filter(o => !ids.has(o.id))).filter(step => step.length);
  await dbDel('img', [...ids]); ids.forEach(id => S.have.delete(id)); return ids;
}

async function putImage(id, full, thumb) {
  await dbPut('img', [{ id, full, thumb }]);
  S.have.add(id);
  otherTabs && otherTabs.postMessage({ have: id });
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
