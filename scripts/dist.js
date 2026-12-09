'use strict';
// Builds the Hebrew installer (NSIS) and the portable exe into out/dist.
// Tool downloads (NSIS, winCodeSign) are cached inside the project (work/eb-cache), not in %LocalAppData%.
//
// npm run dist -- --test: a test build for the virtual machine, into out/test, with
// "test-build.flag" in the resources: there the purchase of the full version is simulated.
//
// npm run dist -- --owner: the creator's own build, into out/owner, with "owner.flag" in the
// resources: always the full version. Not for distribution.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const test = process.argv.includes('--test');
const owner = process.argv.includes('--owner');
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
if (owner) {
  const flag = path.join(root, 'work', 'owner.flag');
  fs.mkdirSync(path.dirname(flag), { recursive: true });
  fs.writeFileSync(flag, 'Owner build: always the full version. Not for distribution.\n');
  args.push(
    '-c.directories.output=out/owner',
    `-c.extraResources.from=${path.relative(root, flag).split(path.sep).join('/')}`,
    '-c.extraResources.to=owner.flag',
    '-c.nsis.artifactName=DiskBackup-Setup-${version}-Owner.${ext}',
    '-c.portable.artifactName=DiskBackup-Portable-${version}-Owner.${ext}',
  );
}
execFileSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
