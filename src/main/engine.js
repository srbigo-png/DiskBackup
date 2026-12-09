'use strict';
// מנוע הסריקה, ההשוואה והגיבוי המשלים.
// אין כאן שום תלות ב-Electron, כדי שאפשר יהיה לבדוק אותו לבד.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

// שם התיקייה בדיסק היעד שאליה עוברות גרסאות קודמות של קבצים שהוחלפו.
const { DISK_NAMES, names } = require('./disknames');
const VERSIONS_DIR = DISK_NAMES.he.versions; // default when no language is given

// Backup log kept in the root of the disk folder: one line per copied file, readable in Notepad.
const LOG_FILE = DISK_NAMES.he.log;
// Log texts come from the interface language; these are the fallback.
const LOG_TEXTS = { header: 'TopUp Backup backup log. Each line: date and time, action, file, size in bytes.', copied: 'Copied', replaced: 'Replaced (previous version kept)' };

// תיקיות מערכת שלא סורקים ולא מגבים.
const SKIP_NAMES = new Set([
  '$recycle.bin',
  'system volume information',
  ...Object.values(DISK_NAMES).map((n) => n.versions.toLowerCase()),
]);

// קבצי מערכת של Windows/Mac שלא מגבים ולא משווים.
// desktop.ini קובע לתיקייה את השם והסמל שלה. העתקה שלו לתיקייה אחרת משנה לה את השם
// (נמצא בבדיקה: "מסמכים" הוצגה בשם "תמונות").
const SKIP_FILES = new Set([
  'desktop.ini',
  'thumbs.db',
  'ehthumbs.db',
  'ehthumbs_vista.db',
  '.ds_store',
  ...Object.values(DISK_NAMES).map((n) => n.log.toLowerCase()),
]);

// FAT32/exFAT שומרים זמן בדיוק של 2 שניות, לכן הפרש קטן מזה נחשב זהה.
const MTIME_TOLERANCE_MS = 2000;

// How many files to stat at once while scanning a folder.
const STAT_BATCH = 64;
// How many files the backup copies at once.
const COPY_PARALLEL = 4;

const STATUS = {
  MISSING: 'missing', // קיים במקור, חסר בדיסק
  CHANGED: 'changed', // קיים בשניהם, אבל זה לא אותו קובץ
  SAME: 'same',       // זהה, מדלגים
};

// מפתח השוואה: ב-Windows שמות קבצים לא תלויים באותיות גדולות/קטנות.
function keyOf(rel) {
  return rel.split(path.sep).join('/').toLowerCase();
}

// Exclusions are keys (see keyOf) of files or folders the user unchecked.
// A folder key excludes everything under it, so new files in an included folder are included by default.
function isExcluded(key, excluded) {
  if (!excluded || excluded.size === 0) return false;
  if (excluded.has(key)) return true;
  for (let i = key.lastIndexOf('/'); i > 0; i = key.lastIndexOf('/', i - 1)) {
    if (excluded.has(key.slice(0, i))) return true;
  }
  return false;
}

/** Lists every file in the source folder (for the "files in source" tree). */
async function listSource(source, { onFile, isCancelled } = {}) {
  const errors = [];
  const files = await walk(source, { onFile, isCancelled, errors });
  // birthtime = when the file was created on this disk, i.e. when it was written there
  const list = [...files.values()].map(({ rel, size, birthtimeMs }) => ({ rel, size, birthtimeMs }));
  return { files: list, errors };
}

/**
 * סורק תיקייה ומחזיר Map של key -> { rel, size, mtimeMs }.
 * שגיאות גישה נאספות ב-errors ולא עוצרות את הסריקה.
 */
