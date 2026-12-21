const { app, BrowserWindow, ipcMain, screen, dialog, Menu, Tray, nativeImage, Notification } = require('electron');
const path = require('node:path');

const fs = require('node:fs');
const { size, positionFor, inputShape, serverAddress, consoleLifecycle } = require('./platform.cjs');

// Electron cannot position windows on native Wayland. Use XWayland when
// running under a Wayland compositor, and ordinary X11 on an X desktop.
if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform', 'x11');

if (process.platform === 'win32') app.setAppUserModelId('com.synapsiumlabs.overlord');

// Use a local-only setup window. The remote console has no access to the setup bridge.
function chooseServer(file, current) {
  return new Promise((resolve, reject) => {
    const setup = new BrowserWindow({
      width: 520, height: 430, autoHideMenuBar: true, resizable: false,
      icon: app.isPackaged ? path.join(process.resourcesPath, 'caret-512.png') : undefined,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'setup.cjs') },
    });
    const restoreSetup = () => {
      if (setup.isMinimized()) setup.restore();
      setup.show();
      setup.focus();
    };
    app.on('second-instance', restoreSetup);
    setup.once('closed', () => app.off('second-instance', restoreSetup));
    const web = setup.webContents;
    web.setWindowOpenHandler(() => ({ action: 'deny' }));
    web.on('will-navigate', event => event.preventDefault());
    web.once('did-finish-load', () => web.send('initial-address', current));
    ipcMain.handle('choose-server', (event, value) => {
      if (event.sender !== web || event.senderFrame !== web.mainFrame || typeof value !== 'string') return false;
      let origin;
      try { origin = serverAddress(value).origin; } catch { return false; }
      fs.writeFileSync(file, origin, { mode: 0o600 });
      resolve({ target: new URL(origin), setup });
      return true;
    });
    setup.once('closed', () => ipcMain.removeHandler('choose-server'));
    setup.loadFile(path.join(__dirname, 'setup.html')).catch(reject);
  });
}

function installControls(owner, icon) {
  let tray;
  let explained = false;
  const mac = process.platform === 'darwin';
  const { show, quit } = consoleLifecycle(app, owner, () => {
    if (explained) return;
    explained = true;
    const title = 'Overlord is running in the background';
    const body = 'Open Overlord again to return. Choose Quit Overlord or press ' +
      (mac ? 'Command+Q' : 'Ctrl+Q') + ' in the console to exit.';
    if (Notification.isSupported()) new Notification({ title, body, silent: true }).show();
    else void dialog.showMessageBox({ message: title, detail: body });
  });
  const reopen = { label: 'Show Overlord', click: show };
  const exit = { label: 'Quit Overlord', accelerator: 'CommandOrControl+Q', click: quit };
  const controls = [reopen, { type: 'separator' }, exit];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: mac ? 'Overlord' : 'File', submenu: [
      ...(mac ? [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }] : []),
      { role: 'close' }, ...controls,
    ] },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]));
  // Desktop environments without a notification area still have repeat launch
  // and the native console menu. Never require a tray to reach the console.
  try {
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: mac ? 18 : 24 }));
    tray.setToolTip('Overlord');
    tray.setContextMenu(Menu.buildFromTemplate(controls));
    if (!mac) tray.on('click', show);
  } catch (error) {
    console.warn('Overlord tray unavailable:', error.message);
  }
  owner.once('closed', () => tray?.destroy());
  return show;
}

