const size = { width: 360, height: 420 };

function positionFor(area, last) {
  const right = area.x + area.width - size.width;
  const bottom = area.y + area.height - size.height;
  return {
    x: Math.max(area.x, Math.min(right, Math.round(last?.x ?? right - 16))),
    y: Math.max(area.y, Math.min(bottom, Math.round(last?.y ?? bottom - 16))),
  };
}

// Bound renderer-provided regions to the fixed overlay. Empty setShape()
// restores the whole rectangle, so the caller keeps the last good shape instead.
function inputShape(rects) {
  if (!Array.isArray(rects) || rects.length > 2) return [];
  const result = [];
  for (const rect of rects) {
    if (!rect) continue;
    const { x, y, width, height } = rect;
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue;
    const left = Math.max(0, Math.floor(x));
    const top = Math.max(0, Math.floor(y));
    const right = Math.min(size.width, Math.ceil(x + width));
    const bottom = Math.min(size.height, Math.ceil(y + height));
    if (right > left && bottom > top) {
      result.push({ x: left, y: top, width: right - left, height: bottom - top });
    }
  }
  return result;
}

function serverAddress(value) {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error('Use HTTPS or a local Overlord address, without credentials.');
  }
  return url;
}

// Keep the connected renderer (and its authorized companion) alive across
// ordinary closes. Setup and startup errors retain their normal exit path.
function consoleLifecycle(app, owner, onHide = () => {}) {
  let exiting = false;
  function show() {
    if (exiting || owner.isDestroyed()) return;
    if (owner.isMinimized()) owner.restore();
    owner.show();
    owner.focus();
  }
  function beginExit() { exiting = true; }
  function quit() {
    beginExit();
    app.quit();
  }
  app.on('before-quit', beginExit);
  app.on('activate', show);
  app.on('second-instance', show);
  owner.on('session-end', beginExit);
  owner.on('close', event => {
    if (exiting) return;
    event.preventDefault();
    owner.hide();
    onHide();
  });
  owner.once('closed', () => {
    app.off('before-quit', beginExit);
    app.off('activate', show);
    app.off('second-instance', show);
  });
  return { show, quit };
}

module.exports = { consoleLifecycle, size, positionFor, inputShape, serverAddress };
