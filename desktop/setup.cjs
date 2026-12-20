const { ipcRenderer } = require('electron');
window.addEventListener('DOMContentLoaded', () => {
  const input = document.querySelector('input');
  const error = document.querySelector('[role=alert]');
  ipcRenderer.once('initial-address', (_, address) => { input.value = address; input.select(); });
  document.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      if (!await ipcRenderer.invoke('choose-server', input.value.trim())) {
        error.textContent = 'Use an HTTPS address or a local server without a username or password.';
        input.focus();
      }
    } catch { error.textContent = 'Could not save the server address.'; }
  });
});