// @promise ODBG-1
async function start() {
  const file = path.join(app.getPath('userData'), 'server.txt');
  const saved = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
  const configured = process.env.OVERLORD_URL || saved;
  const { target, setup } = configured && !process.argv.includes('--choose-server')
    ? { target: serverAddress(configured) }
    : await chooseServer(file, configured ? serverAddress(configured).origin : '');
  const trusted = url => URL.canParse(url) && new URL(url).origin === target.origin;
  const icon = app.isPackaged ? path.join(process.resourcesPath, 'caret-512.png') : path.join(__dirname, 'icons/caret-512.png');
  const owner = new BrowserWindow({
    icon,
    width: 1320, height: 900, minWidth: 920, minHeight: 560, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  setup?.close();
  let showConsole;
  owner.setTitle('Overlord — ' + target.host);
  owner.on('page-title-updated', event => event.preventDefault());
  const web = owner.webContents;
  web.on('before-input-event', (event, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat || !key.shift || !(key.control || key.meta) || key.code !== 'KeyO') return;
    event.preventDefault();
    if (dialog.showMessageBoxSync(owner, {
      message: 'Change Overlord server?', detail: target.origin, buttons: ['Cancel', 'Restart and choose'], cancelId: 0,
    }) === 1) {
      app.relaunch({ args: [...process.argv.slice(1).filter(arg => arg !== '--choose-server'), '--choose-server'] });
      app.quit();
    }
  });
  const deny = { action: 'deny' };
  const restrict = (event, url) => { if (!trusted(url)) event.preventDefault(); };
  web.on('will-navigate', restrict);
  web.on('will-redirect', restrict);
  web.session.setPermissionRequestHandler((_web, _permission, done) => done(false));
  web.session.setPermissionCheckHandler(() => false);

  let pet;
  let drag;
  let last;
  web.setWindowOpenHandler(({ url, frameName }) => {
    if (pet || !trusted(web.getURL()) || url !== 'about:blank' || frameName !== 'overlord-activity') return deny;
    const work = screen.getDisplayMatching(owner.getBounds()).workArea;
    const area = last ? screen.getDisplayMatching({ ...last, ...size }).workArea : work;
    const position = positionFor(area, last);
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...size, ...position, frame: false, transparent: true, backgroundColor: '#00000000',
        hasShadow: false, alwaysOnTop: true, skipTaskbar: true, resizable: false, maximizable: false,
        fullscreenable: false, autoHideMenuBar: true,
      },
    };
  });
  web.on('did-create-window', child => {
    pet = child;
    if (process.platform === 'darwin') {
      child.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      child.setMenu(null);
    }
    child.webContents.setWindowOpenHandler(() => deny);
    child.webContents.on('will-navigate', event => event.preventDefault());
    child.once('closed', () => { pet = undefined; drag = undefined; });
  });
  owner.on('closed', () => { if (pet && !pet.isDestroyed()) pet.destroy(); });

  // Only the owning console can move its own overlay. The renderer has no general IPC access.
  ipcMain.on('activity', (event, action, x, y) => {
    if (!pet || pet.isDestroyed() || owner.isDestroyed() || event.sender !== web ||
        event.senderFrame !== web.mainFrame || !trusted(web.getURL())) return;
    if (action === 'focus') { showConsole?.(); return; }
    if (action === 'end') { drag = undefined; return; }
    if (process.platform === 'linux' && action === 'shape') {
      const rects = inputShape(x);
      if (rects.length) pet.setShape(rects);
      return;
    }
    if (action === 'mouse' && process.platform !== 'linux' && typeof x === 'boolean' && !drag) {
      pet.setIgnoreMouseEvents(x, { forward: true });
      return;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (action === 'start') {
      const [left, top] = pet.getPosition();
      drag = { x: x - left, y: y - top };
    } else if (action === 'move' && drag) {
      const area = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea;
      last = positionFor(area, { x: x - drag.x, y: y - drag.y });
      // setPosition reads the last rounded Windows bounds back on every move.
      // Reapply the canonical DIP size so fractional display scaling cannot accumulate.
      pet.setBounds({ ...last, ...size });
    }
  });
  try {
    await owner.loadURL(target.href);
    if (!owner.isDestroyed()) showConsole = installControls(owner, icon);
  } catch {
    if (owner.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(owner, {
      message: 'Could not reach ' + target.origin, detail: 'Check your connection or choose another server.',
      buttons: ['Choose server', 'Quit'], cancelId: 1,
    });
    if (response === 0) app.relaunch({ args: [...process.argv.slice(1).filter(arg => arg !== '--choose-server'), '--choose-server'] });
    app.quit();
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('will-quit', () => app.releaseSingleInstanceLock());
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('Cannot open Overlord', error.message);
    app.quit();
  });
}
