'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const engine = require('./engine');
const { makeLicense } = require('./license');
const store = require('./store');

let win = null;
let license = null;

// The owner build (the creator's computer) has "owner.flag" in its resources: always the full version.
function isOwnerBuild() {
  return app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'owner.flag'));
}
// A test build has "test-build.flag" in its resources (npm run dist -- --test); running from the source counts too.
function isTestBuild() {
  return !app.isPackaged || fs.existsSync(path.join(process.resourcesPath, 'test-build.flag'));
}
let cancelFlag = false;
let busy = false;

function createWindow() {
  nativeTheme.themeSource = 'light'; // light title bar to match the sky-blue UI
  win = new BrowserWindow({
    width: 1140,
    height: 780,
    minWidth: 860,
    minHeight: 580,
    title: 'DiskBackup', // the page sets the title in the interface language
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    backgroundColor: '#dcf0fd',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  license = makeLicense({ dir: app.getPath('userData'), isTestBuild: isTestBuild() && !isOwnerBuild(), isOwnerBuild: isOwnerBuild() });
  license.touch();
  createWindow();
  // Store package: ask the Store on every launch (a purchase on another device, or a refund)
  if (store.available()) refreshStoreLicense();
});
app.on('window-all-closed', () => app.quit());

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

ipcMain.handle('pick-folder', async (_e, title) => {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

function sameOrInside(a, b) {
  const rel = path.relative(path.resolve(a), path.resolve(b));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function validate(source, target) {
  if (!source || !target) return 'NEED_FOLDERS';
  if (sameOrInside(source, target) || sameOrInside(target, source)) {
    return 'SAME_FOLDER';
  }
  return null;
}

// Which files/folders the user unchecked, saved per source folder between runs.
function selectionsFile() { return path.join(app.getPath('userData'), 'selections.json'); }
function readSelections() {
  try { return JSON.parse(fs.readFileSync(selectionsFile(), 'utf8')); } catch { return {}; }
}
ipcMain.handle('get-excluded', (_e, source) => readSelections()[String(source).toLowerCase()] || []);
ipcMain.handle('set-excluded', (_e, { source, excluded }) => {
  const all = readSelections();
  const k = String(source).toLowerCase();
  if (excluded && excluded.length) all[k] = excluded; else delete all[k];
  fs.mkdirSync(path.dirname(selectionsFile()), { recursive: true });
  fs.writeFileSync(selectionsFile(), JSON.stringify(all, null, 1));
  return true;
});

// Lists all files in a folder: the source (for the selection tree) or the disk folder (read only).
ipcMain.handle('list-source', async (_e, source) => {
  if (!source) return { error: 'No folder', code: 'NEED_FOLDER' };
  if (!license.status().full) return { locked: true }; // the file lists are part of the full version
  if (busy) return { error: 'Busy', code: 'BUSY' };
  busy = true;
  cancelFlag = false;
  try {
    return await engine.listSource(source, {
      isCancelled: () => cancelFlag,
      onFile: (count) => { if (count % 200 === 0) send('scan-progress', { phase: 'list', count }); },
    });
  } catch (err) {
    return err.cancelled ? { cancelled: true } : { error: err.message };
  } finally {
    busy = false;
  }
});

ipcMain.handle('scan', async (_e, { source, target, excluded }) => {
  const bad = validate(source, target);
  if (bad) return { error: bad, code: bad };
  if (busy) return { error: 'Busy', code: 'BUSY' };
  busy = true;
  cancelFlag = false;
  try {
    const res = await engine.compare(source, target, {
      excluded,
      dedupe: license.status().full, // duplicates are part of the full version
      isCancelled: () => cancelFlag,
      onProgress: (p) => send('scan-progress', p),
    });
    res.freeBytes = await engine.freeBytes(target);
    if (!license.status().full) { delete res.sourceFiles; delete res.targetFiles; delete res.dupes; delete res.targetDupes; }
    return res;
  } catch (err) {
    return err.cancelled ? { cancelled: true } : { error: err.message };
  } finally {
    busy = false;
  }
});

ipcMain.handle('backup', async (_e, { source, target, items, lang, log }) => {
  const bad = validate(source, target);
  if (bad) return { error: bad, code: bad };
  if (busy) return { error: 'Busy', code: 'BUSY' };
  // the free version only adds missing files: nothing on the disk is replaced or deleted
  if (!license.status().full && items.some((it) => it.targetRel)) {
    return { error: 'Replace is locked', code: 'REPLACE_LOCKED' };
  }
  if (license.overLimit(items)) {
    const st = license.status();
    return { error: 'Over the free limit', code: 'LIMIT', args: [st.maxFiles, st.maxBytes] };
  }
  busy = true;
  cancelFlag = false;
  try {
    return await engine.backup(source, target, items, {
      noReplace: !license.status().full,
      lang,
      log,
      isCancelled: () => cancelFlag,
      onProgress: (p) => send('backup-progress', p),
    });
  } catch (err) {
    return { error: err.message };
  } finally {
    busy = false;
  }
});

// The log is always written on the disk (so the history is whole after upgrading), but read only in the full version.
ipcMain.handle('read-log', (_e, dir) => (dir && license.status().full ? engine.readBackupLog(dir) : []));

ipcMain.handle('license-status', () => license.status());
ipcMain.handle('end-trial', () => (license.endTrial() ? license.status() : null));
// Asks the Store whether the add-on is owned, and tells the window when the answer changes the license.
async function refreshStoreLicense() {
  const r = await store.checkAddOn();
  if (r.ok && license.setStoreLicense(r.active)) send('license-changed', license.status());
  return r.ok && r.active;
}
let storePoll = null;

ipcMain.handle('buy', () => {
  if (license.status().state === 'purchased') return { ok: true, status: license.status() };
  if (license.markPurchased()) return { ok: true, status: license.status() }; // test build: simulated
  if (!store.available()) return { ok: false, code: 'NO_STORE' };
  // The purchase happens in the Store app; check every 5 seconds for 10 minutes until it is owned.
  store.openPurchase();
  clearInterval(storePoll);
  let tries = 0;
  storePoll = setInterval(async () => {
    if (++tries > 120 || (await refreshStoreLicense())) clearInterval(storePoll);
  }, 5000);
  return { ok: false, code: 'STORE_OPENED' };
});

ipcMain.handle('cancel', () => { cancelFlag = true; });

ipcMain.handle('open-folder', (_e, dir) => shell.openPath(dir));
