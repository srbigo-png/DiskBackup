'use strict';
// Builds the Microsoft Store package (.appx) into out/store. The Store signs it after upload,
// so it is built unsigned. The identity (Name, Publisher, PublisherDisplayName) must be the one
// Partner Center gives after reserving the app name: until then the build uses DiskBackup.Dev.
// Override with env: STORE_IDENTITY, STORE_PUBLISHER, STORE_PUBLISHER_NAME.
const { execFileSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const env = { ...process.env, ELECTRON_BUILDER_CACHE: path.join(root, 'work', 'eb-cache'), CSC_IDENTITY_AUTO_DISCOVERY: 'false' };
const cli = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
const identity = process.env.STORE_IDENTITY || 'DiskBackup.Dev';
const publisher = process.env.STORE_PUBLISHER || 'CN=DiskBackup.Dev';
const publisherName = process.env.STORE_PUBLISHER_NAME || 'DiskBackup';
execFileSync(process.execPath, [
  cli, '--win', 'appx', '--x64',
  '-c.directories.output=out/store',
  `-c.appx.identityName=${identity}`,
  `-c.appx.publisher=${publisher}`,
  `-c.appx.publisherDisplayName=${publisherName}`,
], { cwd: root, env, stdio: 'inherit' });