async function walk(root, { onFile, isCancelled, errors } = {}) {
  const files = new Map();
  const stack = [''];
  while (stack.length) {
    if (isCancelled && isCancelled()) throw new CancelledError();
    const relDir = stack.pop();
    const absDir = path.join(root, relDir);
    let dir;
    try {
      dir = await fsp.opendir(absDir);
    } catch (err) {
      if (errors) errors.push({ rel: relDir || '.', message: err.message });
      continue;
    }
    const pending = [];
    for await (const ent of dir) {
      if (SKIP_NAMES.has(ent.name.toLowerCase())) continue;
      if (ent.name.endsWith('.diskbackup-partial')) continue;
      const rel = relDir ? path.join(relDir, ent.name) : ent.name;
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        stack.push(rel);
      } else if (ent.isFile()) {
        if (SKIP_FILES.has(ent.name.toLowerCase())) continue;
        pending.push(rel);
      }
    }
    // stat files of this folder in parallel batches: much faster on USB / network disks
    for (let i = 0; i < pending.length; i += STAT_BATCH) {
      if (isCancelled && isCancelled()) throw new CancelledError();
      const batch = pending.slice(i, i + STAT_BATCH);
      const stats = await Promise.allSettled(batch.map((rel) => fsp.stat(path.join(root, rel))));
      stats.forEach((r, j) => {
        const rel = batch[j];
        if (r.status === 'fulfilled') {
          files.set(keyOf(rel), { rel, size: r.value.size, mtimeMs: r.value.mtimeMs, birthtimeMs: r.value.birthtimeMs });
          if (onFile) onFile(files.size);
        } else if (errors) {
          errors.push({ rel, message: r.reason.message });
        }
      });
    }
  }
  return files;
}

async function hashFile(file, isCancelled) {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(file, { highWaterMark: 1024 * 1024 });
  for await (const chunk of stream) {
    if (isCancelled && isCancelled()) {
      stream.destroy();
      throw new CancelledError();
    }
    hash.update(chunk);
  }
  return hash.digest('hex');
}

class CancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.cancelled = true;
  }
}

/**
 * משווה מקור ויעד.
 * כלל ההשוואה: גודל שונה = שונה. גודל ותאריך זהים = זהה.
 * גודל זהה ותאריך שונה = בודקים תוכן (SHA-256) ומחליטים לפיו.
 */
// dedupe (full version): find files already on the disk under another name, and duplicates on each side.
async function compare(source, target, { onProgress, isCancelled, excluded, dedupe } = {}) {
  const excludedSet = new Set(excluded || []);
  const report = (phase, data) => onProgress && onProgress({ phase, ...data });
  const errors = [];

  report('scan-source', { count: 0 });
  const src = await walk(source, {
    errors,
    isCancelled,
    onFile: (count) => { if (count % 200 === 0) report('scan-source', { count }); },
  });
  report('scan-target', { count: 0 });
  let dst = new Map();
  if (fs.existsSync(target)) {
    dst = await walk(target, {
      errors,
      isCancelled,
      onFile: (count) => { if (count % 200 === 0) report('scan-target', { count }); },
    });
  }

  const items = [];
  const toHash = [];
  const sourceFiles = [];
  let excludedCount = 0;
  for (const [key, s] of src) {
    sourceFiles.push({ rel: s.rel, size: s.size });
    if (isExcluded(key, excludedSet)) { excludedCount++; continue; }
    const d = dst.get(key);
    if (!d) {
      items.push({ rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: STATUS.MISSING, reason: 'missing' });
    } else if (d.size !== s.size) {
      items.push({ rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: STATUS.CHANGED, reason: 'size', targetRel: d.rel });
    } else if (Math.abs(d.mtimeMs - s.mtimeMs) <= MTIME_TOLERANCE_MS) {
      items.push({ rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: STATUS.SAME, reason: 'same' });
    } else {
      const item = { rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: null, reason: '', targetRel: d.rel };
      items.push(item);
      toHash.push(item);
    }
  }

  // בדיקת תוכן רק לקבצים שבספק
  const hashBytes = toHash.reduce((a, it) => a + it.size, 0);
  let hashedBytes = 0;
  for (let i = 0; i < toHash.length; i++) {
    const it = toHash[i];
    report('hash', { done: i, total: toHash.length, bytes: hashedBytes, totalBytes: hashBytes, rel: it.rel });
    try {
      const [a, b] = await Promise.all([
        hashFile(path.join(source, it.rel), isCancelled),
        hashFile(path.join(target, it.targetRel), isCancelled),
      ]);
      if (a === b) {
        it.status = STATUS.SAME;
        it.reason = 'sameContent';
      } else {
        it.status = STATUS.CHANGED;
        it.reason = 'content';
      }
    } catch (err) {
      if (err.cancelled) throw err;
      // אם אי אפשר לקרוא - עדיף לגבות שוב מאשר לפספס
      it.status = STATUS.CHANGED;
      it.reason = 'unreadable';
      errors.push({ rel: it.rel, message: err.message });
    }
    hashedBytes += it.size;
  }

  let dupes = null;
  let targetDupes = null;
  if (dedupe) {
    const hasher = makeHasher({ source, target, isCancelled, report, errors });
    await findMoved(items, src, dst, hasher);
    dupes = await findDuplicates(src, 'src', hasher);
    targetDupes = (await findDuplicates(dst, 'dst', hasher, { filesOnly: true })).files.flatMap((g) => g.rels.map(keyOf));
  }

  // files only on the disk: never touched, only counted
  let onlyInTarget = 0;
  for (const key of dst.keys()) if (!src.has(key)) onlyInTarget++;

  items.sort((a, b) => a.rel.localeCompare(b.rel, 'he'));
  // every file on the disk side, for the "files on the disk" tab (the renderer sorts the trees)
  const targetFiles = [...dst.values()].map(({ rel, size, birthtimeMs }) => ({ rel, size, birthtimeMs }));
  return { source, target, items, errors, onlyInTarget, excludedCount, sourceFiles, targetFiles, dupes, targetDupes, summary: summarize(items) };
}

