'use strict';
// Builds the Hebrew installer (NSIS) and the portable exe into out/dist.
// Tool downloads (NSIS, winCodeSign) are cached inside the project (work/eb-cache), not in %LocalAppData%.
//
// npm run dist -- --test: a test build for the virtual machine, into out/test, with
// "test-build.flag" in the resources: there the purchase of the full version is simulated.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const test = process.argv.includes('--test');
const env = { ...process.env, ELECTRON_BUILDER_CACHE: path.join(root, 'work', 'eb-cache'), CSC_IDENTITY_AUTO_DISCOVERY: 'false' };
const cli = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
const args = [cli, '--win', 'nsis', 'portable', '--x64'];
if (test) {
  const flag = path.join(root, 'work', 'test-build.flag');
  fs.mkdirSync(path.dirname(flag), { recursive: true });
  fs.writeFileSync(flag, 'Test build: the purchase of the full version is simulated.\n');
  args.push(
    '-c.directories.output=out/test',
    `-c.extraResources.from=${path.relative(root, flag).split(path.sep).join("/")}`,
    "-c.extraResources.to=test-build.flag",
    '-c.nsis.artifactName=DiskBackup-Setup-${version}-Test.${ext}',
    '-c.portable.artifactName=DiskBackup-Portable-${version}-Test.${ext}',
  );
}
execFileSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
