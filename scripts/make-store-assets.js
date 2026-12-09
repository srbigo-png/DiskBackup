'use strict';
// Builds the Microsoft Store tiles (assets/appx/*.png) from assets/icon.png.
// electron-builder picks them up by name for the AppX/MSIX package.
// Needs ffmpeg on PATH. Usage: npm run store-assets

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'assets');
const SRC = path.join(ASSETS, 'icon.png');
const OUT = path.join(ASSETS, 'appx');

// [file, width, height, icon size inside the tile]
const TILES = [
  ['StoreLogo.png', 50, 50, 50],
  ['Square44x44Logo.png', 44, 44, 44],
  ['Square150x150Logo.png', 150, 150, 110],
  ['Wide310x150Logo.png', 310, 150, 110],
  ['LargeTile.png', 310, 310, 220],
  ['SmallTile.png', 71, 71, 56],
];

fs.mkdirSync(OUT, { recursive: true });
for (const [name, w, h, s] of TILES) {
  const vf = `scale=${s}:${s}:flags=lanczos,format=rgba,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', SRC, '-vf', vf, '-frames:v', '1', path.join(OUT, name)]);
  console.log(`${name} ${w}x${h}`);
}
