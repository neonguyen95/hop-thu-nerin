'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hopthu', {
  call: (name, ...args) => ipcRenderer.invoke('shell:' + name, ...args),
  on: (name, fn) => { ipcRenderer.on('shell:' + name, (_e, data) => fn(data)); },
});
