/**
 * Windows Desktop Entry Point (Electron)
 * Supports:
 * - True Portable Mode (data folder next to Portable EXE when PORTABLE_EXECUTABLE_DIR is present)
 * - Shared SMB Folder Mode (via taminnet-storage.json next to executable or in %APPDATA%)
 * - Compile-time locked Edition Separation (BRANCH vs HQ baked via __TAMINNET_BUILD_EDITION__)
 * - Production hardening: DevTools disabled, menu removed, debugger flags blocked
 */
const { app, BrowserWindow, Menu, dialog, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

// Block remote debugging / inspector flags in packaged production builds
if (app.isPackaged) {
  const blockedFlagPrefixes = [
    '--inspect',
    '--inspect-brk',
    '--inspect-port',
    '--remote-debugging-port',
    '--remote-debugging-pipe',
  ];
  const hasDebugFlag = process.argv.some((arg) => {
    const lower = String(arg || '').toLowerCase();
    return blockedFlagPrefixes.some((p) => lower === p || lower.startsWith(p + '='));
  });
  if (hasDebugFlag) {
    app.exit(0);
  }
}

if (process.platform === 'win32') {
  app.setAppUserModelId('ir.tamin.taminnet.desktop');
}

function resolveAppRoot() {
  try {
    return app.getAppPath();
  } catch {
    return path.resolve(__dirname, '..');
  }
}

function resolveAppIconPath() {
  const appRoot = resolveAppRoot();
  const unpackedRoot = appRoot.replace('app.asar', 'app.asar.unpacked');
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.resourcesPath || '', 'icon.ico'),
          path.join(unpackedRoot, 'electron', 'icon.ico'),
          path.join(appRoot, 'electron', 'icon.ico'),
          path.join(process.resourcesPath || '', 'icon.png'),
          path.join(unpackedRoot, 'electron', 'icon.png'),
          path.join(appRoot, 'electron', 'icon.png'),
        ]
      : [
          path.join(process.resourcesPath || '', 'icon.png'),
          path.join(unpackedRoot, 'electron', 'icon.png'),
          path.join(appRoot, 'electron', 'icon.png'),
        ];

  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return path.join(appRoot, 'electron', 'icon.ico');
}

function resolveBuildEdition() {
  // Primary: compile-time locked edition baked into the minified bundle by build-server.mjs
  const baked =
    typeof __TAMINNET_BUILD_EDITION__ === 'string'
      ? __TAMINNET_BUILD_EDITION__.trim().toUpperCase()
      : '';
  if (baked === 'BRANCH' || baked === 'HQ') {
    return { edition: baked, locked: true };
  }

  // Fallback for unpackaged dev runs only
  if (!app.isPackaged) {
    const envEd = String(process.env.TAMINNET_EDITION || '').trim().toUpperCase();
    if (envEd === 'BRANCH' || envEd === 'HQ') {
      return { edition: envEd, locked: true };
    }
  }
  return { edition: 'DEV', locked: false };
}

function resolveStoragePaths() {
  // electron-builder sets PORTABLE_EXECUTABLE_DIR when launched from Portable EXE
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR
    ? path.resolve(process.env.PORTABLE_EXECUTABLE_DIR)
    : '';
  const exeDir = path.dirname(process.execPath);
  const localPortableMarker =
    Boolean(portableDir) ||
    fs.existsSync(path.join(exeDir, 'taminnet-storage.json')) ||
    fs.existsSync(path.join(exeDir, 'portable.flag'));

  const isPortable = localPortableMarker;
  const configDir = portableDir || (isPortable ? exeDir : app.getPath('userData'));
  const defaultDataDir = path.join(configDir, 'data');

  return { isPortable, configDir, defaultDataDir };
}

