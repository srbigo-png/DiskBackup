'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const engine = require('./engine');

let win = null;
let cancelFlag = false;
let busy = false;

function createWindow() {
  nativeTheme.themeSource = 'dark'; // dark title bar to match the UI
  win = new BrowserWindow({
    width: 1140,
    height: 780,
    minWidth: 860,
    minHeight: 580,
    title: 'גיבוי משלים',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    backgroundColor: '#0f1420',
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

ipcMain.handle('scan', async (_e, { source, target }) => {
  const bad = validate(source, target);
  if (bad) return { error: bad };
  if (busy) return { error: 'פעולה אחרת כבר רצה' };
  busy = true;
  cancelFlag = false;
  try {
    const res = await engine.compare(source, target, {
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

ipcMain.handle('cancel', () => { cancelFlag = true; });

ipcMain.handle('open-folder', (_e, dir) => shell.openPath(dir));
