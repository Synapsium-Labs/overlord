const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('overlordDesktop', {
    start: (x, y) => ipcRenderer.send('activity', 'start', x, y),
    move: (x, y) => ipcRenderer.send('activity', 'move', x, y),
    end: () => ipcRenderer.send('activity', 'end'),
    mouse: ignore => ipcRenderer.send('activity', 'mouse', ignore),
    focus: () => ipcRenderer.send('activity', 'focus'),
  });
}