// ---- Duplicates -------------------------------------------------------------
// Two steps, so it stays fast and never skips a file by mistake:
// 1. size + modified date (the modified date survives copying; the creation date does not),
// 2. a SHA-256 fingerprint, only for the files that matched in step 1.
// Empty files are ignored: all of them are "identical".

// Fingerprints with a cache, so no file is read twice in one scan.
function makeHasher({ source, target, isCancelled, report, errors }) {
  const cache = new Map();
  let done = 0;
  return async (side, rel) => {
    const k = side + '|' + keyOf(rel);
    if (cache.has(k)) return cache.get(k);
    report('dupes', { count: ++done, rel });
    let h = null;
    try {
      h = await hashFile(path.join(side === 'src' ? source : target, rel), isCancelled);
    } catch (err) {
      if (err.cancelled) throw err;
      errors.push({ rel, message: err.message });
    }
    cache.set(k, h);
    return h;
  };
}

const closeTime = (a, b) => Math.abs(a - b) <= MTIME_TOLERANCE_MS;

// A missing file whose content is already on the disk under another path (moved or renamed):
// it is not copied again. Only disk files that are not in the source can be such a copy.
async function findMoved(items, src, dst, hash) {
  const bySize = new Map();
  for (const [key, d] of dst) {
    if (src.has(key) || d.size === 0) continue;
    if (!bySize.has(d.size)) bySize.set(d.size, []);
    bySize.get(d.size).push(d);
  }
  if (!bySize.size) return;
  for (const it of items) {
    if (it.status !== STATUS.MISSING || it.size === 0) continue;
    const cands = (bySize.get(it.size) || []).filter((d) => closeTime(d.mtimeMs, it.mtimeMs));
    if (!cands.length) continue;
    const h = await hash('src', it.rel);
    if (!h) continue;
    for (const d of cands) {
      if ((await hash('dst', d.rel)) === h) {
        it.status = STATUS.SAME;
        it.reason = 'elsewhere';
        it.foundAt = d.rel;
        break;
      }
    }
  }
}

