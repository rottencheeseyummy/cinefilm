const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { startLocalBridgeServer } = require('./lk21-engine.cjs');

let mainWindow = null;
let bridgeInstance = null;

function createWindow(bridgeUrl) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#070908',
    icon: path.join(__dirname, '..', 'build-assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
      allowRunningInsecureContent: true,
    },
  });

  // Block ad-popup windows triggered by third-party video embeds
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:\/\/)(lk21|tv\d*\.lk21|nontondrama|github\.com)/i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
  });

  const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
    mainWindow.loadFile(indexPath, { query: { bridge: bridgeUrl } });
  }
}

app.whenReady().then(async () => {
  bridgeInstance = await startLocalBridgeServer();

  ipcMain.handle('bridge:getUrl', () => bridgeInstance?.baseUrl || '');
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => Boolean(mainWindow?.isMaximized()));
  ipcMain.handle('shell:openExternal', (_, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return null;
  });

  createWindow(bridgeInstance.baseUrl);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(bridgeInstance.baseUrl);
    }
  });
});

app.on('window-all-closed', () => {
  if (bridgeInstance?.server) {
    try {
      bridgeInstance.server.close();
    } catch {}
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
