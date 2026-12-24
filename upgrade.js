// ---------------------------------------------------------------
// upgrade.js : brings an atlas from before version 12 along.
//   places            -> the trash. Their pictures stay, without a position
//   sets of tags      -> categories, with the tags where they were
//   position of tags  -> kept, on the canvas "Not in a category"
// It looks each time something arrives, in case the other device was still
// on an older version. When there is nothing to do it does nothing.
// ---------------------------------------------------------------
const catFrom = id => 'C-' + id.slice(2); // the same on every device
async function upgrade() {
  const all = [...S.objs.values()].filter(o => !o.del), places = all.filter(o => o.t === 'place'), sets = all.filter(o => o.t === 'tagset').sort((a, b) => (a.added || 0) - (b.added || 0));
  const pics = all.filter(o => o.t === 'photo' && (o.parent || o.x != null)), props = all.filter(o => o.t === 'prop' && o.on === 'place'); if (!places.length && !sets.length && !pics.length && !props.length) return null;
  const out = new Map(), when = Date.now(), raw = id => out.get(id) || S.objs.get(id), add = o => out.set(o.id, o);
  for (const p of places) add({ ...p, del: true, bin: { at: when, b: (chain(S.objs, p)[0] || p).id + '.' + when, pics: pics.filter(o => o.parent === p.id).map(o => o.id) } });
  for (const o of pics) add({ ...o, parent: null, x: null, y: null, w: 0, h: 0, r: 0, back: false });
  for (const p of props) add({ ...p, on: 'cat' });
  const seen = new Set(), tagRec = key => { const id = tagId(key), o = raw(id); return o && !o.del ? o : { id, t: 'tagland', tag: key, fit: true, added: 1 }; };
  for (const k of sets) {
    const id = catFrom(k.id), at = {};
    for (const key of k.has || []) { if (seen.has(key)) continue; seen.add(key); const t = tagRec(key), a = k.at?.[key]; add({ ...t, cat: id }); if (a) at[t.id] = { x: a.x, y: a.y, ...(a.k && a.k !== 1 ? { k: a.k } : {}), ...(a.r ? { r: a.r } : {}) }; }
    add({ id, t: 'cat', name: k.name, parent: null, ...(isHex(k.color) ? { color: k.color } : {}), note: k.note || '', at, added: k.added || when }); add(tomb(k));
  }
  const none = {}; for (const o of all) if (o.t === 'tagland' && !seen.has(o.tag) && o.x != null) none[o.id] = { x: o.x, y: o.y, ...(o.r ? { r: o.r } : {}), ...(o.auto ? { a: 1 } : {}) };
  if (Object.keys(none).length && !S.objs.has(NONE)) add({ ...World.record(NONE), at: none });
  await save([...out.values()], { undo: false }); return { places: places.length, sets: sets.length };
}