function parseCliFlagValue(prefix) {
  const exact = process.argv.find((a) => a === prefix || a.startsWith(prefix + '='));
  if (!exact) return null;
  if (exact.includes('=')) {
    return exact.slice(exact.indexOf('=') + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  const idx = process.argv.indexOf(exact);
  const next = idx >= 0 ? process.argv[idx + 1] : '';
  if (next && !next.startsWith('--')) {
    return next.trim().replace(/^"(.*)"$/, '$1');
  }
  return '';
}

function appendWorkerLog(logFile, level, message) {
  const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
  try {
    if (logFile) {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      fs.appendFileSync(logFile, line, 'utf8');
    }
  } catch {
    // ignore log write errors
  }
  if (level === 'ERROR') {
    console.error(line.trim());
  } else {
    console.log(line.trim());
  }
}

const syncWorkerFlag = parseCliFlagValue('--sync-worker');
const isHeadlessSyncWorker = syncWorkerFlag !== null;

let mainWindow = null;

async function runHeadlessWorkerFromElectron() {
  const { isPortable, configDir, defaultDataDir } = resolveStoragePaths();
  const { edition, locked } = resolveBuildEdition();
  const appRoot = resolveAppRoot();

  const forcedDataDir = parseCliFlagValue('--data-dir') || '';
  const effectiveDataDir = forcedDataDir || defaultDataDir;
  const requestedLogFile = parseCliFlagValue('--log-file') || '';

  let requestedMode = String(syncWorkerFlag || '').trim().toLowerCase();
  if (!requestedMode) {
    requestedMode = edition === 'HQ' ? 'hq' : 'branch';
  }

  const logFile =
    requestedLogFile ||
    path.join(effectiveDataDir || configDir, `sync-${requestedMode || 'worker'}.log`);

  if (requestedMode !== 'branch' && requestedMode !== 'hq') {
    appendWorkerLog(logFile, 'ERROR', 'Invalid --sync-worker value. Use --sync-worker=branch or --sync-worker=hq');
    app.exit(1);
    return;
  }

  // Strictly enforce build-locked edition so a Branch EXE can never pull HQ data
  if (locked && edition === 'BRANCH' && requestedMode !== 'branch') {
    appendWorkerLog(logFile, 'ERROR', 'Edition mismatch: BRANCH executable cannot run HQ sync worker.');
    app.exit(1);
    return;
  }
  if (locked && edition === 'HQ' && requestedMode !== 'hq') {
    appendWorkerLog(logFile, 'ERROR', 'Edition mismatch: HQ executable cannot run Branch sync worker.');
    app.exit(1);
    return;
  }

  if (forcedDataDir && (forcedDataDir.includes('..') || /[\0\r\n<>|"?*]/.test(forcedDataDir))) {
    appendWorkerLog(logFile, 'ERROR', 'Invalid --data-dir path specified.');
    app.exit(1);
    return;
  }

  process.env.NODE_ENV = 'production';
  process.env.TAMINNET_EMBEDDED = '1';
  process.env.TAMINNET_IS_PORTABLE = isPortable ? '1' : '0';
  process.env.TAMINNET_CONFIG_DIR = configDir;
  process.env.TAMINNET_DEFAULT_DATA_DIR = defaultDataDir;
  process.env.TAMINNET_DATA_DIR = effectiveDataDir;
  if (forcedDataDir) {
    process.env.TAMINNET_FORCE_DATA_DIR = forcedDataDir;
  }
  process.env.TAMINNET_EDITION = locked ? edition : requestedMode === 'hq' ? 'HQ' : 'BRANCH';
  process.env.TAMINNET_EDITION_LOCKED = locked ? '1' : '0';
  process.env.TAMINNET_DIST_DIR = path.join(appRoot, 'dist');

  appendWorkerLog(
    logFile,
    'INFO',
    `Starting silent FTP sync worker (mode=${requestedMode}, edition=${process.env.TAMINNET_EDITION}, dataDir=${effectiveDataDir})`
  );

  try {
    const serverModule = require(path.join(appRoot, 'dist-server', 'server.cjs'));
    await serverModule.runSyncWorker(requestedMode);
    appendWorkerLog(logFile, 'INFO', `Silent FTP sync worker completed successfully (mode=${requestedMode}).`);
    app.exit(0);
  } catch (err) {
    appendWorkerLog(
      logFile,
      'ERROR',
      err && err.message ? String(err.message) : 'Headless FTP sync worker failed.'
    );
    app.exit(1);
  }
}

if (isHeadlessSyncWorker) {
  app.whenReady().then(runHeadlessWorkerFromElectron);
} else {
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
    if (app.isPackaged) {
      Menu.setApplicationMenu(null);
    }

    const { isPortable, configDir, defaultDataDir } = resolveStoragePaths();
    const { edition, locked } = resolveBuildEdition();
    const appRoot = resolveAppRoot();

    process.env.NODE_ENV = 'production';
    process.env.TAMINNET_EMBEDDED = '1';
    process.env.TAMINNET_IS_PORTABLE = isPortable ? '1' : '0';
    process.env.TAMINNET_CONFIG_DIR = configDir;
    process.env.TAMINNET_DEFAULT_DATA_DIR = defaultDataDir;
    process.env.TAMINNET_DATA_DIR = defaultDataDir;
    process.env.TAMINNET_EDITION = edition;
    process.env.TAMINNET_EDITION_LOCKED = locked ? '1' : '0';
    process.env.TAMINNET_DIST_DIR = path.join(appRoot, 'dist');

    try {
      const serverModule = require(path.join(appRoot, 'dist-server', 'server.cjs'));
      const { port } = await serverModule.startServer(0);

      const iconPath = resolveAppIconPath();
      const iconImg = nativeImage.createFromPath(iconPath);
      const windowIcon =
        process.platform === 'win32' && iconPath.endsWith('.ico')
          ? iconPath
          : !iconImg.isEmpty()
          ? iconImg
          : iconPath;

      const editionTitle =
        edition === 'HQ'
          ? 'تأمین نت — نسخه اداره کل استان'
          : edition === 'BRANCH'
          ? 'تأمین نت — نسخه فناوری اطلاعات شعبه'
          : 'تأمین نت — سامانه مدیریت فناوری اطلاعات شعبه';

      mainWindow = new BrowserWindow({
        width: 1400,
        height: 880,
        minWidth: 1080,
        minHeight: 680,
        show: false,
        title: editionTitle,
        icon: windowIcon,
        autoHideMenuBar: true,
        backgroundColor: '#f4f6f9',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          devTools: !app.isPackaged,
        },
      });

      mainWindow.setMenuBarVisibility(false);
      mainWindow.setIcon(windowIcon);

      if (app.isPackaged) {
        mainWindow.webContents.on('before-input-event', (event, input) => {
          const key = String(input.key || '').toLowerCase();
          const ctrlOrMeta = Boolean(input.control || input.meta);
          if (
            key === 'f12' ||
            (ctrlOrMeta && input.shift && (key === 'i' || key === 'j' || key === 'c')) ||
            (ctrlOrMeta && key === 'u')
          ) {
            event.preventDefault();
          }
        });

        mainWindow.webContents.on('devtools-opened', () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.closeDevTools();
          }
        });
      }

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
}
