// ---------------------------------------------------------------
// notes.js : the notes of a picture. A note is an object of its own:
//   { id:'N-…', t:'note', of:'P-…', name: its title, body, added }
// The body is plain text, one line per paragraph, the same way Time tree
// writes its notes, so search and sync need nothing special:
//   "- " list, "1. " numbered, "- [ ] " checkbox, "# " heading,
//   ![](img:ID) a picture: one of yours (P-…) or a file added only here (A-…)
// The editor below comes from Time tree.
// ---------------------------------------------------------------

// ---- from text to what you see in the editor ---------------------------------
const CHECK = /^(\s*)(?:[-*]\s+)?\[( |x|X)\]\s?(.*)$/;
// Web addresses become links: "https://…", "www.…" and [label](https://…). Only http and https.
const URLRE = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)|\b((?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}])/gi;
function inline(t) {
  t = String(t); let out = '', last = 0;
  t.replace(URLRE, (m, label, href, bare, off) => {
    if (off < last) return m;
    if (bare) { // keep a closing bracket that belongs to the address, as in …/wiki/Time_(unit)
      let k = off + m.length;
      while (t[k] === ')' && (bare.split('(').length > bare.split(')').length)) { bare += ')'; m += ')'; k++; }
    }
    out += esc(t.slice(last, off));
    const url = href || (/^www\./i.test(bare) ? 'https://' + bare : bare);
    out += '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label || bare) + '</a>';
    last = off + m.length; return m;
  });
  return out + esc(t.slice(last));
}
const IMGLINE = /^\s*!\[([^\]\n]{0,300})\]\((img:[A-Za-z0-9_-]{1,64}|https:\/\/[^\s)]+)\)\s*$/;
const IMGREF = /!\[[^\]\n]{0,300}\]\(img:([A-Za-z0-9_-]{1,64})\)/g;
function editorHTML(body) {
  const lines = String(body || '').replace(/\r/g, '').split('\n');
  while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
  const ind = sp => Math.min(6, Math.floor(sp.replace(/\t/g, '  ').length / 2));
  const txt = t => inline(t) || '<br>';
  return lines.map(line => {
    let m;
    if ((m = line.match(IMGLINE))) {
      const src = m[2], cap = m[1].trim(), w = /^(\d{2,3})%$/.exec(cap);
      return '<figure class="nimg" contenteditable="false" data-k="img" data-src="' + esc(src) + '"' + (w ? ' data-w="' + w[1] + '"' : cap ? ' data-cap="' + esc(cap) + '"' : '') + '>' +
        (src.startsWith('img:') ? '<img data-img="' + esc(src.slice(4)) + '" alt="' + esc(w ? 'Picture' : cap || 'Picture') + '">' : '<img src="' + esc(src) + '" alt="' + esc(cap || 'Picture') + '" referrerpolicy="no-referrer">') + '</figure>';
    }
    if ((m = line.match(CHECK))) return '<div data-k="chk" data-on="' + (m[2].toLowerCase() === 'x' ? 1 : 0) + '" data-ind="' + ind(m[1]) + '"><span class="cb" contenteditable="false"></span>' + txt(m[3]) + '</div>';
    if ((m = line.match(/^(\s*)[-*]\s+(.*)$/))) return '<div data-k="li" data-ind="' + ind(m[1]) + '">' + txt(m[2]) + '</div>';
    if ((m = line.match(/^(\s*)\d+[.)]\s+(.*)$/))) return '<div data-k="ol" data-ind="' + ind(m[1]) + '">' + txt(m[2]) + '</div>';
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) return '<div data-k="h' + m[1].length + '">' + txt(m[2]) + '</div>';
    return '<div data-k="p">' + txt(line) + '</div>';
  }).join('');
}
function notePreview(body, n) {
  return String(body || '').split('\n').map(l => l.replace(IMGLINE, '').replace(/\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/g, '$1').replace(CHECK, '$3').replace(/^\s*([-*]|\d+[.)]|#{1,3})\s+/, '').trim()).filter(Boolean).join(' · ').slice(0, n || 140);
}

// ---- the editor: like a word processor -----------------------------------------
// One block per line. What you see is what is saved: the blocks are turned back into
// the text of the note at every change.
const ED_LIST = ['li', 'ol', 'chk'];
function edBlock(k) { const d = document.createElement('div'); d.dataset.k = k; if (ED_LIST.includes(k)) d.dataset.ind = '0'; if (k === 'chk') { d.dataset.on = '0'; d.append(edCb()); } d.append(document.createElement('br')); return d; }
function edCb() { const s = document.createElement('span'); s.className = 'cb'; s.contentEditable = 'false'; return s; }
function edText(node) {
  let s = '';
  for (const c of node.childNodes) {
    if (c.nodeType === 3) s += c.nodeValue;
    else if (c.nodeType === 1 && !c.classList.contains('cb') && c.tagName !== 'BR') {
      if (c.tagName === 'A') { const t = c.textContent, h = c.getAttribute('href') || ''; s += !h || /^(https?:\/\/|www\.)/i.test(t.trim()) ? t : '[' + t + '](' + h + ')'; }
      else s += edText(c);
    }
  }
  return s.replace(/[\u200b\r\n]/g, '').replace(/\u00a0/g, ' ');
}
function edSerialize(ed) {
  const out = []; let n = 0;
  for (const b of ed.children) {
    const k = b.dataset.k || 'p';
    if (k === 'img') { out.push('![' + (b.dataset.w ? b.dataset.w + '%' : b.dataset.cap || '') + '](' + b.dataset.src + ')'); n = 0; continue; }
    const t = edText(b), ind = '  '.repeat(Math.min(6, +b.dataset.ind || 0));
    if (k === 'ol') { out.push(ind + (++n) + '. ' + t); continue; }
    n = 0;
    if (k === 'li') out.push(ind + '- ' + t);
    else if (k === 'chk') out.push(ind + '- [' + (b.dataset.on === '1' ? 'x' : ' ') + '] ' + t);
    else if (/^h[123]$/.test(k)) out.push('#'.repeat(+k[1]) + ' ' + t);
    else out.push(t);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}
// keeps the blocks tidy after the browser edits them: every line a block, checkboxes with their box, empty lines tall
function edNormalize(ed) {
  for (const n of [...ed.childNodes]) {
    if (n.nodeType === 3) { if (!n.nodeValue.replace(/[\u200b\s]/g, '')) { n.remove(); continue; } const d = edBlock('p'); d.textContent = ''; n.replaceWith(d); d.append(n); continue; }
    if (n.nodeType !== 1) { n.remove(); continue; }
    if (n.tagName === 'FIGURE') { n.dataset.k = 'img'; n.contentEditable = 'false'; continue; }
    if (n.tagName !== 'DIV') { if (n.tagName === 'BR') { n.replaceWith(edBlock('p')); continue; } const d = edBlock('p'); d.textContent = ''; n.replaceWith(d); d.append(n); continue; }
    for (const c of [...n.children].reverse()) if (c.tagName === 'DIV' || c.tagName === 'FIGURE' || c.tagName === 'P') n.after(c); // nested blocks come out
    const k = n.dataset.k || (n.dataset.k = 'p');
    const cbs = n.querySelectorAll('.cb');
    if (k === 'chk') { for (let i = 1; i < cbs.length; i++) cbs[i].remove(); if (!cbs.length) n.prepend(edCb()); else if (n.firstChild !== cbs[0]) n.prepend(cbs[0]); }
    else cbs.forEach(c => c.remove());
    for (const x of n.querySelectorAll('*:not(a):not(br):not(.cb)')) x.replaceWith(...x.childNodes); // no hidden formatting
    if (!edText(n) && !n.querySelector('br')) n.append(document.createElement('br'));
  }
  if (!ed.firstElementChild) ed.append(edBlock('p'));
  if (ed.lastElementChild.dataset.k === 'img') ed.append(edBlock('p'));
}
const edBlockOf = (ed, node) => { while (node && node.parentNode !== ed) node = node.parentNode; return node && node.parentNode === ed ? node : null; };
function edCaretBlock(ed) { const s = getSelection(); return s.rangeCount && ed.contains(s.anchorNode) ? edBlockOf(ed, s.anchorNode) : null; }
function edStart(b) { const r = document.createRange(); const cb = b.querySelector(':scope > .cb'); if (cb) r.setStartAfter(cb); else r.setStart(b, 0); return r; }
function edCaretOffset(b) {
  const s = getSelection(); if (!s.rangeCount || !b.contains(s.anchorNode)) return -1;
  const r = edStart(b); r.setEnd(s.anchorNode, s.anchorOffset); return r.toString().replace(/\u200b/g, '').length;
}
function edPlace(b, off) { // put the caret off characters into a block (-1: at the end)
  const sel = getSelection(), r = document.createRange();
  const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest && n.parentNode.closest('.cb') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n, left = off, last = null;
  while ((n = w.nextNode())) { last = n; if (off >= 0 && left <= n.nodeValue.length) { r.setStart(n, left); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); return; } left -= n.nodeValue.length; }
  if (last && off < 0) { r.setStart(last, last.nodeValue.length); }
  else { const br = b.querySelector(':scope > br'); if (br) r.setStartBefore(br); else { const st = edStart(b); r.setStart(st.startContainer, st.startOffset); } }
  r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
}
const ED_URL = /\b(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}]/gi;
function edLinkify(b, skipCaret) { // web addresses typed or pasted become links
  const off = skipCaret ? edCaretOffset(b) : -2;
  const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest('a,.cb') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
  let changed = false, pos = 0;
  const starts = new Map(); { const w2 = edStart(b); let acc = 0; const w3 = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let t; while ((t = w3.nextNode())) { if (t.parentNode.closest('.cb')) continue; starts.set(t, acc); acc += t.nodeValue.length; } void w2; void pos; }
  for (const tn of nodes) {
    const text = tn.nodeValue, hits = []; let m; ED_URL.lastIndex = 0;
    while ((m = ED_URL.exec(text))) { const at = (starts.get(tn) || 0) + m.index; if (off >= at && off <= at + m[0].length) continue; hits.push([m.index, m.index + m[0].length, m[0]]); }
    for (const [s0, e0, u] of hits.reverse()) {
      const r = document.createRange(); r.setStart(tn, s0); r.setEnd(tn, e0);
      const a = document.createElement('a'); a.href = /^www\./i.test(u) ? 'https://' + u : u; a.target = '_blank'; a.rel = 'noopener noreferrer';
      r.surroundContents(a); changed = true;
    }
  }
  if (changed && off >= 0) edPlace(b, off);
  return changed;
}
function edSetKind(b, k) {
  const cb = b.querySelector(':scope > .cb');
  b.dataset.k = k;
  if (ED_LIST.includes(k)) { if (!b.dataset.ind) b.dataset.ind = '0'; } else delete b.dataset.ind;
  if (k === 'chk') { if (!cb) b.prepend(edCb()); if (!b.dataset.on) b.dataset.on = '0'; } else { if (cb) cb.remove(); delete b.dataset.on; }
}
function edFigure(src, w) {
  const f = document.createElement('figure'); f.className = 'nimg'; f.contentEditable = 'false'; f.dataset.k = 'img'; f.dataset.src = src; if (w) f.dataset.w = w;
  const im = document.createElement('img'); im.alt = 'Picture';
  if (src.startsWith('img:')) im.dataset.img = src.slice(4); else { im.src = src; im.referrerPolicy = 'no-referrer'; }
  f.append(im); return f;
}

function noteEditor(box, body, onChange, said, bigView) {
  const ed = box;
  ed.className = 'ned'; ed.contentEditable = 'true'; ed.spellcheck = true;
  ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true'); ed.setAttribute('aria-label', 'Note text');
  ed.innerHTML = body.trim() ? editorHTML(body) : '';
  edNormalize(ed); fillNotePics(ed);
  let lastBlock = ed.firstElementChild, lastOff = 0;
  const changed = () => { edNormalize(ed); ed.classList.toggle('blank', !edSerialize(ed)); onChange(edSerialize(ed)); };
  ed.classList.toggle('blank', !body.trim());
  const follow = () => { const b = edCaretBlock(ed); if (b) { lastBlock = b; lastOff = edCaretOffset(b); } };
  document.addEventListener('selectionchange', follow);
  const here = () => edCaretBlock(ed) || (lastBlock && lastBlock.isConnected ? lastBlock : ed.lastElementChild);
  const split = () => {
    const sel = getSelection(); if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0); if (!r.collapsed) r.deleteContents();
    const b = edBlockOf(ed, r.startContainer); if (!b) return;
    if (b.dataset.k === 'img') { const p = edBlock('p'); b.after(p); edPlace(p, 0); changed(); return; }
    const k = b.dataset.k || 'p';
    if (ED_LIST.includes(k) && !edText(b).trim()) { // Enter on an empty list line leaves the list
      if (+b.dataset.ind > 0) b.dataset.ind = String(+b.dataset.ind - 1); else edSetKind(b, 'p');
      edPlace(b, 0); changed(); return;
    }
    edLinkify(b, false);
    const s2 = getSelection().getRangeAt(0);
    const tail = document.createRange(); tail.setStart(s2.startContainer, s2.startOffset); tail.setEnd(b, b.childNodes.length);
    const frag = tail.extractContents();
    const nb = edBlock(/^h/.test(k) ? 'p' : k); nb.textContent = ''; if (k === 'chk') nb.append(edCb()); if (b.dataset.ind) nb.dataset.ind = b.dataset.ind;
    for (const c of frag.querySelectorAll ? frag.querySelectorAll('.cb') : []) c.remove();
    nb.append(frag);
    b.after(nb);
    edNormalize(ed);
    edPlace(nb, 0); nb.scrollIntoView({ block: 'nearest' });
    changed();
  };
  ed.addEventListener('beforeinput', e => {
    const t = e.inputType;
    if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); split(); return; }
    if (t && t.startsWith('format')) { e.preventDefault(); return; }
    if (t === 'deleteContentBackward') {
      const sel = getSelection(), b = edCaretBlock(ed);
      if (!b || !sel.isCollapsed || edCaretOffset(b) !== 0) return;
      if (b.dataset.k !== 'p') { e.preventDefault(); if (ED_LIST.includes(b.dataset.k) && +b.dataset.ind > 0) b.dataset.ind = String(+b.dataset.ind - 1); else edSetKind(b, 'p'); edPlace(b, 0); changed(); return; }
      const prev = b.previousElementSibling;
      if (prev && prev.dataset.k === 'img') { e.preventDefault(); removePic(prev); return; }
    }
  });
  ed.addEventListener('input', e => {
    const b = edCaretBlock(ed);
    if (b && e.inputType === 'insertText' && e.data === ' ') {
      const off = edCaretOffset(b), head = edText(b).slice(0, off);
      const kinds = { '- ': 'li', '* ': 'li', '1. ': 'ol', '1) ': 'ol', '[] ': 'chk', '[ ] ': 'chk', '- [ ] ': 'chk', '# ': 'h1', '## ': 'h2', '### ': 'h3' };
      if ((b.dataset.k === 'p' || (b.dataset.k === 'li' && head === '[ ] ')) && kinds[head.replace(/\u00a0/g, ' ')]) { // typing shortcuts, like in Notion
        const r = edStart(b); const s = getSelection(); r.setEnd(s.anchorNode, s.anchorOffset); r.deleteContents();
        edSetKind(b, kinds[head.replace(/\u00a0/g, ' ')]); edNormalize(ed); edPlace(b, 0);
      } else edLinkify(b, true);
    }
    changed();
  });
  ed.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const b = edCaretBlock(ed); if (!b || !ED_LIST.includes(b.dataset.k)) return;
    e.preventDefault();
    const off = edCaretOffset(b);
    b.dataset.ind = String(Math.max(0, Math.min(6, (+b.dataset.ind || 0) + (e.shiftKey ? -1 : 1))));
    edPlace(b, off); changed();
  });
  ed.addEventListener('focusout', () => { let any = false; for (const b of ed.children) if (b.dataset.k !== 'img' && edLinkify(b, false)) any = true; if (any) changed(); });
  // links open; checkboxes tick; pictures show their buttons
  ed.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (a && ed.contains(a)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); return; }
    const cb = e.target.closest('.cb');
    if (cb) { const b = cb.parentNode; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; changed(); return; }
    const bt = e.target.closest('[data-pw]');
    if (bt) { const f = bt.closest('figure'); const w = bt.dataset.pw; if (w === 'view') { const im = f.querySelector('img'); if (im && im.src) bigView(im.src); } else if (w === 'del') removePic(f); else { if (w === '100') delete f.dataset.w; else f.dataset.w = w; changed(); } return; }
    const f = e.target.closest('figure.nimg');
    for (const x of ed.querySelectorAll('figure.sel')) if (x !== f) { x.classList.remove('sel'); const t = x.querySelector('.ptools'); if (t) t.remove(); }
    if (f && !f.classList.contains('sel')) {
      f.classList.add('sel');
      f.insertAdjacentHTML('beforeend', '<span class="ptools"><button type="button" data-pw="33">Small</button><button type="button" data-pw="50">Medium</button><button type="button" data-pw="100">Full width</button>' +
        '<button type="button" data-pw="view" aria-label="Open the picture full screen">⤢</button><button type="button" data-pw="del" aria-label="Remove the picture">Remove</button></span>');
    }
  });
  const removePic = f => {
    const next = f.nextElementSibling, prev = f.previousElementSibling, keep = f;
    f.remove(); edNormalize(ed); changed();
    said('Picture removed', () => { keep.classList.remove('sel'); const t = keep.querySelector('.ptools'); if (t) t.remove(); if (next && next.isConnected) next.before(keep); else if (prev && prev.isConnected) prev.after(keep); else ed.append(keep); changed(); });
  };
  // pasting: pictures are added, text comes in plain (web addresses become links)
  ed.addEventListener('paste', e => {
    const files = e.clipboardData ? [...e.clipboardData.files].filter(x => /^image\//.test(x.type)) : [];
    e.preventDefault();
    if (files.length) { addPicsFrom(files); return; }
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (!text) return;
    const lines = text.replace(/\r/g, '').split('\n');
    document.execCommand('insertText', false, lines[0]);
    let b = edCaretBlock(ed);
    if (lines.length > 1 && b) {
      const off = edCaretOffset(b);
      const tail = document.createRange(); const s = getSelection(); tail.setStart(s.anchorNode, s.anchorOffset); tail.setEnd(b, b.childNodes.length);
      const rest = tail.extractContents();
      const tmp = document.createElement('div'); tmp.innerHTML = editorHTML(lines.slice(1).join('\n'));
      const blocks = [...tmp.children]; let after = b;
      for (const x of blocks) { after.after(x); after = x; }
      const lastText = after.dataset.k === 'img' ? (() => { const p = edBlock('p'); p.textContent = ''; after.after(p); return p; })() : after;
      const end = edText(lastText).length; lastText.append(rest);
      edNormalize(ed); fillNotePics(ed); edPlace(lastText, end); void off;
    }
    for (const x of ed.children) if (x.dataset.k !== 'img') edLinkify(x, true);
    changed();
  });
  ed.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  ed.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); addPicsFrom([...e.dataTransfer.files]); } });
  let addPicsFrom = () => {};
  return {
    setAdder(fn) { addPicsFrom = fn; }, stop() { document.removeEventListener('selectionchange', follow); }, text: () => edSerialize(ed),
    insertImages(ids) { // pictures go in at the line you're on, each on its own line
      let b = here(), after = b;
      if (b && ED_LIST.includes(b.dataset.k) && !edText(b).trim()) edSetKind(b, 'p'); // an empty bullet gives way to the picture
      const emptyLine = b && b.dataset.k === 'p' && !edText(b);
      for (const id of ids) { const f = edFigure('img:' + id); if (emptyLine) b.before(f); else { after.after(f); after = f; } }
      edNormalize(ed); fillNotePics(ed);
      const target = emptyLine ? b : (after.nextElementSibling && after.nextElementSibling.dataset.k === 'p' && !edText(after.nextElementSibling) ? after.nextElementSibling : (() => { const p = edBlock('p'); after.after(p); return p; })());
      ed.focus(); edPlace(target, 0); changed();
    },
    toggle(k) { // toolbar: list, numbered, checkbox, heading
      const b = here(); if (!b || b.dataset.k === 'img') return;
      const off = Math.max(0, b === lastBlock ? lastOff : edCaretOffset(b));
      edSetKind(b, b.dataset.k === k ? 'p' : k); edNormalize(ed);
      ed.focus(); edPlace(b, Math.min(off, edText(b).length)); changed();
    },
    set(t) { ed.innerHTML = t.trim() ? editorHTML(t) : ''; edNormalize(ed); fillNotePics(ed); ed.classList.toggle('blank', !t.trim()); lastBlock = ed.firstElementChild; lastOff = 0; }, // another device changed it
    focus() { ed.focus(); edPlace(ed.lastElementChild.dataset.k === 'img' ? ed.lastElementChild.previousElementSibling || ed.lastElementChild : ed.lastElementChild, -1); }
  };
}

