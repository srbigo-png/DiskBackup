// Fills the Partner Center store listing CSV (exported with "Export listings") from store/listing.js
// and lays out an import folder: the CSV plus images/<lang>/*.png, and image paths that start with
// the name of the uploaded folder itself (Partner Center requires it: my_folder/images/x.png).
// Usage: node store/fill-listing-csv.js <exported.csv> <screenshots dir: <lang>/*.png> <out dir>
const fs = require('fs');
const p = require('path');
const L = require('./listing.js');
const [src, shots, out] = process.argv.slice(2);

function parse(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const esc = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const raw = fs.readFileSync(src, 'utf8').replace(/^\uFEFF/, '');
const rows = parse(raw);
const head = rows[0];
const byField = Object.fromEntries(rows.map((r, i) => [r[0], i]));
const SHOTS = ['1-source.png', '2-compare.png', '3-disk.png'];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const set = (field, col, v) => { const i = byField[field]; if (i == null) throw new Error('no field ' + field); rows[i][col] = v; };

for (let col = 4; col < head.length; col++) {
  const code = head[col]; // e.g. he-il
  const x = L[code.split('-')[0]];
  if (!x) throw new Error('no texts for ' + code);
  set('Description', col, x.desc.replace(/\r\n/g, '\n')); // line breaks inside a cell: LF
  set('ReleaseNotes', col, x.notes);
  set('ShortDescription', col, x.short);
  x.features.forEach((f, k) => set('Feature' + (k + 1), col, f));
  x.keywords.forEach((k2, k) => set('SearchTerm' + (k + 1), col, k2));
  fs.mkdirSync(p.join(out, 'images', code), { recursive: true });
  SHOTS.forEach((f, k) => {
    fs.copyFileSync(p.join(shots, code.split('-')[0], f), p.join(out, 'images', code, f));
    set('DesktopScreenshot' + (k + 1), col, `${p.basename(out)}/images/${code}/${f}`);
  });
}
fs.writeFileSync(p.join(out, p.basename(src)), '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n'), 'utf8'); // like the export: CRLF rows, no newline at the end
console.log('ok', head.slice(4).join(' '));