// Groups of identical files on one side, and folders whose whole content is identical.
// Returns { files: [{ size, rels }], folders: [{ rels, count, size }], wasted }.
async function findDuplicates(entries, side, hash, { filesOnly = false } = {}) {
  // step 1: same size and same modified second
  const groups = new Map();
  for (const e of entries.values()) {
    if (e.size === 0) continue;
    const k = e.size + '|' + Math.floor(e.mtimeMs / 1000);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  // step 2: fingerprint only the candidates
  const fileHash = new Map(); // key -> fingerprint, for files that have a twin
  const byHash = new Map();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    for (const e of g) {
      const h = await hash(side, e.rel);
      if (!h) continue;
      const hk = e.size + '|' + h;
      if (!byHash.has(hk)) byHash.set(hk, []);
      byHash.get(hk).push(e);
    }
  }
  let files = [];
  for (const [hk, list] of byHash) {
    if (list.length < 2) continue;
    for (const e of list) fileHash.set(keyOf(e.rel), hk);
    files.push({ size: list[0].size, rels: list.map((e) => e.rel).sort() });
  }
  let folders = [];
  if (!filesOnly && files.length) folders = duplicateFolders(entries, fileHash);
  // files inside a reported duplicate folder are already covered by that folder
  if (folders.length) {
    const inside = folders.flatMap((g) => g.rels.map((r) => keyOf(r) + '/'));
    const covered = (rel) => { const k = keyOf(rel); return inside.some((d) => k.startsWith(d)); };
    files = files.filter((g) => !g.rels.every(covered));
  }
  files.sort((a, b) => b.size * (b.rels.length - 1) - a.size * (a.rels.length - 1));
  const wasted = files.reduce((a, g) => a + g.size * (g.rels.length - 1), 0)
    + folders.reduce((a, g) => a + g.size * (g.rels.length - 1), 0);
  return { files, folders, wasted };
}

// A folder is a duplicate of another when every file in it has a twin at the same inner path.
function duplicateFolders(entries, fileHash) {
  const info = new Map(); // folder key -> { rel, parts: [], all: bool, size }
  for (const e of entries.values()) {
    const k = keyOf(e.rel);
    const hk = fileHash.get(k);
    const parts = e.rel.split(/[\\/]/);
    for (let i = 1; i < parts.length; i++) {
      const dirRel = parts.slice(0, i).join(path.sep);
      const dk = keyOf(dirRel);
      let f = info.get(dk);
      if (!f) { f = { rel: dirRel, parts: [], all: true, size: 0 }; info.set(dk, f); }
      if (!f.all) continue;
      if (!hk) { f.all = false; f.parts = null; continue; }
      f.parts.push(parts.slice(i).join('/').toLowerCase() + ':' + hk);
      f.size += e.size;
    }
  }
  const bySig = new Map();
  for (const f of info.values()) {
    if (!f.all || !f.parts.length) continue;
    const sig = crypto.createHash('sha1').update(f.parts.sort().join('\n')).digest('hex');
    if (!bySig.has(sig)) bySig.set(sig, []);
    bySig.get(sig).push(f);
  }
  let groups = [...bySig.values()].filter((g) => g.length > 1)
    .map((g) => ({ rels: g.map((f) => f.rel).sort(), count: g[0].parts.length, size: g[0].size }));
  // keep only the top level: drop a group whose folders all sit inside folders of a bigger group
  const tops = groups.flatMap((g) => g.rels.map((r) => keyOf(r) + '/'));
  groups = groups.filter((g) => !g.rels.every((r) => tops.some((d) => keyOf(r).startsWith(d))));
  return groups.sort((a, b) => b.size - a.size);
}

