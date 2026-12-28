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

  let guidance;
  ipcRenderer.once('setup-available', (_, local, options) => {
    guidance = options;
    byId('here').disabled = !local;
    transport.value = local ? 'local' : 'ssh';
    start.hidden = false;
  });
  const method = byId('method');
  const access = byId('access');
  const verify = byId('verify');
  const consent = byId('approve-access');
  const value = id => byId(id).value.trim();
  const isPublic = () => ['duckdns', 'byo'].includes(method.value);
  const help = byId('help-access');
  const who = byId('who');
  const route = byId('route');
  const server = () => transport.value === 'ssh' ? 'remote' : 'local';
  let audience;
  const resumeKey = 'overlord.access';
  function forgetSelection() {
    try { localStorage.removeItem(resumeKey); } catch { /* Storage is optional. */ }
  }
  function showChoices(answer, preferred) {
    const remote = server() === 'remote';
    audience = answer;
    const advice = answer && guidance.options[server()][answer];
    for (const option of method.options) {
      option.disabled = option.hidden = advice ? !advice.choices.includes(option.value) : remote && option.value === 'local';
    }
    const saved = Array.from(method.options).find(option => option.value === preferred && !option.disabled);
    method.value = saved?.value || advice?.choices[0] || (remote ? 'private' : 'local');
    who.disabled = who.hidden = true;
    route.hidden = route.disabled = false;
    byId('reason').textContent = advice?.reason || '';
    byId('reason').hidden = !advice;
    help.textContent = advice ? 'Change who needs access' : 'Help me choose';
    help.hidden = false;
    methodFields();
    method.focus();
  }
  help.onclick = () => {
    forgetSelection();
    resetAccess();
    route.disabled = route.hidden = help.hidden = true;
    who.disabled = who.hidden = false;
    who.querySelector('button').focus();
  };
  for (const button of who.querySelectorAll('button')) {
    button.onclick = () => showChoices(button.dataset.audience);
  }
  byId('later').onclick = async () => {
    try {
      localStorage.setItem(resumeKey, JSON.stringify({ server: server(), audience, choice: method.value }));
    } catch {
      status.textContent = 'Cannot remember the selection. You can still return to the destination.';
      return;
    }
    await byId('leave-access').onclick();
    status.textContent = 'Selection saved. Reopen access for this Server location to review it and check again.';
  };
  function renderSteps() {
    const panel = byId('manual');
    const guide = guidance.instructions[method.value];
    panel.replaceChildren();
    panel.hidden = !guide;
    if (!guide) return;
    const list = document.createElement('ol');
    for (const step of guide.steps) {
      const line = document.createElement('li');
      line.textContent = step;
      list.append(line);
    }
    panel.append(list);
    const names = method.value === 'tailscale' ? ['Set up Tailscale devices', 'Read the Serve guide'] : ['Open DuckDNS'];
    guide.links.forEach((link, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = names[index] + ' ↗';
      button.onclick = async () => {
        if (!await action('access-link', link)) status.textContent = 'Open this page in your browser: ' + link;
      };
      panel.append(button);
    });
  }
  function resetAccess() {
    consent.checked = false;
    byId('instructions').hidden = byId('handoff').hidden = true;
    verify.textContent = isPublic() ? 'Review public access' : 'Check connection';
    verify.disabled = false;
    status.textContent = '';
  }
  function methodFields() {
    resetAccess();
    renderSteps();
    byId('private-fields').hidden = byId('private-fields').disabled = !['private', 'tailscale'].includes(method.value);
    byId('public-fields').hidden = byId('public-fields').disabled = !isPublic();
    byId('zone-field').hidden = method.value !== 'byo';
    byId('name-label').textContent = method.value === 'duckdns' ? 'Registered DuckDNS name (without .duckdns.org)' : 'Full hostname';
  }
  method.onchange = () => { forgetSelection(); methodFields(); };
  byId('open-access').onclick = () => {
    const remote = transport.value === 'ssh';
    if (remote && !['host', 'user', 'port'].every(id => byId(id).reportValidity())) return;
    byId('fields').hidden = byId('fields').disabled = true;
    access.hidden = access.disabled = false;
    for (const field of byId('public-fields').querySelectorAll('input')) field.value = '';
    byId('private-url').value = remote ? value('address') : '';
    let saved;
    try { saved = JSON.parse(localStorage.getItem(resumeKey)); } catch { /* Use direct choices. */ }
    if (saved?.server !== server() || (saved.audience && !Object.hasOwn(guidance.options[server()], saved.audience))) saved = null;
    showChoices(saved?.audience, saved?.choice);
  };
  byId('leave-access').onclick = async () => {
    generation++;
    await action('cancel');
    byId('identity').textContent = 'Choose a local key instead';
    showFields();
    transport.focus();
  };
  byId('public-fields').oninput = resetAccess;
  byId('private-url').oninput = resetAccess;
  consent.onchange = () => {
    byId('handoff').hidden = verify.disabled = !consent.checked;
    verify.textContent = 'Check again';
  };
  function showExposure({ plan, existing }) {
    const conflict = existing && existing !== plan.address;
    byId('instructions').hidden = false;
    byId('exposure').textContent = 'Current exposure: ' + (existing || 'none') + '. Proposed: ' + plan.address +
      '. DNS providers receive the records below. Certificate authorities publish the name. Caddy needs privileged setup for HTTPS. Sign-in is required.' +
      (conflict ? ' Keep the current origin. Resolve the difference with the Server administrator first.' : '');
    const records = byId('records');
    records.replaceChildren();
    for (const record of plan.records) {
      const line = document.createElement('p');
      line.textContent = [record.type, record.name, record.host && 'Host ' + record.host, record.value, 'TTL: provider default'].filter(Boolean).join(' · ');
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'secondary';
      copy.textContent = 'Copy ' + record.type + ' value';
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(record.value); copy.textContent = 'Copied'; }
        catch { status.textContent = 'Select the address above to copy it manually.'; }
      };
      records.append(line, copy);
    }
    byId('handoff').textContent = (existing ? 'Check the existing configuration with ccrc expose status. ' :
      (plan.exposure === 'duckdns' ? 'Use your registered label. Enter the token only at the hidden terminal prompt for automatic refresh. ' :
        'Add the dedicated records at your DNS provider without replacing unrelated records. ') +
      'On Server run ccrc expose ' + plan.exposure + '. ') +
      'Review and complete the printed Caddy steps, verify sign-in and run ccrc doctor. Check again from this device. This cannot prove global reachability.';
    byId('consent').hidden = !!conflict;
    verify.disabled = true;
    verify.textContent = 'Check again';
    if (!conflict) consent.focus();
  }
  verify.onclick = async () => {
    if (!wizard.reportValidity()) return;
    const mode = method.value;
    const inputPlan = { mode };
    if (mode === 'private' || mode === 'tailscale') inputPlan.address = value('private-url');
    if (isPublic()) {
      if (!value('ipv4') && !value('ipv6')) {
        status.textContent = 'Confirm at least one public address.';
        return;
      }
      Object.assign(inputPlan, { ipv4: value('ipv4'), ipv6: value('ipv6') },
        mode === 'duckdns' ? { label: value('dns-name') } : { name: value('dns-name'), zone: value('zone') });
    }
    const host = transport.value === 'local' ? { id: 'local', transport: 'local' } :
      { id: 'remote', transport: 'ssh', host: value('host'), user: value('user'), port: Number(value('port')) };
    const request = ++generation;
    access.disabled = true;
    status.textContent = 'Checking access…';
    try {
      const result = await action(isPublic() && !consent.checked ? 'address-review' : 'address-check',
        { host, audience, input: inputPlan, confirmed: consent.checked });
      if (request !== generation) return;
      access.disabled = false;
      status.textContent = '';
      if (result?.plan) showExposure(result);
      else if (result?.status === 'ready') {
        forgetSelection();
        input.value = result.address;
        wizard.hidden = true;
        connect.hidden = false;
        error.textContent = '';
        await action('cancel');
        byId('identity').textContent = 'Choose a local key instead';
        input.focus();
      } else {
        status.textContent = result?.remedy ? result.step + ' · ' + result.status + '. ' + result.remedy :
          result?.error || 'Check your selection and try again.';
        verify.textContent = 'Check again';
      }
    } catch {
      if (request === generation) status.textContent = 'Connection check interrupted. Try again.';
    } finally {
      if (request === generation) access.disabled = false;
    }
  };
  function showFields() {
    access.hidden = access.disabled = true;
    byId('fields').disabled = false;
    byId('open-access').hidden = transport.value === 'split';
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
