const { app, BrowserWindow, ipcMain, dialog, shell, globalShortcut } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProcess = null;
const API_PORT = process.env.PORT || '4173';
const IS_DEV = process.env.ELECTRON_DEV === '1';

function startEmbeddedBackend() {
  if (IS_DEV) return; // In dev mode, Vite + Express run via npm run dev
  const serverScript = path.join(__dirname, '..', 'server', 'index.mjs');
  serverProcess = spawn(process.execPath, [serverScript], {
    env: { ...process.env, PORT: API_PORT },
    stdio: 'inherit',
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    title: 'Verdant · Claude Desktop Max',
    backgroundColor: '#0a110e',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const targetUrl = IS_DEV
    ? 'http://127.0.0.1:5173'
    : `http://127.0.0.1:${API_PORT}`;

  mainWindow.loadURL(targetUrl);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('verdant:pickDirectory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('verdant:revealPath', async (_event, targetPath) => {
  if (targetPath) shell.showItemInFolder(targetPath);
  return { ok: true };
});

ipcMain.handle('verdant:getAppInfo', () => ({
  platform: process.platform,
  electron: process.versions.electron,
  node: process.versions.node,
  version: app.getVersion(),
}));

app.whenReady().then(() => {
  startEmbeddedBackend();
  setTimeout(createWindow, IS_DEV ? 200 : 1200);

  globalShortcut.register('CommandOrControl+Shift+V', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
