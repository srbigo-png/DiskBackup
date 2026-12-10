'use strict';
// Turns the gold shield into the app icon: light blue and white, a menorah in the top gem, and the
// scroll text in Paleo-Hebrew ("gibuy mashlim", "mechavetz u-fote'ach"). Drawn on a canvas, so it runs in Electron.
// Needs the "Segoe UI Historic" font (part of Windows). Called by make-icon.js:
// electron scripts/icon-art.js <gold.png> <out.png>
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const [from, to] = process.argv.slice(-2);
// no error window: report on the console and fail
process.on('uncaughtException', (e) => { console.error(e); process.exit(1); });

async function page(src, whole, menorah) {
  const img = new Image(); img.src = src; await img.decode();
  const S = 1024; const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const c = mk(S, S); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  // coordinates below were measured on a 3x crop that starts at (280, 300)
  const T = (k) => { k.translate(280, 300); k.scale(1 / 3, 1 / 3); };
  const poly = (k, pts) => { k.beginPath(); pts.forEach(([x, y], i) => (i ? k.lineTo(x, y) : k.moveTo(x, y))); k.closePath(); };
  const LEFT = [[140, 130], [700, 85], [838, 88], [806, 160], [775, 205], [742, 238], [708, 285], [682, 335], [658, 395], [650, 490], [600, 505], [585, 535], [640, 548], [655, 600], [620, 640], [605, 690], [575, 745], [548, 790], [512, 825], [508, 870], [470, 903], [425, 935], [408, 1000], [392, 1060], [375, 1050], [372, 970], [225, 945], [190, 800], [190, 690], [165, 520], [140, 300]];
  const RIGHT = [[755, 745], [790, 705], [850, 742], [890, 735], [890, 690], [945, 690], [955, 640], [1100, 625], [1120, 740], [1140, 1030], [570, 1072], [585, 990], [600, 920], [640, 900], [660, 850], [700, 790]];
  const m = mk(S, S); const mg = m.getContext('2d'); T(mg); mg.fillStyle = '#f00'; poly(mg, LEFT); mg.fill(); mg.fillStyle = '#0f0'; poly(mg, RIGHT); mg.fill();
  const M = mg.getImageData(0, 0, S, S).data;
  const X0 = 280, Y0 = 300, W = 440, H = 400;
  const id = g.getImageData(X0, Y0, W, H); const d = id.data;
  const lum = new Float32Array(W * H); for (let i = 0; i < W * H; i++) lum[i] = 0.4 * d[i * 4] + 0.45 * d[i * 4 + 1] + 0.15 * d[i * 4 + 2];
  const reg = (x, y) => { const o = ((y + Y0) * S + x + X0) * 4; return M[o + 3] < 128 ? 0 : M[o] > M[o + 1] ? 1 : 2; };
  const hit = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = reg(x, y); if (!r) continue;
    // a low percentile around the pixel = the bare parchment
    const v = []; for (let a = -16; a <= 16; a += 4) for (let b = -16; b <= 16; b += 4) { const xx = x + a, yy = y + b; if (xx >= 0 && yy >= 0 && xx < W && yy < H && reg(xx, yy) === r) v.push(lum[yy * W + xx]); }
    v.sort((p, q) => p - q); const base = v[Math.floor(v.length * 0.3)];
    if (lum[y * W + x] > base + (r === 1 ? 14 : 9)) hit[y * W + x] = 1;
  }
  const mask = new Uint8Array(W * H); const R = 3;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hit[y * W + x]) for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const xx = x + a, yy = y + b; if (xx >= 0 && yy >= 0 && xx < W && yy < H && a * a + b * b <= R * R + 1 && reg(xx, yy)) mask[yy * W + xx] = 1; }
  // fill the letters from the parchment around them
  for (let ch = 0; ch < 3; ch++) {
    const f = new Float32Array(W * H); for (let i = 0; i < W * H; i++) f[i] = d[i * 4 + ch];
    let sum = 0, n = 0; for (let i = 0; i < W * H; i++) if (!mask[i] && reg(i % W, (i / W) | 0)) { sum += f[i]; n++; }
    for (let i = 0; i < W * H; i++) if (mask[i]) f[i] = sum / n;
    // neighbours outside the region (feather, pen) do not bleed in
    const ok = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) ok[i] = reg(i % W, (i / W) | 0) ? 1 : 0;
    for (let it = 0; it < 900; it++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!mask[i]) continue; let s = 0, k = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (ok[j]) { s += f[j]; k++; } if (k) f[i] = s / k; }
    for (let i = 0; i < W * H; i++) if (mask[i]) d[i * 4 + ch] = f[i];
  }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < W * H; i++) if (mask[i]) { const q = (rnd() - 0.5) * 7; for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] += q; }
  g.putImageData(id, X0, Y0);

  // the light trail that crossed the old text on the right
  g.save(); T(g); poly(g, RIGHT); g.clip(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  const trail = (p, w, a) => { for (const [k, rgb, q] of [[6, '255,120,30', 0.12], [3, '255,150,60', 0.28], [1, '255,205,130', 1]]) {
    const lg = g.createLinearGradient(575, 0, 1140, 0); for (const [at, v] of [[0, 0], [0.25, 1], [0.7, 1], [1, 0.45]]) lg.addColorStop(at, 'rgba(' + rgb + ',' + a * q * v + ')');
    g.lineWidth = w * k; g.strokeStyle = lg; g.stroke(new Path2D(p)); } };
  trail('M575 1060 Q 680 985 775 915 Q 900 825 1110 788 L 1200 765', 6, 0.75); trail('M775 915 Q 880 868 960 880 Q 1060 892 1200 890', 4, 0.5);
  const sp = g.createRadialGradient(775, 915, 0, 775, 915, 42); sp.addColorStop(0, 'rgba(255,240,200,1)'); sp.addColorStop(0.25, 'rgba(255,180,80,.7)'); sp.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = sp; g.fillRect(730, 870, 90, 90); g.restore();

  if (whole) {
    const all = g.getImageData(0, 0, S, S); const a = all.data; const stops = [[0, 6, 44, 82], [0.16, 14, 84, 138], [0.38, 70, 170, 222], [0.62, 168, 222, 248], [0.85, 244, 251, 255], [1, 255, 255, 255]];
    for (let i = 0; i < a.length; i += 4) { if (!a[i + 3]) continue; const v = Math.min(1, (0.4 * a[i] + 0.45 * a[i + 1] + 0.15 * a[i + 2]) / 225); let k = 1; while (k < stops.length - 1 && stops[k][0] < v) k++; const p = stops[k - 1], q = stops[k], t = (v - p[0]) / (q[0] - p[0]); for (let ch = 0; ch < 3; ch++) a[i + ch] = p[ch + 1] + (q[ch + 1] - p[ch + 1]) * t; }
    g.putImageData(all, 0, 0);
  }
  // the new text: letters placed one by one, right to left
  const LINES = [
    [['𐤂', '𐤉', '𐤁', '𐤅', '𐤉'], 425, 252], // gimel yod bet vav yod
    [['𐤌', '𐤔', '𐤋', '𐤉', '𐤌'], 402, 408], // mem shin lamed yod mem
    [['𐤌', '𐤊', '𐤅', '𐤑'], 385, 564], // mem kaf vav tsade
    [['𐤅', '𐤐', '𐤕', '𐤇'], 375, 720], // vav pe taw het
  ];
  g.save(); T(g); poly(g, [[60, 60], [850, 60], ...LEFT.slice(3, 23), [370, 1060], [60, 1060]]); g.clip();
  for (const [letters, cx, baseY] of LINES) {
    g.save(); g.translate(cx, baseY); g.rotate(-0.075); g.font = '170px "Segoe UI Historic"'; g.lineJoin = 'round';
    const ms = letters.map((l) => { const q = g.measureText(l); return { l, L: -q.actualBoundingBoxLeft, w: q.actualBoundingBoxLeft + q.actualBoundingBoxRight }; });
    const total = ms.reduce((a, q) => a + q.w, 0); const gap = 30; const k = 0.74; g.scale(k, k);
    let x = (total + gap * (letters.length - 1)) / 2;
    const place = ms.map((q) => { x -= q.w; const r = [q.l, x - q.L]; x -= gap; return r; });
    const draw = (fn) => place.forEach(([l, px]) => fn(l, px));
    g.shadowColor = whole ? 'rgba(0,50,100,.95)' : 'rgba(40,170,255,1)'; g.shadowBlur = 18; g.strokeStyle = whole ? '#0a4f86' : '#58c0f5'; g.lineWidth = 9; draw((l, px) => { g.strokeText(l, px, 0); });
    g.shadowBlur = 6; g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff'; g.lineWidth = 4; draw((l, px) => { g.strokeText(l, px, 0); g.fillText(l, px, 0); });
    g.restore();
  }
  g.restore();
  if (menorah) {
    // the top gem: the star is covered by a clean panel, and a seven-branched menorah is drawn on it
    // (coordinates on a 6x crop that starts at (405, 15))
    g.save(); g.translate(405, 15); g.scale(1 / 6, 1 / 6); g.lineJoin = 'round';
    const panel = [[540, 350], [822, 558], [792, 938], [540, 1150], [288, 938], [258, 558]];
    const pg = g.createLinearGradient(0, 350, 0, 1150); pg.addColorStop(0, '#4aa3d6'); pg.addColorStop(0.3, '#1f6fa9'); pg.addColorStop(0.65, '#0d4f86'); pg.addColorStop(1, '#083a68');
    g.save(); g.filter = 'blur(0.8px)'; g.fillStyle = pg; poly(g, panel); g.fill(); g.restore();
    const cy = 650; const art = new Path2D();
    for (const q of [68, 136, 204]) { art.moveTo(540 - q, cy - 22); art.lineTo(540 - q, cy); art.arc(540, cy, q, Math.PI, 0, true); art.lineTo(540 + q, cy - 22); }
    art.moveTo(540, cy - 22); art.lineTo(540, 965);
    const solid = new Path2D();
    for (let q = -3; q <= 3; q++) { const x = 540 + q * 68; solid.roundRect(x - 25, cy - 40, 50, 20, 6); solid.moveTo(x, cy - 106); solid.quadraticCurveTo(x + 30, cy - 62, x, cy - 48); solid.quadraticCurveTo(x - 30, cy - 62, x, cy - 106); }
    solid.roundRect(490, 950, 100, 24, 6); solid.roundRect(460, 974, 160, 26, 6); solid.roundRect(430, 1000, 220, 26, 6);
    const paint = (stroke, fill, w, dx, dy) => { g.save(); g.translate(dx, dy); g.strokeStyle = stroke; g.fillStyle = fill; g.lineWidth = w; g.stroke(art); g.fill(solid); g.restore(); };
    g.save(); g.shadowColor = 'rgba(0,25,60,.9)'; g.shadowBlur = 3; paint('#06345f', '#06345f', 34, 5, 8); g.restore();
    paint('#6fc3ee', '#6fc3ee', 28, 2, 4);
    const lg = g.createLinearGradient(0, 540, 0, 1030); lg.addColorStop(0, '#ffffff'); lg.addColorStop(0.6, '#ffffff'); lg.addColorStop(1, '#cdeafb'); paint(lg, lg, 20, 0, 0);
    g.restore();
  }
  const icon = c.toDataURL('image/png');

  return icon;
}

app.whenReady().then(async () => {
  try {
    const src = 'data:image/png;base64,' + fs.readFileSync(from).toString('base64');
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await win.loadURL('about:blank');
    const url = await win.webContents.executeJavaScript('(' + page + ')(' + JSON.stringify(src) + ', true, true)');
    fs.writeFileSync(to, Buffer.from(url.split(',')[1], 'base64'));
    app.exit(0);
  } catch (e) { console.error(e); app.exit(1); }
});
