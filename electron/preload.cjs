const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('verdantDesktop', {
  isElectron: true,
  pickDirectory: () => ipcRenderer.invoke('verdant:pickDirectory'),
  revealPath: (targetPath) => ipcRenderer.invoke('verdant:revealPath', targetPath),
  getAppInfo: () => ipcRenderer.invoke('verdant:getAppInfo'),
});
