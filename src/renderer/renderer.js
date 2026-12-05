'use strict';
/* global api */

const $ = (id) => document.getElementById(id);
const MAX_ROWS = 3000;

const state = {
  source: null,
  target: null,
  result: null,
  filter: 'todo',
  running: false,
};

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

function updateButtons() {
  $('scanBtn').disabled = state.running || !state.source || !state.target;
  $('pickSource').disabled = state.running;
  $('pickTarget').disabled = state.running;
  $('backupBtn').disabled = state.running || selected().length === 0;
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
  render();
}

function selected() {
  if (!state.result) return [];
  return state.result.items.filter((it) => it.status !== 'same' && it.checked);
}

function visibleItems() {
  if (!state.result) return [];
  const f = state.filter;
  return state.result.items.filter((it) => (f === 'todo' ? it.status !== 'same' : it.status === f));
}

function render() {
  const r = state.result;
  $('empty').hidden = !!r;
  $('summary').hidden = !r;
  $('listWrap').hidden = !r;
  updateButtons();
  if (!r) return;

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
    const checkable = it.status !== 'same';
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
  $('listInfo').textContent = info;

  const checkable = items.filter((it) => it.status !== 'same');
  $('checkAll').disabled = checkable.length === 0;
  $('checkAll').checked = checkable.length > 0 && checkable.every((it) => it.checked);
}

async function scan() {
  state.running = true;
  state.result = null;
  notice('');
  render();
  showProgress(true);
  setProgress('סורק את המקור…', null);
  const res = await api.scan(state.source, state.target);
  showProgress(false);
  state.running = false;

  if (res.cancelled) { notice('הסריקה בוטלה.', 'warn'); render(); return; }
  if (res.error) { notice(esc(res.error), 'error'); render(); return; }

  res.items.forEach((it) => { it.checked = it.status !== 'same'; });
  state.result = res;
  state.filter = res.summary.missing + res.summary.changed > 0 ? 'todo' : 'same';

  const parts = [];
  if (res.summary.missing + res.summary.changed === 0) {
    parts.push('<b>הדיסק מעודכן.</b> כל הקבצים במקור כבר קיימים בדיסק, ואין מה לגבות.');
  } else {
    parts.push(`נמצאו <b>${fmtNum(res.summary.missing)}</b> קבצים חסרים ו-<b>${fmtNum(res.summary.changed)}</b> קבצים שונים. בדוק את הרשימה ולחץ <b>גבה את המסומנים</b>.`);
  }
  if (res.onlyInTarget) parts.push(`<br>${fmtNum(res.onlyInTarget)} קבצים קיימים רק בדיסק. לא נוגעים בהם.`);
  if (res.freeBytes != null) parts.push(`<br>מקום פנוי בדיסק: ${fmtBytes(res.freeBytes)}.`);
  if (res.errors.length) {
    parts.push(`<br>לא ניתן היה לקרוא ${fmtNum(res.errors.length)} פריטים:<ul>${res.errors.slice(0, 50).map((e) => `<li dir="ltr">${esc(e.rel)} — ${esc(e.message)}</li>`).join('')}</ul>`);
  }
  notice(parts.join(''), res.errors.length ? 'warn' : (res.summary.missing + res.summary.changed === 0 ? 'ok' : ''));
  render();
}

async function doBackup() {
  const items = selected().map(({ rel, size, targetRel }) => ({ rel, size, targetRel }));
  if (!items.length) return;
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

  if (res.error) { notice(esc(res.error), 'error'); render(); return; }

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

  // מסירים מהרשימה את מה שהועתק בהצלחה
  const copied = new Set(res.copiedRels);
  for (const it of state.result.items) {
    if (copied.has(it.rel)) { it.status = 'same'; it.reason = 'גובה עכשיו'; it.checked = false; }
  }
  state.result.summary = summarize(state.result.items);
  render();
}

// חלון אישור מעוצב במקום window.confirm
function ask(title, html, okText = 'אישור') {
  return new Promise((resolve) => {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    $('modalOk').textContent = okText;
    $('modal').hidden = false;
    $('modalOk').focus();
    const done = (v) => {
      $('modal').hidden = true;
      $('modalOk').onclick = $('modalCancel').onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape') done(false); };
    $('modalOk').onclick = () => done(true);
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
  if (p.phase === 'scan-source') setProgress(`סורק את המקור… ${fmtNum(p.count)} קבצים`, null);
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
  visibleItems().forEach((it) => { if (it.status !== 'same') it.checked = e.target.checked; });
  render();
});
document.querySelectorAll('.stat').forEach((b) => b.addEventListener('click', () => { state.filter = b.dataset.filter; render(); }));
$('notice').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.open) api.openFolder(t.dataset.open);
  if (t.dataset.rescan) scan();
});

render();
