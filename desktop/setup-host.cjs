'use strict';

const { spawn } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { destination, planSetup, runSetup } = require('./guided-setup.cjs');
const { serverAddress } = require('./platform.cjs');

const supportedLocal = (process.platform === 'linux' && ['x64', 'arm64'].includes(process.arch)) ||
  (process.platform === 'darwin' && process.arch === 'arm64');

const inspect = `set -eu
test "$(id -u)" != 0
test -w "$HOME"
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64|Linux-aarch64)
    test -r /etc/machine-id
    test -d /run/systemd/system
    systemctl --user show-environment >/dev/null
    identity=$(cat /etc/machine-id)
    ;;
  Darwin-arm64)
    identity=$(ioreg -rd1 -c IOPlatformExpertDevice | awk -F '"' '/IOPlatformUUID/{print $4}')
    ;;
  *) exit 1 ;;
esac
command -v curl >/dev/null
printf '%s\\n' "$identity" "$(uname -s)-$(uname -m)"
if [ -e "$HOME/.ccrc" ] || [ -L "$HOME/.ccrc" ] || [ -e "$HOME/.local/bin/ccrc" ]; then
  test -r "$HOME/.ccrc/ccrc.env"
  grep -x 'CCRC_ROLE=both' "$HOME/.ccrc/ccrc.env" >/dev/null
  grep -x 'CCRC_FLEET=local' "$HOME/.ccrc/ccrc.env" >/dev/null
  "$HOME/.local/bin/ccrc" version | grep '^version '
else
  printf 'new\\n'
fi
`;

class SetupError extends Error {}

function hostProcess(host, script, args, signal, key, timeout = 30000) {
  const remote = host.transport === 'ssh';
  const program = remote ? (process.platform === 'win32'
    ? path.join(process.env.SystemRoot, 'System32', 'OpenSSH', 'ssh.exe') : '/usr/bin/ssh') : '/bin/bash';
  const bash = ['-s', '--', ...args];
  // No shell receives renderer text. Host and account are validated before
  // use. The only variable remote argument is a numeric release tag.
  const argv = remote ? ['-T', '-F', 'none', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no',
    '-o', 'StrictHostKeyChecking=yes', '-o', 'UpdateHostKeys=no', '-o', 'ClearAllForwardings=yes',
    '-o', 'ConnectTimeout=10', ...(key ? ['-o', 'IdentitiesOnly=yes', '-i', key] : []),
    '-p', String(host.port), '-l', host.user, '--', host.host, '/bin/bash', ...bash] : bash;
  return new Promise((resolve, reject) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
      /^(HOME|USER|LOGNAME|SHELL|PATH|LANG|TMPDIR|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS|SSH_AUTH_SOCK|USERPROFILE|SYSTEMROOT|WINDIR|TEMP|TMP)$/i.test(k)));
    const child = spawn(program, argv, { env, windowsHide: true, timeout, signal, stdio: ['pipe', 'pipe', 'ignore'] });
    let text = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { if (text.length < 4096) text += chunk.slice(0, 4096); });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.on('close', code => code === 0 ? resolve(text.trim()) : reject(new Error('Host operation failed')));
    child.stdin.end(script);
  });
}

async function request(url, signal) {
  return fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    redirect: 'error', credentials: 'omit', headers: { Accept: 'application/json' } });
}

async function release(signal) {
  const response = await request('https://api.github.com/repos/Synapsium-Labs/overlord/releases/latest', signal);
  if (!response.ok) throw new SetupError('Cannot check the stable release on GitHub. Check connectivity and retry.');
  const data = await response.json();
  if (!/^v\d+\.\d+\.\d+$/.test(data.tag_name) || data.prerelease || data.draft) throw new SetupError('No stable release available.');
  return { version: data.tag_name.slice(1), assets: data.assets.map(a => a.name) };
}

async function inventory(host, version, signal, key) {
  let text;
  try { text = await hostProcess(host, inspect, [], signal, key); }
  catch {
    throw new SetupError(host.transport === 'ssh'
      ? 'Check SSH access, the account, existing role and OS. Verify the host fingerprint independently and connect once in your terminal before retrying. A changed key must be investigated.'
      : 'Check the OS, user services and existing installation. Run overlord doctor for an existing server. Only a fresh machine or a matching combined installation is eligible.');
  }
  const [id, os, state, ...extra] = text.split('\n');
  if (!/^[a-f0-9-]{32,36}$/i.test(id) || extra.length) throw new SetupError('Could not verify host identity.');
  const target = { 'Linux-x86_64': 'linux-amd64', 'Linux-aarch64': 'linux-arm64', 'Darwin-arm64': 'darwin-arm64' }[os];
  if (!target) throw new SetupError('Use a supported Linux host or an Apple silicon Mac.');
  if (state !== 'new' && state !== 'version v' + version && state !== 'version ' + version) {
    throw new SetupError('This host has another release or an incomplete install. Check overlord doctor and use overlord update separately.');
  }
  return { id, target, current: state !== 'new' };
}

async function route(address, current, signal) {
  const response = await request(address + '/health', signal);
  if (current) return response.ok;
  return response.status === 502 || response.status === 503 || response.status === 504;
}

