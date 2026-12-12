const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const path = require('node:path');
const { startLocalBridgeServer } = require('./lk21-engine.cjs');

let mainWindow = null;
let bridgeInstance = null;

function installEmbedNetworkHooks() {
  const ses = session.defaultSession;

  // Strip X-Frame-Options and CSP frame-ancestors so embedded video players never render blank
  ses.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) };
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (lower === 'x-frame-options') {
        delete headers[key];
      } else if (lower === 'content-security-policy' || lower === 'content-security-policy-report-only') {
        headers[key] = headers[key].map((val) =>
          val
            .replace(/frame-ancestors[^;]*;?/gi, '')
            .replace(/sandbox[^;]*;?/gi, '')
        );
      }
    }
    callback({ responseHeaders: headers });
  });

  // Inject valid Referer headers for video embed hosts so streams never 403/blank
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = { ...(details.requestHeaders || {}) };
    const url = details.url || '';
    if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) {
      if (/streamasia|hexload|voe\.|luplay|klikxxi/i.test(url)) {
        headers['Referer'] = 'https://klikxxi.app/';
      } else if (/playcdn|videonode|lk21/i.test(url)) {
        headers['Referer'] = 'https://tv13.lk21official.cc/';
      } else if (/vidsrc|nontongo|embed\.su|2embed/i.test(url)) {
        try {
          headers['Referer'] = `${new URL(url).origin}/`;
        } catch {}
      }
    }
    callback({ requestHeaders: headers });
  });
}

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
    if (/^(https?:\/\/)(klikxxi|lk21|tv\d*\.lk21|nontondrama|github\.com|imdb\.com)/i.test(url)) {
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
    mainWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}?bridge=${encodeURIComponent(bridgeUrl)}`);
  } else {
    // Load over real HTTP origin (127.0.0.1) instead of file:// so video embed iframes work properly!
    mainWindow.loadURL(`${bridgeUrl}/?bridge=${encodeURIComponent(bridgeUrl)}`);
  }
}

app.whenReady().then(async () => {
  installEmbedNetworkHooks();

  const distDir = path.join(__dirname, '..', 'dist');
  bridgeInstance = await startLocalBridgeServer(distDir);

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
  ipcMain.handle('window:clickAt', (_, x, y) => {
    if (!mainWindow || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const ix = Math.round(x);
    const iy = Math.round(y);
    mainWindow.webContents.sendInputEvent({ type: 'mouseDown', x: ix, y: iy, button: 'left', clickCount: 1 });
    mainWindow.webContents.sendInputEvent({ type: 'mouseUp', x: ix, y: iy, button: 'left', clickCount: 1 });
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
