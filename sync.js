// ---------------------------------------------------------------
// sync.js : keeps your devices the same, through a private GitHub
// repository that only you can open.
//   data/*.json : the objects, spread over a few small files
//   photos/     : one file per picture, named after its ID
//   videos/     : a folder per video, cut in parts of 8 MB: 01of03, 02of03…
// Object changes go first (they are tiny), picture files follow.
// ---------------------------------------------------------------
const Sync = (() => {
  let API = 'https://api.github.com';
  const state = { mode: 'off', text: '', left: 0, total: 0, last: 0 };
  let known = { shas: {}, up: {}, commit: null }, files = new Map(), branch = null, running = false, again = false, timer, soon, lastUpload = 0, lastPoll = 0;
  const conf = () => setting.get('gh', null);
  const say = (mode, text = '', more = {}) => { Object.assign(state, { mode, text, left: 0, total: 0 }, more); Sync.onstate && Sync.onstate(state); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  class Stop extends Error { constructor(msg, until) { super(msg); this.until = until; } }

  async function call(path, { method = 'GET', body, raw, ok = [] } = {}, c = conf()) {
    let r;
    try {
      r = await fetch(API + '/repos/' + c.repo + path, {
        method, cache: 'no-store',
        headers: { Authorization: 'Bearer ' + c.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body && JSON.stringify(body)
      });
    } catch (_) { throw new Stop('offline'); }
    if (r.ok) return raw ? r : r.status === 204 ? {} : r.json();
    if (ok.includes(r.status)) return { status: r.status };
    if (r.status === 429 || (r.status === 403 && (r.headers.get('retry-after') || r.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(await r.clone().text())))) {
      const s = +r.headers.get('retry-after') || Math.max(60, (+r.headers.get('x-ratelimit-reset') || 0) - Date.now() / 1000);
      throw new Stop('wait', Date.now() + Math.min(s, 3600) * 1000);
    }
    if (r.status === 401) throw new Stop('GitHub did not accept the key. It may have expired: make a new one and paste it here.');
    if (r.status === 404) throw new Stop('GitHub cannot find that repository, or the key is not allowed to open it.');
    if (r.status === 403) throw new Stop('The key can read the repository but not write to it. It needs “Contents: read and write”.');
    if (r.status >= 500) throw new Stop('GitHub is having trouble right now. Trying again by itself.', Date.now() + 60000);
    throw new Stop('GitHub answered with error ' + r.status + '.');
  }

  const toB64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1] || ''); f.onerror = no; f.readAsDataURL(blob); });
  const textB64 = t => toB64(new Blob([t]));
  async function gitSha(text) { // the fingerprint GitHub will give this file
    const b = new TextEncoder().encode(text), h = new TextEncoder().encode('blob ' + b.length + '\0'), all = new Uint8Array(h.length + b.length);
    all.set(h); all.set(b, h.length);
    return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  const dirty = () => [...S.objs.values()].filter(o => o.up > (known.up[o.id] || 0));

  // step 1: objects. Take what is new there, then send what is new here.
  async function objects() {
    for (let tries = 0; ; tries++) {
      if (!branch) branch = (await call('')).default_branch || 'main';
      let ref = await call('/git/ref/heads/' + encodeURIComponent(branch), { ok: [404, 409] });
      if (ref.status) { // a brand new, empty repository
        await call('/contents/README.md', { method: 'PUT', body: { message: 'Start the atlas', content: await textB64('# Picture atlas data\n\nWritten by the Picture atlas app. Keep this repository private.\n') }, ok: [409, 422] });
        ref = await call('/git/ref/heads/' + encodeURIComponent(branch));
      }
      const commit = ref.object.sha;
      if (commit !== known.commit || !files.size) { // after a restart the list of files has to be read again
        const tree = await call('/git/trees/' + commit + '?recursive=1');
        files = new Map(tree.tree.filter(f => f.type === 'blob').map(f => [f.path, f.sha]));
        const fresh = [];
        for (const [path, sha] of files) if (/^data\/.\.json$/.test(path) && known.shas[path] !== sha) {
          for (const o of await (await call('/git/blobs/' + sha, { raw: true })).json()) { fresh.push(o); known.up[o.id] = Math.max(known.up[o.id] || 0, o.up); }
          known.shas[path] = sha;
        }
        await save(newer(S.objs, fresh), { remote: true });
        known.commit = commit;
        await dbDo('meta', 'readwrite', s => s.put(known, 'sync'));
      }
      const out = dirty();
      if (!out.length) break;
      const shards = [...new Set(out.map(o => shardOf(o.id)))], sent = new Map(), entries = [];
      for (const path of shards) {
        const rows = [...S.objs.values()].filter(o => shardOf(o.id) === path).sort((a, b) => a.id < b.id ? -1 : 1);
        const content = '[\n' + rows.map(o => JSON.stringify(o)).join(',\n') + '\n]\n';
        rows.forEach(o => sent.set(o.id, o.up));
        entries.push({ path, mode: '100644', type: 'blob', content, sha1: await gitSha(content) });
      }
      // files of pictures deleted more than a day ago (so Undo still works today)
      const gone = [...files.keys()].filter(p => /^(photos|videos)\//.test(p) && (o => o?.del && !o.bin && Date.now() - o.up > 864e5)(S.objs.get(p.slice(7).split(/[./]/)[0])));
      const base = await call('/git/commits/' + commit);
      const tree = await call('/git/trees', { method: 'POST', body: { base_tree: base.tree.sha, tree: [...entries.map(({ sha1, ...e }) => e), ...gone.map(path => ({ path, mode: '100644', type: 'blob', sha: null }))] } });
      const made = await call('/git/commits', { method: 'POST', body: { message: `${out.length} change${out.length > 1 ? 's' : ''}`, tree: tree.sha, parents: [commit] } });
      const moved = await call('/git/refs/heads/' + encodeURIComponent(branch), { method: 'PATCH', body: { sha: made.sha, force: false }, ok: [409, 422] });
      if (moved.status) { if (tries > 6) throw new Stop('The other device keeps saving at the same time. Trying again shortly.', Date.now() + 15000); await wait(300 + Math.random() * 900); continue; } // the other device was faster: read again, then retry
      for (const [id, up] of sent) known.up[id] = Math.max(known.up[id] || 0, up);
      for (const e of entries) { known.shas[e.path] = e.sha1; files.set(e.path, e.sha1); }
      gone.forEach(p => files.delete(p));
      known.commit = made.sha;
      await dbDo('meta', 'readwrite', s => s.put(known, 'sync'));
      break;
    }
    lastPoll = Date.now();
  }

  // step 2: picture files, one small step at a time
  const remotePhotos = () => new Map([...files.keys()].filter(p => p.startsWith('photos/')).map(p => [p.slice(7).split('.')[0], p]));
  function todo() {
    const there = remotePhotos(), pics = [...S.objs.values()].filter(o => (o.t === 'photo' || o.t === 'asset') && (!o.del || o.bin)); // the trash travels too
    return { down: pics.filter(o => !S.have.has(o.id) && there.has(o.id)), up: pics.filter(o => S.have.has(o.id) && !there.has(o.id)), there };
  }
  // videos, after all the pictures
  const PART = 8e6, LIMIT = 1e8, wanted = new Set(), got = new Map(); // got: the parts that already arrived
  function partsOf(id) { const l = [...files.keys()].filter(p => p.startsWith(`videos/${id}/`)).sort(), n = +(/of(\d+)$/.exec(l[0] || '')?.[1] || 0); return { l, n, whole: n > 0 && l.length === n }; }
  function videoTodo() {
    const auto = setting.get('vauto', false), down = [], up = [];
    for (const o of S.objs.values()) if (o.video && (!o.del || o.bin)) {
      const here = S.have.has(o.id + '/v'), p = partsOf(o.id);
      if (here && o.vbytes <= LIMIT && !p.whole) { const n = Math.ceil(o.vbytes / PART), pad = i => String(i).padStart(2, '0'); for (let i = 1; i <= n; i++) { const path = `videos/${o.id}/${pad(i)}of${pad(n)}`; if (!files.has(path)) up.push({ o, i, path }); } }
      if (!here && p.whole && (auto || wanted.has(o.id))) p.l.slice(got.get(o.id)?.length || 0).forEach(path => down.push({ o, path }));
    }
    return { down, up };
  }
  async function videoStep() {
    const { down, up } = videoTodo(), left = down.length + up.length; if (!left) return false;
    state.total = Math.max(state.total, left); const o = (down[0] || up[0]).o;
    say('busy', down.length ? 'Getting videos' : 'Sending videos', { left, total: state.total });
    if (down.length) {
      const r = await call('/git/blobs/' + files.get(down[0].path), { raw: true }), l = got.get(o.id) || []; l.push(new Blob([await r.arrayBuffer()])); got.set(o.id, l);
      if (l.length === partsOf(o.id).n) { await putVideo(o.id, new Blob(l, { type: MIME[o.vext] || 'video/mp4' })); got.delete(o.id); wanted.delete(o.id); }
      announce({ remote: true, ids: [o.id], image: true }); return true;
    }
    const gap = 1100 - (Date.now() - lastUpload); if (gap > 0) await wait(gap);
    const { i, path } = up[0], row = await dbGet('img', o.id + '/v'); lastUpload = Date.now();
    const r = await call('/contents/' + path, { method: 'PUT', body: { message: `Add ${o.id}, part ${i}`, content: await toB64(row.full.slice((i - 1) * PART, i * PART)), branch }, ok: [409, 422] });
    if (r.status === 409) { await wait(800); return true; }
    files.set(path, r.content ? r.content.sha : 'there'); return true;
  }
  async function oneStep() {
    const { down, up, there } = todo();
    const left = down.length + up.length;
    if (!left) return videoStep();
    state.total = Math.max(state.total, left);
    say('busy', down.length ? 'Getting pictures' : 'Sending pictures', { left, total: state.total });
    if (down.length) {
      await Promise.all(down.slice(0, 4).map(async o => {
        const path = there.get(o.id), r = await call('/git/blobs/' + files.get(path), { raw: true });
        const full = new Blob([await r.arrayBuffer()], { type: MIME[path.split('.').pop()] || 'image/jpeg' });
        await putImage(o.id, full, (await shrink(full, 360, .8).catch(() => ({ blob: full }))).blob);
        announce({ remote: true, ids: [o.id], image: true });
      }));
      return true;
    }
    const gap = 1100 - (Date.now() - lastUpload); // GitHub asks for a calm pace when writing
    if (gap > 0) await wait(gap);
    const o = up[0], row = await dbGet('img', o.id), path = `photos/${o.id}.${o.ext || 'jpg'}`;
    lastUpload = Date.now();
    const r = await call('/contents/' + path, { method: 'PUT', body: { message: 'Add ' + o.id, content: await toB64(row.full), branch }, ok: [409, 422] });
    if (r.status === 409) { await wait(800); return true; }
    files.set(path, r.content ? r.content.sha : 'there');
    return true;
  }

  async function run() {
    if (!conf()) return say('off');
    if (running) { again = true; return; }
    running = true; clearTimeout(timer);
    let next = 10000; // look again every 10 seconds
    try {
      if (state.mode !== 'busy') say('busy', 'Checking');
      state.total = 0;
      do {
        again = false; await objects();
        while (await oneStep()) if (dirty().length || again || Date.now() - lastPoll > 10000) { again = false; await objects(); }
      } while (again);
      state.last = Date.now(); say('ok');
    } catch (e) {
      if (!(e instanceof Stop)) { console.error(e); say('error', 'Something went wrong while syncing: ' + e.message); next = 60000; }
      else if (e.message === 'offline') say('offline');
      else if (e.until) { say(e.message === 'wait' ? 'wait' : 'error', e.message === 'wait' ? 'GitHub asked for a pause. Continuing at ' + new Date(e.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : e.message); next = Math.max(5000, e.until - Date.now()); }
      else { say('error', e.message); next = 120000; }
    }
    running = false;
    if (conf()) timer = setTimeout(() => document.hidden ? (timer = null) : run(), next);
  }

  onChange(i => { if (!i.remote && conf()) { clearTimeout(soon); soon = setTimeout(run, 2500); } });
  addEventListener('online', () => run());
  addEventListener('visibilitychange', () => { if (conf()) run(); }); // send before leaving, look when coming back

  return {
    state, run, conf, onstate: null, LIMIT,
    // a video that is not on this device yet: can it be fetched, and is it on its way?
    videoThere: id => partsOf(id).whole, videoComing: id => wanted.has(id) || setting.get('vauto', false), videoDone: id => { const p = partsOf(id); return p.n ? (got.get(id)?.length || 0) / p.n : 0; }, getVideo(id) { wanted.add(id); return run(); },
    async start() { known = (await dbDo('meta', 'readonly', s => s.get('sync'))) || known; run(); },
    async connect(repo, token) {
      repo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '');
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Write the repository as name/repository, for example ama/picture-atlas-data.');
      const c = { repo, token: token.trim() };
      let info;
      try { info = await call('', {}, c); } catch (e) { throw new Error(e.message === 'offline' ? 'No connection to GitHub right now.' : e.message === 'wait' ? 'GitHub asked for a pause. Try again in a few minutes.' : e.message); }
      if (!info.private) throw new Error('That repository is public, so anyone could see your pictures. Make it private on GitHub first.');
      known = { shas: {}, up: {}, commit: null }; files = new Map(); branch = info.default_branch || 'main';
      setting.set('gh', c); state.total = 0; run();
    },
    async disconnect() { setting.set('gh', null); clearTimeout(timer); branch = null; known = { shas: {}, up: {}, commit: null }; await dbDo('meta', 'readwrite', s => s.delete('sync')); say('off'); },
    _api(u) { API = u; }
  };
})();