// ---- the notes of a picture ----------------------------------------------------
const picsInNote = body => [...String(body || '').matchAll(IMGREF)].map(m => m[1]);
let noteMap = null, noteRev = -1; // the notes of each picture, worked out once per change
function notesOf(id) {
  if (noteRev !== S.rev) { noteMap = new Map(); noteRev = S.rev; for (const n of S.objs.values()) if (n.t === 'note' && !n.del) { const l = noteMap.get(n.of); l ? l.push(n) : noteMap.set(n.of, [n]); } for (const l of noteMap.values()) l.sort((a, b) => (a.added || 0) - (b.added || 0)); }
  return noteMap.get(id) || [];
}
const noteText = id => notesOf(id).map(n => n.name + ' ' + String(n.body || '').replace(IMGREF, ' ')).join(' '); // for the search
function noteCards(o) {
  return `<div class="sec"><h3>Notes</h3><div class="notes">${notesOf(o.id).map(n => { const p = picsInNote(n.body).map(id => S.objs.get(id)).find(q => q && (S.have.has(q.id) || linkOf(q))), say = notePreview(n.body, 160);
    return `<button type="button" class="ncard" data-note="${n.id}"><span class="nt"><b>${esc(n.name || 'Untitled note')}</b>${say ? `<span class="np">${esc(say)}</span>` : ''}<small>${new Date(n.up > 1e12 ? n.up : n.added).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>${p ? thumb(p) : ''}</button>`; }).join('')}</div>${small('newnote', 'plus', 'New note')}</div>`;
}

// the pictures inside a note, in full size
const noteUrls = new Map();
async function fillNotePics(root) {
  for (const im of root.querySelectorAll('img[data-img]:not([src])')) {
    const id = im.dataset.img, o = S.objs.get(id); let u = noteUrls.get(id) || null;
    if (!u && S.have.has(id)) { const row = await dbGet('img', id); if (row) { u = noteUrls.get(id) || URL.createObjectURL(row.full); noteUrls.set(id, u); } } else if (!u) { u = linkOf(o); im.referrerPolicy = 'no-referrer'; }
    const old = im.parentNode?.querySelector('.nmiss'); if (u) { im.src = u; im.hidden = false; old?.remove(); continue; }
    im.hidden = true; if (!old) im.insertAdjacentHTML('afterend', `<span class="nmiss">${o && (!o.del || o.bin) ? 'This picture is on its way from your other device.' : 'This picture was deleted.'}</span>`);
  }
}

// ---- the window of a note ------------------------------------------------------
let noteNow = null; // the note that is open
function openNote(id, of) {
  const was = id ? plainOf(id) : null; if (id && !was) return; const d = $('#notedlg'), pic = plainOf(was ? was.of : of); if (!pic) return;
  let cur = was ? { ...was } : { id: newId('N', S.objs), t: 'note', of: pic.id, name: '', body: '', added: Date.now() }, there = !!was, first = true, timer = 0, sayT = 0;
  const dirty = () => { const s = S.objs.get(cur.id); return !s || s.del ? !!(cur.name.trim() || cur.body.trim()) : s.name !== cur.name || s.body !== cur.body; };
  const keep = async () => { clearTimeout(timer); timer = 0; if (!cur || !dirty()) return; const undo = first; first = false; there = true; $('[data-n=del]', d).hidden = false; await save([{ ...(S.objs.get(cur.id) || {}), ...cur }], { undo }); }; // one step of Undo for the whole visit
  const later = () => { clearTimeout(timer); timer = setTimeout(keep, 600); };
  d.innerHTML = `<div class="nhead"><button type="button" class="ofpic" data-n="done" aria-label="Back to ${esc(nameOf(pic))}">${thumb(pic)}<span>${esc(nameOf(pic))}</span></button><span class="gap"></span><button type="button" class="ib" data-n="del" aria-label="Delete this note" title="Delete this note" ${there ? '' : 'hidden'}>${ic('trash-2')}</button><button type="button" class="btn sm pri" data-n="done">Done</button></div>
    <div class="ntools" role="toolbar" aria-label="Formatting">${[['li', 'list', 'List'], ['ol', 'list-ordered', 'Numbered'], ['chk', 'square-check', 'Checkbox'], ['h1', 'heading', 'Heading']].map(([k, i, t]) => `<button type="button" class="btn sm" data-tk="${k}">${ic(i, 17)}${t}</button>`).join('')}<button type="button" class="btn sm" data-n="pic">${ic('image-plus', 17)}Picture</button><input type="file" accept="image/*" multiple hidden></div>
    <div class="npage"><textarea class="ntitle" rows="1" maxlength="300" placeholder="Title" aria-label="Title of the note">${esc(cur.name)}</textarea><div class="ntext" data-ph="Write here. Web addresses become links, and pictures sit in the text."></div></div>
    <div class="nsay" role="status" hidden></div>`;
  const title = $('.ntitle', d), page = $('.npage', d), grow = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
  const said = (msg, undo) => { const s = $('.nsay', d); s.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`; s.hidden = false; clearTimeout(sayT); sayT = setTimeout(() => { s.hidden = true; }, undo ? 6500 : 3200); if (undo) $('button', s).onclick = () => { s.hidden = true; undo(); }; };
  const bigView = src => { const v = document.createElement('div'); v.className = 'nbig'; v.innerHTML = `<img alt=""><button type="button" class="ib" aria-label="Close">${ic('x')}</button>`; $('img', v).src = src; v.onclick = () => v.remove(); d.append(v); $('button', v).focus(); };
  const ed = noteEditor($('.ntext', d), cur.body, t => { cur.body = t; later(); }, said, bigView);
  // ---- pictures in the text
  const put = async list => { const fresh = list.filter(q => q.t === 'asset'); if (fresh.length) await save(fresh.map(a => ({ ...a, n: true, cover: a.id })), { undo: false }); ed.insertImages(list.map(q => q.id)); await keep(); }; // cover: itself, so that a version older than 24 does not tidy it away
  const addFiles = async files => {
    files = files.filter(f => /^image\//.test(typeOf(f))); if (!files.length) return said('Only pictures can go in a note'); const l = []; let bad = 0;
    for (const [i, f] of files.entries()) { if (files.length > 1) said(`Adding ${i + 1} of ${files.length}`); try { const a = await addAsset(f); l.push(a); if (!S.objs.has(a.id)) await save([a], { undo: false }); } catch (e) { console.warn(e); bad++; } }
    if (d.open && l.length) await put(l); if (bad) said(bad === 1 ? 'One picture could not be opened' : `${bad} pictures could not be opened`); else $('.nsay', d).hidden = true;
  };
  ed.setAdder(addFiles);
  const file = $('input[type=file]', d); file.onchange = () => { const l = [...file.files]; file.value = ''; addFiles(l); };
  const choosePics = async () => {
    const pics = [...World.data().pics].reverse(), c = await choose('Picture in this note', [['file', 'upload', 'Upload pictures', 'Only for this note. They are not added to your pictures.'], ['url', 'link', 'Use a URL', 'Paste the address of a picture on the internet.'], pics.length && ['mine', 'images', 'Choose from your pictures', 'Nothing is copied.']].filter(Boolean)); if (!c || !d.open) return;
    if (c === 'file') return file.click();
    if (c === 'url') { const a = await assetFromUrl('Picture in this note').catch(() => null); return a && put([a]); }
    const r = await pickFrom('Choose from your pictures', pics.map(p => ({ id: p.id, name: nameOf(p), icon: thumb(p) })), [], { ok: 'Add' }); if (r?.ids.length) await put(r.ids.map(id => S.objs.get(id)));
  };
  // ---- buttons
  const tools = $('.ntools', d); for (const n of ['pointerdown', 'mousedown']) tools.addEventListener(n, e => { if (e.target.closest('button')) e.preventDefault(); }); // the cursor stays in the text
  d.onclick = async e => {
    if (e.target === d) return d.close(); const b = e.target.closest('[data-tk],[data-n]'); if (!b) return; if (b.dataset.tk) return ed.toggle(b.dataset.tk);
    if (b.dataset.n === 'done') d.close(); if (b.dataset.n === 'pic') choosePics();
    if (b.dataset.n === 'del') { await keep(); const o = S.objs.get(cur.id); cur = null; d.close(); if (o && !o.del) { await removeObjects([o.id]); toast('Note moved to the trash', { undo: true }); } }
  };
  title.oninput = () => { grow(); cur.name = title.value.replace(/\s+/g, ' ').trimStart(); later(); };
  title.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } };
  for (const n of ['dragover', 'dragleave', 'drop']) d['on' + n] = e => { e.preventDefault(); e.stopPropagation(); };
  d.oncancel = e => { const v = $('.nbig', d); if (v) { e.preventDefault(); v.remove(); } };
  d.onclose = () => { if (d.open) return; ed.stop(); clearTimeout(sayT); if (cur) { cur.name = cur.name.trim(); keep(); } else clearTimeout(timer); noteNow = null; d.innerHTML = ''; for (const u of noteUrls.values()) URL.revokeObjectURL(u); noteUrls.clear(); panelFor = null; drawPanel(); };
  noteNow = { keep, seen: info => { // something arrived from the other device
    if (info.image) fillNotePics(d); const s = cur && S.objs.get(cur.id); if (!info.remote || !cur || !there || !info.ids?.includes(cur.id) || timer || !s || s.del || (s.body === cur.body && s.name === cur.name)) return;
    cur = { ...s }; title.value = cur.name; grow(); ed.set(cur.body);
  } };
  d.showModal(); hydrate(d); grow(); page.scrollTop = 0; if (matchMedia('(pointer:fine)').matches) { if (was) ed.focus(); else title.focus(); } else document.activeElement?.blur?.(); // on a phone the keyboard waits until you tap
}
onChange(info => noteNow?.seen(info));
for (const n of ['pagehide', 'visibilitychange']) (n === 'pagehide' ? window : document).addEventListener(n, () => { if (n === 'pagehide' || document.hidden) noteNow?.keep(); }); // leaving the app keeps what you wrote
