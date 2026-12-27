// Dedicated Electron test host. No Presage key, hardware, network or camera.
const { app, BrowserWindow, session } = require('electron');
const path = require('node:path');
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
  const win = new BrowserWindow({
    width: 960,
    height: 640,
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  await win.loadURL('about:blank');
});
app.on('window-all-closed', () => app.quit());
