'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFolder: (title) => ipcRenderer.invoke('pick-folder', title),
  scan: (source, target, excluded) => ipcRenderer.invoke('scan', { source, target, excluded }),
  listSource: (source) => ipcRenderer.invoke('list-source', source),
  listFolder: (dir) => ipcRenderer.invoke('list-source', dir),
  readLog: (dir) => ipcRenderer.invoke('read-log', dir),
  licenseStatus: () => ipcRenderer.invoke('license-status'),
  buy: () => ipcRenderer.invoke('buy'),
  endTrial: () => ipcRenderer.invoke('end-trial'),
  onLicenseChanged: (fn) => ipcRenderer.on('license-changed', (_e, st) => fn(st)),
  getExcluded: (source) => ipcRenderer.invoke('get-excluded', source),
  setExcluded: (source, excluded) => ipcRenderer.invoke('set-excluded', { source, excluded }),
  backup: (source, target, items, lang, log) => ipcRenderer.invoke('backup', { source, target, items, lang, log }),
  cancel: () => ipcRenderer.invoke('cancel'),
  openFolder: (dir) => ipcRenderer.invoke('open-folder', dir),
  onScanProgress: (fn) => ipcRenderer.on('scan-progress', (_e, p) => fn(p)),
  onBackupProgress: (fn) => ipcRenderer.on('backup-progress', (_e, p) => fn(p)),
});
