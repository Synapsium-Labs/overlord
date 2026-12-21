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
  const byId = id => document.getElementById(id);
  const start = byId('start');
  const wizard = byId('wizard');
  const connect = byId('connect');
  const transport = byId('transport');
  const status = byId('status');
  const action = (name, data) => ipcRenderer.invoke('setup-action', name, data);
  let generation = 0;

  ipcRenderer.once('setup-available', (_, local) => {
    byId('here').disabled = !local;
    transport.value = local ? 'local' : 'ssh';
    start.hidden = false;
  });
  function showFields() {
    byId('remote').disabled = byId('remote').hidden = transport.value !== 'ssh';
    byId('split').hidden = transport.value !== 'split';
    byId('check').hidden = transport.value === 'split';
    byId('review').hidden = true;
    byId('fields').hidden = false;
    status.textContent = '';
  }
  start.onclick = () => {
    connect.hidden = true;
    wizard.hidden = false;
    showFields();
    transport.focus();
  };
  transport.onchange = showFields;
  byId('address').oninput = () => { byId('remote').querySelector('input[type=checkbox]').checked = false; };
  byId('identity').onclick = async () => {
    const result = await action('identity');
    byId('identity').textContent = result?.selected ? 'Local identity selected · Change' : 'Choose a local key instead';
  };
  byId('back').onclick = async () => {
    generation++;
    await action('cancel');
    wizard.hidden = true;
    connect.hidden = false;
    byId('identity').textContent = 'Choose a local key instead';
    input.focus();
  };
  byId('edit').onclick = showFields;
  async function perform(name) {
    const request = ++generation;
    const applying = name === 'apply';
    status.textContent = applying ? 'Working on the approved host. This can take several minutes.' : 'Checking release, destination and access…';
    byId('fields').disabled = byId('review').disabled = true;
    try {
      const result = await action(name, applying ? undefined : {
        transport: transport.value, host: byId('host').value.trim(), user: byId('user').value.trim(),
        port: Number(byId('port').value), address: byId('address').value.trim(),
      });
      if (request !== generation) return;
      if (result?.summary) {
        byId('fields').hidden = true;
        byId('review').hidden = false;
        byId('summary').textContent = result.summary;
        byId('apply').textContent = result.current ? 'Verify existing installation' : 'Install Server and Fleet';
        status.textContent = '';
        byId('summary').focus();
      } else if (result?.address) {
        input.value = result.address;
        wizard.hidden = true;
        connect.hidden = false;
        error.textContent = '';
        input.focus();
      } else {
        showFields();
        status.textContent = result?.error || 'Check the host and try again.';
      }
    } catch {
      showFields();
      status.textContent = 'Setup was interrupted. Check the host before trying again.';
    } finally {
      byId('fields').disabled = byId('review').disabled = false;
      if (applying) byId('identity').textContent = 'Choose a local key instead';
    }
  }
  byId('apply').onclick = () => perform('apply');
  wizard.onsubmit = event => {
    event.preventDefault();
    if (!byId('fields').hidden && transport.value !== 'split') perform('preview');
  };
});
