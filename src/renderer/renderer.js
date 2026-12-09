'use strict';
/* global api */

const $ = (id) => document.getElementById(id);
const MAX_ROWS = 3000;          // compare table rows
const MAX_CHILDREN = 2000;      // files shown per open folder in the tree

const state = {
  source: null,
  target: null,
  result: null,
  filter: 'todo',
  running: false,
  tab: 'source',
  tree: null,            // root node of the source tree
  excluded: new Set(),   // keys of unchecked files/folders (saved per source)
  open: new Set(),       // keys of expanded folders
  ttree: null,           // root node of the disk (target) tree, read only
  topen: new Set(),      // expanded folders in the disk tree
  tfilter: 'all',        // 'all' | 'only' (only files that are not in the source)
  tdate: 'all',          // 'all' | 'today' | '7' | '30': when the file was written to the disk
  tlog: new Map(),       // key -> { at, action } from the backup log on the disk
  lic: null,             // license status from the main process (trial / free / purchased)
};
// full version: the trial or bought. Until the status arrives, treat it as full (nothing is locked by mistake).
const full = () => !state.lic || state.lic.full;
// a row can be checked for backup: not up to date, and in the free version not a changed file (never replaced)
const canCheck = (it) => it.status !== 'same' && !it.locked;
const AUTO_OPEN_LIMIT = 20000; // above this many files, start with all folders closed
// Sort names like File Explorer: "2" before "10". One collator is much faster than localeCompare.
const COLLATOR = new Intl.Collator('he', { numeric: true, sensitivity: 'base' });

const STATUS_LABEL = { missing: 'חסר בדיסק', changed: 'שונה', same: 'זהה' };

function fmtBytes(n) {
  if (n == null) return '—';
  const units = ['בתים', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return ltr(`${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`);
}
function fmtDate(ms) {
  return ltr(new Date(ms).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }));
}
// Unicode left-to-right isolate, so "7.8 MB" isn't flipped inside RTL text
function ltr(s) { return `⁦${s}⁩`; }
function fmtNum(n) { return n.toLocaleString('he-IL'); }

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Same key rules as the engine: forward slashes, case-insensitive.
function keyOf(rel) { return rel.replace(/\\/g, '/').toLowerCase(); }
function isExcluded(key) {
  const ex = state.excluded;
  if (ex.size === 0) return false;
  if (ex.has(key)) return true;
  for (let i = key.lastIndexOf('/'); i > 0; i = key.lastIndexOf('/', i - 1)) {
    if (ex.has(key.slice(0, i))) return true;
  }
  return false;
}

/* ---------------- source tree ---------------- */

function buildTree(files) {
  const root = { name: '', key: '', dir: true, children: new Map(), depth: 0 };
  const byKey = new Map();
  for (const f of files) {
    const parts = f.rel.split(/[\\/]/);
    let node = root;
    let key = '';
    for (let i = 0; i < parts.length; i++) {
      key = key ? `${key}/${parts[i].toLowerCase()}` : parts[i].toLowerCase();
      const last = i === parts.length - 1;
      let child = node.children.get(parts[i].toLowerCase());
      if (!child) {
        child = last
          ? { name: parts[i], key, dir: false, size: f.size, depth: i + 1, rel: f.rel, birth: f.birthtimeMs }
          : { name: parts[i], key, dir: true, children: new Map(), depth: i + 1 };
        node.children.set(parts[i].toLowerCase(), child);
        byKey.set(key, child);
      }
      node = child;
    }
  }
  // sort: folders first, then files, by name; and sum sizes
  (function finish(n) {
    if (!n.dir) return;
    const kids = [...n.children.values()];
    kids.forEach(finish);
    kids.sort((a, b) => (a.dir === b.dir ? COLLATOR.compare(a.name, b.name) : a.dir ? -1 : 1));
    n.kids = kids;
    n.fileCount = kids.reduce((a, k) => a + (k.dir ? k.fileCount : 1), 0);
    n.size = kids.reduce((a, k) => a + k.size, 0);
  })(root);
  root.byKey = byKey;
  return root;
}

function eachFile(node, fn) {
  if (!node.dir) { fn(node); return; }
  for (const k of node.kids) eachFile(k, fn);
}

// Count checked files and their bytes under each folder in one pass (folder checkbox state + totals).
function countChecked(root) {
  const on = new Map();
  const bytes = new Map();
  (function walk(n, parentOff) {
    const off = parentOff || state.excluded.has(n.key);
    if (!n.dir) { on.set(n.key, off ? 0 : 1); bytes.set(n.key, off ? 0 : n.size); return; }
    let c = 0;
    let b = 0;
    for (const k of n.kids) { walk(k, off); c += on.get(k.key); b += bytes.get(k.key); }
    on.set(n.key, c);
    bytes.set(n.key, b);
  })(root, false);
  return { on, bytes };
}