function summarize(items) {
  const s = { missing: 0, changed: 0, same: 0, backupBytes: 0, total: items.length };
  for (const it of items) {
    s[it.status]++;
    if (it.status !== STATUS.SAME) s.backupBytes += it.size;
  }
  return s;
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

async function freeBytes(dir) {
  try {
    const st = await fsp.statfs(dir);
    return st.bavail * st.bsize;
  } catch {
    return null;
  }
}

/**
 * Backup: copies only the chosen items.
 * A file that exists on the disk and is replaced moves to "<previous versions>/<date>/" first.
 * Each file is copied to a temporary name and renamed only at the end, so a disconnect never leaves half a file.
 * Several files are copied at once (COPY_PARALLEL): with many small files most of the time is spent
 * opening and closing files, not moving data, so a few copies in flight are much faster.
 */
// noReplace (free version): a file that already exists on the disk is never touched.
// lang picks the names written on the disk; log = { header, copied, replaced } in that language.
async function backup(source, target, items, { onProgress, isCancelled, noReplace, lang = 'he', log = {}, parallel = COPY_PARALLEL } = {}) {
  const texts = { ...LOG_TEXTS, ...log };
  const totalBytes = items.reduce((a, it) => a + it.size, 0);
  const versionsRoot = path.join(target, findExisting(target, 'versions') || names(lang).versions, stamp());
  const result = { copied: 0, copiedRels: [], versioned: 0, failed: [], bytes: 0, cancelled: false, versionsRoot: null };
  let doneBytes = 0;
  let done = 0;
  let next = 0;
  const logLines = [];
  const madeDirs = new Set(); // folders already created in this run, so mkdir runs once per folder
  const mkdirOnce = async (dir) => {
    const k = dir.toLowerCase();
    if (madeDirs.has(k)) return;
    await fsp.mkdir(dir, { recursive: true });
    madeDirs.add(k);
  };
  let lastReport = 0;
  const report = (rel, force) => {
    const now = Date.now();
    if (!onProgress || (!force && now - lastReport < 100)) return; // at most 10 updates a second
    lastReport = now;
    onProgress({ done, total: items.length, bytes: doneBytes, totalBytes, rel });
  };

  await fsp.mkdir(target, { recursive: true });

  async function copyOne(it) {
    const from = path.join(source, it.rel);
    const to = path.join(target, it.targetRel || it.rel);
    const partial = to + '.diskbackup-partial';
    if (noReplace && fs.existsSync(to)) {
      result.failed.push({ rel: it.rel, code: 'EXISTS', message: 'The file already exists on the disk' });
      return;
    }
    try {
      await mkdirOnce(path.dirname(to));
      await fsp.copyFile(from, partial);
      const st = await fsp.stat(from);
      await fsp.utimes(partial, st.atime, st.mtime);

      if (it.targetRel || fs.existsSync(to)) {
        try {
          const keep = path.join(versionsRoot, it.targetRel || it.rel);
          await mkdirOnce(path.dirname(keep));
          await fsp.rename(to, keep);
          result.versioned++;
          result.versionsRoot = versionsRoot;
        } catch (err) {
          if (err.code !== 'ENOENT') throw err; // nothing to keep if the old file is already gone
        }
      }
      await fsp.rename(partial, to);
      // Windows may give a replaced file the creation date of the old one ("file tunneling"),
      // so the log is the reliable record of when a file was written.
      logLines.push([logStamp(), it.targetRel ? texts.replaced : texts.copied, (it.targetRel || it.rel).split(path.sep).join('/'), it.size].join('\t'));
      result.copied++;
      result.copiedRels.push(it.rel);
      result.bytes += it.size;
    } catch (err) {
      result.failed.push({ rel: it.rel, message: err.message });
      try { await fsp.rm(partial, { force: true }); } catch { /* left for the next scan to clean up */ }
    }
  }

  async function worker() {
    while (next < items.length) {
      if (isCancelled && isCancelled()) { result.cancelled = true; return; }
      const it = items[next++];
      report(it.rel);
      await copyOne(it);
      done++;
      doneBytes += it.size;
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel, items.length)) }, worker));

  report('', true);
  if (logLines.length) {
    try {
      await appendLog(path.join(target, findExisting(target, 'log') || names(lang).log), texts.header, logLines);
    } catch (err) {
      result.logError = err.message;
    }
  }
  return result;
}

function logStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// The disk's versions folder or log under any language's name, if there is one.
function findExisting(target, kind) {
  for (const n of Object.values(DISK_NAMES)) if (fs.existsSync(path.join(target, n[kind]))) return n[kind];
  return null;
}

async function appendLog(file, header, lines) {
  const head = fs.existsSync(file) ? '' : '\uFEFF' + header + '\n'; // BOM so Notepad shows every language
  await fsp.appendFile(file, head + lines.join('\n') + '\n', 'utf8');
}

/**
 * Reads the backup log of a disk folder.
 * Returns [key, timeMs, action] for the latest entry of every file (empty if there is no log).
 */
async function readBackupLog(target) {
  let text;
  try {
    const name = findExisting(target, 'log');
    if (!name) return [];
    text = await fsp.readFile(path.join(target, name), 'utf8');
  } catch {
    return [];
  }
  const latest = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\t([^\t]+)\t([^\t]+)/.exec(line);
    if (!m) continue;
    const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    latest.set(keyOf(m[8].split('/').join(path.sep)), [at, m[7]]);
  }
  return [...latest].map(([key, [at, action]]) => [key, at, action]);
}

module.exports = { walk, listSource, isExcluded, compare, backup, readBackupLog, LOG_FILE, hashFile, freeBytes, summarize, keyOf, STATUS, VERSIONS_DIR, SKIP_FILES, CancelledError };
