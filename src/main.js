// Manjha main process: one window, the SmartSpectra IPC bridge and a tiny key store.
const { dialog, app, BrowserWindow, ipcMain, session, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { utilityProcess, systemPreferences } = require('electron');
const page = require('url').pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href;
const sensors = new Set();

function shutdown(worker) {
  if (!worker || !sensors.has(worker) || worker.stopping) return;
  worker.stopping = true;
  worker.postMessage('close');
  // Native teardown can take several seconds. Keep the UI responsive while it drains.
  worker.deadline = setTimeout(() => {
    if (sensors.has(worker)) worker.kill();
  }, 12000);
}
ipcMain.handle('patang:camera-permission', async (event) => {
  if (event.senderFrame?.url !== page) return false;
  if (process.platform !== 'darwin') return true;
  return systemPreferences.askForMediaAccess('camera');
});
ipcMain.on('patang:release', (event) => {
  for (const worker of sensors) if (worker.owner === event.sender) shutdown(worker);
});
ipcMain.on('patang:preview', (event) => {
  const channel = event.ports[0];
  if (!channel) return;
  const worker = [...sensors].find((w) => w.owner === event.sender && !w.stopping);
  if (!worker || event.senderFrame?.url !== page) return channel.close();
  worker.postMessage('preview', [channel]);
});
ipcMain.on('smartspectra:attach', (event) => {
  if (event.senderFrame?.url !== page || !event.ports[0]) return;
  const wc = event.sender;
  for (const worker of sensors) shutdown(worker);
  const worker = utilityProcess.fork(path.join(__dirname, 'sensor.js'), [], { serviceName: 'Manjha sensor' });
  worker.owner = wc;
  sensors.add(worker);
  if (process.env.MANJHA_TRACE) {
    worker.on('message', (stage) => console.log('Sensor event', stage));
    worker.on('exit', (code) => console.log('Sensor exit', code));
  }
  const end = () => shutdown(worker);
  wc.once('destroyed', end);
  wc.once('render-process-gone', end);
  worker.on('exit', (code) => {
    clearTimeout(worker.deadline);
    wc.removeListener('destroyed', end);
    wc.removeListener('render-process-gone', end);
    sensors.delete(worker);
    if (code !== 0 && !worker.stopping && !wc.isDestroyed()) wc.send('patang:signal-ended');
    if (!BrowserWindow.getAllWindows().length && !sensors.size) app.quit();
  });
  worker.postMessage('attach', [event.ports[0]]);
});

const DEMO = process.argv.includes('--demo');
const keyFile = () => path.join(app.getPath('userData'), 'presage-key.bin');

function configuredKey() {
  if (process.env.PRESAGE_API_KEY?.trim())
    return { apiKey: process.env.PRESAGE_API_KEY.trim(), keySource: 'env' };
  try {
    const apiKey = require('node:util')
      .parseEnv(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8'))
      .PRESAGE_API_KEY?.trim();
    if (apiKey) return { apiKey, keySource: 'file' };
  } catch {}
  try {
    const raw = fs.readFileSync(keyFile());
    if (canRemember()) return { apiKey: safeStorage.decryptString(raw), keySource: 'saved' };
  } catch {}
  return { apiKey: '', keySource: 'none' };
}

function canRemember() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  );
}

ipcMain.handle('patang:config', () => ({
  demo: DEMO,
  videoFolder: path.basename(app.getPath('videos')),
  revealLabel: process.platform === 'darwin' ? 'Show in Finder' : 'Show in folder',
  autoplay: DEMO && process.env.PATANG_AUTOPLAY === '1',
  ...configuredKey(),
  canRemember: canRemember(),
}));

// Reveal only the last file saved from this window, never a renderer-provided path.
const savedReplays = new WeakMap();
ipcMain.handle('patang:revealReplay', (e) => {
  const file = savedReplays.get(e.sender);
  if (e.senderFrame?.url !== page || !file || !fs.existsSync(file)) return false;
  shell.showItemInFolder(file);
  return true;
});
ipcMain.handle('patang:saveReplay', async (e, bytes, demo) => {
  if (e.senderFrame?.url !== page) return 'error';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 160 * 1024 * 1024) return 'error';
  const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: path.join(app.getPath('videos'), `Manjha-${demo ? 'demo' : 'live'}-${stamp}.webm`),
    filters: [{ name: 'Game replay', extensions: ['webm'] }],
  });
  if (choice.canceled) return 'cancelled';
  if (path.extname(choice.filePath).toLowerCase() !== '.webm') return 'error';
  try {
    await fs.promises.writeFile(choice.filePath, bytes, { mode: 0o600 });
    savedReplays.set(e.sender, choice.filePath);
    return { saved: true, path: choice.filePath };
  } catch {
    return 'error';
  }
});

ipcMain.handle('patang:saveKey', (_e, key) => {
  const clean = String(key || '').trim();
  if (!clean) return { saved: false, reason: 'empty' };
  if (!canRemember()) return { saved: false, reason: 'no-keychain' };
  fs.mkdirSync(path.dirname(keyFile()), { recursive: true });
  fs.writeFileSync(keyFile(), safeStorage.encryptString(clean), { mode: 0o600 });
  return { saved: true };
});

ipcMain.handle('patang:forget', () => {
  try {
    fs.rmSync(keyFile(), { force: true });
  } catch {
    return { forgotten: false };
  }
  return { forgotten: true };
});

ipcMain.handle('patang:openExternal', (_e, which) => {
  const links = {
    key: 'https://physiology.presagetech.com/auth/login',
    privacy: 'https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy',
  };
  if (links[which]) shell.openExternal(links[which]);
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#1b1033',
    title: 'Manjha',
    webPreferences: {
      preload: path.join(__dirname, '..', 'dist', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Never navigate away from the bundled page.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

app.whenReady().then(() => {
  // Camera only, and only for our own bundled page.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    callback(
      permission === 'media' &&
        url === page &&
        details.mediaTypes?.length === 1 &&
        details.mediaTypes[0] === 'video',
    );
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', (event) => {
  if (sensors.size) {
    event.preventDefault();
    for (const w of BrowserWindow.getAllWindows()) w.close();
    for (const worker of sensors) shutdown(worker);
  }
});
app.on('window-all-closed', () => {
  if (!sensors.size) app.quit();
  else for (const worker of sensors) shutdown(worker);
});