// After a change, store the smallest set of keys: a fully unchecked folder is saved as the folder,
// so files added to it later stay unchecked, and new files elsewhere are included.
// Linear in the number of files, so it stays fast on very large trees.
function setChecked(node, checked) {
  const off = new Set();
  (function mark(n, parentOff) {
    const o = parentOff || state.excluded.has(n.key);
    if (!n.dir) { if (o) off.add(n.key); return; }
    for (const k of n.kids) mark(k, o);
  })(state.tree, false);
  eachFile(node, (f) => { if (checked) off.delete(f.key); else off.add(f.key); });
  const next = new Set([...state.excluded].filter((k) => !state.tree.byKey.has(k))); // items not present now
  // returns true when every file under n is unchecked; otherwise adds the unchecked items under n
  (function collect(n) {
    const parts = [];
    let all = true;
    for (const k of n.kids) {
      if (!k.dir) { if (off.has(k.key)) parts.push(k.key); else all = false; continue; }
      if (collect(k)) parts.push(k.key); else all = false;
    }
    if (all && n !== state.tree) return true;
    parts.forEach((p) => next.add(p));
    return false;
  })(state.tree);
  state.excluded = next;
  api.setExcluded(state.source, [...next]);
  render();
}

const ICON = { vid: '🎬', img: '🖼️', doc: '📄', aud: '🎵', zip: '🗜️', lnk: '🔗', other: '📄' };
function fileType(name) {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (['mp4', 'mov', 'avi', 'mkv', 'wmv', 'm4v', 'webm'].includes(ext)) return 'vid';
  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'heic', 'tif', 'tiff'].includes(ext)) return 'img';
  if (['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg'].includes(ext)) return 'aud';
  if (['zip', '7z', 'rar'].includes(ext)) return 'zip';
  if (ext === 'lnk' || ext === 'url') return 'lnk';
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt'].includes(ext)) return 'doc';
  return 'other';
}

function renderTree() {
  const root = state.tree;
  if (!root) return;
  const { on, bytes } = countChecked(root);
  const out = [];
  (function draw(n) {
    const kids = n.kids;
    const shown = kids.slice(0, MAX_CHILDREN);
    for (const k of shown) {
      const pad = 14 + (k.depth - 1) * 22;
      const total = k.dir ? k.fileCount : 1;
      const c = on.get(k.key);
      const state3 = c === total ? 'checked' : c > 0 ? 'mixed' : '';
      const type = k.dir ? 'dir' : fileType(k.name);
      const isOpen = state.open.has(k.key);
      out.push(`<div class="row${c === 0 ? ' off' : ''}" data-pad="${pad}">
        <span class="twisty ${k.dir ? (isOpen ? '' : 'closed') : 'none'}" data-t="${esc(k.key)}">▾</span>
        <input type="checkbox" data-k="${esc(k.key)}" ${state3 === 'checked' ? 'checked' : ''} ${state3 === 'mixed' ? 'data-mixed="1"' : ''}>
        <span class="ico ${type}">${k.dir ? '📁' : ICON[type]}</span>
        <span class="name${k.dir ? ' dirname' : ''}">${esc(k.name)}</span>
        <span class="meta">${k.dir ? `${fmtNum(k.fileCount)} קבצים · ` : ''}${fmtBytes(k.size)}</span>
      </div>`);
      if (k.dir && isOpen) draw(k);
    }
    if (kids.length > shown.length) {
      out.push(`<div class="row more" data-pad="${14 + n.depth * 22}">ועוד ${fmtNum(kids.length - shown.length)} פריטים בתיקייה הזו</div>`);
    }
  })(root);
  if (!root.kids.length) out.push('<div class="row more">אין קבצים בתיקיית המקור.</div>');
  $('tree').innerHTML = out.join('');
  // indent through the style property (inline style attributes are blocked by the CSP)
  $('tree').querySelectorAll('[data-pad]').forEach((row) => { row.style.paddingRight = `${row.dataset.pad}px`; });
  $('tree').querySelectorAll('[data-mixed]').forEach((cb) => { cb.indeterminate = true; });

  const sel = on.get('');
  const selBytes = bytes.get('');
  $('sourceInfo').textContent = `נבחרו ${fmtNum(sel)} מתוך ${fmtNum(root.fileCount)} קבצים · ${fmtBytes(selBytes)}`;
  $('cSource').textContent = fmtNum(root.fileCount);
}

$('tree').addEventListener('change', (e) => {
  const k = e.target.dataset.k;
  if (k == null || state.running) return;
  setChecked(state.tree.byKey.get(k), e.target.checked);
});
$('tree').addEventListener('click', (e) => {
  const t = e.target.closest('.twisty');
  if (!t || t.classList.contains('none')) return;
  const k = t.dataset.t;
  if (state.open.has(k)) state.open.delete(k); else state.open.add(k);
  renderTree();
});

