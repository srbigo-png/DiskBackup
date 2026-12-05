'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFolder: (title) => ipcRenderer.invoke('pick-folder', title),
  scan: (source, target) => ipcRenderer.invoke('scan', { source, target }),
  backup: (source, target, items) => ipcRenderer.invoke('backup', { source, target, items }),
  cancel: () => ipcRenderer.invoke('cancel'),
  openFolder: (dir) => ipcRenderer.invoke('open-folder', dir),
  onScanProgress: (fn) => ipcRenderer.on('scan-progress', (_e, p) => fn(p)),
  onBackupProgress: (fn) => ipcRenderer.on('backup-progress', (_e, p) => fn(p)),
});
