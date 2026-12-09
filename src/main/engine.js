'use strict';
// מנוע הסריקה, ההשוואה והגיבוי המשלים.
// אין כאן שום תלות ב-Electron, כדי שאפשר יהיה לבדוק אותו לבד.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

// שם התיקייה בדיסק היעד שאליה עוברות גרסאות קודמות של קבצים שהוחלפו.
const VERSIONS_DIR = '_גרסאות קודמות';

// תיקיות מערכת שלא סורקים ולא מגבים.
const SKIP_NAMES = new Set([
  '$recycle.bin',
  'system volume information',
  VERSIONS_DIR.toLowerCase(),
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
]);

// FAT32/exFAT שומרים זמן בדיוק של 2 שניות, לכן הפרש קטן מזה נחשב זהה.
const MTIME_TOLERANCE_MS = 2000;

// How many files to stat at once while scanning a folder.
const STAT_BATCH = 64;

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
  const list = [...files.values()].map(({ rel, size }) => ({ rel, size }));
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
          files.set(keyOf(rel), { rel, size: r.value.size, mtimeMs: r.value.mtimeMs });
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
    super('הפעולה בוטלה');
    this.cancelled = true;
  }
}

/**
 * משווה מקור ויעד.
 * כלל ההשוואה: גודל שונה = שונה. גודל ותאריך זהים = זהה.
 * גודל זהה ותאריך שונה = בודקים תוכן (SHA-256) ומחליטים לפיו.
 */
async function compare(source, target, { onProgress, isCancelled, excluded } = {}) {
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
      items.push({ rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: STATUS.MISSING, reason: 'חסר בדיסק' });
    } else if (d.size !== s.size) {
      items.push({ rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: STATUS.CHANGED, reason: 'גודל שונה', targetRel: d.rel });
    } else if (Math.abs(d.mtimeMs - s.mtimeMs) <= MTIME_TOLERANCE_MS) {
      items.push({ rel: s.rel, size: s.size, mtimeMs: s.mtimeMs, status: STATUS.SAME, reason: 'זהה' });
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
        it.reason = 'זהה בתוכן (תאריך שונה)';
      } else {
        it.status = STATUS.CHANGED;
        it.reason = 'תוכן שונה';
      }
    } catch (err) {
      if (err.cancelled) throw err;
      // אם אי אפשר לקרוא - עדיף לגבות שוב מאשר לפספס
      it.status = STATUS.CHANGED;
      it.reason = 'לא ניתן היה להשוות תוכן';
      errors.push({ rel: it.rel, message: err.message });
    }
    hashedBytes += it.size;
  }

  // קבצים שקיימים רק בדיסק - לא נוגעים בהם, רק סופרים
  let onlyInTarget = 0;
  for (const key of dst.keys()) if (!src.has(key)) onlyInTarget++;

  items.sort((a, b) => a.rel.localeCompare(b.rel, 'he'));
  // every file on the disk side, for the "files on the disk" tab (the renderer sorts the trees)
  const targetFiles = [...dst.values()].map(({ rel, size }) => ({ rel, size }));
  return { source, target, items, errors, onlyInTarget, excludedCount, sourceFiles, targetFiles, summary: summarize(items) };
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
 * גיבוי משלים: מעתיק רק את הפריטים שנבחרו.
 * קובץ שקיים בדיסק ומוחלף - הגרסה הקודמת עוברת ל"_גרסאות קודמות/<תאריך>/".
 * ההעתקה נעשית לקובץ זמני ורק בסוף מקבלת את השם האמיתי, כדי שניתוק באמצע לא ישאיר קובץ חצוי.
 */
async function backup(source, target, items, { onProgress, isCancelled } = {}) {
  const totalBytes = items.reduce((a, it) => a + it.size, 0);
  const versionsRoot = path.join(target, VERSIONS_DIR, stamp());
  const result = { copied: 0, copiedRels: [], versioned: 0, failed: [], bytes: 0, cancelled: false, versionsRoot: null };
  let doneBytes = 0;

  await fsp.mkdir(target, { recursive: true });

  for (let i = 0; i < items.length; i++) {
    if (isCancelled && isCancelled()) { result.cancelled = true; break; }
    const it = items[i];
    if (onProgress) onProgress({ done: i, total: items.length, bytes: doneBytes, totalBytes, rel: it.rel });
    const from = path.join(source, it.rel);
    const to = path.join(target, it.targetRel || it.rel);
    const partial = to + '.diskbackup-partial';
    try {
      await fsp.mkdir(path.dirname(to), { recursive: true });
      await fsp.copyFile(from, partial);
      const st = await fsp.stat(from);
      await fsp.utimes(partial, st.atime, st.mtime);

      if (fs.existsSync(to)) {
        const keep = path.join(versionsRoot, it.targetRel || it.rel);
        await fsp.mkdir(path.dirname(keep), { recursive: true });
        await fsp.rename(to, keep);
        result.versioned++;
        result.versionsRoot = versionsRoot;
      }
      await fsp.rename(partial, to);
      result.copied++;
      result.copiedRels.push(it.rel);
      result.bytes += it.size;
    } catch (err) {
      result.failed.push({ rel: it.rel, message: err.message });
      try { await fsp.rm(partial, { force: true }); } catch { /* נשאר לניקוי בסריקה הבאה */ }
    }
    doneBytes += it.size;
  }
  if (onProgress) onProgress({ done: items.length, total: items.length, bytes: doneBytes, totalBytes, rel: '' });
  return result;
}

module.exports = { walk, listSource, isExcluded, compare, backup, hashFile, freeBytes, summarize, keyOf, STATUS, VERSIONS_DIR, SKIP_FILES, CancelledError };