async function loadSource() {
  state.running = true;
  notice('');
  render();
  showProgress(true);
  setProgress('קורא את הקבצים בתיקיית המקור…', null);
  const [saved, res] = await Promise.all([api.getExcluded(state.source), api.listSource(state.source)]);
  showProgress(false);
  state.running = false;
  if (res.locked) { render(); return; }
  if (res.cancelled) { notice('הקריאה בוטלה.', 'warn'); render(); return; }
  if (res.error) { notice(esc(res.error), 'error'); render(); return; }
  state.excluded = new Set(saved || []);
  setTree(res.files);
  if (res.errors && res.errors.length) {
    notice(`לא ניתן היה לקרוא ${fmtNum(res.errors.length)} פריטים:<ul>${res.errors.slice(0, 50).map((er) => `<li dir="ltr">${esc(er.rel)} — ${esc(er.message)}</li>`).join('')}</ul>`, 'warn');
  }
  render();
}

function setTree(files) {
  const firstTime = !state.tree;
  state.tree = buildTree(files);
  if (firstTime) state.open = autoOpen(state.tree);
  markTarget();
}

// Open the top-level folders so the user sees the structure, unless the tree is huge.
function autoOpen(root) {
  if (root.fileCount > AUTO_OPEN_LIMIT) return new Set();
  return new Set(root.kids.filter((k) => k.dir).map((k) => k.key));
}

/* ---------------- disk (target) tree, read only ---------------- */

function setTargetTree(files) {
  const firstTime = !state.ttree;
  state.ttree = buildTree(files);
  if (firstTime) state.topen = autoOpen(state.ttree);
  markTarget();
}

// For each disk file: is it also in the source, and when was it written to the disk
// (the backup log when it has the file, otherwise the creation date on the disk).
// For each disk folder: how many files are only on the disk, and the latest write.
function markTarget() {
  const root = state.ttree;
  if (!root) return;
  const src = state.tree ? state.tree.byKey : null;
  (function walk(n) {
    if (!n.dir) {
      const s = src && src.get(n.key);
      n.inSource = !!(s && !s.dir);
      const logged = state.tlog.get(n.key);
      n.written = logged ? logged.at : (n.birth || 0);
      n.fromLog = !!logged;
      n.action = logged ? logged.action : '';
      return n.inSource ? 0 : 1;
    }
    let only = 0;
    let onlyBytes = 0;
    let last = 0;
    for (const k of n.kids) {
      only += walk(k);
      onlyBytes += k.dir ? k.onlyBytes : (k.inSource ? 0 : k.size);
      if (k.written > last) last = k.written;
    }
    n.only = only;
    n.onlyBytes = onlyBytes;
    n.written = last;
    return only;
  })(root);
}

