const { app, BrowserWindow, ipcMain, screen, dialog } = require('electron');
const path = require('node:path');

const { size, positionFor, inputShape } = require('./platform.cjs');

// Electron cannot position windows on native Wayland. Use XWayland when
// running under a Wayland compositor, and ordinary X11 on an X desktop.
if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform', 'x11');

function start() {
  const target = new URL(process.env.OVERLORD_URL || 'http://127.0.0.1:7788/');
  if (target.username || target.password || !(target.protocol === 'https:' ||
      (target.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)))) {
    throw new Error('Use HTTPS or a local Overlord address, without credentials.');
  }
  const trusted = url => URL.canParse(url) && new URL(url).origin === target.origin;
  const owner = new BrowserWindow({
    icon: path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '../pwa/public/icons'), 'icon-512.png'),
    width: 1320, height: 900, minWidth: 920, minHeight: 560, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  const web = owner.webContents;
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
    if (action === 'focus') { if (owner.isMinimized()) owner.restore(); owner.focus(); return; }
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
      pet.setPosition(last.x, last.y);
    }
  });
  return owner.loadURL(target.href);
}

app.whenReady().then(start).catch(error => {
  dialog.showErrorBox('Cannot open Overlord', error.message);
  app.quit();
});
app.on('window-all-closed', () => app.quit());
