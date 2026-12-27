// SmartSpectra's preload bridge plus a small Manjha API. Bundled by esbuild.
require('@smartspectra/node-sdk/preload');
const { contextBridge, ipcRenderer } = require('electron');

// One outstanding thumbnail request at most. A slow game cannot queue camera frames.
let previewPort, timer;
function stopPreview() {
  clearTimeout(timer);
  previewPort?.close();
  previewPort = null;
}
function startPreview(draw) {
  stopPreview();
  const { port1, port2 } = new MessageChannel();
  previewPort = port1;
  port1.onmessage = ({ data }) => {
    if (port1 !== previewPort) return;
    draw(data);
    timer = setTimeout(() => {
      if (port1 === previewPort) port1.postMessage('next');
    }, 125);
  };
  ipcRenderer.postMessage('patang:preview', null, [port2]);
  port1.postMessage('next');
}

contextBridge.exposeInMainWorld('patang', {
  startPreview,
  stopPreview,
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
