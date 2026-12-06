/**
 * Windows Desktop Entry Point (Electron)
 * Boots the embedded Express server inside Electron
 * and stores data safely inside Windows %APPDATA%\TaminNet\data.
 */
const { app, BrowserWindow, dialog, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

if (process.platform === 'win32') {
  app.setAppUserModelId('ir.tamin.taminnet.desktop');
}

function resolveAppIconPath() {
  const unpackedDir = __dirname.replace('app.asar', 'app.asar.unpacked');
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.resourcesPath || '', 'icon.ico'),
          path.join(unpackedDir, 'icon.ico'),
          path.join(__dirname, 'icon.ico'),
          path.join(process.resourcesPath || '', 'icon.png'),
          path.join(unpackedDir, 'icon.png'),
          path.join(__dirname, 'icon.png'),
        ]
      : [
          path.join(process.resourcesPath || '', 'icon.png'),
          path.join(unpackedDir, 'icon.png'),
          path.join(__dirname, 'icon.png'),
        ];

  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return path.join(__dirname, 'icon.ico');
}

let mainWindow = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

async function bootDesktopApp() {
  process.env.NODE_ENV = 'production';
  process.env.TAMINNET_EMBEDDED = '1';
  process.env.TAMINNET_DATA_DIR = path.join(app.getPath('userData'), 'data');
  process.env.TAMINNET_DIST_DIR = path.join(__dirname, '..', 'dist');

  try {
    const serverModule = require(path.join(__dirname, '..', 'dist-server', 'server.cjs'));
    const { port } = await serverModule.startServer(0);

    const iconPath = resolveAppIconPath();
    const iconImg = nativeImage.createFromPath(iconPath);
    const windowIcon = process.platform === 'win32' && iconPath.endsWith('.ico')
      ? iconPath
      : !iconImg.isEmpty()
      ? iconImg
      : iconPath;

    mainWindow = new BrowserWindow({
      width: 1400,
      height: 880,
      minWidth: 1080,
      minHeight: 680,
      show: false,
      title: 'تأمین نت — سامانه مدیریت فناوری اطلاعات شعبه',
      icon: windowIcon,
      autoHideMenuBar: true,
      backgroundColor: '#f4f6f9',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    mainWindow.setIcon(windowIcon);

    mainWindow.once('ready-to-show', () => {
      if (!mainWindow) return;
      mainWindow.setIcon(windowIcon);
      mainWindow.show();
    });

    await mainWindow.loadURL(`http://127.0.0.1:${port}`);
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  } catch (err) {
    dialog.showErrorBox(
      'خطا در اجرای تأمین نت',
      err && err.message ? String(err.message) : 'اجرای برنامه با خطا مواجه شد.'
    );
    app.quit();
  }
}

app.whenReady().then(bootDesktopApp);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
