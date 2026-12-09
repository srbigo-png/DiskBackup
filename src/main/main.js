'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const engine = require('./engine');

let win = null;
let cancelFlag = false;
let busy = false;

function createWindow() {
  nativeTheme.themeSource = 'light'; // light title bar to match the sky-blue UI
  win = new BrowserWindow({
    width: 1140,
    height: 780,
    minWidth: 860,
    minHeight: 580,
    title: 'גיבוי משלים',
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

app.whenReady().then(createWindow);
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
  if (!source || !target) return 'יש לבחור תיקיית מקור ותיקיית יעד';
  if (sameOrInside(source, target) || sameOrInside(target, source)) {
    return 'תיקיית המקור והיעד לא יכולות להיות אותה תיקייה או אחת בתוך השנייה';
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
  if (!source) return { error: 'יש לבחור תיקייה' };
  if (busy) return { error: 'פעולה אחרת כבר רצה' };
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
  if (bad) return { error: bad };
  if (busy) return { error: 'פעולה אחרת כבר רצה' };
  busy = true;
  cancelFlag = false;
  try {
    const res = await engine.compare(source, target, {
      excluded,
      isCancelled: () => cancelFlag,
      onProgress: (p) => send('scan-progress', p),
    });
    res.freeBytes = await engine.freeBytes(target);
    return res;
  } catch (err) {
    return err.cancelled ? { cancelled: true } : { error: err.message };
  } finally {
    busy = false;
  }
});

ipcMain.handle('backup', async (_e, { source, target, items }) => {
  const bad = validate(source, target);
  if (bad) return { error: bad };
  if (busy) return { error: 'פעולה אחרת כבר רצה' };
  busy = true;
  cancelFlag = false;
  try {
    return await engine.backup(source, target, items, {
      isCancelled: () => cancelFlag,
      onProgress: (p) => send('backup-progress', p),
    });
  } catch (err) {
    return { error: err.message };
  } finally {
    busy = false;
  }
});

ipcMain.handle('read-log', (_e, dir) => (dir ? engine.readBackupLog(dir) : []));

ipcMain.handle('cancel', () => { cancelFlag = true; });

ipcMain.handle('open-folder', (_e, dir) => shell.openPath(dir));
