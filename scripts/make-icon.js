'use strict';
// Builds the app icon from assets/icon-source.webp:
// removes the dark background (flood fill from the edges), crops to the shield,
// recolors it and draws the menorah and the ancient text (icon-art.js),
// and writes assets/icon.png (1024) + assets/icon.ico (16..256, PNG-compressed).
// Needs ffmpeg on PATH. Usage: npm run icon

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'assets');
const SRC = path.join(ASSETS, 'icon-source.webp');
const ICON = path.join(ASSETS, 'icon.png');
const GOLD = path.join(__dirname, '..', 'work', 'icon-gold.png'); // intermediate, not in the repo
const SIZES = [256, 128, 64, 48, 32, 24, 16];

function ffmpeg(args, input) {
  return execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 256 * 1024 * 1024 });
}

fs.mkdirSync(path.dirname(GOLD), { recursive: true });
const W = 1024;
const H = 1024;
const px = ffmpeg(['-i', SRC, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
if (px.length !== W * H * 4) throw new Error(`unexpected size ${px.length}`);

// Background = dark and unsaturated. The shield has a bright gold rim all around,
// so a flood fill from the border never gets inside it.
function isBg(i) {
  const r = px[i], g = px[i + 1], b = px[i + 2];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx < 78 && mx - mn < 28;
}

const bg = new Uint8Array(W * H);
const stack = [];
for (let x = 0; x < W; x++) { stack.push(x, (H - 1) * W + x); }
for (let y = 0; y < H; y++) { stack.push(y * W, y * W + W - 1); }
while (stack.length) {
  const p = stack.pop();
  if (bg[p] || !isBg(p * 4)) continue;
  bg[p] = 1;
  const x = p % W, y = (p / W) | 0;
  if (x > 0) stack.push(p - 1);
  if (x < W - 1) stack.push(p + 1);
  if (y > 0) stack.push(p - W);
  if (y < H - 1) stack.push(p + W);
}

// Soft edge: alpha = share of non-background pixels in a 5x5 window.
const alpha = new Uint8Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let keep = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= H) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx; if (xx < 0 || xx >= W) continue;
        n++; if (!bg[yy * W + xx]) keep++;
      }
    }
    alpha[y * W + x] = bg[y * W + x] ? Math.round((keep / n) * 255 * 0.6) : Math.round((keep / n) * 255);
  }
}

// Crop to the shield: bounding box of solid pixels, ignoring tiny sparkles.
let x0 = W, y0 = H, x1 = 0, y1 = 0;
for (let y = 0; y < H; y++) {
  let row = 0;
  for (let x = 0; x < W; x++) if (alpha[y * W + x] > 200) row++;
  if (row < 6) continue;
  for (let x = 0; x < W; x++) {
    if (alpha[y * W + x] > 200) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  }
  if (y < y0) y0 = y; if (y > y1) y1 = y;
}
const side = Math.round(Math.max(x1 - x0, y1 - y0) * 1.06);
const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
const sx = Math.round(cx - side / 2), sy = Math.round(cy - side / 2);

const out = Buffer.alloc(side * side * 4);
for (let y = 0; y < side; y++) {
  for (let x = 0; x < side; x++) {
    const X = sx + x, Y = sy + y;
    if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const s = (Y * W + X) * 4, d = (y * side + x) * 4;
    out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2];
    out[d + 3] = alpha[Y * W + X];
  }
}

const raw = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${side}x${side}`, '-i', '-'];
ffmpeg([...raw, '-vf', 'scale=1024:1024:flags=lanczos', '-y', GOLD], out);
execFileSync(require('electron'), [path.join(__dirname, 'icon-art.js'), GOLD, ICON], { stdio: 'inherit', timeout: 120000 });

const pngs = SIZES.map((s) => ffmpeg(['-i', ICON, '-vf', `scale=${s}:${s}:flags=lanczos`, '-f', 'image2pipe', '-vcodec', 'png', '-']));

// ICO container with PNG entries
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach((png, i) => {
  const s = SIZES[i];
  const e = 6 + i * 16;
  header.writeUInt8(s >= 256 ? 0 : s, e);
  header.writeUInt8(s >= 256 ? 0 : s, e + 1);
  header.writeUInt8(0, e + 2);
  header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(png.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += png.length;
});
fs.writeFileSync(path.join(ASSETS, 'icon.ico'), Buffer.concat([header, ...pngs]));
console.log(`crop ${side}px at (${sx},${sy}); wrote icon.png and icon.ico (${SIZES.join(', ')})`);
