'use strict';
// בדיקות למנוע. להרצה רק בתוך Windows Sandbox: npm test
// תיקיות הבדיקה נוצרות בתוך הפרויקט (work/) ונמחקות בסוף.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { compare, backup, readBackupLog, VERSIONS_DIR } = require('../src/main/engine');

const WORK = path.join(__dirname, '..', 'work', 'engine-test');

function write(file, content, mtime) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  if (mtime) fs.utimesSync(file, mtime, mtime);
}

test('השוואה מזהה חסר, שונה וזהה, וגיבוי משלים מעתיק רק אותם', async () => {
  fs.rmSync(WORK, { recursive: true, force: true });
  const src = path.join(WORK, 'src');
  const dst = path.join(WORK, 'dst');
  const t0 = new Date('2026-01-01T10:00:00Z');
  const t1 = new Date('2026-02-01T10:00:00Z');

  write(path.join(src, 'same.txt'), 'abc', t0);
  write(path.join(dst, 'same.txt'), 'abc', t0);

  write(path.join(src, 'same-content-other-date.txt'), 'xyz', t1);
  write(path.join(dst, 'same-content-other-date.txt'), 'xyz', t0);

  write(path.join(src, 'diff-size.txt'), 'longer', t0);
  write(path.join(dst, 'diff-size.txt'), 'short', t0);

  write(path.join(src, 'diff-content.txt'), 'aaa', t1);
  write(path.join(dst, 'diff-content.txt'), 'bbb', t0);

  write(path.join(src, 'sub', 'missing.txt'), 'new', t0);
  write(path.join(dst, 'only-on-disk.txt'), 'keep me', t0);

  const r = await compare(src, dst);
  const by = Object.fromEntries(r.items.map((it) => [it.rel.split(path.sep).join('/'), it.status]));
  assert.strictEqual(by['same.txt'], 'same');
  assert.strictEqual(by['same-content-other-date.txt'], 'same');
  assert.strictEqual(by['diff-size.txt'], 'changed');
  assert.strictEqual(by['diff-content.txt'], 'changed');
  assert.strictEqual(by['sub/missing.txt'], 'missing');
  assert.strictEqual(r.onlyInTarget, 1);

  const todo = r.items.filter((it) => it.status !== 'same');
  const res = await backup(src, dst, todo);
  assert.strictEqual(res.copied, 3);
  assert.strictEqual(res.versioned, 2);
  assert.strictEqual(res.failed.length, 0);

  // הקובץ שרק בדיסק לא נמחק
  assert.strictEqual(fs.readFileSync(path.join(dst, 'only-on-disk.txt'), 'utf8'), 'keep me');
  // הגרסה הקודמת נשמרה
  const vdirs = fs.readdirSync(path.join(dst, VERSIONS_DIR));
  assert.strictEqual(vdirs.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(dst, VERSIONS_DIR, vdirs[0], 'diff-content.txt'), 'utf8'), 'bbb');

  // סריקה שנייה: הכול זהה
  const r2 = await compare(src, dst);
  assert.strictEqual(r2.summary.missing + r2.summary.changed, 0);

  fs.rmSync(WORK, { recursive: true, force: true });
});

test('backup writes a log on the disk; the log is read back and never compared', async () => {
  fs.rmSync(WORK, { recursive: true, force: true });
  const src = path.join(WORK, 'src');
  const dst = path.join(WORK, 'dst');
  write(path.join(src, 'a.txt'), 'a');
  write(path.join(src, 'sub', 'b.txt'), 'bb');

  const r = await compare(src, dst);
  await backup(src, dst, r.items);
  const log = await readBackupLog(dst);
  assert.deepStrictEqual(log.map(([key]) => key).sort(), ['a.txt', 'sub/b.txt']);
  assert.ok(log.every(([, at]) => Math.abs(Date.now() - at) < 60000));

  const r2 = await compare(src, dst);
  assert.strictEqual(r2.onlyInTarget, 0); // the log file is not counted as a disk-only file
  assert.ok(r2.targetFiles.every((f) => typeof f.birthtimeMs === 'number'));

  fs.rmSync(WORK, { recursive: true, force: true });
});

test('unchecked files and folders are not compared; new files in an unchecked folder stay out', async () => {
  fs.rmSync(WORK, { recursive: true, force: true });
  const src = path.join(WORK, 'src');
  const dst = path.join(WORK, 'dst');
  write(path.join(src, 'keep.txt'), 'a');
  write(path.join(src, 'skip.txt'), 'b');
  write(path.join(src, 'Old', 'x.txt'), 'c');
  write(path.join(src, 'Old', 'added-later.txt'), 'd');
  write(path.join(src, 'New', 'y.txt'), 'e');

  const r = await compare(src, dst, { excluded: ['skip.txt', 'old'] });
  const rels = r.items.map((it) => it.rel.split(path.sep).join('/')).sort();
  assert.deepStrictEqual(rels, ['New/y.txt', 'keep.txt']);
  assert.strictEqual(r.excludedCount, 3);
  assert.strictEqual(r.sourceFiles.length, 5);

  fs.rmSync(WORK, { recursive: true, force: true });
});