function dateFrom() {
  if (state.tdate === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  if (state.tdate === '7') return Date.now() - 7 * 864e5;
  if (state.tdate === '30') return Date.now() - 30 * 864e5;
  return 0;
}

function renderTargetTree() {
  const root = state.ttree;
  if (!root) return;
  const onlyMode = state.tfilter === 'only';
  const from = dateFrom();
  const fileMatch = (f) => (!onlyMode || !f.inSource) && f.written >= from;
  // files matching both filters under each folder (one pass)
  const match = new Map();
  let matchBytes = 0;
  (function count(n) {
    let c = 0;
    for (const k of n.kids) {
      if (k.dir) c += count(k);
      else if (fileMatch(k)) { c++; matchBytes += k.size; }
    }
    match.set(n.key, c);
    return c;
  })(root);
  const filtered = onlyMode || from > 0;

  const out = [];
  (function draw(n) {
    const kids = filtered ? n.kids.filter((k) => (k.dir ? match.get(k.key) > 0 : fileMatch(k))) : n.kids;
    const shown = kids.slice(0, MAX_CHILDREN);
    for (const k of shown) {
      const type = k.dir ? 'dir' : fileType(k.name);
      const isOpen = state.topen.has(k.key);
      let badge;
      if (k.dir) badge = k.only ? `<span class="tbadge only">${fmtNum(k.only)} רק בדיסק</span>` : '<span class="tbadge both">הכול גם במקור</span>';
      else badge = k.inSource ? '<span class="tbadge both">גם במקור</span>' : '<span class="tbadge only">רק בדיסק</span>';
      let when = '';
      if (k.written) {
        const tip = k.dir ? 'הקובץ האחרון שנכתב לתיקייה הזו'
          : k.fromLog ? `לפי יומן הגיבויים: ${k.action}` : 'לפי תאריך היצירה של הקובץ בדיסק';
        when = `<span class="when${k.fromLog ? ' log' : ''}" title="${esc(tip)}">${k.dir ? 'עדכון אחרון' : 'נכתב'} ${fmtDate(k.written)}</span>`;
      }
      out.push(`<div class="row" data-pad="${14 + (k.depth - 1) * 22}">
        <span class="twisty ${k.dir ? (isOpen ? '' : 'closed') : 'none'}" data-t="${esc(k.key)}">▾</span>
        <span class="ico ${type}">${k.dir ? '📁' : ICON[type]}</span>
        <span class="name${k.dir ? ' dirname' : ''}">${esc(k.name)}</span>
        ${badge}
        ${when}
        <span class="meta">${k.dir ? `${fmtNum(filtered ? match.get(k.key) : k.fileCount)} קבצים · ` : ''}${fmtBytes(k.size)}</span>
      </div>`);
      if (k.dir && isOpen) draw(k);
    }
    if (kids.length > shown.length) {
      out.push(`<div class="row more" data-pad="${14 + n.depth * 22}">ועוד ${fmtNum(kids.length - shown.length)} פריטים בתיקייה הזו</div>`);
    }
  })(root);
  if (!out.length) out.push(`<div class="row more">${filtered ? 'אין קבצים שמתאימים לסינון.' : 'אין קבצים בתיקייה הזו בדיסק.'}</div>`);
  $('ttree').innerHTML = out.join('');
  $('ttree').querySelectorAll('[data-pad]').forEach((row) => { row.style.paddingRight = `${row.dataset.pad}px`; });

  let info = `${fmtNum(root.fileCount)} קבצים בדיסק · ${fmtBytes(root.size)}`;
  if (state.tree) info += ` · ${fmtNum(root.only)} מהם רק בדיסק (${fmtBytes(root.onlyBytes)})`;
  if (filtered) info += ` · מוצגים ${fmtNum(match.get(''))} (${fmtBytes(matchBytes)})`;
  $('targetInfo').textContent = info;
  $('cTarget').textContent = fmtNum(root.fileCount);
  document.querySelectorAll('.chip[data-tf]').forEach((c) => c.classList.toggle('active', c.dataset.tf === state.tfilter));
  document.querySelectorAll('.chip[data-td]').forEach((c) => c.classList.toggle('active', c.dataset.td === state.tdate));
}

$('ttree').addEventListener('click', (e) => {
  const t = e.target.closest('.twisty');
  if (!t || t.classList.contains('none')) return;
  const k = t.dataset.t;
  if (state.topen.has(k)) state.topen.delete(k); else state.topen.add(k);
  renderTargetTree();
});
document.querySelectorAll('.chip[data-tf]').forEach((c) => c.addEventListener('click', () => { state.tfilter = c.dataset.tf; renderTargetTree(); }));
document.querySelectorAll('.chip[data-td]').forEach((c) => c.addEventListener('click', () => { state.tdate = c.dataset.td; renderTargetTree(); }));

function setTargetLog(entries) {
  state.tlog = new Map((entries || []).map(([key, at, action]) => [key, { at, action }]));
}

async function loadTarget() {
  state.running = true;
  notice('');
  render();
  showProgress(true);
  setProgress('קורא את הקבצים בתיקייה שבדיסק…', null);
  const res = await api.listFolder(state.target);
  const log = await api.readLog(state.target);
  showProgress(false);
  state.running = false;
  if (res.locked) { render(); return; }
  if (res.cancelled) { notice('הקריאה בוטלה.', 'warn'); render(); return; }
  if (res.error) { notice(esc(res.error), 'error'); render(); return; }
  setTargetLog(log);
  setTargetTree(res.files);
  if (res.errors && res.errors.length) {
    notice(`לא ניתן היה לקרוא ${fmtNum(res.errors.length)} פריטים בדיסק:<ul>${res.errors.slice(0, 50).map((er) => `<li dir="ltr">${esc(er.rel)} — ${esc(er.message)}</li>`).join('')}</ul>`, 'warn');
  }
  render();
}

/* ---------------- common ---------------- */

function updateButtons() {
  $('scanBtn').disabled = state.running || !state.source || !state.target;
  $('pickSource').disabled = state.running;
  $('pickTarget').disabled = state.running;
  $('backupBtn').disabled = state.running || selected().length === 0;
  ['allOn', 'allOff', 'refreshSource'].forEach((id) => { $(id).disabled = state.running || !state.tree; });
  $('refreshTarget').disabled = state.running || !state.target;
}

function notice(html, kind = '') {
  const n = $('notice');
  if (!html) { n.hidden = true; return; }
  n.className = 'notice ' + kind;
  n.innerHTML = html;
  n.hidden = false;
}

function showProgress(on) {
  $('progress').hidden = !on;
  if (!on) { $('progressFill').style.width = '0'; $('progressFile').textContent = ''; }
}
function setProgress(text, ratio, file) {
  $('progressText').textContent = text;
  $('progressFill').style.width = ratio == null ? '100%' : `${Math.min(100, ratio * 100).toFixed(1)}%`;
  $('progressFile').textContent = file || '';
}

async function pick(which) {
  const title = which === 'source' ? 'בחר תיקיית מקור' : 'בחר תיקייה בדיסק החיצוני';
  const dir = await api.pickFolder(title);
  if (!dir) return;
  state[which] = dir;
  $(which === 'source' ? 'sourcePath' : 'targetPath').textContent = dir;
  $(which === 'source' ? 'sourcePath' : 'targetPath').title = dir;
  state.result = null;
  if (!full()) { state.tab = 'compare'; render(); return; }
  if (which === 'source') {
    state.tree = null;
    state.tab = 'source';
    await loadSource();
    return;
  }
  state.ttree = null;
  state.tfilter = 'all';
  if (!state.tree) state.tab = 'target';
  await loadTarget();
}

function selected() {
  if (!state.result) return [];
  return state.result.items.filter((it) => canCheck(it) && it.checked);
}

function visibleItems() {
  if (!state.result) return [];
  const f = state.filter;
  return state.result.items.filter((it) => (f === 'todo' ? it.status !== 'same' : it.status === f));
}

function render() {
  const r = state.result;
  const hasSource = !!state.tree;
  const hasTarget = !!state.ttree;
  const anything = hasSource || hasTarget || !!r || !!state.source || !!state.target;
  const lockedTab = !full() && (state.tab === 'source' || state.tab === 'target');
  $('empty').hidden = anything;
  $('tabs').hidden = !anything;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === state.tab));
  $('pSource').hidden = state.tab !== 'source' || !anything;
  $('pSourceEmpty').hidden = true;
  if (state.tab === 'source' && !hasSource) { $('pSource').hidden = true; $('pSourceEmpty').hidden = !anything; }
  $('pTarget').hidden = state.tab !== 'target' || !hasTarget;
  $('pTargetEmpty').hidden = state.tab !== 'target' || hasTarget || !anything;
  $('pCompare').hidden = !r || state.tab !== 'compare';
  $('pCompareEmpty').hidden = !!r || state.tab !== 'compare' || !anything;
  $('pLocked').hidden = !lockedTab || !anything;
  if (lockedTab) { $('pSource').hidden = $('pSourceEmpty').hidden = $('pTarget').hidden = $('pTargetEmpty').hidden = true; }
  document.querySelectorAll('.tab[data-tab="source"], .tab[data-tab="target"]').forEach((t) => t.classList.toggle('locked', !full()));
  updateButtons();
  $('cSource').textContent = !full() ? '🔒' : hasSource ? fmtNum(state.tree.fileCount) : '–';
  $('cTarget').textContent = !full() ? '🔒' : hasTarget ? fmtNum(state.ttree.fileCount) : '–';
  $('cCompare').textContent = r ? fmtNum(r.summary.missing + r.summary.changed) : '–';
  // draw only the visible tab: trees of a big disk are expensive to build as HTML
  if (state.tab === 'source' && hasSource) renderTree();
  if (state.tab === 'target' && hasTarget) renderTargetTree();
  if (!r || state.tab !== 'compare') return;

  const s = r.summary;
  $('sMissing').textContent = fmtNum(s.missing);
  $('sChanged').textContent = fmtNum(s.changed);
  $('sSame').textContent = fmtNum(s.same);
  const selBytes = selected().reduce((a, it) => a + it.size, 0);
  $('sBytes').textContent = fmtBytes(selBytes);

  document.querySelectorAll('.stat').forEach((b) => b.classList.toggle('active', b.dataset.filter === state.filter));

  const items = visibleItems();
  const shown = items.slice(0, MAX_ROWS);
  const rows = shown.map((it, i) => {
    const checkable = canCheck(it);
    return `<tr class="${it.status}">
      <td class="c-check">${checkable ? `<input type="checkbox" data-i="${i}" ${it.checked ? 'checked' : ''}>` : ''}</td>
      <td><span class="badge ${it.status}">${STATUS_LABEL[it.status]}</span>${it.reason && it.reason !== STATUS_LABEL[it.status] ? `<span class="reason">${esc(it.reason)}</span>` : ''}</td>
      <td class="path">${esc(it.rel)}</td>
      <td>${fmtBytes(it.size)}</td>
      <td>${fmtDate(it.mtimeMs)}</td>
    </tr>`;
  });
  $('rows').innerHTML = rows.join('');
  $('rows').querySelectorAll('input[type=checkbox]').forEach((cb) => {
    cb.addEventListener('change', () => {
      shown[Number(cb.dataset.i)].checked = cb.checked;
      render();
    });
  });

  const sel = selected();
  let info = `${fmtNum(sel.length)} קבצים מסומנים לגיבוי (${fmtBytes(selBytes)})`;
  if (items.length > MAX_ROWS) info += ` · מוצגים ${fmtNum(MAX_ROWS)} הראשונים מתוך ${fmtNum(items.length)}`;
  if (!full()) info += ` · בגרסה החינמית: עד ${fmtNum(state.lic.maxFiles)} קבצים או ${fmtBytes(state.lic.maxBytes)} בכל גיבוי`;
  $('listInfo').textContent = info;
  const lockedCount = r.items.filter((it) => it.locked).length;
  $('lockedNote').hidden = !lockedCount;
  $('lockedNote').innerHTML = lockedCount
    ? `${fmtNum(lockedCount)} קבצים השתנו במקור. בגרסה החינמית מגבים רק קבצים חסרים, ולא מחליפים ולא מוחקים שום קובץ בדיסק. <span class="link" data-upgrade="1">בגרסה המלאה</span> הם מוחלפים והגרסה הקודמת נשמרת.`
    : '';

  const checkable = items.filter(canCheck);
  $('checkAll').disabled = checkable.length === 0;
  $('checkAll').checked = checkable.length > 0 && checkable.every((it) => it.checked);

  $('skipped').hidden = !r.excludedCount;
  $('skipped').textContent = r.excludedCount
    ? `${fmtNum(r.excludedCount)} קבצים לא נבחרו בלשונית "קבצים במקור", ולכן לא הושוו ולא יגובו.`
    : '';
}

