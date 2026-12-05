'use strict';
// Builds the Hebrew installer (NSIS) and the portable exe into out/dist.
// Tool downloads (NSIS, winCodeSign) are cached inside the project (work/eb-cache), not in %LocalAppData%.
const { execFileSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const env = { ...process.env, ELECTRON_BUILDER_CACHE: path.join(root, 'work', 'eb-cache'), CSC_IDENTITY_AUTO_DISCOVERY: 'false' };
const cli = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
execFileSync(process.execPath, [cli, '--win', 'nsis', 'portable', '--x64'], { cwd: root, env, stdio: 'inherit' });
