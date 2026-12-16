const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  state: () => ipcRenderer.invoke('state'),
  run: (name, args) => ipcRenderer.invoke('run', name, args),
  app: () => ipcRenderer.invoke('app'),
  cmd: (name, args) => ipcRenderer.invoke('cmd', name, args),
  on: (ch, fn) => { if (['state', 'app'].includes(ch)) ipcRenderer.on(ch, (e, d) => fn(d)); },
});