async function scan() {
  state.running = true;
  state.result = null;
  notice('');
  render();
  showProgress(true);
  setProgress('סורק את המקור…', null);
  const res = await api.scan(state.source, state.target, [...state.excluded]);
  showProgress(false);
  state.running = false;

  if (res.cancelled) { notice('הסריקה בוטלה.', 'warn'); render(); return; }
  if (res.error) { notice(esc(res.error), 'error'); render(); return; }

  // the scan read the source again, so the tree shows files added since the last time
  if (res.sourceFiles) setTree(res.sourceFiles);
  if (res.targetFiles) setTargetTree(res.targetFiles);

  res.items.forEach((it) => {
    it.locked = !full() && it.status === 'changed';
    if (it.locked) it.reason = 'מוחלף רק בגרסה המלאה';
    it.checked = canCheck(it);
  });
  state.result = res;
  state.filter = res.summary.missing + res.summary.changed > 0 ? 'todo' : 'same';
  state.tab = 'compare';

  const parts = [];
  if (res.items.length === 0) {
    parts.push('<b>לא נבחרו קבצים לגיבוי.</b> סמן קבצים בלשונית "קבצים במקור".');
  } else if (res.summary.missing + res.summary.changed === 0) {
    parts.push('<b>הדיסק מעודכן.</b> כל הקבצים שנבחרו כבר קיימים בדיסק, ואין מה לגבות.');
  } else {
    parts.push(`נמצאו <b>${fmtNum(res.summary.missing)}</b> קבצים חסרים ו-<b>${fmtNum(res.summary.changed)}</b> קבצים שונים. בדוק את הרשימה ולחץ <b>גבה את המסומנים</b>.`);
  }
  if (res.onlyInTarget) parts.push(`<br>${fmtNum(res.onlyInTarget)} קבצים קיימים רק בדיסק. לא נוגעים בהם.`);
  if (res.freeBytes != null) parts.push(`<br>מקום פנוי בדיסק: ${fmtBytes(res.freeBytes)}.`);
  if (res.errors.length) {
    parts.push(`<br>לא ניתן היה לקרוא ${fmtNum(res.errors.length)} פריטים:<ul>${res.errors.slice(0, 50).map((e) => `<li dir="ltr">${esc(e.rel)} — ${esc(e.message)}</li>`).join('')}</ul>`);
  }
  const allDone = res.items.length > 0 && res.summary.missing + res.summary.changed === 0;
  notice(parts.join(''), res.errors.length || res.items.length === 0 ? 'warn' : (allDone ? 'ok' : ''));
  render();
}