test('קבצי מערכת (desktop.ini, Thumbs.db) לא נסרקים, לא מועתקים ולא נדרסים', async () => {
  fs.rmSync(WORK, { recursive: true, force: true });
  const src = path.join(WORK, 'src');
  const dst = path.join(WORK, 'dst');
  write(path.join(src, 'desktop.ini'), '[.ShellClassInfo]\nLocalizedResourceName=Pictures');
  write(path.join(src, 'Thumbs.db'), 'thumbs');
  write(path.join(src, 'sub', 'Desktop.ini'), 'x');
  write(path.join(src, 'photo.jpg'), 'img');
  write(path.join(dst, 'desktop.ini'), '[.ShellClassInfo]\nLocalizedResourceName=Documents');

  const r = await compare(src, dst);
  assert.deepStrictEqual(r.items.map((it) => it.rel), ['photo.jpg']);
  assert.strictEqual(r.onlyInTarget, 0);

  const res = await backup(src, dst, r.items);
  assert.strictEqual(res.copied, 1);
  assert.strictEqual(res.versioned, 0);
  assert.match(fs.readFileSync(path.join(dst, 'desktop.ini'), 'utf8'), /Documents/);
  assert.ok(!fs.existsSync(path.join(dst, 'Thumbs.db')));
  assert.ok(!fs.existsSync(path.join(dst, VERSIONS_DIR)));

  fs.rmSync(WORK, { recursive: true, force: true });
});

test('free version (noReplace): an existing file on the disk is never touched', async () => {
  fs.rmSync(WORK, { recursive: true, force: true });
  const src = path.join(WORK, 'src');
  const dst = path.join(WORK, 'dst');
  write(path.join(src, 'new.txt'), 'new');
  write(path.join(src, 'same-name.txt'), 'changed in the source');
  write(path.join(dst, 'same-name.txt'), 'old on the disk');

  // even if a changed file arrives without targetRel, it must not replace the one on the disk
  const r = await backup(src, dst, [{ rel: 'new.txt', size: 3 }, { rel: 'same-name.txt', size: 21 }], { noReplace: true });
  assert.strictEqual(r.copied, 1);
  assert.strictEqual(r.failed.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(dst, 'same-name.txt'), 'utf8'), 'old on the disk');
  assert.strictEqual(fs.existsSync(path.join(dst, VERSIONS_DIR)), false);

  fs.rmSync(WORK, { recursive: true, force: true });
});

test('duplicates: a moved file is not copied again; folder and file twins are found; same size and date but other content is not a twin', async () => {
  fs.rmSync(WORK, { recursive: true, force: true });
  const src = path.join(WORK, 'src');
  const dst = path.join(WORK, 'dst');
  const t0 = new Date('2026-01-01T10:00:00Z');

  // moved: on the disk under an old folder name, in the source under a new one
  write(path.join(src, 'new place', 'photo.jpg'), 'PHOTO-1', t0);
  write(path.join(dst, 'old place', 'photo.jpg'), 'PHOTO-1', t0);
  // same size and date, different content: must still be backed up
  write(path.join(src, 'burst', 'a.jpg'), 'AAAA', t0);
  write(path.join(dst, 'other', 'b.jpg'), 'BBBB', t0);
  // a duplicate folder and a duplicate file in the source
  write(path.join(src, 'Docs', 'x.txt'), 'xx-content', t0);
  write(path.join(src, 'Docs', 'sub', 'y.txt'), 'yy-content', t0);
  write(path.join(src, 'Docs - copy', 'x.txt'), 'xx-content', t0);
  write(path.join(src, 'Docs - copy', 'sub', 'y.txt'), 'yy-content', t0);
  write(path.join(src, 'one.bin'), 'same-bytes', t0);
  write(path.join(src, 'two.bin'), 'same-bytes', t0);

  const res = await compare(src, dst, { dedupe: true });
  const by = Object.fromEntries(res.items.map((it) => [it.rel.split(path.sep).join('/'), it]));
  assert.strictEqual(by['new place/photo.jpg'].reason, 'elsewhere');
  assert.strictEqual(by['new place/photo.jpg'].status, 'same');
  assert.strictEqual(by['new place/photo.jpg'].foundAt.split(path.sep).join('/'), 'old place/photo.jpg');
  assert.strictEqual(by['burst/a.jpg'].status, 'missing');

  assert.strictEqual(res.dupes.folders.length, 1);
  assert.deepStrictEqual(res.dupes.folders[0].rels, ['Docs', 'Docs - copy']);
  // the files inside the duplicate folders are not listed again; one.bin and two.bin are
  assert.strictEqual(res.dupes.files.length, 1);
  assert.deepStrictEqual(res.dupes.files[0].rels, ['one.bin', 'two.bin']);

  // without dedupe (free version) nothing changes
  const plain = await compare(src, dst, {});
  assert.strictEqual(plain.items.find((it) => it.rel.endsWith('photo.jpg')).status, 'missing');
  assert.strictEqual(plain.dupes, null);
  fs.rmSync(WORK, { recursive: true, force: true });
});
