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
  tfilter: 'all',        // 'all' | 'only' (only files that are not in the source) | 'dupes' (files that are on the disk more than once)
  tdupes: new Set(),     // keys of disk files that have an identical twin on the disk (from the last scan, full version)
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
// Interface language: ?lang=xx (design preview) or the first Windows language we have; otherwise English.
const LANG = (() => {
  const asked = new URLSearchParams(location.search).get('lang');
  for (const l of [asked, ...(navigator.languages || []), navigator.language]) {
    const base = String(l || '').toLowerCase().split('-')[0];
    if (I18N[base]) return base;
  }
  return 'en';
})();
const L = I18N[LANG];
window.PLURAL = new Intl.PluralRules(L.locale);
function t(key, ...args) {
  const v = L[key] ?? I18N.en[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}
function N(n) { return fmtNum(n); }
function B(n) { return fmtBytes(n); }
// The price in the local currency format (the Store shows the real local price).
function price() {
  return new Intl.NumberFormat(L.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(state.lic ? state.lic.priceUsd : 6);
}
// Errors from the main process come as codes; anything else (a system message) is shown as is.
function errText(res) { return res.code && L['err' + res.code] !== undefined ? t('err' + res.code, ...(res.args || [])) : res.error; }
const REASON = { missing: 'rMissing', size: 'rSize', same: 'rSame', sameContent: 'rSameContent', content: 'rContent', unreadable: 'rUnreadable', locked: 'rLocked', backedUp: 'rBackedUp' };
function reasonHtml(it) {
  if (it.reason === 'elsewhere') return `<span class="reason">${esc(t('rElsewhere'))}: <bdi>${esc(it.foundAt)}</bdi></span>`;
  const r = it.reason ? (REASON[it.reason] ? t(REASON[it.reason]) : it.reason) : '';
  return r && r !== STATUS_LABEL[it.status] ? `<span class="reason">${esc(r)}</span>` : '';
}
(function applyI18n() {
  document.documentElement.lang = LANG;
  document.documentElement.dir = L.dir;
  document.title = t('appName');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
})();
const COLLATOR = new Intl.Collator(L.locale, { numeric: true, sensitivity: 'base' });

const STATUS_LABEL = { missing: t('stMissing'), changed: t('stChanged'), same: t('stSame') };

function fmtBytes(n) {
  if (n == null) return '—';
  const units = [t('bytes'), 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return ltr(`${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`);
}
function fmtDate(ms) {
  // first-strong isolate: Arabic dates keep their own order, numeric ones stay left to right
  return `⁨${new Date(ms).toLocaleString(L.locale, { dateStyle: 'short', timeStyle: 'short' })}⁩`;
}
// Unicode left-to-right isolate, so "7.8 MB" isn't flipped inside RTL text
function ltr(s) { return `⁦${s}⁩`; }
function fmtNum(n) { return n.toLocaleString(L.locale); }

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
        <span class="meta">${k.dir ? `${t('files', k.fileCount)} · ` : ''}${fmtBytes(k.size)}</span>
      </div>`);
      if (k.dir && isOpen) draw(k);
    }
    if (kids.length > shown.length) {
      out.push(`<div class="row more" data-pad="${14 + n.depth * 22}">${t('more', kids.length - shown.length)}</div>`);
    }
  })(root);
  if (!root.kids.length) out.push(`<div class="row more">${t('noSourceFiles')}</div>`);
  $('tree').innerHTML = out.join('');
  // indent through the style property (inline style attributes are blocked by the CSP)
  $('tree').querySelectorAll('[data-pad]').forEach((row) => { row.style.paddingInlineStart = `${row.dataset.pad}px`; });
  $('tree').querySelectorAll('[data-mixed]').forEach((cb) => { cb.indeterminate = true; });

  const sel = on.get('');
  const selBytes = bytes.get('');
  $('sourceInfo').textContent = t('sourceInfo', sel, root.fileCount, selBytes);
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
  setProgress(t('readingSource'), null);
  const [saved, res] = await Promise.all([api.getExcluded(state.source), api.listSource(state.source)]);
  showProgress(false);
  state.running = false;
  if (res.locked) { render(); return; }
  if (res.cancelled) { notice(t('readCancelled'), 'warn'); render(); return; }
  if (res.error) { notice(esc(errText(res)), 'error'); render(); return; }
  state.excluded = new Set(saved || []);
  setTree(res.files);
  if (res.errors && res.errors.length) {
    notice(`${t('readErrors', res.errors.length)}<ul>${res.errors.slice(0, 50).map((er) => `<li dir="ltr">${esc(er.rel)} — ${esc(er.message)}</li>`).join('')}</ul>`, 'warn');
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
  if (state.tfilter === 'dupes' && !state.tdupes.size) state.tfilter = 'all';
  const onlyMode = state.tfilter === 'only';
  const dupesMode = state.tfilter === 'dupes';
  const from = dateFrom();
  const fileMatch = (f) => (!onlyMode || !f.inSource) && (!dupesMode || state.tdupes.has(f.key)) && f.written >= from;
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
  const filtered = onlyMode || dupesMode || from > 0;

  const out = [];
  (function draw(n) {
    const kids = filtered ? n.kids.filter((k) => (k.dir ? match.get(k.key) > 0 : fileMatch(k))) : n.kids;
    const shown = kids.slice(0, MAX_CHILDREN);
    for (const k of shown) {
      const type = k.dir ? 'dir' : fileType(k.name);
      const isOpen = state.topen.has(k.key);
      let badge;
      if (k.dir) badge = k.only ? `<span class="tbadge only">${t('onlyOnDiskN', k.only)}</span>` : `<span class="tbadge both">${t('allInSource')}</span>`;
      else badge = k.inSource ? `<span class="tbadge both">${t('inSource')}</span>` : `<span class="tbadge only">${t('onlyOnDisk')}</span>`;
      let when = '';
      if (k.written) {
        const tip = k.dir ? t('tipFolderLast')
          : k.fromLog ? t('tipFromLog', k.action) : t('tipFromBirth');
        when = `<span class="when${k.fromLog ? ' log' : ''}" title="${esc(tip)}">${k.dir ? t('lastUpdate') : t('written')} ${fmtDate(k.written)}</span>`;
      }
      out.push(`<div class="row" data-pad="${14 + (k.depth - 1) * 22}">
        <span class="twisty ${k.dir ? (isOpen ? '' : 'closed') : 'none'}" data-t="${esc(k.key)}">▾</span>
        <span class="ico ${type}">${k.dir ? '📁' : ICON[type]}</span>
        <span class="name${k.dir ? ' dirname' : ''}">${esc(k.name)}</span>
        ${badge}
        ${when}
        <span class="meta">${k.dir ? `${t('files', filtered ? match.get(k.key) : k.fileCount)} · ` : ''}${fmtBytes(k.size)}</span>
      </div>`);
      if (k.dir && isOpen) draw(k);
    }
    if (kids.length > shown.length) {
      out.push(`<div class="row more" data-pad="${14 + n.depth * 22}">${t('more', kids.length - shown.length)}</div>`);
    }
  })(root);
  if (!out.length) out.push(`<div class="row more">${filtered ? t('noMatch') : t('noDiskFiles')}</div>`);
  $('ttree').innerHTML = out.join('');
  $('ttree').querySelectorAll('[data-pad]').forEach((row) => { row.style.paddingInlineStart = `${row.dataset.pad}px`; });

  let info = t('diskInfo', root.fileCount, root.size);
  if (state.tree) info += t('diskOnlyInfo', root.only, root.onlyBytes);
  if (filtered) info += t('shownInfo', match.get(''), matchBytes);
  $('targetInfo').textContent = info;
  $('cTarget').textContent = fmtNum(root.fileCount);
  document.querySelectorAll('.chip[data-tf]').forEach((c) => c.classList.toggle('active', c.dataset.tf === state.tfilter));
  $('dupesChip').hidden = !state.tdupes.size;
  $('dupesChip').textContent = t('dupesChip', state.tdupes.size);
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
  setProgress(t('readingDisk'), null);
  const res = await api.listFolder(state.target);
  const log = await api.readLog(state.target);
  showProgress(false);
  state.running = false;
  if (res.locked) { render(); return; }
  if (res.cancelled) { notice(t('readCancelled'), 'warn'); render(); return; }
  if (res.error) { notice(esc(errText(res)), 'error'); render(); return; }
  setTargetLog(log);
  setTargetTree(res.files);
  if (res.errors && res.errors.length) {
    notice(`${t('readErrorsDisk', res.errors.length)}<ul>${res.errors.slice(0, 50).map((er) => `<li dir="ltr">${esc(er.rel)} — ${esc(er.message)}</li>`).join('')}</ul>`, 'warn');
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
  const title = which === 'source' ? t('pickSourceTitle') : t('pickTargetTitle');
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
      <td><span class="badge ${it.status}">${STATUS_LABEL[it.status]}</span>${reasonHtml(it)}</td>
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
  let info = t('selInfo', sel.length, selBytes);
  if (items.length > MAX_ROWS) info += t('firstRows', MAX_ROWS, items.length);
  if (!full()) info += t('freeLimitInfo', state.lic.maxFiles, state.lic.maxBytes);
  $('listInfo').textContent = info;
  const lockedCount = r.items.filter((it) => it.locked).length;
  $('lockedNote').hidden = !lockedCount;
  $('lockedNote').innerHTML = lockedCount
    ? t('lockedNoteHtml', lockedCount)
    : '';

  const checkable = items.filter(canCheck);
  $('checkAll').disabled = checkable.length === 0;
  $('checkAll').checked = checkable.length > 0 && checkable.every((it) => it.checked);

  $('skipped').hidden = !r.excludedCount;
  $('skipped').textContent = r.excludedCount
    ? t('skippedNote', r.excludedCount)
    : '';
}

// Identical files and folders in the source (full version). Information only: nothing is deleted.
function renderDupes(d) {
  const box = $('dupes');
  const n = d ? d.files.length + d.folders.length : 0;
  box.hidden = !n;
  if (!n) { box.innerHTML = ''; return; }
  const LIMIT = 100;
  const rows = [
    ...d.folders.map((g) => `<li>📁 ${g.rels.map((r) => `<bdi>${esc(r)}</bdi>`).join(' ⇄ ')} <span class="muted">(${t('files', g.count)} · ${fmtBytes(g.size)})</span></li>`),
    ...d.files.map((g) => `<li>${g.rels.map((r) => `<bdi>${esc(r)}</bdi>`).join(' ⇄ ')} <span class="muted">(${fmtBytes(g.size)})</span></li>`),
  ];
  box.innerHTML = `<details><summary>${t('dupesTitle', d.folders.length, d.files.length, d.wasted)}</summary>` +
    `<p>${t('dupesNote')}</p><ul>${rows.slice(0, LIMIT).join('')}</ul>` +
    (rows.length > LIMIT ? `<p>${t('more', rows.length - LIMIT)}</p>` : '') + '</details>';
}

async function scan() {
  state.running = true;
  state.result = null;
  notice('');
  render();
  showProgress(true);
  setProgress(t('scanningSource'), null);
  const res = await api.scan(state.source, state.target, [...state.excluded]);
  showProgress(false);
  state.running = false;

  if (res.cancelled) { notice(t('scanCancelled'), 'warn'); render(); return; }
  if (res.error) { notice(esc(errText(res)), 'error'); render(); return; }

  // the scan read the source again, so the tree shows files added since the last time
  if (res.sourceFiles) setTree(res.sourceFiles);
  state.tdupes = new Set(res.targetDupes || []);
  if (res.targetFiles) setTargetTree(res.targetFiles);

  res.items.forEach((it) => {
    it.locked = !full() && it.status === 'changed';
    if (it.locked) it.reason = 'locked';
    it.checked = canCheck(it);
  });
  state.result = res;
  state.filter = res.summary.missing + res.summary.changed > 0 ? 'todo' : 'same';
  state.tab = 'compare';

  const parts = [];
  if (res.items.length === 0) {
    parts.push(t('nothingSelectedHtml'));
  } else if (res.summary.missing + res.summary.changed === 0) {
    parts.push(t('upToDateHtml'));
  } else {
    parts.push(t('foundHtml', res.summary.missing, res.summary.changed));
  }
  const elsewhere = res.items.filter((it) => it.reason === 'elsewhere').length;
  if (elsewhere) parts.push(`<br>${t('elsewhereNote', elsewhere)}`);
  if (res.onlyInTarget) parts.push(`<br>${t('onlyInTarget', res.onlyInTarget)}`);
  if (res.freeBytes != null) parts.push(`<br>${t('freeSpace', res.freeBytes)}`);
  if (res.errors.length) {
    parts.push(`<br>${t('readErrors', res.errors.length)}<ul>${res.errors.slice(0, 50).map((e) => `<li dir="ltr">${esc(e.rel)} — ${esc(e.message)}</li>`).join('')}</ul>`);
  }
  const allDone = res.items.length > 0 && res.summary.missing + res.summary.changed === 0;
  notice(parts.join(''), res.errors.length || res.items.length === 0 ? 'warn' : (allDone ? 'ok' : ''));
  renderDupes(res.dupes);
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
      const body = t('limitBodyHtml', items.length, total, maxFiles, maxBytes) +
        `<span class="muted">${esc(t('limitNote', part.length, price()))}</span>`;
      const choice = await ask(t('limitTitle'), body, t('upgrade'), part.length ? t('backupN', part.length) : '');
      if (choice === true) { upgrade(); return; }
      if (choice !== 'alt') return;
      items = part;
    }
  }
  const bytes = items.reduce((a, it) => a + it.size, 0);
  const free = state.result.freeBytes;
  if (free != null && bytes > free) {
    notice(t('noSpace', bytes, free), 'error');
    return;
  }
  const changed = items.filter((it) => it.targetRel).length;
  const body = t('confirmBodyHtml', items.length, bytes) +
    (changed ? `<span class="muted">${esc(t('confirmChanged', changed))}</span>` : '');
  if (!(await ask(t('confirmTitle'), body, t('confirmOk')))) return;

  state.running = true;
  notice('');
  render();
  showProgress(true);
  setProgress(t('starting'), 0);
  const res = await api.backup(state.source, state.target, items, LANG, { header: t('logHeader'), copied: t('logCopied'), replaced: t('logReplaced') });
  showProgress(false);
  state.running = false;

  if (res.error) {
    notice(esc(errText(res)) + (res.code === 'REPLACE_LOCKED' || res.code === 'LIMIT' ? ` <span class="link" data-upgrade="1">${t('upgrade')}</span>` : ''), 'error');
    render();
    return;
  }

  const parts = [];
  parts.push(res.cancelled ? t('backupStoppedHtml') : t('backupDoneHtml'));
  parts.push(t('copied', res.copied, res.bytes));
  if (res.versioned) {
    parts.push(`<br>${t('versionsSaved', res.versioned)} <span class="link" data-open="${esc(res.versionsRoot)}">${t('openFolder')}</span>`);
  }
  if (res.failed.length) {
    parts.push(`<br>${t('failed', res.failed.length)}<ul>${res.failed.slice(0, 50).map((e) => `<li dir="ltr">${esc(e.rel)} — ${esc(e.code ? t('err' + e.code) : e.message)}</li>`).join('')}</ul>`);
  }
  parts.push(`<br><span class="link" data-rescan="1">${t('rescan')}</span>`);
  notice(parts.join(''), res.failed.length || res.cancelled ? 'warn' : 'ok');

  // mark what was copied as up to date
  const copied = new Set(res.copiedRels);
  for (const it of state.result.items) {
    if (copied.has(it.rel)) { it.status = 'same'; it.reason = 'backedUp'; it.checked = false; }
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
      state.tlog.set(keyOf(relOnDisk), { at: now, action: it && it.targetRel ? t('logReplaced') : t('logCopied') });
    }
    setTargetTree(files);
  }
  if (res.logError) notice(`${$('notice').innerHTML}<br>${t('logError')} ${esc(res.logError)}`, 'warn');
  render();
}

// styled confirm dialog instead of window.confirm
function ask(title, html, okText = t('ok'), altText = '') {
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
  if (p.phase === 'list') setProgress(t('progList', p.count), null);
  else if (p.phase === 'scan-source') setProgress(t('progScanSource', p.count), null);
  else if (p.phase === 'scan-target') setProgress(t('progScanTarget', p.count), null);
  else if (p.phase === 'dupes') setProgress(t('progDupes', p.count), null, p.rel);
  else if (p.phase === 'hash') {
    setProgress(t('progHash', p.done, p.total), p.totalBytes ? p.bytes / p.totalBytes : p.done / p.total, p.rel);
  }
});
api.onBackupProgress((p) => {
  setProgress(t('progBackup', p.done, p.total, p.bytes, p.totalBytes),
    p.totalBytes ? p.bytes / p.totalBytes : p.done / Math.max(1, p.total), p.rel);
});

$('pickSource').addEventListener('click', () => pick('source'));
$('pickTarget').addEventListener('click', () => pick('target'));
$('scanBtn').addEventListener('click', scan);
$('backupBtn').addEventListener('click', doBackup);
$('cancelBtn').addEventListener('click', () => { api.cancel(); setProgress(t('cancelling'), null); });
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
  notice(t('trialEnded'), 'warn');
  if (state.result) await scan(); else render();
});

/* ---------------- free / full version ---------------- */

function renderLicense() {
  const st = state.lic;
  if (!st) return;
  $('lic').hidden = false;
  $('lic').className = `lic ${st.state}`;
  if (st.state === 'purchased') $('licText').textContent = t('licPurchased');
  else if (st.state === 'trial') $('licText').textContent = t('licTrial', st.daysLeft);
  else $('licText').textContent = t('licFree');
  $('upgradeBtn').hidden = st.state === 'purchased';
  $('upgradeBtn').textContent = t('upgradePrice', price());
  $('endTrialBtn').hidden = !st.testBuild || st.state === 'free';
}

async function upgrade() {
  const st = state.lic;
  if (!st || st.state === 'purchased') return;
  const row = (name, free, paid) => `<tr><td>${name}</td><td>${free}</td><td>${paid}</td></tr>`;
  const body = `<table class="compare-plans">
      <tr><th></th><th>${t('planFree')}</th><th>${t('planFull')}</th></tr>
      ${row(t('planScan'), '✔', '✔')}
      ${row(t('planMissing'), t('planLimit', st.maxFiles, st.maxBytes), t('planUnlimited'))}
      ${row(t('planReplace'), '—', '✔')}
      ${row(t('planLists'), '—', '✔')}
      ${row(t('planDupes'), '—', '✔')}
      ${row(t('planLog'), '—', '✔')}
    </table>
    <span class="muted">${esc(t('planNote', price()))}${st.testBuild ? ` <b>${t('planTestNote')}</b>` : ''}</span>`;
  if (!(await ask(t('planTitle'), body, st.testBuild ? t('buyTest') : t('buy', price())))) return;
  const res = await api.buy();
  if (res.code === 'STORE_OPENED') { notice(t('storeOpened'), ''); return; }
  if (!res.ok) {
    notice(t('noStore'), 'warn');
    return;
  }
  state.lic = res.status;
  await afterUpgrade();
}

// The full version just opened (simulated purchase, or the Store confirmed it): show what the free version hid.
async function afterUpgrade() {
  renderLicense();
  notice(t('thanksHtml'), 'ok');
  if (state.source && state.target && state.result) await scan();
  else {
    if (state.source) await loadSource();
    if (state.target) await loadTarget();
  }
  render();
}

api.licenseStatus().then((st) => { state.lic = st; renderLicense(); render(); });
// The Store answered (after a purchase in the Store app, or at launch)
api.onLicenseChanged((st) => {
  const wasFull = state.lic && state.lic.state === 'purchased';
  state.lic = st;
  if (st.state === 'purchased' && !wasFull) afterUpgrade();
  else { renderLicense(); render(); }
});

render();