async function doBackup() {
  let items = selected().map(({ rel, size, targetRel }) => ({ rel, size, targetRel }));
  if (!items.length) return;
  if (!full()) {
    const { maxFiles, maxBytes } = state.lic;
    const total = items.reduce((a, it) => a + it.size, 0);
    if (items.length > maxFiles || total > maxBytes) {
      const part = [];
      let b = 0;
      for (const it of items) {
        if (part.length >= maxFiles || b + it.size > maxBytes) break;
        part.push(it);
        b += it.size;
      }
      const body = `סימנת <b>${fmtNum(items.length)}</b> קבצים (<b>${fmtBytes(total)}</b>). בגרסה החינמית אפשר לגבות עד ${fmtNum(maxFiles)} קבצים או ${fmtBytes(maxBytes)} בכל פעם.` +
        `<span class="muted">אפשר לגבות עכשיו את ${fmtNum(part.length)} הראשונים ולהמשיך בגיבוי הבא, או לשדרג לגרסה המלאה (${esc(state.lic.price)}, תשלום אחד) ולגבות הכול בבת אחת.</span>`;
      const choice = await ask('מעבר לגבול של הגרסה החינמית', body, 'שדרוג לגרסה המלאה', part.length ? `גבה ${fmtNum(part.length)} קבצים` : '');
      if (choice === true) { upgrade(); return; }
      if (choice !== 'alt') return;
      items = part;
    }
  }
  const bytes = items.reduce((a, it) => a + it.size, 0);
  const free = state.result.freeBytes;
  if (free != null && bytes > free) {
    notice(`אין מספיק מקום בדיסק: צריך ${fmtBytes(bytes)}, ופנויים רק ${fmtBytes(free)}. בטל סימון של חלק מהקבצים.`, 'error');
    return;
  }
  const changed = items.filter((it) => it.targetRel).length;
  const body = `יועתקו <b>${fmtNum(items.length)}</b> קבצים (<b>${fmtBytes(bytes)}</b>) לדיסק.` +
    (changed ? `<span class="muted">${fmtNum(changed)} קבצים קיימים כבר בדיסק בגרסה אחרת. הגרסה הקודמת שלהם תישמר בתיקייה "_גרסאות קודמות".</span>` : '');
  if (!(await ask('לגבות עכשיו?', body, 'גבה'))) return;

  state.running = true;
  notice('');
  render();
  showProgress(true);
  setProgress('מתחיל גיבוי…', 0);
  const res = await api.backup(state.source, state.target, items);
  showProgress(false);
  state.running = false;

  if (res.error) {
    notice(esc(res.error) + (res.code ? ' <span class="link" data-upgrade="1">שדרוג לגרסה המלאה</span>' : ''), 'error');
    render();
    return;
  }

  const parts = [];
  parts.push(res.cancelled ? '<b>הגיבוי הופסק.</b> ' : '<b>הגיבוי הסתיים.</b> ');
  parts.push(`הועתקו ${fmtNum(res.copied)} קבצים (${fmtBytes(res.bytes)}).`);
  if (res.versioned) {
    parts.push(`<br>${fmtNum(res.versioned)} גרסאות קודמות נשמרו. <span class="link" data-open="${esc(res.versionsRoot)}">פתח את התיקייה</span>`);
  }
  if (res.failed.length) {
    parts.push(`<br>${fmtNum(res.failed.length)} קבצים נכשלו:<ul>${res.failed.slice(0, 50).map((e) => `<li dir="ltr">${esc(e.rel)} — ${esc(e.message)}</li>`).join('')}</ul>`);
  }
  parts.push('<br><span class="link" data-rescan="1">סרוק שוב כדי לוודא שהכול גובה</span>');
  notice(parts.join(''), res.failed.length || res.cancelled ? 'warn' : 'ok');

  // mark what was copied as up to date
  const copied = new Set(res.copiedRels);
  for (const it of state.result.items) {
    if (copied.has(it.rel)) { it.status = 'same'; it.reason = 'גובה עכשיו'; it.checked = false; }
  }
  state.result.summary = summarize(state.result.items);

  // show the copied files on the "files on the disk" tab right away, written now
  if (res.copiedRels.length) {
    const now = Date.now();
    const sizes = new Map(items.map((it) => [keyOf(it.rel), it]));
    const files = [];
    const copiedKeys = new Set(res.copiedRels.map(keyOf));
    if (state.ttree) eachFile(state.ttree, (f) => { if (!copiedKeys.has(f.key)) files.push({ rel: f.rel, size: f.size, birthtimeMs: f.birth }); });
    for (const rel of res.copiedRels) {
      const it = sizes.get(keyOf(rel));
      const relOnDisk = (it && it.targetRel) || rel;
      files.push({ rel: relOnDisk, size: it ? it.size : 0, birthtimeMs: now });
      state.tlog.set(keyOf(relOnDisk), { at: now, action: it && it.targetRel ? 'הוחלף (הגרסה הקודמת נשמרה)' : 'הועתק' });
    }
    setTargetTree(files);
  }
  if (res.logError) notice(`${$('notice').innerHTML}<br>לא ניתן היה לכתוב את יומן הגיבויים בדיסק: ${esc(res.logError)}`, 'warn');
  render();
}

