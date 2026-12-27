// SmartSpectra's preload bridge plus a small Manjha API. Bundled by esbuild.
require('@smartspectra/node-sdk/preload');
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('patang', {
  askCamera: () => ipcRenderer.invoke('patang:camera-permission'),
  release: () => ipcRenderer.send('patang:release'),
  onSignalEnd: (handler) => ipcRenderer.on('patang:signal-ended', () => handler()),
  saveReplay: (data, demo) => ipcRenderer.invoke('patang:saveReplay', data, demo),
  revealReplay: () => ipcRenderer.invoke('patang:revealReplay'),
  config: () => ipcRenderer.invoke('patang:config'),
  saveKey: (key) => ipcRenderer.invoke('patang:saveKey', key),
  forget: () => ipcRenderer.invoke('patang:forget'),
  open: (which) => ipcRenderer.invoke('patang:openExternal', which),
});