async function preview(choice, signal, key) {
  if (!['local', 'ssh'].includes(choice.transport)) throw new SetupError('Choose a supported destination.');
  const local = choice.transport === 'local';
  if (local && !supportedLocal) throw new SetupError('Choose a supported remote host for Server and Fleet.');
  const host = destination(local ? { transport: 'local', id: 'local' }
    : { id: 'remote', transport: 'ssh', host: choice.host, user: choice.user, port: choice.port });
  const address = local ? 'http://127.0.0.1:7788' : serverAddress(choice.address).origin;
  if (!local && (!address.startsWith('https://') || address !== choice.address.replace(/\/$/, ''))) {
    throw new SetupError('Use an existing private HTTPS origin without a path or credentials.');
  }
  const { version, assets } = await release(signal);
  const info = await inventory(host, version, signal, key);
  const asset = 'ccrc-v' + version + '-' + info.target + '.tar.gz';
  if (!assets.includes(asset) || !assets.includes('SHA256SUMS')) throw new SetupError('No matching stable release for this host.');
  if (!local && !await route(address, info.current, signal).catch(() => false)) {
    throw new SetupError('Verify your private HTTPS proxy points to port 7788. Setup will not expose a public listener or replace a working service.');
  }
  const verified = { ...host, id: info.id };
  const plan = planSetup({ mode: 'install', server: verified, fleet: verified });
  plan.hosts[0].current = info.current;
  return { ...plan, version, address, target: info.target };
}

async function apply(plan, signal, key, bootstrap) {
  return runSetup(plan, {
    async recheck() {
      const host = plan.hosts[0];
      const current = await preview({ ...host, address: plan.address }, signal, key);
      return JSON.stringify(current) === JSON.stringify(plan) ? { ok: true } : { ok: false, reason: 'drift', id: host.id };
    },
    async install(host, version) {
      if (host.role !== 'both') throw new Error('Pairing unavailable');
      const source = (await readFile(bootstrap, 'utf8')).replaceAll('\r\n', '\n');
      await hostProcess(host, source, ['--release', 'v' + version, '--yes', '--role', 'both'], signal, key, 1200000);
    },
    async verify() {
      const host = plan.hosts[0];
      const info = await inventory(host, plan.version, signal, key);
      if (info.id !== host.id || !info.current) return { ok: false };
      await hostProcess(host, '"$HOME/.local/bin/ccrc" doctor\n', [], signal, key, 120000);
      const result = await probe(plan.address, signal, plan.version);
      if (!result.ok) return result;
      return { ok: true, address: plan.address };
    },
    // One-shot processes with no connection sharing. Never retain an SSH session.
    close: async () => {},
  }, signal);
}


async function lookup(name, signal) {
  const { Resolver } = require('node:dns').promises;
  const resolver = new Resolver({ timeout: 3000, tries: 2 });
  const cancel = () => resolver.cancel();
  signal.throwIfAborted();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const groups = await Promise.all(['A', 'AAAA', 'CNAME'].map(async type => {
      try {
        return (await resolver.resolve(name, type)).map(value => ({ type, value }));
      } catch (error) {
        if (['ENODATA', 'ENOTFOUND'].includes(error.code)) return [];
        throw error;
      }
    }));
    return groups.flat();
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

async function probe(address, signal, version) {
  try {
    const response = await request(address + '/health', signal);
    if (!response.ok) return { ok: false };
    const health = await response.json();
    if (health.ok !== true || typeof health.version !== 'string') return { ok: false };
    if (version && ![version, 'v' + version].includes(health.version)) return { ok: false };
    if (address.startsWith('https:')) {
      const status = await request(address + '/api/auth/status', signal);
      const auth = status.ok && await status.json();
      if (auth.authed !== false || auth.mode !== 'passphrase') return { ok: false, step: 'authentication' };
    }
    return { ok: true };
  } catch (error) {
    const tls = /CERT|ISSUER|SELF_SIGNED|TLS/.test(error.cause?.code || '');
    return { ok: false, step: tls ? 'certificate' : 'route' };
  }
}

async function inspectAddress(choice, signal, key, verify) {
  const { planAddress, checkAddress } = require('./console-address.cjs');
  const { guideAccess } = require('./access-choice.cjs');
  const { mode, ...fields } = choice.input;
  const server = choice.host?.transport === 'local' ? 'local' : 'remote';
  const plan = choice.audience || mode === 'tailscale'
    ? guideAccess({ ...fields, server, audience: choice.audience || 'devices', choice: mode }).plan
    : planAddress(choice.input);
  let state;
  if (plan.exposure) {
    const host = destination(choice.host);
    if (host.transport === 'local' && !supportedLocal) throw new SetupError('Select the Server host first.');
    const output = await hostProcess(host, '"$HOME/.local/bin/ccrc" expose status\n', [], signal, key);
    const match = /^expose: configured .* CCRC_ORIGIN=(https:\/\/[a-z0-9.-]+) /i.exec(output);
    if (!match && !output.startsWith('expose: not configured ')) {
      throw new SetupError('Check the existing exposure on Server before proceeding.');
    }
    state = { configured: !!match, address: match?.[1] };
    if (!verify) return { plan, existing: state.address };
    if (choice.confirmed !== true) throw new SetupError('Review public access first.');
  }
  const result = await checkAddress(plan, {
    exposureStatus: async () => state,
    lookup: name => lookup(name, signal),
    probe: address => probe(address, signal),
  });
  signal.throwIfAborted();
  return result;
}

module.exports = { inspectAddress, supportedLocal, preview, apply, SetupError };