// styled confirm dialog instead of window.confirm
function ask(title, html, okText = 'אישור', altText = '') {
  return new Promise((resolve) => {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    $('modalOk').textContent = okText;
    $('modalAlt').textContent = altText;
    $('modalAlt').hidden = !altText;
    $('modal').hidden = false;
    $('modalOk').focus();
    const done = (v) => {
      $('modal').hidden = true;
      $('modalOk').onclick = $('modalCancel').onclick = $('modalAlt').onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape') done(false); };
    $('modalOk').onclick = () => done(true);
    $('modalAlt').onclick = () => done('alt');
    $('modalCancel').onclick = () => done(false);
    document.addEventListener('keydown', onKey);
  });
}

function summarize(items) {
  const s = { missing: 0, changed: 0, same: 0 };
  for (const it of items) s[it.status]++;
  return s;
}

api.onScanProgress((p) => {
  if (p.phase === 'list') setProgress(`קורא את הקבצים בתיקיית המקור… ${fmtNum(p.count)} קבצים`, null);
  else if (p.phase === 'scan-source') setProgress(`סורק את המקור… ${fmtNum(p.count)} קבצים`, null);
  else if (p.phase === 'scan-target') setProgress(`סורק את הדיסק… ${fmtNum(p.count)} קבצים`, null);
  else if (p.phase === 'hash') {
    setProgress(`משווה תוכן של קבצים בספק… ${fmtNum(p.done)} מתוך ${fmtNum(p.total)}`, p.totalBytes ? p.bytes / p.totalBytes : p.done / p.total, p.rel);
  }
});
api.onBackupProgress((p) => {
  setProgress(`מגבה… ${fmtNum(p.done)} מתוך ${fmtNum(p.total)} קבצים · ${fmtBytes(p.bytes)} מתוך ${fmtBytes(p.totalBytes)}`,
    p.totalBytes ? p.bytes / p.totalBytes : p.done / Math.max(1, p.total), p.rel);
});

$('pickSource').addEventListener('click', () => pick('source'));
$('pickTarget').addEventListener('click', () => pick('target'));
$('scanBtn').addEventListener('click', scan);
$('backupBtn').addEventListener('click', doBackup);
$('cancelBtn').addEventListener('click', () => { api.cancel(); setProgress('מבטל…', null); });
$('checkAll').addEventListener('change', (e) => {
  visibleItems().forEach((it) => { if (canCheck(it)) it.checked = e.target.checked; });
  render();
});
$('allOn').addEventListener('click', () => setChecked(state.tree, true));
$('allOff').addEventListener('click', () => setChecked(state.tree, false));
$('refreshSource').addEventListener('click', loadSource);
$('refreshTarget').addEventListener('click', loadTarget);
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { state.tab = t.dataset.tab; render(); }));
document.querySelectorAll('.stat').forEach((b) => b.addEventListener('click', () => { state.filter = b.dataset.filter; render(); }));
$('notice').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.open) api.openFolder(t.dataset.open);
  if (t.dataset.rescan) scan();
  if (t.dataset.upgrade) upgrade();
});
$('pLocked').addEventListener('click', (e) => { if (e.target.closest('[data-upgrade]')) upgrade(); });
$('lockedNote').addEventListener('click', (e) => { if (e.target.dataset.upgrade) upgrade(); });
$('upgradeBtn').addEventListener('click', upgrade);
$('endTrialBtn').addEventListener('click', async () => {
  const st = await api.endTrial();
  if (!st) return;
  state.lic = st;
  // the free version: no file lists, changed files locked
  state.tree = null;
  state.ttree = null;
  if (state.tab !== 'compare') state.tab = 'compare';
  renderLicense();
  notice('גרסת בדיקה: הניסיון הסתיים, ועכשיו פועלת הגרסה החינמית.', 'warn');
  if (state.result) await scan(); else render();
});

