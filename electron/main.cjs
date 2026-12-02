/**
 * Windows Desktop Entry Point (Electron)
 * Automatically boots the embedded Express + SQLite server inside Electron
 * and stores taminnet.db safely inside Windows %APPDATA%\TaminNet\data.
 */
const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');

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

    mainWindow = new BrowserWindow({
      width: 1400,
      height: 880,
      minWidth: 1080,
      minHeight: 680,
      title: 'تأمین نت — سامانه مدیریت فناوری اطلاعات شعبه',
      icon: path.join(__dirname, 'icon.png'),
      autoHideMenuBar: true,
      backgroundColor: '#f4f6f9',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    await mainWindow.loadURL(`http://127.0.0.1:${port}`);
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  } catch (err) {
    dialog.showErrorBox(
      'خطا در اجرای تأمین نت',
      err && err.message ? String(err.message) : 'اجرای سرور محلی با خطا مواجه شد.'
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
