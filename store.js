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
  // files of pictures deleted in an earlier visit can go now
  const old = [...S.have].filter(id => S.objs.get(id)?.del);
  if (old.length) { await dbDel('img', old); old.forEach(id => S.have.delete(id)); }
}

async function save(list, { undo = true, remote = false } = {}) {
  if (!remote && list.some(o => o.ref || (o.tag && o.t === 'place'))) list = TagMap.real(list); // from the tag map: see tags.js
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

// a deleted object leaves a small marker, so the other device deletes it too
const tomb = o => ({ id: o.id, t: o.t, del: true });

async function removeObjects(ids) {
  const out = [], gone = new Set(ids);
  for (const id of ids) {
    const o = get(id);
    if (!o) continue;
    out.push(tomb(o));
    // what was inside a deleted place stays where it is, one level up
    if (o.t === 'place') for (const k of S.objs.values()) if (!k.del && k.parent === id && !gone.has(k.id)) {
      const up = chain(S.objs, o).reverse().find(p => !gone.has(p.id));
      out.push({ ...k, parent: up ? up.id : null });
    }
  }
  await save(out);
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