/* ---------------- free / full version ---------------- */

function renderLicense() {
  const st = state.lic;
  if (!st) return;
  $('lic').hidden = false;
  $('lic').className = `lic ${st.state}`;
  if (st.state === 'purchased') $('licText').textContent = 'גרסה מלאה ✓';
  else if (st.state === 'trial') $('licText').textContent = `גרסה מלאה · ניסיון חינם: עוד ${fmtNum(st.daysLeft)} ${st.daysLeft === 1 ? 'יום' : 'ימים'}`;
  else $('licText').textContent = 'גרסה חינמית';
  $('upgradeBtn').hidden = st.state === 'purchased';
  $('upgradeBtn').textContent = `שדרוג לגרסה המלאה · ${st.price}`;
  $('endTrialBtn').hidden = !st.testBuild || st.state === 'free';
}

async function upgrade() {
  const st = state.lic;
  if (!st || st.state === 'purchased') return;
  const row = (name, free, paid) => `<tr><td>${name}</td><td>${free}</td><td>${paid}</td></tr>`;
  const body = `<table class="compare-plans">
      <tr><th></th><th>חינם</th><th>גרסה מלאה</th></tr>
      ${row('סריקה והשוואה', '✔', '✔')}
      ${row('גיבוי של קבצים חסרים', `עד ${fmtNum(st.maxFiles)} קבצים או ${fmtBytes(st.maxBytes)} בכל פעם`, 'בלי גבול')}
      ${row('החלפת קבצים שהשתנו, עם שמירת הגרסה הקודמת', '—', '✔')}
      ${row('רשימת הקבצים במקור ובדיסק, ובחירה מה לגבות', '—', '✔')}
      ${row('יומן הגיבויים ותאריך הכתיבה לדיסק', '—', '✔')}
    </table>
    <span class="muted">${esc(st.price)}, תשלום אחד, בלי מנוי. הקנייה דרך החנות של מייקרוסופט.${st.testBuild ? ' <b>גרסת בדיקה: הקנייה מדומה ולא עולה כסף.</b>' : ''}</span>`;
  if (!(await ask('גרסה מלאה', body, st.testBuild ? 'קנה (קנייה מדומה)' : `קנה · ${st.price}`))) return;
  const res = await api.buy();
  if (!res.ok) {
    notice('הקנייה תיפתח כשהאפליקציה תפורסם בחנות של מייקרוסופט.', 'warn');
    return;
  }
  state.lic = res.status;
  renderLicense();
  notice('<b>תודה! הגרסה המלאה פתוחה.</b>', 'ok');
  // reload what the free version hid
  if (state.source && state.target && state.result) await scan();
  else {
    if (state.source) await loadSource();
    if (state.target) await loadTarget();
  }
  render();
}

api.licenseStatus().then((st) => { state.lic = st; renderLicense(); render(); });

render();
