const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cinefilmDesktop', {
  isElectron: true,
  platform: process.platform,
  getBridgeUrl: () => ipcRenderer.invoke('bridge:getUrl'),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  clickAt: (x, y) => ipcRenderer.invoke('window:clickAt', x, y),
  onMaximizeChange: (cb) => {
    const handler = (_, isMax) => cb(Boolean(isMax));
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },
});
